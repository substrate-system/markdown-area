/**
 * The text of render markup, read with no DOM, so the render can check
 * it in Node and in the browser (ADR-027).
 *
 * It reads tags, comments and the common character references the way
 * the HTML parser does. Anything it cannot be sure of (a named reference
 * it does not know, `&#0;`, a raw text element, a tag left open, a
 * doctype) gives `null`, so the caller treats the markup as not
 * matching. It errs only that way: never a text the parser would not
 * give.
 */

const NAMED:Record<string, string> = {
    amp:'&',
    lt:'<',
    gt:'>',
    quot:'"',
    apos:'\'',
    nbsp:'\u00a0',
}

// Elements whose content is not read as markup, or is not in
// `textContent` of the parsed result.
const OPAQUE = new Set([
    'script', 'style', 'textarea', 'title', 'template', 'xmp', 'iframe',
    'noembed', 'noframes', 'noscript', 'plaintext', 'svg', 'math',
    'select', 'option', 'table',
])

const TAG = new RegExp(
    '<(/?)([A-Za-z][^\\s/>]*)' +
    '(?:\\s+[^\\s"\'>/=]+(?:\\s*=\\s*(?:"[^"]*"|\'[^\']*\'|' +
    '[^\\s"\'=<>`]+))?)*\\s*/?>',
    'y',
)
const REFERENCE = /&(?:#[xX]([0-9a-fA-F]{1,6})|#([0-9]{1,7})|([A-Za-z0-9]+));/y

export function markupText (html:string):string|null {
    const parts:string[] = []
    let text = 0
    let i = 0
    // The next `<` and `&` at or after `i`, searched again only once `i`
    // passes them: a fresh search each step reads the rest of the markup
    // per escaped character, which is quadratic.
    let lt = -2
    let amp = -2

    while (i < html.length) {
        if (lt !== -1 && lt < i) lt = html.indexOf('<', i)
        if (amp !== -1 && amp < i) amp = html.indexOf('&', i)
        const next = lt === -1 ? amp :
            amp === -1 ? lt :
                Math.min(lt, amp)
        if (next === -1) break
        i = next
        const after = html.charCodeAt(i + 1)

        if (html[i] === '&') {
            // `&` before anything but a name or `#` is text.
            if (!isNameOrHash(after)) {
                i++
                continue
            }
            parts.push(html.slice(text, i))
            REFERENCE.lastIndex = i
            const found = REFERENCE.exec(html)
            if (!found) return null
            const char = reference(found)
            if (char === null) return null
            parts.push(char)
            i = text = REFERENCE.lastIndex
            continue
        }

        // `<` before anything but a letter, `/` or `!` is text.
        if (!isLetter(after) && after !== 0x2f && after !== 0x21) {
            i++
            continue
        }
        parts.push(html.slice(text, i))
        if (html.startsWith('<!--', i)) {
            const close = html.indexOf('-->', i + 4)
            if (close === -1) return null
            const body = html.slice(i + 4, close)
            if (body.startsWith('>') || body.startsWith('->')) return null
            i = text = close + 3
            continue
        }
        TAG.lastIndex = i
        const tag = TAG.exec(html)
        if (!tag) return null
        if (OPAQUE.has(tag[2].toLowerCase())) return null
        i = text = TAG.lastIndex
    }

    parts.push(html.slice(text))
    return parts.join('')
}

function reference (found:RegExpExecArray):string|null {
    const [, hex, decimal, name] = found
    if (name !== undefined) {
        return Object.hasOwn(NAMED, name) ? NAMED[name] : null
    }
    const code = parseInt(hex ?? decimal, hex === undefined ? 10 : 16)
    // The parser replaces these, so the text would not be the code's.
    if (
        code === 0 ||
        code > 0x10ffff ||
        (code >= 0xd800 && code <= 0xdfff) ||
        (code >= 0x80 && code <= 0x9f)
    ) return null
    return String.fromCodePoint(code)
}

function isLetter (code:number):boolean {
    return (code >= 0x41 && code <= 0x5a) || (code >= 0x61 && code <= 0x7a)
}

function isNameOrHash (code:number):boolean {
    return isLetter(code) || (code >= 0x30 && code <= 0x39) || code === 0x23
}
