import { tokenize, type Token, type Range } from './tokenizer.js'

const SPAN_CLOSE = '</span>'

/**
 * Renders the token text of a fenced code block as HTML. The returned
 * HTML's text content must equal `code` exactly (ADR-019), with every
 * character escaped as needed -- the output is inserted as markup and
 * is not verified. Return `null` to render the block as plain text.
 *
 * `subscribe` is optional. Its listener tells markdown areas that a
 * later `highlight()` call may return something new.
 */
export interface Highlighter {
    highlight(code:string, lang:string):string|null;
    subscribe?(listener:() => void):() => void;
}

let currentHighlighter:Highlighter|null = null
const watchers = new Set<(highlighter:Highlighter|null) => void>()

/**
 * Install the one highlighter for the page (per process in Node).
 * Pass `null` to uninstall it.
 */
export function useHighlighter (highlighter:Highlighter|null):void {
    currentHighlighter = highlighter
    for (const watcher of [...watchers]) watcher(highlighter)
}

/**
 * Call `watcher` now with the installed highlighter, and again each time
 * `useHighlighter` installs a new one. Returns a function that stops
 * watching. Markdown areas use it to stay subscribed to the current
 * highlighter only.
 */
export function watchHighlighter (
    watcher:(highlighter:Highlighter|null) => void
):() => void {
    watchers.add(watcher)
    watcher(currentHighlighter)
    return () => { watchers.delete(watcher) }
}

function markerSpan (text:string):string {
    return `${spanOpen('md-marker')}${escapeHtml(text)}${SPAN_CLOSE}`
}

function tokenSpan (cls:string, inner:string):string {
    return `${spanOpen(cls)}${inner}${SPAN_CLOSE}`
}

const KIND_CLASS:Record<string, string> = {
    emphasis:'md-em',
    strong:'md-strong',
    'underline-bold':'md-underline-bold',
    strikethrough:'md-del',
    'inline-code':'md-code',
    link:'md-link',
    autolink:'md-autolink',
    heading:'md-heading',
    'thematic-break':'md-hr',
    'fenced-code':'md-fenced-code',
    blockquote:'md-blockquote',
    'list-item':'md-list-item',
    'task-list-item':'md-task-list-item',
}

const BLOCK_KINDS = new Set([
    'heading',
    'thematic-break',
    'fenced-code',
    'blockquote',
    'list-item',
    'task-list-item',
])

function tokenSpanRange (tk:Token):Range {
    const allRanges = collectRanges(tk)
    return {
        start:Math.min(
            ...allRanges.map(r => r.start)
        ),
        end:Math.max(
            ...allRanges.map(r => r.end)
        ),
    }
}

/**
 * Wrap the markdown source in styled spans for the live preview,
 * keeping the text itself unchanged.
 *
 * @param value The markdown source (the host's value).
 * @returns HTML whose text content equals `value`.
 */
export function renderPreview (value:string):string {
    const tokens = tokenize(value)
    if (tokens.length === 0) {
        return escapeHtml(value)
    }

    const parts:string[] = []
    let cursor = 0

    for (const tk of tokens) {
        const span = tokenSpanRange(tk)

        if (cursor < span.start) {
            parts.push(escapeHtml(
                value.slice(cursor, span.start)
            ))
        }

        const fence = renderHighlightedFence(tk, value)
        parts.push(fence ? fence.html : renderToken(tk, value))
        cursor = fence ? fence.end : span.end
    }

    if (cursor < value.length) {
        parts.push(escapeHtml(value.slice(cursor)))
    }

    return parts.join('')
}

/**
 * Render a fenced code block with the installed highlighter, or return
 * `null` to render it as usual. Only a fence with an info string is
 * highlighted, and `lang` is the first word of that string. The code is
 * the lines between the fences, or the rest of the value when the block
 * is not closed (an unclosed fence is always top level, so it runs to
 * the end of the value).
 */
function renderHighlightedFence (
    tk:Token,
    value:string,
):{ html:string; end:number }|null {
    if (!currentHighlighter) return null
    if (tk.kind !== 'fenced-code' || !tk.lang) return null
    const lang = tk.lang.trim().split(/\s+/)[0]
    if (!lang) return null

    const [open, close] = tk.markers
    const codeStart = Math.min(tk.text.start, value.length)
    const codeEnd = close ? tk.text.end : value.length
    const code = value.slice(codeStart, codeEnd)

    const highlighted = currentHighlighter.highlight(code, lang)
    if (highlighted === null) return null

    const parts = [
        markerSpan(value.slice(open.start, open.end)),
        escapeHtml(value.slice(open.end, codeStart)),
        highlighted,
    ]
    if (close) {
        parts.push(escapeHtml(value.slice(codeEnd, close.start)))
        parts.push(markerSpan(value.slice(close.start, close.end)))
    }

    return {
        html:tokenSpan(KIND_CLASS['fenced-code'], parts.join('')),
        end:close ? close.end : value.length,
    }
}

