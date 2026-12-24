import type { Format } from './format.js'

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
    /** The marker of a blank line. Without it, those are left alone. */
    blank?:string;
}

// A list marker with its task box, if it has one
const LIST =
    /^([ \t]*)(?:[-*+]|\d{1,9}[.)])(?:[ \t]|$)(?:\[[ xX]\](?:[ \t]|$))?/

export const heading = lineFormat({
    marker:() => '### ',
    has:/^( {0,3})###(?:[ \t]|$)/,
})

export const quote = lineFormat({
    marker:() => '> ',
    has:/^( {0,3})> ?/,
    blank:'>',
})

export const unorderedList = lineFormat({
    marker:() => '- ',
    has:/^([ \t]*)-(?:[ \t]|$)(?!\[[ xX]\](?:[ \t]|$))/,
    list:true,
})

export const orderedList = lineFormat({
    marker:n => `${n}. `,
    has:/^([ \t]*)\d{1,9}\.(?:[ \t]|$)(?!\[[ xX]\](?:[ \t]|$))/,
    list:true,
    numbered:true,
})

export const taskList = lineFormat({
    marker:() => '- [ ] ',
    has:/^([ \t]*)-[ \t]\[[ xX]\](?:[ \t]|$)/,
    list:true,
})

/** The start of the line that holds `pos`. */
export function lineStart (value:string, pos:number):number {
    return pos === 0 ? 0 : value.lastIndexOf('\n', pos - 1) + 1
}

/** The end of the line that holds `pos`, before its newline. */
export function lineEnd (value:string, pos:number):number {
    const end = value.indexOf('\n', pos)
    return end === -1 ? value.length : end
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
        const from = lineStart(value, start)
        // A selection that ends at a line's start has none of its text
        const last = end > start && value[end - 1] === '\n' ? end - 1 : end
        const to = lineEnd(value, last)
        const edits = lineEdits(value.slice(from, to).split('\n'), options)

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
            if (start >= at) selStart = Math.max(start, after) + moved
            if (end > at || (end === at && end === start)) {
                selEnd = Math.max(end, after) + moved
            } else if (end === at) {
                selEnd = result.length - edit.marker.length
            }
        }
        return { value:result + value.slice(done), selStart, selEnd }
    }
}

/** The edit of each line, its `at` counted from the first line's start. */
function lineEdits (lines:string[], options:LineMarker):Edit[] {
    const { marker, has, list, numbered, blank } = options
    const isBlank = (line:string) => !line.trim()
    const skipped = (line:string) => blank === undefined && isBlank(line)
    const remove = lines.every(line => skipped(line) || has.test(line))

    const edits:Edit[] = []
    let count = 0
    let offset = 0
    for (const line of lines) {
        const own = has.exec(line)
        const old = remove ? own : list ? LIST.exec(line) : null
        const indent = list ? line.length - line.trimStart().length : 0
        const at = old ? old[1].length : indent
        if (!skipped(line) && (remove || numbered || !own)) {
            edits.push({
                at:offset + at,
                cut:old ? old[0].length - at : 0,
                marker:remove ?
                    '' :
                    (isBlank(line) && blank) || marker(++count),
            })
        }
        offset += line.length + 1
    }
    return edits
}
