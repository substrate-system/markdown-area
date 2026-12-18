/**
 * Hegel properties for input events and accessibility state: IME
 * composition and undo, `historyUndo` repeats in one task, user commands
 * on a readonly or disabled host, the ARIA mirrors and `:state(empty)`,
 * a host moved into another document, and the selection (direction
 * included) across a re-style.
 *
 * Browser suite. Every case builds its hosts, forms, twins and iframes
 * inside `try` and removes them in `finally`, and restores any global it
 * patched (`UndoHistory.groupTimeout`, the highlighter,
 * `attachInternals`): Hegel reruns the body while it shrinks, and a
 * thrown case must not leak into the next one.
 *
 * Undo is driven by a synthetic cancelable `beforeinput` of type
 * `historyUndo`, one per task unless the property is about repeats.
 */
import * as gs from '@hegeldev/hegel/generators'
import type { TestCase } from '@hegeldev/hegel'
import 'microtags/render-support'
import { useHighlighter, type Highlighter } from '../../src/index.js'
import { escapeHtml } from '../../src/live-preview.js'
import { UndoHistory } from '../../src/history.js'
import { propertyAsync, assert, assertEqual } from './_property.js'
import { markdownMixed, line as mdLine } from './_generators.js'
import stylesheet from '../../src/index.css'

// Taken before any host wraps `execCommand` (on its first setup): a
// command run with it is a plain browser edit with a native `input`
// event, as a keystroke is.
const nativeExec = Document.prototype.execCommand
const NATIVE_CAPTURED = /\[native code\]/.test(
    Function.prototype.toString.call(nativeExec)
)
const rawRaf = window.requestAnimationFrame.bind(window)

/** A keystroke-like edit in `doc`, outside the script-edit handler. */
function userEdit (command:string, value?:string, doc = document):boolean {
    assert(NATIVE_CAPTURED, 'userEdit was taken after the wrapper')
    return nativeExec.call(doc, command, false, value)
}

/**
 * Set `globalThis.HEGEL_ONLY` (before this module loads) to a slug to
 * register only the properties whose name starts with it.
 */
const ONLY = (globalThis as { HEGEL_ONLY?:string }).HEGEL_ONLY

function prop (
    name:string,
    fn:(tc:TestCase) => Promise<void>,
    weight:number
):void {
    if (ONLY && !name.startsWith(ONLY)) return
    propertyAsync(name, fn, { weight })
}

type Host = HTMLElement&{
    value:string;
    defaultValue:string;
    name:string;
    selectionStart:number;
    selectionEnd:number;
    setSelectionRange(start:number, end:number):void;
    select():void;
    setRangeText(
        replacement:string,
        start?:number,
        end?:number,
        selectMode?:string,
    ):void;
}

// -- Waits ---------------------------------------------------------------

const micro = () => Promise.resolve()
async function settleMicro ():Promise<void> {
    await micro()
    await micro()
}
const task = () => new Promise<void>(resolve => setTimeout(resolve, 0))
const frame = () => new Promise<void>(resolve => rawRaf(() => resolve()))

/** Two frames and a task: a re-style queued by the last op has run. */
async function settle ():Promise<void> {
    await frame()
    await frame()
    await task()
}

// -- Hosts ---------------------------------------------------------------

let seq = 0
function uid (prefix:string):string {
    seq++
    return `hegel-in-${prefix}-${seq}`
}

/**
 * The stylesheet, for the duration of a case: typed spaces depend on its
 * `white-space`. The runner does not load CSS (AGENTS.md).
 */
function addStyle (doc:Document = document):HTMLStyleElement {
    const style = doc.createElement('style')
    style.textContent = stylesheet as unknown as string
    doc.head.appendChild(style)
    return style
}

/**
 * A new, unconnected host and the internals its constructor attached,
 * read by wrapping `attachInternals` as `hostWithInternals` in
 * test/index.ts does.
 */
function createHost (attrs:Record<string, string> = {}):{
    el:Host;
    internals:ElementInternals;
} {
    const attach = HTMLElement.prototype.attachInternals
    let internals:ElementInternals|undefined
    HTMLElement.prototype.attachInternals = function () {
        const i = attach.call(this)
        internals = i
        return i
    }
    let el:Host
    try {
        el = document.createElement('markdown-area') as Host
    } finally {
        HTMLElement.prototype.attachInternals = attach
    }
    assert(internals, 'the constructor attached internals')
    el.id = uid('host')
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
    return { el, internals }
}

/** A connected host with a unique id. Setup runs on connect. */
function makeHost (
    parent:Node = document.body,
    attrs:Record<string, string> = {}
):Host {
    const { el } = createHost(attrs)
    parent.appendChild(el)
    assert(
        typeof el.setSelectionRange === 'function',
        'host was not set up on connect'
    )
    return el
}

