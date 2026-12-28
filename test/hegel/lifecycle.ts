/**
 * Hegel property suite for the element's lifecycle: teardown and
 * re-insert, editability attributes, props set before setup, server
 * render hydration and several hosts in one form. Browser only.
 *
 * Every case builds its hosts, forms and twins inside `try` and removes
 * them in `finally`: Hegel reruns the body while shrinking, and a thrown
 * case must not leave nodes behind for the next one.
 *
 * Microtags tears a host down one microtask after removal, so a test
 * waits two microtasks (`settle()`) before it treats a removed host as
 * torn down.
 */
import * as gs from '@hegeldev/hegel/generators'
import type { TestCase } from '@hegeldev/hegel'
import 'microtags/render-support'
import {
    MarkdownArea,
    useHighlighter,
    type Highlighter,
} from '../../src/index.js'
import { escapeHtml } from '../../src/live-preview.js'
import { serializeNodes } from '../../src/serialize.js'
import { propertyAsync, assert, assertEqual } from './_property.js'
import { markdown, markdownLF, inlineText } from './_generators.js'
import stylesheet from '../../src/index.css'

// Taken before any host wraps `execCommand`: a command run with it is a
// plain browser edit with a native `input` event, as a keystroke is.
const userEdit = Document.prototype.execCommand.bind(document)
const rawRaf = window.requestAnimationFrame.bind(window)
const rawCancelRaf = window.cancelAnimationFrame.bind(window)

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
    selectionStart:number;
    selectionEnd:number;
    readonly validity:ValidityState;
    setSelectionRange(start:number, end:number):void;
    select():void;
    setRangeText(
        replacement:string,
        start?:number,
        end?:number,
        selectMode?:string,
    ):void;
    checkValidity():boolean;
    setCustomValidity(message:string):void;
}

const micro = () => Promise.resolve()
async function settle ():Promise<void> {
    await micro()
    await micro()
}
const task = () => new Promise<void>(resolve => setTimeout(resolve, 0))
const frame = () => new Promise<void>(resolve => rawRaf(() => resolve()))

/**
 * README "Properties": the `value` and `defaultValue` setters normalize
 * line endings and keep leading newlines.
 */
function normalizeNewlines (v:string):string {
    return v.replace(/\r\n?/g, '\n')
}

/**
 * README "Default value": a default read from markup has LF line ends
 * and one leading newline dropped. (The setters keep leading newlines:
 * see `normalizeNewlines`.)
 */
function normalizeAndTrim (v:string):string {
    return normalizeNewlines(v).replace(/^\n/, '')
}

/**
 * The stylesheet, for the duration of a case: typing depends on its
 * `white-space`. The runner does not load CSS (AGENTS.md).
 */
function addStyle ():HTMLStyleElement {
    const style = document.createElement('style')
    style.textContent = stylesheet as unknown as string
    document.head.appendChild(style)
    return style
}

let seq = 0
function uid (prefix:string):string {
    seq++
    return `lc-${prefix}-${seq}`
}

/** A new, unconnected host and the internals its constructor attached. */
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
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
    return { el, internals }
}

function newForm ():HTMLFormElement {
    const form = document.createElement('form')
    form.id = uid('form')
    document.body.appendChild(form)
    return form
}

function isMac ():boolean {
    return navigator.platform.indexOf('Mac') !== -1
}

function modKey (key:string, shiftKey = false):KeyboardEvent {
    return new KeyboardEvent('keydown', {
        key,
        shiftKey,
        ctrlKey:!isMac(),
        metaKey:isMac(),
        bubbles:true,
        cancelable:true,
    })
}

/** The host's children without the `<br>` that ends its last line. */
function contentNodes (el:Element):Node[] {
    const nodes = Array.from(el.childNodes)
    const last = nodes[nodes.length - 1]
    if (last instanceof HTMLBRElement) nodes.pop()
    return nodes
}

function matchesEmpty (el:Element):boolean {
    try {
        return el.matches(':state(empty)')
    } catch {
        return false
    }
}

function validityOf (el:{
    validity:ValidityState;
}):Record<string, boolean> {
    const v = el.validity
    return {
        valid:v.valid,
        valueMissing:v.valueMissing,
        tooShort:v.tooShort,
        tooLong:v.tooLong,
        customError:v.customError,
    }
}

const graphemes = new Intl.Segmenter(undefined, { granularity:'grapheme' })

/** Offsets in `s` between grapheme clusters, where a user's caret goes. */
function caretStops (s:string):number[] {
    const stops = [0]
    for (const g of graphemes.segment(s)) {
        stops.push(g.index + g.segment.length)
    }
    return stops
}

/** Focus the host, put the caret at `at`, and type `ch` as a user. */
async function typeAt (el:Host, at:number, ch:string):Promise<void> {
    el.focus()
    el.setSelectionRange(at, at)
    // `selectionchange` is queued: wait a task so the move is seen.
    await task()
    userEdit('insertText', false, ch)
}

/** Hosts in the page other than `mine`, all connected. */
function otherHosts (mine:Element[]):number {
    return Array.from(document.querySelectorAll('markdown-area'))
        .filter(h => !mine.includes(h)).length
}

/** Short values, plain and markdown, with line-end and leading cases. */
const shortValue = gs.oneOf(
    gs.sampledFrom(['', 'a', '\n', '\nx', '\n\nx', 'a\r\nb', 'a\rb', '- ']),
    inlineText,
    markdownLF
)

