/**
 * combined-machine-consistent: one async Hegel state machine over 1-3
 * hosts, the union of the browser properties' op alphabets, and one
 * shared checker, `consistent(el)`, run on every host after every op.
 * Spec: antithesis/scratchbook/properties/combined-machine-consistent.md
 * and antithesis/scratchbook/discovery/gapfill-machine-anchors.md.
 *
 * Browser only. Run alone with
 *   node test/hegel/build-browser.mjs test/hegel/machine.entry.ts |
 *       npx tapout -t 3600000
 *
 * Each host has an independent model `HostModel` driven by the op's own
 * parameters (range, text, attributes); no check reads a private field.
 * Checks (ids as in the spec):
 *
 *   sync, after every op: 1 value, 2 form, 3 validity, 4 empty,
 *     5 inputs, 7 maxlength, 8 isolation (1-4 on every host, not only
 *     the one the op touched), 13 composingWrite (frames that wrote a
 *     host while its model was composing), error (an error reported to
 *     `window` from a listener or a frame), 15 pending (the pending
 *     formats of the model are active)
 *   settled (sampled; a microtask plus two frames, no open composition):
 *     1 again (a re-style keeps the value), 9 lineEnd, 10 markup,
 *     11 editable, 12 setup (selectionchange listeners and test
 *     highlighter subscribers), no `input` from a re-style
 *   run end: 14 vacuity (markup check ran on at least half of the
 *     settled checkpoints; every op kind ran)
 *
 * Strict mode only: `UndoHistory.groupTimeout = 0`, so every commit is
 * its own undo step and the history model is an array and a cursor.
 * (The spec's loose mode, a real clock, is the Antithesis leg.)
 *
 * Hegel reruns the body while shrinking: every case creates its own
 * hosts and forms with unique ids and restores every global it patches
 * (`requestAnimationFrame`, `EventTarget.prototype.addEventListener`,
 * `UndoHistory.groupTimeout`, the highlighter, `Prism.languages.hm`) in
 * a `finally`.
 */
import * as hegel from '@hegeldev/hegel'
import * as gs from '@hegeldev/hegel/generators'
import { test } from '@substrate-system/tapzero'
import 'microtags/render-support'
import {
    useHighlighter,
    type Highlighter,
    type MarkdownAreaElement,
} from '../../src/index.js'
import { renderPreview, escapeHtml } from '../../src/live-preview.js'
import { tokenizeNested, type Token } from '../../src/tokenizer.js'
import { serializeNodes } from '../../src/serialize.js'
import { UndoHistory } from '../../src/history.js'
import {
    formatFor,
    insertPending,
    type FormatCommand,
    type InlineCommand,
} from '../../src/format.js'
import { prism } from '../../src/prism.js'
import { Lexer } from 'marked'
import { BASE_CASES } from './_property.js'
import { markdown, markdownLF, inlineText } from './_generators.js'
import {
    listsOf, itemPrefix, countItems, type ListItemInfo,
} from './_lists.js'
import stylesheet from '../../src/index.css'

type TC = hegel.TestCase
type Host = MarkdownAreaElement&{
    formStateRestoreCallback(state:unknown, mode:string):void;
}

/**
 * Knobs for a scratch run (set on `globalThis` before this module
 * loads): `hegelMachineCases` (test cases per test), `hegelMachineSteps`
 * (steps per case), `hegelMachineOnly` ('on' or 'off': one test only).
 */
const knobs = globalThis as {
    hegelMachineCases?:number;
    hegelMachineSteps?:number;
}

/** Test cases per test: BASE_CASES (1000) x WEIGHT. */
const WEIGHT = 0.3
const STEPS = knobs.hegelMachineSteps ?? 60

// -- Captured before any host exists -----------------------------------

// `src/script-edit.ts` wraps `Document.prototype.execCommand` at the
// first setup. Taken now, the original runs a command as a plain browser
// edit with a native `input` event, as a keystroke does (AGENTS.md).
const nativeExec = Document.prototype.execCommand
const NATIVE_CAPTURED = /\[native code\]/.test(
    Function.prototype.toString.call(nativeExec)
)
const rawRaf = window.requestAnimationFrame
const rawRafBound = rawRaf.bind(window)

function userEdit (command:string, value?:string):boolean {
    if (!NATIVE_CAPTURED) throw new Error('userEdit taken after the wrapper')
    return nativeExec.call(document, command, false, value)
}

function scriptEdit (command:string, value?:string):boolean {
    return document.execCommand(command, false, value)
}

// -- Waits ---------------------------------------------------------------

const micro = ():Promise<void> => Promise.resolve()
const task = ():Promise<void> => new Promise(r => setTimeout(r, 0))
const frame = ():Promise<void> =>
    new Promise(r => rawRafBound(() => r()))

/**
 * A microtask checkpoint (teardown, observers, loader settles) and two
 * frames: a re-style queued in the first frame has run by the second.
 */
async function settle ():Promise<void> {
    for (let i = 0; i < 4; i++) await micro()
    await frame()
    await frame()
}

// -- Strings ---------------------------------------------------------------

/** `String.prototype.isWellFormed`, which the lib setting lacks. */
function wellFormed (s:string):boolean {
    return (s as string&{ isWellFormed:() => boolean }).isWellFormed()
}

/** `String.prototype.toWellFormed`, which the lib setting lacks. */
function toWellFormed (s:string):string {
    return (s as string&{ toWellFormed:() => string }).toWellFormed()
}

/**
 * README "Properties" (line 259): "The `value` and `defaultValue`
 * setters normalize line endings and keep leading newlines." Only the
 * default read from markup drops one (README line 173), and the machine
 * never writes markup children.
 */
function normalizeNewlines (v:string):string {
    return v.replace(/\r\n?/g, '\n')
}

function splice (s:string, i:number, j:number, ins:string):string {
    return s.slice(0, i) + ins + s.slice(j)
}

function splitsPair (s:string, i:number):boolean {
    if (i <= 0 || i >= s.length) return false
    const a = s.charCodeAt(i - 1)
    const b = s.charCodeAt(i)
    return a >= 0xd800 && a <= 0xdbff && b >= 0xdc00 && b <= 0xdfff
}

/**
 * HTML "rules for parsing non-negative integers", written from the
 * spec: skip ASCII whitespace, optional sign, digits. Invalid or
 * negative is -1 (no limit).
 */
function parseNonNegative (attr:string|null):number {
    if (attr === null) return -1
    const m = /^[\t\n\f\r ]*([+-]?)(\d+)/.exec(attr)
    if (!m) return -1
    const n = Number(m[2])
    if (m[1] === '-' && n !== 0) return -1
    return n
}

const graphemes = new Intl.Segmenter(undefined, { granularity:'grapheme' })

/** Grapheme boundaries of `s`, including 0 and `s.length`. */
function boundaries (s:string):number[] {
    const out:number[] = []
    for (const { index } of graphemes.segment(s)) out.push(index)
    out.push(s.length)
    return out
}

/** The text the HTML parser makes of `html` (independent of patch.ts). */
function htmlText (html:string):string {
    const t = document.createElement('template')
    t.innerHTML = html
    return t.content.textContent ?? ''
}

/**
 * Whether the full render keeps the text of `v` under the highlighter
 * installed now.
 */
function preserved (v:string):boolean {
    return htmlText(renderPreview(v)) === v
}

// -- Generators ------------------------------------------------------------

/** A document with a fenced block in the machine's own Prism language. */
const fencedDoc = gs.tuples(
    markdownLF,
    gs.sampledFrom(['hm', 'hm x', 'js', '']),
    gs.arrays(inlineText, { maxSize:3 }),
    gs.booleans(),
    markdownLF,
).map(([before, lang, code, closed, after]) => {
    const fence = '```' + lang + '\n' + code.join('\n') +
        (closed ? '\n```\n\n' : '\n')
    return (before ? before + '\n\n' : '') + fence + after
})

/** A short value that is mostly one link, so that Ctrl/Cmd+K is in it. */
const linkDoc = gs.tuples(
    gs.sampledFrom(['', 'a ', '- ', '> ', '**']),
    gs.sampledFrom([
        '[text](url)', '[a **b**](u "t")', '[](u)', '[![i](p)](u)',
        '[a\\]b](u)', '[``](u``)', '[a\n> b](u)', '[ref][x]', '[[x]]',
    ]),
    gs.sampledFrom(['', ' z', '**', '\n\n[x]: u']),
).map(parts => parts.join(''))

const valueGen = gs.oneOf(markdown, fencedDoc, linkDoc)