/** Dispatch a cancelable `beforeinput`; returns whether it was prevented. */
function beforeInput (el:HTMLElement, inputType:string, data?:string):boolean {
    const ev = new InputEvent('beforeinput', {
        inputType,
        data:data ?? null,
        bubbles:true,
        cancelable:true,
    })
    el.dispatchEvent(ev)
    return ev.defaultPrevented
}

function isMac ():boolean {
    return navigator.platform.indexOf('Mac') !== -1
}

/** Dispatch a cancelable keydown with the platform's command modifier. */
function press (
    el:HTMLElement,
    key:string,
    mod:boolean,
    shift = false
):boolean {
    const ev = new KeyboardEvent('keydown', {
        key,
        shiftKey:shift,
        ctrlKey:mod && !isMac(),
        metaKey:mod && isMac(),
        bubbles:true,
        cancelable:true,
    })
    el.dispatchEvent(ev)
    return ev.defaultPrevented
}

/** Count `input` events that reach the page's listeners on the host. */
function countInputs (el:HTMLElement):{ n:number; stop():void } {
    const counter = {
        n:0,
        stop () { el.removeEventListener('input', onInput) },
    }
    function onInput () { counter.n++ }
    el.addEventListener('input', onInput)
    return counter
}

/** Focus the host and put the caret at the end, then wait a task. */
async function caretToEnd (el:Host):Promise<void> {
    el.focus()
    const len = el.value.length
    el.setSelectionRange(len, len)
    // `selectionchange` is queued: wait, or the next edit comes first.
    await task()
}

/**
 * Undo through the history one `beforeinput` per task, `n` times, and
 * return the value after each press.
 */
async function undoWalk (el:Host, n:number):Promise<string[]> {
    const seen:string[] = []
    for (let i = 0; i < n; i++) {
        beforeInput(el, 'historyUndo')
        await task()
        seen.push(el.value)
    }
    return seen
}

/**
 * A word of letters with no whitespace, so typing it never crosses a
 * word boundary. One letter is one grapheme (a typed key); more than one
 * is a bulk insert and its own undo step (AGENTS.md).
 */
const word = gs.text({ alphabet:'abxyzé', minSize:1, maxSize:4 })
const longWord = gs.text({ alphabet:'abxyzé', minSize:2, maxSize:4 })

/** Restore `UndoHistory.groupTimeout` after `fn`. */
async function withGroupTimeout<T> (ms:number, fn:() => Promise<T>):Promise<T> {
    const old = UndoHistory.groupTimeout
    UndoHistory.groupTimeout = ms
    try {
        return await fn()
    } finally {
        UndoHistory.groupTimeout = old
    }
}

// ---------------------------------------------------------------------
// composition-one-undo-step-per-commit
// ---------------------------------------------------------------------

// While set, the browser's own `input` from `userEdit` is stopped at the
// window (capture runs there before the host's capture listener), so the
// test can send the `insertCompositionText` event an IME would.
let swallowNative = false
window.addEventListener('input', e => {
    if (swallowNative) e.stopImmediatePropagation()
}, { capture:true })

/**
 * One composition update as an IME makes it: the browser replaces the
 * composed range with `text` in place, then fires `input` with
 * `insertCompositionText`. The DOM change is the browser's own.
 */
function compositionUpdate (el:Host, text:string):void {
    swallowNative = true
    try {
        userEdit('insertText', text)
    } finally {
        swallowNative = false
    }
    el.dispatchEvent(new InputEvent('input', {
        inputType:'insertCompositionText',
        data:text,
        isComposing:true,
        bubbles:true,
    }))
}

type Wait = 'none'|'task'|'frame'
const waitGen = gs.sampledFrom<Wait>(['none', 'task', 'frame'])

async function wait (w:Wait):Promise<void> {
    if (w === 'task') await task()
    if (w === 'frame') await frame()
}

type CompOp =
    | { op:'type'; text:string }
    | { op:'compose'; updates:{ text:string; wait:Wait }[] }

function compOpGen ():gs.PrintableGenerator<CompOp> {
    return gs.oneOf<CompOp>(
        word.map(text => ({ op:'type' as const, text })),
        gs.arrays(gs.tuples(word, waitGen), {
            minSize:1, maxSize:5,
        }).map(us => ({
            op:'compose' as const,
            updates:us.map(([text, w]) => ({ text, wait:w })),
        }))
    )
}

function graphemeCount (s:string):number {
    return [...new Intl.Segmenter().segment(s)].length
}

/**
 * `undo` checks the undo model (ticket 10, C3): each committed
 * composition is one step and no step holds a partial composition
 * string. Typing follows the documented rule: a one-grapheme insert after
 * a one-grapheme insert joins its group (the group timeout is raised for
 * the case, there is no whitespace and the caret never moves); anything
 * else is its own step. `inputs` checks instead that the host re-dispatches
 * one `input` per `input` the browser sent (AGENTS.md "Input event
 * re-dispatch pattern").
 */
