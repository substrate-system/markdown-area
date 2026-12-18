import { lex } from './bounded-lex.js'

/** What Enter does to a list item: the new value and caret. */
export interface ListEnter {
    value:string;
    caret:number;
    /** True when Enter ends an empty item instead of adding one. */
    exit:boolean;
}

interface Item {
    ordered:boolean;
    /** The first line of its `raw`, trimmed. */
    firstLine:string;
    task:boolean;
}

// A bullet or a number of at most nine digits, then a space or a tab
const MARKER = /^([ \t]*)(?:[-*+]|\d{1,9}[.)])[ \t]/

/**
 * What Enter does with the selection `start`..`end` in a list item, or
 * null where it is not a list edit. The line before the caret must hold
 * a list marker, `marked` must read the caret line as a list item, and
 * the edit must add exactly one item next to it, or remove the empty
 * one. `window` is a part of `value` that lexes on its own as it does in
 * the whole value; without it the whole value is lexed. The text below a
 * window reads as before only while the edit leaves the window's last
 * block alone (a new item can take in the lines under it, a broken fence
 * pairs with another), so otherwise the whole value is lexed too.
 */
export function listEnter (
    value:string,
    start:number,
    end:number,
    window:{ from:number; to:number }|null = null,
):ListEnter|null {
    const lineStart = value.lastIndexOf('\n', start - 1) + 1
    const line = value.slice(lineStart, start)
    const marker = MARKER.exec(line)
    if (!marker) return null
    const indent = marker[1]

    const oldLine = value.slice(lineStart, lineEndAt(value, start))
    const restEnd = lineEndAt(value, end)
    const rest = value.slice(end, restEnd)

    let { from, to } = window ?? { from:0, to:value.length }
    if (from > lineStart || to < restEnd) {
        from = 0
        to = value.length
    }
    const old = read(value.slice(from, to))
    if (!old) return null
    const item = old.lists.flat().find(it => it.firstLine === oldLine.trim())
    const prefix = item ? itemPrefix(item) : null
    if (!item || !prefix) return null
    const changesBelow = (edited:Reading) => {
        return to < value.length && edited.last !== old.last
    }

    const head = value.slice(from, lineStart)
    const tail = value.slice(end, to)
    const itemEmpty = item.firstLine.slice(prefix.length).trim() === ''
    const textEmpty = (line.slice(marker[0].length) + rest).trim() === ''

    if (itemEmpty && textEmpty) {
        const edited = read(head + tail)
        if (edited && changesBelow(edited)) return listEnter(value, start, end)
        if (!edited || count(edited.lists) !== count(old.lists) - 1) {
            return null
        }
        return {
            value:value.slice(0, lineStart) + value.slice(end),
            caret:lineStart,
            exit:true,
        }
    }

    // With the caret before the task box, the box goes to the new item
    const before = line.trimStart()
    const next = item.task && before.length < prefix.length ?
        item.firstLine[0] + ' ' :
        prefix.next
    const inserted = '\n' + indent + next
    const edited = read(head + line + inserted + tail)
    if (edited && changesBelow(edited)) return listEnter(value, start, end)
    if (!edited || count(edited.lists) !== count(old.lists) + 1) return null
    const a = before.trim()
    const b = (next + rest).trim()
    const adjacent = edited.lists.some(list => list.some((it, i) => {
        return it.firstLine === a && list[i + 1]?.firstLine === b
    }))
    if (!adjacent) return null

    return {
        value:value.slice(0, start) + inserted + value.slice(end),
        caret:start + inserted.length,
        exit:false,
    }
}

function lineEndAt (value:string, at:number):number {
    const newline = value.indexOf('\n', at)
    return newline === -1 ? value.length : newline
}

const count = (lists:Item[][]) => lists.reduce((n, l) => n + l.length, 0)

interface Reading {
    /** Every list as its items. */
    lists:Item[][];
    /** The type and `raw` of the last top-level block that is not space. */
    last:string;
}

/** How `marked` reads `source`, or null if it throws. */
function read (source:string):Reading|null {
    let tokens:any[]
    try {
        tokens = lex(source) as any[]
    } catch {
        return null
    }
    const lists:Item[][] = []
    collectLists(tokens, lists)
    let last = ''
    for (let i = tokens.length - 1; i >= 0 && !last; i--) {
        const tk = tokens[i]
        if (tk.type !== 'space') last = `${tk.type}\n${tk.raw}`
    }
    return { lists, last }
}

function collectLists (tokens:any[], out:Item[][]):void {
    for (const tk of tokens) {
        if (tk.type === 'list') {
            out.push(tk.items.map((it:any) => ({
                ordered:!!tk.ordered,
                firstLine:String(it.raw).split('\n')[0].trim(),
                task:!!it.task,
            })))
            for (const it of tk.items) collectLists(it.tokens ?? [], out)
        } else if (Array.isArray(tk.tokens)) {
            collectLists(tk.tokens, out)
        }
    }
}

/**
 * The length of an item's marker as written, its separator and task box
 * included, and the marker of the item after it: the same bullet, the
 * number plus one, an unchecked box.
 */
function itemPrefix (item:Item):{ length:number; next:string }|null {
    if (item.ordered) {
        const m = item.firstLine.match(/^(\d{1,9})([.)])( +|\t|$)/)
        if (!m) return null
        return {
            length:m[0].length,
            next:`${Number(m[1]) + 1}${m[2]} `,
        }
    }
    const m = item.firstLine.match(/^([-*+])( +|\t|$)/)
    if (!m) return null
    if (!item.task) return { length:m[0].length, next:`${m[1]} ` }
    const box = item.firstLine.slice(m[0].length)
        .match(/^\[[ xX]\]( +|\t|$)/)
    if (!box) return null
    return {
        length:m[0].length + box[0].length,
        next:`${m[1]} [ ] `,
    }
}
