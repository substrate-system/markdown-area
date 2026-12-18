/// <reference types="node" />
/**
 * Hegel property suite for the highlighter seam (src/live-preview.ts)
 * and the Prism adapter (src/prism.ts). Pure Node, no DOM.
 *
 * Every property that installs a highlighter ends with
 * `useHighlighter(null)`.
 */
import * as hegel from '@hegeldev/hegel'
import * as gs from '@hegeldev/hegel/generators'
import { execFileSync } from 'node:child_process'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { Worker } from 'node:worker_threads'
import {
    useHighlighter,
    watchHighlighter,
    type Highlighter
} from '../../src/live-preview.js'
import { prism } from '../../src/prism.js'
import { property, propertyAsync, assert, assertEqual } from './_property.js'

// ---------------------------------------------------------------------
// highlighter-watcher-unsubscribe-during-notify
// ---------------------------------------------------------------------

type Action = 'noop'|'unsubOther'|'unsubSelf'|'subOther'

interface WatchState {
    live:Map<number, () => void>;
    /** Ids whose unsubscribe function has been called. */
    gone:Set<number>;
    /** Per-use call log: ids in call order. */
    calls:number[];
    /** Ids live when the current use started. */
    started:Set<number>;
    armed:boolean;
    next:number;
    current:Highlighter|null;
    errors:string[];
    uses:number;
}

function makeHighlighter (tag:string):Highlighter {
    return { highlight:() => tag } as Highlighter
}

function unsub (s:WatchState, id:number):void {
    const stop = s.live.get(id)
    if (!stop) return
    stop()
    s.live.delete(id)
    s.gone.add(id)
}

/**
 * Start a watcher that does `action` each time a use calls it. A
 * `subOther` watcher starts a new, plain watcher from inside the call,
 * which that use must not call (it was not live when the use began).
 */
function addWatcher (s:WatchState, action:Action, pick:number):void {
    const id = s.next++
    let first = true
    const stop = watchHighlighter(h => {
        if (first) {
            // The initial call receives the installed one.
            first = false
            if (h !== s.current) {
                s.errors.push(`watcher ${id}: initial call`)
            }
            return
        }
        if (s.gone.has(id)) {
            s.errors.push(`watcher ${id} called after unsubscribe`)
        }
        if (h !== s.current) {
            s.errors.push(`watcher ${id}: wrong highlighter`)
        }
        s.calls.push(id)
        if (!s.armed) return
        if (action === 'unsubSelf') unsub(s, id)
        if (action === 'unsubOther') {
            const ids = [...s.live.keys()].filter(i => i !== id)
            if (ids.length) unsub(s, ids[pick % ids.length])
        }
        if (action === 'subOther') addWatcher(s, 'noop', 0)
    })
    s.live.set(id, stop)
}

const watchMachine:hegel.stateful.StateMachine<WatchState> = {
    rules:{
        watch:(tc, s) => {
            const action = tc.draw(gs.sampledFrom(
                ['noop', 'unsubOther', 'unsubSelf', 'subOther'] as Action[]
            ), 'action')
            const pick = tc.draw(
                gs.integers({ minValue:0, maxValue:7 }), 'pick'
            )
            addWatcher(s, action, pick)
        },
        unwatch:(tc, s) => {
            tc.assume(s.live.size > 0)
            const ids = [...s.live.keys()]
            unsub(s, tc.draw(gs.sampledFrom(ids), 'id'))
        },
        use:(tc, s) => {
            const h = tc.draw(gs.booleans(), 'null') ?
                null :
                makeHighlighter(`h${s.uses++}`)
            s.current = h
            s.calls = []
            s.started = new Set(s.live.keys())
            s.armed = true
            useHighlighter(h)
            s.armed = false
            const seen = new Map<number, number>()
            for (const id of s.calls) {
                seen.set(id, (seen.get(id) ?? 0) + 1)
            }
            for (const [id, n] of seen) {
                if (n !== 1) s.errors.push(`watcher ${id} called ${n}x`)
                if (!s.started.has(id)) {
                    s.errors.push(`watcher ${id} added mid-use, called`)
                }
            }
            // Live at the end and live at the start: called exactly once.
            for (const id of s.live.keys()) {
                if (s.started.has(id) && !seen.has(id)) {
                    s.errors.push(`live watcher ${id} not called`)
                }
            }
        },
    },
    invariants:{
        noErrors:(_tc, s) => {
            if (s.errors.length) throw new Error(s.errors[0])
        },
    },
}

property(
    'highlighter-watcher-unsubscribe-during-notify: an unsubscribed ' +
    'watcher is never called again; live watchers are called once',
    tc => {
        const s:WatchState = {
            live:new Map(),
            gone:new Set(),
            calls:[],
            started:new Set(),
            armed:false,
            next:0,
            current:null,
            errors:[],
            uses:0,
        }
        useHighlighter(null)
        try {
            hegel.stateful.run(tc, watchMachine, s)
        } finally {
            for (const id of [...s.live.keys()]) unsub(s, id)
            useHighlighter(null)
        }
    }
)

// ---------------------------------------------------------------------
// Prism helpers
// ---------------------------------------------------------------------

interface PrismGlobal {
    languages:Record<string, unknown>;
}

const prismGlobal = () => (globalThis as { Prism?:PrismGlobal }).Prism!

/** Decode the entities Prism writes, then check text equals `code`. */
function decode (text:string):string {
    return text
        .replace(/&#x([0-9a-f]+);/gi, (_m, n) =>
            String.fromCodePoint(parseInt(n, 16)))
        .replace(/&#(\d+);/g, (_m, n) => String.fromCodePoint(Number(n)))
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&amp;/g, '&')
}