const TYPED = [
    'a', 'x', ' ', '*', '_', '#', '-', '>', '`', '1', '.', '[', ']',
    '(', ')', '!', '\\', '<', '&', '\u{1F600}', 'é', ' ', '\t',
    '~', '|', ':',
] as const

/** What one `insertText` keystroke (or IME commit) types. */
const typedGen = gs.oneOf(
    gs.sampledFrom([...TYPED]),
    inlineText.filter(t => t.length > 0)
)

const pasteLine = gs.oneOf(
    inlineText,
    gs.sampledFrom(['', '- ', '1. ', '> ', '```hm', '```', '- [ ] ']),
)

/**
 * A page's paste: lines each followed by LF (sometimes CRLF, CR or
 * nothing, so a paste can end inside a line).
 */
const pasteGen = gs.arrays(
    gs.tuples(pasteLine,
        gs.sampledFrom(['\n', '\n', '\n', '', '\r\n', '\r'])),
    { maxSize:4 }
).map(parts => parts.map(([l, nl]) => l + nl).join(''))

const MINLENGTHS = ['0', '2', '5', 'abc', ' 3', '-1', '+4'] as const
const MAXLENGTHS = ['0', '1', '3', '8', '20', '40', '-1', 'x', ' +6'] as const

// -- Highlighters ----------------------------------------------------------

interface TestHighlighter extends Highlighter {
    live:Set<() => void>;
    notify():void;
}

/** Output in exactly the serializer's format, so markup can be compared. */
function testHighlighter ():TestHighlighter {
    const live = new Set<() => void>()
    return {
        live,
        highlight:(code:string) =>
            `<span class="md-hl">${escapeHtml(code)}</span>`,
        subscribe (listener) {
            // One entry per subscription, even for the same listener.
            const entry = () => listener()
            live.add(entry)
            return () => { live.delete(entry) }
        },
        notify () {
            for (const entry of [...live]) entry()
        },
    }
}

type Encoding = 'escaped'|'named'|'decimal'|'hex'|'wrapped'

const ENCODINGS:Encoding[] = ['escaped', 'named', 'decimal', 'hex', 'wrapped']

const NAMED:Record<string, string> = {
    '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', ' ':'&nbsp;',
}

/**
 * A contract-conforming adversarial highlighter (ADR-021): the text of
 * its output equals the code, but it uses named, decimal and hex
 * entities and attributes holding `>`.
 */
function adversarialHighlighter (allowed:Encoding[]):Highlighter {
    return {
        highlight (code:string):string {
            let out = ''
            let n = 0
            for (const ch of code) {
                const cp = ch.codePointAt(0) ?? 0
                // The HTML parser maps a numeric reference to NUL, a C1
                // control (windows-1252: `&#x97;` is an em dash) or a
                // surrogate to another character, so those are escaped.
                const numericOk = cp !== 0 && !(cp >= 0x80 && cp <= 0x9f) &&
                    !(cp >= 0xd800 && cp <= 0xdfff)
                let enc = allowed[n++ % allowed.length]
                if (!numericOk && (enc === 'decimal' || enc === 'hex')) {
                    enc = 'escaped'
                }
                if (enc === 'decimal') out += `&#${cp};`
                else if (enc === 'hex') out += `&#x${cp.toString(16)};`
                else if (enc === 'named') out += NAMED[ch] ?? escapeHtml(ch)
                else if (enc === 'wrapped') {
                    out += '<span class="t" data-x="a>b">' +
                        escapeHtml(ch) + '</span>'
                } else out += escapeHtml(ch)
            }
            return out
        },
    }
}

interface PrismGlobal {
    languages:Record<string, unknown>;
}

function prismGlobal ():PrismGlobal {
    return (globalThis as unknown as { Prism:PrismGlobal }).Prism
}

/** A grammar load the machine settles itself. */
interface PendingLoad {
    settled:boolean;
    resolve():void;
    reject():void;
}

// -- Machine state ---------------------------------------------------------

type Parent = 'fieldset'|'formA'|'formB'|'none'
const PARENTS:Parent[] = ['fieldset', 'formA', 'formB', 'none']

type HlKind = 'none'|'test'|'adv'|'prism'

interface HostModel {
    i:number;
    el:Host;
    /** The host's unique form name (when the `name` attribute is set). */
    name:string;
    /** Records child writes, read inside wrapped frames (check 13). */
    obs:MutationObserver;
    /** Re-dispatched `input` events seen on the host. */
    inputs:number;

    value:string;
    defaultValue:string;
    /** Strict history: committed values since the last clear. */
    hist:string[];
    cursor:number;
    customError:string;

    named:boolean;
    required:boolean;
    minlength:string|null;
    maxlength:string|null;
    readonly:boolean;
    disabledAttr:boolean;
    /** The page wrote or removed `tabindex`: it is the page's now. */
    tabTouched:boolean;
    authorTab:string|null;

    parent:Parent;
    connected:boolean;
    /** Only a focused, editable host has one. */
    composing:boolean;
    /** The open composition has edits that are not in `hist` yet. */
    composeDirty:boolean;
    /** The value the open composition started on. */
    composeFrom:string;
    /** Where it started, if formats were pending there. */
    composeAt:number|null;
    /** The formats that are pending, and the bare caret they are at. */
    pending:{ at:number; formats:InlineCommand[] }|null;
}

interface Op {
    kind:string;
    host:number;
    /** Expected re-dispatched `input` events per host. */
    expect:number[];
    /** Seen during the op, per host. */
    delta:number[];
    /** A user-path edit on `host` (check 7). */
    userPath:boolean;
    overBefore:boolean;
}

interface MState {
    tc:TC;
    hosts:HostModel[];
    formA:HTMLFormElement;
    formB:HTMLFormElement;
    fieldset:HTMLFieldSetElement;
    loose:HTMLDivElement;
    /** A textarea twin for script edits that split a cluster. */
    twin:HTMLTextAreaElement;
    fieldsetDisabled:boolean;
    hl:HlKind;
    adv:Encoding[];
    test:TestHighlighter|null;
    /** Test highlighter subscribers that are not this case's hosts. */
    testBase:number;
    loads:PendingLoad[];
    op:Op;
    before:number[];
    /** Hosts a frame rewrote during a composition. */
    frameWrites:number[];
    selection:Set<unknown>;
    /**
     * Errors reported to `window` (thrown in an event listener or a
     * frame), cancelled so the runner does not count them as page
     * errors; each one is a violation.
     */
    errors:string[];
}

/** Run-level counters for check 14, reset by each test. */
const RUN = {
    settled:0,
    markup:0,
    ops:new Set<string>(),
}

interface Violation {
    check:string;
    host:number;
    msg:string;
}

class MachineViolation extends Error {}

// -- Model helpers ---------------------------------------------------------

function disabledEff (S:MState, h:HostModel):boolean {
    return h.disabledAttr || (h.parent === 'fieldset' && S.fieldsetDisabled)
}

function editable (S:MState, h:HostModel):boolean {
    return h.connected && !disabledEff(S, h) && !h.readonly
}

function maxOf (h:HostModel):number {
    return parseNonNegative(h.maxlength)
}

function formOf (S:MState, h:HostModel):HTMLFormElement|null {
    if (h.parent === 'fieldset' || h.parent === 'formA') return S.formA
    if (h.parent === 'formB') return S.formB
    return null
}

function parentEl (S:MState, p:Parent):Element {
    if (p === 'fieldset') return S.fieldset
    if (p === 'formA') return S.formA
    if (p === 'formB') return S.formB
    return S.loose
}

function clearHist (h:HostModel, v:string):void {
    h.value = v
    h.hist = [v]
    h.cursor = 0
    h.pending = null
}

/**
 * A commit that pushes an undo step (strict mode: never grouped). The
 * commits of a composition are one step, pushed at its end, and keep the
 * pending formats at `caret`, where the edit leaves it.
 */
function commit (h:HostModel, next:string, caret?:number):void {
    h.value = next
    if (!h.composing) {
        h.pending = null
        pushStep(h, next)
        return
    }
    h.composeDirty = true
    if (!h.pending) return
    const at = boundaries(next).find(it => it >= (caret ?? Infinity))
    h.pending = at === undefined ? null : { ...h.pending, at }
}

/**
 * The end of a composition, also one that is abandoned. README "Format
 * commands": its text takes the pending formats up now, with one more
 * `input`.
 */