type Values = gs.PrintableGenerator<string>

/** Where a case draws a host's children and the values it sets. */
interface Domain {
    children:Values;
    value:Values;
}

const FULL:Domain = { children:shortValue, value:shortValue }

// ---------------------------------------------------------------------
// teardown-reinsert-microtask-race
// ---------------------------------------------------------------------

interface Counting extends Highlighter {
    name:string;
    live:Set<() => void>;
    notify(during?:() => void):void;
}

function countingHighlighter (name:string):Counting {
    const live = new Set<() => void>()
    return {
        name,
        live,
        highlight:() => null,
        subscribe (listener) {
            // One entry per subscription, even for the same listener.
            const entry = () => listener()
            live.add(entry)
            return () => { live.delete(entry) }
        },
        notify (during) {
            let first = true
            for (const entry of [...live]) {
                entry()
                if (first && during) during()
                first = false
            }
        },
    }
}

interface Probes {
    selection:Set<unknown>;
    observers:Set<MutationObserver>;
    frames:Set<number>;
    /** Frames requested while the model says the host is torn down. */
    lateFrames:number;
    restore():void;
}

/**
 * Count document `selectionchange` listeners (added and removed without
 * a signal in src), live MutationObservers and pending frames, for the
 * duration of one case. Only what is created during the case is seen.
 */
function probe (tornDown:() => boolean):Probes {
    // `src/` calls these from the prototype (ADR-033), so a member put on
    // `document` itself would see nothing.
    const events = EventTarget.prototype
    const addEL = events.addEventListener
    const rmEL = events.removeEventListener
    const observe = MutationObserver.prototype.observe
    const disconnect = MutationObserver.prototype.disconnect
    const p:Probes = {
        selection:new Set(),
        observers:new Set(),
        frames:new Set(),
        lateFrames:0,
        restore () {
            events.addEventListener = addEL
            events.removeEventListener = rmEL
            MutationObserver.prototype.observe = observe
            MutationObserver.prototype.disconnect = disconnect
            window.requestAnimationFrame = rawRaf
            window.cancelAnimationFrame = rawCancelRaf
        },
    }
    events.addEventListener = function (
        this:EventTarget,
        type:string,
        listener:EventListenerOrEventListenerObject|null,
        options?:boolean|AddEventListenerOptions
    ) {
        if (this === document && type === 'selectionchange' &&
            listener) {
            p.selection.add(listener)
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
            p.selection.delete(listener)
        }
        return rmEL.call(this, type,
            listener as EventListenerOrEventListenerObject, options)
    }
    MutationObserver.prototype.observe = function (
        this:MutationObserver,
        target:Node,
        options?:MutationObserverInit
    ) {
        // Only observers of a host: the test runner observes too.
        if ((target as Element).localName === 'markdown-area') {
            p.observers.add(this)
        }
        return observe.call(this, target, options)
    }
    MutationObserver.prototype.disconnect = function (
        this:MutationObserver
    ) {
        p.observers.delete(this)
        return disconnect.call(this)
    }
    window.requestAnimationFrame = (cb:FrameRequestCallback) => {
        if (tornDown()) p.lateFrames++
        const id = rawRaf(ts => {
            p.frames.delete(id)
            cb(ts)
        })
        p.frames.add(id)
        return id
    }
    window.cancelAnimationFrame = (id:number) => {
        p.frames.delete(id)
        rawCancelRaf(id)
    }
    return p
}

/** `Document.prototype.execCommand` once the first host wrapped it. */
let wrappedExec:typeof document.execCommand|null = null

type RaceOp = 'remove'|'insertA'|'insertB'|'move'|'wait'|'type'|
    'undo'|'setValue'|'install'|'notify'|'notifySwap'|'readonly'

interface RaceState {
    connected:boolean;
    setUp:boolean;
    parent:'A'|'B';
    value:string;
    inputs:number;
    /** Values the history may hold since it was last cleared. */
    seen:string[];
    /** A typed edit happened since the last undo or root. */
    freshEdit:boolean;
    readonly:boolean;
    current:Counting|null;
    observersLive:number;
}