// Prism's markup grammar adds a `title` attribute to named entities, so
// a span may carry one inert `title` next to its class.
const OPEN = '<span class="token [^"<>]*"(?: title="[^"<>]*")?>'
const INERT = new RegExp(`^(?:[^<]|${OPEN}|</span>)*$`)

function stripTags (html:string):string {
    return html.replace(new RegExp(`${OPEN}|</span>`, 'g'), '')
}

function assertInert (html:string, code:string):void {
    assert(INERT.test(html), `markup beyond token spans: ${html}`)
    let depth = 0
    for (const m of html.matchAll(/<span |<\/span>/g)) {
        depth += m[0] === '<span ' ? 1 : -1
        assert(depth >= 0, 'unbalanced span close')
    }
    assert(depth === 0, 'unbalanced span open')
    assertEqual(decode(stripTags(html)), code, 'text of highlighted html')
}

const codeFragments = [
    ' ', '  ', ' ', '  ', '\n', '\t', '<', '>', '&',
    '&amp;', '&lt;', '&#160;', '"', "'", '<img onerror=x>', '</span>',
    '<script>', 'var ', 'function f() {}', '// c', '/* c */', 'a:b;',
    '{"k": 1}', '1.5', '"s"', '\u{1F600}', '\u{1F468}‍\u{1F469}',
    'é', 'é', '\u2028', '`$' + '{x}`', '=>', '<!-- c -->',
]

const codeGen = gs.composite(tc => {
    const parts = tc.draw(gs.arrays(
        gs.oneOf(
            gs.sampledFrom(codeFragments),
            gs.text({ maxSize:4 })
        ),
        { maxSize:10 }
    ), 'parts')
    return parts.join('')
})

// ---------------------------------------------------------------------
// prism-adapter-output-inert
// ---------------------------------------------------------------------

const PROTO_NAMES = [
    '__proto__', 'constructor', 'toString', 'valueOf', 'hasOwnProperty',
    'isPrototypeOf', 'propertyIsEnumerable', 'toLocaleString',
]

propertyAsync(
    'prism-adapter-output-inert: output is only token spans, its text ' +
    'equals the code, and prototype names reach no loader',
    async tc => {
        const calls:string[] = []
        const track = (name:string, fn:() => Promise<unknown>) =>
            () => { calls.push(name); return fn() }
        const loaders = {
            javascript:track('javascript', async () => {
                await import('prismjs/components/prism-clike.js')
                await import('prismjs/components/prism-javascript.js')
            }),
            css:track('css', async () => {
                await import('prismjs/components/prism-css.js')
            }),
            json:track('json', async () => {
                await import('prismjs/components/prism-json.js')
            }),
            markup:track('markup', async () => {
                await import('prismjs/components/prism-markup.js')
            }),
        }
        const h = prism(loaders)
        const lang = tc.draw(gs.oneOf(
            gs.sampledFrom(['javascript', 'css', 'json', 'markup']),
            gs.sampledFrom(PROTO_NAMES),
            gs.text({ maxSize:8 })
        ), 'lang')
        const code = tc.draw(codeGen, 'code')
        const known = Object.hasOwn(loaders, lang)
        // Not loaded yet: never throws, never markup.
        assert(h.highlight(code, lang) === null, 'highlight before load')
        await h.load(lang)
        const html = h.highlight(code, lang)
        if (known) {
            assert(html !== null, `${lang} not highlighted after load`)
            assertInert(html, code)
        } else {
            assert(html === null, 'unknown name highlighted')
            assertEqual(calls, [], 'loader calls for an unknown name')
        }
        for (const name of calls) {
            assert(Object.hasOwn(loaders, name), 'loader for non-own name')
        }
    }
)

// ---------------------------------------------------------------------
// prism-load-failure-recovery
// ---------------------------------------------------------------------

type Mode = 'ok'|'partial'|'reject'|'throws'|'nonPromise'|'noRegister'|
    'wrongKey'|'registerThenDelete'|'never'

const MODES:Mode[] = ['ok', 'partial', 'reject', 'throws', 'nonPromise',
    'noRegister', 'wrongKey', 'registerThenDelete', 'never']

/**
 * Keys `Prism.languages` has without any grammar: inherited from
 * `Object.prototype`, or Prism's own helpers.
 */
const INHERITED_NAMES = [
    '__proto__', 'constructor', 'toString', 'valueOf', 'hasOwnProperty',
    'extend', 'insertBefore', 'DFS',
]

/** An own, enumerable data property, even for `__proto__`. */
function setOwn (obj:object, key:string, value:unknown):void {
    Object.defineProperty(obj, key, {
        value, writable:true, enumerable:true, configurable:true,
    })
}

let caseId = 0

type LoadOp = ['highlight'|'load'|'settle', number]

/**
 * Loader groups of every failure mode, then a drawn sequence of
 * highlight, load and settle (let pending loads finish) on the mapped
 * names, checked against a per-name model after each step: a name is
 * ready once its loader settled and registered that name as an own
 * key, and only then highlighted. Some mapped names are ones that
 * `Prism.languages` already answers for (`constructor`, `extend`).
 */
