/**
 * Hegel property suite for the element's form participation and its
 * write paths: undo and redo, FormData, validity, events, reset and
 * restore, maxlength, the value setter and re-entrant page listeners.
 * Runs in the browser.
 *
 * Oracles: a same-page `<textarea>` twin wherever the README promises
 * textarea parity, a string model built from the documented semantics,
 * and snapshots of the element's own observable state.
 *
 * Every case builds its own `<form>` (host and twin inside a
 * `<fieldset>`), with unique ids, and removes it in `finally`, so a
 * failing case cannot leak into the next run of the body while Hegel
 * shrinks. `UndoHistory.groupTimeout` is restored the same way.
 */
import * as hegel from '@hegeldev/hegel'
import * as gs from '@hegeldev/hegel/generators'
import 'microtags/render-support'
import '../../src/index.js'
import { UndoHistory } from '../../src/history.js'
import { activeFormats } from '../../src/active-formats.js'
import {
    insertPending,
    type FormatCommand,
    type InlineCommand,
} from '../../src/format.js'
import {
    propertyAsync as registerAsync,
    assert,
    assertEqual,
    type PropertyOptions,
} from './_property.js'

// Development knobs for a scratch entry that sets them before importing
// this file: run only properties whose name contains `hegelFormOnly`,
// with case counts scaled by `hegelFormScale`.
const knobs = globalThis as { hegelFormOnly?:string; hegelFormScale?:number }

function propertyAsync (
    name:string,
    fn:(tc:hegel.TestCase) => Promise<void>,
    opts:PropertyOptions = {},
):void {
    if (knobs.hegelFormOnly && !name.includes(knobs.hegelFormOnly)) return
    const weight = (opts.weight ?? 1) * (knobs.hegelFormScale ?? 1)
    registerAsync(name, fn, { ...opts, weight })
}

// Taken before any host is set up, so it is the browser's own command
// and a command run with it is a keystroke-like edit with a native
// `input` event, not a page's script edit (AGENTS.md).
const nativeExec = Document.prototype.execCommand
const nativeIsPristine = /\[native code\]/.test(
    Function.prototype.toString.call(nativeExec)
)

function userEdit (command:string, value?:string):boolean {
    assert(nativeIsPristine,
        'execCommand was wrapped before form.ts loaded; userEdit is ' +
        'not a native edit')
    return nativeExec.call(document, command, false, value)
}

/** A page's edit: through the element's execCommand wrapper. */
function scriptEdit (command:string, value?:string):boolean {
    return document.execCommand(command, false, value)
}

type MdArea = HTMLElement&{
    value:string;
    defaultValue:string;
    name:string;
    selectionStart:number;
    selectionEnd:number;
    readonly validity:ValidityState;
    readonly form:HTMLFormElement|null;
    setSelectionRange(start:number, end:number):void;
    setRangeText(
        replacement:string,
        start?:number,
        end?:number,
        selectMode?:string,
    ):void;
    checkValidity():boolean;
    setCustomValidity(msg:string):void;
    formStateRestoreCallback(state:unknown, mode:string):void;
    activeFormats():FormatCommand[];
}

interface Sel { start:number; end:number }

// ---------------------------------------------------------------------
// Waits
// ---------------------------------------------------------------------

const microtask = ():Promise<void> => Promise.resolve()
// A task by MessageChannel, not `setTimeout`: Chromium throttles timer
// chains in a page running for minutes (shrinking can take that long),
// and a posted message still runs after the queued `selectionchange`.
const task = ():Promise<void> => new Promise(r => {
    const channel = new MessageChannel()
    channel.port1.onmessage = () => {
        channel.port1.close()
        r()
    }
    channel.port2.postMessage(0)
})
const frame = ():Promise<void> =>
    new Promise(r => requestAnimationFrame(() => r()))

type Wait = 'none'|'microtask'|'task'|'frame'

async function wait (w:Wait):Promise<void> {
    if (w === 'microtask') await microtask()
    else if (w === 'task') await task()
    else if (w === 'frame') await frame()
}

// ---------------------------------------------------------------------
// Rig: a form with a host and a textarea twin
// ---------------------------------------------------------------------

let seq = 0

interface Rig {
    form:HTMLFormElement;
    fieldset:HTMLFieldSetElement;
    el:MdArea;
    tw:HTMLTextAreaElement;
    /** Events seen on the host and twin, in bubble phase. */
    log:{ el:Event[]; tw:Event[] };
}

interface RigOptions {
    attrs?:Record<string, string>;
    /** Host children text (its default value) and twin default. */
    children?:string;
    twinDefault?:string;
    /** Set before the host is connected (pre-upgrade accessors). */
    early?:(el:MdArea) => void;
}

function makeRig (opts:RigOptions = {}):Rig {
    const id = `hegel-form-${++seq}`
    const form = document.createElement('form')
    form.id = id + '-form'
    const fieldset = document.createElement('fieldset')
    const el = document.createElement('markdown-area') as unknown as MdArea
    el.id = id
    const tw = document.createElement('textarea')
    tw.id = id + '-twin'
    for (const [k, v] of Object.entries(opts.attrs ?? {})) {
        el.setAttribute(k, v)
        tw.setAttribute(k, k === 'name' ? 't-' + v : v)
    }
    if (opts.children !== undefined) el.textContent = opts.children
    if (opts.twinDefault !== undefined) tw.defaultValue = opts.twinDefault
    opts.early?.(el)
    const log = { el:[] as Event[], tw:[] as Event[] }
    for (const type of ['input', 'change']) {
        el.addEventListener(type, e => log.el.push(e))
        tw.addEventListener(type, e => log.tw.push(e))
    }
    fieldset.append(el, tw)
    form.append(fieldset)
    document.body.append(form)
    return { form, fieldset, el, tw, log }
}

/** Remove the rig and let microtags run the host's teardown. */
async function dropRig (rig:Rig|null):Promise<void> {
    if (!rig) return
    const active = document.activeElement
    if (active instanceof HTMLElement && rig.form.contains(active)) {
        active.blur()
    }
    rig.form.remove()
    await microtask()
    await microtask()
}

function count (events:Event[], type:string):number {
    return events.filter(e => e.type === type).length
}

function selOf (el:MdArea):Sel {
    return { start:el.selectionStart, end:el.selectionEnd }
}

function press (el:HTMLElement, key:string, init:KeyboardEventInit = {}):void {
    el.dispatchEvent(new KeyboardEvent('keydown', {
        key, bubbles:true, cancelable:true, ...init,
    }))
}

function historyInput (el:HTMLElement, inputType:string):void {
    el.dispatchEvent(new InputEvent('beforeinput', {
        inputType, bubbles:true, cancelable:true,
    }))
}

type UndoChannel = 'ctrl-z'|'meta-z'|'beforeinput'
type RedoChannel = 'ctrl-y'|'ctrl-shift-z'|'meta-shift-z'|'beforeinput'

function undo (el:HTMLElement, ch:UndoChannel):void {
    if (ch === 'ctrl-z') press(el, 'z', { ctrlKey:true })
    else if (ch === 'meta-z') press(el, 'z', { metaKey:true })
    else historyInput(el, 'historyUndo')
}

function redo (el:HTMLElement, ch:RedoChannel):void {
    if (ch === 'ctrl-y') press(el, 'y', { ctrlKey:true })
    else if (ch === 'ctrl-shift-z') {
        press(el, 'z', { ctrlKey:true, shiftKey:true })
    } else if (ch === 'meta-shift-z') {
        press(el, 'z', { metaKey:true, shiftKey:true })
    } else historyInput(el, 'historyRedo')
}

const undoChannel = gs.sampledFrom<UndoChannel>(
    ['ctrl-z', 'meta-z', 'beforeinput']
)
const redoChannel = gs.sampledFrom<RedoChannel>(
    ['ctrl-y', 'ctrl-shift-z', 'meta-shift-z', 'beforeinput']
)
/** Swap `UndoHistory.groupTimeout` for the duration of `fn`. */
async function withGroupTimeout<T> (ms:number, fn:() => Promise<T>):Promise<T> {
    const saved = UndoHistory.groupTimeout
    UndoHistory.groupTimeout = ms
    try {
        return await fn()
    } finally {
        UndoHistory.groupTimeout = saved
    }
}

