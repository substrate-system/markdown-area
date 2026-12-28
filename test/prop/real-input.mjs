// Differential property test: real browser input on <markdown-area>
// against a native <textarea>.
//
// Node drives headless Chromium through Playwright, so keys, IME
// composition (CDP Input.imeSetComposition / Input.insertText) and the
// clipboard go through the browser's own input paths. Each case is a
// list of operations, replayed on a fresh <markdown-area> and then on a
// fresh <textarea>; after every operation both are read back and
// compared. No port is bound: http://localhost/proptest/ is answered by
// route interception (localhost is a secure context, so the clipboard
// API works).
//
//   npm run prop:real-input
//   RUNS=200 SEED=42 MODE=edit|undo|mixed npm run prop:real-input
//   IGNORE=kind,kind   failures of these kinds do not fail a case
//   SHRINK=0           report the first failing case unshrunk
//   REPLAY='<json case>'  run one case and print both traces
//
// Oracles (see the checks below): equal value and selection, `input`
// events only for changes and at least one per change, DOM health of
// the host, and for undo/redo a branch model: undo lands on a state
// the element had at an operation boundary, earlier on the current
// branch, never on composition preedit text; undoing everything
// returns to the initial value.
import { chromium } from 'playwright'
import { build } from 'esbuild'
import fc from 'fast-check'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const here = path.dirname(fileURLToPath(import.meta.url))
const RUNS = Number(process.env.RUNS || 60)
const SEED = process.env.SEED ? Number(process.env.SEED) : undefined
const MODE = process.env.MODE || 'mixed'
const SHRINK = process.env.SHRINK !== '0'
const IGNORE = new Set((process.env.IGNORE || '').split(',')
    .filter(Boolean))
const GROUP_TIMEOUT = 50
const VERBOSE = !!process.env.VERBOSE
// Survey: never fail; tally failure kinds with the smallest example.
const SURVEY = !!process.env.SURVEY
// Steer around clusters already found: MAXLEN=0 never sets maxlength,
// NL_INSERT=0 keeps newlines out of `insertText`.
const MAXLEN = process.env.MAXLEN !== '0'
const NL_INSERT = process.env.NL_INSERT !== '0'
// IME=0 leaves out composition.
const IME = process.env.IME !== '0'

// ---------------------------------------------------------------------
// Browser
// ---------------------------------------------------------------------

export async function openBrowser () {
    const out = await build({
        entryPoints: [path.join(here, 'real-input.page.ts')],
        bundle: true,
        write: false,
        loader: { '.css': 'text' },
        logLevel: 'warning',
        define: { GROUP_TIMEOUT: JSON.stringify(String(GROUP_TIMEOUT)) },
    })
    const code = out.outputFiles[0].text
    const browser = await chromium.launch()
    const context = await browser.newContext({
        permissions: ['clipboard-read', 'clipboard-write'],
    })
    const page = await context.newPage()
    await page.route('http://localhost/proptest/**', route => {
        const url = new URL(route.request().url())
        if (url.pathname === '/proptest/page.js') {
            return route.fulfill({
                contentType: 'application/javascript',
                body: code,
            })
        }
        return route.fulfill({
            contentType: 'text/html',
            body: '<!doctype html><meta charset="utf-8"><body>' +
                '<script src="/proptest/page.js"></script></body>',
        })
    })
    const pageErrors = []
    page.on('pageerror', err => pageErrors.push(String(err)))
    const cdp = await context.newCDPSession(page)
    const h = { browser, page, cdp, pageErrors, reload }
    // A fresh document per run: Chromium keeps one undo stack per
    // frame, so edits of an earlier field could be undone by the next.
    async function reload () {
        await page.goto('http://localhost/proptest/')
        await page.waitForFunction(() => !!window.__h)
        await installListModel(page)
    }
    await reload()
    return h
}

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))

// ---------------------------------------------------------------------
// Operations
// ---------------------------------------------------------------------