async function runComposition (
    tc:TestCase,
    ops:CompOp[],
    check:'undo'|'inputs' = 'undo'
):Promise<void> {
    const style = addStyle()
    const el = makeHost()
    const inputs = countInputs(el)
    try {
        await caretToEnd(el)
        const steps:string[] = ['']
        let value = ''
        let lastSingle = false
        let sent = 0

        for (const op of ops) {
            if (op.op === 'type') {
                userEdit('insertText', op.text)
                sent++
                value += op.text
                const single = graphemeCount(op.text) === 1
                if (single && lastSingle) {
                    steps[steps.length - 1] = value
                } else {
                    steps.push(value)
                }
                lastSingle = single
            } else {
                const start = value.length
                el.dispatchEvent(new CompositionEvent('compositionstart', {
                    data:'', bubbles:true,
                }))
                let prevLen = 0
                for (const u of op.updates) {
                    el.setSelectionRange(start, start + prevLen)
                    compositionUpdate(el, u.text)
                    sent++
                    prevLen = u.text.length
                    await wait(u.wait)
                }
                const committed = op.updates[op.updates.length - 1].text
                el.dispatchEvent(new CompositionEvent('compositionend', {
                    data:committed, bubbles:true,
                }))
                value += committed
                steps.push(value)
                lastSingle = false
            }
            await settle()
            assertEqual(el.value, value, 'value after the op')
        }

        if (check === 'inputs') {
            assertEqual(inputs.n, sent,
                'one input re-dispatched per input the browser sent')
            return
        }

        tc.note(`expected undo stack: ${JSON.stringify(steps)}`)
        const walked = await undoWalk(el, steps.length)
        const expected = steps.slice(0, -1).reverse()
        expected.push(steps[0])
        assertEqual(walked, expected,
            'values after each undo (one step per composition)')
    } finally {
        inputs.stop()
        el.remove()
        style.remove()
        await settleMicro()
    }
}

prop(
    'composition-one-undo-step-per-commit: undo takes back a committed ' +
        'composition in one step and never shows a partial string',
    async tc => {
        const ops = tc.draw(gs.arrays(compOpGen(), {
            minSize:1, maxSize:5,
        }), 'ops')
        await withGroupTimeout(60_000, () => runComposition(tc, ops))
    },
    0.1
)

prop(
    'composition-one-undo-step-per-commit (input events): typing and ' +
        'compositions fire one input per input the browser sent',
    async tc => {
        const ops = tc.draw(gs.arrays(compOpGen(), {
            minSize:1, maxSize:5,
        }), 'ops')
        await withGroupTimeout(60_000,
            () => runComposition(tc, ops, 'inputs'))
    },
    0.1
)

// ---------------------------------------------------------------------
// native-undo-events-coalesce-per-task
// ---------------------------------------------------------------------

type Burst = {
    type:'historyUndo'|'historyRedo';
    k:number;
    // Between the events of one burst: none (back to back) or a
    // microtask; both are the same task.
    gap:'sync'|'microtask';
}

function burstGen ():gs.PrintableGenerator<Burst> {
    return gs.tuples(
        gs.sampledFrom<Burst['type']>(['historyUndo', 'historyRedo']),
        gs.integers({ minValue:1, maxValue:9 }),
        gs.sampledFrom<Burst['gap']>(['sync', 'microtask'])
    ).map(([type, k, gap]) => ({ type, k, gap }))
}

/**
 * Ticket 09: WebKit's native undo delivers 2 to 9 `historyUndo` events
 * for one press. The model: a burst of events in one task moves the
 * history by one step (as far as it can), and every event is cancelled.
 */
async function runBursts (
    tc:TestCase,
    words:string[],
    bursts:Burst[]
):Promise<void> {
    const style = addStyle()
    const el = makeHost()
    try {
        await caretToEnd(el)
        const values = ['']
        for (const w of words) {
            userEdit('insertText', w)
            values.push(values[values.length - 1] + w)
        }
        await settle()
        assertEqual(el.value, values[values.length - 1], 'typed value')

        let cursor = values.length - 1
        for (const [i, b] of bursts.entries()) {
            const prevented:boolean[] = []
            for (let j = 0; j < b.k; j++) {
                if (j > 0 && b.gap === 'microtask') await micro()
                prevented.push(beforeInput(el, b.type))
            }
            await task()
            if (b.type === 'historyUndo') cursor = Math.max(0, cursor - 1)
            else cursor = Math.min(values.length - 1, cursor + 1)
            tc.note(`after burst ${i}: model cursor ${cursor}`)
            assert(prevented.every(p => p),
                `burst ${i}: every ${b.type} event is cancelled`)
            assertEqual(el.value, values[cursor],
                `value after burst ${i} (${b.k} x ${b.type} in one task)`)
        }
    } finally {
        el.remove()
        style.remove()
        await settleMicro()
    }
}

prop(
    'native-undo-events-coalesce-per-task: history events in one task ' +
        'move the history one step',
    async tc => {
        const words = tc.draw(gs.arrays(longWord, {
            minSize:1, maxSize:5,
        }), 'words')
        const bursts = tc.draw(gs.arrays(burstGen(), {
            minSize:1, maxSize:6,
        }), 'bursts')
        await runBursts(tc, words, bursts)
    },
    0.1
)

