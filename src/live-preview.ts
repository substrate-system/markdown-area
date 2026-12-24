import {
    tokenizeBlocks,
    retokenizeBlocks,
    type Block,
    type Token,
    type Range
} from './tokenizer.js'
import { markupText } from './markup-text.js'

const SPAN_CLOSE = '</span>'

/**
 * Renders the token text of a fenced code block as HTML. The returned
 * HTML's text content must equal `code` exactly (ADR-019), with every
 * character escaped as needed -- the output is inserted as markup and
 * is not verified. Return `null` to render the block as plain text. A
 * throw is treated the same way.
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
    for (const watcher of [...watchers]) {
        // An earlier watcher may have unsubscribed this one.
        if (!watchers.has(watcher)) continue
        try {
            watcher(highlighter)
        } catch (error) {
            report(error)
        }
    }
}

/** Report an error as uncaught, without stopping the caller. */
function report (error:unknown):void {
    // Node has no `reportError` global.
    if (typeof reportError === 'function') {
        reportError(error)
    } else {
        queueMicrotask(() => { throw error })
    }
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
    try {
        watcher(currentHighlighter)
    } catch (error) {
        // The caller gets no stop function, so nothing else could
        // remove this watcher.
        watchers.delete(watcher)
        throw error
    }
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
    image:'md-image',
    comment:'md-comment',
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

/** A top-level block and its markup. See `Block` in the tokenizer. */
export interface Segment extends Block {
    html:string;
}

/**
 * Wrap the markdown source in styled spans for the live preview,
 * keeping the text itself unchanged.
 *
 * @param value The markdown source (the host's value).
 * @returns HTML whose text content equals `value`.
 */
export function renderPreview (value:string):string {
    return renderSegments(value).map(segment => segment.html).join('')
}

/**
 * Render the value one top-level block at a time. The segments' markup,
 * joined, is `renderPreview(value)`. A token can reach past its block (an
 * indented code block takes the newline after it), so a segment's text is
 * not always exactly its range.
 */
export function renderSegments (value:string):Segment[] {
    const blocks = tokenizeBlocks(value)
    const toRaw = rawOffsets(value)
    let cursor = 0

    return blocks.map((block, i) => {
        const limit = limitOf(blocks, i, value, toRaw)
        const rendered = renderBlock(block, value, cursor, limit, toRaw)
        cursor = rendered.end

        return { ...block, html:rendered.html }
    })
}

/**
 * `renderSegments(value)`, reusing what it can of `previous`, the render
 * of `previousValue` with the same highlighter. Only the blocks the edit
 * can affect are tokenized, rendered and highlighted (ADR-024).
 */
export function rerenderSegments (
    previousValue:string,
    previous:Segment[],
    value:string,
):Segment[] {
    const { blocks, head, tail } = retokenizeBlocks(
        previousValue, previous, value,
    )
    // With a CR, markup is cut at offsets that depend on everything
    // above the block, so none of it can be kept.
    const reuse = !previousValue.includes('\r') && !value.includes('\r')
    const toRaw = rawOffsets(value)
    let cursor = 0

    return blocks.map((block, i) => {
        const limit = limitOf(blocks, i, value, toRaw)
        const fromEnd = blocks.length - i
        const j = !reuse ? -1 :
            i < head ? i :
                fromEnd <= tail ? previous.length - fromEnd : -1

        if (j !== -1) {
            // The markup is the same if it starts and stops where it
            // did, relative to the block.
            const delta = block.tokenStart - previous[j].tokenStart
            const oldLimit = limitOf(previous, j, previousValue, same)
            const oldFrom = j === 0 ? 0 : endOf(
                previous[j - 1],
                limitOf(previous, j - 1, previousValue, same),
            )
            if (cursor === oldFrom + delta && limit === oldLimit + delta) {
                cursor = endOf(block, limit)
                return { ...block, html:previous[j].html }
            }
        }

        const rendered = renderBlock(block, value, cursor, limit, toRaw)
        cursor = rendered.end

        return { ...block, html:rendered.html }
    })
}

/** Maps a token offset to an offset in the value as given. */
type ToRaw = (offset:number) => number

const same:ToRaw = offset => offset

/** Token offsets count a CRLF as one character; this undoes that. */
function rawOffsets (value:string):ToRaw {
    // The token offset of each CRLF's newline
    const pairs:number[] = []
    for (const match of value.matchAll(/\r\n/g)) {
        pairs.push(match.index - pairs.length)
    }
    if (!pairs.length) return same

    return offset => {
        let low = 0
        let high = pairs.length
        while (low < high) {
            const mid = (low + high) >> 1
            if (pairs[mid] < offset) low = mid + 1
            else high = mid
        }
        return offset + low
    }
}

function rawRange (range:Range, toRaw:ToRaw):Range {
    return { start:toRaw(range.start), end:toRaw(range.end) }
}

function rawToken (tk:Token, toRaw:ToRaw):Token {
    return {
        ...tk,
        markers:tk.markers.map(m => rawRange(m, toRaw)),
        text:rawRange(tk.text, toRaw),
        lines:tk.lines?.map(line => rawRange(line, toRaw)),
        children:tk.children?.map(child => rawToken(child, toRaw)),
    }
}

/** Where the markup of block `i` should stop, in the value as given. */
function limitOf (
    blocks:Block[],
    i:number,
    value:string,
    toRaw:ToRaw,
):number {
    const next = blocks[i + 1]
    return next ? toRaw(cutBefore(next)) : value.length
}

/** Where the markup of a block does stop: `renderBlock`'s `end`. */
function endOf (block:Block, limit:number):number {
    const last = block.tokens[block.tokens.length - 1]
    return last ? Math.max(limit, tokenSpanRange(last).end) : limit
}

/**
 * Where the markup before `block` stops, in the same coordinates as the
 * token offsets. That is the block's start, unless its first token reaches
 * back past it. No token is known to, but a range before its block must
 * not be drawn twice.
 */
function cutBefore (block:Block):number {
    const first = block.tokens[0]
    if (!first) return block.tokenStart
    return Math.min(block.tokenStart, tokenSpanRange(first).start)
}

/**
 * Render the value from `from` up to `limit`, where the next block starts.
 * `end` is where the markup actually stopped. All three are offsets in the
 * value as given.
 */
function renderBlock (
    block:Block,
    value:string,
    from:number,
    limit:number,
    toRaw:ToRaw,
):{ html:string; end:number } {
    const parts:string[] = []
    let cursor = from
    const tokens = toRaw === same ?
        block.tokens :
        block.tokens.map(tk => rawToken(tk, toRaw))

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

    if (cursor < limit) {
        parts.push(escapeHtml(value.slice(cursor, limit)))
        cursor = limit
    }

    // The safety net (ADR-027): markup that would show other text than
    // its range shows the range as plain text. Both are in the value's
    // own coordinates, so a CRLF or a token that reaches past `limit`
    // does not trip it.
    const html = parts.join('')
    const text = value.slice(from, cursor)
    return {
        html:markupText(html) === text ? html : escapeHtml(text),
        end:cursor,
    }
}

/**
 * Render a fenced code block with the installed highlighter, or return
 * `null` to render it as usual. Only a fence with an info string is
 * highlighted, and `lang` is the first word of that string. The code is
 * the token's text with LF line ends; the markup keeps the value's own.
 *
 * In a container, the code is the token's `lines`, and `held` are the
 * container's markers inside the token. The text between two lines (the
 * line end and the next line's prefix) takes the place of each newline
 * in the highlighted text.
 */
function renderHighlightedFence (
    tk:Token,
    value:string,
    held:Range[] = [],
):{ html:string; end:number }|null {
    if (!currentHighlighter) return null
    if (tk.kind !== 'fenced-code' || !tk.lang) return null
    const lang = tk.lang.trim().split(/\s+/)[0]
    if (!lang) return null

    const [open, close] = tk.markers
    const lines = tk.lines ?? [tk.text]
    const codeStart = lines[0].start
    const codeEnd = lines[lines.length - 1].end
    const source = lines.map(line => value.slice(line.start, line.end))
        .join('\n')
    const code = source.replace(/\r\n?/g, '\n')

    let highlighted:string|null
    try {
        highlighted = currentHighlighter.highlight(code, lang)
    } catch {
        return null
    }
    if (highlighted === null) return null
    if (tk.lines) {
        const gaps = lines.slice(1).map((line, i) => renderHeld(
            value, { start:lines[i].end, end:line.start }, held,
        ))
        highlighted = replaceNewlines(highlighted, gaps)
    } else if (code !== source) {
        highlighted = restoreLineEnds(highlighted, source)
    }

    const parts = [
        markerSpan(value.slice(open.start, open.end)),
        renderHeld(value, { start:open.end, end:codeStart }, held),
        highlighted,
    ]
    if (close) {
        parts.push(renderHeld(value, { start:codeEnd, end:close.start }, held))
        parts.push(markerSpan(value.slice(close.start, close.end)))
    }

    return {
        html:tokenSpan(KIND_CLASS['fenced-code'], parts.join('')),
        end:close ? close.end : codeEnd,
    }
}

/**
 * The text of `range`, with the parts in `held` drawn as markers. Each is
 * a marker of its own, as in a render with no highlighter: two quotes
 * above the code have two markers side by side on a line.
 */
function renderHeld (value:string, range:Range, held:Range[]):string {
    const parts:string[] = []
    let cursor = range.start
    for (const marker of [...held].sort((a, b) => a.start - b.start)) {
        const start = Math.max(marker.start, cursor)
        const end = Math.min(marker.end, range.end)
        if (start >= end) continue
        if (cursor < start) {
            parts.push(escapeHtml(value.slice(cursor, start)))
        }
        parts.push(markerSpan(value.slice(start, end)))
        cursor = end
    }
    if (cursor < range.end) {
        parts.push(escapeHtml(value.slice(cursor, range.end)))
    }
    return parts.join('')
}

/**
 * Give the newlines in the text of `html` the line ends that `source`
 * has, in order. Newlines inside tags and comments are not text.
 */
function restoreLineEnds (html:string, source:string):string {
    const ends = source.match(/\r\n?|\n/g) ?? []
    return replaceNewlines(html, ends)
}

/**
 * Replace the newlines in the text of `html` with `markup`, in order.
 * Newlines inside tags and comments are not text.
 */
function replaceNewlines (html:string, markup:string[]):string {
    let next = 0
    return html.replace(
        /<!--[\s\S]*?-->|<(?:[^>"']|"[^"]*"|'[^']*')*>|\n/g,
        found => found === '\n' ? markup[next++] ?? found : found,
    )
}

function collectRanges (tk:Token):Range[] {
    return [...tk.markers, tk.text]
}

/**
 * `held` are the markers of a container that lie inside a child token,
 * the prefixes of the lines it runs over.
 */
function renderToken (
    tk:Token,
    value:string,
    held:Range[] = [],
):string {
    if (BLOCK_KINDS.has(tk.kind)) {
        return renderBlockToken(tk, value, held)
    }
    return renderInlineToken(tk, value, held)
}

/** The parts of `range` that no range of `holes` covers. */
function without (range:Range, holes:Range[]):Range[] {
    const pieces:Range[] = []
    let from = range.start
    for (const h of [...holes].sort((a, b) => a.start - b.start)) {
        if (h.end <= from || h.start >= range.end) continue
        if (h.start === h.end) continue
        if (h.start > from) pieces.push({ start:from, end:h.start })
        from = h.end
    }
    if (from < range.end) pieces.push({ start:from, end:range.end })
    return pieces
}

/**
 * Ranges ordered by start, to find the ones that overlap a range without
 * testing every one. A quote has a marker and a child on each line, so
 * testing each against each is quadratic in its lines.
 */
interface RangeIndex {
    ranges:Range[];
    /** Indexes into `ranges`, ordered by start. */
    order:number[];
    /** The greatest end among `order[0..i]`. */
    reach:number[];
}

function indexRanges (ranges:Range[]):RangeIndex {
    const order = ranges.map((_, i) => i)
    order.sort((a, b) => ranges[a].start - ranges[b].start)
    const reach:number[] = []
    let most = -Infinity
    for (const i of order) {
        most = Math.max(most, ranges[i].end)
        reach.push(most)
    }
    return { ranges, order, reach }
}

/**
 * The ranges of `index` that start before `range` ends and end after it
 * starts, in their given order.
 */
function overlapping (index:RangeIndex, range:Range):Range[] {
    const { ranges, order, reach } = index
    let low = 0
    let high = order.length
    while (low < high) {
        const middle = (low + high) >> 1
        if (ranges[order[middle]].start < range.end) low = middle + 1
        else high = middle
    }
    const found:number[] = []
    for (let i = low - 1; i >= 0 && reach[i] > range.start; i--) {
        if (ranges[order[i]].end > range.start) found.push(order[i])
    }
    found.sort((a, b) => a - b)
    return found.map(i => ranges[i])
}

/** `ranges.flatMap(r => without(r, holes))`, near-linear in both. */
function withoutAll (ranges:Range[], holes:Range[]):Range[] {
    const index = indexRanges(holes)
    return ranges.flatMap(r => without(r, overlapping(index, r)))
}

function renderInlineToken (
    tk:Token,
    value:string,
    held:Range[] = [],
):string {
    const cls = KIND_CLASS[tk.kind] ?? 'md-unknown'

    const prefixes = withoutAll(held, tk.markers)
    const markers = [...tk.markers, ...prefixes]
    const ranges = held.length ?
        [...markers, ...without(tk.text, held)] :
        collectRanges(tk)
    // An empty text range sorts before a marker that starts where it
    // does, or the cursor would step back over the marker.
    ranges.sort((a, b) => a.start - b.start || a.end - b.end)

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
        const isMarker = markers.some(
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
    held:Range[],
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
        [...tk.markers, ...withoutAll(held, tk.markers)],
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

    // A child over a line break takes in the container's markers on its
    // later lines, and draws them as markers inside itself. A marker that
    // a child only partly covers (a tab) is cut at the child's edge.
    const spans = children.map(tokenSpanRange)
    const outside = withoutAll(markers, spans)
    const markerIndex = indexRanges(markers)

    for (const m of outside) {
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
            const held = overlapping(markerIndex, ev.range).map(m => ({
                start:Math.max(m.start, ev.range.start),
                end:Math.min(m.end, ev.range.end),
            })).filter(m => m.start < m.end)
            const fence = renderHighlightedFence(ev.token!, value, held)
            parts.push(fence ? fence.html : renderToken(ev.token!, value, held))
            cursor = ev.range.end
        }
    }

    if (cursor < regionEnd) {
        parts.push(escapeHtml(value.slice(cursor, regionEnd)))
    }

    return parts.join('')
}

/** The text escaping of `renderPreview`, shared with the serializer. */
export function escapeHtml (text:string):string {
    return text
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
}

function spanOpen (cls:string):string {
    return `<span class="${cls}">`
}