const KEYS = [
    'Enter', 'Backspace', 'Delete',
    'ArrowLeft', 'ArrowRight', 'Shift+ArrowLeft', 'Shift+ArrowRight',
    'Alt+Backspace', 'Alt+Delete', 'Alt+ArrowLeft', 'Alt+ArrowRight',
    'Shift+Alt+ArrowLeft', 'Shift+Alt+ArrowRight',
    'Meta+Backspace', 'Meta+ArrowLeft', 'Meta+ArrowRight',
    'Shift+Meta+ArrowLeft', 'Shift+Meta+ArrowRight',
    'Meta+ArrowUp', 'Meta+ArrowDown',
    'Shift+Meta+ArrowUp', 'Shift+Meta+ArrowDown',
    'Meta+KeyA', 'Control+KeyE',
]

/** Run one operation on the focused field. */
async function runOp (h, op, which) {
    const { page, cdp } = h
    switch (op.t) {
        case 'type':
            await page.keyboard.type(op.text)
            return
        case 'insert':
            await page.keyboard.insertText(op.text)
            return
        case 'key':
            if (op.key === 'Enter' && which === 'ta') {
            // The textarea has no list continuation: apply the
            // documented behavior (README "Keyboard") by script.
                const done = await page.evaluate(() => window.__listEnter())
                if (done) return
            }
            await page.keyboard.press(op.key)
            return
        case 'select':
            await page.evaluate(([a, b]) => window.__h.select(a, b),
                [op.a, op.b])
            return
        case 'range':
            await page.evaluate(([a, b]) =>
                document.activeElement.setSelectionRange(a, b), [op.s, op.e])
            return
        case 'undo':
            await page.keyboard.press('Meta+KeyZ')
            return
        case 'redo':
            await page.keyboard.press('Shift+Meta+KeyZ')
            return
        case 'undoAll':
            for (let i = 0; i < op.n; i++) {
                await page.keyboard.press('Meta+KeyZ')
            }
            return
        case 'copy':
            await page.keyboard.press('Meta+KeyC')
            return
        case 'cut':
            await page.keyboard.press('Meta+KeyX')
            return
        case 'paste':
            await page.keyboard.press('Meta+KeyV')
            return
        case 'wait':
            await sleep(GROUP_TIMEOUT * 2)
            return
        case 'seq':
        // Back to back, with no frame in between: a re-style can be
        // pending when the next key lands.
            for (const sub of op.ops) await runOp(h, sub, which)
            return
        case 'ime': {
            let n = 0
            for (const text of op.steps) {
                await cdp.send('Input.imeSetComposition', {
                    text,
                    selectionStart: text.length,
                    selectionEnd: text.length,
                })
                n++
            }
            // A pause lets a pending animation frame run mid-composition.
            if (op.pause) await sleep(op.pause)
            if (op.end === 'commit') {
                await cdp.send('Input.insertText', { text: op.commit })
            } else if (op.end === 'cancel' && n) {
                await cdp.send('Input.imeSetComposition', {
                    text: '', selectionStart: 0, selectionEnd: 0,
                })
            }
            return
        }
        default:
            throw new Error('unknown op ' + op.t)
    }
}

/** Run a case on one kind of field: initial snapshot plus one per op. */
export async function runCase (h, kase, which) {
    const { page } = h
    await h.reload()
    await page.evaluate(([w, v, m]) => window.__h.setup(w, v, m),
        [which, kase.initial, kase.maxlength])
    await page.evaluate(() => window.__h.clearClipboard())
    // The textarea's Enter needs maxlength for the list model.
    await page.evaluate(m => { window.__max = m }, kase.maxlength)
    const trace = [await page.evaluate(() => window.__h.snapshot(true))]
    let open = false
    for (const op of kase.ops) {
        // A key while a composition is open belongs to the IME on a
        // real system, but CDP would deliver it as a plain key. Cancel
        // the composition first, as the user would with Escape.
        if (open && op.t !== 'ime') {
            await h.cdp.send('Input.imeSetComposition', {
                text: '', selectionStart: 0, selectionEnd: 0,
            })
        }
        open = op.t === 'ime' ? op.end === 'open' : false
        await runOp(h, op, which)
        const settle = !(op.t === 'ime' && op.end === 'open')
        trace.push(await page.evaluate(s => window.__h.snapshot(s),
            settle))
    }
    // Close an open composition so the next case starts clean.
    await page.evaluate(() => document.activeElement?.blur())
    return trace
}