function endCompose (S:MState, h:HostModel):void {
    if (!h.composing) return
    h.composing = false
    const { pending, value, composeFrom:from, composeAt:at } = h
    if (pending && value === from) {
        if (pending.at !== at) h.pending = null
    } else if (pending) {
        h.pending = null
        const length = value.length - from.length
        const text = value.slice(at!, at! + length)
        if (length > 0 && value === splice(from, at!, at!, text)) {
            const taken = takenUp(h, from, at!, text, pending.formats)
            if (taken && taken.value !== value) {
                S.op.expect[h.i]++
                h.value = taken.value
            }
            h.pending = taken?.pending ?? null
        }
    }
    if (!h.composeDirty) return
    h.composeDirty = false
    pushStep(h, h.value)
}

/** README: a change of the selection drops the pending formats. */
function moveTo (h:HostModel, s:number, e:number):void {
    if (s !== e || h.pending?.at !== s) h.pending = null
}

/**
 * README "Format commands": the value once `text`, inserted at `at`, has
 * taken `formats` up, and the ones still pending. Null where the text goes
 * in plain and ends them: a line break, or no room for the markers. The
 * value is that of the pure function, which `test/format.ts` checks.
 */
function takenUp (
    h:HostModel,
    from:string,
    at:number,
    text:string,
    formats:InlineCommand[],
):Pick<HostModel, 'value'|'pending'>|null {
    if (!text || text.includes('\n')) return null
    const { value, selEnd, pending } = insertPending(from, at, text, formats)
    const max = maxOf(h)
    if (max >= 0 && value.length > max) return null
    return {
        value,
        pending:pending.length ? { at:selEnd, formats:pending } : null,
    }
}

function pushStep (h:HostModel, next:string):void {
    // Contract: pushing the history's current value adds no step. That
    // value is not `h.value` after `setRangeText()`, which pushes none.
    if (next !== h.hist[h.cursor]) {
        h.hist.length = h.cursor + 1
        h.hist.push(next)
        h.cursor++
    }
}

/**
 * The textarea rule for a user-path edit that replaces `[s,e)` with `t`
 * (typing, `insertLineBreak`, delete, a wrapped `execCommand`): the
 * inserted text is cut to the room left by maxlength, never splitting a
 * pair. An edit is a commit with one `input`; text cut to nothing at a
 * caret fires none. Over a selection it is an edit, even if the kept text
 * is the text that was selected.
 */
function userCommit (
    S:MState,
    h:HostModel,
    s:number,
    e:number,
    t:string,
):void {
    const v = h.value
    const max = maxOf(h)
    S.op.userPath = true
    S.op.overBefore = max >= 0 && v.length > max
    if (e === s && t === '') return
    const taken = h.pending && !h.composing ?
        takenUp(h, v, h.pending.at, t, h.pending.formats) :
        null
    if (taken) {
        S.op.expect[h.i] = 1
        commit(h, taken.value)
        h.pending = taken.pending
        return
    }
    // Any other edit ends them, one that is cut to nothing too.
    if (!h.composing) h.pending = null
    let ins = t
    let cut = false
    if (max >= 0 && v.length - (e - s) + t.length > max) {
        cut = true
        let room = Math.max(0, max - (v.length - (e - s)))
        if (room < t.length && splitsPair(t, room)) room--
        ins = t.slice(0, room)
    }
    // A composition may run past maxlength and is cut at its end. The
    // cut is not modelled here, so such cases are rejected.
    if (h.composing && cut) rejectCase(S, h)
    const next = splice(v, s, e, ins)
    if (cut && next === v && s === e) return
    S.op.expect[h.i] = 1
    commit(h, next, s + ins.length)
}

/**
 * Reject a case after its edit is in the DOM. A rejected rule still has
 * the invariants checked, so put the host back to the model first.
 */
function rejectCase (S:MState, h:HostModel):void {
    setExact(h.el, h.value)
    clearHist(h, h.value)
    S.tc.assume(false)
}

/**
 * Make the host's value exactly `v` (LF only). The setter keeps leading
 * newlines (README line 259), so this is a plain `value =`.
 */
function setExact (el:Host, v:string):void {
    el.value = v
}

// -- Host creation -----------------------------------------------------------

let seq = 0

function uid (what:string):string {
    return `hegel-machine-${what}-${++seq}`
}

function makeHost (S:MState, i:number, parent:Parent):HostModel {
    const el = document.createElement('markdown-area') as unknown as Host
    el.id = uid('host')
    const name = el.id + '-n'
    el.setAttribute('name', name)
    const h:HostModel = {
        i,
        el,
        name,
        obs:new MutationObserver(() => {}),
        inputs:0,
        value:'',
        defaultValue:'',
        hist:[''],
        cursor:0,
        customError:'',
        named:true,
        required:false,
        minlength:null,
        maxlength:null,
        readonly:false,
        disabledAttr:false,
        tabTouched:false,
        authorTab:null,
        parent,
        connected:false,
        composing:false,
        composeDirty:false,
        composeFrom:'',
        composeAt:null,
        pending:null,
    }
    // Added before setup: the element's capture listener still runs first
    // on the target and stops the browser's own `input` events, so this
    // sees only the element's re-dispatched ones.
    el.addEventListener('input', () => { h.inputs++ })
    // A composition cannot continue without focus.
    el.addEventListener('blur', () => { endCompose(S, h) })
    h.obs.observe(el, { childList:true, subtree:true, characterData:true })
    return h
}

// -- Selection ---------------------------------------------------------------

/**
 * An offset into `s`: a grapheme boundary, or with `units` any code
 * unit offset (a page's script can select into a surrogate pair).
 */
function drawOffset (
    tc:TC,
    s:string,
    label:string,
    units = false,
):number {
    const b = units ?
        Array.from({ length:s.length + 1 }, (_x, i) => i) :
        boundaries(s)
    if (b.length === 1) return b[0]
    const atEnd = tc.draw(gs.integers({ minValue:0, maxValue:4 }),
        `${label}Bias`)
    if (atEnd === 0) return b[b.length - 1]
    const k = tc.draw(gs.integers({ minValue:0, maxValue:b.length - 1 }),
        label)
    return b[k]
}

/** A range, collapsed about half the time. */
function drawRange (
    tc:TC,
    s:string,
    units = false,
):[number, number] {
    const a = drawOffset(tc, s, 'start', units)
    if (tc.draw(gs.booleans(), 'collapsed')) return [a, a]
    const b = drawOffset(tc, s, 'end', units)
    return a <= b ? [a, b] : [b, a]
}

/** Focus, select and let the queued `selectionchange` run. */
async function select (el:Host, s:number, e:number):Promise<boolean> {
    el.focus()
    el.setSelectionRange(s, e)
    await task()
    return document.activeElement === el
}

/**
 * `select`, for an edit the browser makes on the focused element. An
 * editable host must take focus; one that does not (disabled) gets no
 * edit, or the edit would land wherever focus is.
 */
async function focusFor (
    S:MState,
    h:HostModel,
    s:number,
    e:number,
):Promise<boolean> {
    moveTo(h, s, e)
    const focused = await select(h.el, s, e)
    if (editable(S, h) && !focused) {
        throw new MachineViolation(
            `focus: editable host ${h.i} did not take focus`)
    }
    return focused
}

function isMac ():boolean {
    return navigator.platform.indexOf('Mac') !== -1
}

function modKey (key:string, shift = false):KeyboardEvent {
    return new KeyboardEvent('keydown', {
        key,
        shiftKey:shift,
        ctrlKey:!isMac(),
        metaKey:isMac(),
        bubbles:true,
        cancelable:true,
    })
}

// -- Rules -------------------------------------------------------------------

type RuleBody = (tc:TC, S:MState) => Promise<void>

function idleOp (S:MState):Op {
    return {
        kind:'idle',
        host:-1,
        expect:S.hosts.map(() => 0),
        delta:S.hosts.map(() => 0),
        userPath:false,
        overBefore:false,
    }
}

function rule (kind:string, weight:number, body:RuleBody) {
    return {
        weight,
        apply:async (tc:TC, S:MState) => {
            S.op = { ...idleOp(S), kind }
            S.before = S.hosts.map(h => h.inputs)
            await body(tc, S)
            for (const h of S.hosts) {
                if (editable(S, h)) continue
                if (h.composing) endCompose(S, h)
                h.pending = null
            }
            S.op.delta = S.hosts.map((h, i) => h.inputs - S.before[i])
            RUN.ops.add(kind)
        },
    }
}

/** Any host, connected or not. */
function anyHost (tc:TC, S:MState):HostModel {
    const i = tc.draw(gs.integers({ minValue:0, maxValue:S.hosts.length - 1 }),
        'host')
    S.op.host = i
    return S.hosts[i]
}