async function loadFailureCase (tc:hegel.TestCase):Promise<void> {
    const id = caseId++
    const groups = tc.draw(gs.arrays(
        gs.tuples(
            gs.sampledFrom(MODES),
            gs.integers({ minValue:1, maxValue:3 })
        ),
        { minSize:1, maxSize:4 }
    ), 'groups')
    const Prism = prismGlobal()
    const unhandled:unknown[] = []
    const onUnhandled = (e:unknown) => { unhandled.push(e) }
    // What each touched `Prism.languages` key held before, to put back.
    const saved = new Map<string, PropertyDescriptor|undefined>()
    const touch = (name:string) => {
        if (!saved.has(name)) {
            saved.set(name, Object.getOwnPropertyDescriptor(
                Prism.languages, name
            ))
        }
    }
    const register = (name:string) => {
        touch(name)
        setOwn(Prism.languages, name, { word:/\w+/ })
    }
    const languages:Record<string, () => Promise<unknown>> = {}
    const callCount = new Map<string, number>()
    const expectReady = new Set<string>()
    const allNames:string[] = []
    const groupOf = new Map<string, string>()
    const neverGroups = new Set<string>()
    const used = new Set<string>()
    groups.forEach(([mode, size], gi) => {
        const names = Array.from({ length:size }, (_v, i) => {
            const fresh = `pbt${id}g${gi}n${i}`
            const pick = tc.draw(gs.oneOf(
                gs.just(fresh),
                gs.sampledFrom(INHERITED_NAMES)
            ), 'name')
            const name = used.has(pick) ? fresh : pick
            used.add(name)
            return name
        })
        const key = `g${gi}`
        const loader = ():Promise<unknown> => {
            callCount.set(key, (callCount.get(key) ?? 0) + 1)
            switch (mode) {
                case 'ok':
                    names.forEach(register)
                    return Promise.resolve()
                case 'partial':
                    register(names[0])
                    return Promise.resolve()
                case 'reject':
                    return Promise.reject(new Error('boom'))
                case 'throws':
                    throw new Error('boom')
                case 'nonPromise':
                    names.forEach(register)
                    return undefined as unknown as Promise<unknown>
                case 'noRegister':
                    return Promise.resolve()
                case 'wrongKey':
                    register(names[0] + 'x')
                    return Promise.resolve()
                case 'registerThenDelete':
                    names.forEach(register)
                    names.forEach(n => { delete Prism.languages[n] })
                    return Promise.resolve()
                default:
                    return new Promise(() => {})
            }
        }
        for (const n of names) {
            setOwn(languages, n, loader)
            groupOf.set(n, key)
        }
        allNames.push(...names)
        if (mode === 'ok' || mode === 'nonPromise') {
            names.forEach(n => expectReady.add(n))
        }
        if (mode === 'partial') expectReady.add(names[0])
        if (mode === 'never') neverGroups.add(key)
    })
    const code = tc.draw(codeGen, 'code')
    const ops = tc.draw(gs.arrays(gs.oneOf<LoadOp>(
        gs.tuples(
            gs.sampledFrom<LoadOp[0]>(['highlight', 'load']),
            gs.integers({ minValue:0, maxValue:allNames.length - 1 })
        ),
        gs.just<LoadOp>(['settle', 0])
    ), { maxSize:12 }), 'ops')
    const h = prism(languages)
    let notified = 0
    h.subscribe(() => { notified++ })
    const rejected:unknown[] = []
    const started = new Set<string>()
    const settled = new Set<string>()
    let readySoFar = 0
    const isReady = (n:string) =>
        settled.has(groupOf.get(n)!) && expectReady.has(n)
    const highlightStep = (n:string, what:string) => {
        const out = h.highlight(code, n)
        if (isReady(n)) {
            assert(out !== null, `${n} should be ready (${what})`)
            assertEqual(decode(stripTags(out)), code, 'highlighted text')
        } else {
            assert(out === null, `${n} should be unavailable (${what})`)
            started.add(groupOf.get(n)!)
        }
    }
    const loadStep = (n:string) => {
        h.load(n).catch(err => { rejected.push(err) })
        started.add(groupOf.get(n)!)
    }
    const settle = async () => {
        await new Promise(r => setImmediate(r))
        await new Promise(r => setImmediate(r))
        for (const key of started) {
            if (neverGroups.has(key) || settled.has(key)) continue
            settled.add(key)
            readySoFar += allNames.filter(n =>
                groupOf.get(n) === key && expectReady.has(n)).length
        }
        assertEqual(notified, readySoFar, 'listener notifications')
    }
    // Every draw is above, so nothing below can leave the handler on.
    process.on('unhandledRejection', onUnhandled)
    try {
        // Unknown and prototype names: no loader, no throw.
        for (const n of PROTO_NAMES) {
            if (Object.hasOwn(languages, n)) continue
            assert(h.highlight(code, n) === null, `${n} highlighted`)
            await h.load(n)
        }
        assertEqual(callCount.size, 0, 'loaders called for proto names')
        for (const [i, [op, k]] of ops.entries()) {
            const what = `op ${i} ${op}`
            if (op === 'highlight') highlightStep(allNames[k], what)
            else if (op === 'load') loadStep(allNames[k])
            else await settle()
        }
        // Then every name: start every load, let them finish, check.
        for (const n of allNames) highlightStep(n, 'final')
        for (const n of allNames) loadStep(n)
        await settle()
        for (const n of allNames) highlightStep(n, 'after settling')
        assertEqual(rejected.map(String), [], 'rejected load() calls')
        assertEqual(unhandled.length, 0, 'unhandled rejections')
        for (const [key, n] of callCount) {
            assert(n === 1, `loader ${key} called ${n} times`)
        }
        // A failed or hung name does not poison a fresh instance.
        const fresh = prism({
            [`fresh${id}`]:async () => { register(`fresh${id}`) },
        })
        await fresh.load(`fresh${id}`)
        assert(
            fresh.highlight(code, `fresh${id}`) !== null,
            'working instance poisoned'
        )
    } finally {
        process.off('unhandledRejection', onUnhandled)
        for (const [name, desc] of saved) {
            delete Prism.languages[name]
            if (desc) Object.defineProperty(Prism.languages, name, desc)
        }
    }
}