function collectRanges (tk:Token):Range[] {
    return [...tk.markers, tk.text]
}

function renderToken (tk:Token, value:string):string {
    if (BLOCK_KINDS.has(tk.kind)) {
        return renderBlockToken(tk, value)
    }
    return renderInlineToken(tk, value)
}

function renderInlineToken (
    tk:Token,
    value:string,
):string {
    const cls = KIND_CLASS[tk.kind] ?? 'md-unknown'

    const ranges = collectRanges(tk)
    ranges.sort((a, b) => a.start - b.start)

    const tokenStart = Math.min(
        ...ranges.map(r => r.start)
    )
    const tokenEnd = Math.max(
        ...ranges.map(r => r.end)
    )

    const inner:string[] = []
    let cursor = tokenStart

    for (const r of ranges) {
        if (cursor < r.start) {
            inner.push(escapeHtml(
                value.slice(cursor, r.start)
            ))
        }
        const text = value.slice(r.start, r.end)
        const isMarker = tk.markers.some(
            m => m.start === r.start && m.end === r.end
        )
        inner.push(
            isMarker ?
                markerSpan(text) :
                escapeHtml(text)
        )
        cursor = r.end
    }

    if (cursor < tokenEnd) {
        inner.push(escapeHtml(
            value.slice(cursor, tokenEnd)
        ))
    }

    return tokenSpan(cls, inner.join(''))
}

function renderBlockToken (
    tk:Token,
    value:string,
):string {
    let cls = KIND_CLASS[tk.kind] ?? 'md-unknown'
    if (tk.kind === 'heading' && tk.depth) {
        cls += ` md-h${tk.depth}`
    }
    const span = tokenSpanRange(tk)
    const children = tk.children ?? []

    const inner = renderRegionWithChildren(
        value,
        span.start,
        span.end,
        tk.markers,
        children,
    )

    return tokenSpan(cls, inner)
}

function renderRegionWithChildren (
    value:string,
    regionStart:number,
    regionEnd:number,
    markers:Range[],
    children:Token[],
):string {
    const events:Array<{
        pos:number;
        type:'marker-start'|'marker-end'
            |'child-start'|'child-end';
        range:Range;
        token?:Token;
    }> = []

    for (const m of markers) {
        events.push({
            pos:m.start,
            type:'marker-start',
            range:m,
        })
        events.push({
            pos:m.end,
            type:'marker-end',
            range:m,
        })
    }

    for (const child of children) {
        const childSpan = tokenSpanRange(child)
        events.push({
            pos:childSpan.start,
            type:'child-start',
            range:childSpan,
            token:child,
        })
        events.push({
            pos:childSpan.end,
            type:'child-end',
            range:childSpan,
            token:child,
        })
    }

    events.sort((a, b) => {
        if (a.pos !== b.pos) return a.pos - b.pos
        const order = {
            'marker-end':0,
            'child-end':1,
            'marker-start':2,
            'child-start':3,
        }
        return order[a.type] - order[b.type]
    })

    const parts:string[] = []
    let cursor = regionStart
    let inMarker = false

    for (const ev of events) {
        if (ev.type === 'marker-start') {
            if (cursor < ev.pos) {
                parts.push(escapeHtml(
                    value.slice(cursor, ev.pos)
                ))
            }
            inMarker = true
            cursor = ev.pos
        } else if (ev.type === 'marker-end') {
            parts.push(markerSpan(
                value.slice(cursor, ev.pos)
            ))
            inMarker = false
            cursor = ev.pos
        } else if (ev.type === 'child-start') {
            if (!inMarker && cursor < ev.pos) {
                parts.push(escapeHtml(
                    value.slice(cursor, ev.pos)
                ))
            }
            parts.push(renderToken(ev.token!, value))
            cursor = ev.range.end
        }
    }

    if (cursor < regionEnd) {
        parts.push(escapeHtml(value.slice(cursor, regionEnd)))
    }

    return parts.join('')
}

function escapeHtml (text:string):string {
    return text
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
}

function spanOpen (cls:string):string {
    return `<span class="${cls}">`
}
