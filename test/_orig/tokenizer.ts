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

/**
 * One top-level block of the `marked` lexer's output (a blank-line run is
 * a block too). `start` and `end` are offsets in the value as given. The
 * ranges of all blocks tile the value: each runs to the next one's start.
 * `tokenStart` is the block's start in the coordinates of `tokens`, which
 * count a CRLF as one character.
 */
export interface Block {
    start:number;
    end:number;
    tokenStart:number;
    tokens:Token[];
}

function normalize (value:string):string {
    return value
        .replace(/\r\n/g, '\n')
        .replace(/\r/g, '\n')
}

interface LexedBlock {
    tokenStart:number;
    tokens:Token[];
}

export function tokenizeBlocks (_value:string):Block[] {
    const value = normalize(_value)
    const found = lexBlocks(value, 0, value.length)
    if (found.length === 0 && value) {
        found.push({ tokenStart:0, tokens:[] })
    }
    return toBlocks(_value, found)
}

/**
 * The blocks of a normalized value between two block boundaries. Token
 * offsets count from the start of the value.
 */
function lexBlocks (value:string, from:number, to:number):LexedBlock[] {
    const source = value.slice(from, to)
    const found:LexedBlock[] = []
    let offset = 0

    for (const block of Lexer.lex(source, { gfm:true })) {
        const at = source.indexOf(block.raw, offset)
        if (at === -1) continue
        const tokens:Token[] = []
        processBlock(block, from + at, tokens, value)
        found.push({ tokenStart:from + at, tokens })
        offset = at + block.raw.length
    }

    return found
}

/** Give each lexed block its range in the value as given. */
function toBlocks (_value:string, found:LexedBlock[]):Block[] {
    // Both offsets only move forward, so one walk maps every block start.
    const crlf = _value.includes('\r')
    let original = 0
    let normalized = 0
    const starts = found.map(({ tokenStart }, i) => {
        // anything the lexer skipped at the front joins the first block
        const target = i === 0 ? 0 : tokenStart
        if (!crlf) return target
        while (normalized < target) {
            original += _value.startsWith('\r\n', original) ? 2 : 1
            normalized++
        }
        return original
    })

    return found.map(({ tokenStart, tokens }, i) => ({
        start:starts[i],
        end:starts[i + 1] ?? _value.length,
        tokenStart,
        tokens,
    }))
}

/**
 * The result of an incremental tokenize: the blocks of the new value, of
 * which the first `head` are the old ones and the last `tail` are old
 * ones moved by the change in length. Only the rest were lexed.
 */
export interface Retokenized {
    blocks:Block[];
    head:number;
    tail:number;
}

/**
 * `tokenizeBlocks(value)`, lexing only the blocks that the change from
 * `previousValue` can affect (ADR-024). `previous` must be the blocks of
 * `previousValue`. A link reference definition can change links anywhere,
 * so a value that may hold one is lexed in full.
 */
export function retokenizeBlocks (
    previousValue:string,
    previous:Block[],
    _value:string,
):Retokenized {
    const oldValue = normalize(previousValue)
    const value = normalize(_value)
    const full = () => ({
        blocks:tokenizeBlocks(_value),
        head:0,
        tail:0,
    })
    if (!previous.length || isNonLocal(oldValue) || isNonLocal(value)) {
        return full()
    }

    const shortest = Math.min(oldValue.length, value.length)
    let prefix = 0
    while (prefix < shortest && oldValue[prefix] === value[prefix]) {
        prefix++
    }
    let suffix = 0
    while (
        suffix < shortest - prefix &&
        oldValue[oldValue.length - 1 - suffix] ===
            value[value.length - 1 - suffix]
    ) suffix++

    const head = startBlock(oldValue, previous, prefix)
    const from = head === 0 ? 0 : previous[head].tokenStart
    const delta = value.length - oldValue.length

    // One block of lookahead past the one where the edit ends.
    let last = lastBlockBefore(previous, oldValue.length - suffix + 1) + 1
    let step = 1
    let misses = 0
    while (last < previous.length - 1) {
        // A whitespace block confirms nothing: `marked` can split it
        // off at the end of its input, where with more text it would be
        // part of the block above.
        if (!textOfBlock(oldValue, previous, last).trim()) {
            last++
            continue
        }
        const to = previous[last + 1].tokenStart + delta
        const found = lexBlocks(value, from, to)
        const expected = shiftBlock(previous[last], delta)
        // `marked` can end a block inside a line, and a slice cut there
        // would lex a part of that line by itself.
        if (
            (value[to - 1] === '\n' || value[to] === '\n') &&
            isSameBlock(found[found.length - 1], expected) &&
            !underlineFollows(value, to)
        ) {
            return splice(
                _value,
                previous.slice(0, head),
                found,
                previous.slice(last + 1).map(b => shiftBlock(b, delta)),
            )
        }
        // One block at a time at first, then in doubling steps, so that
        // an edit that reaches the end costs no more than a few lexes.
        if (++misses > 3) step *= 2
        last += step
    }

    const found = lexBlocks(value, from, value.length)
    if (!found.length) return full()
    return splice(_value, previous.slice(0, head), found, [])
}

