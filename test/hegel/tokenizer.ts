/**
 * Hegel properties for the pure tokenizer and renderer (Node).
 *
 * Catalog properties (antithesis/scratchbook/property-catalog.md):
 * token-ranges-bounded-and-flat, blocks-tile-value,
 * trailing-whitespace-keeps-block-tokens, incremental-chain-equals-full,
 * render-total-on-hostile-input, full-render-scales-on-hostile-large-input,
 * incremental-lex-cost-proportional-to-edit.
 *
 * Run alone from the repo root:
 *
 *     npx esbuild ./test/hegel/tokenizer.ts --bundle --format=esm \
 *         --platform=node --external:@hegeldev/hegel \
 *         --loader:.css=empty | node --input-type=module -
 */
import type { TestCase } from '@hegeldev/hegel'
import * as gs from '@hegeldev/hegel/generators'
import { test } from '@substrate-system/tapzero'
import { Lexer } from 'marked'
import {
    tokenize,
    tokenizeBlocks,
    retokenizeBlocks,
    type Block,
    type Token,
    type Range,
} from '../../src/tokenizer.js'
import {
    renderPreview,
    renderSegments,
    rerenderSegments,
    useHighlighter,
    escapeHtml,
    type Highlighter,
} from '../../src/live-preview.js'
import { property, assert, assertEqual } from './_property.js'
import {
    INLINE,
    BLOCK_LINE,
    PREFIX,
    inlineText,
    markdown,
    markdownLF,
    markdownIncremental,
} from './_generators.js'

declare const performance:{ now():number }
declare const process:{
    cpuUsage(since?:{ user:number, system:number }):{
        user:number;
        system:number;
    };
}

// ---------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------

/** The tokenizer's coordinates: a CRLF or a lone CR is one `\n`. */
function normalize (value:string):string {
    return value.replace(/\r\n/g, '\n').replace(/\r/g, '\n')
}

const CONTAINERS = new Set(['blockquote', 'list-item', 'task-list-item'])

/** The smallest range holding every range of a token (not children). */
function spanOf (tk:Token):Range {
    const all = [...tk.markers, tk.text]
    return {
        start:Math.min(...all.map(r => r.start)),
        end:Math.max(...all.map(r => r.end)),
    }
}

function overlaps (a:Range, b:Range):boolean {
    return a.start < b.end && b.start < a.end
}

function show (r:Range):string {
    return `{${r.start},${r.end}}`
}

/** Ranges in `list` are in order and do not overlap. */
function checkOrdered (list:Range[], what:string):void {
    for (let i = 1; i < list.length; i++) {
        assert(
            list[i - 1].end <= list[i].start,
            `${what}: ${show(list[i - 1])} then ${show(list[i])}`
        )
    }
}

/**
 * The checks of token-ranges-bounded-and-flat for one token and its
 * children, against a value of `length` (normalized) characters.
 */
function checkToken (tk:Token, length:number, path:string):void {
    const where = `${path} ${tk.kind}`
    for (const r of [...tk.markers, tk.text]) {
        assert(
            r.start >= 0 && r.start <= r.end && r.end <= length,
            `${where}: range ${show(r)} not in 0..${length}`
        )
    }
    checkOrdered(tk.markers, `${where}: markers`)
    if (!CONTAINERS.has(tk.kind)) {
        for (const m of tk.markers) {
            assert(
                !overlaps(m, tk.text),
                `${where}: marker ${show(m)} overlaps text ${show(tk.text)}`
            )
        }
    }
    const children = tk.children ?? []
    const spans = children.map(spanOf)
    checkOrdered(spans, `${where}: children`)
    spans.forEach((s, i) => {
        assert(
            s.start >= tk.text.start && s.end <= tk.text.end,
            `${where}: child ${i} ${show(s)} outside text ${show(tk.text)}`
        )
        // A child over several lines holds the prefixes of its later
        // lines, so its own markers must stay clear of them. An inline
        // child holds each such prefix whole.
        const child = children[i]
        for (const m of tk.markers) {
            assert(
                !child.markers.some(own => overlaps(m, own)),
                `${where}: child ${i} ${show(s)} overlaps marker ${show(m)}`
            )
            assert(
                CONTAINERS.has(child.kind) || !overlaps(m, s) ||
                    (s.start <= m.start && m.end <= s.end),
                `${where}: child ${i} ${show(s)} cuts marker ${show(m)}`
            )
        }
    })
    children.forEach((c, i) => checkToken(c, length, `${where}[${i}]`))
}

/** Every token kind in the tree, sorted: a multiset. */
function kinds (tokens:Token[]):string {
    const out:string[] = []
    const walk = (list:Token[]) => list.forEach(tk => {
        out.push(tk.kind)
        if (tk.children) walk(tk.children)
    })
    walk(tokens)
    return out.sort().join(',')
}

/**
 * Every token type in `marked`'s tree, sorted, blank space left out. The
 * tokenizer follows `marked` (AGENTS.md "Tokenizer and marked lexer").
 */
function markedKinds (value:string):string {
    const out:string[] = []
    type Node = { type:string, tokens?:Node[], items?:Node[] }
    const walk = (list:Node[]|undefined) => list?.forEach(tk => {
        if (tk.type !== 'space') out.push(tk.type)
        walk(tk.tokens)
        walk(tk.items)
    })
    walk(Lexer.lex(normalize(value), { gfm:true }) as unknown as Node[])
    return out.sort().join(',')
}

/** Throw at the first index where two arrays of records differ. */
function sameList<T> (actual:T[], expected:T[], what:string):void {
    const n = Math.max(actual.length, expected.length)
    for (let i = 0; i < n; i++) {
        const a = JSON.stringify(actual[i])
        const e = JSON.stringify(expected[i])
        if (a !== e) {
            throw new Error(
                `${what}: item ${i} of ${expected.length} ` +
                `(got ${actual.length}) differs:\n` +
                `  expected ${e}\n  got      ${a}`
            )
        }
    }
}