/** A connected host; rejects the step when none is. */
function connectedHost (tc:TC, S:MState):HostModel {
    const live = S.hosts.filter(h => h.connected).map(h => h.i)
    tc.assume(live.length > 0)
    const i = tc.draw(gs.sampledFrom(live), 'host')
    S.op.host = i
    return S.hosts[i]
}

function detachedHost (tc:TC, S:MState):HostModel {
    const off = S.hosts.filter(h => !h.connected).map(h => h.i)
    tc.assume(off.length > 0)
    const i = tc.draw(gs.sampledFrom(off), 'host')
    S.op.host = i
    return S.hosts[i]
}

/** A typed edit: `insertText` (or `insertLineBreak`) at a drawn range. */
async function typeOp (tc:TC, S:MState, lineBreak:boolean):Promise<void> {
    const h = connectedHost(tc, S)
    const v = h.value
    // Typing after a final newline included: the line-end `<br>` gives
    // that last line to the caret, as in a textarea (ADR-026).
    const [s, e] = drawRange(tc, v)
    const t = lineBreak ? '\n' : tc.draw(typedGen, 'typed')
    if (!await focusFor(S, h, s, e)) return
    if (lineBreak) userEdit('insertLineBreak')
    else userEdit('insertText', t)
    if (editable(S, h)) userCommit(S, h, s, e, t)
}

/**
 * Whether the grapheme before `at` is one ASCII character. A collapsed
 * delete is modelled only there (and at 0): what a backspace removes
 * of a cluster, or from inside one, is Chromium's rule, not the
 * element's.
 */
function asciiBefore (v:string, at:number):boolean {
    const b = boundaries(v)
    return b.includes(at) && b.includes(at - 1) && v.charCodeAt(at - 1) < 0x80
}

/**
 * The model of a collapsed `delete` at `at`: the caller assumes
 * `asciiBefore` when `at > 0`.
 * At 0 there is nothing to delete: like a textarea, no change and no
 * `input`.
 */
function backspace (S:MState, h:HostModel, at:number):void {
    if (at > 0) {
        userCommit(S, h, at - 1, at, '')
        return
    }
    const max = maxOf(h)
    S.op.userPath = true
    S.op.overBefore = max >= 0 && h.value.length > max
}

/** A selection delete, or a backspace (see `backspace`). */
async function deleteOp (tc:TC, S:MState):Promise<void> {
    const h = connectedHost(tc, S)
    const v = h.value
    const [s, e] = drawRange(tc, v)
    if (s === e && s > 0) tc.assume(asciiBefore(v, s))
    if (!await focusFor(S, h, s, e)) return
    userEdit('delete')
    if (editable(S, h)) {
        if (s === e) backspace(S, h, s)
        else userCommit(S, h, s, e, '')
    }
}

/**
 * The same script edit on a textarea, the README's oracle for page
 * edits ("Programmatic changes"). Used where a selection end is inside a
 * grapheme cluster: a textarea then snaps the range by its own rules.
 */
function twinEdit (
    S:MState,
    h:HostModel,
    s:number,
    e:number,
    text:string|null,
):{ value:string; inputs:number } {
    const tw = S.twin
    if (h.maxlength === null) tw.removeAttribute('maxlength')
    else tw.setAttribute('maxlength', h.maxlength)
    tw.value = h.value
    tw.focus()
    tw.setSelectionRange(s, e)
    let inputs = 0
    const count = () => { inputs++ }
    tw.addEventListener('input', count)
    if (text === null) scriptEdit('delete')
    else scriptEdit('insertText', text)
    tw.removeEventListener('input', count)
    tw.blur()
    return { value:tw.value, inputs }
}

/** A page's edit through the wrapped `execCommand` (ADR-025). */
async function scriptOp (tc:TC, S:MState, del:boolean):Promise<void> {
    const h = connectedHost(tc, S)
    const v = h.value
    const [s, e] = drawRange(tc, v, true)
    if (del && s === e && s > 0) tc.assume(asciiBefore(v, s))
    const text = del ? '' : tc.draw(pasteGen, 'pasted')
    const b = boundaries(v)
    const split = !b.includes(s) || !b.includes(e)
    // Deleting a selection can also join two lone halves into a pair, and
    // the textarea then picks the side the text goes on.
    const joins = s < e && splitsPair(v.slice(0, s) + v.slice(e), s)
    // It refuses a text that starts with a CRLF where there is no room.
    const max = maxOf(h)
    const refused = !h.composing && s < e && text.startsWith('\r\n') &&
        max >= 0 && v.length - (e - s) >= max
    const twin = (split || joins || refused) && editable(S, h) ?
        twinEdit(S, h, s, e, del ? null : text) :
        null
    h.el.focus()
    h.el.setSelectionRange(s, e)
    moveTo(h, s, e)
    if (document.activeElement !== h.el) {
        if (editable(S, h)) {
            throw new MachineViolation(
                `focus: editable host ${h.i} did not take focus`)
        }
        return
    }
    if (del) scriptEdit('delete')
    else scriptEdit('insertText', text)
    // README "Programmatic changes": like the same edit to a textarea,
    // which normalizes the inserted newlines.
    if (twin) {
        if (h.composing && max >= 0 && twin.value.length > max) {
            rejectCase(S, h)
        }
        S.op.userPath = true
        S.op.overBefore = max >= 0 && v.length > max
        // README: one `input` event per page edit. A textarea fires one
        // per line of a multi-line insert in Chromium.
        S.op.expect[h.i] = Math.min(twin.inputs, 1)
        if (twin.inputs > 0) commit(h, twin.value)
    } else if (editable(S, h)) {
        if (del && s === e) backspace(S, h, s)
        else userCommit(S, h, s, e, normalizeNewlines(text))
    }
}

function textareaRangeText (
    v:string,
    s:number,
    e:number,
    repl:string,
):string {
    // A textarea normalizes newlines over its whole value: a CR ending
    // the replacement and an LF after the range are one newline.
    let r = repl
    if (r.endsWith('\r') && v[e] === '\n') r = r.slice(0, -1)
    return splice(v, s, e, normalizeNewlines(r))
}

/**
 * Whether `pos` is inside a fenced code block by `marked`'s reading
 * (README "Lists": Enter "does nothing inside a fenced code block"): a
 * private-use mark put at `pos` lands in a fenced `code` token, at any
 * depth. A value `marked` throws on has no fences. The element asks the
 * same question through src/fence-probe.ts over the last render's
 * cached blocks, and only after it found a list continuation; the order
 * does not change the outcome, and this full lex is the oracle for the
 * cached probe.
 */
function inFence (v:string, pos:number):boolean {
    let code = 0xe000
    while (v.includes(String.fromCharCode(code))) code++
    const mark = String.fromCharCode(code)
    let tokens:unknown[]
    try {
        tokens = Lexer.lex(v.slice(0, pos) + mark + v.slice(pos),
            { gfm:true })
    } catch {
        return false
    }
    const walk = (list:unknown[]):boolean => list.some(x => {
        const tk = x as {
            type:string;
            codeBlockStyle?:string;
            raw:string;
            tokens?:unknown[];
            items?:unknown[];
        }
        if (tk.type === 'code') {
            return tk.codeBlockStyle !== 'indented' && tk.raw.includes(mark)
        }
        return walk(tk.tokens ?? []) || walk(tk.items ?? [])
    })
    return walk(tokens)
}

/** Indentation, a bullet or 1-9 digits, then a space or a tab. */
const LIST_MARKER = /^([ \t]*)(?:[-*+]|\d{1,9}[.)])[ \t]/

/** `marked`'s lists in `v`, none where it throws. */
function listsOrNone (v:string):ListItemInfo[][] {
    try {
        return listsOf(v)
    } catch {
        return []
    }
}

/**
 * The one value an Enter keydown leaves (README "Keyboard", AGENTS.md
 * "List continuation and exit"), with `marked` as the judge over the
 * whole value. The text before the caret on its line must start with a
 * list marker, and the caret line must be the first line of a `marked`
 * item. An item `marked` reads as empty, with only blanks after its
 * marker outside the selection, is removed if that takes exactly one
 * item away. Otherwise a new item goes at the selection, with the line's
 * indentation and the item's next marker (the number plus one, a task
 * box unchecked, the bare bullet with the caret before the box), if that
 * adds exactly one item, right after the caret's. Anywhere else, and
 * inside a fenced code block, nothing changes: a synthetic keydown has
 * no default action. A new item that does not fit `max` becomes a bare
 * newline if that fits, else nothing changes.
 */