function splice (
    _value:string,
    head:LexedBlock[],
    lexed:LexedBlock[],
    tail:LexedBlock[],
):Retokenized {
    return {
        blocks:toBlocks(_value, [...head, ...lexed, ...tail]),
        head:head.length,
        tail:tail.length,
    }
}

// A list marker with nothing after it but whitespace or `>`
const EMPTY_ITEM =
    /^(?:[^\S\n]|>)*(?:[-*+]|\d{1,9}[.)])(?:[^\S\n]|>)*$/m

// Lines starting `#word`, then a setext underline
const HASH_SETEXT =
    /^#{1,6}(?![ \t#\n])[^\n]*(?:\n(?![ \t]*\n)[^\n]*)*?\n[ \t]*[=-]+\s*$/m

/**
 * Whether a block of the value can change how blocks far from it are
 * read. It may hold:
 *
 *   - a link reference definition
 *   - an empty list item, which `marked` may or may not end at a blank
 *     line depending on what comes much later
 *   - a setext heading starting with `#`, which `processHeading` reads
 *     as ATX, so its inline tokens can be found anywhere below it
 */
function isNonLocal (value:string):boolean {
    return value.includes(']:') ||
        EMPTY_ITEM.test(value) ||
        HASH_SETEXT.test(value)
}

/** The index of the last block that starts before `offset`, or 0. */
function lastBlockBefore (blocks:Block[], offset:number):number {
    let low = 0
    let high = blocks.length - 1
    while (low < high) {
        const middle = Math.ceil((low + high) / 2)
        if (blocks[middle].tokenStart < offset) low = middle
        else high = middle - 1
    }
    return low
}

/**
 * Where to start lexing for an edit at `edit`: at least one block back,
 * and then at the start of the value or after a blank-line block, where
 * nothing above can join what follows. An indented block can still join
 * a list above, and so can one that starts with an NBSP.
 */
function startBlock (value:string, blocks:Block[], edit:number):number {
    let i = Math.max(lastBlockBefore(blocks, edit) - 1, 0)
    while (i > 0 && !(
        /^[ \t\n]*$/.test(textOfBlock(value, blocks, i - 1)) &&
        /^\S/.test(textOfBlock(value, blocks, i))
    )) i--
    return i
}

function textOfBlock (value:string, blocks:Block[], i:number):string {
    return value.slice(blocks[i].tokenStart, blocks[i + 1]?.tokenStart)
}

/**
 * Whether a setext underline comes after `from` with no blank line
 * between. It can make a heading of lines that start above `from`.
 */
function underlineFollows (value:string, from:number):boolean {
    const rest = value.slice(from)
    const blank = rest.search(/\n[ \t]*\n/)
    const lines = blank === -1 ? rest : rest.slice(0, blank)
    return /^[ \t>]*(?:=+|-+)\s*$/m.test(lines)
}

function isSameBlock (
    found:LexedBlock|undefined,
    expected:LexedBlock,
):boolean {
    return !!found &&
        found.tokenStart === expected.tokenStart &&
        JSON.stringify(found.tokens) === JSON.stringify(expected.tokens)
}

function shiftBlock (block:LexedBlock, delta:number):LexedBlock {
    return {
        tokenStart:block.tokenStart + delta,
        tokens:delta ?
            block.tokens.map(tk => shiftToken(tk, delta)) :
            block.tokens,
    }
}

function shiftToken (token:Token, delta:number):Token {
    const shift = ({ start, end }:Range):Range => {
        return { start:start + delta, end:end + delta }
    }
    const shifted:Token = {
        ...token,
        markers:token.markers.map(shift),
        text:shift(token.text),
    }
    if (token.children) {
        shifted.children = token.children.map(tk => shiftToken(tk, delta))
    }
    return shifted
}

export function tokenize (value:string):Token[] {
    return tokenizeBlocks(value).flatMap(block => block.tokens)
}