/** A highlighter that keeps the code text (ADR-019) and is pure. */
const markingHighlighter:Highlighter = {
    highlight:(code, lang) => lang === 'js' || lang === 'md' ?
        `<i class="hl-${lang}">${escapeHtml(code)}</i>` :
        null
}

function withHighlighter<T> (h:Highlighter|null, fn:() => T):T {
    useHighlighter(h)
    try {
        return fn()
    } finally {
        useHighlighter(null)
    }
}

// ---------------------------------------------------------------------
// Generators
// ---------------------------------------------------------------------

/** 1-6 characters of marker punctuation, the D3 shape. */
const shortMarkers = gs.text({
    alphabet:'*_#`[]()!<>-+ \t:|~=.1x\n\\',
    minSize:1,
    maxSize:6,
})

/** The full string domain plus short marker strings. */
const tokenizerInput = gs.oneOf(markdown, shortMarkers, markdownLF)

/** A last line biased to list markers (the C14 trigger). */
const lastLine = gs.oneOf(
    gs.tuples(
        gs.sampledFrom([
            '- ', '* ', '+ ', '1. ', '2) ', '- [ ] ', '- [x] ', '> - ',
            '  - ', '    - ', '- > ', '> ', '# ', '',
        ]),
        inlineText
    ).map(([p, t]) => p + t),
    gs.sampledFrom([...BLOCK_LINE]),
    gs.tuples(gs.sampledFrom([...PREFIX]), inlineText)
        .map(([p, t]) => p + t)
)

const valueWithLastLine = gs.tuples(markdownLF, lastLine)
    .map(([doc, last]) => doc ? doc + '\n' + last : last)

/** Text that a chained edit inserts. Triggers are present but rare. */
const TRIGGERS = [
    ']:', '[a]: /u\n', '\n[b]: <x> "t"\n', '[a]', '<a ', '<a\t', '<a\n',
    '<A href=x>', '</a>', '- \n', '1.\n', '#word\n', '===', '---',
    '\r\n', '\r',
] as const

const BLOCK_TEXT = [
    'para *em*', 'two\nlines **b**', '# head `c`', 'title\n===',
    '- a\n- b', '- a\n\n- loose', '1. one\n2. two', '- [x] done',
    '> quote\nlazy', '> > nested', '```js\nx < y\n```', '```\nbare\n```',
    '~~~md\n# no\n~~~', '| a | b |\n| - | - |\n| 1 | 2 |', '    indented',
    '---', '<http://a.b> [a](/u)', 'a b ~~del~~', ' ',
    'www.a.com', '![alt](/i.png "t")', '<!--more-->',
    '<!--\nhidden\n\nlines\n-->', '<div>\nhtml\n</div>',
] as const

const insertText = gs.oneOf(
    gs.sampledFrom([...INLINE]),
    gs.sampledFrom([...INLINE]),
    gs.sampledFrom(['\n', '\n', '\n\n', '\n\n\n', ' ', 'a', 'x y']),
    gs.sampledFrom([...BLOCK_LINE]).map(l => l + '\n'),
    gs.sampledFrom([...BLOCK_LINE]).map(l => '\n' + l),
    gs.sampledFrom([...BLOCK_TEXT]).map(b => '\n\n' + b + '\n\n'),
    gs.sampledFrom([...PREFIX]),
    inlineText,
    gs.text({ maxSize:4 }),
    gs.sampledFrom([...TRIGGERS]),
)

/** Where in the value an edit starts. */
const ANCHORS = ['any', 'any', 'block', 'line', 'end', 'start'] as const

// ---------------------------------------------------------------------
// token-ranges-bounded-and-flat
// ---------------------------------------------------------------------

property('token-ranges-bounded-and-flat: token ranges in bounds, ' +
    'ordered and non-overlapping', tc => {
    const v = tc.draw(tokenizerInput, 'value')
    const length = normalize(v).length
    const tokens = tokenize(v)
    tokens.forEach((tk, i) => checkToken(tk, length, `token ${i}`))
    checkOrdered(tokens.map(spanOf), 'top-level token spans')
}, { weight:5 })

// ---------------------------------------------------------------------
// blocks-tile-value
// ---------------------------------------------------------------------

property('blocks-tile-value: block and segment ranges tile the value; ' +
    'tokenize is their concatenation', tc => {
    const v = tc.draw(gs.oneOf(markdown, shortMarkers), 'value')
    const blocks = tokenizeBlocks(v)
    if (!v) {
        assertEqual(blocks.length, 0, 'blocks of the empty value')
    } else {
        assert(blocks.length > 0, 'a non-empty value has a block')
        assertEqual(blocks[0].start, 0, 'first block start')
        assertEqual(
            blocks[blocks.length - 1].end, v.length, 'last block end'
        )
    }
    blocks.forEach((b, i) => {
        assert(b.start <= b.end, `block ${i} inverted ${b.start}..${b.end}`)
        if (i > 0) {
            assertEqual(b.start, blocks[i - 1].end, `block ${i} start`)
            assert(
                !(v[b.start - 1] === '\r' && v[b.start] === '\n'),
                `block ${i} starts inside a CRLF at ${b.start}`
            )
            // tokenStart is the same boundary in CRLF-as-one coordinates
            assertEqual(
                b.tokenStart,
                normalize(v.slice(0, b.start)).length,
                `block ${i} tokenStart`
            )
        }
    })
    sameList(
        tokenize(v),
        blocks.flatMap(b => b.tokens),
        'tokenize vs concatenated block tokens'
    )
    const segments = renderSegments(v)
    sameList(
        segments.map(({ start, end, tokenStart, tokens }) => {
            return { start, end, tokenStart, tokens }
        }),
        // `shape` is the lexer's hint for the next incremental lex, not
        // part of a segment.
        blocks.map(({ start, end, tokenStart, tokens }) => {
            return { start, end, tokenStart, tokens }
        }),
        'renderSegments ranges vs tokenizeBlocks'
    )
    assertEqual(
        segments.map(s => s.html).join(''),
        renderPreview(v),
        'joined segment markup vs renderPreview'
    )
}, { weight:5 })