// ---------------------------------------------------------------------
// Documented models (README "Properties", AGENTS.md)
// ---------------------------------------------------------------------

function normalizeNewlines (s:string):string {
    return s.replace(/\r\n?/g, '\n')
}

/**
 * The default read from markup children: README "Default value"
 * (README.md:174) -- "One leading newline is dropped". The setters keep
 * leading newlines (README.md:259), so this models markup only.
 */
function markupDefault (s:string):string {
    return normalizeNewlines(s).replace(/^\n/, '')
}

const graphemeSegmenter = new Intl.Segmenter()

/**
 * Grapheme cluster boundaries of `s` as UTF-16 offsets. A user's
 * selection never splits a cluster: a textarea snaps one that would.
 */
function boundaries (s:string):number[] {
    const out = [0]
    for (const g of graphemeSegmenter.segment(s)) {
        out.push(g.index + g.segment.length)
    }
    return out
}

/** A selection drawn on grapheme boundaries of `s`. */
function drawSel (tc:hegel.TestCase, s:string, label = 'sel'):Sel {
    const b = boundaries(s)
    const i = tc.draw(gs.integers({ minValue:0, maxValue:b.length - 1 }),
        label + '.start')
    const j = tc.draw(gs.integers({ minValue:i, maxValue:b.length - 1 }),
        label + '.end')
    return { start:b[i], end:b[j] }
}

const LONE_SURROGATE = new RegExp(
    '[\\ud800-\\udbff](?![\\udc00-\\udfff])|' +
    '(?<![\\ud800-\\udbff])[\\udc00-\\udfff]',
    'g'
)

/** `String.prototype.toWellFormed`: lone surrogates become U+FFFD. */
function toWellFormed (s:string):string {
    return s.replace(LONE_SURROGATE, '\ufffd')
}

function loneSurrogates (s:string):number {
    let n = 0
    for (let i = 0; i < s.length; i++) {
        const c = s.charCodeAt(i)
        if (c >= 0xd800 && c <= 0xdbff) {
            const d = s.charCodeAt(i + 1)
            if (d >= 0xdc00 && d <= 0xdfff) i++
            else n++
        } else if (c >= 0xdc00 && c <= 0xdfff) {
            n++
        }
    }
    return n
}

// ---------------------------------------------------------------------
// Generators
// ---------------------------------------------------------------------

/** Typed text: one to three fragments, never a line break. */
const typedText = gs.arrays(gs.sampledFrom([
    'a', 'b', 'x', ' ', '-', '*', '_', '#', '1', '.', '[', ']', '`',
    'é', '中', '\u00a0', '\u{1F600}',
]), { minSize:1, maxSize:3 }).map(p => p.join(''))

/** A page's inserted text: line breaks and list markers too. */
const scriptText = gs.oneOf(
    typedText,
    gs.arrays(gs.sampledFrom([
        'a', 'b', ' ', '\n', '\n\n', '- ', '1. ', '- [ ] ', '> ', '**',
        '```', '\u{1F600}', '中',
    ]), { minSize:1, maxSize:4 }).map(p => p.join(''))
)

/** Strings for script writes: newline mixes, NUL, markdown, anything. */
const scriptValue = gs.oneOf(
    gs.arrays(gs.sampledFrom([
        'a', 'b', ' ', '\n', '\r\n', '\r', '- ', '1. ', '# ', '**', '`',
        '\u{1F600}', '中', '\u00a0', '\t', '--', '\0', '\ud83d',
    ]), { maxSize:6 }).map(p => p.join('')),
    gs.text({ maxSize:12 })
)

// ---------------------------------------------------------------------
// value-setter-coercion-and-normalization
//
// README.md:259: "The `value` and `defaultValue` setters normalize line
// endings and keep leading newlines." Textarea parity: the twin's own
// setter gives the string coercion (and whether the assignment throws),
// and line-ending normalization is applied on top. The same assignment
// made before the host is connected (prototype accessor, as Preact does)
// must give the same result.
// ---------------------------------------------------------------------

type Assigned = { label:string; make:() => unknown }

const objectValues:Assigned[] = [
    { label:'{}', make:() => ({}) },
    { label:'[]', make:() => [] },
    { label:'[1]', make:() => [1] },
    { label:'[1,2]', make:() => [1, 2] },
    { label:'{toString:"\\r\\nx"}', make:() => ({ toString:() => '\r\nx' }) },
    { label:'new String("\\nab")', make:() => Object('\nab') },
    { label:'Symbol()', make:() => Symbol('s') },
]

const stringValue = scriptValue.map(s => ({
    label:JSON.stringify(s), make:() => s,
}) as Assigned)

const nonStringValue = gs.oneOf(
    gs.integers({ minValue:-1000, maxValue:1000 })
        .map(n => ({ label:String(n), make:() => n }) as Assigned),
    gs.floats().map(n => ({ label:String(n), make:() => n }) as Assigned),
    gs.sampledFrom<Assigned>([
        { label:'null', make:() => null },
        { label:'undefined', make:() => undefined },
        { label:'true', make:() => true },
        { label:'false', make:() => false },
        { label:'-0', make:() => -0 },
        { label:'10n', make:() => 10n },
    ]),
    gs.sampledFrom(objectValues),
)

/**
 * The documented result of writing `s` to `which`: both setters only
 * normalize line endings (README.md:259).
 */
function setterModel (_which:'value'|'defaultValue', s:string):string {
    return normalizeNewlines(s)
}

async function valueSetterCase (
    tc:hegel.TestCase,
):Promise<void> {
    const which = tc.draw(gs.sampledFrom(['value', 'defaultValue'] as const),
        'which')
    const when = tc.draw(gs.sampledFrom(['after setup', 'before setup']),
        'when')
    const x = tc.draw(gs.oneOf(stringValue, nonStringValue), 'x')
    tc.note(`assigned ${x.label} to ${which} ${when}`)
    let rig:Rig|null = null
    try {
        let earlyError:unknown = null
        rig = makeRig({
            early:when === 'before setup' ?
                el => {
                    try {
                        (el as any)[which] = x.make()
                    } catch (err) {
                        earlyError = err
                    }
                } :
                undefined,
        })
        const { el, tw } = rig
        let twinError:unknown = null
        try {
            (tw as any)[which] = x.make()
        } catch (err) {
            twinError = err
        }
        let elError:unknown = earlyError
        if (when === 'after setup') {
            try {
                (el as any)[which] = x.make()
            } catch (err) {
                elError = err
            }
        }
        assert(!elError === !twinError,
            `${which} = ${x.label} (${when}): textarea ` +
            (twinError ? `threw ${twinError}` : 'did not throw') +
            ', element ' +
            (elError ? `threw ${elError}` : 'did not throw'))
        if (twinError) return

        const coerced = which === 'value' ? tw.value : tw.defaultValue
        const expected = setterModel(which, coerced)
        assertEqual(el[which], expected,
            `${which} after ${which} = ${x.label} (${when})`)
        if (which === 'value') {
            assertEqual(el.textContent, expected, 'textContent')
        } else if (when === 'after setup') {
            // README: setting defaultValue does not change value.
            assertEqual(el.value, '', 'value after defaultValue =')
        } else {
            // Before setup the value follows the default.
            assertEqual(el.value, expected, 'value from early default')
        }
    } finally {
        await dropRig(rig)
    }
}

propertyAsync('value-setter-coercion-and-normalization: value and ' +
    'defaultValue setters agree with a textarea',
async tc => {
    await valueSetterCase(tc)
}, { weight:1 })

// ---------------------------------------------------------------------
// maxlength-never-exceeded-no-split
//
// README: "User input beyond the limit is cut off." AGENTS.md: limitEdit
// cuts the inserted text as a textarea does and never splits a pair.
// Oracle: the textarea twin given the same value, selection and insert,
// and a pure cut model (the inserted text keeps its longest prefix that
// fits and does not end inside a pair).
// ---------------------------------------------------------------------