// ---------------------------------------------------------------------
// Checks
// ---------------------------------------------------------------------

function isHistoryOp (op) {
    return op.t === 'undo' || op.t === 'redo' || op.t === 'undoAll'
}

/**
 * The undo branch model. `branch` holds the values at operation
 * boundaries since the last undo point; `pos` is where the element is.
 */
function historyCheck (kase, trace, fail) {
    let branch = [trace[0].value]
    let pos = 0
    const preedits = new Set()
    const committed = new Set([trace[0].value])
    kase.ops.forEach((op, i) => {
        const before = trace[i]
        const after = trace[i + 1]
        for (const p of after.preedits) preedits.add(p)
        if (!isHistoryOp(op)) {
            // States the element passed through inside the op: each
            // keystroke of `type` or `seq`, and a committed composition.
            // An `insert` is one step (README), so only its end counts.
            const states = []
            for (const e of after.events) {
                const done = e.type === 'compositionend' ||
                    (e.type === 'input' && !e.inComposition)
                if (done && op.t !== 'insert') states.push(e.value)
            }
            if (!after.composing) states.push(after.value)
            for (const v of states) {
                committed.add(v)
                if (v === branch[pos]) continue
                branch = branch.slice(0, pos + 1)
                branch.push(v)
                pos = branch.length - 1
            }
            return
        }
        const v = after.value
        if (before.composing) return
        if (op.t === 'undoAll') {
            if (v !== branch[0]) {
                fail('undo-all', i, `undo x${op.n} gave ` +
                    `${JSON.stringify(v)}, initial was ` +
                    JSON.stringify(branch[0]))
            }
            pos = 0
            return
        }
        if (op.t === 'undo') {
            if (v === before.value) {
                // Nothing undone: only right at the start of history
                // (a step can hold an equal value; that is reported
                // by the event checks as a no-op input).
                return
            }
            let j = -1
            for (let k = pos - 1; k >= 0; k--) {
                if (branch[k] === v) { j = k; break }
            }
            if (j < 0) {
                const kind = preedits.has(v) && !committed.has(v) ?
                    'undo-preedit' :
                    'undo-unseen'
                fail(kind, i, `undo gave ${JSON.stringify(v)}, ` +
                    'not an earlier state on the branch ' +
                    JSON.stringify(branch.slice(0, pos + 1)))
                return
            }
            pos = j
            return
        }
        if (v === before.value) return
        let j = -1
        for (let k = pos + 1; k < branch.length; k++) {
            if (branch[k] === v) { j = k; break }
        }
        if (j < 0) {
            fail('redo-unseen', i, `redo gave ${JSON.stringify(v)}, ` +
                'not a later state on the branch ' +
                JSON.stringify(branch))
            return
        }
        pos = j
    })
}