// ---------------------------------------------------------------------
// trailing-whitespace-keeps-block-tokens
// ---------------------------------------------------------------------

property('trailing-whitespace-keeps-block-tokens: one trailing space ' +
    'or tab, or a whitespace-only final line, keeps the token kinds', tc => {
    const v = tc.draw(gs.oneOf(valueWithLastLine, markdownLF), 'value')
    const last = v.slice(v.lastIndexOf('\n') + 1)
    tc.assume(last.trim() !== '' && !/\s$/u.test(last))
    const ws = tc.draw(gs.sampledFrom([' ', '\t', '\n ', '\n\t']), 'ws')
    // Where `marked` itself reads the text differently once it ends in
    // whitespace (a reference definition followed by a tab becomes a
    // paragraph), the tokens follow it: only its own reading is checked.
    tc.assume(markedKinds(v + ws) === markedKinds(v))
    assertEqual(
        kinds(tokenize(v + ws)),
        kinds(tokenize(v)),
        'token kinds after appending whitespace'
    )
}, { weight:5 })

property('trailing-whitespace-keeps-block-tokens (every lexed block ' +
    'is located)', tc => {
    const v = tc.draw(
        gs.oneOf(markdown, valueWithLastLine, shortMarkers),
        'value'
    )
    const lexed = Lexer.lex(normalize(v), { gfm:true }).length
    const blocks = tokenizeBlocks(v)
    // An empty lex gives one empty block for a non-empty value.
    const expected = lexed === 0 ? (v ? 1 : 0) : lexed
    assertEqual(blocks.length, expected, 'located blocks vs lexed blocks')
}, { weight:5 })

// ---------------------------------------------------------------------
// incremental-chain-equals-full
// ---------------------------------------------------------------------

interface Edit {
    from:number;
    to:number;
    text:string;
}

/** Draw an edit of `value`, placed by `blocks`. */
function drawEdit (
    tc:Parameters<Parameters<typeof property>[1]>[0],
    value:string,
    blocks:Block[]
):Edit {
    const anchor = tc.draw(gs.sampledFrom([...ANCHORS]), 'anchor')
    let at:number
    if (anchor === 'block' && blocks.length) {
        const i = tc.draw(
            gs.integers({ minValue:0, maxValue:blocks.length - 1 }),
            'block'
        )
        const b = blocks[i]
        at = tc.draw(gs.booleans(), 'block end') ? b.end : b.start
    } else if (anchor === 'line') {
        const starts = [0]
        for (let i = 0; i < value.length; i++) {
            if (value[i] === '\n') starts.push(i + 1)
        }
        at = starts[tc.draw(
            gs.integers({ minValue:0, maxValue:starts.length - 1 }),
            'line'
        )]
    } else if (anchor === 'end') {
        at = value.length
    } else if (anchor === 'start') {
        at = 0
    } else {
        at = tc.draw(
            gs.integers({ minValue:0, maxValue:value.length }),
            'at'
        )
    }
    const kind = tc.draw(
        gs.sampledFrom(['insert', 'insert', 'delete', 'replace']),
        'kind'
    )
    const room = value.length - at
    const cut = kind === 'insert' || room === 0 ?
        0 :
        tc.draw(gs.integers({ minValue:1, maxValue:Math.min(room, 12) }),
            'cut')
    const text = kind === 'delete' ? '' : tc.draw(insertText, 'text')
    return { from:at, to:at + cut, text }
}

property('incremental-chain-equals-full: chained retokenizeBlocks and ' +
    'rerenderSegments equal the full tokenize and render', tc => {
    const start = tc.draw(
        gs.oneOf(markdownIncremental, markdownIncremental, markdown),
        'start'
    )
    const highlighted = tc.draw(gs.booleans(), 'highlighted')
    // Chains of up to 300 edits (catalog: 50-300).
    const steps = tc.draw(gs.integers({ minValue:1, maxValue:300 }), 'steps')

    useHighlighter(highlighted ? markingHighlighter : null)
    try {
        let value = start
        let blocks = tokenizeBlocks(value)
        let segments = renderSegments(value)
        const history = [value]

        for (let step = 0; step < steps; step++) {
            let next:string
            const jump = history.length > 1 &&
                tc.draw(gs.integers({ minValue:0, maxValue:9 }), 'roll') === 0
            if (jump) {
                // An undo or redo: back to any earlier value.
                next = history[tc.draw(
                    gs.integers({ minValue:0, maxValue:history.length - 1 }),
                    'jump to'
                )]
            } else {
                const { from, to, text } = drawEdit(tc, value, blocks)
                next = value.slice(0, from) + text + value.slice(to)
            }
            tc.note(`step ${step}: ${JSON.stringify(value)} -> ` +
                JSON.stringify(next))

            const re = retokenizeBlocks(value, blocks, next)
            const full = tokenizeBlocks(next)
            sameList(re.blocks, full, `step ${step} retokenizeBlocks`)

            // The head and tail are the old blocks (Retokenized doc).
            const delta = normalize(next).length - normalize(value).length
            assert(
                re.head + re.tail <= re.blocks.length &&
                    re.head <= blocks.length && re.tail <= blocks.length,
                `step ${step}: head ${re.head} tail ${re.tail} of ` +
                    `${re.blocks.length} (was ${blocks.length})`
            )
            for (let i = 0; i < re.head; i++) {
                assertEqual(
                    re.blocks[i].tokenStart, blocks[i].tokenStart,
                    `step ${step}: head block ${i} tokenStart`
                )
            }
            for (let k = 1; k <= re.tail; k++) {
                assertEqual(
                    re.blocks[re.blocks.length - k].tokenStart,
                    blocks[blocks.length - k].tokenStart + delta,
                    `step ${step}: tail block -${k} tokenStart`
                )
                // In the value as given the shift is the change in raw
                // length, unless the edit turned an LF into a CRLF (or
                // back) in the tail, which normalizes to the same text.
                if (!value.includes('\r') && !next.includes('\r')) {
                    assertEqual(
                        re.blocks[re.blocks.length - k].start,
                        blocks[blocks.length - k].start +
                            next.length - value.length,
                        `step ${step}: tail block -${k} start`
                    )
                }
            }
            // A possible reference definition forces a full lex (doc).
            if (value.includes(']:') || next.includes(']:')) {
                assertEqual([re.head, re.tail], [0, 0],
                    `step ${step}: head and tail with a definition`)
            }

            const reSegs = rerenderSegments(value, segments, next)
            sameList(
                reSegs, renderSegments(next),
                `step ${step} rerenderSegments`
            )

            value = next
            blocks = re.blocks
            segments = reSegs
            history.push(value)
        }
    } finally {
        useHighlighter(null)
    }
}, { weight:0.5 })