// Lone halves too: a script can store them, and C16 (sut-analysis) is
// about surrounding text that already splits a pair.
const mlChar = gs.sampledFrom([
    'a', 'b', ' ', '\u{1F600}', '中', 'é', '\n', '\ud83d', '\ude00',
])
const mlValue = gs.arrays(mlChar, { maxSize:8 }).map(p => p.join(''))
const mlInsertUser = gs.arrays(
    gs.sampledFrom(['a', 'b', 'xy', ' ', '\u{1F600}', '中']),
    { minSize:1, maxSize:4 }
).map(p => p.join(''))
const mlInsertScript = gs.arrays(
    gs.sampledFrom(['a', 'b', 'xy', ' ', '\u{1F600}', '中', '\n']),
    { minSize:1, maxSize:4 }
).map(p => p.join(''))

function splitsPair (s:string, i:number):boolean {
    if (i <= 0 || i >= s.length) return false
    const a = s.charCodeAt(i - 1)
    const b = s.charCodeAt(i)
    return a >= 0xd800 && a <= 0xdbff && b >= 0xdc00 && b <= 0xdfff
}

function cutModel (
    v:string,
    s:number,
    e:number,
    ins:string,
    max:number,
):string {
    const room = Math.max(0, max - (v.length - (e - s)))
    let k = Math.min(ins.length, room)
    if (k < ins.length && splitsPair(ins, k)) k--
    return v.slice(0, s) + ins.slice(0, k) + v.slice(e)
}

/** Whether deleting `v[s..e)` makes a pair of two lone halves. */
function joinsHalves (v:string, s:number, e:number):boolean {
    return s < e && splitsPair(v.slice(0, s) + v.slice(e), s)
}

async function maxlengthCase (
    tc:hegel.TestCase,
    values:gs.PrintableGenerator<string>,
):Promise<void> {
    // The value setter normalizes line endings and keeps leading
    // newlines (README.md:259); start from the value the host will hold.
    const raw = tc.draw(values, 'value')
    const v = normalizeNewlines(raw)
    const max = tc.draw(gs.oneOf(
        gs.integers({ minValue:0, maxValue:10 }),
        gs.sampledFrom([v.length, Math.max(0, v.length - 1), v.length + 1])
    ), 'maxlength')
    const { start, end } = drawSel(tc, v)
    const path = tc.draw(gs.sampledFrom(['user', 'script'] as const), 'path')
    const ins = tc.draw(path === 'user' ? mlInsertUser : mlInsertScript,
        'insert')
    const edit = path === 'user' ? userEdit : scriptEdit
    let rig:Rig|null = null
    try {
        rig = makeRig({ attrs:{ maxlength:String(max) } })
        const { el, tw } = rig
        el.value = raw
        tw.value = v
        assertEqual(el.value, v, 'value after the setter')
        el.focus()
        el.setSelectionRange(start, end)
        await task()
        edit('insertText', ins)
        const got = el.value

        tw.focus()
        tw.setSelectionRange(start, end)
        edit('insertText', ins)
        const twin = tw.value

        // Where the deletion joins two lone halves, the textarea does not
        // splice code units, so only the textarea says where the text goes.
        if (!joinsHalves(v, start, end)) {
            assertEqual(twin, cutModel(v, start, end, ins, max),
                'textarea twin vs cut model (test oracle check)')
        }
        assertEqual(got, twin, 'element value vs textarea twin')
        if (v.length <= max) {
            assert(got.length <= max,
                `value length ${got.length} exceeds maxlength ${max}`)
        }
        assert(loneSurrogates(got) <= loneSurrogates(v),
            'the edit left a lone surrogate')
    } finally {
        await dropRig(rig)
    }
}

propertyAsync('maxlength-never-exceeded-no-split: an insert is cut like ' +
    'a textarea and never splits a pair',
async tc => {
    await maxlengthCase(tc, mlValue)
}, { weight:1 })

// ---------------------------------------------------------------------
// undo-redo-restores-value-and-selection
//
// README: undo and redo "restore the selection as well as the value";
// each is a user change that fires one `input`. AGENTS.md: undo restores
// the selection the edit was made with, redo the post-edit caret. With
// `groupTimeout = 0` every edit is its own step, so the model is a plain
// stack of the snapshots the test observed: the value and selection
// after each edit, and the selection read just before it.
// ---------------------------------------------------------------------

interface UndoEntry {
    value:string;
    post:Sel;
    before?:Sel;
}

interface UndoState {
    rig:Rig;
    el:MdArea;
    stack:UndoEntry[];
    cursor:number;
    waits:readonly Wait[];
}

function inputs (rig:Rig):number {
    return count(rig.log.el, 'input')
}

/** Run one edit and record it in the model if it committed. */
function recordEdit (s:UndoState, label:string, act:() => void):void {
    const { el, rig } = s
    const before = selOf(el)
    const prev = el.value
    const n0 = inputs(rig)
    act()
    const fired = inputs(rig) - n0
    assert(fired <= 1, `${label} fired ${fired} input events`)
    if (fired === 0) {
        assertEqual(el.value, prev, `value after ${label} with no input`)
        return
    }
    // Pushing the history's current value adds no step.
    if (el.value === s.stack[s.cursor].value) return
    s.stack[s.cursor].before = before
    s.cursor++
    s.stack.length = s.cursor
    s.stack.push({ value:el.value, post:selOf(el) })
}

const undoMachine:hegel.stateful.StateMachine<UndoState> = {
    rules:{
        setSel:async (tc, s) => {
            const { start, end } = drawSel(tc, s.el.value)
            const w = tc.draw(gs.sampledFrom(s.waits), 'wait')
            s.el.setSelectionRange(start, end)
            await wait(w)
        },
        type:{
            weight:3,
            apply:(tc, s) => {
                const t = tc.draw(typedText, 'text')
                recordEdit(s, `typing ${JSON.stringify(t)}`,
                    () => userEdit('insertText', t))
            }
        },
        deleteKey:(tc, s) => {
            const cmd = tc.draw(gs.sampledFrom(['delete', 'forwardDelete']),
                'command')
            recordEdit(s, cmd, () => userEdit(cmd))
        },
        scriptInsert:(tc, s) => {
            const t = tc.draw(scriptText, 'text')
            recordEdit(s, `execCommand insertText ${JSON.stringify(t)}`,
                () => scriptEdit('insertText', t))
        },
        scriptDelete:(_tc, s) => {
            recordEdit(s, 'execCommand delete', () => scriptEdit('delete'))
        },
        enter:(_tc, s) => {
            recordEdit(s, 'Enter', () => press(s.el, 'Enter'))
        },
        format:(tc, s) => {
            const key = tc.draw(gs.sampledFrom(['b', 'i', 'u', 'k']), 'key')
            recordEdit(s, `Ctrl+${key}`,
                () => press(s.el, key, { ctrlKey:true }))
        },
        undo:{
            weight:3,
            apply:async (tc, s) => {
                const ch = tc.draw(undoChannel, 'channel')
                const { el, rig } = s
                const prev = el.value
                const n0 = inputs(rig)
                undo(el, ch)
                // Events in one task are one history step.
                await task()
                const fired = inputs(rig) - n0
                if (s.cursor === 0) {
                    assertEqual(fired, 0, 'input events of undo with no step')
                    assertEqual(el.value, prev, 'value after undo with no step')
                    return
                }
                s.cursor--
                const want = s.stack[s.cursor]
                assertEqual(fired, 1, `input events of undo (${ch})`)
                assertEqual(el.value, want.value, `value after undo (${ch})`)
                assertEqual(selOf(el), want.before,
                `selection after undo (${ch}): the one held before the edit`)
            }
        },
        redo:{
            weight:2,
            apply:async (tc, s) => {
                const ch = tc.draw(redoChannel, 'channel')
                const { el, rig } = s
                const prev = el.value
                const n0 = inputs(rig)
                redo(el, ch)
                // Events in one task are one history step.
                await task()
                const fired = inputs(rig) - n0
                if (s.cursor >= s.stack.length - 1) {
                    assertEqual(fired, 0, 'input events of redo with no step')
                    assertEqual(el.value, prev, 'value after redo with no step')
                    return
                }
                s.cursor++
                const want = s.stack[s.cursor]
                assertEqual(fired, 1, `input events of redo (${ch})`)
                assertEqual(el.value, want.value, `value after redo (${ch})`)
                assertEqual(selOf(el), want.post,
                `selection after redo (${ch}): the post-edit caret`)
            }
        },
    },
    invariants:{
        valueIsCurrentEntry:{
            alwaysCheck:true,
            check:(_tc, s) => {
                assertEqual(s.el.value, s.stack[s.cursor].value,
                    'value vs the model entry')
            }
        },
    },
}