propertyAsync(
    'prism-load-failure-recovery: load() never rejects, failures stay ' +
    'null and isolated, listeners fire once per ready name',
    loadFailureCase
)

// ---------------------------------------------------------------------
// restore-nbsp-terminates
// ---------------------------------------------------------------------

/**
 * `restoreNbsp` is not exported and may loop forever, so it runs in a
 * Worker with a watchdog. The worker bundles src/prism.ts, replaces
 * `Prism.highlight` with a fixed HTML string and calls the adapter.
 */
const WORKER_SOURCE = `
const { workerData, parentPort } = require('node:worker_threads')
const flag = new Int32Array(workerData.shared, 0, 2)
const bytes = new Uint8Array(workerData.shared, 8)
function finish (status, text) {
    const buf = Buffer.from(text)
    const n = Math.min(buf.length, bytes.length)
    bytes.set(buf.subarray(0, n))
    Atomics.store(flag, 1, n)
    Atomics.store(flag, 0, status)
    Atomics.notify(flag, 0)
}
import(workerData.url).then(mod => {
    finish(1, 'ready')
    parentPort.on('message', async msg => {
        try {
            const Prism = globalThis.Prism
            Prism.languages.x = {}
            const h = mod.prism({ x: async () => {} })
            await h.load('x')
            Prism.highlight = () => msg.html
            // JSON keeps lone surrogates, which UTF-8 bytes would not.
            finish(1, JSON.stringify(String(h.highlight(msg.code, 'x'))))
        } catch (err) {
            finish(2, JSON.stringify(String(err)))
        }
    })
}, err => finish(2, String(err)))
`

interface Probe {
    run (code:string, html:string):{ done:boolean, out:string }
}

let probe:Probe|null = null

function startProbe ():Probe {
    const dir = mkdtempSync(join(tmpdir(), 'md-area-prism-'))
    const out = join(dir, 'prism.mjs')
    execFileSync('npx', [
        'esbuild', join(process.cwd(), 'src/prism.ts'), '--bundle',
        '--format=esm', '--platform=node', `--outfile=${out}`,
        '--log-level=error',
    ], { stdio:'pipe' })
    const shared = new SharedArrayBuffer(8 + 1 << 20)
    const flag = new Int32Array(shared, 0, 2)
    const bytes = new Uint8Array(shared, 8)
    let worker:Worker|null = null
    const spawn = (timeout:number) => {
        Atomics.store(flag, 0, 0)
        worker = new Worker(WORKER_SOURCE, {
            eval:true,
            // Not the parent's `--input-type=module`: the source uses
            // `require`.
            execArgv:[],
            workerData:{ shared, url:pathToFileURL(out).href },
            resourceLimits:{ maxOldGenerationSizeMb:256 },
        })
        worker.unref()
        worker.on('error', () => {})
        Atomics.wait(flag, 0, 0, timeout)
        const status = Atomics.load(flag, 0)
        assert(status === 1, `probe worker did not start (status ${
            status}: ${Buffer.from(bytes.slice(0, Atomics.load(flag, 1)))
            .toString()})`)
    }
    return {
        run (code, html) {
            if (!worker) spawn(60_000)
            Atomics.store(flag, 0, 0)
            worker!.postMessage({ code, html })
            Atomics.wait(flag, 0, 0, 400)
            // A busy machine can delay a call that does finish: give it
            // a second, longer window before calling it a hang.
            if (Atomics.load(flag, 0) === 0) {
                Atomics.wait(flag, 0, 0, HANG_MS - 400)
            }
            const status = Atomics.load(flag, 0)
            if (status === 0) {
                worker!.terminate().catch(() => {})
                worker = null
                return { done:false, out:'' }
            }
            const n = Atomics.load(flag, 1)
            const text = JSON.parse(Buffer.from(bytes.slice(0, n)).toString())
            return { done:true, out:status === 1 ? text : `error: ${text}` }
        },
    }
}

/** A call on a short string that runs this long is taken to hang. */
const HANG_MS = 2000

const htmlFragments = [
    '<', '>', '&', ';', '&amp;', '&lt;', '<span class="token a">',
    '</span>', ' ', ' ', 'a', '\n', '<b', '&x', '\u{1F600}',
]

const htmlGen = gs.composite(tc => tc.draw(gs.arrays(
    gs.oneOf(gs.sampledFrom(htmlFragments), gs.text({ maxSize:3 })),
    { maxSize:8 }
), 'htmlParts').join(''))

/** Prism's `util.encode`: `&` and `<` escaped, each NBSP a space. */
function prismEncode (text:string):string {
    return text.replace(/&/g, '&amp;').replace(/</g, '&lt;')
        .replace(/\u00a0/g, ' ')
}

/**
 * HTML as Prism would write it for `code`: runs of the code, encoded,
 * some wrapped in token spans.
 */
const wellFormed = gs.composite(tc => {
    const parts = tc.draw(gs.arrays(gs.tuples(
        gs.oneOf(gs.sampledFrom(NBSP_FRAGMENTS), gs.text({ maxSize:3 })),
        gs.booleans()
    ), { maxSize:8 }), 'runs')
    const code = parts.map(p => p[0]).join('') + '\u00a0'
    const html = parts.map(([text, wrap]) => wrap ?
        `<span class="token x">${prismEncode(text)}</span>` :
        prismEncode(text)).join('') + ' '
    return { code, html }
})