// ---------------------------------------------------------------------
// render-total-on-hostile-input
// ---------------------------------------------------------------------

/** Nesting prefixes for the depth knob. */
const NEST = [
    '>', '> ', '- ', '* ', '1. ', '  ', '    ', '\t', '> - ', '- > ',
    '>-', '1)', '- [ ] ',
] as const

/** Fragments that are hostile to `marked` and to offset search. */
const HOSTILE = [
    '[', ']', '](', '![', '<', '<!--', '-->', '<a ', '</a>', '`', '```',
    '~~~', '*', '**', '_', '__', '~~', '\\', '\u0000', ' ', '\r',
    '\r\n', '\n', '\n\n', ']:', '[x]: ', '<div>', '</div>', '|', '#',
    '=', '-', '&', '&#', '&amp', '\u{1F600}', '\ud83d', '\udc00', '\u2028',
] as const

const nested = gs.composite(tc => {
    const depth = tc.draw(gs.integers({ minValue:0, maxValue:5000 }), 'depth')
    const prefix = tc.draw(gs.sampledFrom([...NEST]), 'prefix')
    const lines = tc.draw(gs.integers({ minValue:1, maxValue:3 }), 'lines')
    const atom = tc.draw(inlineText, 'atom')
    const shape = tc.draw(gs.sampledFrom(['flat', 'stair']), 'shape')
    const out:string[] = []
    for (let i = 0; i < lines; i++) {
        out.push(shape === 'flat' ?
            prefix.repeat(depth) + atom :
            // each line one level deeper: a staircase of containers
            prefix.repeat(Math.floor(depth * (i + 1) / lines)) + atom)
    }
    return out.join('\n')
})

const hostileFragments = gs.arrays(
    gs.oneOf(gs.sampledFrom([...HOSTILE]), gs.sampledFrom([...INLINE])),
    { maxSize:40 }
).map(parts => parts.join(''))

const hostile = gs.oneOf(nested, hostileFragments, markdown, shortMarkers)

/** Run every pure entry point once; throw what they throw. */
function runAll (v:string):unknown[] {
    const blocks = tokenizeBlocks(v)
    const segments = renderSegments(v)
    return [
        tokenize(v),
        blocks,
        retokenizeBlocks('', [], v),
        retokenizeBlocks(v, blocks, v + 'x'),
        retokenizeBlocks(v + 'x', tokenizeBlocks(v + 'x'), v),
        segments,
        rerenderSegments(v, segments, 'x' + v),
        renderPreview(v),
    ]
}

property('render-total-on-hostile-input: the pure render API returns ' +
    'for every string', tc => {
    const v = tc.draw(hostile, 'value')
    try {
        runAll(v)
    } catch (err) {
        throw new Error(`threw on a ${v.length}-character value: ` +
            (err instanceof Error ? `${err.name}: ${err.message}` : err))
    }
}, { weight:2 })

property('render-total-on-hostile-input (deterministic and ' +
    'non-mutating)', tc => {
    const v = tc.draw(gs.oneOf(markdown, hostileFragments, shortMarkers),
        'value')
    const w = tc.draw(gs.oneOf(markdown, hostileFragments), 'next')
    const blocks = tokenizeBlocks(v)
    const segments = renderSegments(v)
    const blocksJson = JSON.stringify(blocks)
    const segmentsJson = JSON.stringify(segments)
    const first = JSON.stringify([
        retokenizeBlocks(v, blocks, w),
        rerenderSegments(v, segments, w),
    ])
    assertEqual(JSON.stringify(blocks), blocksJson, 'previous blocks')
    assertEqual(JSON.stringify(segments), segmentsJson, 'previous segments')
    assertEqual(
        JSON.stringify([
            retokenizeBlocks(v, blocks, w),
            rerenderSegments(v, segments, w),
        ]),
        first,
        'second incremental call'
    )
    assertEqual(JSON.stringify(runAll(v)), JSON.stringify(runAll(v)),
        'repeated full calls')
}, { weight:2 })

/** A fence, maybe in a container, with an info string and a body. */
const fencedValue = gs.tuples(
    gs.sampledFrom(['```', '~~~', '````', '   ```', '> ```', '- ```']),
    gs.sampledFrom(['', 'js', ' js', 'js x', 'a\tb', ' \t', '{.x}',
        'js`', 'é c']),
    markdownLF,
    gs.sampledFrom(['', '\n```', '\n~~~', '\n````'])
).map(([f, info, body, close]) => f + info + '\n' + body + close)

/** First word of each fenced code token `marked` finds, nested too. */
function markedLangs (tokens:any[], out:string[]):void {
    for (const t of tokens) {
        if (t.type === 'code' && t.codeBlockStyle !== 'indented') {
            const word = String(t.lang ?? '').trim().split(/\s+/)[0]
            if (word) out.push(word)
        }
        const kids = [
            ...(Array.isArray(t.tokens) ? t.tokens : []),
            ...(Array.isArray(t.items) ? t.items : []),
        ]
        if (kids.length) markedLangs(kids, out)
    }
}