async function undoCase (
    tc:hegel.TestCase,
    waits:readonly Wait[],
):Promise<void> {
    const initial = tc.draw(scriptValue, 'initial')
    await withGroupTimeout(0, async () => {
        let rig:Rig|null = null
        try {
            rig = makeRig()
            const el = rig.el
            el.value = initial
            el.focus()
            const { start, end } = drawSel(tc, el.value, 'initialSel')
            el.setSelectionRange(start, end)
            await task()
            const state:UndoState = {
                rig,
                el,
                stack:[{ value:el.value, post:{ start:0, end:0 } }],
                cursor:0,
                waits,
            }
            await hegel.stateful.runAsync(tc, undoMachine, state,
                { stepCount:20 })
        } finally {
            await dropRig(rig)
        }
    })
}

propertyAsync('undo-redo-restores-value-and-selection: undo and redo ' +
    'restore value and selection (any wait after caret moves)',
async tc => {
    await undoCase(tc, ['none', 'microtask', 'task', 'frame'])
}, { weight:0.2 })

// ---------------------------------------------------------------------
// form-value-tracks-value-all-paths
//
// README: "FormData and form submission include `value` under `name`";
// `name`: "Without it the element contributes nothing"; `disabled` (or a
// disabled ancestor fieldset): "excluded from FormData". The model is a
// string built from the documented meaning of each op, not from the
// element: typing and page edits splice the text at the selection, the
// setter normalizes, setRangeText follows the textarea twin, reset gives
// the default, undo and redo walk a model history. List Enter and
// formatting are owned by other properties, so their result is taken
// from the element and only the form value is checked against it.
// FormData is read at once and again after a drawn wait.
// ---------------------------------------------------------------------

interface FormState {
    rig:Rig;
    value:string;
    defaultValue:string;
    hist:string[];
    cursor:number;
    /** False after setRangeText, whose place in history is unspecified. */
    histKnown:boolean;
    name:string|null;
    hostDisabled:boolean;
    fsDisabled:boolean;
    values:gs.PrintableGenerator<string>;
}

const formNames = gs.sampledFrom(['body', 'x', ''])

function enabled (s:FormState):boolean {
    return !s.hostDisabled && !s.fsDisabled
}

function pushModel (s:FormState, value:string):void {
    s.value = value
    // AGENTS.md "Undo history module": a push of the current entry's
    // value is not an edit and changes nothing.
    if (value === s.hist[s.cursor]) return
    s.cursor++
    s.hist.length = s.cursor
    s.hist.push(value)
}

function clearModel (s:FormState, value:string):void {
    s.value = value
    s.hist = [value]
    s.cursor = 0
    s.histKnown = true
}

function checkFormData (s:FormState, what:string):void {
    const { form, el } = s.rig
    const entries = [...new FormData(form).entries()]
        .map(([k, v]) => [k, String(v)])
    const named = s.name !== null && s.name !== ''
    // FormData holds scalar value strings: a lone surrogate becomes
    // U+FFFD for any control (the twin shows it).
    const submitted = toWellFormed(s.value)
    assertEqual(entries.filter(([k]) => !k.startsWith('t-')),
        named && enabled(s) ? [[s.name, submitted]] : [],
        `host FormData entries ${what}`)
    assertEqual(entries.filter(([k]) => k.startsWith('t-')),
        named && enabled(s) ? [['t-' + s.name, submitted]] : [],
        `textarea twin FormData entries ${what} (oracle check)`)
    assertEqual(el.value, s.value, `value vs model ${what}`)
}

async function settleForm (
    tc:hegel.TestCase,
    s:FormState,
    label:string,
):Promise<void> {
    if (s.rig.tw.value !== s.value) s.rig.tw.value = s.value
    checkFormData(s, `right after ${label}`)
    const w = tc.draw(gs.sampledFrom<Wait>(['none', 'microtask', 'frame']),
        'then wait')
    await wait(w)
    checkFormData(s, `a ${w} after ${label}`)
}

/**
 * The formats that are pending in the host: `activeFormats()` lists them,
 * and the text around the caret does not have them.
 */
function pendingFormats (
    el:MdArea,
    value:string,
    { start, end }:Sel,
):InlineCommand[] {
    const ofText = activeFormats(value, start, end)
    const pending = el.activeFormats().filter(it => !ofText.includes(it))
    assert(!pending.length || start === end, 'no format pends on a selection')
    const inline = pending.filter((it):it is InlineCommand => {
        return ['bold', 'italic', 'underline', 'code'].includes(it)
    })
    assertEqual(inline, pending, 'only inline formats can be pending')
    return inline
}

/**
 * The value after an insert at a selection. README "Format commands":
 * pending formats go around the inserted text, which a textarea has not.
 */
function insertedValue (
    value:string,
    { start, end }:Sel,
    text:string,
    pending:InlineCommand[],
):string {
    return pending.length ?
        insertPending(value, start, text, pending).value :
        value.slice(0, start) + text + value.slice(end)
}

/** Focus the host and select a range, as a user would before an edit. */
async function selectInHost (tc:hegel.TestCase, s:FormState):Promise<Sel> {
    const sel = drawSel(tc, s.value)
    s.rig.el.focus()
    s.rig.el.setSelectionRange(sel.start, sel.end)
    await task()
    return sel
}

function twinEdit (
    s:FormState,
    base:string,
    sel:Sel,
    edit:(cmd:string, v?:string) => boolean,
    text:string,
):void {
    const tw = s.rig.tw
    tw.value = base
    tw.focus()
    tw.setSelectionRange(sel.start, sel.end)
    edit('insertText', text)
}