// ---------------------------------------------------------------------
// readonly-disabled-block-history-commands
// ---------------------------------------------------------------------

type Lock = 'readonly'|'disabled'

type Command =
    | { cmd:'key'; key:string; mod:boolean; shift:boolean }
    | { cmd:'beforeinput'; inputType:string }
    | { cmd:'execCommand'; command:'insertText'|'delete'; text:string }
    | { cmd:'userEdit'; text:string }

const HISTORY_TYPES = ['historyUndo', 'historyRedo']
const EDIT_TYPES = [
    'insertText', 'deleteContentBackward', 'insertParagraph', 'formatBold',
]

/** User commands. */
const commandGen = () => gs.oneOf<Command>(
    gs.tuples(
        gs.sampledFrom(['z', 'y', 'b', 'i', 'k', 'u', 'Enter', 'B', 'Z']),
        gs.booleans(),
        gs.booleans()
    ).map(([key, mod, shift]) => ({ cmd:'key' as const, key, mod, shift })),
    gs.sampledFrom([...HISTORY_TYPES, ...EDIT_TYPES])
        .map(inputType => ({ cmd:'beforeinput' as const, inputType })),
    gs.tuples(
        gs.sampledFrom<'insertText'|'delete'>(['insertText', 'delete']),
        longWord
    ).map(([command, text]) => ({
        cmd:'execCommand' as const, command, text,
    })),
    word.map(text => ({ cmd:'userEdit' as const, text }))
)

type LockOp =
    | { op:'type'; text:string }
    | { op:'lock'; lock:Lock; wait:boolean }
    | { op:'unlock' }
    | { op:'command'; command:Command; select:boolean }
    | { op:'value'; text:string }
    | { op:'setRangeText'; text:string; a:number; b:number }

const scriptOpGen = gs.oneOf<LockOp>(
    gs.text({ alphabet:'ab xy', maxSize:6 })
        .map(text => ({ op:'value' as const, text })),
    gs.tuples(
        gs.text({ alphabet:'ab xy', maxSize:3 }),
        gs.integers({ minValue:0, maxValue:12 }),
        gs.integers({ minValue:0, maxValue:12 })
    ).map(([text, a, b]) => ({
        op:'setRangeText' as const,
        text,
        a:Math.min(a, b),
        b:Math.max(a, b),
    }))
)

const commandOpGen = () =>
    gs.tuples(commandGen(), gs.booleans())
        .map(([command, select]):LockOp => ({
            op:'command' as const, command, select,
        }))

/**
 * One round: type some words, lock the host (waiting a task for the
 * lock or not), run commands and script writes while it
 * is locked, then unlock it or not. Rounds keep most ops on a locked
 * host, which a flat op list rarely reaches.
 */
const lockRoundGen = () => gs.tuples(
    gs.arrays(longWord, { maxSize:2 }),
    gs.sampledFrom<Lock>(['readonly', 'disabled']),
    gs.booleans(),
    gs.arrays(gs.oneOf(
        commandOpGen(),
        commandOpGen(),
        scriptOpGen
    ), { minSize:1, maxSize:4 }),
    gs.booleans()
).map(([words, lock, w, locked, unlock]):LockOp[] => [
    ...words.map(text => ({ op:'type' as const, text })),
    { op:'lock' as const, lock, wait:w },
    ...locked,
    ...(unlock ? [{ op:'unlock' as const }] : []),
])

const lockOpsGen = () =>
    gs.arrays(lockRoundGen(), { minSize:1, maxSize:3 })
        .map(rounds => rounds.flat())

/** A history model: the stack the host's undo walks, and its cursor. */
interface HistoryModel {
    stack:string[];
    cursor:number;
    value:string;
}

/**
 * A readonly or disabled host is locked for the user. Every user command
 * path (keydown shortcuts, a `beforeinput` of an edit or history type,
 * `execCommand`, a native edit) leaves value, form value and history as
 * they were and fires no `input`. Script writes (`value`,
 * `setRangeText`) still work, as on a readonly or disabled textarea.
 */