async function raceCase (tc:TestCase, d:Domain):Promise<void> {
    const style = addStyle()
    const formA = newForm()
    const formB = newForm()
    const h1 = countingHighlighter('h1')
    const h2 = countingHighlighter('h2')
    const children = tc.draw(d.children, 'children')
    const initial = normalizeAndTrim(children)
    const { el } = createHost({ id:uid('race'), name:'n' })
    el.textContent = children
    let inputs = 0
    el.addEventListener('input', () => { inputs++ })

    const s:RaceState = {
        connected:false,
        setUp:false,
        parent:'A',
        value:initial,
        inputs:0,
        seen:[initial],
        freshEdit:false,
        readonly:false,
        current:null,
        observersLive:-1,
    }
    const probes = probe(() => !s.setUp && otherHosts([el]) === 0)
    const forms = { A:formA, B:formB }

    function check (where:string):void {
        assertEqual(el.value, s.value, `${where}: value`)
        assertEqual(inputs, s.inputs, `${where}: input events`)
        if (wrappedExec) {
            assert(Document.prototype.execCommand === wrappedExec,
                `${where}: execCommand wrapped again`)
        }
        assertEqual(probes.selection.size, s.setUp ? 1 : 0,
            `${where}: selectionchange listeners from this host`)
        if (s.setUp && s.observersLive < 0) {
            s.observersLive = probes.observers.size
            assert(s.observersLive > 0, 'setup observes the host')
        }
        assertEqual(probes.observers.size,
            s.setUp ? s.observersLive : 0,
            `${where}: live MutationObservers`)
        const others = otherHosts([el])
        for (const h of [h1, h2]) {
            const mine = s.setUp && s.current === h ? 1 : 0
            const base = s.current === h ? others : 0
            assertEqual(h.live.size, base + mine,
                `${where}: subscriptions to ${h.name}`)
        }
        if (others === 0) {
            assertEqual(probes.lateFrames, 0,
                `${where}: frames requested after teardown`)
            if (!s.setUp) {
                assertEqual(probes.frames.size, 0,
                    `${where}: frames pending after teardown`)
            }
        }
        if (s.connected) {
            const entry = new FormData(forms[s.parent]).get('n')
            assertEqual(entry, s.value, `${where}: form value`)
        }
        // A moved or removed host leaves no entry in a form it left.
        for (const k of ['A', 'B'] as const) {
            if (s.connected && k === s.parent) continue
            assertEqual(new FormData(forms[k]).getAll('n'), [],
                `${where}: entries in form ${k}`)
        }
    }

    try {
        forms.A.appendChild(el)
        s.connected = true
        s.setUp = true
        if (!wrappedExec) wrappedExec = Document.prototype.execCommand
        check('first connect')

        const steps = tc.draw(gs.integers({ minValue:1, maxValue:16 }),
            'steps')
        for (let i = 0; i < steps; i++) {
            const ops:RaceOp[] = s.connected ?
                ['remove', 'move', 'wait', 'type', 'undo', 'setValue',
                    'install', 'notify', 'notifySwap', 'readonly'] :
                ['insertA', 'insertB', 'wait', 'setValue', 'install',
                    'notify', 'notifySwap']
            const op = tc.draw(gs.sampledFrom(ops), 'op')
            switch (op) {
                case 'remove':
                    el.remove()
                    s.connected = false
                    break
                case 'insertA':
                case 'insertB': {
                    s.parent = op === 'insertA' ? 'A' : 'B'
                    forms[s.parent].appendChild(el)
                    s.connected = true
                    // A new setup keeps the history: README "Keyboard",
                    // history survives removal and reinsertion
                    // while it still matches the text. Here every write
                    // goes through history or `value =`, so it matches,
                    // and an edit before the removal is still undone.
                    s.setUp = true
                    break
                }
                case 'move':
                    s.parent = s.parent === 'A' ? 'B' : 'A'
                    forms[s.parent].appendChild(el)
                    break
                case 'wait': {
                    const kind = tc.draw(gs.sampledFrom(
                        ['micro1', 'micro2', 'task', 'frame'] as const
                    ), 'wait')
                    if (kind === 'micro1') await micro()
                    else if (kind === 'micro2') await settle()
                    else if (kind === 'task') await task()
                    else await frame()
                    if (!s.connected) s.setUp = false
                    break
                }
                case 'type': {
                    const ch = tc.draw(gs.sampledFrom(['x', 'y', '1']), 'ch')
                    const stops = caretStops(s.value)
                    const at = stops[tc.draw(gs.integers({
                        minValue:0,
                        maxValue:stops.length - 1,
                    }), 'at stop')]
                    await typeAt(el, at, ch)
                    if (!s.readonly) {
                        s.value = s.value.slice(0, at) + ch +
                            s.value.slice(at)
                        s.inputs++
                        s.seen.push(s.value)
                        s.freshEdit = true
                    }
                    break
                }
                case 'undo': {
                    const before = inputs
                    el.dispatchEvent(modKey('z'))
                    const fired = inputs - before
                    if (s.readonly) {
                        assertEqual(fired, 0, 'undo on a readonly host')
                    } else {
                        assert(fired <= 1, `undo fired ${fired} input events`)
                        if (s.freshEdit) {
                            assertEqual(fired, 1, 'undo after an edit fires')
                            // A typed edit always changes the value, so
                            // its undo goes back to an earlier entry.
                            assert(el.value !== s.value &&
                                s.seen.slice(0, -1).includes(el.value),
                            'undo after an edit gave ' +
                                `${JSON.stringify(el.value)}, not an ` +
                                'earlier value of this setup\'s history')
                        }
                        assert(s.seen.includes(el.value),
                        `undo gave ${JSON.stringify(el.value)}, not a ` +
                        'value of this setup\'s history')
                        s.value = el.value
                        s.inputs += fired
                        s.freshEdit = false
                    }
                    break
                }
                case 'setValue': {
                    const v = tc.draw(d.value, 'value')
                    el.value = v
                    s.value = normalizeNewlines(v)
                    s.seen = [s.value]
                    s.freshEdit = false
                    break
                }
                case 'install': {
                    const h = tc.draw(gs.sampledFrom(['h1', 'h2', null]),
                        'highlighter')
                    s.current = h === 'h1' ? h1 : h === 'h2' ? h2 : null
                    useHighlighter(s.current)
                    break
                }
                case 'notify':
                    s.current?.notify()
                    break
                case 'notifySwap': {
                    if (!s.current) break
                    const other = s.current === h1 ? h2 : h1
                    const from = s.current
                    s.current = other
                    from.notify(() => useHighlighter(other))
                    if (from.live.size === 0 && other.live.size === 0) {
                    // No subscriber called back, so nothing swapped.
                        useHighlighter(other)
                    }
                    break
                }
                case 'readonly':
                    s.readonly = !s.readonly
                    if (s.readonly) el.setAttribute('readonly', '')
                    else el.removeAttribute('readonly')
                    await settle()
                    break
            }
            check(`after step ${i} (${op})`)
        }

        // Final removal: everything the host holds goes back to zero.
        el.remove()
        s.connected = false
        await settle()
        s.setUp = false
        check('after final removal')
        useHighlighter(null)
        s.current = null
        await frame()
        check('after uninstall and a frame')
    } finally {
        el.remove()
        formA.remove()
        formB.remove()
        useHighlighter(null)
        probes.restore()
        style.remove()
        await settle()
    }
}

