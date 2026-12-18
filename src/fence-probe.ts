import { lex } from './bounded-lex.js'

/**
 * Whether a mark put at `pos` lands in a fenced code block, or null if it
 * cannot be told. A mark in front of a line's quote marker or list indent
 * takes the line out of its container, so a position in the leading
 * blanks and `>` of a line is also asked about just after them.
 */
export function probeFence (value:string, pos:number):boolean|null {
    let mark = ''
    for (let cp = 0xE000; cp <= 0xF8FF; cp++) {
        const ch = String.fromCodePoint(cp)
        if (!value.includes(ch)) {
            mark = ch
            break
        }
    }
    if (!mark) return null

    const found = probeAt(value, pos, mark)
    if (found !== false) return found
    const lineStart = value.slice(0, pos).lastIndexOf('\n') + 1
    const prefix = /[ \t>]*/y
    prefix.lastIndex = lineStart
    prefix.exec(value)
    if (prefix.lastIndex > pos) {
        return probeAt(value, prefix.lastIndex, mark)
    }

    // An empty line in a list item: borrow the next line's indent.
    if (pos !== lineStart) return false
    const indent = /\n+([ \t]+)/y
    indent.lastIndex = pos
    const next = indent.exec(value)
    return next ? probeAt(value, pos, mark, next[1]) : false
}

function probeAt (
    value:string, pos:number, mark:string, indent = '',
):boolean|null {
    try {
        const tokens = lex(
            value.slice(0, pos) + indent + mark + value.slice(pos)
        )
        return holdsFence(tokens, mark)
    } catch {
        return null
    }
}

function holdsFence (tokens:any[], mark:string):boolean {
    return tokens.some(tk => {
        if (tk.type === 'code') {
            return tk.codeBlockStyle !== 'indented' &&
                String(tk.raw).includes(mark)
        }
        return (Array.isArray(tk.tokens) && holdsFence(tk.tokens, mark)) ||
            (Array.isArray(tk.items) && holdsFence(tk.items, mark))
    })
}