/**
 * The highlighter is called once per fenced code block with an info
 * string, in document order, with its first word. The blocks come from
 * `marked`, not the tokenizer. The code argument is checked against the
 * lines between the fences by highlighter.ts (calls, top level).
 */
function highlighterCalls (
    tc:{ assume:(c:boolean) => void },
    v:string
):void {
    const blocks = Lexer.lex(normalize(v), { gfm:true }) as any[]
    const expected:string[] = []
    markedLangs(blocks, expected)
    const calls:string[] = []
    withHighlighter({
        highlight:(_code, lang) => {
            calls.push(lang)
            return null
        }
    }, () => renderPreview(v))
    assertEqual(calls, expected, 'languages highlighted, in order')
}

property('render-total-on-hostile-input (highlighter called only for ' +
    'fenced code with an info string, with its first word)', tc => {
    const v = tc.draw(gs.oneOf(markdown, hostileFragments, fencedValue),
        'value')
    highlighterCalls(tc, v)
}, { weight:2 })

property('render-total-on-hostile-input (useHighlighter(null) restores ' +
    'the plain render)', tc => {
    const v = tc.draw(gs.oneOf(markdown, hostileFragments), 'value')
    const plain = renderPreview(v)
    withHighlighter(markingHighlighter, () => renderPreview(v))
    assertEqual(renderPreview(v), plain, 'render after uninstall')
})

property('render-total-on-hostile-input (a throwing highlighter does ' +
    'not make the render throw)', tc => {
    const v = tc.draw(gs.oneOf(markdown, gs.tuples(
        gs.sampledFrom(['```js\n', '~~~md x\n']), markdownLF
    ).map(([f, b]) => f + b)), 'value')
    withHighlighter({
        highlight:() => { throw new Error('highlighter failed') }
    }, () => {
        try {
            renderPreview(v)
        } catch (err) {
            throw new Error('renderPreview threw: ' + String(err))
        }
    })
}, { weight:0.2 })

// Scale probe (techniques/scale.md): one very large instance of each
// shape, outside the generators.

/**
 * The smallest depth at which `renderPreview` throws (by bisection, so
 * approximate near the stack limit), with its error, or null.
 */
function smallestThrowingDepth (
    build:(depth:number) => string,
    max:number
):{ depth:number; error:string }|null {
    const errorAt = (d:number):string|null => {
        try {
            renderPreview(build(d))
            return null
        } catch (err) {
            return String(err)
        }
    }
    let error = errorAt(max)
    if (error === null) return null
    let low = 0
    let high = max
    while (low + 1 < high) {
        const mid = Math.floor((low + high) / 2)
        const e = errorAt(mid)
        if (e === null) {
            low = mid
        } else {
            high = mid
            error = e
        }
    }
    return { depth:high, error }
}

const DEEP_SHAPES:[string, (d:number) => string][] = [
    ['blockquote ">"', d => '>'.repeat(d) + ' a'],
    ['blockquote "> "', d => '> '.repeat(d) + 'a'],
    ['bullet list "- "', d => '- '.repeat(d) + 'a'],
    ['ordered list "1. "', d => '1. '.repeat(d) + 'a'],
    ['quote in list "- > "', d => '- > '.repeat(d) + 'a'],
    ['emphasis', d => '*'.repeat(d) + 'a' + '*'.repeat(d)],
    ['strong/em mix', d => '**_'.repeat(d) + 'a' + '_**'.repeat(d)],
    ['links', d => '['.repeat(d) + 'a' + '](u)'.repeat(d)],
    ['images', d => '!['.repeat(d) + 'a' + '](u)'.repeat(d)],
]

test('render-total-on-hostile-input (scale probe: nesting depth ' +
    'up to 5000)', t => {
    for (const [name, build] of DEEP_SHAPES) {
        // One line each, so the value stays small at depth 5000.
        // Multi-line nesting is in the full-render-scales probe.
        const found = smallestThrowingDepth(build, 5000)
        if (found === null) {
            t.ok(true, `${name}: renders at depth 5000`)
        } else {
            t.fail(`${name}: throws from depth ${found.depth} ` +
                `(${found.error})`)
        }
    }
})

/**
 * A render this slow is the last one tried, so a superlinear shape cannot
 * hang the suite.
 */
const SLOW_RENDER_MS = 2000

/**
 * A render this quick is not judged for growth: a ratio of two times
 * this short is mostly noise.
 */
const QUICK_RENDER_MS = 200

/**
 * Time at 4n over time at n that still counts as linear. Looser than
 * LINEAR_RATIO, as a clock is not exact: on a busy machine the linear
 * shapes measured 3.1-5.9, and the quadratic list item 15.6.
 */
const LINEAR_TIME_RATIO = 8

/**
 * Milliseconds of processor time `fn` takes. The wall clock also counts
 * the time this process waits its turn, and on a busy machine the same
 * render takes anywhere from one to four times as long by it.
 */
function cpuMs (fn:() => void):number {
    const before = process.cpuUsage()
    fn()
    const { user, system } = process.cpuUsage(before)
    return (user + system) / 1000
}

const LONG_SHAPES:[string, string][] = [
    ['plain words', 'word '],
    ['paragraph lines', 'a line *em*\n'],
    ['blocks', 'para **b**\n\n'],
    ['list items', '- item `c`\n'],
    ['quote lines', '> quote _e_\n'],
    ['one long list item', '  more *e*\n'],
    ['fence body', 'x < y\n'],
    ['table rows', '| a | b |\n'],
    ['unclosed stars', '*a '],
    ['brackets', '[a'],
    ['angle brackets', '<a'],
]