property(
    'restore-nbsp-terminates: the adapter returns for any HTML the ' +
    'highlighter produces, malformed included, and for well-formed ' +
    'HTML its text is the code',
    tc => {
        probe ??= startProbe()
        const formed = tc.draw(gs.booleans(), 'wellFormed')
        const { code, html } = formed ?
            tc.draw(wellFormed, 'pair') :
            {
                html:tc.draw(htmlGen, 'html'),
                code:tc.draw(gs.text({ maxSize:6 }), 'code') + '\u00a0',
            }
        const res = probe.run(code, html)
        assert(
            res.done,
            `restoreNbsp did not terminate within ${HANG_MS}ms for ` +
            `html=${JSON.stringify(html)}`
        )
        assert(!res.out.startsWith('error:'), res.out)
        if (formed) {
            assertEqual(decode(stripTags(res.out)), code, 'text of output')
        }
    },
    { weight:0.1 }
)

// ---------------------------------------------------------------------
// Adversarial review (B1-B7, C2, C6, C7). Each property names the
// catalog slug it refines; `highlighter-seam-contract` is the review's
// name for the README "Code highlighting" contract, which has no
// catalog entry of its own.
// ---------------------------------------------------------------------

import { Lexer } from 'marked'
import {
    renderSegments,
    rerenderSegments,
    escapeHtml,
} from '../../src/live-preview.js'
import { markdown, line } from './_generators.js'

const OPENERS = [
    '```js', '```', '~~~ts x', '``` js', '````js', '  ```js', '   ~~~css',
    '```{.x}', '~~~ \t', '```c\\+\\+', '```\u00e9', '    ```js', '```js`',
    '~~~js ~', '```\tjs',
]
const BODIES = [
    'a', 'const x = 1', '<&>"\'', ' ', '', '\t', '```', '~~~', '````',
    '``` \t', '```~', '  ```', '    ```', 'x y', '\u{1F600}', '# h',
    '- a', '> q', '&amp;',
]
const CLOSERS = [
    '```', '~~~', '````', '``` \t', '~~~~ ', '  ```', '```~', '`````',
    '   ~~~', '    ```',
]

const fenceLine = gs.oneOf(
    gs.sampledFrom(OPENERS),
    gs.sampledFrom(BODIES),
    gs.sampledFrom(CLOSERS),
    line
)

/** LF values dense in fences of every shape. */
const fencyLF = gs.tuples(
    gs.arrays(fenceLine, { maxSize:12 }),
    gs.booleans()
).map(([ls, nl]) => ls.join('\n') + (nl ? '\n' : ''))

/** The same, with some line breaks as CRLF or CR. */
const fencyMixed = gs.tuples(
    gs.arrays(gs.tuples(fenceLine, gs.sampledFrom(['\n', '\r\n', '\r'])),
        { maxSize:12 }),
    gs.booleans()
).map(([ps]) => ps.map(([l, nl]) => l + nl).join(''))

const fency = gs.oneOf(fencyLF, fencyLF, fencyMixed, markdown)

function withHl<T> (h:Highlighter|null, fn:() => T):T {
    useHighlighter(h)
    try {
        return fn()
    } finally {
        useHighlighter(null)
    }
}

/** Text content of preview markup: tags dropped, entities decoded. */
function textOf (html:string):string {
    return html.replace(/<[^>]*>/g, '')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .replace(/&amp;/g, '&')
}

function htmlOf (value:string):string {
    return renderSegments(value).map(s => s.html).join('')
}

property(
    'highlighter-seam-contract (identity): a highlighter that only ' +
    'escapes its code renders exactly like no highlighter',
    tc => {
        const v = tc.draw(fency, 'value')
        const plain = JSON.stringify(renderSegments(v))
        const same = withHl(
            { highlight:code => escapeHtml(code) },
            () => JSON.stringify(renderSegments(v))
        )
        assertEqual(same, plain, 'renderSegments')
    },
    { weight:3 }
)

property(
    'highlighter-seam-contract (null): a highlighter that returns null ' +
    'renders exactly like no highlighter',
    tc => {
        const v = tc.draw(fency, 'value')
        const plain = htmlOf(v)
        assertEqual(withHl({ highlight:() => null }, () => htmlOf(v)),
            plain, 'renderPreview')
    }
)

property(
    'highlighter-seam-contract (text): highlighting keeps every ' +
    'character the plain render keeps',
    tc => {
        const v = tc.draw(fency, 'value')
        // Relative to the plain render: its own text losses are other
        // properties, so no value needs to be excluded here.
        const plain = textOf(htmlOf(v))
        const html = withHl(
            { highlight:c => '<i class="x">' + escapeHtml(c) + '</i>' },
            () => htmlOf(v)
        )
        assertEqual(textOf(html), plain, 'text of the highlighted render')
    },
    { weight:3 }
)

function lexOrNull (value:string):any[]|null {
    try {
        return Lexer.lex(value, { gfm:true }) as any[]
    } catch {
        return null
    }
}

/** A run of `Z` longer than any in `text`, so it cannot already be there. */
function sentinel (text:string):string {
    let z = 'ZZ'
    while (text.includes(z)) z += 'Z'
    return z
}