const RACE = 'teardown-reinsert-microtask-race'
prop(`${RACE}: one live setup while connected, none after removal`,
    tc => raceCase(tc, FULL), 0.2)

// ---------------------------------------------------------------------
// element-reinsert-state-equals-fresh
// ---------------------------------------------------------------------

type AttrOp = { name:string; value:string|null }

const attrOp = gs.oneOf(
    gs.tuples(
        gs.sampledFrom(['readonly', 'disabled', 'required', 'name']),
        gs.booleans()
    ).map(([name, on]):AttrOp => ({
        name,
        value:on ? (name === 'name' ? 'n' : '') : null,
    })),
    gs.sampledFrom([null, '0', '-1', '2']).map((value):AttrOp => ({
        name:'tabindex',
        value,
    })),
    gs.sampledFrom([null, '2', '5']).map((value):AttrOp => ({
        name:'minlength',
        value,
    })),
    gs.sampledFrom([null, '3', '8']).map((value):AttrOp => ({
        name:'maxlength',
        value,
    })),
    gs.sampledFrom([null, 'p']).map((value):AttrOp => ({
        name:'placeholder',
        value,
    }))
)

function applyAttr (el:Element, op:AttrOp, author:Map<string, string>) {
    if (op.value === null) {
        el.removeAttribute(op.name)
        author.delete(op.name)
    } else {
        el.setAttribute(op.name, op.value)
        author.set(op.name, op.value)
    }
}

interface Observed {
    value:string;
    defaultValue:string;
    contenteditable:string|null;
    tabindex:string|null;
    validity:Record<string, boolean>;
    checkValidity:boolean;
    formData:FormDataEntryValue[];
    lastChild:string|null;
    empty:boolean;
    ariaReadOnly:string|null;
    ariaRequired:string|null;
    ariaPlaceholder:string|null;
    dom:string;
}

function observe (
    el:Host,
    internals:ElementInternals,
    form:HTMLFormElement
):Observed {
    return {
        value:el.value,
        defaultValue:el.defaultValue,
        contenteditable:el.getAttribute('contenteditable'),
        tabindex:el.getAttribute('tabindex'),
        validity:validityOf(el),
        checkValidity:el.checkValidity(),
        formData:new FormData(form).getAll('n'),
        lastChild:el.lastChild?.nodeName ?? null,
        empty:matchesEmpty(el),
        ariaReadOnly:internals.ariaReadOnly,
        ariaRequired:internals.ariaRequired,
        ariaPlaceholder:internals.ariaPlaceholder,
        dom:serializeNodes(contentNodes(el)),
    }
}

/**
 * `state`: the re-inserted host's observable state equals a fresh twin's,
 * before and after a form reset. `history`: its new undo history is
 * rooted at the re-inserted value.
 */
type ReinsertCheck = 'state'|'history'