test('render-total-on-hostile-input (scale probe: values up to 1 MB)',
    t => {
        for (const [name, unit] of LONG_SHAPES) {
            const outcome = renderUpTo(name, unit)
            if (outcome.error) {
                t.fail(`${name}: threw at ${outcome.size} chars ` +
                    `(${outcome.error})`)
            } else {
                // A slow size is reported by the full-render-scales probe
                t.ok(true, `${name}: rendered up to ${outcome.size} chars`)
            }
        }
    })

interface Outcome {
    size:number;
    ms:number;
    /**
     * The time at `size` over the time at a quarter of it. Not set if
     * the shape was too slow to reach three sizes.
     */
    growth?:number;
    error?:string;
}

/**
 * Render `unit` repeated to 62.5 KB, then doubling to 1 MB, stopping at
 * the first render slower than SLOW_RENDER_MS (so a superlinear shape
 * cannot hang the suite) or the first throw. Cached per shape, since
 * two probes read it.
 */
const outcomes = new Map<string, Outcome>()
function renderUpTo (name:string, unit:string):Outcome {
    const cached = outcomes.get(name)
    if (cached) return cached
    const build = (size:number):string => {
        const v = unit.repeat(Math.ceil(size / unit.length))
        if (name === 'fence body') return '```js\n' + v + '```'
        if (name === 'table rows') return '| a | b |\n| - | - |\n' + v
        if (name === 'one long list item') return '- a\n' + v
        return v
    }
    const render = (v:string):number => cpuMs(() => {
        const segments = renderSegments(v)
        const edited = v.slice(0, v.length >> 1) + 'x' +
            v.slice(v.length >> 1)
        rerenderSegments(v, segments, edited)
    })
    const sizes:number[] = []
    const times:number[] = []
    let outcome:Outcome = { size:0, ms:0 }
    for (let size = 62_500; size <= 1_000_000; size *= 2) {
        const v = build(size)
        let ms:number
        try {
            ms = render(v)
        } catch (err) {
            outcome = { size:v.length, ms:0, error:String(err) }
            break
        }
        sizes.push(size)
        times.push(ms)
        outcome = { size:v.length, ms }
        if (ms > SLOW_RENDER_MS) break
    }
    if (!outcome.error && times.length >= 3) {
        let large = times[times.length - 1]
        let small = times[times.length - 3]
        if (large > LINEAR_TIME_RATIO * small) {
            // Other work on the machine only ever adds time, so the
            // lower of two measurements is the better one.
            large = Math.min(large, render(build(sizes[sizes.length - 1])))
            small = Math.min(small, render(build(sizes[sizes.length - 3])))
        }
        outcome.growth = large / small
    }
    outcomes.set(name, outcome)
    return outcome
}

// Growth, not a time limit: how long 1 MB takes depends on the machine
// and on what else it is doing, but four times the input taking far more
// than four times as long does not. The work counters below cannot see
// time spent inside a string or regex built-in, so this probe stays.
test('full-render-scales-on-hostile-large-input (scale probe: render ' +
    'and re-render time grows near-linearly up to 1 MB)', t => {
    for (const [name, unit] of LONG_SHAPES) {
        const { size, ms, growth, error } = renderUpTo(name, unit)
        if (error) continue
        const took = `${name}: ${size} chars in ${ms.toFixed(0)}ms`
        if (ms <= QUICK_RENDER_MS) {
            t.ok(true, took)
        } else if (growth === undefined) {
            t.fail(`${took}, too slow to measure growth`)
        } else {
            t.ok(
                growth <= LINEAR_TIME_RATIO,
                `${took}, ${growth.toFixed(1)}x a quarter of it`
            )
        }
    }
})

// ---------------------------------------------------------------------
// full-render-scales-on-hostile-large-input
// ---------------------------------------------------------------------

const FAMILIES = [
    '*', '_', '[', '![', '<', '`', '~', '\\', '|', '#', '=', '-', '!',
    '*a', '**a', '_a', '*_', '[a](', '[a]', '](', '<a', '<!--', '&',
    'a ', '``a', '~~a', '> a\n', '- a\n', '1. a\n', '  - a\n', 'a\n',
    'a\n\n', '\n', ' ', '\t', '> - a\n', '- [ ] a\n', '| a |\n', '***\n',
    '<div>\n', 'http://a.b ', 'a_b_', '*a*', '**a**', '`a`', '[a](u)',
    '> *a*\n', '> `c` [l](u)\n', '  *a*\n', '> > *a*\n', '*a_', '**a_',
    '_a*', '> quote _e_\n',
] as const

/**
 * Output bytes per input character a family may take. One character
 * can open a container and be its marker (`>>>>a`): a container span
 * (`<span class="md-task-list-item">`, 32 at most), a marker span
 * (`<span class="md-marker">`, 24), the character escaped (`&quot;`, 6)
 * and two `</span>` (14) make 76. Measured: `>` repeated 42.6x, `*_`
 * 30.7x, nested `- ` lines 27x. (The catalog's 11x was measured on
 * families with few markers per character.)
 */
const MAX_BLOWUP = 80

/** Calls into the string and array built-ins, as a measure of work. */
interface Work {
    exec:number;
    indexOf:number;
    /** Characters `String.prototype.indexOf` looked at. */
    scanned:number;
    /** Array lengths summed over array method calls (an upper bound). */
    iterated:number;
}

const ARRAY_METHODS = [
    'filter', 'some', 'every', 'find', 'findIndex', 'map', 'forEach',
    'reduce', 'includes', 'indexOf', 'flatMap',
] as const

/**
 * Run `fn` with `RegExp.prototype.exec` (which `match`, `replace`,
 * `test` and `split` call too), `String.prototype.indexOf` and the
 * array methods wrapped to count, and return the counts. Deterministic,
 * unlike a clock.
 */