function processBlock (
    block:ReturnType<typeof Lexer.lex>[number],
    blockStart:number,
    result:Token[],
    value:string,
):void {
    const blockEnd = blockStart + block.raw.length

    if (
        block.type === 'heading' &&
        block.raw.startsWith('#')
    ) {
        processHeading(block, blockStart, result, value)
    } else if (block.type === 'hr') {
        result.push({
            kind:'thematic-break',
            markers:[{ start:blockStart, end:blockEnd }],
            text:{ start:blockStart, end:blockStart },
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
        kind:'heading',
        depth,
        markers:[{ start:blockStart, end:prefixEnd }],
        text:{ start:prefixEnd, end:blockEnd },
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
        { start:blockStart, end:openEnd },
    ]

    const isCloseFence = lastNonEmpty.trim().length > 0 &&
        /^`{3,}|^~{3,}/.test(lastNonEmpty.trim())

    if (isCloseFence) {
        const closeIdx = raw.lastIndexOf(lastNonEmpty)
        const closeStart = blockStart + closeIdx
        const closeEnd = closeStart + lastNonEmpty.length
        markers.push({ start:closeStart, end:closeEnd })
    }

    const textStart = openEnd + 1
    const closeMarkerStart = markers.length > 1 ?
        markers[1].start :
        blockEnd
    const textEnd = closeMarkerStart > textStart ?
        closeMarkerStart - 1 :
        textStart

    result.push({
        kind:'fenced-code',
        markers,
        text:{ start:textStart, end:textEnd },
        lang:block.lang || undefined,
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
            strippedStart:strippedOffset,
            originalContentStart:origOffset + prefixLen,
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
    _value:string,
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
                    kind:'emphasis',
                    markers:[
                        {
                            start:origStart,
                            end:origStart + 1,
                        },
                        {
                            start:origEnd - 1,
                            end:origEnd,
                        },
                    ],
                    text:{
                        start:origStart + 1,
                        end:origEnd - 1,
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
                    markers:[
                        {
                            start:origStart,
                            end:origStart + 2,
                        },
                        {
                            start:origEnd - 2,
                            end:origEnd,
                        },
                    ],
                    text:{
                        start:origStart + 2,
                        end:origEnd - 2,
                    },
                })
                break
            }

            case 'del': {
                result.push({
                    kind:'strikethrough',
                    markers:[
                        {
                            start:origStart,
                            end:origStart + 2,
                        },
                        {
                            start:origEnd - 2,
                            end:origEnd,
                        },
                    ],
                    text:{
                        start:origStart + 2,
                        end:origEnd - 2,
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
                    kind:'inline-code',
                    markers:[
                        {
                            start:origStart,
                            end:origStart + backtickLen,
                        },
                        {
                            start:origEnd - backtickLen,
                            end:origEnd,
                        },
                    ],
                    text:{
                        start:origStart + backtickLen,
                        end:origEnd - backtickLen,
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
                        kind:'autolink',
                        markers:[
                            {
                                start:origStart,
                                end:origStart + 1,
                            },
                            {
                                start:origEnd - 1,
                                end:origEnd,
                            },
                        ],
                        text:{
                            start:origStart + 1,
                            end:origEnd - 1,
                        },
                        url:tk.href,
                    })
                } else if (raw.startsWith('[')) {
                    const bracketClose = raw.indexOf('](')
                    const textEnd =
                        origStart + bracketClose
                    const urlStart = textEnd + 2
                    result.push({
                        kind:'link',
                        markers:[
                            {
                                start:origStart,
                                end:origStart + 1,
                            },
                            {
                                start:textEnd,
                                end:urlStart,
                            },
                            {
                                start:origEnd - 1,
                                end:origEnd,
                            },
                        ],
                        text:{
                            start:origStart + 1,
                            end:textEnd,
                        },
                        url:tk.href,
                    })
                } else {
                    result.push({
                        kind:'autolink',
                        markers:[],
                        text:{
                            start:origStart,
                            end:origEnd,
                        },
                        url:tk.href,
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
                start:origOffset,
                end:origOffset + match[1].length,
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
        kind:'blockquote',
        markers,
        text:{ start:blockStart, end:blockEnd },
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
        { start:itemStart, end:itemStart + markerLen },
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
                        start:origCbStart,
                        end:origCbEnd,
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
        text:{ start:itemStart, end:itemEnd },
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
                    kind:'emphasis',
                    markers:[
                        { start, end:start + 1 },
                        { start:end - 1, end },
                    ],
                    text:{
                        start:start + 1,
                        end:end - 1,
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
                    markers:[
                        { start, end:start + 2 },
                        { start:end - 2, end },
                    ],
                    text:{
                        start:start + 2,
                        end:end - 2,
                    },
                })
                break
            }

            case 'del': {
                result.push({
                    kind:'strikethrough',
                    markers:[
                        { start, end:start + 2 },
                        { start:end - 2, end },
                    ],
                    text:{
                        start:start + 2,
                        end:end - 2,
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
                    kind:'inline-code',
                    markers:[
                        { start, end:openEnd },
                        { start:closeStart, end },
                    ],
                    text:{
                        start:openEnd,
                        end:closeStart,
                    },
                })
                break
            }

            case 'link': {
                const raw = tk.raw
                if (raw.startsWith('<') && raw.endsWith('>')) {
                    result.push({
                        kind:'autolink',
                        markers:[
                            { start, end:start + 1 },
                            { start:end - 1, end },
                        ],
                        text:{
                            start:start + 1,
                            end:end - 1,
                        },
                        url:tk.href,
                    })
                } else if (raw.startsWith('[')) {
                    const bracketClose =
                        raw.indexOf('](')
                    const textEnd =
                        start + bracketClose
                    const urlStart = textEnd + 2
                    result.push({
                        kind:'link',
                        markers:[
                            { start, end:start + 1 },
                            {
                                start:textEnd,
                                end:urlStart,
                            },
                            { start:end - 1, end },
                        ],
                        text:{
                            start:start + 1,
                            end:textEnd,
                        },
                        url:tk.href,
                    })
                } else {
                    result.push({
                        kind:'autolink',
                        markers:[],
                        text:{ start, end },
                        url:tk.href,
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
