import {
    heading,
    lineEnd,
    lineStart,
    orderedList,
    quote,
    taskList,
    unorderedList,
} from './line-format.js'
import { tokenize, type Token } from './tokenizer.js'

/**
 * A Markdown formatting command, as a toolbar button or a keyboard
 * shortcut gives it.
 */
export type FormatCommand =
    | 'bold'
    | 'italic'
    | 'underline'
    | 'code'
    | 'link'
    | 'heading'
    | 'quote'
    | 'unordered-list'
    | 'ordered-list'
    | 'task-list'

/** The value and selection a command gives. */
export interface Formatted {
    value:string;
    selStart:number;
    selEnd:number;
}

export type Format = (
    value:string,
    selectionStart:number,
    selectionEnd:number,
) => Formatted

// A Map, so that a name such as `constructor` is not a command.
const FORMATS = new Map<string, Format>([
    ['bold', toggleInline('**')],
    ['italic', toggleInline('*')],
    ['underline', toggleInline('__')],
    ['code', toggleCode],
    ['link', wrapLink],
    ['heading', heading],
    ['quote', quote],
    ['unordered-list', unorderedList],
    ['ordered-list', orderedList],
    ['task-list', taskList],
])

/** The transform of a command, or undefined where there is none. */
export function formatFor (command:string):Format|undefined {
    return FORMATS.get(command)
}

/**
 * Remove `marker` where it surrounds the selection, else add it. The
 * selection keeps covering the same text.
 */
function toggleInline (marker:string):Format {
    const length = marker.length
    return (value, start, end) => {
        const selected = value.slice(start, end)
        const before = value.slice(Math.max(0, start - length), start)
        const after = value.slice(end, end + length)

        if (before === marker && after === marker) {
            return {
                value:value.slice(0, start - length) + selected +
                    value.slice(end + length),
                selStart:start - length,
                selEnd:end - length,
            }
        }

        return {
            value:value.slice(0, start) + marker + selected + marker +
                value.slice(end),
            selStart:start + length,
            selEnd:end + length,
        }
    }
}

const toggleInlineCode = toggleInline('`')

/** Inline code within one line, a fenced block across lines. */
function toggleCode (value:string, start:number, end:number):Formatted {
    if (!value.slice(start, end).includes('\n')) {
        return toggleInlineCode(value, start, end)
    }

    // A newline that ends the selection does not select the next line. It
    // stays selected, so that the same command again sees whole lines.
    const newline = value[end - 1] === '\n' ? 1 : 0
    const from = lineStart(value, start)
    const to = lineEnd(value, end - newline)

    const blocks = fencedBlocks(tokenize(value))
    const unfenced = unfence(value, blocks, from, to, newline)
    if (unfenced) return unfenced
    // Fences around part of a block would end it early.
    if (blocks.some(block => cutsBlock(value, block, from, to))) {
        return { value, selStart:start, selEnd:end }
    }
    return fence(value, from, to, newline)
}

/** Whether the lines `from` to `to` hold only part of a block they touch. */
function cutsBlock (
    value:string,
    { markers:[open, close], text }:Token,
    from:number,
    to:number,
):boolean {
    const start = lineStart(value, open.start)
    const end = close ? lineEnd(value, close.start) : text.end
    // An unclosed block takes in the blank lines after its code. They can
    // be left out, but fences among them would close it.
    const codeEnd = close ?
        end :
        start + value.slice(start, end).trimEnd().length
    return (start < from && from < end) || (start < to && to < codeEnd)
}

/** Put the lines `from` to `to` in a fenced block, and select them. */
function fence (
    value:string,
    from:number,
    to:number,
    newline:number,
):Formatted {
    const code = value.slice(from, to)
    // Longer than any fence in the code, which would end the block.
    const inner = code.match(/^[ \t]*`{3,}/gm) ?? []
    const marker = '`'.repeat(
        Math.max(2, ...inner.map(run => run.trim().length)) + 1
    )
    const selStart = from + marker.length + 1
    return {
        value:value.slice(0, from) + marker + '\n' + code + '\n' + marker +
            value.slice(to),
        selStart,
        selEnd:selStart + code.length + newline,
    }
}

/**
 * Remove the fences of the block that the lines `from` to `to` are, or
 * whose code they are. Null where there is no such block. The tokenizer
 * finds the block: between two blocks, the lines around the selection
 * look like a pair of fences too.
 */
function unfence (
    value:string,
    blocks:Token[],
    from:number,
    to:number,
    newline:number,
):Formatted|null {
    for (const { markers:[open, close] } of blocks) {
        if (!close) continue
        const start = lineStart(value, open.start)
        // A list marker or quote prefix before a fence is not ours.
        if (value.slice(start, open.start).trim()) continue

        const end = lineEnd(value, close.start)
        const codeStart = open.end + 1
        const codeEnd = Math.max(codeStart, lineStart(value, close.start) - 1)
        const isBlock = from === start && to === end
        // The newline that ends the selection can be the code's own last
        // character, before a blank last line.
        const toBlankLine = to + newline === codeEnd && to !== codeEnd
        const isCode = from === codeStart && (to === codeEnd || toBlankLine)
        if (!isBlock && !isCode) continue

        const code = value.slice(codeStart, codeEnd)
        const result = value.slice(0, start) + code + value.slice(end)
        const selEnd = start + code.length + (toBlankLine ? 0 : newline)
        return {
            value:result,
            selStart:start,
            selEnd:Math.min(selEnd, result.length),
        }
    }
    return null
}

/** Each block with a fence, closed or not, in containers too. */
function fencedBlocks (tokens:Token[]):Token[] {
    return tokens.flatMap(token => {
        if (token.kind !== 'fenced-code') {
            return fencedBlocks(token.children ?? [])
        }
        // Indented code has no fences.
        return token.markers.length ? [token] : []
    })
}

/** Make the selection a link's text, and select its `url` placeholder. */
function wrapLink (value:string, start:number, end:number):Formatted {
    const open = '[' + value.slice(start, end) + ']('
    const urlStart = start + open.length
    return {
        value:value.slice(0, start) + open + 'url)' + value.slice(end),
        selStart:urlStart,
        selEnd:urlStart + 'url'.length,
    }
}