function countWork (fn:() => void):Work {
    const work:Work = { exec:0, indexOf:0, scanned:0, iterated:0 }
    const RP = RegExp.prototype
    const SP = String.prototype
    const AP = Array.prototype as unknown as Record<string, unknown>
    const realExec = RP.exec
    const realIndexOf = SP.indexOf
    const realArray = ARRAY_METHODS.map(m => AP[m])
    RP.exec = function (this:RegExp, str:string) {
        work.exec++
        return realExec.call(this, str)
    }
    SP.indexOf = function (this:string, sub:string, from?:number) {
        work.indexOf++
        const at = realIndexOf.call(this, sub, from)
        const start = Math.max(0, Math.min(this.length, from ?? 0))
        work.scanned += (at < 0 ? this.length : at + String(sub).length) -
            start
        return at
    }
    ARRAY_METHODS.forEach((m, k) => {
        const real = realArray[k] as (...a:unknown[]) => unknown
        AP[m] = function (this:unknown[], ...args:unknown[]) {
            work.iterated += this.length
            return real.apply(this, args)
        }
    })
    try {
        fn()
    } finally {
        RP.exec = realExec
        SP.indexOf = realIndexOf
        ARRAY_METHODS.forEach((m, k) => { AP[m] = realArray[k] })
    }
    return work
}

/**
 * Work at 4n over work at n that still counts as linear: a linear
 * family measures 3.8-4.0 on every counter, a quadratic one 14-16.
 */
const LINEAR_RATIO = 6

const scalingUnit = gs.oneOf(
    gs.sampledFrom([...FAMILIES]),
    // a line nested k containers deep, repeated
    gs.tuples(
        gs.sampledFrom(['> ', '- ', '1. ', '> - ', '- > ', '>']),
        gs.integers({ minValue:1, maxValue:16 })
    ).map(([p, k]) => p.repeat(k) + 'a\n')
)

function scalingCase (tc:TestCase):void {
    const unit = tc.draw(scalingUnit, 'unit')
    const tail = tc.draw(gs.sampledFrom(['', 'a', '\n', '*', ']']), 'tail')
    // The counters are exact, so a small n shows the ratio as well as a
    // large one; 4n stays under 8000 characters.
    const n = tc.draw(gs.integers({ minValue:1000, maxValue:2000 }), 'n')
    const build = (size:number) => {
        return unit.repeat(Math.ceil(size / unit.length)) + tail
    }
    const measure = (v:string) => {
        let html = ''
        const t0 = performance.now()
        const work = countWork(() => { html = renderPreview(v) })
        const ms = performance.now() - t0
        assert(
            html.length <= MAX_BLOWUP * v.length + 1000,
            `output ${html.length} for ${v.length} input characters`
        )
        return { work, ms }
    }
    const small = measure(build(n))
    const large = measure(build(4 * n))
    // Time is a note only (catalog: wall-clock ratios are not the
    // assertion).
    tc.note(`n=${n}: ${small.ms.toFixed(1)}ms, 4n: ${large.ms.toFixed(1)}ms`)
    for (const key of ['exec', 'indexOf', 'scanned', 'iterated'] as const) {
        const a = small.work[key]
        const b = large.work[key]
        assert(
            b <= LINEAR_RATIO * Math.max(a, 1),
            `${key} grew ${(b / Math.max(a, 1)).toFixed(1)}x for 4x input ` +
                `(${a} -> ${b})`
        )
    }
}

property('full-render-scales-on-hostile-large-input: renderPreview ' +
    'work grows near-linearly and output stays proportional',
tc => scalingCase(tc), { weight:0.15 })

/** Multi-line nesting, which the one-line depth sweep cannot reach. */
const NESTED_SHAPES:[string, (d:number) => string][] = [
    ['two quote lines', d => ('> '.repeat(d) + 'a\n').repeat(2)],
    ['quote staircase', d => {
        const lines:string[] = []
        for (let i = 1; i <= d; i += Math.max(1, Math.floor(d / 50))) {
            lines.push('> '.repeat(i) + 'a')
        }
        return lines.join('\n')
    }],
    ['two list lines', d => '- '.repeat(d) + 'a\n' +
        '  '.repeat(d) + 'b\n'],
    ['quote in list lines', d => ('- > '.repeat(d) + 'a\n').repeat(2)],
]

test('full-render-scales-on-hostile-large-input (scale probe: ' +
    'multi-line nesting, doubling depth)', t => {
    for (const [name, build] of NESTED_SHAPES) {
        let failure = ''
        let last = ''
        // Doubling depth, stopping at the first failure, so a shape whose
        // output explodes cannot run the process out of memory.
        for (let d = 25; d <= 1600 && !failure; d *= 2) {
            const v = build(d)
            let html = ''
            let ms:number
            try {
                ms = cpuMs(() => { html = renderPreview(v) })
            } catch (err) {
                failure = `depth ${d}: threw ${String(err)}`
                break
            }
            last = `depth ${d}: ${v.length} chars -> ${html.length} ` +
                `in ${ms.toFixed(0)}ms`
            if (html.length > MAX_BLOWUP * v.length + 1000) {
                failure = `${last} (over ${MAX_BLOWUP}x)`
            } else if (ms > SLOW_RENDER_MS) {
                failure = `${last} (over ${SLOW_RENDER_MS}ms)`
            }
        }
        if (failure) t.fail(`${name}: ${failure}`)
        else t.ok(true, `${name}: ${last}`)
    }
})

// ---------------------------------------------------------------------
// incremental-lex-cost-proportional-to-edit
// ---------------------------------------------------------------------

/** Blocks with no full-lex trigger (`]:`, `<a `, an empty item). */
const PLAIN_BLOCKS = [
    'para *em*', 'two\nlines **b**', '# head `c`', 'title\n===',
    'title\n---', '- a\n- b', '- a\n\n  b', '1. one\n2. two', '- [x] done',
    '> quote\nlazy', '> > nested', '```js\nx < y\n```',
    '```\nbare\n\n\nlines\n```', '| a | b |\n| - | - |\n| 1 | 2 |',
    '    indented', '---', '<http://a.b> [a](/u)', 'a b ~~del~~',
    'www.a.com', '<!--more-->', '<div>\nhtml\n</div>', ' lead',
    '  two-space lead', '- outer\n  - inner',
] as const