function enterExpected (v:string, s:number, e:number, max:number):string {
    if (inFence(v, s)) return v
    const ls = v.lastIndexOf('\n', s - 1) + 1
    const line = v.slice(ls, s)
    const lead = LIST_MARKER.exec(line)
    if (!lead) return v
    const lineEnd = (at:number) => {
        const nl = v.indexOf('\n', at)
        return nl === -1 ? v.length : nl
    }
    const rest = v.slice(e, lineEnd(e))
    const lists = listsOrNone(v)
    const caretLine = v.slice(ls, lineEnd(s)).trim()
    const item = lists.flat().find(it => it.firstLine === caretLine)
    const prefix = item && itemPrefix(item)
    if (!item || !prefix) return v

    const items = countItems(lists)
    if (item.firstLine.slice(prefix.length).trim() === '' &&
        (line.slice(lead[0].length) + rest).trim() === '') {
        const out = v.slice(0, ls) + v.slice(e)
        return countItems(listsOrNone(out)) === items - 1 ? out : v
    }

    const before = line.trimStart()
    const marker = item.task && before.length < prefix.length ?
        item.firstLine[0] + ' ' :
        prefix.next
    const head = v.slice(0, s)
    const tail = v.slice(e)
    const continued = head + '\n' + lead[1] + marker + tail
    const after = listsOrNone(continued)
    const added = (marker + rest).trim()
    const pair = after.some(list => list.some((it, i) =>
        it.firstLine === before.trim() && list[i + 1]?.firstLine === added))
    if (countItems(after) !== items + 1 || !pair) return v
    if (max < 0 || continued.length <= max) return continued
    const plain = head + '\n' + tail
    return plain.length <= max ? plain : v
}

type FormatKey = 'b'|'i'|'u'|'k'

const COMMANDS:Record<FormatKey, FormatCommand> = {
    b:'bold',
    i:'italic',
    u:'underline',
    k:'link',
}

/**
 * README "Format commands": the link that Ctrl/Cmd+K takes off. It holds
 * all of the selection, or has the caret between its first character and
 * its last.
 */
function linkAround (tokens:Token[], s:number, e:number):Token|undefined {
    const bare = s === e ? 1 : 0
    const all = (tks:Token[]):Token[] =>
        tks.flatMap(tk => [tk, ...all(tk.children ?? [])])
    return all(tokens).find(({ kind, markers }) => kind === 'link' &&
        markers[0].start + bare <= s && e <= markers.at(-1)!.end - bare)
}

/** `v` with that link as its text, and any link this makes too. */
function unlinked (v:string, s:number, e:number):string|null {
    const link = linkAround(tokenizeNested(v), s, e)
    if (!link) return null
    const { start } = link.markers[0]
    const text = v.slice(link.text.start, link.text.end)
    const end = start + text.length
    const next = splice(v, start, link.markers.at(-1)!.end, text)
    const caret = Math.min(s - 1, end)
    return (s === e ?
        unlinked(next, caret, caret) :
        unlinked(next, start, end)) ?? next
}

/**
 * The value a shortcut gives, and the pending formats after it. The link
 * rule is stated here. For the others
 * it is their command's pure transform, which `test/format.ts` and the
 * toggle properties in `commands.ts` check, as this machine checks the
 * state around it. An inline command moves markers only, so the text must
 * be the same without them.
 */
function formatModel (
    v:string,
    s:number,
    e:number,
    key:FormatKey,
    held:InlineCommand[],
):{ value:string; pending:InlineCommand[] } {
    if (key === 'k') {
        const value = unlinked(v, s, e) ??
            splice(v, s, e, `[${v.slice(s, e)}](url)`)
        return { value, pending:[] }
    }
    const { value, pending = [] } =
        formatFor(COMMANDS[key])!(v, s, e, held)
    const bare = (text:string) => text.replace(/[*_~]/g, '')
    if (bare(value) !== bare(v)) {
        throw new Error(`${COMMANDS[key]} changed the text of ` +
            `${JSON.stringify(v)} at ${s}..${e}: ${JSON.stringify(value)}`)
    }
    return { value, pending }
}

type HistoryChannel = 'key'|'keyAlt'|'beforeinput'

function undoOrRedo (el:Host, redo:boolean, ch:HistoryChannel):void {
    if (ch === 'beforeinput') {
        el.dispatchEvent(new InputEvent('beforeinput', {
            inputType:redo ? 'historyRedo' : 'historyUndo',
            bubbles:true,
            cancelable:true,
        }))
    } else if (!redo) {
        el.dispatchEvent(modKey('z'))
    } else {
        el.dispatchEvent(ch === 'key' ? modKey('y') : modKey('z', true))
    }
}

/** Expected validity flags, by priority (AGENTS.md). */
function expectedFlags (h:HostModel, value:string, custom:string) {
    const flags = {
        customError:false,
        valueMissing:false,
        tooShort:false,
        tooLong:false,
    }
    const min = parseNonNegative(h.minlength)
    const max = maxOf(h)
    if (custom) flags.customError = true
    else if (h.required && value === '') flags.valueMissing = true
    else if (min > 0 && value.length > 0 && value.length < min) {
        flags.tooShort = true
    } else if (max >= 0 && value.length > max) flags.tooLong = true
    return flags
}

function actualFlags (el:Host) {
    const v = el.validity
    return {
        customError:v.customError,
        valueMissing:v.valueMissing,
        tooShort:v.tooShort,
        tooLong:v.tooLong,
    }
}

function sameFlags (a:object, b:object):boolean {
    return JSON.stringify(a) === JSON.stringify(b)
}

/**
 * A fresh setup (insert after teardown): composition and stale-validity
 * state reset. README "Undo and redo" (line 364): "Undo history
 * survives removal and reinsertion while the history still matches the
 * editor's text. Reinserting the editor starts a new typing group." So
 * the history is kept when its current entry is the value, else a new
 * one starts from the value. Strict mode never groups, so the typing
 * group the reinsert ends is not modelled.
 */
async function freshSetup (
    S:MState,
    h:HostModel,
    insert:() => void,
):Promise<void> {
    insert()
    h.connected = true
    h.pending = null
    endCompose(S, h)
    if (h.hist[h.cursor] !== h.value) clearHist(h, h.value)
    await micro()
}

/**
 * `setRangeText`, on a detached host too. There the element puts a range
 * outside the document, and Chromium drops it with a warning, which
 * tapout cannot take. So the document has no selection for that call.
 */
function rangeTextAnywhere (
    el:Host,
    ...args:Parameters<Host['setRangeText']>
):void {
    if (el.isConnected) return el.setRangeText(...args)
    const doc = el.ownerDocument
    Object.defineProperty(doc, 'getSelection', {
        configurable:true,
        value:() => null,
    })
    try {
        el.setRangeText(...args)
    } finally {
        Reflect.deleteProperty(doc, 'getSelection')
    }
}