async function reinsertCase (
    tc:TestCase,
    d:Domain,
    check:ReinsertCheck = 'state'
) {
    const style = addStyle()
    const formA = newForm()
    const formB = newForm()
    const formT = newForm()
    const author = new Map<string, string>()
    const { el, internals } = createHost({ id:uid('re') })
    const twin = createHost({ id:uid('re-twin') })
    try {
        const startAttrs = tc.draw(gs.arrays(attrOp, { maxSize:4 }),
            'attributes')
        for (const op of startAttrs) applyAttr(el, op, author)
        const d0 = tc.draw(d.children, 'default (children)')
        el.textContent = d0
        formA.appendChild(el)
        let _expected = normalizeAndTrim(d0)
        // The last `value =` input, which the twin is given as well.
        let setterInput:string|null = null

        const v1 = tc.draw(gs.optional(d.value), 'value after connect')
        if (v1 !== null) {
            el.value = v1
            _expected = normalizeNewlines(v1)
            setterInput = v1
        }
        const custom = tc.draw(gs.sampledFrom(['', 'bad']),
            'setCustomValidity')
        if (custom) el.setCustomValidity(custom)
        await settle()

        el.remove()
        const k = tc.draw(gs.integers({ minValue:0, maxValue:2 }),
            'microtasks before re-insert')
        for (let i = 0; i < k; i++) await micro()
        const detached = tc.draw(gs.arrays(attrOp, { maxSize:4 }),
            'attributes while detached')
        // AGENTS.md: a tabindex the page removes is the page's, and the
        // element does not put its own back. Only a live setup sees the
        // removal (k = 0, no teardown yet), so only then does the twin
        // get the same removal after it connects.
        let pageRemovedTab = false
        for (const op of detached) {
            if (op.name === 'tabindex') {
                // A second removal finds no attribute, and the first one
                // still made it the page's.
                pageRemovedTab = op.value === null &&
                    (pageRemovedTab ||
                        (k === 0 && el.hasAttribute('tabindex')))
            } else if (op.name === 'readonly' || op.name === 'disabled') {
                // A live setup re-decides its own tabindex on these.
                if (k === 0) pageRemovedTab = false
            }
            applyAttr(el, op, author)
        }
        const v2 = tc.draw(gs.optional(d.value), 'value while detached')
        if (v2 !== null) {
            el.value = v2
            _expected = normalizeNewlines(v2)
            setterInput = v2
        }
        const d2 = tc.draw(gs.optional(d.value),
            'defaultValue while detached')
        if (d2 !== null) el.defaultValue = d2
        const dest = tc.draw(gs.sampledFrom(['same form', 'other form']),
            'insert into')
        const form = dest === 'same form' ? formA : formB
        form.appendChild(el)
        await settle()

        // The fresh twin: the page's attributes and calls, nothing else.
        for (const [name, value] of author) {
            twin.el.setAttribute(name, value)
        }
        twin.el.textContent = d0
        formT.appendChild(twin.el)
        await settle()
        if (pageRemovedTab) twin.el.removeAttribute('tabindex')
        if (setterInput !== null) twin.el.value = setterInput
        if (d2 !== null) twin.el.defaultValue = d2
        if (custom) twin.el.setCustomValidity(custom)
        await settle()

        if (check === 'state') {
            assertEqual(observe(el, internals, form),
                observe(twin.el, twin.internals, formT),
                're-inserted host vs fresh twin')
        }

        // A reset restores the default, wherever it was set.
        form.reset()
        formT.reset()
        if (check === 'state') {
            assertEqual(observe(el, internals, form),
                observe(twin.el, twin.internals, formT),
                'after form.reset()')
            return
        }

        // The new history is rooted at the re-inserted value: one undo
        // after one edit gives the value back, as on the fresh twin.
        if (el.getAttribute('contenteditable') !== null) {
            const before = el.value
            await typeAt(el, 0, 'x')
            el.dispatchEvent(modKey('z'))
            assertEqual(el.value, before, 'undo after one edit')
        }
    } finally {
        el.remove()
        twin.el.remove()
        formA.remove()
        formB.remove()
        formT.remove()
        style.remove()
        await settle()
    }
}

const REINSERT = 'element-reinsert-state-equals-fresh'
prop(`${REINSERT}: a re-inserted host matches a fresh one`,
    tc => reinsertCase(tc, FULL), 0.3)
prop(`${REINSERT} (history): one undo after one edit on a re-inserted ` +
    'host gives its value back',
tc => reinsertCase(tc, FULL, 'history'), 0.15)

// ---------------------------------------------------------------------
// element-readonly-disabled-toggle-state-model
// ---------------------------------------------------------------------

interface EditModel {
    readonly:boolean;
    disabledAttr:boolean;
    fieldset:boolean;
    tabindex:string|null;
    own:boolean;
}

const isDisabled = (m:EditModel) => m.disabledAttr || m.fieldset

/**
 * AGENTS.md "Accessibility": contenteditable only when neither
 * disabled nor readonly; a readonly, enabled host gets `tabindex="0"`
 * when it has none; it only removes a tabindex it added itself, and a
 * page write or removal makes the attribute the page's.
 */
function reconcile (m:EditModel):void {
    if (isDisabled(m)) {
        if (m.own) {
            m.tabindex = null
            m.own = false
        }
    } else if (m.readonly) {
        if (m.tabindex === null) {
            m.tabindex = '0'
            m.own = true
        }
    } else if (m.own) {
        m.tabindex = null
        m.own = false
    }
}

type EditOp = 'readonly'|'disabled'|'fieldset'|'writeTab'|'removeTab'|
    'reinsert'