/** All problems found in one case, as { kind, op, msg }. */
export function check (kase, md, ta) {
    const failures = []
    const fail = (kind, op, msg) => failures.push({ kind, op, msg })

    const firstHistory = kase.ops.findIndex(isHistoryOp)
    const diffEnd = firstHistory === -1 ? kase.ops.length : firstHistory
    // Whether the textarea also fired `input` without a change at op i
    // (an empty paste does): then the markdown area matches it.
    const taNoChange = i => {
        if (i >= diffEnd) return false
        let prev = ta[i].value
        return ta[i + 1].events.some(e => {
            if (e.type !== 'input') return false
            const same = e.value === prev
            prev = e.value
            return same
        })
    }

    // markdown-area on its own
    kase.ops.forEach((op, i) => {
        const before = md[i]
        const after = md[i + 1]
        for (const p of after.health || []) {
            // Not restored while composing, by design (commitInput),
            // and no re-style runs to remove what Chromium inserts.
            if (after.composing && (p.startsWith('last child') ||
                p.startsWith('unexpected elements'))) continue
            fail('health:' + p.split(':')[0], i, p)
        }
        if (!after.active) fail('focus-lost', i, 'host lost focus')
        const inputs = after.events.filter(e => e.type === 'input')
        let prev = before.value
        for (const e of inputs) {
            if (e.value === prev && !taNoChange(i)) {
                fail('input-no-change@' + opClass(kase, op, before,
                    ta[i + 1] ?? after), i,
                'input fired with unchanged value ' +
                    JSON.stringify(e.value))
            }
            prev = e.value
        }
        if (prev !== after.value && !after.composing) {
            fail('change-no-input', i, 'value changed to ' +
                `${JSON.stringify(after.value)} after the last input`)
        }
        const { selStart: s, selEnd: e, value: v } = after
        if (!(s >= 0 && s <= e && e <= v.length)) {
            fail('selection-range', i, `selection ${s},${e} of ` +
                v.length)
        }
    })
    historyCheck(kase, md, fail)

    // the textarea as a sanity check of the history model
    historyCheck(kase, ta, (kind, i, msg) =>
        fail('model:' + kind, i, 'textarea: ' + msg))

    // differential, up to the first undo or redo
    for (let i = 0; i < kase.ops.length; i++) {
        const op = kase.ops[i]
        if (isHistoryOp(op)) break
        const a = md[i + 1]
        const b = ta[i + 1]
        if (a.value !== b.value) {
            fail('value@' + opClass(kase, op, md[i], b), i,
                `${opLabel(op)}: markdown-area ` +
                `${JSON.stringify(a.value)} textarea ` +
                JSON.stringify(b.value))
            break
        }
        if (a.selStart !== b.selStart || a.selEnd !== b.selEnd) {
            fail('selection@' + opClass(kase, op, md[i], b), i,
                `${opLabel(op)}: markdown-area ` +
                `${a.selStart},${a.selEnd} textarea ` +
                `${b.selStart},${b.selEnd} in ${JSON.stringify(a.value)}`)
            break
        }
    }
    return failures
}

/** A coarse class of the op a divergence happened at, for clustering. */
function opClass (kase, op, before, ta) {
    let c = op.t === 'key' ? op.key : op.t
    if (op.t === 'insert' && op.text.includes('\n')) c += '-nl'
    if (op.t === 'ime') c += '-' + op.end
    if (op.t === 'seq') {
        c += ':' + op.ops.map(o => opClass(kase, o, before,
            { value: '' })).join('+')
    }
    if (kase.maxlength !== null && (ta.value.length >= kase.maxlength ||
        before.value.length >= kase.maxlength)) c += '+max'
    return c
}

export function opLabel (op) {
    switch (op.t) {
        case 'type': case 'insert': return `${op.t}(${JSON.stringify(op.text)})`
        case 'key': return op.key
        case 'select': return `select(${op.a},${op.b})`
        case 'range': return `setSelectionRange(${op.s},${op.e})`
        case 'ime': return `ime(${JSON.stringify(op.steps)},${op.end}` +
        (op.end === 'commit' ? `,${JSON.stringify(op.commit)})` : ')')
        case 'undoAll': return `undo x${op.n}`
        case 'seq': return `[${op.ops.map(opLabel).join(' ')}]`
        default: return op.t
    }
}

// ---------------------------------------------------------------------
// Generators
// ---------------------------------------------------------------------

const CHARS = [
    'a', 'b', 'x', ' ', ' ', '*', '_', '`', '#', '-', '>', '[', ']',
    '(', ')', '1', '.', '~', 'é', '\u{1F600}', '+', '!',
]

const text = (min, max, nl) => fc.array(
    fc.constantFrom(...CHARS, ...(nl ? ['\n', '\n', '\n'] : [])),
    { minLength: min, maxLength: max }
).map(cs => cs.join(''))

