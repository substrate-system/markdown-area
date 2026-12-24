/**
 * Hegel properties for the pure renderer, the server render and the
 * published builds. Node suite.
 *
 * Catalog slugs (antithesis/scratchbook/property-catalog.md):
 * render-text-preserved, render-readback-is-a-projection,
 * ssr-markup-matches-client (Node half), dist-cjs-esm-render-equivalence,
 * preview-markup-allowlist, escape-html-lossless.
 *
 * The oracles here are independent of `src/`: a small HTML text decoder,
 * a tag scanner with a fixed class allowlist, and a string model of the
 * server's newline handling. No `src/` helper is used as an oracle.
 */
import 'microtags/render-support'
import type { TestCase } from '@hegeldev/hegel'
import * as gs from '@hegeldev/hegel/generators'
import { test } from '@substrate-system/tapzero'
import { MarkdownArea } from '../../src/index.js'
import {
    renderPreview,
    renderSegments,
    rerenderSegments,
    escapeHtml,
    type Highlighter,
    type Segment,
} from '../../src/live-preview.js'
import { tokenize } from '../../src/tokenizer.js'
import { property, assert, assertEqual } from './_property.js'
import {
    markdown,
    markdownLF,
    line,
    inlineText,
    newline,
    PREFIX,
} from './_generators.js'

// -- Independent oracles ------------------------------------------------

const NAMED:Record<string, string> = {
    amp:'&',
    lt:'<',
    gt:'>',
    quot:'"',
    apos:'\'',
}

const ENTITY = /&(#[xX][0-9a-fA-F]+|#[0-9]+|amp|lt|gt|quot|apos);/g

/** Decode HTML character references in one pass (no double decoding). */
function decodeEntities (s:string):string {
    return s.replace(ENTITY, (_m, name:string) => {
        if (name[0] !== '#') return NAMED[name]
        const hex = name[1] === 'x' || name[1] === 'X'
        const code = parseInt(name.slice(hex ? 2 : 1), hex ? 16 : 10)
        // The HTML parser reads `&#0;` as U+FFFD.
        return code === 0 ? '\ufffd' : String.fromCodePoint(code)
    })
}

/** The text content of well-formed markup: tags removed, decoded. */
function htmlText (html:string):string {
    return decodeEntities(html.replace(/<[^>]*>/g, ''))
}

/** Every class attribute the preview may write (KIND_CLASS + marker). */
const CLASSES = new Set([
    'md-marker',
    'md-em',
    'md-strong',
    'md-underline-bold',
    'md-del',
    'md-code',
    'md-link',
    'md-autolink',
    'md-image',
    'md-comment',
    'md-heading',
    'md-hr',
    'md-fenced-code',
    'md-blockquote',
    'md-list-item',
    'md-task-list-item',
    ...[1, 2, 3, 4, 5, 6].map(n => `md-heading md-h${n}`),
])

const OPEN_TAG = /<span class="([^"]*)">/y
const CLOSE_TAG = /<\/span>/y
const TEXT_ENTITY = /&(amp|lt|gt|quot);/y

/**
 * Scan preview markup. Returns a description of the first thing that is
 * not an allowed span tag or escaped text, or null when all is allowed.
 */
function markupViolation (html:string):string|null {
    let depth = 0
    let i = 0
    const at = (k:number) => JSON.stringify(html.slice(k, k + 40))
    while (i < html.length) {
        const c = html[i]
        if (c === '<') {
            OPEN_TAG.lastIndex = i
            const open = OPEN_TAG.exec(html)
            if (open) {
                if (!CLASSES.has(open[1])) {
                    return `class ${JSON.stringify(open[1])} at ${i}`
                }
                depth++
                i = OPEN_TAG.lastIndex
                continue
            }
            CLOSE_TAG.lastIndex = i
            if (CLOSE_TAG.exec(html)) {
                depth--
                if (depth < 0) return `unbalanced </span> at ${i}`
                i = CLOSE_TAG.lastIndex
                continue
            }
            return `disallowed markup ${at(i)}`
        }
        if (c === '>') return `raw > at ${i}: ${at(i)}`
        if (c === '"') return `raw " at ${i}: ${at(i)}`
        if (c === '&') {
            TEXT_ENTITY.lastIndex = i
            if (!TEXT_ENTITY.exec(html)) return `bare & at ${i}: ${at(i)}`
        }
        i++
    }
    return depth === 0 ? null : `${depth} unclosed span(s)`
}