/** Closed by `marked`: the fence does not swallow a sentinel line. */
function fenceClosed (raw:string):boolean {
    const z = sentinel(raw)
    const probe = lexOrNull(raw.replace(/\n+$/, '') + '\n' + z)
    return !!probe && probe[0]?.type === 'code' &&
        !String(probe[0].text).includes(z)
}

function firstWord (lang:unknown):string {
    return String(lang ?? '').trim().split(/\s+/)[0]
}

function recordCalls (value:string):[string, string][] {
    const calls:[string, string][] = []
    withHl({
        highlight:(code, lang) => {
            calls.push([code, lang])
            return null
        },
    }, () => renderSegments(value))
    return calls
}

/** A CRLF or a lone CR read as one LF, as `marked` reads them. */
function lf (v:string):string {
    return v.replace(/\r\n?/g, '\n')
}

/**
 * One call per top-level fence with a language: marked's first word and
 * the lines between the fences, compared with line ends read as LF (the
 * contract does not say which line ends the code argument keeps).
 */
function topLevelCalls (tc:hegel.TestCase, v:string):void {
    const n = lf(v)
    const blocks = lexOrNull(n)
    tc.assume(blocks !== null)
    tc.assume(!blocks!.some(t => t.type === 'blockquote' ||
        t.type === 'list'))
    const want:[string, string][] = []
    let off = 0
    for (const t of blocks!) {
        const raw = String(t.raw)
        if (t.type === 'code' && t.codeBlockStyle !== 'indented' &&
            firstWord(t.lang)) {
            let code:string
            if (fenceClosed(raw)) {
                code = raw.replace(/\n+$/, '').split('\n')
                    .slice(1, -1).join('\n')
            } else {
                const openEnd = off + raw.split('\n')[0].length
                code = n.slice(Math.min(openEnd + 1, n.length))
            }
            want.push([code, firstWord(t.lang)])
        }
        off += raw.length
    }
    const got = recordCalls(v).map(([c, l]):[string, string] => [lf(c), l])
    assertEqual(got, want, 'highlight() calls')
}

property(
    'highlighter-seam-contract (calls, top level): one call per ' +
    'top-level fence with a language, with marked\'s first word and ' +
    'the lines between the fences',
    tc => topLevelCalls(tc, tc.draw(gs.oneOf(fencyLF, fencyMixed), 'value')),
    { weight:3 }
)

const CONTAINERS:[string, string][] = [
    ['- ', '  '], ['* ', '  '], ['1. ', '   '], ['> ', '> '],
    ['> > ', '> > '], ['- > ', '  > '], ['> - ', '>   '], ['', ''],
]

const containerFence = gs.tuples(
    gs.sampledFrom(CONTAINERS),
    gs.sampledFrom(['```', '~~~', '````']),
    gs.sampledFrom(['js', 'css x', 'md']),
    gs.arrays(gs.sampledFrom(['a', 'x = 1', '<b>', '']), { maxSize:3 })
).map(([[first, cont], fence, info, body]) => [
    first + fence + info,
    ...body.map(b => cont + b),
    cont + fence,
].join('\n'))

/**
 * `[code, language]` of every fenced code token marked finds, nested
 * too. The code has the container prefixes stripped: the code a grammar
 * can read. For a closed fence it is the lines between the fences, as at
 * top level (marked's `text` of one empty line is `"\n"`).
 */
function nestedCalls (
    tokens:any[],
    out:[string, string][]
):[string, string][] {
    for (const t of tokens) {
        if (t.type === 'code' && t.codeBlockStyle !== 'indented' &&
            firstWord(t.lang)) {
            const raw = String(t.raw)
            const code = fenceClosed(raw) ?
                raw.replace(/\n+$/, '').split('\n').slice(1, -1).join('\n') :
                String(t.text)
            out.push([code, firstWord(t.lang)])
        }
        if (Array.isArray(t.tokens)) nestedCalls(t.tokens, out)
        if (Array.isArray(t.items)) nestedCalls(t.items, out)
    }
    return out
}

property(
    'highlighter-seam-contract (calls, containers): every fenced block ' +
    'whose opening fence names a language reaches the highlighter, in ' +
    'a list item or blockquote too',
    tc => {
        const parts = tc.draw(gs.arrays(
            gs.oneOf(containerFence, gs.sampledFrom(['para', 'p q'])),
            { minSize:1, maxSize:4 }
        ), 'blocks')
        const v = parts.join('\n\n')
        const blocks = lexOrNull(v)
        tc.assume(blocks !== null)
        assertEqual(
            recordCalls(v),
            nestedCalls(blocks!, []),
            'highlight() calls, in document order'
        )
    }
)

const WORDS = gs.arrays(
    gs.sampledFrom(['alpha', 'beta', 'gamma', 'x', 'yz']),
    { minSize:1, maxSize:4 }
).map(ws => ws.join(' '))