async function runLocked (tc:TestCase, ops:LockOp[]):Promise<void> {
    const style = addStyle()
    const form = document.createElement('form')
    form.id = uid('form')
    document.body.appendChild(form)
    const el = makeHost(form, { name:'f' })
    const tw = document.createElement('textarea')
    tw.id = uid('twin')
    document.body.appendChild(tw)
    const inputs = countInputs(el)
    try {
        await caretToEnd(el)
        const h:HistoryModel = { stack:[''], cursor:0, value:'' }
        let lock:Lock|null = null

        const check = (what:string) => {
            assertEqual(el.value, h.value, `${what}: value`)
            const fd = new FormData(form).get('f')
            assertEqual(fd, lock === 'disabled' ? null : h.value,
                `${what}: form value`)
        }

        for (const [i, op] of ops.entries()) {
            const what = `op ${i} (${op.op})`
            if (op.op === 'type') {
                if (lock) continue
                await caretToEnd(el)
                userEdit('insertText', op.text)
                h.value += op.text
                h.stack = h.stack.slice(0, h.cursor + 1)
                h.stack.push(h.value)
                h.cursor++
            } else if (op.op === 'lock') {
                if (lock) continue
                el.setAttribute(op.lock, '')
                lock = op.lock
                // Without a wait, the next op runs in the task that
                // wrote the attribute.
                if (!op.wait) continue
                await task()
            } else if (op.op === 'unlock') {
                if (!lock) continue
                el.removeAttribute(lock)
                lock = null
                await task()
            } else if (op.op === 'command') {
                if (!lock) continue
                el.focus()
                if (op.select) el.select()
                const n = inputs.n
                const c = op.command
                if (c.cmd === 'key') {
                    press(el, c.key, c.mod, c.shift)
                } else if (c.cmd === 'beforeinput') {
                    beforeInput(el, c.inputType, 'q')
                } else if (c.cmd === 'execCommand') {
                    document.execCommand(c.command, false, c.text)
                } else {
                    userEdit('insertText', c.text)
                }
                await settle()
                check(what)
                assertEqual(inputs.n, n, `${what}: no input event`)
                continue
            } else if (op.op === 'value') {
                el.value = op.text
                tw.value = op.text
                h.value = el.value
                h.stack = [h.value]
                h.cursor = 0
                assertEqual(el.value, tw.value, `${what}: twin value`)
            } else {
                const len = el.value.length
                const a = Math.min(op.a, len)
                const b = Math.min(op.b, len)
                tw.value = el.value
                el.setRangeText(op.text, a, b)
                tw.setRangeText(op.text, a, b)
                // setRangeText pushes no history step.
                h.value = el.value
                assertEqual(el.value, tw.value, `${what}: twin value`)
            }
            await settle()
            check(what)
        }

        // Unlock and walk the history: locked commands left it alone.
        if (lock) {
            el.removeAttribute(lock)
            lock = null
            await task()
        }
        tc.note(`history model: ${JSON.stringify(h)}`)
        const steps = h.cursor
        const walked = await undoWalk(el, steps)
        const expected = h.stack.slice(0, h.cursor).reverse()
        assertEqual(walked, expected, 'undo walk after unlocking')
    } finally {
        inputs.stop()
        el.remove()
        form.remove()
        tw.remove()
        style.remove()
        await settleMicro()
    }
}

prop(
    'readonly-disabled-block-history-commands: user commands do nothing ' +
        'on a locked host, script writes still work',
    async tc => runLocked(tc, tc.draw(lockOpsGen(), 'ops')),
    0.1
)

// ---------------------------------------------------------------------
// aria-mirrors-and-empty-state-track-attributes
// ---------------------------------------------------------------------

type AriaAttr = 'placeholder'|'required'|'readonly'

type AriaOp =
    | { op:'set'; attr:AriaAttr; value:string }
    | { op:'remove'; attr:AriaAttr }
    | { op:'value'; text:string }
    | { op:'type'; text:string }
    | { op:'deleteAll' }
    | { op:'undo' }
    | { op:'redo' }
    | { op:'setRangeText'; text:string }
    | { op:'reset' }
    | { op:'reinsert'; sameTask:boolean }
    | { op:'detach' }
    | { op:'attach' }
    | { op:'moveForm' }

const ariaAttr = gs.sampledFrom<AriaAttr>([
    'placeholder', 'required', 'readonly',
])

const ariaOpGen = gs.oneOf<AriaOp>(
    gs.tuples(ariaAttr, gs.sampledFrom(['', 'p', 'Type here', ' ']))
        .map(([attr, value]) => ({ op:'set' as const, attr, value })),
    ariaAttr.map(attr => ({ op:'remove' as const, attr })),
    // A value set to '\n' or '\n\n' leaves '' or '\n': only the line
    // end `<br>` keeps the DOM of the empty value non-empty.
    gs.sampledFrom(['', '', 'abc', 'x y', '\n', '\n\n'])
        .map(text => ({ op:'value' as const, text })),
    longWord.map(text => ({ op:'type' as const, text })),
    gs.just({ op:'deleteAll' as const }),
    gs.just({ op:'undo' as const }),
    gs.just({ op:'redo' as const }),
    gs.sampledFrom(['', 'z'])
        .map(text => ({ op:'setRangeText' as const, text })),
    gs.just({ op:'reset' as const }),
    gs.booleans().map(sameTask => ({ op:'reinsert' as const, sameTask })),
    gs.just({ op:'detach' as const }),
    gs.just({ op:'attach' as const }),
    gs.just({ op:'moveForm' as const })
)