const formMachine:hegel.stateful.StateMachine<FormState> = {
    rules:{
        type:{
            weight:3,
            apply:async (tc, s) => {
                tc.assume(enabled(s))
                const t = tc.draw(typedText, 'text')
                const sel = await selectInHost(tc, s)
                const pending = pendingFormats(s.rig.el, s.value, sel)
                const n0 = inputs(s.rig)
                userEdit('insertText', t)
                assertEqual(inputs(s.rig) - n0, 1, 'input events of typing')
                const prev = s.value
                pushModel(s, insertedValue(prev, sel, t, pending))
                twinEdit(s, prev, sel, userEdit, t)
                assertEqual(s.rig.tw.value, insertedValue(prev, sel, t, []),
                    'textarea twin vs model after typing (oracle check)')
                await settleForm(tc, s, `typing ${JSON.stringify(t)}`)
            }
        },
        scriptInsert:{
            weight:2,
            apply:async (tc, s) => {
                tc.assume(enabled(s))
                const t = tc.draw(scriptText, 'text')
                const sel = await selectInHost(tc, s)
                const pending = pendingFormats(s.rig.el, s.value, sel)
                const n0 = inputs(s.rig)
                scriptEdit('insertText', t)
                assertEqual(inputs(s.rig) - n0, 1,
                    'input events of execCommand')
                const prev = s.value
                pushModel(s, insertedValue(prev, sel, t, pending))
                twinEdit(s, prev, sel, scriptEdit, t)
                assertEqual(s.rig.tw.value, insertedValue(prev, sel, t, []),
                    'textarea twin vs model after execCommand (oracle check)')
                await settleForm(tc, s, `execCommand ${JSON.stringify(t)}`)
            }
        },
        setValue:async (tc, s) => {
            const x = tc.draw(s.values, 'value')
            s.rig.el.value = x
            clearModel(s, normalizeNewlines(x))
            await settleForm(tc, s, `value = ${JSON.stringify(x)}`)
        },
        setRangeText:async (tc, s) => {
            const sel = drawSel(tc, s.value)
            const repl = tc.draw(s.values, 'replacement')
            const tw = s.rig.tw
            tw.value = s.value
            tw.setRangeText(repl, sel.start, sel.end)
            s.rig.el.setRangeText(repl, sel.start, sel.end)
            s.value = tw.value
            s.histKnown = false
            await settleForm(tc, s, `setRangeText(${JSON.stringify(repl)}, ` +
                `${sel.start}, ${sel.end})`)
        },
        undo:async (tc, s) => {
            const ch = tc.draw(undoChannel, 'channel')
            const n0 = inputs(s.rig)
            undo(s.rig.el, ch)
            // Events in one task are one history step.
            await task()
            const fired = inputs(s.rig) - n0
            if (!enabled(s)) {
                assertEqual(fired, 0, 'input events of undo while disabled')
            } else if (!s.histKnown) {
                tc.note('undo after setRangeText: value taken from element')
                s.value = s.rig.el.value
            } else if (s.cursor > 0) {
                s.cursor--
                s.value = s.hist[s.cursor]
                assertEqual(fired, 1, 'input events of undo')
            } else {
                assertEqual(fired, 0, 'input events of undo with no step')
            }
            await settleForm(tc, s, `undo (${ch})`)
        },
        redo:async (tc, s) => {
            const ch = tc.draw(redoChannel, 'channel')
            const n0 = inputs(s.rig)
            redo(s.rig.el, ch)
            // Events in one task are one history step.
            await task()
            const fired = inputs(s.rig) - n0
            if (!enabled(s)) {
                assertEqual(fired, 0, 'input events of redo while disabled')
            } else if (!s.histKnown) {
                tc.note('redo after setRangeText: value taken from element')
                s.value = s.rig.el.value
            } else if (s.cursor < s.hist.length - 1) {
                s.cursor++
                s.value = s.hist[s.cursor]
                assertEqual(fired, 1, 'input events of redo')
            } else {
                assertEqual(fired, 0, 'input events of redo with no step')
            }
            await settleForm(tc, s, `redo (${ch})`)
        },
        reset:async (tc, s) => {
            s.rig.form.reset()
            clearModel(s, s.defaultValue)
            await settleForm(tc, s, 'form.reset()')
        },
        listEnter:async (tc, s) => {
            tc.assume(enabled(s))
            await selectInHost(tc, s)
            const n0 = inputs(s.rig)
            press(s.rig.el, 'Enter')
            if (inputs(s.rig) - n0 > 0) pushModel(s, s.rig.el.value)
            await settleForm(tc, s, 'Enter')
        },
        format:async (tc, s) => {
            tc.assume(enabled(s))
            const key = tc.draw(gs.sampledFrom(['b', 'i', 'u', 'k']), 'key')
            await selectInHost(tc, s)
            const n0 = inputs(s.rig)
            press(s.rig.el, key, { ctrlKey:true })
            if (inputs(s.rig) - n0 > 0) pushModel(s, s.rig.el.value)
            await settleForm(tc, s, `Ctrl+${key}`)
        },
        rename:async (tc, s) => {
            const how = tc.draw(gs.sampledFrom(
                ['attribute', 'property', 'remove'] as const), 'how')
            const { el, tw } = s.rig
            if (how === 'remove') {
                el.removeAttribute('name')
                tw.removeAttribute('name')
                s.name = null
            } else {
                const n = tc.draw(formNames, 'name')
                if (how === 'attribute') el.setAttribute('name', n)
                else el.name = n
                tw.name = n === '' ? '' : 't-' + n
                s.name = n
            }
            await settleForm(tc, s, `name change (${how})`)
        },
        toggleDisabled:async (tc, s) => {
            s.hostDisabled = !s.hostDisabled
            s.rig.el.toggleAttribute('disabled', s.hostDisabled)
            s.rig.tw.toggleAttribute('disabled', s.hostDisabled)
            await settleForm(tc, s, `disabled = ${s.hostDisabled}`)
        },
        toggleFieldset:async (tc, s) => {
            s.fsDisabled = !s.fsDisabled
            s.rig.fieldset.disabled = s.fsDisabled
            await settleForm(tc, s, `fieldset disabled = ${s.fsDisabled}`)
        },
    },
}

async function formValueCase (
    tc:hegel.TestCase,
    values:gs.PrintableGenerator<string>,
    defaults:gs.PrintableGenerator<string>,
):Promise<void> {
    const children = tc.draw(defaults, 'children')
    const name = tc.draw(gs.optional(formNames), 'initial name')
    await withGroupTimeout(0, async () => {
        let rig:Rig|null = null
        try {
            const defaultValue = markupDefault(children)
            rig = makeRig({
                attrs:name === null ? {} : { name },
                children,
                twinDefault:defaultValue,
            })
            if (name === '') rig.tw.name = ''
            const state:FormState = {
                rig,
                value:defaultValue,
                defaultValue,
                hist:[defaultValue],
                cursor:0,
                histKnown:true,
                name,
                hostDisabled:false,
                fsDisabled:false,
                values,
            }
            checkFormData(state, 'on setup')
            await hegel.stateful.runAsync(tc, formMachine, state,
                { stepCount:25 })
        } finally {
            await dropRig(rig)
        }
    })
}

propertyAsync('form-value-tracks-value-all-paths: FormData holds the ' +
    'modelled value under name after every write path',
async tc => {
    await formValueCase(tc, scriptValue, scriptValue)
}, { weight:0.1 })

// ---------------------------------------------------------------------
// validity-recomputed-on-every-write-path
//
// AGENTS.md "Constraint validation": validity is recomputed after every
// value change and constraint attribute change, priority customError,
// valueMissing, tooShort, tooLong (one flag). README: `minlength` flags
// a non-empty shorter value; a longer value set by script reports
// `tooLong`; `checkValidity()` is always true while disabled or
// readonly. The length attributes are parsed as a textarea parses them:
// the twin's `minLength` and `maxLength` reflect the same attribute
// strings and are the parse oracle.
// ---------------------------------------------------------------------

interface ValidityModel {
    rig:Rig;
    /** Whether the twin, given the same message, has a custom error. */
    custom:boolean;
    disabled:boolean;
    readonly:boolean;
    /** Undo and redo are in the alphabet. */
}

const lengthAttr = gs.oneOf(
    gs.integers({ minValue:0, maxValue:8 }).map(String),
    gs.sampledFrom(['-1', ' 5', '5x', '+3', 'abc', '', '\t2', '-0', '1e1',
        '3.5', '00', '\n4'])
)

const shortValue = gs.arrays(gs.sampledFrom(['a', 'b', ' ', '\n', '-',
    '\u{1F600}', '中']), { maxSize:10 }).map(p => p.join(''))

function expectedFlags (m:ValidityModel):Record<string, boolean> {
    const { el, tw } = m.rig
    const v = el.value
    const min = tw.minLength
    const max = tw.maxLength
    const flags = {
        customError:false,
        valueMissing:false,
        tooShort:false,
        tooLong:false,
    }
    if (m.custom) flags.customError = true
    else if (el.hasAttribute('required') && v === '') flags.valueMissing = true
    else if (min > 0 && v.length > 0 && v.length < min) flags.tooShort = true
    else if (max >= 0 && v.length > max) flags.tooLong = true
    return flags
}

function checkValidityModel (m:ValidityModel, what:string):void {
    const el = m.rig.el
    if (m.disabled || m.readonly) {
        assert(el.checkValidity(),
            `checkValidity() false while disabled or readonly, ${what}`)
        return
    }
    const want = expectedFlags(m)
    const got = {
        customError:el.validity.customError,
        valueMissing:el.validity.valueMissing,
        tooShort:el.validity.tooShort,
        tooLong:el.validity.tooLong,
    }
    assertEqual(got, want, `validity of ${JSON.stringify(el.value)} with ` +
        `[${[...el.attributes].map(a => `${a.name}=${JSON.stringify(
            a.value)}`).join(' ')}] ${what}`)
    const valid = !Object.values(want).some(Boolean)
    assertEqual(el.validity.valid, valid, `validity.valid ${what}`)
    assertEqual(el.checkValidity(), valid, `checkValidity() ${what}`)
}

