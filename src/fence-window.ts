import type { Block } from './tokenizer.js'

/**
 * End after a nonblank lookahead block on a line boundary. At the end
 * of its input, `marked` can split whitespace off the preceding block.
 * A following setext underline can also change that block.
 */
export function fenceWindowEnd (
    value:string,
    blocks:ReadonlyArray<Pick<Block, 'start'|'end'>>,
    nextBlock:number,
):number {
    let index = Math.max(0, nextBlock)
    while (index < blocks.length) {
        const { start, end } = blocks[index]
        const blank = value.slice(start, end).trim() === ''
        const midLine = start > 0 && value[start - 1] !== '\n'
        if (!blank && !midLine && !underlineFollows(value, end)) {
            return end
        }
        index++
    }
    return value.length
}

const UNDERLINE = /^[ \t>]*(?:=+|-+)\s*$/
const BLANK = /^[ \t]*$/
// Lines `marked` never takes into the text of a setext heading: a list
// item, a fence, a quote, an ATX heading or a thematic break
const INTERRUPT = new RegExp('^ {0,3}(?:' + [
    '(?:[*+-]|\\d{1,9}[.)]) ',
    '```|~~~|>',
    '#{1,6}(?:\\s|$)',
    '(?:(?:-[\\t ]*){3,}|(?:_[ \\t]*){3,}|(?:\\*[ \\t]*){3,})$',
].join('|') + ')')

// The row under a table's header
const DELIMITER = /^ {0,3}\|?(?:[:\- ]*\|)+[:\- ]*$/
// A header row that reads as nothing else when a lex starts on it. An
// indented line or one like `<a>` would be read as code or HTML.
const HEADER = /^ {0,3}[^\s<]/

/**
 * Whether no setext heading that starts above the line at `at` runs on
 * past it: the line interrupts one, or it is a table's header row.
 */
export function interruptsAt (value:string, at:number):boolean {
    const newline = value.indexOf('\n', at)
    const line = value.slice(at, newline === -1 ? value.length : newline)
    if (UNDERLINE.test(line)) return false
    if (INTERRUPT.test(line)) return true
    if (newline === -1 || !HEADER.test(line)) return false
    const end = value.indexOf('\n', newline + 1)
    return end !== -1 && DELIMITER.test(value.slice(newline + 1, end))
}

const ATX_LIKE = /^#{1,6}[^# \t\n]/

/**
 * Whether a `#word` line may start a setext heading: an underline comes
 * before any line that ends the heading. One pass over the lines.
 */
export function atxLikeHeading (value:string):boolean {
    let open = false
    for (const line of value.split('\n')) {
        if (open && UNDERLINE.test(line)) return true
        if (BLANK.test(line) || INTERRUPT.test(line)) open = false
        else if (ATX_LIKE.test(line)) open = true
    }
    return false
}

/**
 * Whether a paragraph that reaches `from` could run on to a setext
 * underline. It can make a heading of lines that start above `from`.
 */
export function underlineFollows (value:string, from:number):boolean {
    return underlineAfter(value, from) !== -1
}

/** Where the line of that underline starts, or -1 if there is none. */
export function underlineAfter (value:string, from:number):number {
    let start = from
    // `from` may be just before the newline that ends a line above it
    if (start > 0 && value[start - 1] !== '\n' && value[start] === '\n') {
        start++
    }
    while (start < value.length) {
        const newline = value.indexOf('\n', start)
        const end = newline === -1 ? value.length : newline
        const line = value.slice(start, end)
        if (UNDERLINE.test(line)) return start
        if (BLANK.test(line) || INTERRUPT.test(line)) return -1
        start = end + 1
    }
    return -1
}
