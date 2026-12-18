/**
 * `marked`'s reading of a value's lists, for the suites that check Enter
 * (AGENTS.md "List continuation and exit": `marked` is the judge of what
 * is a list item). Items are found by their first line, at any depth.
 */
import { Lexer } from 'marked'

export interface ListItemInfo {
    ordered:boolean;
    /** The first line of its `raw`, trimmed: marked trims the end of
     * the last item's `raw`. */
    firstLine:string;
    task:boolean;
    checked:boolean;
}

/** Every list as its items, depth first, through any container. */
function collectLists (tokens:any[], out:ListItemInfo[][]):void {
    for (const tk of tokens) {
        if (tk.type === 'list') {
            out.push(tk.items.map((it:any) => ({
                ordered:!!tk.ordered,
                firstLine:String(it.raw).split('\n')[0].trim(),
                task:!!it.task,
                checked:!!it.checked,
            })))
            for (const it of tk.items) collectLists(it.tokens ?? [], out)
        } else if (Array.isArray(tk.tokens)) {
            collectLists(tk.tokens, out)
        }
    }
}

/** Every list in `value` as its items. Throws where `marked` throws. */
export function listsOf (value:string):ListItemInfo[][] {
    const out:ListItemInfo[][] = []
    collectLists(Lexer.lex(value, { gfm:true }) as any[], out)
    return out
}

/**
 * An item's marker as written (`length`, spaces included) and the marker
 * the next item gets: the same bullet, the number plus one, an unchecked
 * task box. `null` when the first line does not start as marked says.
 */
export function itemPrefix (
    item:ListItemInfo
):{ length:number; next:string }|null {
    if (item.ordered) {
        const m = item.firstLine.match(/^(\d+)([.)])( +|\t|$)/)
        if (!m) return null
        return {
            length:m[0].length,
            next:`${BigInt(m[1]) + 1n}${m[2]} `,
        }
    }
    const m = item.firstLine.match(/^([-*+])( +|\t|$)/)
    if (!m) return null
    if (item.task) {
        const box = item.firstLine.slice(m[0].length)
            .match(/^\[[ xX]\]( +|\t|$)/)
        if (!box) return null
        return {
            length:m[0].length + box[0].length,
            next:`${m[1]} [ ] `,
        }
    }
    return { length:m[0].length, next:`${m[1]} ` }
}

export const countItems = (ls:ListItemInfo[][]) =>
    ls.reduce((n, l) => n + l.length, 0)