/** Read in the task that made the write, as on a textarea. */
function checkAfter (m:ValidityModel, label:string):void {
    checkValidityModel(m, `after ${label}`)
}

function editable (m:ValidityModel):boolean {
    return !m.disabled && !m.readonly
}

const validityMachine:hegel.stateful.StateMachine<ValidityModel> = {
    rules:{
        required:async (_tc, m) => {
            m.rig.el.toggleAttribute('required')
            m.rig.tw.toggleAttribute('required')
            checkAfter(m, 'toggling required')
        },
        lengthAttr:async (tc, m) => {
            const name = tc.draw(gs.sampledFrom(['minlength', 'maxlength']),
                'attribute')
            const v = tc.draw(gs.optional(lengthAttr), 'value')
            for (const node of [m.rig.el, m.rig.tw]) {
                if (v === null) node.removeAttribute(name)
                else node.setAttribute(name, v)
            }
            checkAfter(m, `${name} = ${JSON.stringify(v)}`)
        },
        custom:async (tc, m) => {
            // Any JS value: the twin's DOMString conversion decides
            // whether it sets a custom error (`null` is "null").
            const msg = tc.draw(gs.sampledFrom<unknown>(
                ['', 'bad', ' ', null, undefined, 0]), 'message')
            m.rig.el.setCustomValidity(msg as string)
            m.rig.tw.setCustomValidity(msg as string)
            m.custom = m.rig.tw.validity.customError
            checkAfter(m, `setCustomValidity(${String(msg)})`)
        },
        setValue:{
            weight:2,
            apply:async (tc, m) => {
                const x = tc.draw(shortValue, 'value')
                m.rig.el.value = x
                checkAfter(m, `value = ${JSON.stringify(x)}`)
            }
        },
        type:{
            weight:2,
            apply:async (tc, m) => {
                tc.assume(editable(m))
                const t = tc.draw(typedText, 'text')
                const el = m.rig.el
                const sel = drawSel(tc, el.value)
                el.focus()
                el.setSelectionRange(sel.start, sel.end)
                await task()
                userEdit('insertText', t)
                checkAfter(m, `typing ${JSON.stringify(t)}`)
            }
        },
        deleteKey:async (tc, m) => {
            tc.assume(editable(m))
            const el = m.rig.el
            const sel = drawSel(tc, el.value)
            el.focus()
            el.setSelectionRange(sel.start, sel.end)
            await task()
            userEdit('delete')
            checkAfter(m, 'Backspace')
        },
        undo:{
            weight:2,
            apply:async (tc, m) => {
                // Every channel, locked or not: the oracle recomputes
                // from the value, whatever history did to it.
                const ch = tc.draw(undoChannel, 'channel')
                undo(m.rig.el, ch)
                checkAfter(m, `undo (${ch})`)
            }
        },
        redo:async (tc, m) => {
            const ch = tc.draw(redoChannel, 'channel')
            redo(m.rig.el, ch)
            checkAfter(m, `redo (${ch})`)
        },
        reset:async (_tc, m) => {
            m.rig.form.reset()
            checkAfter(m, 'form.reset()')
        },
        setRangeText:async (tc, m) => {
            const el = m.rig.el
            const sel = drawSel(tc, el.value)
            const repl = tc.draw(shortValue, 'replacement')
            el.setRangeText(repl, sel.start, sel.end)
            checkAfter(m, `setRangeText(${JSON.stringify(repl)})`)
        },
        disabled:async (_tc, m) => {
            m.disabled = !m.disabled
            m.rig.el.toggleAttribute('disabled', m.disabled)
            checkAfter(m, `disabled = ${m.disabled}`)
        },
        readonly:async (_tc, m) => {
            m.readonly = !m.readonly
            m.rig.el.toggleAttribute('readonly', m.readonly)
            checkAfter(m, `readonly = ${m.readonly}`)
        },
    },
}

async function validityCase (tc:hegel.TestCase):Promise<void> {
    const children = tc.draw(shortValue, 'children')
    await withGroupTimeout(0, async () => {
        let rig:Rig|null = null
        try {
            rig = makeRig({ attrs:{ name:'body' }, children })
            const m:ValidityModel = {
                rig,
                custom:false,
                disabled:false,
                readonly:false,
            }
            checkValidityModel(m, 'on setup')
            await hegel.stateful.runAsync(tc, validityMachine, m,
                { stepCount:25 })
        } finally {
            await dropRig(rig)
        }
    })
}

propertyAsync('validity-recomputed-on-every-write-path: validity equals ' +
    'a recomputation after every op',
async tc => {
    await validityCase(tc)
}, { weight:0.3 })

// ---------------------------------------------------------------------
// programmatic-writes-fire-no-events-change-rule
//
// README "Programmatic changes": setting `value`, `setRangeText()` and
// `form.reset()` fire no `input` or `change` event, and script changes
// "behave like the same changes to a <textarea>". Events: `change` fires
// on blur after the user changed the value. The op list runs on the host,
// then is replayed on the textarea twin; per op, the host's `change`
// count must equal the twin's, and script writes fire nothing on either.
// ---------------------------------------------------------------------

type ChangeOp =
    { kind:'focus' } |
    { kind:'blur' } |
    { kind:'setValue'; x:string } |
    { kind:'setRangeText'; repl:string; start:number; end:number } |
    { kind:'reset' } |
    { kind:'type'; text:string; start:number; end:number } |
    { kind:'undo'; target:string }

type ChangeKind = ChangeOp['kind']

const SCRIPT_WRITES:ChangeKind[] = ['setValue', 'setRangeText', 'reset']

function opLabel (op:ChangeOp):string {
    return JSON.stringify(op)
}

/** Events fired on the host by one op. */
interface OpEvents { input:number; change:number }

