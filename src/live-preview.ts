import { tokenize, type Token, type Range } from './tokenizer.js'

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

const SPAN_CLOSE = '</span>'

function markerSpan (text:string):string {
    return `${spanOpen('md-marker')}${escapeHtml(text)}${SPAN_CLOSE}`
}

function tokenSpan (cls:string, inner:string):string {
    return `${spanOpen(cls)}${inner}${SPAN_CLOSE}`
}

const KIND_CLASS:Record<string, string> = {
    emphasis: 'md-em',
    strong: 'md-strong',
    'underline-bold': 'md-underline-bold',
    strikethrough: 'md-del',
    'inline-code': 'md-code',
    link: 'md-link',
    autolink: 'md-autolink',
    heading: 'md-heading',
    'thematic-break': 'md-hr',
    'fenced-code': 'md-fenced-code',
    blockquote: 'md-blockquote',
    'list-item': 'md-list-item',
    'task-list-item': 'md-task-list-item',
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
        start: Math.min(
            ...allRanges.map(r => r.start)
        ),
        end: Math.max(
            ...allRanges.map(r => r.end)
        ),
    }
}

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

        parts.push(renderToken(tk, value))
        cursor = span.end
    }

    if (cursor < value.length) {
        parts.push(escapeHtml(value.slice(cursor)))
    }

    return parts.join('')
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
            pos: m.start,
            type: 'marker-start',
            range: m,
        })
        events.push({
            pos: m.end,
            type: 'marker-end',
            range: m,
        })
    }

    for (const child of children) {
        const childSpan = tokenSpanRange(child)
        events.push({
            pos: childSpan.start,
            type: 'child-start',
            range: childSpan,
            token: child,
        })
        events.push({
            pos: childSpan.end,
            type: 'child-end',
            range: childSpan,
            token: child,
        })
    }

    events.sort((a, b) => {
        if (a.pos !== b.pos) return a.pos - b.pos
        const order = {
            'marker-end': 0,
            'child-end': 1,
            'marker-start': 2,
            'child-start': 3,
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
        parts.push(escapeHtml(
            value.slice(cursor, regionEnd)
        ))
    }

    return parts.join('')
}