/**
 * After the attribute observer settles (one task), the mirrors equal
 * the attributes (README / AGENTS.md: `placeholder` -> ariaPlaceholder,
 * `required` -> ariaRequired, `readonly` -> ariaReadOnly) and
 * `:state(empty)` matches exactly when the value is empty (ADR-026).
 */
prop(
    'aria-mirrors-and-empty-state-track-attributes: mirrors and ' +
        ':state(empty) follow attributes and value',
    async tc => {
        const init = tc.draw(gs.tuples(
            gs.oneOf(gs.just(null), gs.sampledFrom(['', 'p'])),
            gs.booleans(),
            gs.booleans(),
            gs.sampledFrom(['', 'seed', '\n', '\n\n'])
        ), 'initial (placeholder, required, readonly, default)')
        const ops = tc.draw(gs.arrays(ariaOpGen, {
            minSize:1, maxSize:12,
        }), 'ops')

        const style = addStyle()
        const forms = [0, 1].map(() => {
            const f = document.createElement('form')
            f.id = uid('form')
            document.body.appendChild(f)
            return f
        })
        const attrs:Record<string, string> = {}
        if (init[0] !== null) attrs.placeholder = init[0]
        if (init[1]) attrs.required = ''
        if (init[2]) attrs.readonly = ''
        const { el, internals } = createHost(attrs)
        if (init[3]) el.textContent = init[3]
        let formIndex = 0
        try {
            forms[0].appendChild(el)
            await task()

            const check = (what:string) => {
                if (!el.isConnected) return
                // AGENTS.md: `placeholder` is synced to ariaPlaceholder.
                // An empty attribute names no placeholder; nothing says
                // whether it reads as '' or null, so it is not checked.
                const placeholder = el.getAttribute('placeholder')
                if (placeholder !== '') {
                    assertEqual(internals.ariaPlaceholder, placeholder,
                        `${what}: ariaPlaceholder`)
                }
                assertEqual(internals.ariaRequired,
                    el.hasAttribute('required') ? 'true' : 'false',
                    `${what}: ariaRequired`)
                assertEqual(internals.ariaReadOnly,
                    el.hasAttribute('readonly') ? 'true' : 'false',
                    `${what}: ariaReadOnly`)
                assertEqual(el.matches(':state(empty)'), el.value === '',
                    `${what}: :state(empty) iff value ${
                        JSON.stringify(el.value)} is empty`)
            }
            check('initial')

            for (const [i, op] of ops.entries()) {
                const what = `op ${i} (${op.op})`
                const connected = el.isConnected
                switch (op.op) {
                    case 'set':
                        el.setAttribute(op.attr, op.value)
                        break
                    case 'remove':
                        el.removeAttribute(op.attr)
                        break
                    case 'value':
                        if (connected) el.value = op.text
                        break
                    case 'type':
                        if (!connected) break
                        await caretToEnd(el)
                        userEdit('insertText', op.text)
                        break
                    case 'deleteAll':
                        if (!connected) break
                        el.focus()
                        el.select()
                        await task()
                        userEdit('delete')
                        break
                    case 'undo':
                        if (connected) beforeInput(el, 'historyUndo')
                        break
                    case 'redo':
                        if (connected) beforeInput(el, 'historyRedo')
                        break
                    case 'setRangeText':
                        if (connected) {
                            el.setRangeText(op.text, 0, el.value.length)
                        }
                        break
                    case 'reset':
                        if (connected) forms[formIndex].reset()
                        break
                    case 'reinsert': {
                        if (!connected) break
                        const parent = forms[formIndex]
                        el.remove()
                        if (!op.sameTask) await task()
                        parent.appendChild(el)
                        break
                    }
                    case 'detach':
                        if (!connected) break
                        el.remove()
                        await settleMicro()
                        break
                    case 'attach':
                        if (connected) break
                        forms[formIndex].appendChild(el)
                        break
                    case 'moveForm':
                        formIndex = 1 - formIndex
                        if (connected) forms[formIndex].appendChild(el)
                        break
                }
                await task()
                check(what)
            }
            if (!el.isConnected) {
                forms[formIndex].appendChild(el)
                await task()
                check('final attach')
            }
        } finally {
            el.remove()
            for (const f of forms) f.remove()
            style.remove()
            await settleMicro()
        }
    },
    0.1
)

// ---------------------------------------------------------------------
// adopted-host-keeps-working-across-documents
// ---------------------------------------------------------------------

/**
 * README "Properties": the `value` setter normalizes line endings and
 * keeps leading newlines.
 */
function normalizeNewlines (v:string):string {
    return v.replace(/\r\n?/g, '\n')
}

type AdoptOp =
    | { op:'value'; text:string }
    | { op:'select'; a:number; b:number }
    | { op:'type'; text:string }
    | { op:'script'; text:string }
    | { op:'undo' }
    | { op:'move' }

type AdoptKind = AdoptOp['op']