/** Well-formed UTF-16: every surrogate is half of a pair. */
function isWellFormed (s:string):boolean {
    for (let i = 0; i < s.length; i++) {
        const c = s.charCodeAt(i)
        if (c >= 0xD800 && c <= 0xDBFF) {
            const d = s.charCodeAt(i + 1)
            if (!(d >= 0xDC00 && d <= 0xDFFF)) return false
            i++
        } else if (c >= 0xDC00 && c <= 0xDFFF) {
            return false
        }
    }
    return true
}

/**
 * The server's documented handling of `children` (README "Server
 * rendering" and "default value"): line endings become `\n`, then one
 * leading newline is dropped.
 */
function serverValue (children:string):string {
    return children.replace(/\r\n?/g, '\n').replace(/^\n/, '')
}

/**
 * The value a browser hydrates from the server markup: the server writes
 * U+0000 as `&#0;`, which the parser reads as U+FFFD, as a textarea's
 * markup does (ADR-028).
 */
function hydratedValue (children:string):string {
    return serverValue(children).replace(/\0/g, '\ufffd')
}

/**
 * The comment the server puts first when the value it renders still
 * starts with a newline, so hydration drops none (AGENTS.md "Server
 * render with microtags").
 */
const TRIMMED = '<!--md-trimmed-->'

/**
 * What the server writes between the host tags for `value`, given the
 * preview render of the build under test.
 */
function serverMarkup (
    value:string,
    render:(v:string) => string = renderPreview,
):string {
    return (value.startsWith('\n') ? TRIMMED : '') +
        render(value).replace(/\0/g, '&#0;')
}

// -- Generators -----------------------------------------------------------

/** Text that must be escaped or that probes the escaper and renderer. */
const HOSTILE = [
    '<script>alert(1)</script>', '<img src=x onerror=alert(1)>', '"',
    '\'', '&', '&amp;', '&lt;', '&#60;', '&#x3c;', '&quot;', '\0',
    '\u00a0', '\u2028', '\u2029', '\ufeff', '\u200d', '\ud83d',
    '\ude00', '\u{1F600}', 'javascript:alert(1)',
    '[x](javascript:alert(1))', '![a"onerror="x](a.png)',
    '<https://a"><b>', '<a href="javascript:x">', '</span>',
    '<span class="md-marker">', '<!--', '-->', ']]>', '`<b>`', '\\<',
    '\u0085', '\x1b', '\v', '\f', '<', '>', '<>', '</', '&#',
] as const

const loneSurrogate = gs.integers({ minValue:0xD800, maxValue:0xDFFF })
    .map(n => String.fromCharCode(n))

const hostileAtom = gs.oneOf(
    gs.sampledFrom([...HOSTILE]),
    loneSurrogate,
    gs.text({ maxSize:3 }),
)

/** Inline content mixing markdown fragments and hostile atoms. */
const hostileInline = gs.arrays(
    gs.oneOf(hostileAtom, inlineText),
    { maxSize:6 }
).map(parts => parts.join('').replace(/[\r\n]/g, ''))

/** Container prefixes with tabs, which `marked` expands. */
const TAB_PREFIX = [
    '>\t', '> \t', '>\t> ', '> >\t', '\t- ', '-\t', '1.\t', ' \t',
    '- \t- ', '\t> ',
] as const

const hostileLine = gs.oneOf(
    line,
    gs.tuples(
        gs.sampledFrom([...PREFIX, ...TAB_PREFIX]),
        hostileInline
    ).map(([p, t]) => p + t),
)

