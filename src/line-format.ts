import type { Format, FormatCommand } from './format.js'
import type { Range } from './tokenizer.js'

/** How a line command marks a line. */
interface LineMarker {
    /** The marker of the nth marked line, counted from 1. */
    marker:(n:number) => string;
    /**
     * A line that has the marker. Group 1 is the text before the marker,
     * and the match ends where the marker does.
     */
    has:RegExp;
    /** A list marker goes after the line's indent, so nesting is kept. */
    list?:boolean;
    /** The marker counts, so a line that has one is marked again. */
    numbered?:boolean;
    /**
     * The marker of a blank line. Without it, those are left alone, but
     * for the empty line of a bare caret, which gets the plain marker.
     */
    blank?:string;
}

// A list marker with its task box, if it has one
const LIST =
    /^([ \t]*)(?:[-*+]|\d{1,9}[.)])(?:[ \t]|$)(?:\[[ xX]\](?:[ \t]|$))?/

const HEADING:LineMarker = {
    marker:() => '### ',
    has:/^( {0,3})#{1,6}(?:[ \t]|$)/,
}

const QUOTE:LineMarker = {
    marker:() => '> ',
    has:/^( {0,3})> ?/,
    blank:'>',
}

const UNORDERED_LIST:LineMarker = {
    marker:() => '- ',
    has:/^([ \t]*)-(?:[ \t]|$)(?!\[[ xX]\](?:[ \t]|$))/,
    list:true,
}

const ORDERED_LIST:LineMarker = {
    marker:n => `${n}. `,
    has:/^([ \t]*)\d{1,9}\.(?:[ \t]|$)(?!\[[ xX]\](?:[ \t]|$))/,
    list:true,
    numbered:true,
}

const TASK_LIST:LineMarker = {
    marker:() => '- [ ] ',
    has:/^([ \t]*)-[ \t]\[[ xX]\](?:[ \t]|$)/,
    list:true,
}

export const heading = lineFormat(HEADING)
export const quote = lineFormat(QUOTE)
export const unorderedList = lineFormat(UNORDERED_LIST)
export const orderedList = lineFormat(ORDERED_LIST)
export const taskList = lineFormat(TASK_LIST)

/** Each line command's marker, in the order of `FormatCommand`. */
export const LINE_MARKERS:readonly [FormatCommand, LineMarker][] = [
    ['heading', HEADING],
    ['quote', QUOTE],
    ['unordered-list', UNORDERED_LIST],
    ['ordered-list', ORDERED_LIST],
    ['task-list', TASK_LIST],
]

/** The start of the line that holds `pos`. */
export function lineStart (value:string, pos:number):number {
    return pos === 0 ? 0 : value.lastIndexOf('\n', pos - 1) + 1
}

/** The end of the line that holds `pos`, before its newline. */
export function lineEnd (value:string, pos:number):number {
    const end = value.indexOf('\n', pos)
    return end === -1 ? value.length : end
}

/**
 * From the start of the first line that a selection touches to the end
 * of the last. One that ends at a line's start has none of its text.
 */
export function lineRange (value:string, start:number, end:number):Range {
    const last = end > start && value[end - 1] === '\n' ? end - 1 : end
    return { start:lineStart(value, start), end:lineEnd(value, last) }
}

/**
 * Whether every line the selection touches has the marker, so that the
 * command would take it off. Not where there is no line to act on.
 */
export function hasLineMarker (
    value:string,
    start:number,
    end:number,
    options:LineMarker,
):boolean {
    const touched = touchedLines(value, start, end)
    return allMarked(touched, options) &&
        !touched.lines.every(line => isSkipped(line, touched, options))
}

interface Touched {
    /** Where the first line starts. */
    from:number;
    lines:string[];
    /** A bare caret on a line with no more than spaces and tabs. */
    onEmptyLine:boolean;
}

/** The lines a selection touches. */
function touchedLines (
    value:string,
    start:number,
    end:number,
):Touched {
    const range = lineRange(value, start, end)
    const text = value.slice(range.start, range.end)
    return {
        from:range.start,
        lines:text.split('\n'),
        onEmptyLine:start === end && /^[ \t]*$/.test(text),
    }
}

/** Whether every line has the marker, but for the ones left alone. */
function allMarked (touched:Touched, options:LineMarker):boolean {
    return touched.lines.every(line => {
        return isSkipped(line, touched, options) || options.has.test(line)
    })
}

function isSkipped (
    line:string,
    { onEmptyLine }:Touched,
    { blank }:LineMarker,
):boolean {
    return blank === undefined && !onEmptyLine && !line.trim()
}

/** One line's change: `cut` characters at `at` become `marker`. */
interface Edit {
    at:number;
    cut:number;
    marker:string;
}

/**
 * A command that marks each line the selection touches, or takes the
 * marker off where they all have it. The selection keeps covering the
 * same text.
 */
function lineFormat (options:LineMarker):Format {
    return (value, start, end) => {
        const touched = touchedLines(value, start, end)
        const { from, onEmptyLine } = touched
        const edits = lineEdits(touched, options)

        let result = value.slice(0, from)
        let done = from
        let selStart = start
        let selEnd = end
        for (const edit of edits) {
            const at = from + edit.at
            const after = at + edit.cut
            result += value.slice(done, at) + edit.marker
            done = after
            // How far the text behind the marker has moved so far
            const moved = result.length - after
            // On an empty line the caret goes behind the marker, also
            // from inside the indent in front of it.
            if (start >= at || onEmptyLine) {
                selStart = Math.max(start, after) + moved
            }
            if (end > at || onEmptyLine || (end === at && end === start)) {
                selEnd = Math.max(end, after) + moved
            } else if (end === at) {
                selEnd = result.length - edit.marker.length
            }
        }
        return { value:result + value.slice(done), selStart, selEnd }
    }
}

/** The edit of each line, its `at` counted from the first line's start. */
function lineEdits (touched:Touched, options:LineMarker):Edit[] {
    const { marker, has, list, numbered, blank } = options
    const remove = allMarked(touched, options)

    const edits:Edit[] = []
    let count = 0
    let offset = 0
    for (const line of touched.lines) {
        const own = has.exec(line)
        const old = remove ? own : list ? LIST.exec(line) : null
        const indent = list ? line.length - line.trimStart().length : 0
        const at = old ? old[1].length : indent
        const skipped = isSkipped(line, touched, options)
        if (!skipped && (remove || numbered || !own)) {
            edits.push({
                at:offset + at,
                cut:old ? old[0].length - at : 0,
                marker:remove ?
                    '' :
                    (!line.trim() && blank) || marker(++count),
            })
        }
        offset += line.length + 1
    }
    return edits
}