const SEPARATORS = ['\n\n', '\n\n', '\n', '\n\n\n'] as const

/** A large trigger-free document from a few repeated block shapes. */
const largeDocument = gs.composite(tc => {
    const shapes = tc.draw(
        gs.arrays(gs.sampledFrom([...PLAIN_BLOCKS]), { minSize:1, maxSize:4 }),
        'shapes'
    )
    const sep = tc.draw(gs.sampledFrom([...SEPARATORS]), 'separator')
    const count = tc.draw(
        gs.integers({ minValue:10, maxValue:4000 }),
        'blocks'
    )
    const parts:string[] = []
    for (let i = 0; i < count; i++) parts.push(shapes[i % shapes.length])
    return parts.join(sep)
})

/**
 * The most blocks a one-character edit may re-lex beyond those whose
 * tokens it really changed. The catalog measured 3-5 on plain
 * paragraphs, but the end search doubles its step after three misses
 * (AGENTS.md), so 1, 2, 3, 5, 9, 17 blocks are all by design: a deletion
 * at 0 in `para *em*` / `    indented` / ` lead` blocks lexes 9 with
 * none changed. 24 is past two doublings and far below a linear walk.
 */
const MAX_LEXED = 24

/** A block's tokens with every range made relative to its start. */
function relativeTokens (b:Block):string {
    const shift = (tk:Token):Token => ({
        ...tk,
        markers:tk.markers.map(r => ({
            start:r.start - b.tokenStart,
            end:r.end - b.tokenStart,
        })),
        text:{
            start:tk.text.start - b.tokenStart,
            end:tk.text.end - b.tokenStart,
        },
        ...(tk.children ? { children:tk.children.map(shift) } : {}),
    })
    return JSON.stringify(b.tokens.map(shift))
}

/**
 * The fewest blocks any incremental lex must produce: those of the full
 * lex of `next` outside the longest unchanged prefix (same offsets and
 * tokens) and suffix (same tokens, moved by the change in length). An
 * edit that changes every block (opening a fence) needs them all.
 */
function necessaryBlocks (
    previous:Block[],
    full:Block[],
    delta:number
):number {
    const most = Math.min(previous.length, full.length)
    let p = 0
    while (p < most &&
        previous[p].tokenStart === full[p].tokenStart &&
        JSON.stringify(previous[p].tokens) === JSON.stringify(full[p].tokens)
    ) p++
    let q = 0
    while (q < most - p) {
        const a = previous[previous.length - 1 - q]
        const b = full[full.length - 1 - q]
        if (b.tokenStart - a.tokenStart !== delta ||
            relativeTokens(a) !== relativeTokens(b)) break
        q++
    }
    return full.length - p - q
}

function lexCostCase (tc:TestCase):void {
    const doc = tc.draw(largeDocument, 'document')
    const at = tc.draw(gs.oneOf(
        gs.just(0),
        gs.just(doc.length),
        gs.integers({ minValue:0, maxValue:doc.length })
    ), 'at')
    const ch = tc.draw(gs.sampledFrom(['x', ' ', '\n', '*', 'DEL']), 'edit')
    const next = ch === 'DEL' ?
        doc.slice(0, Math.max(0, at - 1)) + doc.slice(at) :
        doc.slice(0, at) + ch + doc.slice(at)
    // A full lex is by design for a trigger, so only trigger-free edits
    // are measured.
    tc.assume(!/\]:|<a |^(?:[^\S\n]|>)*(?:[-*+]|\d{1,9}[.)])(?:[^\S\n]|>)*$/im
        .test(next))
    // A `#word` line with a setext underline is a trigger too (AGENTS.md
    // "Incremental tokenize and render").
    tc.assume(!(/^#{1,6}[^# \t\n]/m.test(next) &&
        /^ {0,3}(?:=+|-+)[ \t]*$/m.test(next)))

    const previous = tokenizeBlocks(doc)
    const re = retokenizeBlocks(doc, previous, next)
    const full = tokenizeBlocks(next)
    const lexed = re.blocks.length - re.head - re.tail
    const needed = necessaryBlocks(previous, full, next.length - doc.length)
    tc.note(`${previous.length} blocks, head ${re.head}, tail ${re.tail}, ` +
        `needed ${needed}`)
    sameList(re.blocks, full, 'retokenizeBlocks vs full')
    // Reused head blocks keep their token arrays: they were not lexed.
    for (let i = 0; i < re.head; i++) {
        assert(
            re.blocks[i].tokens === previous[i].tokens,
            `head block ${i} was rebuilt`
        )
    }
    assert(
        lexed - needed <= MAX_LEXED,
        `lexed ${lexed} of ${re.blocks.length} blocks for one character ` +
            `(${needed} changed)`
    )
}

property('incremental-lex-cost-proportional-to-edit: a one-character ' +
    'edit lexes a bounded number of blocks',
lexCostCase, { weight:0.3 })

test('incremental-lex-cost-proportional-to-edit (scale probe: ' +
    '20000 blocks, edits at start, middle and end)', t => {
    for (const shape of PLAIN_BLOCKS) {
        const doc = Array(20000).fill(shape).join('\n\n')
        const previous = tokenizeBlocks(doc)
        for (const at of [0, doc.length >> 1, doc.length]) {
            const next = doc.slice(0, at) + 'x' + doc.slice(at)
            const re = retokenizeBlocks(doc, previous, next)
            const lexed = re.blocks.length - re.head - re.tail
            const needed = necessaryBlocks(
                previous, tokenizeBlocks(next), 1
            )
            const reused = re.blocks.slice(0, re.head)
                .every((b, i) => b.tokens === previous[i].tokens)
            t.ok(
                lexed - needed <= MAX_LEXED && reused,
                `${JSON.stringify(shape)} at ${at}: lexed ${lexed} of ` +
                    `${re.blocks.length} (${needed} changed), head ` +
                    `reused ${reused}`
            )
        }
    }
})
