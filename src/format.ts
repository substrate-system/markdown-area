import {
    closedFence,
    fenceAt,
    isSameRange,
    linkAt,
    type Fence,
    type Link,
} from './active-formats.js'
import {
    leaveInline,
    toggleInline,
    togglePending,
    type InlineCommand,
} from './inline-format.js'
import {
    heading,
    lineEnd,
    lineRange,
    lineStart,
    orderedList,
    quote,
    taskList,
    unorderedList,
} from './line-format.js'
import { tokenize, type Token } from './tokenizer.js'

export { insertPending, type InlineCommand } from './inline-format.js'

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
    /** The new pending formats, from a command that only changes those. */
    pending?:InlineCommand[];
}

/** `pending` holds the formats that are pending at a bare caret. */
export type Format = (
    value:string,
    selectionStart:number,
    selectionEnd:number,
    pending?:InlineCommand[],
) => Formatted

// A Map, so that a name such as `constructor` is not a command.
const FORMATS = new Map<string, Format>([
    ['bold', inlineFormat('bold')],
    ['italic', inlineFormat('italic')],
    ['underline', inlineFormat('underline')],
    ['code', toggleCode],
    ['link', toggleLink],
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
 * Toggle a format on the selected text, by what `activeFormats()` says it
 * has. A bare caret leaves the run that it is in. Where it is in none, the
 * format becomes pending, or is pending no more.
 */
function inlineFormat (command:InlineCommand):Format {
    return (value, start, end, pending = []) => {
        if (start !== end) return toggleInline(command, value, start, end)
        const left = pending.includes(command) ?
            null :
            leaveInline(command, value, start)
        return left ?? {
            value,
            selStart:start,
            selEnd:end,
            pending:togglePending(command, pending),
        }
    }
}

const toggleInlineCode = inlineFormat('code')

/**
 * Take the fences off the block that the selection is in, else toggle
 * inline code within one line, and a fenced block across lines.
 */
function toggleCode (
    value:string,
    start:number,
    end:number,
    pending?:InlineCommand[],
):Formatted {
    const tokens = tokenize(value)
    const own = fenceAt(value, tokens, start, end)
    if (own) return unfence(value, own, start, end)

    if (!value.slice(start, end).includes('\n')) {
        return toggleInlineCode(value, start, end, pending)
    }

    // A newline that ends the selection does not select the next line. It
    // stays selected, so that the same command again sees whole lines.
    const lines = lineRange(value, start, end)
    const { start:from, end:to } = lines
    const newline = value[end - 1] === '\n' ? 1 : 0

    const blocks = fencedBlocks(tokens)
    // A block in a list item, by its whole lines or those of its code
    for (const block of blocks) {
        const fence = closedFence(value, block)
        if (!fence) continue
        const { code } = fence
        const isCode = from === code.start &&
            (to === code.end || to + newline === code.end)
        if (isCode || isSameRange(lines, fence)) {
            return unfence(value, fence, from, to + newline)
        }
    }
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
 * Remove the fences of a block. The same text of its code stays selected,
 * or all of the code where the selection was the whole block.
 */
function unfence (
    value:string,
    block:Fence,
    start:number,
    end:number,
):Formatted {
    const code = value.slice(block.code.start, block.code.end)
    const result = value.slice(0, block.start) + code +
        value.slice(block.end)
    if (start >= block.code.start) {
        const moved = block.code.start - block.start
        return {
            value:result,
            selStart:start - moved,
            // The newline before the closing fence can be selected too.
            selEnd:Math.min(end - moved, result.length),
        }
    }
    const newline = value[end - 1] === '\n' ? 1 : 0
    const selEnd = block.start + code.length + newline
    return {
        value:result,
        selStart:block.start,
        selEnd:Math.min(selEnd, result.length),
    }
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

/**
 * Take off the link that holds the selection and select its text, else
 * make the selection a link. A bare caret keeps its place in the text,
 * or goes to the end of it from the URL part. Without its brackets the
 * text can be a link of its own (`[[x]]`), which goes too.
 */
function toggleLink (value:string, start:number, end:number):Formatted {
    const link = linkAt(value, start, end)
    return link ?
        unwrapLink(value, start, end, link) :
        wrapLink(value, start, end)
}

function unwrapLink (
    value:string,
    start:number,
    end:number,
    link:Link,
):Formatted {
    const text = value.slice(link.text.start, link.text.end)
    const textEnd = link.start + text.length
    // The text moves back over the `[`.
    const caret = Math.min(start - 1, textEnd)
    const bare = start === end
    const selStart = bare ? caret : link.start
    const selEnd = bare ? caret : textEnd
    const result = value.slice(0, link.start) + text + value.slice(link.end)

    const next = linkAt(result, selStart, selEnd)
    return next ?
        unwrapLink(result, selStart, selEnd, next) :
        { value:result, selStart, selEnd }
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