const adoptGens:Record<AdoptKind, gs.PrintableGenerator<AdoptOp>> = {
    value:gs.oneOf(
        gs.text({ alphabet:'ab *#\n-', maxSize:8 }),
        gs.arrays(mdLine, { maxSize:3 }).map(ls => ls.join('\n'))
    ).map((text):AdoptOp => ({ op:'value', text })),
    select:gs.tuples(
        gs.integers({ minValue:0, maxValue:12 }),
        gs.integers({ minValue:0, maxValue:12 })
    ).map(([a, b]):AdoptOp => ({ op:'select', a, b })),
    type:longWord.map((text):AdoptOp => ({ op:'type', text })),
    // A page's edit (ADR-025): one `input` even over several lines.
    script:gs.arrays(longWord, { minSize:1, maxSize:3 })
        .map((ws):AdoptOp => ({ op:'script', text:ws.join('\n') })),
    undo:gs.just<AdoptOp>({ op:'undo' }),
    move:gs.just<AdoptOp>({ op:'move' }),
}

function adoptOpGen (kinds:AdoptKind[]):gs.PrintableGenerator<AdoptOp> {
    return gs.oneOf(...kinds.map(k => adoptGens[k]))
}

/**
 * A host moved into a same-origin iframe document (or back) behaves as
 * it did in its first document: `value` writes round-trip, the
 * selection API round-trips, a typed edit fires one `input` and one undo
 * step, and undo restores the value before it.
 */
async function runAdopt (tc:TestCase, kinds:AdoptKind[]):Promise<void> {
    const initial = tc.draw(gs.text({ alphabet:'ab *', maxSize:6 }),
        'initial value')
    const ops = tc.draw(gs.arrays(adoptOpGen(kinds), {
        minSize:1, maxSize:8,
    }), 'ops')

    const style = addStyle()
    const iframe = document.createElement('iframe')
    iframe.id = uid('frame')
    document.body.appendChild(iframe)
    const idoc = iframe.contentDocument
    assert(idoc, 'same-origin iframe document')
    const istyle = addStyle(idoc)
    const el = makeHost()
    const inputs = countInputs(el)
    try {
        el.value = initial
        await settle()
        // Into the iframe, in the same task as a framework would.
        idoc.body.appendChild(el)
        await settle()
        assert(el.ownerDocument === idoc, 'host is in the iframe')

        // The undo stack, as the values it holds, oldest first.
        let stack = [normalizeNewlines(initial)]
        assertEqual(el.value, stack[0], 'value after the move')

        for (const [i, op] of ops.entries()) {
            const what = `op ${i} (${op.op}) in ${
                el.ownerDocument === idoc ? 'iframe' : 'main'}`
            const doc = el.ownerDocument
            if (op.op === 'value') {
                el.value = op.text
                stack = [normalizeNewlines(op.text)]
            } else if (op.op === 'select') {
                el.focus()
                el.setSelectionRange(op.a, op.b)
                await task()
                const len = el.value.length
                const s = Math.min(op.a, op.b, len)
                const e = Math.min(Math.max(op.a, op.b), len)
                assertEqual([el.selectionStart, el.selectionEnd], [s, e],
                    `${what}: selection round-trips`)
            } else if (op.op === 'type') {
                el.focus()
                const len = el.value.length
                el.setSelectionRange(len, len)
                await task()
                const n = inputs.n
                userEdit('insertText', op.text, doc)
                assertEqual(inputs.n - n, 1,
                    `${what}: one input event for the edit`)
                stack.push(stack[stack.length - 1] + op.text)
            } else if (op.op === 'script') {
                el.focus()
                const len = el.value.length
                el.setSelectionRange(len, len)
                await task()
                const n = inputs.n
                doc.execCommand('insertText', false, op.text)
                assertEqual(inputs.n - n, 1,
                    `${what}: one input event for the script edit`)
                stack.push(stack[stack.length - 1] + op.text)
            } else if (op.op === 'undo') {
                beforeInput(el, 'historyUndo')
                if (stack.length > 1) stack.pop()
            } else {
                const target = el.ownerDocument === idoc ?
                    document.body :
                    idoc.body
                target.appendChild(el)
            }
            await settle()
            assertEqual(el.value, stack[stack.length - 1],
                `${what}: value`)
        }
    } finally {
        inputs.stop()
        el.remove()
        iframe.remove()
        istyle.remove()
        style.remove()
        await settleMicro()
    }
}

prop(
    'adopted-host-keeps-working-across-documents: a host moved into ' +
        'an iframe keeps value, selection, input and undo',
    async tc => runAdopt(tc, [
        'value', 'select', 'type', 'script', 'undo', 'move',
    ]),
    0.05
)

// ---------------------------------------------------------------------
// caret-offsets-and-direction-survive-restyle
// ---------------------------------------------------------------------