/** Line-structured documents with hostile inline content. */
const hostileDoc = gs.arrays(
    gs.tuples(hostileLine, newline),
    { maxSize:10 }
).map(pairs => pairs.map(([l, nl]) => l + nl).join(''))

/** Arbitrary text with lone surrogates and hostile atoms spliced in. */
const surrogateText = gs.arrays(hostileAtom, { maxSize:12 })
    .map(parts => parts.join(''))

const REF_USE = ['[x]', '[x][y]', '[y]', '![x]', '[x][]'] as const
const REF_DEF = [
    '[x]: /u', '[y]: /u', '[x]: <u> "t"', '[y]: https://x.y \'t\'',
] as const

/** A markdown document using a reference with its definition below. */
const refDoc = gs.tuples(
    markdownLF,
    gs.sampledFrom([...REF_USE]),
    gs.sampledFrom([...REF_DEF]),
).map(([m, use, def]) => `${m}${use}\n\n${def}`)

/** The widest value domain of this suite. */
const anyValue = gs.oneOf(markdown, hostileDoc, refDoc, surrogateText)

const leadingNewlines = gs.arrays(
    gs.sampledFrom(['\n', '\r\n', '\r']),
    { maxSize:3 }
).map(parts => parts.join(''))

/** Values a server passes as `children`: leading newline runs too. */
const childrenValue = gs.tuples(leadingNewlines, anyValue)
    .map(([lead, v]) => lead + v)

/** Text inserted by one edit of an incremental re-render chain. */
const editText = gs.oneOf(
    hostileAtom,
    inlineText,
    line.map(l => l + '\n'),
    gs.sampledFrom(['\n', '\n\n', '> ', '- ', '```', '# ', '[x]: /u']),
)

/** Strings aimed at the escaper. */
const escapeInput = gs.oneOf(
    gs.text(),
    surrogateText,
    gs.arrays(
        gs.sampledFrom(['&', '<', '>', '"', '\'', 'amp;', 'lt;', '#', ';']),
        { maxSize:20 }
    ).map(parts => parts.join('')),
)

function segmentsHtml (segments:Segment[]):string {
    return segments.map(s => s.html).join('')
}

// -- render-text-preserved --------------------------------------------------

property('render-text-preserved: text of renderPreview equals the value',
    tc => {
        const v = tc.draw(anyValue, 'value')
        assertEqual(
            htmlText(renderPreview(v)), v, 'text of renderPreview(value)'
        )
    },
    { weight:3 }
)

// -- render-readback-is-a-projection ---------------------------------------

const readBack = (v:string) => htmlText(renderPreview(v))

property('render-readback-is-a-projection: read-back is idempotent', tc => {
    const v = tc.draw(anyValue, 'value')
    const once = readBack(v)
    const twice = readBack(once)
    assertEqual(twice, once, 'f(f(value)) vs f(value)')
}, { weight:3 })

property(
    'render-readback-is-a-projection: read-back keeps UTF-16 well-formed',
    tc => {
        const v = tc.draw(anyValue.filter(isWellFormed), 'value')
        const out = readBack(v)
        assert(
            isWellFormed(out),
            `read-back of well-formed value is not well-formed: ${
                JSON.stringify(out)}`
        )
    },
    { weight:3 }
)

// -- ssr-markup-matches-client (Node half) ---------------------------------

const HOST_OPEN = '<markdown-area>'
const HOST_CLOSE = '</markdown-area>'

/** The markup between the host tags of a server render with no attrs. */
function serverInner (children:string):string {
    const html = MarkdownArea.render({}, { children })
    assert(
        html.startsWith(HOST_OPEN) && html.endsWith(HOST_CLOSE),
        `server markup is not one bare host: ${JSON.stringify(html)}`
    )
    return html.slice(HOST_OPEN.length, html.length - HOST_CLOSE.length)
}

property('ssr-markup-matches-client: server markup equals renderPreview',
    tc => {
        const v = tc.draw(childrenValue, 'children')
        assertEqual(
            serverInner(v),
            serverMarkup(serverValue(v)),
            'server inner markup vs renderPreview(normalized)'
        )
    },
    { weight:2 }
)

