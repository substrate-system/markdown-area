import { Lexer } from 'marked'

export interface Range {
    start:number;
    end:number;
}

export type TokenKind =
    | 'emphasis'
    | 'strong'
    | 'underline-bold'
    | 'strikethrough'
    | 'inline-code'
    | 'link'
    | 'autolink'
    | 'heading'
    | 'thematic-break'
    | 'fenced-code'
    | 'blockquote'
    | 'list-item'
    | 'task-list-item'

export interface Token {
    kind:TokenKind;
    markers:Range[];
    text:Range;
    url?:string;
    depth?:number;
    lang?:string;
    ordered?:boolean;
    checked?:boolean;
    children?:Token[];
}

function normalize (value:string):string {
    return value
        .replace(/\r\n/g, '\n')
        .replace(/\r/g, '\n')
}

export function tokenize (_value:string):Token[] {
    const value = normalize(_value)
    const _tokens = Lexer.lex(value, { gfm: true })
    const result:Token[] = []

    processBlocks(_tokens, 0, result, value)
    return result
}

function processBlocks (
    blocks:ReturnType<typeof Lexer.lex>,
    _baseOffset:number,
    result:Token[],
    value:string,
):void {
    let offset = _baseOffset

    for (const block of blocks) {
        const blockStart = value.indexOf(block.raw, offset)
        if (blockStart === -1) continue
        const blockEnd = blockStart + block.raw.length

        if (
            block.type === 'heading' &&
            block.raw.startsWith('#')
        ) {
            processHeading(block, blockStart, result, value)
        } else if (block.type === 'hr') {
            result.push({
                kind: 'thematic-break',
                markers: [{ start: blockStart, end: blockEnd }],
                text: { start: blockStart, end: blockStart },
            })
        } else if (block.type === 'code') {
            processCode(block, blockStart, result, value)
        } else if (block.type === 'blockquote') {
            processBlockquote(
                block, blockStart, result, value,
            )
        } else if (block.type === 'list') {
            processList(block, blockStart, result, value)
        } else if (
            'tokens' in block &&
            Array.isArray(block.tokens)
        ) {
            processInline(
                block.tokens,
                blockStart,
                result,
                value,
            )
        }

        offset = blockEnd
    }
}

function processHeading (
    block:any,
    blockStart:number,
    result:Token[],
    value:string,
):void {
    const depth:number = block.depth ?? 1
    const prefix = '#'.repeat(depth) + ' '
    const prefixEnd = blockStart + prefix.length
    const blockEnd = blockStart + block.raw.length

    const children:Token[] = []
    if (
        'tokens' in block &&
        Array.isArray(block.tokens)
    ) {
        processInline(
            block.tokens,
            prefixEnd,
            children,
            value,
        )
    }

    result.push({
        kind: 'heading',
        depth,
        markers: [{ start: blockStart, end: prefixEnd }],
        text: { start: prefixEnd, end: blockEnd },
        children,
    })
}