async function changeRuleCase (tc:hegel.TestCase):Promise<void> {
    const children = tc.draw(shortValue, 'children')
    const steps = tc.draw(gs.integers({ minValue:1, maxValue:12 }), 'steps')
    const kinds:ChangeKind[] = ['focus', 'blur', 'setValue', 'reset', 'type',
        'type', 'undo', 'setRangeText']
    await withGroupTimeout(0, async () => {
        let rig:Rig|null = null
        try {
            rig = makeRig({ attrs:{ name:'body' }, children })
            const { el, tw, log } = rig
            // Start the twin from the host's own default and value: the
            // default read from children is another property's subject.
            tw.defaultValue = el.defaultValue
            tw.value = el.value
            ;(document.activeElement as HTMLElement|null)?.blur?.()
            const ops:ChangeOp[] = []
            const hostEvents:OpEvents[] = []
            const values:string[] = []
            let focused = false
            // Undo steps: each typed edit is one (groupTimeout 0); value
            // and reset clear them; script writes add none (README
            // "Programmatic changes"). Unknown after a write that could
            // make an older entry equal the current value.
            let depth = 0
            let depthKnown = true
            for (let i = 0; i <= steps; i++) {
                // The last op is a blur, so a pending change is seen.
                // Typing and undo are user actions on a focused host.
                const now = focused ?
                    kinds :
                    kinds.filter(k => k !== 'type' && k !== 'undo')
                const kind:ChangeKind = i === steps ?
                    'blur' :
                    tc.draw(gs.sampledFrom(now), `op ${i}`)
                const n0 = count(log.el, 'input')
                const c0 = count(log.el, 'change')
                let op:ChangeOp
                if (kind === 'focus') {
                    op = { kind }
                    el.focus()
                    focused = true
                } else if (kind === 'blur') {
                    op = { kind }
                    el.blur()
                    focused = false
                } else if (kind === 'setValue') {
                    const x = tc.draw(shortValue, `value ${i}`)
                    op = { kind, x }
                    el.value = x
                    depth = 0
                    depthKnown = true
                } else if (kind === 'setRangeText') {
                    const sel = drawSel(tc, el.value, `range ${i}`)
                    const repl = tc.draw(shortValue, `replacement ${i}`)
                    op = { kind, repl, ...sel }
                    el.setRangeText(repl, sel.start, sel.end)
                    if (depth > 0) depthKnown = false
                } else if (kind === 'reset') {
                    op = { kind }
                    rig.form.reset()
                    depth = 0
                    depthKnown = true
                } else if (kind === 'type') {
                    const text = tc.draw(typedText, `text ${i}`)
                    const sel = drawSel(tc, el.value, `sel ${i}`)
                    op = { kind, text, ...sel }
                    const prev = el.value
                    el.setSelectionRange(sel.start, sel.end)
                    await task()
                    userEdit('insertText', text)
                    depth++
                    if (el.value === prev) depthKnown = false
                } else {
                    undo(el, 'ctrl-z')
                    op = { kind, target:el.value }
                }
                const got = {
                    input:count(log.el, 'input') - n0,
                    change:count(log.el, 'change') - c0,
                }
                if (SCRIPT_WRITES.includes(op.kind) || op.kind === 'focus') {
                    assertEqual(got, { input:0, change:0 },
                        `host events for op ${i} ${opLabel(op)}`)
                } else if (op.kind === 'type') {
                    assertEqual(got, { input:1, change:0 },
                        `host events for op ${i} ${opLabel(op)}`)
                } else if (op.kind === 'undo' && depthKnown) {
                    assertEqual(got, { input:depth > 0 ? 1 : 0, change:0 },
                        `host events for op ${i} ${opLabel(op)} with ` +
                        `${depth} undo steps`)
                    depth = Math.max(0, depth - 1)
                } else if (op.kind === 'undo') {
                    assert(got.input <= 1 && got.change === 0,
                        `host events for op ${i} ${opLabel(op)}: ` +
                        JSON.stringify(got))
                    depth = Math.max(0, depth - 1)
                }
                ops.push(op)
                hostEvents.push(got)
                values.push(el.value)
            }

            // Replay on the textarea twin, the oracle for `change`.
            const twinChanges:number[] = []
            for (let i = 0; i < ops.length; i++) {
                const op = ops[i]
                const c0 = count(log.tw, 'change')
                const n0 = count(log.tw, 'input')
                if (op.kind === 'focus') {
                    tw.focus()
                } else if (op.kind === 'blur') {
                    tw.blur()
                } else if (op.kind === 'setValue') {
                    tw.value = normalizeNewlines(op.x)
                } else if (op.kind === 'setRangeText') {
                    tw.setRangeText(op.repl, op.start, op.end)
                } else if (op.kind === 'reset') {
                    rig.form.reset()
                } else if (op.kind === 'type') {
                    tw.setSelectionRange(op.start, op.end)
                    userEdit('insertText', op.text)
                } else if (tw.value !== op.target) {
                    // A user edit that lands on the host's undo result.
                    tw.select()
                    if (op.target === '') userEdit('delete')
                    else userEdit('insertText', op.target)
                }
                assertEqual(tw.value, values[i],
                    `textarea twin value after op ${i} ${opLabel(op)} ` +
                    '(value parity)')
                if (SCRIPT_WRITES.includes(op.kind)) {
                    assertEqual(count(log.tw, 'input') - n0, 0,
                        'textarea twin input events for a script write')
                }
                twinChanges.push(count(log.tw, 'change') - c0)
            }
            assertEqual(hostEvents.map(e => e.change), twinChanges,
                'change events per op, host vs textarea twin, for ' +
                JSON.stringify(ops.map(op => op.kind)))
        } finally {
            await dropRig(rig)
        }
    })
}

propertyAsync('programmatic-writes-fire-no-events-change-rule: script ' +
    'writes fire nothing; change events match a textarea',
async tc => {
    await changeRuleCase(tc)
}, { weight:0.3 })

// ---------------------------------------------------------------------
// form-reset-restore-default-semantics
//
// README: `defaultValue` is "the value restored by form.reset()", set
// from the children on upgrade, and setting it "does not change value";
// reset "restores defaultValue". AGENTS.md: reset and restore go through
// `applyPreview()`, clear history and resync the form value, validity
// and the `empty` state; the line-end `<br>` stays last. Restore puts
// back the saved string with a leading newline kept (ticket 862a66f).
// Restore is driven through the prototype `formStateRestoreCallback`.
// ---------------------------------------------------------------------

interface ResetState {
    rig:Rig;
    defaultValue:string;
    values:gs.PrintableGenerator<string>;
}

function checkSynced (s:ResetState, what:string):void {
    const { el, form } = s.rig
    const v = el.value
    assertEqual(new FormData(form).getAll('body'), [toWellFormed(v)],
        `FormData ${what}`)
    assertEqual(el.validity.valueMissing, v === '',
        `valueMissing of required host ${what}`)
    assertEqual(el.matches(':state(empty)'), v === '',
        `:state(empty) ${what}`)
    assert(el.lastChild instanceof HTMLBRElement,
        `line-end <br> is not the last child ${what}`)
}

/** After reset or restore: undo and redo have nothing to do. */
function checkHistoryCleared (s:ResetState, what:string):void {
    const { rig } = s
    const el = rig.el
    const v = el.value
    const n0 = inputs(rig)
    undo(el, 'ctrl-z')
    assertEqual(el.value, v, `value after undo ${what}`)
    redo(el, 'ctrl-y')
    assertEqual(el.value, v, `value after redo ${what}`)
    assertEqual(inputs(rig) - n0, 0, `input events of undo/redo ${what}`)
}

const resetMachine:hegel.stateful.StateMachine<ResetState> = {
    rules:{
        type:{
            weight:2,
            apply:async (tc, s) => {
                const el = s.rig.el
                const t = tc.draw(typedText, 'text')
                const sel = drawSel(tc, el.value)
                el.focus()
                el.setSelectionRange(sel.start, sel.end)
                await task()
                userEdit('insertText', t)
            }
        },
        scriptInsert:async (tc, s) => {
            const el = s.rig.el
            const t = tc.draw(scriptText, 'text')
            const sel = drawSel(tc, el.value)
            el.focus()
            el.setSelectionRange(sel.start, sel.end)
            scriptEdit('insertText', t)
        },
        setValue:(tc, s) => {
            s.rig.el.value = tc.draw(s.values, 'value')
        },
        setDefault:(tc, s) => {
            const x = tc.draw(s.values, 'defaultValue')
            const el = s.rig.el
            const before = el.value
            el.defaultValue = x
            // The setter keeps leading newlines (README.md:259).
            // Textarea parity.
            s.defaultValue = normalizeNewlines(x)
            s.rig.tw.defaultValue = x
            assertEqual(el.defaultValue, s.defaultValue, 'defaultValue')
            assertEqual(el.value, before, 'value after defaultValue =')
        },
        focusToggle:(_tc, s) => {
            const el = s.rig.el
            if (document.activeElement === el) el.blur()
            else el.focus()
        },
        undo:(tc, s) => {
            undo(s.rig.el, tc.draw(undoChannel, 'channel'))
        },
        reset:{
            weight:2,
            apply:(_tc, s) => {
                const { form, el, tw } = s.rig
                form.reset()
                assertEqual(el.value, s.defaultValue,
                    'value after form.reset()')
                assertEqual(tw.value, el.value,
                    'textarea twin value after form.reset()')
                checkSynced(s, 'after form.reset()')
                checkHistoryCleared(s, 'after form.reset()')
            }
        },
        restore:{
            weight:2,
            apply:(tc, s) => {
                const state = tc.draw(s.values, 'state')
                const el = s.rig.el
                el.formStateRestoreCallback(state, 'restore')
                assertEqual(el.value, normalizeNewlines(state),
                `value after restore(${JSON.stringify(state)})`)
                checkSynced(s, 'after restore')
                checkHistoryCleared(s, 'after restore')
            }
        },
    },
}