async function editCase (tc:TestCase) {
    const form = newForm()
    const fieldset = document.createElement('fieldset')
    form.appendChild(fieldset)
    const { el, internals } = createHost({ id:uid('ed') })
    const twin = document.createElement('textarea')
    try {
        const required = tc.draw(gs.booleans(), 'required')
        el.toggleAttribute('required', required)
        twin.required = required
        const m:EditModel = {
            readonly:tc.draw(gs.booleans(), 'readonly'),
            disabledAttr:tc.draw(gs.booleans(), 'disabled'),
            fieldset:tc.draw(gs.booleans(), 'fieldset disabled'),
            tabindex:tc.draw(gs.sampledFrom([null, '0', '-1', '3']),
                'author tabindex'),
            own:false,
        }
        const value = tc.draw(gs.sampledFrom(['', 'a']), 'value')
        el.textContent = value
        twin.value = value
        fieldset.disabled = m.fieldset
        for (const t of [el, twin]) {
            if (m.readonly) t.setAttribute('readonly', '')
            if (m.disabledAttr) t.setAttribute('disabled', '')
        }
        if (m.tabindex !== null) el.setAttribute('tabindex', m.tabindex)
        fieldset.append(el, twin)
        reconcile(m)
        await settle()

        const check = (where:string) => {
            assertEqual({
                contenteditable:el.hasAttribute('contenteditable'),
                tabindex:el.getAttribute('tabindex'),
                ariaReadOnly:internals.ariaReadOnly,
                checkValidity:el.checkValidity(),
            }, {
                contenteditable:!isDisabled(m) && !m.readonly,
                tabindex:m.tabindex,
                ariaReadOnly:m.readonly ? 'true' : 'false',
                checkValidity:twin.checkValidity(),
            }, where)
        }
        check('after connect')

        const steps = tc.draw(gs.integers({ minValue:0, maxValue:12 }),
            'steps')
        for (let i = 0; i < steps; i++) {
            const op = tc.draw(gs.sampledFrom<EditOp>([
                'readonly', 'disabled', 'fieldset', 'writeTab',
                'removeTab', 'reinsert',
            ]), 'op')
            const wasDisabled = isDisabled(m)
            switch (op) {
                case 'readonly':
                    m.readonly = !m.readonly
                    for (const t of [el, twin]) {
                        t.toggleAttribute('readonly', m.readonly)
                    }
                    reconcile(m)
                    break
                case 'disabled':
                    m.disabledAttr = !m.disabledAttr
                    for (const t of [el, twin]) {
                        t.toggleAttribute('disabled', m.disabledAttr)
                    }
                    if (isDisabled(m) !== wasDisabled) reconcile(m)
                    break
                case 'fieldset':
                    m.fieldset = !m.fieldset
                    fieldset.disabled = m.fieldset
                    if (isDisabled(m) !== wasDisabled) reconcile(m)
                    break
                case 'writeTab': {
                    const t = tc.draw(gs.sampledFrom(['0', '-1', '3']),
                        'tabindex')
                    el.setAttribute('tabindex', t)
                    m.tabindex = t
                    m.own = false
                    break
                }
                case 'removeTab':
                    el.removeAttribute('tabindex')
                    m.tabindex = null
                    m.own = false
                    break
                case 'reinsert': {
                // Each step that changes whether the host is disabled
                // reaches the live setup, as on a connected host.
                    const step = (change:() => void) => {
                        const was = isDisabled(m)
                        change()
                        if (isDisabled(m) !== was) reconcile(m)
                    }
                    const inFieldset = m.fieldset
                    el.remove()
                    // Outside the fieldset its `disabled` no longer applies.
                    step(() => { m.fieldset = false })
                    await settle()
                    fieldset.insertBefore(el, twin)
                    // Setup again: the tabindex it added is still its own.
                    reconcile(m)
                    step(() => { m.fieldset = inFieldset })
                    break
                }
            }
            await settle()
            check(`after step ${i} (${op})`)
        }
    } finally {
        el.remove()
        form.remove()
        await settle()
    }
}

const EDIT = 'element-readonly-disabled-toggle-state-model'
prop(`${EDIT}: editability follows a pure model`, editCase, 0.3)

// ---------------------------------------------------------------------
// element-early-props-match-textarea
// ---------------------------------------------------------------------

/** What a page may assign: strings, and the non-strings D13 names. */
const NON_STRINGS:unknown[] = [null, undefined, 5, 0, true]

type PostOp = ['value'|'defaultValue', unknown]|['reset', null]

/** Run `fn`, giving its result or the name of what it threw. */
function attempt (fn:() => void):string {
    try {
        fn()
        return 'ok'
    } catch (err) {
        return err instanceof Error ? `threw ${err.name}` : 'threw'
    }
}

/** A write to the twin textarea, with the element's documented rules. */
function twinWrite (
    ta:HTMLTextAreaElement,
    key:'value'|'defaultValue',
    v:unknown,
    connected:boolean
):string {
    return attempt(() => {
        if (key === 'value') {
            // README "Properties": the setter keeps leading newlines,
            // as a textarea's does.
            ta.value = v as string
            return
        }
        // The textarea keeps a CR in `defaultValue` (its `value` has
        // LF); the element's line ends are LF everywhere.
        const keep = ta.value
        ta.defaultValue = v as string
        ta.defaultValue = normalizeNewlines(ta.defaultValue)
        // README: setting `defaultValue` takes effect on the next form
        // reset, so once connected it does not change `value`.
        if (connected) ta.value = keep
    })
}

async function earlyPropsCase (tc:TestCase, values:Values) {
    // Every write here is a setter, never a host's children.
    const formE = newForm()
    const formT = newForm()
    const { el } = createHost({ id:uid('early'), name:'n' })
    const ta = document.createElement('textarea')
    ta.name = 'n'
    const pv:gs.PrintableGenerator<unknown> =
        gs.oneOf<unknown>(values, gs.sampledFrom(NON_STRINGS))
    const write = gs.tuples(
        gs.sampledFrom(['value', 'defaultValue'] as const),
        pv
    )
    const post:gs.PrintableGenerator<PostOp> = gs.oneOf<PostOp>(
        write as gs.PrintableGenerator<PostOp>,
        gs.just<PostOp>(['reset', null])
    )
    try {
        const compare = (where:string) => {
            assertEqual({
                value:el.value,
                defaultValue:el.defaultValue,
            }, {
                value:ta.value,
                defaultValue:ta.defaultValue,
            }, where)
        }
        const compareForm = (where:string) => {
            compare(where)
            assertEqual(new FormData(formE).getAll('n'),
                new FormData(formT).getAll('n'), `${where}: FormData`)
            assertEqual(el.textContent, el.value,
                `${where}: textContent is the value`)
        }

        const pre = tc.draw(gs.arrays(write, { maxSize:4 }),
            'writes before connect')
        for (const [key, v] of pre) {
            const e = attempt(() => {
                (el as unknown as Record<string, unknown>)[key] = v
            })
            const t = twinWrite(ta, key, v, false)
            assertEqual(e, t, `pre-connect ${key} write outcome`)
        }
        compare('before connect')
        const before = el.value

        formE.appendChild(el)
        formT.appendChild(ta)
        assertEqual(el.value, before, 'value does not flip on connect')
        compareForm('after connect')

        const later = tc.draw(gs.arrays(post, { maxSize:3 }),
            'after connect')
        for (const [i, [kind, v]] of later.entries()) {
            if (kind === 'reset') {
                formE.reset()
                formT.reset()
            } else {
                const e = attempt(() => {
                    (el as unknown as Record<string, unknown>)[kind] = v
                })
                const t = twinWrite(ta, kind, v, true)
                assertEqual(e, t, `post-connect ${kind} write outcome`)
            }
            compareForm(`after post step ${i} (${kind})`)
        }

        // A second connect must not bring back the early props.
        el.remove()
        await settle()
        formE.appendChild(el)
        compareForm('after re-insert')
    } finally {
        el.remove()
        formE.remove()
        formT.remove()
        await settle()
    }
}