const RULES = {
    type:rule('type', 4, (tc, S) => typeOp(tc, S, false)),
    lineBreak:rule('lineBreak', 1, (tc, S) => typeOp(tc, S, true)),
    delete:rule('delete', 2, deleteOp),
    script:rule('script', 2, (tc, S) => scriptOp(tc, S, false)),
    scriptDelete:rule('scriptDelete', 1, (tc, S) => scriptOp(tc, S, true)),

    rangeText:rule('rangeText', 1, async (tc, S) => {
        const h = anyHost(tc, S)
        const v = h.value
        // Code unit offsets: `setRangeText()` on a textarea splices code
        // units, half of a surrogate pair included.
        const [s, e] = drawRange(tc, v, true)
        const repl = tc.draw(pasteGen, 'replacement')
        const mode = tc.draw(gs.sampledFrom(
            ['select', 'start', 'end', 'preserve'] as const), 'mode')
        rangeTextAnywhere(h.el, repl, s, e, mode)
        const next = textareaRangeText(v, s, e, repl)
        // ADR-025: `setRangeText()` fires no events and adds no history,
        // as with a textarea. The history entry stays where it was.
        h.value = next
        h.pending = null
    }),

    setValue:rule('setValue', 1, async (tc, S) => {
        const h = anyHost(tc, S)
        const x = tc.draw(valueGen, 'value')
        h.el.value = x
        clearHist(h, normalizeNewlines(x))
    }),

    setDefault:rule('setDefault', 0.5, async (tc, S) => {
        const h = anyHost(tc, S)
        const x = tc.draw(valueGen, 'default')
        h.el.defaultValue = x
        h.defaultValue = normalizeNewlines(x)
    }),

    enter:rule('enter', 2, async (tc, S) => {
        const h = connectedHost(tc, S)
        const v = h.value
        const [s, e] = drawRange(tc, v)
        await focusFor(S, h, s, e)
        h.el.dispatchEvent(new KeyboardEvent('keydown', {
            key:'Enter',
            bubbles:true,
            cancelable:true,
        }))
        if (!editable(S, h) || h.composing) return
        const max = maxOf(h)
        S.op.userPath = true
        S.op.overBefore = max >= 0 && v.length > max
        // The value check compares the element with this one value. A
        // new value the renderer does not keep (D2: a new item whose
        // text is an empty bullet) reads back as its render: the value
        // check tags that `gap`.
        const next = enterExpected(v, s, e, max)
        // An Enter that a list takes drops them, also where neither the
        // marker nor a newline fits.
        if (enterExpected(v, s, e, -1) !== v) h.pending = null
        if (next === v) return
        S.op.expect[h.i] = 1
        commit(h, next)
    }),

    format:rule('format', 1.5, async (tc, S) => {
        const h = connectedHost(tc, S)
        const v = h.value
        const [s, e] = drawRange(tc, v)
        const key = tc.draw(gs.sampledFrom(['b', 'i', 'u', 'k'] as const),
            'key')
        await focusFor(S, h, s, e)
        h.el.dispatchEvent(modKey(key))
        if (!editable(S, h) || h.composing) return
        const { value:next, pending } =
            formatModel(v, s, e, key, h.pending?.formats ?? [])
        const max = maxOf(h)
        S.op.userPath = true
        S.op.overBefore = max >= 0 && v.length > max
        // Whitespace gets no markers. Markers that do not fit are
        // refused; a result that is no longer than before always applies.
        if (next === v) {
            // A step out of a run moves the caret, so it drops them.
            h.pending = pending.length ? { at:s, formats:pending } : null
            return
        }
        if (max >= 0 && next.length > Math.max(max, v.length)) return
        S.op.expect[h.i] = 1
        commit(h, next)
    }),

    undo:rule('undo', 2, async (tc, S) => historyOp(tc, S, false)),
    redo:rule('redo', 1, async (tc, S) => historyOp(tc, S, true)),

    caret:rule('caret', 1, async (tc, S) => {
        const h = connectedHost(tc, S)
        const [s, e] = drawRange(tc, h.value)
        const w = tc.draw(gs.sampledFrom(
            ['none', 'microtask', 'task'] as const), 'wait')
        h.el.focus()
        h.el.setSelectionRange(s, e)
        moveTo(h, s, e)
        if (w === 'microtask') await micro()
        else if (w === 'task') await task()
    }),

    focus:rule('focus', 0.5, async (tc, S) => {
        const h = connectedHost(tc, S)
        if (tc.draw(gs.booleans(), 'blur')) h.el.blur()
        else h.el.focus()
    }),

    reset:rule('reset', 0.7, async (tc, S) => {
        const which = tc.draw(gs.sampledFrom(['formA', 'formB'] as const),
            'form')
        const form = which === 'formA' ? S.formA : S.formB
        form.reset()
        for (const h of S.hosts) {
            if (h.connected && formOf(S, h) === form) {
                clearHist(h, h.defaultValue)
            }
        }
    }),

    restore:rule('restore', 0.7, async (tc, S) => {
        const h = connectedHost(tc, S)
        const state = tc.draw(valueGen, 'state')
        h.el.formStateRestoreCallback(state, 'restore')
        // The state is a value the host saved: a leading newline stays.
        clearHist(h, normalizeNewlines(state))
    }),

    customValidity:rule('customValidity', 0.7, async (tc, S) => {
        const h = anyHost(tc, S)
        const m = tc.draw(gs.sampledFrom(['', 'bad', 'x y']), 'message')
        h.el.setCustomValidity(m)
        h.customError = m
    }),

    attr:rule('attr', 3, async (tc, S) => {
        const h = anyHost(tc, S)
        const el = h.el
        const which = tc.draw(gs.sampledFrom([
            'name', 'nameProp', 'required', 'minlength', 'maxlength',
            'readonly', 'disabled', 'placeholder', 'tabindex',
        ] as const), 'attr')
        const on = tc.draw(gs.booleans(), 'set')
        switch (which) {
            case 'name':
                if (on) el.setAttribute('name', h.name)
                else el.removeAttribute('name')
                h.named = on
                break
            case 'nameProp':
            // The property setter syncs the form value (README).
                el.name = h.name
                h.named = true
                break
            case 'required':
                el.toggleAttribute('required', on)
                h.required = on
                break
            case 'minlength':
            case 'maxlength': {
                const vals = which === 'minlength' ? MINLENGTHS : MAXLENGTHS
                const v = on ?
                    tc.draw(gs.sampledFrom([...vals]), 'length') :
                    null
                if (v === null) el.removeAttribute(which)
                else el.setAttribute(which, v)
                h[which] = v
                // As in `userCommit`: no cut to model at the end.
                const max = maxOf(h)
                if (h.composing) {
                    tc.assume(max < 0 || h.value.length <= max)
                }
                break
            }
            case 'readonly':
                el.toggleAttribute('readonly', on)
                h.readonly = on
                break
            case 'disabled':
                el.toggleAttribute('disabled', on)
                h.disabledAttr = on
                break
            case 'placeholder':
                if (on) el.setAttribute('placeholder', 'p')
                else el.removeAttribute('placeholder')
                break
            case 'tabindex': {
                const v = on ?
                    tc.draw(gs.sampledFrom(['-1', '0', '2']), 'tabindex') :
                    null
                if (v === null) el.removeAttribute('tabindex')
                else el.setAttribute('tabindex', v)
                h.tabTouched = true
                h.authorTab = v
                break
            }
        }
        // Attribute observers run at the microtask checkpoint.
        await micro()
    }),

    fieldset:rule('fieldset', 0.7, async (_tc, S) => {
        S.fieldsetDisabled = !S.fieldsetDisabled
        S.fieldset.disabled = S.fieldsetDisabled
        await micro()
    }),

    reinsert:rule('reinsert', 1.5, async (tc, S) => {
        const h = connectedHost(tc, S)
        const k = tc.draw(gs.integers({ minValue:0, maxValue:2 }),
            'microtasks')
        const p = tc.draw(gs.sampledFrom(PARENTS), 'parent')
        if (k === 0 && tc.draw(gs.booleans(), 'move')) {
            // A move: removed and inserted in one call, same setup.
            parentEl(S, p).appendChild(h.el)
            h.parent = p
            await micro()
            return
        }
        h.el.remove()
        for (let j = 0; j < k; j++) await micro()
        if (k === 0) {
            // Same tick: microtags keeps the setup.
            parentEl(S, p).appendChild(h.el)
            h.parent = p
            await micro()
            return
        }
        h.parent = p
        await freshSetup(S, h, () => parentEl(S, p).appendChild(h.el))
    }),

    detach:rule('detach', 0.7, async (tc, S) => {
        const h = connectedHost(tc, S)
        h.el.remove()
        h.connected = false
        // Teardown ends the setup, and its composition with it.
        h.pending = null
        endCompose(S, h)
        await micro()
        await micro()
    }),

    attach:rule('attach', 1, async (tc, S) => {
        const h = detachedHost(tc, S)
        const p = tc.draw(gs.sampledFrom(PARENTS), 'parent')
        h.parent = p
        await freshSetup(S, h, () => parentEl(S, p).appendChild(h.el))
    }),

    install:rule('install', 0.7, async (tc, S) => {
        const kind = tc.draw(gs.sampledFrom(
            ['none', 'none', 'test', 'test', 'adv', 'prism'] as const),
        'highlighter')
        S.hl = kind
        S.test = null
        if (kind === 'none') {
            useHighlighter(null)
        } else if (kind === 'test') {
            const t = testHighlighter()
            S.test = t
            useHighlighter(t)
            S.testBase = t.live.size -
                S.hosts.filter(h => h.connected).length
        } else if (kind === 'adv') {
            S.adv = tc.draw(gs.arrays(gs.sampledFrom(ENCODINGS),
                { minSize:1, maxSize:4 }), 'encodings')
            useHighlighter(adversarialHighlighter(S.adv))
        } else {
            const p = prism({ hm:() => controlledLoad(S) })
            useHighlighter(p)
            // A page may load ahead of time; otherwise the first `hm`
            // block rendered starts the load.
            if (tc.draw(gs.booleans(), 'preload')) p.load('hm').catch(() => {})
        }
    }),

    notify:rule('notify', 0.7, async (_tc, S) => {
        S.test?.notify()
    }),

    loadSettle:rule('loadSettle', 0.7, async (tc, S) => {
        const open = S.loads.filter(l => !l.settled)
        tc.assume(open.length > 0)
        const l = tc.draw(gs.sampledFrom(open), 'load')
        if (tc.draw(gs.booleans(), 'fail')) l.reject()
        else l.resolve()
        await micro()
    }),

    compose:rule('compose', 1, async (tc, S) => {
        const h = connectedHost(tc, S)
        const what = tc.draw(gs.sampledFrom(
            ['start', 'end', 'abandonBlur', 'abandonDisable'] as const),
        'composition')
        const el = h.el
        if (what === 'start') {
            tc.assume(editable(S, h))
            el.focus()
            el.dispatchEvent(new CompositionEvent('compositionstart',
                { bubbles:true, data:'' }))
            if (!h.composing) h.composeFrom = h.value
            h.composeAt = h.pending?.at ?? null
            h.composing = true
            return
        }
        if (what === 'end') {
            el.dispatchEvent(new CompositionEvent('compositionend',
                { bubbles:true, data:'' }))
            endCompose(S, h)
            return
        }
        tc.assume(h.composing)
        // The end event never comes; the composition is over for the
        // user once the host loses focus or is disabled.
        if (what === 'abandonBlur') {
            el.focus()
            el.blur()
        } else {
            el.setAttribute('disabled', '')
            h.disabledAttr = true
        }
        endCompose(S, h)
        await micro()
    }),

    wait:rule('wait', 1.5, async (tc, _S) => {
        const w = tc.draw(gs.sampledFrom(
            ['microtask', 'task', 'frame'] as const), 'wait')
        if (w === 'microtask') await micro()
        else if (w === 'task') await task()
        else await frame()
    }),
}