const INITIALS = [
    '', 'a', 'a\n', '- a', '- a\n', '1. x', '- [ ] t', '* b\n- ',
    '```\ncode\n', '```js\na\n```\n', '**b** c', '> q\n> r',
    '# h\n\ntext', 'a\n\n', '`c` d', '[l](u) x', '- a\n  b\n',
    '~~~\n- x\n', 'x\n```\n',
]

const initialArb = fc.oneof(
    fc.constantFrom(...INITIALS),
    text(0, 14, true),
).map(v => v.startsWith('\n') ? 'a' + v : v)

const KINDS = [
    'type', 'insert', 'key', 'enter', 'select', 'ime', 'clip', 'wait',
    'history', 'seq',
]

function opArb (kinds, mode) {
    const pick = []
    const add = (kind, weight, arbitrary) => {
        if (kinds.includes(kind)) pick.push({ weight, arbitrary })
    }
    add('type', 5, text(1, 4, false).map(t => ({ t: 'type', text: t })))
    add('insert', 2, text(1, 5, NL_INSERT).map(t => ({ t: 'insert', text: t })))
    add('key', 6, fc.constantFrom(...KEYS)
        .map(key => ({ t: 'key', key })))
    add('enter', 3, fc.constant({ t: 'key', key: 'Enter' }))
    add('select', 3, fc.tuple(
        fc.integer({ min: 0, max: 100 }),
        fc.integer({ min: 0, max: 100 })
    ).map(([a, b]) => ({ t: 'select', a: a / 100, b: b / 100 })))
    const imeCommit = fc.constantFrom('\u304b', 'ka', '\u6f22')
        .map(commit => ({
            t: 'ime', steps: ['k'], end: 'commit', commit, pause: 40,
        }))
    if (IME) {
        add('ime', 2, fc.record({
            t: fc.constant('ime'),
            steps: fc.array(fc.constantFrom('k', 'ka', 'kan', 'か',
                'かん', 'n', 'é'), { minLength: 1, maxLength: 3 }),
            end: fc.constantFrom('commit', 'commit', 'cancel', 'open'),
            commit: fc.constantFrom('漢', 'か', 'ka', '', 'x\u{1F600}'),
            pause: fc.constantFrom(0, 0, 40),
        }))
    }
    add('clip', 2, fc.constantFrom('copy', 'cut', 'paste')
        .map(t => ({ t })))
    add('wait', 1, fc.constant({ t: 'wait' }))
    add('seq', 2, fc.array(fc.oneof(
        fc.constantFrom('Enter', 'Enter', 'Backspace', 'Delete')
            .map(key => ({ t: 'key', key })),
        text(1, 1, false).map(t => ({ t: 'type', text: t })),
        ...(IME ? [imeCommit] : []),
    ), { minLength: 2, maxLength: 3 }).map(ops => ({ t: 'seq', ops })))
    if (mode !== 'edit') {
        add('history', 3, fc.constantFrom(
            { t: 'undo' }, { t: 'undo' }, { t: 'redo' }
        ))
    }
    if (!pick.length) {
        pick.push({
            weight: 1,
            arbitrary: fc.constant({
                t: 'key',
                key: 'Enter'
            })
        })
    }
    return fc.oneof(...pick)
}

/** An upper bound on the undo steps a list of ops can make. */
function steps (ops) {
    let n = 0
    for (const op of ops) {
        if (op.t === 'seq') n += steps(op.ops)
        else if (op.t === 'type') n += [...op.text].length
        else n += 1
    }
    return n
}

export const caseArb = (mode) => fc.record({
    initial: initialArb,
    maxlength: MAXLEN ?
        fc.option(fc.integer({ min: 0, max: 12 }), { freq: 4 }) :
        fc.constant(null),
    // Swarm testing: each case uses a random subset of op kinds.
    kinds: fc.subarray(KINDS, { minLength: 1 }),
}).chain(({ initial, maxlength, kinds }) => fc.record({
    initial: fc.constant(initial),
    maxlength: fc.constant(maxlength === null ?
        null :
        initial.length + maxlength),
    ops: fc.array(opArb(kinds, mode), { minLength: 1, maxLength: 14 }),
    tail: mode === 'edit' ?
        fc.constant(false) :
        fc.boolean(),
})).map(({ initial, maxlength, ops, tail }) => ({
    initial,
    maxlength,
    ops: tail ? [...ops, { t: 'undoAll', n: steps(ops) + 3 }] : ops,
}))