const EARLY = 'element-early-props-match-textarea'
prop(`${EARLY}: props set before setup behave like a textarea`,
    tc => earlyPropsCase(tc, FULL.value), 0.3)

// ---------------------------------------------------------------------
// ssr-hydration-value-roundtrip
// ---------------------------------------------------------------------

/** Atoms that look like markup or entities once inside HTML. */
const HOSTILE = [
    '<img src=x onerror="window.__xss=1">', '<script>window.__xss=1' +
        '</script>', '&amp;', '&lt;', '&#0;', '</markdown-area>',
    '<textarea>', '\u0000', '\r', '\r\n', ' ', '<!--', ']]>',
]

const hydrateValue = gs.tuples(
    gs.integers({ minValue:0, maxValue:3 }),
    gs.arrays(gs.oneOf(markdown, gs.sampledFrom(HOSTILE)),
        { maxSize:3 })
).map(([n, parts]) => '\n'.repeat(n) + parts.join(''))

/** Text the HTML parser cannot end a `<textarea>` on. */
function textareaSafe (v:string):string {
    return v.replace(/<\/textarea/gi, '&lt;/textarea')
}

function badElements (el:Element):string[] {
    const bad:string[] = []
    for (const node of el.querySelectorAll('*')) {
        if (node === el.lastChild && node instanceof HTMLBRElement) {
            continue
        }
        const classes = Array.from(node.classList)
        const ok = node.localName === 'span' && classes.length > 0 &&
            classes.every(c => c.startsWith('md-'))
        if (!ok) bad.push(node.outerHTML.slice(0, 60))
    }
    return bad
}

type XssWindow = { __xss?:unknown }

/**
 * `value`: the hydrated value equals what a textarea parsed from the same
 * text holds. `markup`: hydration leaves only the element's own spans in
 * the host and runs no script from the text.
 */
async function hydrateCase (
    tc:TestCase,
    check:'value'|'markup' = 'value'
):Promise<void> {
    const form = newForm()
    const box = document.createElement('div')
    delete (window as XssWindow).__xss
    try {
        const shape = tc.draw(gs.sampledFrom(
            ['server render', 'fallback textarea'] as const
        ), 'shape')
        const v = tc.draw(hydrateValue, 'children')
        const id = uid('ssr')
        const twinId = uid('ssr-twin')
        if (shape === 'server render') {
            box.innerHTML = MarkdownArea.render({}, {
                attrs:{ id, name:'n' },
                children:v,
            }) + `<textarea id="${twinId}">${escapeHtml(v)}</textarea>`
        } else {
            const text = textareaSafe(v)
            box.innerHTML = `<markdown-area id="${id}" name="n">` +
                `<textarea name="n">${text}</textarea></markdown-area>` +
                `<textarea id="${twinId}">${text}</textarea>`
        }
        form.appendChild(box)
        const el = box.querySelector(`#${id}`) as Host
        const twin = box.querySelector(`#${twinId}`) as HTMLTextAreaElement
        assert(el && twin, 'markup parsed into a host and a twin')
        await settle()

        if (check === 'markup') {
            // An event handler (an image error) runs a task or more later.
            await task()
            await task()
            assertEqual(badElements(el), [], 'elements in the hydrated host')
            assert(!(window as XssWindow).__xss, 'no script ran')
            return
        }

        // README: the value is the text, one leading newline dropped,
        // as a <textarea> holding the same text would submit it.
        assertEqual({
            value:el.value,
            defaultValue:el.defaultValue,
            formData:new FormData(form).getAll('n'),
        }, {
            value:twin.value,
            defaultValue:twin.value,
            formData:[twin.value],
        }, 'hydrated host vs a textarea parsed from the same text')
        if (shape === 'server render') {
            // U+0000 reads back as U+FFFD, as in the textarea.
            assertEqual(el.value,
                normalizeAndTrim(v).replace(/\0/g, '\ufffd'),
                'hydrated value vs the given children')
        }
    } finally {
        box.remove()
        form.remove()
        await settle()
        delete (window as XssWindow).__xss
    }
}

const SSR = 'ssr-hydration-value-roundtrip'
prop(`${SSR}: server markup and fallback textareas hydrate to the ` +
    'no-JS value', tc => hydrateCase(tc), 0.3)
prop(`${SSR} (markup safety): hydration leaves only the element's spans ` +
    'and runs no script', tc => hydrateCase(tc, 'markup'), 0.2)

// ---------------------------------------------------------------------
// two-hosts-state-isolation
// ---------------------------------------------------------------------