async function historyOp (tc:TC, S:MState, redo:boolean):Promise<void> {
    const h = anyHost(tc, S)
    const ch = tc.draw(gs.sampledFrom(
        ['key', 'keyAlt', 'beforeinput'] as const), 'channel')
    // On a locked host every channel is a no-op, like a readonly
    // textarea. A browser does not fire `beforeinput` there, but a page
    // can, and it reaches the element's listener.
    // Events in one task are one history step, so start a new task.
    await task()
    undoOrRedo(h.el, redo, ch)
    // History commands wait for a composition to end.
    if (!editable(S, h) || h.composing) return
    h.pending = null
    if (!redo && h.cursor > 0) {
        h.cursor--
        h.value = h.hist[h.cursor]
        S.op.expect[h.i] = 1
    } else if (redo && h.cursor < h.hist.length - 1) {
        h.cursor++
        h.value = h.hist[h.cursor]
        S.op.expect[h.i] = 1
    }
}

function controlledLoad (S:MState):Promise<void> {
    return new Promise<void>((resolve, reject) => {
        const load:PendingLoad = {
            settled:false,
            resolve () {
                load.settled = true
                const P = prismGlobal()
                P.languages.hm = {
                    keyword:/\b(?:a|b|word)\b/,
                    punctuation:/[*_`[\]]/,
                }
                resolve()
            },
            reject () {
                load.settled = true
                reject(new Error('hm grammar failed to load'))
            },
        }
        S.loads.push(load)
    })
}

// -- Checks ------------------------------------------------------------------

function syncViolations (S:MState):Violation[] {
    const out:Violation[] = []
    const op = S.op
    for (const h of S.hosts) {
        const el = h.el
        const add = (check:string, msg:string) => {
            out.push({ check, host:h.i, msg })
        }
        // 1 value
        const got = el.value
        if (got !== h.value) {
            add('value', `expected ${JSON.stringify(h.value)}, got ` +
                JSON.stringify(got))
        }
        if (wellFormed(h.value) && !wellFormed(got)) {
            add('value', `lone surrogate in ${JSON.stringify(got)}`)
        }
        // 15 pending
        if (h.pending) {
            const active = el.activeFormats()
            const missing = h.pending.formats
                .filter(command => !active.includes(command))
            if (missing.length) {
                add('pending', `${missing} pending at ${h.pending.at}, ` +
                    `active are ${JSON.stringify(active)}`)
            }
        }
        // 5 inputs
        const want = op.expect[h.i]
        const seen = op.delta[h.i]
        if (seen !== want) {
            add('inputs', `expected ${want} input events after ` +
                `${op.kind}, got ${seen}`)
        }
        // 2 form
        const form = formOf(S, h)
        const submits = h.connected && form && h.named && !disabledEff(S, h)
        for (const f of [S.formA, S.formB]) {
            const entries = new FormData(f).getAll(h.name)
            // FormData holds USVStrings: a lone surrogate becomes U+FFFD,
            // as for a textarea.
            const expected = submits && f === form ? [toWellFormed(got)] : []
            if (JSON.stringify(entries) !== JSON.stringify(expected)) {
                add('form', `${f === S.formA ? 'form A' : 'form B'} ` +
                    `entries ${JSON.stringify(entries)}, expected ` +
                    JSON.stringify(expected))
            }
        }
        // 3 validity
        if (h.connected) {
            const exp = expectedFlags(h, h.value, h.customError)
            const act = actualFlags(el)
            if (!sameFlags(exp, act)) {
                add('validity', `expected ${JSON.stringify(exp)}, got ` +
                    JSON.stringify(act))
            }
            const barred = disabledEff(S, h) || h.readonly
            const valid = !Object.values(exp).some(Boolean)
            const checked = el.checkValidity()
            if (checked !== (barred || valid)) {
                add('validity', `checkValidity() ${checked}, barred ` +
                    `${barred}, valid ${valid}`)
            }
        }
        // 4 empty
        const empty = el.matches(':state(empty)')
        if (empty !== (got === '')) {
            add('empty', `:state(empty) is ${empty} for ` +
                JSON.stringify(got))
        }
        // 7 maxlength
        if (op.userPath && op.host === h.i && !op.overBefore) {
            const max = maxOf(h)
            if (max >= 0 && got.length > max) {
                add('maxlength', `length ${got.length} over maxlength ${max}`)
            }
        }
        h.obs.takeRecords()
    }
    out.push(...errorViolations(S, op.host))
    // 13 composingWrite
    for (const w of S.frameWrites) {
        out.push({
            check:'composingWrite',
            host:w,
            msg:'a frame rewrote the host during a composition',
        })
    }
    S.frameWrites = []
    return out
}

const ALLOWED_CLASS = /^(?:md-[a-z-]+|token|t|[a-z-]+)$/

/** Check 10's allowlist: spans only, plus the one line-end `<br>`. */
function foreignElements (S:MState, el:Element):string[] {
    const bad:string[] = []
    for (const node of el.querySelectorAll('*')) {
        if (node === el.lastChild && node instanceof HTMLBRElement) continue
        const cls = Array.from(node.classList)
        const ok = node.localName === 'span' && (
            cls.every(c => c.startsWith('md-')) ||
            (S.hl === 'prism' && cls.includes('token') &&
                cls.every(c => ALLOWED_CLASS.test(c))) ||
            (S.hl === 'adv' && cls.length === 1 && cls[0] === 't')
        )
        if (!ok) bad.push(node.outerHTML.slice(0, 60))
    }
    return bad
}

function contentNodes (el:Element):Node[] {
    const nodes = Array.from(el.childNodes)
    const last = nodes[nodes.length - 1]
    if (last instanceof HTMLBRElement) nodes.pop()
    return nodes
}

async function settledViolations (S:MState):Promise<Violation[]|null> {
    if (S.hosts.some(h => h.composing)) return null
    const before = S.hosts.map(h => h.inputs)
    await settle()
    RUN.settled++
    const out:Violation[] = []
    let markupRan = false
    const connected = S.hosts.filter(h => h.connected)
    for (const h of S.hosts) {
        const el = h.el
        const add = (check:string, msg:string) => {
            out.push({ check, host:h.i, msg })
        }
        if (h.inputs !== before[h.i]) {
            add('inputs', `${h.inputs - before[h.i]} input events while ` +
                'settling')
        }
        // 1 again: a re-style keeps the value.
        if (el.value !== h.value) {
            add('value', `after settling: expected ${JSON.stringify(h.value)}` +
                `, got ${JSON.stringify(el.value)}`)
        }
        if (!h.connected) continue
        // 9 lineEnd
        const brs = el.querySelectorAll('br').length
        if (!(el.lastChild instanceof HTMLBRElement) || brs !== 1) {
            add('lineEnd', `last child ${el.lastChild?.nodeName}, ` +
                `${brs} <br>`)
        }
        // 10 markup
        if ((S.hl === 'none' || S.hl === 'test') && preserved(h.value)) {
            markupRan = true
            const got = serializeNodes(contentNodes(el))
            const want = renderPreview(h.value)
            if (got !== want) {
                add('markup', `DOM ${JSON.stringify(got)} vs render ` +
                    JSON.stringify(want))
            }
        } else {
            const bad = foreignElements(S, el)
            if (bad.length) add('markup', `foreign elements ${bad.join(' ')}`)
        }
        // 11 editable
        const ce = el.getAttribute('contenteditable')
        const wantCe = editable(S, h) ? 'plaintext-only' : null
        if (ce !== wantCe) {
            add('editable', `contenteditable ${ce}, expected ${wantCe}`)
        }
        const tab = el.getAttribute('tabindex')
        if (h.tabTouched) {
            if (h.authorTab !== null && tab !== h.authorTab) {
                add('editable', `author tabindex ${h.authorTab} became ${tab}`)
            }
        } else {
            const wantTab = h.readonly && !disabledEff(S, h) ? '0' : null
            if (tab !== wantTab) {
                add('editable', `tabindex ${tab}, expected ${wantTab}`)
            }
        }
    }
    out.push(...errorViolations(S, -1))
    if (markupRan) RUN.markup++
    // 12 setup
    if (S.selection.size !== connected.length) {
        out.push({
            check:'setup',
            host:-1,
            msg:`${S.selection.size} ` +
            `selectionchange listeners for ${connected.length} hosts`
        })
    }
    if (S.hl === 'test' && S.test) {
        const want = S.testBase + connected.length
        if (S.test.live.size !== want) {
            out.push({
                check:'setup',
                host:-1,
                msg:`${S.test.live.size} ` +
                `highlighter subscribers, expected ${want}`
            })
        }
    }
    return out
}

/** One violation per error reported to `window` since the last check. */
function errorViolations (S:MState, host:number):Violation[] {
    const out = S.errors.map(msg => {
        return { check:'error', host, msg:`uncaught ${msg}` }
    })
    S.errors = []
    return out
}

/** Fail on any violation. */
function resolve (list:Violation[], after:string):void {
    if (!list.length) return
    const lines = list.map(v => `${v.check} (host ${v.host}): ${v.msg}`)
    throw new MachineViolation(
        `consistent() after ${after}: ${lines.join('; ')}`)
}

const MACHINE:hegel.stateful.StateMachine<MState> = {
    rules:RULES,
    invariants:{
        consistentSync:{
            alwaysCheck:true,
            check:async (_tc, S) => {
                const list = syncViolations(S)
                const kind = S.op.kind
                S.op = idleOp(S)
                resolve(list, kind)
            },
        },
        consistentSettled:{
            check:async (_tc, S) => {
                const list = await settledViolations(S)
                if (list) resolve(list, 'settling')
                // Frames during the settle wrote nothing in a composition
                // (none was open), so their records go.
                S.frameWrites = []
            },
        },
    },
}

// -- Case ------------------------------------------------------------------

async function machineCase (tc:TC):Promise<void> {
    const style = document.createElement('style')
    style.textContent = stylesheet as unknown as string
    document.head.appendChild(style)
    const formA = document.createElement('form')
    formA.id = uid('formA')
    const fieldset = document.createElement('fieldset')
    formA.appendChild(fieldset)
    const formB = document.createElement('form')
    formB.id = uid('formB')
    const loose = document.createElement('div')
    loose.id = uid('loose')
    const twin = document.createElement('textarea')
    twin.id = uid('twin')
    document.body.append(formA, formB, loose, twin)

    const groupTimeout = UndoHistory.groupTimeout
    // `src/` calls these from the prototype (ADR-033), so a member put on
    // `document` itself would see nothing.
    const events = EventTarget.prototype
    const addEL = events.addEventListener
    const rmEL = events.removeEventListener
    const hadHm = Object.hasOwn(prismGlobal().languages, 'hm')

    const S:MState = {
        tc,
        hosts:[],
        formA,
        formB,
        fieldset,
        loose,
        twin,
        fieldsetDisabled:false,
        hl:'none',
        adv:[],
        test:null,
        testBase:0,
        loads:[],
        op:{
            kind:'setup',
            host:-1,
            expect:[],
            delta:[],
            userPath:false,
            overBefore:false,
        },
        before:[],
        frameWrites:[],
        selection:new Set(),
        errors:[],
    }

    const onError = (e:ErrorEvent) => {
        S.errors.push(String(e.error?.stack ?? e.message).split('\n')
            .slice(0, 3).join(' | '))
        e.preventDefault()
    }
    try {
        window.addEventListener('error', onError)
        // Strict mode: every commit is its own undo step.
        UndoHistory.groupTimeout = 0
        events.addEventListener = function (
            this:EventTarget,
            type:string,
            listener:EventListenerOrEventListenerObject|null,
            options?:boolean|AddEventListenerOptions
        ) {
            if (this === document && type === 'selectionchange' &&
                listener) {
                S.selection.add(listener)
            }
            return addEL.call(this, type,
                listener as EventListenerOrEventListenerObject, options)
        }
        events.removeEventListener = function (
            this:EventTarget,
            type:string,
            listener:EventListenerOrEventListenerObject|null,
            options?:boolean|EventListenerOptions
        ) {
            if (this === document && type === 'selectionchange' &&
                listener) {
                S.selection.delete(listener)
            }
            return rmEL.call(this, type,
                listener as EventListenerOrEventListenerObject, options)
        }
        window.requestAnimationFrame = (cb:FrameRequestCallback) => {
            return rawRafBound(ts => {
                for (const h of S.hosts) h.obs.takeRecords()
                cb(ts)
                for (const h of S.hosts) {
                    const wrote = h.obs.takeRecords().length > 0
                    if (wrote && h.composing && editable(S, h)) {
                        S.frameWrites.push(h.i)
                    }
                }
            })
        }

        const n = tc.draw(gs.integers({ minValue:1, maxValue:3 }), 'hosts')
        for (let i = 0; i < n; i++) {
            const p:Parent = i === 0 ? 'fieldset' : i === 1 ? 'formA' : 'formB'
            const h = makeHost(S, i, p)
            S.hosts.push(h)
            parentEl(S, p).appendChild(h.el)
            h.connected = true
        }
        await micro()
        for (const h of S.hosts) {
            const x = tc.draw(valueGen, 'initial')
            h.el.value = x
            clearHist(h, normalizeNewlines(x))
        }
        S.op = idleOp(S)
        S.before = S.hosts.map(h => h.inputs)
        await hegel.stateful.runAsync(tc, MACHINE, S, { stepCount:STEPS })
    } finally {
        const active = document.activeElement
        if (active instanceof HTMLElement) active.blur()
        for (const h of S.hosts) {
            h.obs.disconnect()
            h.el.remove()
        }
        formA.remove()
        formB.remove()
        loose.remove()
        twin.remove()
        useHighlighter(null)
        for (const l of S.loads) if (!l.settled) l.reject()
        for (let i = 0; i < 4; i++) await micro()
        window.requestAnimationFrame = rawRaf
        events.addEventListener = addEL
        events.removeEventListener = rmEL
        UndoHistory.groupTimeout = groupTimeout
        window.removeEventListener('error', onError)
        if (!hadHm) Reflect.deleteProperty(prismGlobal().languages, 'hm')
        style.remove()
    }
}

/**
 * One tapzero test per machine. Check 14 (vacuity) is the run-level
 * half of the same property, so it lives in the same test: it runs once
 * Hegel has passed every case.
 */
function machineTest (name:string):void {
    test(name, async t => {
        const testCases = knobs.hegelMachineCases ??
            Math.max(1, Math.round(BASE_CASES * WEIGHT))
        RUN.settled = 0
        RUN.markup = 0
        RUN.ops = new Set()
        try {
            await hegel.testAsync(tc => machineCase(tc), {
                testCases,
                suppressHealthCheck:[
                    hegel.HealthCheck.TooSlow,
                    hegel.HealthCheck.FilterTooMuch,
                ],
            })
        } catch (err) {
            t.fail(`${name}: ${err instanceof Error ? err.message : err}`)
            return
        }
        const missing = Object.keys(RULES).filter(k => !RUN.ops.has(k))
        console.log(`# ${name}: ${testCases} cases, ${RUN.settled} settled ` +
            `checkpoints, markup on ${RUN.markup}`)
        t.ok(missing.length === 0,
            `vacuity: every op kind ran (missing: ${missing.join(', ')})`)
        t.ok(RUN.markup * 2 >= RUN.settled,
            `vacuity: markup check on ${RUN.markup} of ${RUN.settled} ` +
            'settled checkpoints')
        t.ok(true, `${name} (${testCases} cases)`)
    })
}

machineTest(
    'combined-machine-consistent: every host agrees with its model ' +
        'after every op'
)