/** A fenced block with an info string, which a highlighter re-marks. */
const fenced = gs.tuples(
    gs.sampledFrom(['```js', '```', '~~~py', '````md x']),
    gs.arrays(gs.text({ alphabet:'ab *<& ', maxSize:6 }), {
        maxSize:3,
    }),
    gs.booleans()
).map(([open, body, closed]) => {
    const fence = open.replace(/[^`~]/g, '')
    return [open, ...body, ...(closed ? [fence] : [])].join('\n')
})

const caretValue = gs.oneOf(
    markdownMixed,
    gs.arrays(gs.oneOf(fenced, mdLine), { minSize:1, maxSize:5 })
        .map(parts => parts.join('\n')),
    gs.tuples(gs.arrays(mdLine, { maxSize:2 }), fenced, gs.booleans())
        .map(([ls, f, nl]) => [...ls, f].join('\n') + (nl ? '\n' : ''))
)

/** Where one end of the selection goes. */
type End =
    | { at:'char'; offset:number }
    | { at:'hostStart' }
    | { at:'hostEnd' }

const endGen = (len:number):gs.PrintableGenerator<End> => gs.oneOf<End>(
    gs.integers({ minValue:0, maxValue:len })
        .map(offset => ({ at:'char' as const, offset })),
    gs.just({ at:'hostStart' as const }),
    gs.just({ at:'hostEnd' as const })
)

type CaretOp = 'install'|'notify'|'uninstall'|'echo'|'frame'

/** The DOM point of an `End`, found through the element's own API. */
function pointOf (el:Host, end:End):{ node:Node; offset:number } {
    if (end.at === 'hostStart') return { node:el, offset:0 }
    if (end.at === 'hostEnd') {
        // Before the line end `<br>` (the caret after a final newline).
        const n = el.childNodes.length
        const last = el.lastChild
        return {
            node:el,
            offset:last instanceof HTMLBRElement ? n - 1 : n,
        }
    }
    el.setSelectionRange(end.offset, end.offset)
    const r = document.getSelection()!.getRangeAt(0)
    return { node:r.startContainer, offset:r.startOffset }
}

/** -1 backward, 0 collapsed, 1 forward. */
function direction (sel:Selection):number {
    if (!sel.anchorNode || !sel.focusNode) return 0
    const r = document.createRange()
    r.setStart(sel.anchorNode, sel.anchorOffset)
    // comparePoint: -1 if the point is before the range, 1 after.
    return r.comparePoint(sel.focusNode, sel.focusOffset)
}

function snapshot (el:Host):{ start:number; end:number; dir:number } {
    const start = el.selectionStart
    const end = el.selectionEnd
    // A selection of no characters has no direction, as in a textarea,
    // even when its ends are different DOM points (the host and the
    // text in it). A re-render may join them.
    const dir = start === end ? 0 : direction(document.getSelection()!)
    return { start, end, dir }
}

/**
 * A re-style the user did not cause (a highlighter install, removal or
 * notification, a frame, an `el.value = el.value` echo) leaves the
 * selection as the user made it: the same `selectionStart` and
 * `selectionEnd` and the same direction (anchor before or after focus).
 */
async function runCaret (tc:TestCase):Promise<void> {
    const raw = tc.draw(caretValue, 'value')
    const listeners = new Set<() => void>()
    const hl:Highlighter = {
        highlight (code) {
            return `<span class="hl">${escapeHtml(code)}</span>`
        },
        subscribe (fn) {
            listeners.add(fn)
            return () => { listeners.delete(fn) }
        },
    }
    const style = addStyle()
    const el = makeHost()
    try {
        el.value = raw
        await settle()
        const len = el.value.length
        const [anchor, focus] = tc.draw(
            gs.tuples(endGen(len), endGen(len)),
            'selection (anchor, focus)'
        )
        const ops = tc.draw(gs.arrays(gs.sampledFrom<CaretOp>([
            'install', 'notify', 'uninstall', 'echo', 'frame',
        ]), { minSize:1, maxSize:5 }), 'ops')

        el.focus()
        const a = pointOf(el, anchor)
        const f = pointOf(el, focus)
        document.getSelection()!.setBaseAndExtent(
            a.node, a.offset, f.node, f.offset
        )
        await task()
        const before = snapshot(el)
        tc.note(`before: ${JSON.stringify(before)}`)

        for (const [i, op] of ops.entries()) {
            const valueBefore = el.value
            if (op === 'install') useHighlighter(hl)
            else if (op === 'uninstall') useHighlighter(null)
            else if (op === 'notify') for (const fn of listeners) fn()
            else if (op === 'echo') {
                // README "Properties": the setter keeps leading
                // newlines, so the value is written back unchanged.
                const v = el.value
                el.value = v
            }
            await settle()
            assertEqual(el.value, valueBefore,
                `op ${i} (${op}) keeps the value`)
            assertEqual(snapshot(el), before,
                `op ${i} (${op}): selection offsets and direction`)
        }
    } finally {
        useHighlighter(null)
        el.remove()
        style.remove()
        await settleMicro()
    }
}

prop(
    'caret-offsets-and-direction-survive-restyle: a re-style keeps ' +
        'selection offsets and direction',
    async tc => runCaret(tc),
    0.15
)
