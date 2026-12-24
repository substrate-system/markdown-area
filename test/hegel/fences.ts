/**
 * Hegel properties for fenced code, container child tokens and the undo
 * stack's retention (Node).
 *
 * Catalog properties: fence-close-rule-agrees-with-marked,
 * in-fenced-code-agrees-with-marked, container-child-token-on-its-own-line,
 * long-run-history-retention-bounded (the pure `UndoHistory` half).
 *
 * `marked`'s `Lexer.lex` (gfm: true) is the independent oracle.
 *
 * Run alone from the repo root:
 *
 *     npx esbuild ./test/hegel/fences.ts --bundle --format=esm \
 *         --platform=node --external:@hegeldev/hegel \
 *         --loader:.css=empty | node --input-type=module -
 */
import * as gs from '@hegeldev/hegel/generators'
import { Lexer } from 'marked'
import {
    tokenize,
    inFencedCode,
    type Token,
} from '../../src/tokenizer.js'
import {
    UndoHistory,
    type HistoryEntry,
} from '../../src/history.js'
import { property, assert, assertEqual } from './_property.js'

// ---------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------

function lex (value:string):any[]|null {
    try {
        return Lexer.lex(value, { gfm:true }) as any[]
    } catch {
        // `marked` throws on a few malformed inputs.
        return null
    }
}

/**
 * Closed state of a fenced code token, from `marked` alone: re-lex the
 * token's raw text (trailing newlines cut) plus a sentinel line. If the
 * fence was open, the sentinel becomes code.
 */
function markedClosed (raw:string):boolean {
    // A run of `Z` longer than any in the raw text, so it cannot be code
    // that was already there.
    let z = 'ZZ'
    while (raw.includes(z)) z += 'Z'
    const probe = lex(raw.replace(/\n+$/, '') + '\n' + z)
    if (!probe) return false
    return probe[0]?.type === 'code' && !String(probe[0].text).includes(z)
}

// ---------------------------------------------------------------------
// Generators
// ---------------------------------------------------------------------

const FENCE_LINES = [
    '```', '~~~', '````', '~~~~', '``` ', '```\t', '``` x', '~~~ x',
    '```js', '```a`b', '    ```', '   ```', '  ```', ' ```', 'a', '',
    'b c', '\t```', '```` ', '~~~~~', '``', '`', '- ```', '> ```',
    '- a', '> a', '*x*',
] as const

/** 1-5 lines of fence-shaped lines, with an optional final newline. */
const fenceValue = gs.tuples(
    gs.arrays(gs.sampledFrom([...FENCE_LINES]), { minSize:1, maxSize:5 }),
    gs.booleans()
).map(([ls, nl]) => ls.join('\n') + (nl ? '\n' : ''))

const TOP_LINES = [
    '```', '~~~', '````', '``` ', '```js', '```a`b', '    ```', '   ```',
    '\t```', 'a', '', '  a', '  ```', '```x', '~~~~',
] as const

/** Top-level only lines (no container prefixes). */
const topValue = gs.tuples(
    gs.arrays(gs.sampledFrom([...TOP_LINES]), { minSize:1, maxSize:5 }),
    gs.booleans()
).map(([ls, nl]) => ls.join('\n') + (nl ? '\n' : ''))

/**
 * `marked` can give a nested quote's `text` with its markers mangled, so
 * the line oracle below cannot always place its children; it then
 * reports a miss and the case is dropped, not judged.
 */
const CONTAINER_PREFIXES = [
    '', '> ', '>', '> > ', '- ', '  ', '1. ', '   ', '> - ', '>  ',
] as const

const CONTAINER_BODIES = [
    '```', '~~~', '````', 'a', 'b', '', '```js', 'x y', '~~~~',
    '    ```', '  ```',
] as const

interface Row { prefix:string, body:string }

const containerRow = gs.tuples(
    gs.sampledFrom([...CONTAINER_PREFIXES]),
    gs.sampledFrom([...CONTAINER_BODIES])
).map(([prefix, body]):Row => ({ prefix, body }))

/**
 * A line whose end the line oracle can judge. Fence lines and blank
 * lines are decided by the probe.
 */