type IsoOp = 'focus'|'setSel'|'select'|'rangeAt'|'rangeSel'|'type'|
    'script'|'undo'|'setValue'|'custom'|'reinsert'

/**
 * Ops that move focus to their host on purpose. `select()` focuses a
 * textarea too (Chromium); `setSelectionRange` and `setRangeText` do not.
 * Undo is a key press, so it goes to the focused host.
 */
const TAKES_FOCUS:IsoOp[] = ['focus', 'select', 'type', 'script', 'undo']

interface Snapshot {
    value:string;
    selection:[number, number];
    focused:boolean;
    formEntry:FormDataEntryValue|undefined;
    validity:Record<string, boolean>;
    dom:string;
}

function snapshot (
    hosts:Host[],
    j:number,
    form:HTMLFormElement
):Snapshot {
    const el = hosts[j]
    const name = el.getAttribute('name') ?? ''
    // Hosts sharing a name submit in DOM order.
    const same = Array.from<Element>(
        form.querySelectorAll('markdown-area')
    )
        .filter(h => h.getAttribute('name') === name)
    return {
        value:el.value,
        selection:[el.selectionStart, el.selectionEnd],
        focused:document.activeElement === el,
        formEntry:new FormData(form).getAll(name)[same.indexOf(el)],
        validity:validityOf(el),
        dom:serializeNodes(contentNodes(el)),
    }
}

async function isolationCase (
    tc:TestCase,
    d:Domain,
) {
    const style = addStyle()
    const form = newForm()
    const hosts:Host[] = []
    try {
        const count = tc.draw(gs.integers({ minValue:2, maxValue:3 }),
            'hosts')
        const shared = tc.draw(gs.booleans(), 'shared name')
        for (let i = 0; i < count; i++) {
            const attrs:Record<string, string> = {
                id:uid('iso'),
                name:shared ? 'n' : `n${i}`,
            }
            const extra = tc.draw(gs.sampledFrom(
                ['', 'required', 'minlength', 'maxlength']
            ), `host ${i} constraint`)
            if (extra === 'required') attrs.required = ''
            if (extra === 'minlength' || extra === 'maxlength') {
                attrs[extra] = String(tc.draw(gs.integers({
                    minValue:0,
                    maxValue:10,
                }), `host ${i} ${extra}`))
            }
            const { el } = createHost(attrs)
            el.textContent = tc.draw(d.children, `host ${i} default`)
            form.appendChild(el)
            hosts.push(el)
        }

        const steps = tc.draw(gs.integers({ minValue:1, maxValue:10 }),
            'steps')
        for (let step = 0; step < steps; step++) {
            await frame()
            const i = tc.draw(gs.integers({
                minValue:0,
                maxValue:count - 1,
            }), 'target')
            const op = tc.draw(gs.sampledFrom<IsoOp>([
                'focus', 'setSel', 'select', 'rangeAt', 'rangeSel',
                'type', 'script', 'undo', 'setValue', 'custom',
                'reinsert',
            ]), 'op')
            const before = hosts.map((_, j) => snapshot(hosts, j, form))
            const el = hosts[i]
            const len = el.value.length
            const offset = gs.integers({ minValue:0, maxValue:len })
            switch (op) {
                case 'focus':
                    el.focus()
                    break
                case 'setSel': {
                    const a = tc.draw(offset, 'start')
                    const b = tc.draw(offset, 'end')
                    el.setSelectionRange(Math.min(a, b), Math.max(a, b))
                    break
                }
                case 'select':
                    el.select()
                    break
                case 'rangeAt': {
                    const a = tc.draw(offset, 'start')
                    const b = tc.draw(offset, 'end')
                    el.setRangeText(tc.draw(inlineText, 'text'),
                        Math.min(a, b), Math.max(a, b))
                    break
                }
                case 'rangeSel':
                    el.setRangeText(tc.draw(inlineText, 'text'))
                    break
                case 'type':
                    await typeAt(el, tc.draw(offset, 'at'),
                        tc.draw(gs.sampledFrom(['x', ' ', 'é']), 'ch'))
                    break
                case 'script': {
                    const at = tc.draw(offset, 'at')
                    el.focus()
                    el.setSelectionRange(at, at)
                    await task()
                    document.execCommand('insertText', false,
                        tc.draw(inlineText, 'text'))
                    break
                }
                case 'undo':
                    el.focus()
                    el.dispatchEvent(modKey('z'))
                    break
                case 'setValue':
                    el.value = tc.draw(d.value, 'value')
                    break
                case 'custom':
                    el.setCustomValidity(tc.draw(gs.sampledFrom(['', 'bad']),
                        'message'))
                    break
                case 'reinsert': {
                    const next = el.nextSibling
                    el.remove()
                    await settle()
                    form.insertBefore(el, next)
                    break
                }
            }
            for (let j = 0; j < count; j++) {
                if (j === i) continue
                const was = before[j]
                const now = snapshot(hosts, j, form)
                if (TAKES_FOCUS.includes(op)) now.focused = was.focused
                assertEqual(now, was,
                    `host ${j} after ${op} on host ${i} (step ${step})`)
            }
        }
    } finally {
        for (const h of hosts) h.remove()
        form.remove()
        style.remove()
        await settle()
    }
}

const ISO = 'two-hosts-state-isolation'
prop(`${ISO}: an op on one host never changes another`,
    tc => isolationCase(tc, FULL), 0.1)