property('ssr-markup-matches-client: server text equals normalized value',
    tc => {
        const v = tc.draw(childrenValue, 'children')
        assertEqual(
            htmlText(serverInner(v)),
            hydratedValue(v),
            'decoded server text vs normalized children'
        )
    },
    { weight:2 }
)

const ATTR_NAMES = [
    'name', 'placeholder', 'required', 'aria-label', 'id', 'class',
    'maxlength', 'readonly', 'data-x',
] as const

const ATTR = /\s+([^\s"'>/=]+)(?:="([^"]*)")?/y

/** Parse the attributes of the host's open tag; null if malformed. */
function parseHostTag (tag:string):Record<string, string>|null {
    if (!tag.startsWith('<markdown-area') || !tag.endsWith('>')) return null
    const body = tag.slice('<markdown-area'.length, -1)
    const attrs:Record<string, string> = {}
    let i = 0
    while (i < body.length) {
        ATTR.lastIndex = i
        const m = ATTR.exec(body)
        if (!m) return null
        const raw = m[2] ?? ''
        if (/[<>]/.test(raw)) return null
        if (/&(?!(amp|lt|gt|quot|#39|#x27|apos);)/.test(raw)) return null
        attrs[m[1]] = decodeEntities(raw)
        i = ATTR.lastIndex
    }
    return attrs
}

/** A server render with hostile attributes, split at its open tag. */
function hostileRender (tc:TestCase):{
    html:string,
    attrs:Record<string, string>,
    tag:string,
    inner:string,
} {
    const children = tc.draw(childrenValue, 'children')
    const entries = tc.draw(gs.arrays(
        gs.tuples(gs.sampledFrom([...ATTR_NAMES]), hostileInline),
        { maxSize:4 }
    ), 'attrs')
    const attrs:Record<string, string> = {}
    for (const [k, val] of entries) attrs[k] = val
    const html = MarkdownArea.render({}, { attrs, children })
    const openEnd = html.indexOf('>', 0)
    // The open tag ends at the first `>`: attribute values may not hold
    // a raw `>`, which parseHostTag checks.
    assert(openEnd > 0, `no open tag: ${JSON.stringify(html)}`)
    assert(html.endsWith(HOST_CLOSE), `no close tag: ${JSON.stringify(html)}`)
    return {
        html,
        attrs,
        tag:html.slice(0, openEnd + 1),
        inner:html.slice(openEnd + 1, html.length - HOST_CLOSE.length),
    }
}

property('ssr-markup-matches-client: server markup is inert', tc => {
    const { html, tag, inner } = hostileRender(tc)
    assert(parseHostTag(tag), `malformed host tag: ${JSON.stringify(html)}`)
    // The server's own additions to the preview markup: the trimmed
    // mark, and `&#0;` for each U+0000.
    const bad = markupViolation(
        (inner.startsWith(TRIMMED) ? inner.slice(TRIMMED.length) : inner)
            .replace(/&#0;/g, '\0')
    )
    assert(bad === null, `server inner markup: ${bad}`)
}, { weight:2 })

property('ssr-markup-matches-client (attributes): the host attributes ' +
    'decode to the attrs given', tc => {
    const { html, attrs, tag } = hostileRender(tc)
    const parsed = parseHostTag(tag)
    assert(parsed, `malformed host tag: ${JSON.stringify(html)}`)
    assertEqual(parsed, attrs, 'decoded host attributes vs attrs given')
}, { weight:2 })

// -- preview-markup-allowlist -------------------------------------------

property('preview-markup-allowlist: full render emits only md spans', tc => {
    const v = tc.draw(anyValue, 'value')
    const segments = renderSegments(v)
    const whole = markupViolation(segmentsHtml(segments))
    assert(whole === null, `renderPreview: ${whole}`)
    segments.forEach((s, i) => {
        const bad = markupViolation(s.html)
        assert(bad === null, `segment ${i} [${s.start},${s.end}): ${bad}`)
    })
}, { weight:3 })

property(
    'preview-markup-allowlist: incremental re-render chains emit only md spans',
    tc => {
        let value = tc.draw(anyValue, 'initial')
        let segments = renderSegments(value)
        const steps = tc.draw(gs.integers({ minValue:1, maxValue:6 }), 'steps')
        for (let k = 0; k < steps; k++) {
            const at = tc.draw(
                gs.integers({ minValue:0, maxValue:value.length }),
                `at${k}`
            )
            const del = tc.draw(gs.integers({
                minValue:0,
                maxValue:Math.min(6, value.length - at),
            }), `del${k}`)
            const ins = tc.draw(editText, `insert${k}`)
            const next = value.slice(0, at) + ins + value.slice(at + del)
            const prevValue = value
            const prevSegments = segments
            segments = rerenderSegments(prevValue, prevSegments, next)
            value = next
            const whole = markupViolation(segmentsHtml(segments))
            assert(whole === null, `step ${k}: ${whole}`)
            segments.forEach((s, i) => {
                const bad = markupViolation(s.html)
                assert(bad === null, `step ${k} segment ${i}: ${bad}`)
            })
        }
    },
    { weight:2 }
)

// -- escape-html-lossless ---------------------------------------------------

property('escape-html-lossless: decoding escapeHtml gives the input', tc => {
    const s = tc.draw(escapeInput, 's')
    assertEqual(decodeEntities(escapeHtml(s)), s, 'decode(escapeHtml(s))')
}, { weight:3 })

property('escape-html-lossless: escaped text holds no markup syntax', tc => {
    const s = tc.draw(escapeInput, 's')
    const bad = markupViolation(escapeHtml(s))
    assert(bad === null, `escapeHtml(s): ${bad}`)
}, { weight:3 })

// escapeHtml leaves `'` raw. That is safe only while no attribute the
// preview writes is single-quoted; this checks that coupling.
property('escape-html-lossless: no preview attribute is single-quoted', tc => {
    const s = tc.draw(gs.oneOf(escapeInput, anyValue), 's')
    const html = renderPreview(s)
    const tags = html.match(/<[^>]*>/g) ?? []
    const quoted = tags.find(tag => /=\s*'/.test(tag))
    assert(
        quoted === undefined,
        `single-quoted attribute ${quoted} in ${JSON.stringify(html)}`
    )
}, { weight:3 })

// -- dist-cjs-esm-render-equivalence ---------------------------------------

declare const process:{
    cwd():string;
    getBuiltinModule(id:string):any;
}

interface Build {
    label:string;
    renderPreview:(v:string) => string;
    tokenize:(v:string) => unknown;
    useHighlighter:(h:Highlighter|null) => void;
    rootUseHighlighter:(h:Highlighter|null) => void;
    render:(props:object, opts:{ children:string }) => string;
}

const PKG = '@substrate-system/markdown-area'
const threads = process.getBuiltinModule('node:worker_threads')

/** Every exports-map target this package publishes, per condition. */
const BUILDS = [
    ['esm', 'import', ['', '/live-preview', '/tokenizer']],
    ['cjs', 'require', ['', '/live-preview', '/tokenizer']],
    ['min-esm', 'import',
        ['/min/index', '/min/live-preview', '/min/tokenizer']],
] as const

/**
 * Runs in a thread per build. A realm holds one signal engine, and the
 * ESM, CommonJS and min builds each bring their own copy, as does this
 * bundle's `src/`. So no two of them can load in one realm.
 */
const BUILD_THREAD = `
const { workerData } = require('node:worker_threads')
const { createRequire } = require('node:module')
const { port, signal, how, specs, cwd } = workerData
const pkgRequire = createRequire(cwd + '/package.json')
let root, lp, tk
// A text-preserving stub that marks what it highlighted.
const stub = {
    highlight: code => '<span class="token">' + lp.escapeHtml(code) +
        '</span>',
}
const calls = {
    async load () {
        const errors = []
        const loaded = []
        for (const spec of specs) {
            try {
                loaded.push(how === 'import' ?
                    await import(spec) :
                    pkgRequire(spec))
            } catch (err) {
                loaded.push(undefined)
                errors.push(how + ' ' + spec + ': ' +
                    String(err && err.message).split('\\n')[0])
            }
        }
        ;[root, lp, tk] = loaded
        return { errors, count: loaded.filter(Boolean).length }
    },
    renderPreview: v => lp.renderPreview(v),
    tokenize: v => tk.tokenize(v),
    render: v => root.MarkdownArea.render({}, { children: v }),
    useHighlighter: on => lp.useHighlighter(on ? stub : null),
    rootUseHighlighter: on => root.useHighlighter(on ? stub : null),
}
port.on('message', async ([name, arg]) => {
    let reply
    try {
        reply = { value: await calls[name](arg) }
    } catch (err) {
        reply = { error: String(err && err.message) }
    }
    port.postMessage(reply)
    Atomics.store(signal, 0, 1)
    Atomics.notify(signal, 0)
})
`

/** How long a build's thread may take to answer one call. */
const ANSWER_MS = 60_000

/**
 * Start a build's thread. The function returned calls into it and
 * blocks for the answer, so the properties stay synchronous.
 */
function buildThread (
    label:string,
    how:string,
    specs:readonly string[]
):(name:string, arg?:unknown) => any {
    const { port1, port2 } = new threads.MessageChannel()
    const signal = new Int32Array(new SharedArrayBuffer(4))
    const worker = new threads.Worker(BUILD_THREAD, {
        eval:true,
        // Not this process's `--input-type=module`: the source is
        // CommonJS.
        execArgv:[],
        workerData:{
            port:port2,
            signal,
            how,
            specs:specs.map(sub => PKG + sub),
            cwd:process.cwd(),
        },
        transferList:[port2],
    })
    worker.unref()

    return (name, arg) => {
        Atomics.store(signal, 0, 0)
        port1.postMessage([name, arg])
        if (Atomics.wait(signal, 0, 0, ANSWER_MS) === 'timed-out') {
            throw new Error(`no answer from the ${label} build`)
        }
        const reply = threads.receiveMessageOnPort(port1).message
        if ('error' in reply) throw new Error(`${label}: ${reply.error}`)
        return reply.value
    }
}

const loadErrors:string[] = []
const builds:Build[] = []
let loadedCount = 0
for (const [label, how, specs] of BUILDS) {
    const call = buildThread(label, how, specs)
    const { errors, count } = call('load')
    loadErrors.push(...errors)
    loadedCount += count
    if (count < specs.length) continue
    builds.push({
        label,
        renderPreview:v => call('renderPreview', v),
        tokenize:v => call('tokenize', v),
        useHighlighter:h => call('useHighlighter', h !== null),
        rootUseHighlighter:h => call('rootUseHighlighter', h !== null),
        render:(_props, opts) => call('render', opts.children),
    })
}

const distBuilt = loadedCount > 0

/** The builds, all of them: a property over none would pass. */
function everyBuild ():Build[] {
    assert(
        builds.length === BUILDS.length,
        'a published build did not load: ' + loadErrors.join('; ')
    )
    return builds
}

// A skip is reported with a TAP `# SKIP` directive, not as a pass.
if (!distBuilt) {
    test('dist-cjs-esm-render-equivalence: skipped', t => {
        t.ok(true, 'dist-cjs-esm-render-equivalence # SKIP dist/ is not ' +
            'built; run `npm run build` first')
    })
} else {
    test('dist-cjs-esm-render-equivalence: every exports target loads',
        t => {
            t.equal(
                loadErrors.join('\n'),
                '',
                'every import/require target in the exports map loads'
            )
        }
    )

    property(
        'dist-cjs-esm-render-equivalence: published builds agree',
        tc => {
            const v = tc.draw(childrenValue, 'value')
            const [first, ...rest] = everyBuild()
            const want = {
                html:first.renderPreview(v),
                tokens:JSON.stringify(first.tokenize(v)),
                ssr:first.render({}, { children:v }),
            }
            for (const b of rest) {
                assertEqual(b.renderPreview(v), want.html,
                    `${b.label} renderPreview vs ${first.label}`)
                assertEqual(JSON.stringify(b.tokenize(v)), want.tokens,
                    `${b.label} tokenize vs ${first.label}`)
                assertEqual(b.render({}, { children:v }), want.ssr,
                    `${b.label} MarkdownArea.render vs ${first.label}`)
            }
        }
    )

    // dist/ is gitignored and built by hand, so it can predate src/.
    // That is a precondition of this property, not a fault: a stale
    // build is reported as a skip.
    const fs = process.getBuiltinModule('node:fs')
    const newest = (dir:string, ext:string) => Math.max(
        ...fs.readdirSync(dir)
            .filter((f:string) => f.endsWith(ext))
            .map((f:string) => fs.statSync(`${dir}/${f}`).mtimeMs)
    )
    const cwd = process.cwd()
    const oldestDist = Math.min(
        ...fs.readdirSync(`${cwd}/dist`)
            .filter((f:string) => /\.(c?js)$/.test(f))
            .map((f:string) => fs.statSync(`${cwd}/dist/${f}`).mtimeMs)
    )
    const distStale = newest(`${cwd}/src`, '.ts') > oldestDist

    if (distStale) {
        test('dist-cjs-esm-render-equivalence: published builds equal src',
            t => {
                t.ok(true, 'dist-cjs-esm-render-equivalence: published ' +
                    'builds equal src # SKIP dist/ is older than src/; ' +
                    'run `npm run build` to check it against src')
            }
        )
    } else {
        property(
            'dist-cjs-esm-render-equivalence: published builds equal src',
            tc => {
                const v = tc.draw(childrenValue, 'value')
                const html = renderPreview(v)
                const tokens = JSON.stringify(tokenize(v))
                const ssr = MarkdownArea.render({}, { children:v })
                for (const b of everyBuild()) {
                    assertEqual(b.renderPreview(v), html,
                    `${b.label} renderPreview vs src`)
                    assertEqual(JSON.stringify(b.tokenize(v)), tokens,
                    `${b.label} tokenize vs src`)
                    assertEqual(b.render({}, { children:v }), ssr,
                    `${b.label} MarkdownArea.render vs src`)
                }
            }
        )
    }

    /**
     * A text-preserving stub that marks what it highlighted. A function
     * cannot cross to a build's thread, so the thread installs its own
     * copy when it is passed this one.
     */
    const stub:Highlighter = {
        highlight:code => `<span class="token">${escapeHtml(code)}</span>`,
    }

    const fencedDoc = gs.tuples(
        markdownLF,
        gs.sampledFrom(['```js', '```py x', '~~~ts', '````c']),
        inlineText,
    ).map(([m, open, code]) => {
        const close = open.match(/^[`~]+/)![0]
        return `${open}\n${code}\n${close}\n${m}`
    })

    property(
        'dist-cjs-esm-render-equivalence: one highlighter per module system',
        tc => {
            const v = tc.draw(gs.oneOf(fencedDoc, anyValue), 'value')
            const split:string[] = []
            for (const b of everyBuild()) {
                b.rootUseHighlighter(stub)
                try {
                    const inner = b.render({}, { children:v })
                        .slice(HOST_OPEN.length, -HOST_CLOSE.length)
                    const sub = serverMarkup(serverValue(v), b.renderPreview)
                    if (inner !== sub) {
                        split.push(`${b.label}: root render ` +
                            `${JSON.stringify(inner)} vs live-preview ` +
                            `entry ${JSON.stringify(sub)}`)
                    }
                } finally {
                    b.rootUseHighlighter(null)
                    b.useHighlighter(null)
                }
            }
            assert(
                split.length === 0,
                'highlighter installed through the root entry is not ' +
                    'seen by the live-preview entry: ' + split.join(' | ')
            )
        }
    )
}