const judgedRow = gs.tuples(
    gs.sampledFrom([...CONTAINER_PREFIXES]),
    gs.sampledFrom(CONTAINER_BODIES.filter(body => {
        return !/^ *(`{3,}|~{3,})/.test(body) && !/^\s*$/.test(body)
    }))
).map(([prefix, body]):Row => ({ prefix, body }))

/**
 * Two to five rows and the index of a judged one among them. Drawing
 * that row apart, in place of rejecting the cases where a drawn index
 * lands on a fence or blank line, keeps most cases.
 */
const containerRows = gs.tuples(
    gs.arrays(containerRow, { minSize:1, maxSize:4 }),
    judgedRow,
    gs.integers({ minValue:0, maxValue:4 })
).map(([others, judged, at]) => {
    const line = Math.min(at, others.length)
    const rows = [...others.slice(0, line), judged, ...others.slice(line)]
    return { rows, line }
})

// ---------------------------------------------------------------------
// fence-close-rule-agrees-with-marked
// ---------------------------------------------------------------------

/** Top-level non-indented `code` tokens of `marked`, in order. */
function markedFences (blocks:any[]):any[] {
    return blocks.filter(t => t.type === 'code')
}

property(
    'fence-close-rule-agrees-with-marked: closed state and token count',
    tc => {
        const value = tc.draw(fenceValue, 'value')
        const blocks = lex(value)
        tc.assume(blocks !== null)
        const marked = markedFences(blocks!)
        const ours = tokenize(value).filter(t => t.kind === 'fenced-code')
        assertEqual(ours.length, marked.length, 'fenced-code token count')
        marked.forEach((m, i) => {
            // Indented code is tokenized as a fence-less `fenced-code`.
            if (m.codeBlockStyle === 'indented') return
            const closed = markedClosed(m.raw)
            assertEqual(
                ours[i].markers.length > 1,
                closed,
                `close marker present (marked closed=${closed}) in ` +
                    JSON.stringify(value)
            )
        })
    },
    { weight:5 }
)

property(
    'fence-close-rule-agrees-with-marked: text range equals code.text',
    tc => {
        const value = tc.draw(fenceValue, 'value')
        const blocks = lex(value)
        tc.assume(blocks !== null)
        const marked = markedFences(blocks!)
        const ours = tokenize(value).filter(t => t.kind === 'fenced-code')
        tc.assume(ours.length === marked.length)
        marked.forEach((m, i) => {
            if (m.codeBlockStyle === 'indented') return
            const opener = String(m.raw).split('\n')[0]
            const indent = opener.match(/^ */)![0].length
            const slice = value.slice(ours[i].text.start, ours[i].text.end)
            const strip = new RegExp(`^[ \\t]{0,${indent}}`)
            const got = slice.split('\n')
                .map(l => l.replace(strip, ''))
                .join('\n')
                .replace(/\n+$/, '')
            assertEqual(
                got,
                String(m.text).replace(/\n+$/, ''),
                'text slice vs marked code.text for ' +
                    JSON.stringify(value)
            )
        })
    },
    { weight:5 }
)

// ---------------------------------------------------------------------
// in-fenced-code-agrees-with-marked
// ---------------------------------------------------------------------

/**
 * Top-level oracle: the character ranges inside non-indented `code`
 * tokens. An open fence runs to the end of the value. Fence lines
 * themselves are skipped by the caller.
 */
property(
    'in-fenced-code-agrees-with-marked: top-level positions',
    tc => {
        const value = tc.draw(topValue, 'value')
        const blocks = lex(value)
        tc.assume(blocks !== null)
        tc.assume(
            !blocks!.some(t => t.type === 'blockquote' || t.type === 'list')
        )
        const spans:Array<[number, number, string]> = []
        let off = 0
        for (const t of blocks!) {
            if (t.type === 'code' && t.codeBlockStyle !== 'indented') {
                const closed = markedClosed(t.raw)
                spans.push([
                    off,
                    closed ? off + t.raw.length : value.length,
                    closed ? t.raw : 'x',
                ])
            }
            off += t.raw.length
        }
        const pos = tc.draw(
            gs.integers({ minValue:0, maxValue:value.length }),
            'pos'
        )
        const lineStart = value.lastIndexOf('\n', pos - 1) + 1
        const nlAt = value.indexOf('\n', pos)
        const lineEnd = nlAt < 0 ? value.length : nlAt
        // A position on a fence line is ambiguous: skip.
        tc.assume(
            !/^ {0,3}(`{3,}|~{3,})/.test(value.slice(lineStart, lineEnd))
        )
        const span = spans.find(([a, b]) => pos >= a && pos <= b)
        const expected = !!span && (
            (pos > span[0] && pos < span[1]) ||
            (pos === span[1] && !/\n$/.test(span[2]))
        )
        assertEqual(
            inFencedCode(value, pos),
            expected,
            `inFencedCode(${JSON.stringify(value)}, ${pos})`
        )
    },
    { weight:5 }
)

/**
 * Collect the value lines that `marked` puts in a non-indented fenced
 * code token, recursing through blockquotes and lists. A child's line is
 * found by searching its raw text in the parent's text, since sibling
 * raws do not always join without gaps. Returns the number of tokens it
 * could not place: with any, `out` is not to be trusted.
 */
/** Whether a `marked` token is, or contains, a fenced code block. */
function holdsFence (t:any):boolean {
    if (t.type === 'code' && t.codeBlockStyle !== 'indented') return true
    const kids = [
        ...(Array.isArray(t.tokens) ? t.tokens : []),
        ...(Array.isArray(t.items) ? t.items : []),
    ]
    return kids.some(holdsFence)
}

function codeLines (
    tokens:any[],
    text:string,
    base:number,
    out:Set<number>,
    lines:string[]
):number {
    let from = 0
    let misses = 0
    for (const t of tokens) {
        const raw = String(t.raw)
        const idx = text.indexOf(raw, from)
        const start = base + text.slice(0, idx).split('\n').length - 1
        // `marked` can give a quote's `text` with a line more or fewer
        // than the value has, so a token found there can be on another
        // line of the value. Its own lines must be the ones found.
        const found = idx >= 0 && raw.replace(/\n+$/, '').split('\n')
            .every((rawLine, l) => {
                const valueLine = lines[start + l]
                return valueLine !== undefined &&
                    valueLine.trim().endsWith(rawLine.trim())
            })
        if (!found) {
            // A token with no fence in it adds no code lines; only a
            // fence the oracle cannot place leaves it without a verdict.
            if (holdsFence(t)) misses++
            continue
        }
        from = idx + raw.length
        if (t.type === 'code' && t.codeBlockStyle !== 'indented') {
            const n = raw.replace(/\n+$/, '').split('\n').length
            for (let l = 0; l < n; l++) out.add(start + l)
        }
        if (t.type === 'blockquote') {
            misses += codeLines(t.tokens, String(t.text), start, out, lines)
        }
        if (t.type === 'list') {
            misses += codeLines(t.items, raw, start, out, lines)
        }
        if (t.type === 'list_item') {
            misses += codeLines(t.tokens, String(t.text), start, out, lines)
        }
    }
    return misses
}

property(
    'in-fenced-code-agrees-with-marked: container line ends',
    tc => {
        const { rows, line:li } = tc.draw(containerRows, 'rows')
        const value = rows.map(r => r.prefix + r.body).join('\n')
        const blocks = lex(value)
        tc.assume(blocks !== null)
        tc.assume(
            blocks!.some(t => t.type === 'blockquote' || t.type === 'list')
        )
        const inCode = new Set<number>()
        // The oracle could not place a token: no verdict for this value.
        tc.assume(
            codeLines(blocks!, value, 0, inCode, value.split('\n')) === 0
        )
        const end = rows.slice(0, li + 1)
            .reduce((n, r) => n + r.prefix.length + r.body.length + 1, 0) - 1
        assertEqual(
            inFencedCode(value, end),
            inCode.has(li),
            `inFencedCode at end of line ${li} of ` + JSON.stringify(value)
        )
    },
    { weight:5 }
)

property(
    'in-fenced-code-agrees-with-marked: quoted column 0',
    tc => {
        const depth = tc.draw(gs.integers({ minValue:1, maxValue:2 }), 'depth')
        const marker = '> '.repeat(depth)
        const rows = tc.draw(
            gs.arrays(gs.sampledFrom(['a', 'b', 'x y']), {
                minSize:1,
                maxSize:3,
            }),
            'rows'
        )
        // A quoted fence, its code lines, then the caret at column 0 of
        // the last code line, before its quote marker.
        const value = [marker + '```', ...rows.map(r => marker + r)]
            .join('\n')
        const pos = value.length - rows[rows.length - 1].length -
            marker.length
        // Column 0 of the line: before the quote marker.
        assertEqual(
            inFencedCode(value, pos),
            true,
            `inFencedCode at column 0 of ${JSON.stringify(value)}`
        )
    }
)

// ---------------------------------------------------------------------
// container-child-token-on-its-own-line
// ---------------------------------------------------------------------

const INLINE_PREFIXES = [
    '> ', '>', '>\t', '', '> > ', '>> ', '- ', '  ', ' ', '- [ ] ',
    '- [x] ', '1. ', '   ', '>  ', '\t',
] as const

const INLINE_BODIES = [
    '*a*', '**a**', '`a`', '~~a~~', 'a', '*a* *a*', '_a_',
] as const

const INLINE_COUNTS:Record<string, number> = {
    '*a*':1, '**a**':1, '`a`':1, '~~a~~':1, a:0, '*a* *a*':2, _a_:1,
}

const INLINE_KINDS = new Set([
    'emphasis', 'strong', 'underline-bold', 'strikethrough', 'inline-code',
])

const inlineRows = gs.arrays(
    gs.tuples(
        gs.sampledFrom([...INLINE_PREFIXES]),
        gs.sampledFrom([...INLINE_BODIES])
    ),
    { minSize:2, maxSize:4 }
)

/** Inline tokens in the tokenizer's output, container children too. */
function inlineKids (tokens:Token[], out:Token[]):void {
    for (const t of tokens) {
        if (INLINE_KINDS.has(t.kind)) out.push(t)
        if (t.children) inlineKids(t.children, out)
    }
}

/** Raw text of every inline token `marked` found, in a flat list. */
function markedInline (tokens:any[], out:string[]):void {
    const inl = (ts:any[]):void => {
        for (const t of ts) {
            if (['em', 'strong', 'del', 'codespan'].includes(t.type)) {
                out.push(t.raw)
            } else if (t.tokens) inl(t.tokens)
        }
    }
    for (const t of tokens) {
        if (['paragraph', 'text', 'heading'].includes(t.type) && t.tokens) {
            inl(t.tokens)
        }
        if (t.type === 'blockquote' || t.type === 'list_item') {
            markedInline(t.tokens, out)
        }
        if (t.type === 'list') markedInline(t.items, out)
    }
}

function checkChildren (
    tc:{ assume:(c:boolean) => void },
    rows:Array<[string, string]>
):void {
    const value = rows.map(r => r[0] + r[1]).join('\n')
    const blocks = lex(value)
    tc.assume(blocks !== null)
    // A first line indented four spaces or a tab is indented code.
    tc.assume(!blocks!.some(t => t.type === 'code'))
    const expected:string[] = []
    markedInline(blocks!, expected)
    const found:Token[] = []
    inlineKids(tokenize(value), found)
    const span = (c:Token) =>
        value.slice(c.markers[0].start, c.markers[c.markers.length - 1].end)
    const keys = found.map(c =>
        `${c.markers[0].start}-${c.markers[c.markers.length - 1].end}`)
    assertEqual(
        new Set(keys).size,
        keys.length,
        'duplicate child ranges in ' + JSON.stringify(value)
    )
    // Same number of children as marked finds, and on each source line
    // as many as the row holds.
    const lineOf = (o:number) => value.slice(0, o).split('\n').length - 1
    assertEqual(
        found.length,
        expected.length,
        'inline children vs marked inline tokens in ' + JSON.stringify(value)
    )
    const perLine = rows.map(r => INLINE_COUNTS[r[1]])
    const gotLine = rows.map((_, i) =>
        found.filter(c => lineOf(c.markers[0].start) === i).length)
    assertEqual(
        gotLine,
        perLine,
        'children per source line in ' + JSON.stringify(value)
    )
    const got = found.map(span).filter(s => !s.includes('\n')).sort()
    const want = expected.filter(s => !s.includes('\n')).sort()
    assertEqual(
        got,
        want,
        'child slices vs marked inline raw in ' + JSON.stringify(value)
    )
}

property(
    'container-child-token-on-its-own-line: children sit on their line',
    tc => {
        const rows = tc.draw(inlineRows, 'rows')
        checkChildren(tc, rows)
    },
    { weight:5 }
)

// ---------------------------------------------------------------------
// long-run-history-retention-bounded (the UndoHistory half)
// ---------------------------------------------------------------------

interface Stack {
    stack:Array<HistoryEntry&{ before?:unknown }>;
    cursor:number;
}

function internals (h:UndoHistory):Stack {
    return h as unknown as Stack
}

/** Undo to the bottom, redo to the top, then back to where it was. */
function walkDepths (h:UndoHistory):{ undo:number, redo:number } {
    const start = internals(h).cursor
    let undo = 0
    while (h.undo()) undo++
    let top = 0
    while (h.redo()) top++
    for (let i = 0; i < top - start; i++) h.undo()
    assertEqual(internals(h).cursor, start, 'cursor restored after the walk')
    return { undo, redo:top - undo }
}

const OPS = gs.arrays(
    gs.tuples(
        gs.integers({ minValue:0, maxValue:9 }),
        gs.integers({ minValue:0, maxValue:7 }),
        gs.integers({ minValue:0, maxValue:700 })
    ),
    { minSize:500, maxSize:1500 }
)

const CHARS = ['a', 'b', ' ', '\n', '*', '_', '`', '#'] as const

property(
    'long-run-history-retention-bounded: stack holds only reachable ' +
        'entries and clears reset it',
    tc => {
        const ops = tc.draw(OPS, 'ops')
        const realNow = Date.now
        const realTimeout = UndoHistory.groupTimeout
        let clock = 1_000_000
        Date.now = () => clock
        UndoHistory.groupTimeout = 500
        try {
            let value = ''
            let caret = 0
            const h = new UndoHistory({
                value,
                selStart:0,
                selEnd:0,
            })
            const apply = (e:HistoryEntry|null):void => {
                if (!e) return
                value = e.value
                caret = e.selEnd
            }
            const st = internals(h)
            ops.forEach(([code, ci, dt], n) => {
                clock += dt
                const before = st.stack.length
                let cleared = false
                let pushed = false
                if (code <= 3) {
                    value = value.slice(0, caret) + CHARS[ci] +
                        value.slice(caret)
                    caret++
                    h.push({ value, selStart:caret, selEnd:caret }, 'typing')
                    pushed = true
                } else if (code === 4 && caret > 0) {
                    value = value.slice(0, caret - 1) + value.slice(caret)
                    caret--
                    h.push({ value, selStart:caret, selEnd:caret }, 'typing')
                    pushed = true
                } else if (code === 5) {
                    value = value.slice(0, caret) + '- ' +
                        value.slice(caret)
                    caret += 2
                    h.push(
                        { value, selStart:caret, selEnd:caret },
                        'other',
                        { start:caret - 2, end:caret - 2 }
                    )
                    pushed = true
                } else if (code === 6) {
                    apply(h.undo())
                } else if (code === 7) {
                    apply(h.redo())
                } else if (code === 8 && dt % 17 === 0) {
                    value = CHARS[ci].repeat(dt % 5)
                    caret = value.length
                    h.clear({ value, selStart:caret, selEnd:caret })
                    cleared = true
                }
                assert(
                    st.stack.length <= before + 1,
                    `op ${n}: stack grew by more than one entry`
                )
                if (pushed) {
                    assertEqual(
                        st.stack.length,
                        st.cursor + 1,
                        `op ${n}: a push leaves no redo tail`
                    )
                }
                if (cleared) {
                    assertEqual(st.stack.length, 1, `op ${n}: clear length`)
                    assertEqual(st.cursor, 0, `op ${n}: clear cursor`)
                }
                if (n % 100 === 99) {
                    const { undo, redo } = walkDepths(h)
                    assertEqual(
                        st.stack.length,
                        undo + redo + 1,
                        `op ${n}: retained entries vs reachable`
                    )
                }
            })
            const { undo, redo } = walkDepths(h)
            assertEqual(
                st.stack.length,
                undo + redo + 1,
                'final retained entries vs reachable'
            )
        } finally {
            Date.now = realNow
            UndoHistory.groupTimeout = realTimeout
        }
    },
    { weight:0.1 }
)

// ---------------------------------------------------------------------
// Adversarial review (D1-D7). Each property names the catalog slug it
// refines.
// ---------------------------------------------------------------------

import { renderPreview } from '../../src/live-preview.js'
import * as gsx from '@hegeldev/hegel/generators'
import { markdown as anyMarkdown } from './_generators.js'

const SWEEP_LINES = [
    '```', '~~~', '````', '~~~~', '`````', '``` ', '```\t', '``` \t',
    '~~~ \t', '```~', '~~~`', '```js', '~~~ts x', '```a`b', '````js',
    ' ```', '  ```', '   ```', '    ```', '\t```', '   ~~~', '    ~~~',
    'a', '', 'b c', '  a', '    code', '``', '~~', '`a`', '*x*',
] as const

/** Top-level values of fence-shaped lines, optional final newline. */
const sweepValue = gsx.tuples(
    gsx.arrays(gsx.sampledFrom([...SWEEP_LINES]), { minSize:1, maxSize:7 }),
    gsx.booleans()
).map(([ls, nl]) => ls.join('\n') + (nl ? '\n' : ''))

/**
 * Where `inFencedCode` must be true, from `marked` alone: for each
 * top-level fenced code token, from the end of the opening fence run to
 * the end of the closing line, or to the end of the value when open.
 */
function fenceSpans (
    value:string,
    blocks:any[],
    skip:Set<number>
):Array<[number, number]> {
    const spans:Array<[number, number]> = []
    let off = 0
    for (const t of blocks) {
        const raw = String(t.raw)
        if (t.type === 'code' && t.codeBlockStyle !== 'indented') {
            const opener = raw.split('\n')[0]
            const m = opener.match(/^( *)(`+|~+)/)!
            const from = off + m[1].length + m[2].length
            // Inside a run longer than three, the probe splits it into a
            // fence and an info string: a tilde fence takes any info, a
            // backtick fence none with a backtick. The docs leave this
            // open (catalog open question), so it is not checked.
            for (let p = off + m[1].length + 3; p < from; p++) skip.add(p)
            let to = value.length
            if (markedClosed(raw)) {
                const e = off + raw.replace(/\n+$/, '').length
                const nl = value.indexOf('\n', e)
                to = nl < 0 ? value.length : nl
            }
            spans.push([from, to])
        }
        off += raw.length
    }
    return spans
}

function sweep (value:string):string {
    let s = ''
    for (let p = 0; p <= value.length; p++) {
        s += inFencedCode(value, p) ? '1' : '0'
    }
    return s
}

property(
    'in-fenced-code-agrees-with-marked (every position, fence lines ' +
    'included): true exactly from the end of the opening fence run to ' +
    'the end of the closing line',
    tc => {
        const value = tc.draw(sweepValue, 'value')
        const blocks = lex(value)
        tc.assume(blocks !== null)
        tc.assume(
            !blocks!.some(t => t.type === 'blockquote' || t.type === 'list')
        )
        const skip = new Set<number>()
        const spans = fenceSpans(value, blocks!, skip)
        let want = ''
        for (let p = 0; p <= value.length; p++) {
            want += skip.has(p) ? '?' :
                spans.some(([a, b]) => p >= a && p <= b) ? '1' : '0'
        }
        const got = [...sweep(value)]
            .map((c, p) => skip.has(p) ? '?' : c).join('')
        assertEqual(got, want,
            `inFencedCode sweep of ${JSON.stringify(value)}`)
    },
    { weight:2 }
)

const CONTAINER_KINDS:[string, string][] = [
    ['- ', '  '], ['* ', '  '], ['1. ', '   '], ['10. ', '    '],
    ['> ', '> '], ['>', '>'], ['> > ', '> > '], ['- > ', '  > '],
    ['> - ', '>   '], ['- - ', '    '],
]

/** A fence opened in a container, its body, and maybe its closer. */
const containedFence = gsx.tuples(
    gsx.sampledFrom(CONTAINER_KINDS),
    gsx.sampledFrom(['```', '~~~', '````', '```js']),
    gsx.arrays(
        gsx.sampledFrom(['a', 'x y', '', '  b', '<i>', '`', '~~', '- c']),
        { minSize:1, maxSize:3 }
    ),
    gsx.booleans(),
    gsx.sampledFrom(['', 'para\n\n', '- item\n'])
).map(([[first, cont], open, body, closed, lead]) => {
    const fence = open.match(/^[`~]+/)![0]
    const lines = [first + open, ...body.map(b => cont + b)]
    if (closed) lines.push(cont + fence)
    return lead + lines.join('\n')
})

/**
 * Lines of the value inside a fenced code token, fence lines excluded.
 * Returns the number of tokens it could not place (see codeLines).
 */
function bodyLines (
    tokens:any[],
    text:string,
    base:number,
    out:Set<number>
):number {
    let from = 0
    let misses = 0
    for (const t of tokens) {
        const raw = String(t.raw)
        const idx = text.indexOf(raw, from)
        if (idx < 0) {
            // A token with no fence in it adds no code lines; only a
            // fence the oracle cannot place leaves it without a verdict.
            if (holdsFence(t)) misses++
            continue
        }
        from = idx + raw.length
        const start = base + text.slice(0, idx).split('\n').length - 1
        if (t.type === 'code' && t.codeBlockStyle !== 'indented') {
            const n = raw.replace(/\n+$/, '').split('\n').length
            const last = markedClosed(raw) ? n - 1 : n
            for (let l = 1; l < last; l++) out.add(start + l)
        }
        if (t.type === 'blockquote') {
            misses += bodyLines(t.tokens, String(t.text), start, out)
        }
        if (t.type === 'list') {
            misses += bodyLines(t.items, raw, start, out)
        }
        if (t.type === 'list_item') {
            misses += bodyLines(t.tokens, String(t.text), start, out)
        }
    }
    return misses
}

property(
    'in-fenced-code-agrees-with-marked (every column of a contained ' +
    'code line): each position on a line marked reads as code is inside',
    tc => {
        const value = tc.draw(containedFence, 'value')
        const blocks = lex(value)
        tc.assume(blocks !== null)
        const inside = new Set<number>()
        // The oracle could not place a token: no verdict for this value.
        tc.assume(bodyLines(blocks!, value, 0, inside) === 0)
        tc.assume(inside.size > 0)
        const lines = value.split('\n')
        let start = 0
        const wrong:string[] = []
        lines.forEach((l, i) => {
            if (inside.has(i)) {
                for (let c = 0; c <= l.length; c++) {
                    if (!inFencedCode(value, start + c)) {
                        wrong.push(`line ${i} column ${c}`)
                    }
                }
            }
            start += l.length + 1
        })
        assertEqual(wrong, [], 'positions read as outside in ' +
            JSON.stringify(value))
    }
)

/** Private-use characters next to the probe's first choices. */
const PUA = ['\ue000', '\ue001', '\ue002', '\ue003', '\ue00f'] as const

const puaValue = gsx.tuples(
    gsx.oneOf(sweepValue, containedFence),
    gsx.arrays(gsx.tuples(
        gsx.integers({ minValue:0, maxValue:1000 }),
        gsx.sampledFrom([...PUA]),
        gsx.booleans()
    ), { minSize:1, maxSize:6 })
).map(([v, edits]) => {
    let out = v
    for (const [at, ch, replace] of edits) {
        const i = at % (out.length + 1)
        out = out.slice(0, i) + ch + out.slice(replace ? i + 1 : i)
    }
    return out
})

property(
    'in-fenced-code-agrees-with-marked (private-use characters): a value ' +
    'holding U+E000.. answers as the same value with U+F8FF there',
    tc => {
        const value = tc.draw(puaValue, 'value')
        // Another private-use character in the same places parses the
        // same way, and is far from the code points the probe tries.
        const plain = value.replace(/[\ue000-\ue0ff]/g, '\uf8ff')
        tc.assume(lex(value) !== null && lex(plain) !== null)
        assertEqual(sweep(value), sweep(plain),
            `sweep of ${JSON.stringify(value)} vs letters`)
    }
)

property(
    'in-fenced-code-agrees-with-marked (out of range): a position ' +
    'outside 0..length is in no fenced code block',
    tc => {
        const value = tc.draw(gsx.oneOf(sweepValue, containedFence,
            anyMarkdown), 'value')
        const pos = tc.draw(gsx.oneOf(
            gsx.integers({ minValue:-60, maxValue:-1 }),
            gsx.integers({ minValue:1, maxValue:60 })
                .map(d => value.length + d)
        ), 'pos')
        assertEqual(inFencedCode(value, pos), false,
            `inFencedCode(${JSON.stringify(value)}, ${pos})`)
    }
)

/** Opener, body and a closer built from every closing-rule knob. */
const closerValue = gsx.tuples(
    gsx.integers({ minValue:0, maxValue:3 }),
    gsx.sampledFrom(['`', '~']),
    gsx.integers({ minValue:3, maxValue:5 }),
    gsx.sampledFrom(['', 'js', ' x']),
    gsx.arrays(gsx.sampledFrom(['a', '', '  b', 'x`y']), { maxSize:2 }),
    gsx.integers({ minValue:0, maxValue:4 }),
    gsx.sampledFrom(['`', '~']),
    gsx.integers({ minValue:2, maxValue:6 }),
    gsx.sampledFrom(['', ' ', '\t', 'x', ' \t', '~', '`', '  ', '\t ']),
    gsx.sampledFrom(['', '\n', '\nafter', '\n\n```', '\n```'])
).map(([oi, oc, ol, info, body, ci, cc, cl, trail, after]) =>
    [' '.repeat(oi) + oc.repeat(ol) + info, ...body,
        ' '.repeat(ci) + cc.repeat(cl) + trail].join('\n') + after)

property(
    'fence-close-rule-agrees-with-marked (generated closers): closed ' +
    'state matches marked',
    tc => {
        const value = tc.draw(closerValue, 'value')
        const blocks = lex(value)
        tc.assume(blocks !== null)
        const marked = blocks!.filter(t => t.type === 'code')
        const ours = tokenize(value).filter(t => t.kind === 'fenced-code')
        assertEqual(ours.length, marked.length, 'fenced-code token count')
        marked.forEach((m, i) => {
            if (m.codeBlockStyle === 'indented') return
            assertEqual(ours[i].markers.length > 1, markedClosed(m.raw),
                `closed state of fence ${i} in ${JSON.stringify(value)}`)
        })
    },
    { weight:3 }
)

property(
    'fence-close-rule-agrees-with-marked (generated closers): text ' +
    'range equals the lines between the fences',
    tc => {
        const value = tc.draw(closerValue, 'value')
        const blocks = lex(value)
        tc.assume(blocks !== null)
        const marked = blocks!.filter(t => t.type === 'code')
        const ours = tokenize(value).filter(t => t.kind === 'fenced-code')
        tc.assume(ours.length === marked.length)
        marked.forEach((m, i) => {
            if (m.codeBlockStyle === 'indented') return
            // The lines marked's raw holds between the fences, verbatim
            // (marked strips the opener's indent from backtick fences
            // only, so its code.text is not used here).
            // An open fence's text may keep the newlines after it
            // (catalog open question), so those are cut on both sides.
            const closed = markedClosed(m.raw)
            const lines = String(m.raw).replace(/\n+$/, '').split('\n')
            const want = lines.slice(1, closed ? -1 : undefined).join('\n')
            const slice = value.slice(ours[i].text.start, ours[i].text.end)
            assertEqual(closed ? slice : slice.replace(/\n+$/, ''), want,
                `text of fence ${i} in ${JSON.stringify(value)}`)
        })
    },
    { weight:3 }
)

const INDENTED_LINES = [
    '    a', '    ```', '\tx', '\t```', '    ~~~', '     b', '    # h',
    '    - x', '    > q', '    **b**', '', 'p', '    ', '\t', '  \tc',
    '    `x`', '      ```js',
] as const

const indentedValue = gsx.tuples(
    gsx.arrays(gsx.sampledFrom([...INDENTED_LINES]), { minSize:1, maxSize:6 }),
    gsx.booleans()
).map(([ls, nl]) => ls.join('\n') + (nl ? '\n' : ''))

/** The span classes around each character of preview markup. */
function charClasses (html:string):string[][] {
    const out:string[][] = []
    const stack:string[] = []
    let i = 0
    while (i < html.length) {
        if (html.startsWith('</span>', i)) {
            stack.pop()
            i += 7
        } else if (html[i] === '<') {
            const end = html.indexOf('>', i)
            const m = html.slice(i, end + 1).match(/class="([^"]*)"/)
            stack.push(m ? m[1] : '')
            i = end + 1
        } else if (html[i] === '&') {
            out.push([...stack])
            i = html.indexOf(';', i) + 1
        } else {
            out.push([...stack])
            i++
        }
    }
    return out
}

/** Offsets of the characters of top-level indented code blocks. */
function indentedChars (value:string):number[]|null {
    const blocks = lex(value)
    if (!blocks) return null
    const at:number[] = []
    let off = 0
    for (const t of blocks) {
        const raw = String(t.raw)
        if (t.type === 'code' && t.codeBlockStyle === 'indented') {
            const n = raw.replace(/\n+$/, '').length
            for (let i = 0; i < n; i++) at.push(off + i)
        }
        off += raw.length
    }
    return at
}

property(
    'fence-close-rule-agrees-with-marked (indented code is code): no ' +
    'character of an indented code block is styled as a fence marker',
    tc => {
        const value = tc.draw(indentedValue, 'value')
        const at = indentedChars(value)
        tc.assume(at !== null && at.length > 0)
        const classes = charClasses(renderPreview(value))
        tc.assume(classes.length === value.length)
        const marked = at!.filter(i => /\S/.test(value[i]) &&
            classes[i].includes('md-marker'))
        assertEqual(marked.map(i => value[i]).join(''), '',
            `code text in md-marker spans of ${JSON.stringify(value)}`)
    },
    { weight:2 }
)

property(
    'fence-close-rule-agrees-with-marked (indented code is code): every ' +
    'character of an indented code block is inside md-fenced-code',
    tc => {
        const value = tc.draw(indentedValue, 'value')
        const at = indentedChars(value)
        tc.assume(at !== null && at.length > 0)
        const classes = charClasses(renderPreview(value))
        tc.assume(classes.length === value.length)
        const outside = at!.filter(i =>
            !classes[i].includes('md-fenced-code'))
        assertEqual(outside, [],
            `offsets outside md-fenced-code in ${JSON.stringify(value)}`)
    },
    { weight:2 }
)

property(
    'in-fenced-code-agrees-with-marked (two fence paths): inFencedCode ' +
    'holds at each top-level fenced-code token\'s text ends and not ' +
    'before its opening line',
    tc => {
        const value = tc.draw(gsx.oneOf(sweepValue, fenceValue), 'value')
        const blocks = lex(value)
        tc.assume(blocks !== null)
        tc.assume(
            !blocks!.some(t => t.type === 'blockquote' || t.type === 'list')
        )
        const marked = blocks!.filter(t => t.type === 'code')
        const ours = tokenize(value).filter(t => t.kind === 'fenced-code')
        tc.assume(ours.length === marked.length)
        const fenced = ours.filter((_t, i) =>
            marked[i].codeBlockStyle !== 'indented')
        const bad:string[] = []
        fenced.forEach((tk, i) => {
            for (const p of [tk.text.start, tk.text.end]) {
                if (!inFencedCode(value, p)) bad.push(`fence ${i} text ${p}`)
            }
            if (inFencedCode(value, tk.markers[0].start)) {
                bad.push(`fence ${i} line start ${tk.markers[0].start}`)
            }
        })
        if (fenced.length) {
            for (let p = 0; p < fenced[0].markers[0].start; p++) {
                if (inFencedCode(value, p)) bad.push(`before: ${p}`)
            }
        }
        assertEqual(bad, [], `fence paths disagree on ${JSON.stringify(value)}`)
    },
    { weight:2 }
)