// ---------------------------------------------------------------------
// Coverage
// ---------------------------------------------------------------------

const coverage = new Map()
function count (key) {
    coverage.set(key, (coverage.get(key) || 0) + 1)
}

function inFence (value, pos) {
    let open = null
    for (const line of value.slice(0, pos).split('\n')) {
        const m = line.match(/^ {0,3}(`{3,}|~{3,})/)
        if (!open && m) open = m[1]
        else if (open && m && m[1][0] === open[0] &&
            m[1].length >= open.length &&
            /^ {0,3}[`~]+[ \t]*$/.test(line)) open = null
    }
    return !!open
}

function recordCoverage (kase, trace) {
    kase.ops.forEach((op, i) => {
        const s = trace[i]
        count('op:' + (op.t === 'key' ? op.key : op.t))
        if (op.t === 'ime') count('ime:' + op.end)
        if (s.value.endsWith('\n')) count('state:value ends in \\n')
        if (s.value === '') count('state:empty')
        if (s.selStart !== s.selEnd) count('state:selection non-empty')
        if (s.selEnd === s.value.length) count('state:caret at end')
        if (inFence(s.value, s.selStart)) count('state:caret in fence')
        if (s.composing) count('state:composition active')
        if (kase.maxlength !== null &&
            s.value.length >= kase.maxlength) {
            count('state:at maxlength')
        }
        if (/^ *([-*+]|\d+[.)]) /m.test(s.value.slice(
            s.value.lastIndexOf('\n', s.selStart - 1) + 1, s.selStart))) {
            count('state:caret in list item')
        }
    })
}

// ---------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------

export async function installListModel (page) {
    // The documented list behavior (README "Keyboard"), applied to the
    // textarea by `execCommand`, so it is an undoable native edit.
    await page.evaluate(() => {
        window.__listEnter = () => {
            const ta = document.activeElement
            if (!(ta instanceof window.HTMLTextAreaElement)) return false
            const max = window.__max
            const v = ta.value
            const s = ta.selectionStart
            const e = ta.selectionEnd
            // Inside a fenced code block (top level, CommonMark).
            let open = null
            for (const line of v.slice(0, s).split('\n')) {
                const m = line.match(/^ {0,3}(`{3,}|~{3,})/)
                if (!open && m) open = m[1]
                else if (open && m && m[1][0] === open[0] &&
                    m[1].length >= open.length &&
                    /^ {0,3}[`~]+[ \t]*$/.test(line)) open = null
            }
            if (open) return false
            const lineStart = v.lastIndexOf('\n', s - 1) + 1
            const line = v.slice(lineStart, s)
            const nl = v.indexOf('\n', e)
            const rest = v.slice(e, nl === -1 ? v.length : nl)
            if (/^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/
                .test(line + rest)) return false
            const m = line.match(
                /^(\s*)(?:([-*+]) \[[ xX]\] |([-*+]) |(\d+)([.)]) )(.*)$/
            )
            if (!m) return false
            const [, indent, task, bullet, num, sep, text] = m
            if ((text + rest).trim() === '') {
                ta.setSelectionRange(lineStart, e)
                document.execCommand('delete')
                return true
            }
            const marker = indent + (task ?
                task + ' [ ] ' :
                bullet ?
                    bullet + ' ' :
                    (parseInt(num, 10) + 1) + sep + ' ')
            let ins = '\n' + marker
            const len = v.length - (e - s)
            if (max !== null && len + ins.length > max) {
                if (len + 1 > max) return true
                ins = '\n'
            }
            document.execCommand('insertText', false, ins)
            return true
        }
    })
}