function processCode (
    block:any,
    blockStart:number,
    result:Token[],
    _value:string,
):void {
    const raw:string = block.raw
    const lines = raw.split('\n')
    const openFence = lines[0]

    let lastNonEmpty = ''
    for (let i = lines.length - 1; i > 0; i--) {
        if (lines[i].trim().length > 0) {
            lastNonEmpty = lines[i]
            break
        }
    }

    const openEnd = blockStart + openFence.length
    const blockEnd = blockStart + raw.length

    const markers:Range[] = [
        { start: blockStart, end: openEnd },
    ]

    const isCloseFence = lastNonEmpty.trim().length > 0 &&
        /^`{3,}|^~{3,}/.test(lastNonEmpty.trim())

    if (isCloseFence) {
        const closeIdx = raw.lastIndexOf(lastNonEmpty)
        const closeStart = blockStart + closeIdx
        const closeEnd = closeStart + lastNonEmpty.length
        markers.push({ start: closeStart, end: closeEnd })
    }

    const textStart = openEnd + 1
    const closeMarkerStart = markers.length > 1 ?
        markers[1].start :
        blockEnd
    const textEnd = closeMarkerStart > textStart ?
        closeMarkerStart - 1 :
        textStart

    result.push({
        kind: 'fenced-code',
        markers,
        text: { start: textStart, end: textEnd },
        lang: block.lang || undefined,
    })
}

function buildLineMap (
    originalRaw:string,
    strippedText:string,
    rawStart:number,
):Array<{ strippedStart:number; originalContentStart:number }> {
    const origLines = originalRaw.split('\n')
    const strippedLines = strippedText.split('\n')
    const map:Array<{
        strippedStart:number;
        originalContentStart:number;
    }> = []

    let origOffset = rawStart
    let strippedOffset = 0

    const lineCount = Math.min(
        origLines.length,
        strippedLines.length,
    )

    for (let i = 0; i < lineCount; i++) {
        const origLine = origLines[i]
        const strippedLine = strippedLines[i]
        const prefixLen = origLine.length - strippedLine.length
        map.push({
            strippedStart: strippedOffset,
            originalContentStart: origOffset + prefixLen,
        })
        origOffset += origLine.length + 1
        strippedOffset += strippedLine.length + 1
    }

    return map
}

function mapStrippedOffset (
    offset:number,
    lineMap:Array<{
        strippedStart:number;
        originalContentStart:number;
    }>,
):number {
    let entry = lineMap[0]
    for (const e of lineMap) {
        if (e.strippedStart <= offset) {
            entry = e
        } else {
            break
        }
    }
    return entry.originalContentStart +
        (offset - entry.strippedStart)
}

function processContainerInline (
    tokens:MarkedInlineToken[],
    strippedText:string,
    lineMap:Array<{
        strippedStart:number;
        originalContentStart:number;
    }>,
    result:Token[],
    value:string,
):void {
    let strippedOffset = 0

    for (const tk of tokens) {
        const start = strippedText.indexOf(
            tk.raw, strippedOffset,
        )
        if (start === -1) continue
        const end = start + tk.raw.length

        const origStart = mapStrippedOffset(start, lineMap)
        const origEnd = mapStrippedOffset(end, lineMap)

        switch (tk.type) {
            case 'em': {
                result.push({
                    kind: 'emphasis',
                    markers: [
                        {
                            start: origStart,
                            end: origStart + 1,
                        },
                        {
                            start: origEnd - 1,
                            end: origEnd,
                        },
                    ],
                    text: {
                        start: origStart + 1,
                        end: origEnd - 1,
                    },
                })
                break
            }

            case 'strong': {
                const isUnderline =
                    tk.raw.startsWith('__')
                const kind:TokenKind = isUnderline ?
                    'underline-bold' :
                    'strong'
                result.push({
                    kind,
                    markers: [
                        {
                            start: origStart,
                            end: origStart + 2,
                        },
                        {
                            start: origEnd - 2,
                            end: origEnd,
                        },
                    ],
                    text: {
                        start: origStart + 2,
                        end: origEnd - 2,
                    },
                })
                break
            }

            case 'del': {
                result.push({
                    kind: 'strikethrough',
                    markers: [
                        {
                            start: origStart,
                            end: origStart + 2,
                        },
                        {
                            start: origEnd - 2,
                            end: origEnd,
                        },
                    ],
                    text: {
                        start: origStart + 2,
                        end: origEnd - 2,
                    },
                })
                break
            }

            case 'codespan': {
                const backtickLen =
                    tk.raw.indexOf(tk.text ?? '') > 0 ?
                        tk.raw.indexOf(tk.text ?? '') :
                        1
                result.push({
                    kind: 'inline-code',
                    markers: [
                        {
                            start: origStart,
                            end: origStart + backtickLen,
                        },
                        {
                            start: origEnd - backtickLen,
                            end: origEnd,
                        },
                    ],
                    text: {
                        start: origStart + backtickLen,
                        end: origEnd - backtickLen,
                    },
                })
                break
            }

            case 'link': {
                const raw = tk.raw
                if (
                    raw.startsWith('<') &&
                    raw.endsWith('>')
                ) {
                    result.push({
                        kind: 'autolink',
                        markers: [
                            {
                                start: origStart,
                                end: origStart + 1,
                            },
                            {
                                start: origEnd - 1,
                                end: origEnd,
                            },
                        ],
                        text: {
                            start: origStart + 1,
                            end: origEnd - 1,
                        },
                        url: tk.href,
                    })
                } else if (raw.startsWith('[')) {
                    const bracketClose = raw.indexOf('](')
                    const textEnd =
                        origStart + bracketClose
                    const urlStart = textEnd + 2
                    result.push({
                        kind: 'link',
                        markers: [
                            {
                                start: origStart,
                                end: origStart + 1,
                            },
                            {
                                start: textEnd,
                                end: urlStart,
                            },
                            {
                                start: origEnd - 1,
                                end: origEnd,
                            },
                        ],
                        text: {
                            start: origStart + 1,
                            end: textEnd,
                        },
                        url: tk.href,
                    })
                } else {
                    result.push({
                        kind: 'autolink',
                        markers: [],
                        text: {
                            start: origStart,
                            end: origEnd,
                        },
                        url: tk.href,
                    })
                }
                break
            }

            default:
                break
        }

        strippedOffset = end
    }
}

function processBlockquote (
    block:any,
    blockStart:number,
    result:Token[],
    value:string,
):void {
    const raw:string = block.raw
    const strippedText:string = block.text ?? ''
    const blockEnd = blockStart + raw.length

    const lineMap = buildLineMap(
        raw, strippedText, blockStart,
    )

    const markers:Range[] = []
    const origLines = raw.split('\n')
    let origOffset = blockStart
    for (let i = 0; i < origLines.length; i++) {
        const line = origLines[i]
        const match = line.match(/^(>\s?)/)
        if (match) {
            markers.push({
                start: origOffset,
                end: origOffset + match[1].length,
            })
        }
        origOffset += line.length + 1
    }

    const children:Token[] = []

    if (
        'tokens' in block &&
        Array.isArray(block.tokens)
    ) {
        for (const child of block.tokens) {
            if (
                child.type === 'blockquote'
            ) {
                const childStripped:string =
                    child.raw ?? ''
                const childStart =
                    strippedText.indexOf(
                        childStripped, 0,
                    )
                if (childStart !== -1) {
                    const origChildStart =
                        mapStrippedOffset(
                            childStart, lineMap,
                        )
                    processBlockquote(
                        child,
                        origChildStart,
                        children,
                        value,
                    )
                }
            } else if (
                'tokens' in child &&
                Array.isArray(child.tokens)
            ) {
                processContainerInline(
                    child.tokens,
                    strippedText,
                    lineMap,
                    children,
                    value,
                )
            }
        }
    }

    result.push({
        kind: 'blockquote',
        markers,
        text: { start: blockStart, end: blockEnd },
        children,
    })
}

function processList (
    block:any,
    blockStart:number,
    result:Token[],
    value:string,
):void {
    const items:any[] = block.items ?? []
    let itemOffset = blockStart

    for (const item of items) {
        const itemStart = value.indexOf(
            item.raw, itemOffset,
        )
        if (itemStart === -1) continue

        processListItem(
            item, itemStart, block.ordered ?? false,
            result, value,
        )

        itemOffset = itemStart + item.raw.length
    }
}

function processListItem (
    item:any,
    itemStart:number,
    ordered:boolean,
    result:Token[],
    value:string,
):void {
    const raw:string = item.raw
    const strippedText:string = item.text ?? ''
    const itemEnd = itemStart + raw.length

    const lineMap = buildLineMap(
        raw, strippedText, itemStart,
    )

    const firstLine = raw.split('\n')[0]
    const markerMatch = ordered ?
        firstLine.match(/^(\d+[.)]\s)/) :
        firstLine.match(/^([-*+]\s)/)
    const markerLen = markerMatch ?
        markerMatch[1].length :
        2

    const markers:Range[] = [
        { start: itemStart, end: itemStart + markerLen },
    ]

    const isTask = item.task === true
    const kind:TokenKind = isTask ?
        'task-list-item' :
        'list-item'

    const children:Token[] = []

    if (
        'tokens' in item &&
        Array.isArray(item.tokens)
    ) {
        for (const child of item.tokens) {
            if (child.type === 'checkbox') {
                const checkboxRaw:string = child.raw
                const cbStart = raw.indexOf(
                    checkboxRaw, markerLen,
                )
                if (cbStart !== -1) {
                    const origCbStart =
                        itemStart + cbStart
                    const origCbEnd = origCbStart +
                        checkboxRaw.length
                    markers.push({
                        start: origCbStart,
                        end: origCbEnd,
                    })
                }
            } else if (child.type === 'list') {
                const nestedItems:any[] =
                    child.items ?? []
                const nestedOrdered:boolean =
                    child.ordered ?? false
                let nestedOffset = 0
                for (const nested of nestedItems) {
                    const nestedRaw:string = nested.raw
                    const nsStart =
                        strippedText.indexOf(
                            nestedRaw, nestedOffset,
                        )
                    if (nsStart === -1) continue
                    const origNs = mapStrippedOffset(
                        nsStart, lineMap,
                    )
                    processListItem(
                        nested,
                        origNs,
                        nestedOrdered,
                        children,
                        value,
                    )
                    nestedOffset =
                        nsStart + nestedRaw.length
                }
            } else if (
                'tokens' in child &&
                Array.isArray(child.tokens)
            ) {
                processContainerInline(
                    child.tokens,
                    strippedText,
                    lineMap,
                    children,
                    value,
                )
            }
        }
    }

    const token:Token = {
        kind,
        markers,
        text: { start: itemStart, end: itemEnd },
        ordered,
        children,
    }

    if (isTask) {
        token.checked = item.checked ?? false
    }

    result.push(token)
}

interface MarkedInlineToken {
    type:string;
    raw:string;
    text?:string;
    href?:string;
    tokens?:MarkedInlineToken[];
}

function processInline (
    tokens:MarkedInlineToken[],
    baseOffset:number,
    result:Token[],
    value:string,
):void {
    let offset = baseOffset

    for (const tk of tokens) {
        const start = value.indexOf(tk.raw, offset)
        if (start === -1) continue
        const end = start + tk.raw.length

        switch (tk.type) {
            case 'em': {
                result.push({
                    kind: 'emphasis',
                    markers: [
                        { start, end: start + 1 },
                        { start: end - 1, end },
                    ],
                    text: {
                        start: start + 1,
                        end: end - 1,
                    },
                })
                break
            }

            case 'strong': {
                const isUnderline = tk.raw.startsWith('__')
                const kind:TokenKind = isUnderline ?
                    'underline-bold' :
                    'strong'
                result.push({
                    kind,
                    markers: [
                        { start, end: start + 2 },
                        { start: end - 2, end },
                    ],
                    text: {
                        start: start + 2,
                        end: end - 2,
                    },
                })
                break
            }

            case 'del': {
                result.push({
                    kind: 'strikethrough',
                    markers: [
                        { start, end: start + 2 },
                        { start: end - 2, end },
                    ],
                    text: {
                        start: start + 2,
                        end: end - 2,
                    },
                })
                break
            }

            case 'codespan': {
                const backtickLen =
                    tk.raw.indexOf(tk.text ?? '') > 0 ?
                        tk.raw.indexOf(tk.text ?? '') :
                        1
                const openEnd = start + backtickLen
                const closeStart = end - backtickLen
                result.push({
                    kind: 'inline-code',
                    markers: [
                        { start, end: openEnd },
                        { start: closeStart, end },
                    ],
                    text: {
                        start: openEnd,
                        end: closeStart,
                    },
                })
                break
            }

            case 'link': {
                const raw = tk.raw
                if (raw.startsWith('<') && raw.endsWith('>')) {
                    result.push({
                        kind: 'autolink',
                        markers: [
                            { start, end: start + 1 },
                            { start: end - 1, end },
                        ],
                        text: {
                            start: start + 1,
                            end: end - 1,
                        },
                        url: tk.href,
                    })
                } else if (raw.startsWith('[')) {
                    const bracketClose =
                        raw.indexOf('](')
                    const textEnd =
                        start + bracketClose
                    const urlStart = textEnd + 2
                    result.push({
                        kind: 'link',
                        markers: [
                            { start, end: start + 1 },
                            {
                                start: textEnd,
                                end: urlStart,
                            },
                            { start: end - 1, end },
                        ],
                        text: {
                            start: start + 1,
                            end: textEnd,
                        },
                        url: tk.href,
                    })
                } else {
                    result.push({
                        kind: 'autolink',
                        markers: [],
                        text: { start, end },
                        url: tk.href,
                    })
                }
                break
            }

            default:
                break
        }

        offset = end
    }
}