async function resetCase (
    tc:hegel.TestCase,
    values:gs.PrintableGenerator<string>,
    defaults:gs.PrintableGenerator<string>,
):Promise<void> {
    const children = tc.draw(defaults, 'children')
    await withGroupTimeout(0, async () => {
        let rig:Rig|null = null
        try {
            // README "Default value": text content read on upgrade drops
            // one leading newline, as a textarea's markup does.
            rig = makeRig({
                attrs:{ name:'body', required:'' },
                children,
                twinDefault:children.replace(/^(\r\n|\r|\n)/, ''),
            })
            const s:ResetState = {
                rig,
                defaultValue:markupDefault(children),
                values,
            }
            assertEqual(rig.el.defaultValue, s.defaultValue,
                'defaultValue from children')
            assertEqual(rig.el.value, s.defaultValue, 'value from children')
            await hegel.stateful.runAsync(tc, resetMachine, s,
                { stepCount:20 })
        } finally {
            await dropRig(rig)
        }
    })
}

propertyAsync('form-reset-restore-default-semantics: reset and restore ' +
    'give the documented value, clear history and resync',
async tc => {
    await resetCase(tc, scriptValue, scriptValue)
}, { weight:0.15 })

// ---------------------------------------------------------------------
// reentrant-page-input-listener-edits
//
// A page `input` listener that edits the host (an autocorrect turning
// `--` into an em dash) must leave the host as consistent as a textarea
// with the same listener: FormData holds the value, and the value
// matches the twin after the same user edit. README: the element's
// `input` is a plain `Event`, never an `InputEvent`, so the page must
// never see one from the host.
// ---------------------------------------------------------------------

type ListenerKind = 'execCommand'|'value'|'setRangeText'

interface ReentrantState {
    rig:Rig;
    kind:ListenerKind;
    /** InputEvent objects the page's listener saw on the host. */
    leaked:number;
    /** Whether Ctrl+B at a caret can have made bold pending. */
    canPend:boolean;
}

const DASH = '\u2014'

// True while a native edit of the harness runs. A host fires `input`
// inside it, where Chromium refuses the listener's own `execCommand` as
// recursive and logs a warning, which tapout cannot take. The listener
// skips the call Chromium would refuse, there and on a native
// `InputEvent` (a leak, counted in `leaked`), also sent from a command.
let inNativeEdit = false

function autocorrect (
    kind:ListenerKind,
    target:MdArea|HTMLTextAreaElement,
    refused = inNativeEdit,
):void {
    const v = target.value
    const i = v.indexOf('--')
    if (i < 0) return
    if (kind === 'execCommand') {
        target.setSelectionRange(i, i + 2)
        if (!refused) document.execCommand('insertText', false, DASH)
    } else if (kind === 'value') {
        target.value = v.slice(0, i) + DASH + v.slice(i + 2)
    } else {
        target.setRangeText(DASH, i, i + 2, 'end')
    }
}

function checkReentrant (s:ReentrantState, what:string):void {
    const { el, form } = s.rig
    assertEqual(new FormData(form).get('body'), toWellFormed(el.value),
        `FormData vs value ${what}`)
    assertEqual(s.leaked, 0, `InputEvent objects the page saw ${what}`)
}

async function settleReentrant (
    tc:hegel.TestCase,
    s:ReentrantState,
    label:string,
):Promise<void> {
    checkReentrant(s, `right after ${label}`)
    const w = tc.draw(gs.sampledFrom<Wait>(['none', 'frame']), 'then wait')
    await wait(w)
    checkReentrant(s, `a ${w} after ${label}`)
}

const dashText = gs.arrays(gs.sampledFrom(['-', '-', '-', 'a', ' ', 'b']),
    { minSize:1, maxSize:3 }).map(p => p.join(''))

/** The same edit on host and twin; their values must agree. */
async function twinUserEdit (
    tc:hegel.TestCase,
    s:ReentrantState,
    edit:(cmd:string, v?:string) => boolean,
    text:string,
):Promise<void> {
    const { el, tw } = s.rig
    const before = el.value
    const sel = drawSel(tc, before)
    el.focus()
    el.setSelectionRange(sel.start, sel.end)
    await task()
    const pending = pendingFormats(el, before, sel)
    assertEqual(pending, pending.length ? ['bold'] : [], 'pending formats')
    assert(!pending.length || s.canPend, 'only Ctrl+B makes bold pending')
    // Text of only whitespace leaves it pending.
    if (text.trim()) s.canPend = false
    inNativeEdit = edit === userEdit
    try {
        edit('insertText', text)
    } finally {
        inNativeEdit = false
    }
    // In this harness both edits are `execCommand` calls. A textarea
    // fires `input` inside the command, where Chromium refuses the
    // listener's own `execCommand` as recursive; a real keystroke is no
    // command. So the twin is an oracle for the other listeners only.
    if (s.kind === 'execCommand') return
    let { start, end } = sel
    let typed = text
    if (pending.length) {
        // The twin gets the same value by an insert of what differs.
        const want = insertPending(before, start, text, pending).value
        const added = want.length - before.length
        start = 0
        while (start < before.length && before[start] === want[start]) {
            start++
        }
        end = before.length
        while (end > start && before[end - 1] === want[end - 1 + added]) {
            end--
        }
        typed = want.slice(start, end + added)
    }
    tw.value = before
    tw.focus()
    tw.setSelectionRange(start, end)
    edit('insertText', typed)
    assertEqual(el.value, tw.value,
        'value vs textarea twin with the same listener after inserting ' +
        `${JSON.stringify(text)} at ${sel.start}..${sel.end} into ` +
        JSON.stringify(before))
}

const reentrantMachine:hegel.stateful.StateMachine<ReentrantState> = {
    rules:{
        type:{
            weight:4,
            apply:async (tc, s) => {
                const t = tc.draw(dashText, 'text')
                await twinUserEdit(tc, s, userEdit, t)
                await settleReentrant(tc, s, `typing ${JSON.stringify(t)}`)
            }
        },
        scriptInsert:{
            weight:2,
            apply:async (tc, s) => {
                const t = tc.draw(dashText, 'text')
                await twinUserEdit(tc, s, scriptEdit, t)
                await settleReentrant(tc, s, `execCommand ${JSON.stringify(t)}`)
            }
        },
        undo:{
            weight:2,
            apply:async (tc, s) => {
                s.rig.el.focus()
                undo(s.rig.el, tc.draw(undoChannel, 'channel'))
                await settleReentrant(tc, s, 'undo')
            }
        },
        redo:async (tc, s) => {
            s.rig.el.focus()
            redo(s.rig.el, tc.draw(redoChannel, 'channel'))
            await settleReentrant(tc, s, 'redo')
        },
        listEnter:async (tc, s) => {
            const el = s.rig.el
            const sel = drawSel(tc, el.value)
            el.focus()
            el.setSelectionRange(sel.start, sel.end)
            await task()
            press(el, 'Enter')
            await settleReentrant(tc, s, 'Enter')
        },
        bold:async (tc, s) => {
            const el = s.rig.el
            const sel = drawSel(tc, el.value)
            el.focus()
            el.setSelectionRange(sel.start, sel.end)
            await task()
            press(el, 'b', { ctrlKey:true })
            if (sel.start === sel.end) s.canPend = true
            await settleReentrant(tc, s, 'Ctrl+B')
        },
    },
}

async function reentrantCase (
    tc:hegel.TestCase,
    kinds:ListenerKind[] = ['execCommand', 'value', 'setRangeText'],
):Promise<void> {
    const kind = tc.draw(gs.sampledFrom(kinds), 'listener')
    const children = tc.draw(gs.sampledFrom(['', '- a', 'a-']), 'children')
    await withGroupTimeout(0, async () => {
        let rig:Rig|null = null
        try {
            rig = makeRig({
                attrs:{ name:'body' },
                children,
                twinDefault:children,
            })
            const s:ReentrantState = { rig, kind, leaked:0, canPend:false }
            const { el, tw } = rig
            el.addEventListener('input', e => {
                if (e instanceof InputEvent) s.leaked++
                autocorrect(kind, el,
                    inNativeEdit || e instanceof InputEvent)
            })
            tw.addEventListener('input', () => autocorrect(kind, tw))
            await hegel.stateful.runAsync(tc, reentrantMachine, s,
                { stepCount:15 })
        } finally {
            await dropRig(rig)
        }
    })
}

propertyAsync('reentrant-page-input-listener-edits: a listener that ' +
    'edits the host leaves it consistent, like a textarea',
async tc => {
    await reentrantCase(tc)
}, { weight:0.15 })