const closedFence = gs.tuples(
    gs.sampledFrom(['```js', '~~~css', '````md x']),
    gs.arrays(gs.sampledFrom(['a', 'b = 1', '<i>', '']), { maxSize:3 })
).map(([open, body]) => {
    const fence = open.match(/^[`~]+/)![0]
    return [open, ...body, fence].join('\n')
})

property(
    'highlighter-seam-contract (incremental): an edit to a paragraph ' +
    'with another paragraph between it and every fence highlights ' +
    'nothing',
    tc => {
        const before = tc.draw(
            gs.arrays(closedFence, { maxSize:3 }), 'fencesBefore'
        )
        const after = tc.draw(
            gs.arrays(closedFence, { maxSize:3 }), 'fencesAfter'
        )
        const p1 = tc.draw(WORDS, 'p1')
        const p2 = tc.draw(WORDS, 'p2')
        const edited = tc.draw(WORDS, 'edited')
        const replaced = tc.draw(WORDS, 'replacement')
        tc.assume(edited !== replaced)
        const doc = (mid:string) =>
            [...before, p1, mid, p2, ...after].join('\n\n')
        const prev = doc(edited)
        const next = doc(replaced)
        let calls = 0
        const counting:Highlighter = {
            highlight:code => { calls++; return escapeHtml(code) },
        }
        withHl(counting, () => {
            const segs = renderSegments(prev)
            calls = 0
            rerenderSegments(prev, segs, next)
        })
        assertEqual(calls, 0, 'highlight() calls for the edit')
    }
)

property(
    'highlighter-watcher-unsubscribe-during-notify (a throwing ' +
    'watcher): every live watcher is still called once per install',
    tc => {
        const throws = tc.draw(
            gs.arrays(gs.booleans(), { minSize:1, maxSize:6 }), 'throws'
        )
        let armed = false
        const counts = throws.map(() => 0)
        const reported:string[] = []
        const scope = globalThis as { reportError?:(e:unknown) => void }
        const original = scope.reportError
        scope.reportError = e => { reported.push((e as Error).message) }
        const stops = throws.map((t, i) => watchHighlighter(() => {
            if (!armed) return
            counts[i]++
            if (t) throw new Error(`watcher ${i}`)
        }))
        try {
            armed = true
            useHighlighter(makeHighlighter('t'))
            armed = false
            assertEqual(counts, throws.map(() => 1), 'calls per watcher')
            assertEqual(
                reported,
                throws.flatMap((t, i) => t ? [`watcher ${i}`] : []),
                'reported errors'
            )
        } finally {
            armed = false
            stops.forEach(stop => stop())
            useHighlighter(null)
            scope.reportError = original
        }
    }
)

property(
    'highlighter-watcher-unsubscribe-during-notify (throw on watch): a ' +
    'watcher whose first call throws is not left watching',
    tc => {
        const installed = tc.draw(gs.booleans(), 'installed') ?
            makeHighlighter('i') :
            null
        const installs = tc.draw(
            gs.integers({ minValue:1, maxValue:3 }), 'installs'
        )
        useHighlighter(installed)
        let armed = true
        let calls = 0
        let threw = false
        try {
            watchHighlighter(() => {
                calls++
                if (armed) throw new Error('first call')
            })
        } catch {
            threw = true
        }
        // From here on the watcher is harmless if it was kept.
        armed = false
        try {
            assert(threw, 'the first call did not throw')
            const seen = calls
            for (let i = 0; i < installs; i++) {
                useHighlighter(makeHighlighter(`n${i}`))
            }
            // No stop function came back, so it must not be watching.
            assertEqual(calls - seen, 0, 'calls after watchHighlighter threw')
        } finally {
            useHighlighter(null)
        }
    },
    { weight:0.05 }
)

// ---------------------------------------------------------------------
// Prism adapter (C2, C6, C7)
// ---------------------------------------------------------------------

const PRISM_LOADERS = {
    javascript:async () => {
        await import('prismjs/components/prism-clike.js')
        await import('prismjs/components/prism-javascript.js')
    },
    css:async () => {
        await import('prismjs/components/prism-css.js')
    },
    json:async () => {
        await import('prismjs/components/prism-json.js')
    },
    markup:async () => {
        await import('prismjs/components/prism-markup.js')
    },
}

const NBSP_FRAGMENTS = [
    '\u00a0', '\u00a0', '\u00a0\u00a0', ' ', '&', '<', '>', '"', "'", '/',
    '*', '\\', '`', '$', '{', '}', '\n', '\t', '&amp;', '<!--', '-->',
    '&lt;', '&nbsp;', '&#160;', '\u{1F600}', 'a', 'var ', 'x=1;',
    '\u00a0&', '&\u00a0', '<\u00a0>', '&amp\u00a0;', '<a b="\u00a0">',
    '/*\u00a0*/', '"\u00a0"', '`$' + '{\u00a0}`', '&copy;\u00a0',
]

const nbspCode = gs.arrays(
    gs.oneOf(gs.sampledFrom(NBSP_FRAGMENTS), gs.text({ maxSize:3 })),
    { maxSize:12 }
).map(ps => ps.join(''))

interface PrismFull extends PrismGlobal {
    highlight(code:string, grammar:unknown, lang:string):string;
}

propertyAsync(
    'prism-adapter-output-inert (NBSP only): the adapter output differs ' +
    'from Prism\'s only by putting each NBSP of the code back',
    async tc => {
        const h = prism(PRISM_LOADERS)
        const lang = tc.draw(
            gs.sampledFrom(['javascript', 'css', 'json', 'markup']), 'lang'
        )
        const code = tc.draw(nbspCode, 'code')
        await h.load(lang)
        const P = prismGlobal() as PrismFull
        const ours = h.highlight(code, lang)
        assert(ours !== null, `${lang} not highlighted after load`)
        const theirs = P.highlight(code, P.languages[lang], lang)
        assertEqual(ours.replace(/\u00a0/g, ' '), theirs,
            'adapter output with NBSPs read as spaces vs Prism')
        const count = (s:string) => s.split('\u00a0').length - 1
        assertEqual(count(ours), count(code), 'NBSPs in the output')
        // Each NBSP back on its own character, not just as many of them.
        assertEqual(decode(stripTags(ours)), code, 'text of the output')
    }
)

let prismCase = 0

interface Fixture {
    h:ReturnType<typeof prism>;
    names:string[];
    cleanup:() => void;
}

/** A Prism instance whose names share one loader that registers all. */
function sharedLoader (size:number):Fixture {
    const id = prismCase++
    const P = prismGlobal()
    const names = Array.from({ length:size }, (_v, i) => `adv${id}n${i}`)
    const loader = async () => {
        for (const n of names) P.languages[n] = { word:/\w+/ }
    }
    const languages:Record<string, () => Promise<unknown>> = {}
    for (const n of names) languages[n] = loader
    return {
        h:prism(languages),
        names,
        cleanup:() => { for (const n of names) delete P.languages[n] },
    }
}

/** Collect unhandled rejections while `fn` runs, and a while after. */
async function catchUnhandled (
    fn:() => Promise<void>
):Promise<unknown[]> {
    const seen:unknown[] = []
    const on = (e:unknown) => { seen.push(e) }
    process.on('unhandledRejection', on)
    try {
        await fn()
        await new Promise(r => setImmediate(r))
        await new Promise(r => setImmediate(r))
    } finally {
        process.off('unhandledRejection', on)
    }
    return seen
}

propertyAsync(
    'prism-load-failure-recovery (throwing listener): load() resolves ' +
    'even when a listener throws',
    async tc => {
        const size = tc.draw(gs.integers({ minValue:1, maxValue:3 }), 'n')
        const throws = tc.draw(
            gs.arrays(gs.booleans(), { minSize:1, maxSize:4 }), 'throws'
        )
        const f = sharedLoader(size)
        throws.forEach((t, i) => f.h.subscribe(() => {
            if (t) throw new Error(`listener ${i}`)
        }))
        let rejected:unknown = null
        try {
            const unhandled = await catchUnhandled(async () => {
                try {
                    await f.h.load(f.names[0])
                } catch (err) {
                    rejected = err
                }
            })
            assert(rejected === null, `load() rejected: ${rejected}`)
            assertEqual(unhandled.length, 0, 'unhandled rejections')
        } finally {
            f.cleanup()
        }
    },
    { weight:0.3 }
)

propertyAsync(
    'prism-load-failure-recovery (throwing listener): a load started ' +
    'by highlight() leaves no unhandled rejection',
    async tc => {
        const size = tc.draw(gs.integers({ minValue:1, maxValue:3 }), 'n')
        const throws = tc.draw(
            gs.arrays(gs.booleans(), { minSize:1, maxSize:4 }), 'throws'
        )
        const f = sharedLoader(size)
        throws.forEach((t, i) => f.h.subscribe(() => {
            if (t) throw new Error(`listener ${i}`)
        }))
        try {
            const unhandled = await catchUnhandled(async () => {
                assert(f.h.highlight('a', f.names[0]) === null,
                    'highlighted before the load')
                // Let the load settle, then mark it handled before the
                // collector goes away, so the suite itself cannot crash.
                await new Promise(r => setImmediate(r))
                await new Promise(r => setImmediate(r))
                await f.h.load(f.names[0]).catch(() => {})
            })
            assertEqual(
                unhandled.map(String), [], 'unhandled rejections'
            )
        } finally {
            f.cleanup()
        }
    },
    { weight:0.3 }
)

propertyAsync(
    'prism-load-failure-recovery (throwing listener): every listener is ' +
    'notified once per ready name even when another throws',
    async tc => {
        const size = tc.draw(gs.integers({ minValue:1, maxValue:3 }), 'n')
        const throws = tc.draw(
            gs.arrays(gs.booleans(), { minSize:1, maxSize:4 }), 'throws'
        )
        const f = sharedLoader(size)
        const counts = throws.map(() => 0)
        throws.forEach((t, i) => f.h.subscribe(() => {
            counts[i]++
            if (t) throw new Error(`listener ${i}`)
        }))
        try {
            await catchUnhandled(async () => {
                await f.h.load(f.names[0]).catch(() => {})
            })
            assertEqual(counts, throws.map(() => size),
                'notifications per listener')
        } finally {
            f.cleanup()
        }
    },
    { weight:0.3 }
)

propertyAsync(
    'prism-load-failure-recovery (unsubscribe during notify): a ' +
    'listener is never called after its unsubscribe returned',
    async tc => {
        const size = tc.draw(gs.integers({ minValue:1, maxValue:3 }), 'n')
        const plan = tc.draw(gs.arrays(gs.tuples(
            gs.sampledFrom(['noop', 'unsubOther', 'unsubSelf'] as Action[]),
            gs.integers({ minValue:0, maxValue:7 })
        ), { minSize:1, maxSize:5 }), 'listeners')
        const f = sharedLoader(size)
        const offs = new Map<number, () => void>()
        const gone = new Set<number>()
        const errors:string[] = []
        const off = (i:number) => {
            offs.get(i)?.()
            offs.delete(i)
            gone.add(i)
        }
        plan.forEach(([action, pick], i) => {
            offs.set(i, f.h.subscribe(() => {
                if (gone.has(i)) errors.push(`listener ${i} after off()`)
                if (action === 'unsubSelf') off(i)
                if (action === 'unsubOther') {
                    const ids = [...offs.keys()].filter(j => j !== i)
                    if (ids.length) off(ids[pick % ids.length])
                }
            }))
        })
        try {
            await catchUnhandled(async () => {
                await f.h.load(f.names[0]).catch(() => {})
            })
            assertEqual(errors, [], 'calls after unsubscribe')
        } finally {
            for (const i of [...offs.keys()]) off(i)
            f.cleanup()
        }
    },
    { weight:0.3 }
)