export function printTraces (kase, md, ta) {
    console.log('initial', JSON.stringify(kase.initial),
        'maxlength', kase.maxlength)
    kase.ops.forEach((op, i) => {
        const a = md[i + 1]
        const b = ta[i + 1]
        console.log(`${i}. ${opLabel(op)}`)
        console.log(`   md ${JSON.stringify(a.value)} ` +
            `[${a.selStart},${a.selEnd}] inputs=` +
            JSON.stringify(a.events.filter(e => e.type === 'input')
                .map(e => e.value)) +
            (a.composing ? ' composing' : '') +
            (a.health?.length ? ' health=' + JSON.stringify(a.health) :
                ''))
        console.log(`   ta ${JSON.stringify(b.value)} ` +
            `[${b.selStart},${b.selEnd}] inputs=` +
            JSON.stringify(b.events.filter(e => e.type === 'input')
                .map(e => e.inputType)))
    })
}

export async function runBoth (h, kase) {
    const md = await runCase(h, kase, 'md')
    const ta = await runCase(h, kase, 'ta')
    return { md, ta }
}

async function main () {
    const h = await openBrowser()
    const kinds = new Map()
    const examples = new Map()
    try {
        if (process.env.REPLAY) {
            const kase = JSON.parse(process.env.REPLAY)
            const { md, ta } = await runBoth(h, kase)
            printTraces(kase, md, ta)
            for (const f of check(kase, md, ta)) {
                console.log(`FAIL ${f.kind} at op ${f.op}: ${f.msg}`)
            }
            return
        }
        let shrinking = false
        const result = await fc.check(fc.asyncProperty(caseArb(MODE),
            async kase => {
                const { md, ta } = await runBoth(h, kase)
                if (!shrinking) recordCoverage(kase, md)
                const fails = check(kase, md, ta)
                    .filter(f => !IGNORE.has(f.kind))
                if (!shrinking) {
                    for (const f of fails) {
                        kinds.set(f.kind, (kinds.get(f.kind) || 0) + 1)
                    }
                }
                if (SURVEY) {
                    for (const f of fails) {
                        const size = JSON.stringify(kase).length
                        const had = examples.get(f.kind)
                        if (!had || had.size > size) {
                            examples.set(f.kind, { size, kase, f })
                        }
                    }
                    return true
                }
                if (fails.length) {
                    if (!SHRINK || !shrinking) {
                        console.log('found: ' + fails.map(f => f.kind)
                            .join(', ') + ' -- ' + JSON.stringify(kase))
                    }
                    shrinking = true
                    return false
                }
                return true
            }), {
            numRuns: RUNS,
            seed: SEED,
            endOnFailure: !SHRINK,
            verbose: VERBOSE,
        })
        console.log('\ncoverage (main phase, ops by state before op):')
        for (const [k, n] of [...coverage].sort()) {
            console.log(`  ${k}: ${n}`)
        }
        if (kinds.size) {
            console.log('\nfailure kinds (cases):')
            for (const [k, n] of [...kinds].sort()) {
                console.log(`  ${k}: ${n}`)
                const ex = examples.get(k)
                if (ex) {
                    console.log(`    op ${ex.f.op}: ${ex.f.msg}`)
                    console.log('    ' + JSON.stringify(ex.kase))
                }
            }
        }
        console.log(`seed ${result.seed} runs ${result.numRuns}` +
            ` failed ${result.failed}`)
        if (result.failed) {
            const kase = result.counterexample[0]
            console.log('\ncounterexample (path ' +
                `${result.counterexamplePath}):`)
            console.log(JSON.stringify(kase))
            const { md, ta } = await runBoth(h, kase)
            printTraces(kase, md, ta)
            for (const f of check(kase, md, ta)) {
                console.log(`FAIL ${f.kind} at op ${f.op}: ${f.msg}`)
            }
            process.exitCode = 1
        }
        if (h.pageErrors.length) {
            console.log('page errors:', h.pageErrors)
            process.exitCode = 1
        }
    } finally {
        await h.browser.close()
    }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
    await main()
}
