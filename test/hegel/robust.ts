/**
 * Hegel properties for the element's robustness against the page and
 * against its own long runs: foreign writes to the host's children, a
 * setup that throws midway, a page's `execCommand` that throws after it
 * edited, and per-host resources over long op sequences (catalog
 * gap-fill entries in antithesis/scratchbook/discovery/gapfill-dom.md and
 * gapfill-machine-anchors.md). Browser only.
 *
 * Run alone with
 *   node test/hegel/build-browser.mjs test/hegel/robust.entry.ts |
 *       npx tapout -t 3600000
 *
 * Every case builds its hosts and forms inside `try` and removes them,
 * restores the highlighter (`useHighlighter(null)`) and every patched
 * global in `finally`: Hegel reruns the body while shrinking.
 *
 * `Document.prototype.execCommand` is replaced at import by a transparent
 * Proxy that can be armed, for one call, to throw before or after the
 * real command. `src/script-edit.ts` takes the prototype's function at
 * the first setup and calls it from its wrapper, so the Proxy must be in
 * place before any host is set up; module evaluation precedes every test,
 * so any import order works. Unarmed it only forwards, and
 * `Function.prototype.toString` still reports native code for it, so
 * suites that take `execCommand` at import see a native edit.
 */
import * as gs from '@hegeldev/hegel/generators'
import { type TestCase } from '@hegeldev/hegel'
import 'microtags/render-support'
import {
    useHighlighter,
    type Highlighter,
    type MarkdownAreaElement,
} from '../../src/index.js'
import { renderPreview } from '../../src/live-preview.js'
import { serializeNodes } from '../../src/serialize.js'
import {
    propertyAsync as register,
    assert,
    assertEqual,
    type PropertyOptions,
} from './_property.js'
import { markdown, markdownLF, inlineText } from './_generators.js'
import stylesheet from '../../src/index.css'

type Host = MarkdownAreaElement
type TC = TestCase

/**
 * Set `globalThis.HEGEL_ONLY` (before this module loads) to a prefix to
 * register only the properties whose name starts with it.
 */
const ONLY = (globalThis as { HEGEL_ONLY?:string }).HEGEL_ONLY

function propertyAsync (
    name:string,
    fn:(tc:TC) => Promise<void>,
    opts:PropertyOptions,
):void {
    if (ONLY && !name.startsWith(ONLY)) return
    register(name, fn, opts)
}

// ---------------------------------------------------------------------
// The flaky `execCommand`
// ---------------------------------------------------------------------

const COMMAND_FAULT = 'hegel-robust: injected execCommand fault'

type ThrowAt = 'before'|'after'

const rawExec = Document.prototype.execCommand
let flaky:ThrowAt|null = null
let flakyCalls = 0

Document.prototype.execCommand = new Proxy(rawExec, {
    apply (target, thisArg, args) {
        const mode = flaky
        // One shot: only the call it was armed for throws.
        if (mode) {
            flaky = null
            flakyCalls++
        }
        if (mode === 'before') throw new Error(COMMAND_FAULT)
        const result = Reflect.apply(target, thisArg, args)
        if (mode === 'after') throw new Error(COMMAND_FAULT)
        return result
    },
})

/** A keystroke-like edit: the native command, outside the wrapper. */
function userEdit (command:string, value?:string):boolean {
    return rawExec.call(document, command, false, value)
}

/** A page's edit: goes through the element's script-edit handler. */
function scriptEdit (command:string, value?:string):boolean {
    return document.execCommand(command, false, value)
}

// ---------------------------------------------------------------------
// Waits, hosts, DOM helpers
// ---------------------------------------------------------------------

const rawRaf = window.requestAnimationFrame.bind(window)
const rawCancelRaf = window.cancelAnimationFrame.bind(window)

const frame = () => new Promise<void>(resolve => rawRaf(() => resolve()))
const task = () => new Promise<void>(resolve => setTimeout(resolve, 0))

/** microtags tears a removed host down one microtask later. */
async function micro ():Promise<void> {
    for (let i = 0; i < 3; i++) await Promise.resolve()
}

/** Two frames and a task with no op: a queued re-style has run. */
async function quiet ():Promise<void> {
    await micro()
    await frame()
    await frame()
    await task()
}

let seq = 0
function uid (prefix:string):string {
    seq++
    return `hegel-robust-${prefix}-${seq}`
}

function isSetUp (el:Element):boolean {
    return Object.prototype.hasOwnProperty.call(el, 'value')
}

/** Create and connect a host; setup runs on connect. */
function makeHost (
    parent:Node,
    attrs:Record<string, string> = {},
):Host {
    const el = document.createElement('markdown-area') as Host
    el.id = uid('host')
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
    parent.appendChild(el)
    assert(isSetUp(el), 'harness: host set up on connect')
    return el
}

function newForm ():HTMLFormElement {
    const form = document.createElement('form')
    form.id = uid('form')
    document.body.appendChild(form)
    return form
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

function isMac ():boolean {
    return navigator.platform.indexOf('Mac') !== -1
}

function undoKey ():KeyboardEvent {
    return new KeyboardEvent('keydown', {
        key:'z',
        ctrlKey:!isMac(),
        metaKey:isMac(),
        bubbles:true,
        cancelable:true,
    })
}

function enterKey ():KeyboardEvent {
    return new KeyboardEvent('keydown', {
        key:'Enter',
        bubbles:true,
        cancelable:true,
    })
}

/** Focus the host and select `[a, b]`; wait so `selectionchange` runs. */
async function select (el:Host, a:number, b:number):Promise<void> {
    el.focus()
    el.setSelectionRange(a, b)
    await task()
}

const graphemes = new Intl.Segmenter(undefined, { granularity:'grapheme' })

/** Offsets in `s` between grapheme clusters, where a caret can be. */
function caretStops (s:string):number[] {
    const stops = [0]
    for (const g of graphemes.segment(s)) {
        stops.push(g.index + g.segment.length)
    }
    return stops
}

function drawRange (tc:TC, len:number, label:string):[number, number] {
    const off = gs.integers({ minValue:0, maxValue:len })
    const a = tc.draw(off, label + 'Start')
    const b = tc.draw(off, label + 'End')
    return a <= b ? [a, b] : [b, a]
}

/** The host's children without the `<br>` that ends its last line. */
function contentNodes (el:Element):Node[] {
    const nodes = Array.from(el.childNodes)
    const last = nodes[nodes.length - 1]
    if (last instanceof HTMLBRElement) nodes.pop()
    return nodes
}

/**
 * Elements a render never writes: anything but a span, and a `<br>`
 * other than the line end.
 */
function foreignElements (el:Element):string[] {
    const out:string[] = []
    for (const e of Array.from(el.querySelectorAll('*'))) {
        if (e.localName === 'span') continue
        if (e === el.lastChild && e.localName === 'br') continue
        out.push(e.localName)
    }
    return out
}

function textNodes (root:Node):Text[] {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
    const out:Text[] = []
    while (walker.nextNode()) out.push(walker.currentNode as Text)
    return out
}

function elementCount (root:Element):number {
    return root.querySelectorAll('*').length
}

function matchesEmpty (el:Element):boolean {
    try {
        return el.matches(':state(empty)')
    } catch {
        return false
    }
}

function formValue (form:HTMLFormElement, name:string):unknown {
    return new FormData(form).get(name)
}

/**
 * The constraint flags the element reports for `v`, in its documented
 * priority (AGENTS.md, "Constraint validation"; no custom error). README
 * "Attributes": `tooShort` when the value is non-empty and shorter; a
 * longer value "is kept and reports `tooLong`".
 */
function expectedValidity (
    v:string,
    c:Constraints,
):Record<string, boolean> {
    const valueMissing = c.required && v === ''
    const tooShort = !valueMissing && c.minlength > 0 && v.length > 0 &&
        v.length < c.minlength
    const tooLong = !valueMissing && !tooShort && c.maxlength !== null &&
        v.length > c.maxlength
    return {
        valid:!valueMissing && !tooShort && !tooLong,
        valueMissing,
        tooShort,
        tooLong,
    }
}

function validityOf (el:Host):Record<string, boolean> {
    const v = el.validity
    return {
        valid:v.valid,
        valueMissing:v.valueMissing,
        tooShort:v.tooShort,
        tooLong:v.tooLong,
    }
}

// ---------------------------------------------------------------------
// Counting highlighter and resource probes
// ---------------------------------------------------------------------

interface Counting extends Highlighter {
    live:Set<() => void>;
    notify():void;
}

function countingHighlighter ():Counting {
    const live = new Set<() => void>()
    return {
        live,
        highlight:() => null,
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

interface Probe {
    /** `selectionchange` listeners added to `document` and not removed. */
    selection:Set<unknown>;
    /** Observers observing a host and not disconnected. */
    observers:Set<MutationObserver>;
    /** Per host, the observer of its subtree (`watchEdits`). */
    subtree:Map<Element, MutationObserver>;
    /** Records delivered to an observer since its last `takeRecords`. */
    delivered:Map<MutationObserver, number>;
    /** Frames requested and neither run nor cancelled. */
    frames:Set<number>;
    restore():void;
}

/**
 * Count, for the duration of one case, what hosts register: document
 * `selectionchange` listeners, MutationObservers on hosts (the test
 * runner observes too, so only host targets count), records delivered
 * to them, and pending frames. Only what is created during the case is
 * seen.
 */
function installProbe ():Probe {
    // `src/` calls these from the prototype (ADR-033), so a member put on
    // `document` itself would see nothing.
    const events = EventTarget.prototype
    const addEL = events.addEventListener
    const rmEL = events.removeEventListener
    const RawMO = window.MutationObserver
    const observe = RawMO.prototype.observe
    const disconnect = RawMO.prototype.disconnect
    const p:Probe = {
        selection:new Set(),
        observers:new Set(),
        subtree:new Map(),
        delivered:new Map(),
        frames:new Set(),
        restore () {
            events.addEventListener = addEL
            events.removeEventListener = rmEL
            RawMO.prototype.observe = observe
            RawMO.prototype.disconnect = disconnect
            window.MutationObserver = RawMO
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
    class CountingObserver extends RawMO {
        constructor (callback:MutationCallback) {
            super((records, observer) => {
                // A record of an observed host's own attribute is not an
                // edit of its children: the element drops it.
                const edits = records.filter(r => !(r.type === 'attributes' &&
                    (r.target as Element).localName === 'markdown-area'))
                p.delivered.set(observer,
                    (p.delivered.get(observer) ?? 0) + edits.length)
                callback(records, observer)
            })
        }

        takeRecords ():MutationRecord[] {
            p.delivered.set(this, 0)
            return super.takeRecords()
        }
    }
    window.MutationObserver = CountingObserver
    RawMO.prototype.observe = function (
        this:MutationObserver,
        target:Node,
        options?:MutationObserverInit
    ) {
        if ((target as Element).localName === 'markdown-area') {
            p.observers.add(this)
            if (options?.subtree) p.subtree.set(target as Element, this)
        }
        return observe.call(this, target, options)
    }
    RawMO.prototype.disconnect = function (this:MutationObserver) {
        p.observers.delete(this)
        return disconnect.call(this)
    }
    window.requestAnimationFrame = (cb:FrameRequestCallback) => {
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

// =====================================================================
// foreign-dom-write-converges-or-resyncs
// =====================================================================

type Foreign = 'element'|'text'|'data'|'removeSpan'|'textContent'|
    'reinsert'|'removeLineEnd'

const FOREIGN:Foreign[] = [
    'element', 'text', 'data', 'removeSpan', 'textContent', 'reinsert',
    'removeLineEnd',
]

/**
 * Inline elements a translator, spellchecker or framework adds, and a
 * `<br>` that is not the line end.
 */
const FOREIGN_TAGS = ['b', 'font', 'em', 'mark', 'i', 'strong', 'br']

const foreignText = gs.oneOf(inlineText, markdownLF)

/**
 * One write to the host's children by something other than the element:
 * insert an element or a Text node, set the data of an inner Text node,
 * remove a span, set `textContent`, or set it on a host removed and
 * inserted again in the same task (the old setup is kept).
 */
function foreignWrite (tc:TC, el:Host):Foreign {
    const op = tc.draw(gs.sampledFrom(FOREIGN), 'write')
    if (op === 'element' || op === 'text') {
        const at = tc.draw(gs.integers({
            minValue:0,
            maxValue:el.childNodes.length,
        }), 'at')
        const text = tc.draw(inlineText, 'text')
        let node:Node
        if (op === 'element') {
            const e = document.createElement(
                tc.draw(gs.sampledFrom(FOREIGN_TAGS), 'tag'))
            // A `<br>` is void: no parser or editor gives it text.
            if (e.localName !== 'br') e.textContent = text
            node = e
        } else {
            node = document.createTextNode(text)
        }
        el.insertBefore(node, el.childNodes[at] ?? null)
    } else if (op === 'data') {
        const texts = textNodes(el)
        if (texts.length) {
            const i = tc.draw(gs.integers({
                minValue:0,
                maxValue:texts.length - 1,
            }), 'textNode')
            texts[i].data = tc.draw(inlineText, 'data')
        }
    } else if (op === 'removeSpan') {
        const spans = Array.from(el.querySelectorAll('span'))
        if (spans.length) {
            const i = tc.draw(gs.integers({
                minValue:0,
                maxValue:spans.length - 1,
            }), 'span')
            spans[i].remove()
        }
    } else if (op === 'removeLineEnd') {
        if (el.lastChild instanceof HTMLBRElement) el.lastChild.remove()
    } else if (op === 'textContent') {
        el.textContent = tc.draw(foreignText, 'textContent')
    } else {
        const parent = el.parentNode
        assert(parent, 'harness: host has a parent')
        el.remove()
        el.textContent = tc.draw(foreignText, 'textContent')
        parent.appendChild(el)
    }
    return op
}

interface Constraints {
    required:boolean;
    minlength:number;
    maxlength:number|null;
}

function drawConstraints (tc:TC):Constraints {
    return {
        required:tc.draw(gs.booleans(), 'required'),
        minlength:tc.draw(gs.integers({ minValue:0, maxValue:5 }),
            'minlength'),
        maxlength:tc.draw(gs.optional(gs.integers({
            minValue:0,
            maxValue:40,
        })), 'maxlength'),
    }
}

function constraintAttrs (c:Constraints):Record<string, string> {
    const attrs:Record<string, string> = { name:'n' }
    if (c.required) attrs.required = ''
    if (c.minlength) attrs.minlength = String(c.minlength)
    if (c.maxlength !== null) attrs.maxlength = String(c.maxlength)
    return attrs
}

/**
 * Clauses 1-4 of the invariant: only spans, Text and one trailing
 * `<br>`; form value, validity and `:state(empty)` agree with the text.
 */
function checkConsistent (
    el:Host,
    form:HTMLFormElement,
    c:Constraints,
    where:string,
):void {
    const v = el.value
    assertEqual(foreignElements(el), [], `${where}: foreign elements`)
    assert(el.lastChild instanceof HTMLBRElement,
        `${where}: the host's last child is the line-end <br> ` +
        `(children: ${JSON.stringify(Array.from(el.childNodes)
            .map(n => n.nodeName))})`)
    assertEqual(formValue(form, 'n'), v, `${where}: form value vs value`)
    assertEqual(validityOf(el), expectedValidity(v, c),
        `${where}: validity of ${JSON.stringify(v)}`)
    assertEqual(matchesEmpty(el), v === '', `${where}: :state(empty)`)
}

propertyAsync(
    'foreign-dom-write-converges-or-resyncs: a foreign write to the ' +
        'host is reconciled once a frame has passed',
    async tc => {
        const style = addStyle()
        const form = newForm()
        try {
            const c = drawConstraints(tc)
            const el = makeHost(form, constraintAttrs(c))
            el.value = tc.draw(markdown, 'initial')
            await quiet()
            const steps = tc.draw(gs.integers({ minValue:1, maxValue:3 }),
                'writes')
            for (let i = 0; i < steps; i++) {
                // A keystroke just before the write leaves a re-style
                // frame pending, which then renders the foreign text.
                if (tc.draw(gs.booleans(), 'typeFirst')) {
                    const stops = caretStops(el.value)
                    const at = stops[tc.draw(gs.integers({
                        minValue:0,
                        maxValue:stops.length - 1,
                    }), 'typeAtStop')]
                    await select(el, at, at)
                    userEdit('insertText', 'x')
                }
                const op = foreignWrite(tc, el)
                tc.note(`after ${op}: ${JSON.stringify(el.textContent)}`)
                const settle = tc.draw(gs.booleans(), 'frameAfter')
                if (settle || i === steps - 1) {
                    await quiet()
                    checkConsistent(el, form, c, `after ${op} and a frame`)
                }
            }
        } finally {
            form.remove()
            style.remove()
            await micro()
        }
    },
    { weight:0.1 }
)

/**
 * Clause 5: the next typed edit after foreign writes. README
 * "Attributes": typed input beyond `maxlength` is cut off.
 */
async function typedAfterForeign (tc:TC):Promise<void> {
    const style = addStyle()
    const form = newForm()
    try {
        const c = drawConstraints(tc)
        const el = makeHost(form, constraintAttrs(c))
        el.value = tc.draw(markdownLF, 'initial')
        await quiet()
        const steps = tc.draw(gs.integers({ minValue:1, maxValue:3 }),
            'writes')
        for (let i = 0; i < steps; i++) {
            foreignWrite(tc, el)
            if (tc.draw(gs.booleans(), 'frameAfter')) await quiet()
        }
        // What the user sees and types into. A caret a user can
        // place is never inside a grapheme cluster.
        const visible = el.textContent ?? ''
        const stops = caretStops(visible)
        const at = stops[tc.draw(gs.integers({
            minValue:0,
            maxValue:stops.length - 1,
        }), 'typeAtStop')]
        const ch = tc.draw(gs.sampledFrom(['x', '*', '#', '`', 'é']),
            'typed')
        const typed = visible.slice(0, at) + ch + visible.slice(at)
        const want = c.maxlength !== null && typed.length > c.maxlength ?
            visible :
            typed
        await select(el, at, at)
        userEdit('insertText', ch)
        await quiet()
        const v = el.value
        assertEqual(v, want, 'value after the typed edit')
        checkConsistent(el, form, c, 'after the typed edit')
        assertEqual(serializeNodes(contentNodes(el)),
            renderPreview(v), 'DOM vs render after the typed edit')
    } finally {
        form.remove()
        style.remove()
        await micro()
    }
}

propertyAsync(
    'foreign-dom-write-converges-or-resyncs (the next typed edit): ' +
        'typing after a foreign write leaves the host consistent',
    tc => typedAfterForeign(tc),
    { weight:0.3 }
)

// =====================================================================
// failed-setup-leaves-no-document-listeners
// =====================================================================

const SETUP_FAULT = 'hegel-robust: injected setup fault'
const FAULT_LANG = 'robustfault'

/**
 * Where setup can throw: the installed highlighter's `subscribe` (late
 * in setup, after the listeners and observers), or its `highlight` on
 * the first render of the default text. A throwing `highlight` renders
 * as plain text now, so only `subscribe` must make setup throw. `none`
 * and `deep`, a default text nested past the render's cap, are healthy
 * setups.
 */
type SetupFault = 'subscribe'|'highlight'|'deep'|'none'

const SETUP_FAULTS:SetupFault[] = ['subscribe', 'highlight', 'deep', 'none']

function faultChildren (fault:SetupFault, text:string):string {
    if (fault === 'highlight') return '```' + FAULT_LANG + '\n' + text
    if (fault === 'deep') return '>'.repeat(5000) + ' ' + text
    return text
}

propertyAsync(
    'failed-setup-leaves-no-document-listeners: removing a host whose ' +
        'setup threw releases what setup registered',
    async tc => {
        let armed:SetupFault = 'none'
        let inserting = false
        let reported = 0
        const subscribers = new Set<() => void>()
        const faulty:Highlighter = {
            highlight (_code, lang) {
                if (armed === 'highlight' && lang === FAULT_LANG) {
                    throw new Error(SETUP_FAULT)
                }
                return null
            },
            subscribe (listener) {
                if (armed === 'subscribe') throw new Error(SETUP_FAULT)
                subscribers.add(listener)
                return () => { subscribers.delete(listener) }
            },
        }
        // A setup error is reported to `window`, not thrown to the
        // caller of `appendChild`; it is the injected fault, expected.
        const onError = (e:ErrorEvent) => {
            if (inserting) {
                reported++
                e.preventDefault()
            }
        }
        window.addEventListener('error', onError)
        const probe = installProbe()
        const hosts:Host[] = []
        try {
            // Subscriptions by watchers that are not this case's hosts.
            const before = countingHighlighter()
            useHighlighter(before)
            const base = before.live.size
            useHighlighter(faulty)

            const cycles = tc.draw(gs.integers({ minValue:1, maxValue:3 }),
                'cycles')
            let faults = 0
            for (let i = 0; i < cycles; i++) {
                const fault = tc.draw(gs.sampledFrom(SETUP_FAULTS),
                    'fault')
                const reuse = hosts.length > 0 &&
                    tc.draw(gs.booleans(), 'reinsertSameHost')
                let el:Host
                if (reuse) {
                    el = hosts[hosts.length - 1]
                } else {
                    el = document.createElement('markdown-area') as Host
                    el.id = uid('setup')
                    el.textContent = faultChildren(fault,
                        tc.draw(inlineText, 'text'))
                    hosts.push(el)
                }
                const was = reported
                armed = fault
                inserting = true
                try {
                    document.body.appendChild(el)
                } finally {
                    inserting = false
                    armed = 'none'
                }
                const threw = reported > was
                if (threw) faults++
                tc.note(`cycle ${i}: ${fault}${reuse ? ' (same host)' : ''}` +
                    `, setup threw: ${threw}`)
                if (!reuse && fault === 'deep') {
                    assert(!threw, 'setup of a deeply nested value threw')
                } else if (!reuse && fault === 'subscribe') {
                    assert(threw, `harness: the ${fault} fault fired`)
                }
                if (tc.draw(gs.booleans(), 'waitBeforeRemove')) {
                    await task()
                }
                el.remove()
                await micro()
            }
            await task()
            tc.note(`setups that threw: ${faults}`)

            assertEqual(probe.selection.size, 0,
                'document selectionchange listeners left by removed hosts')
            assertEqual(probe.observers.size, 0,
                'MutationObservers still observing removed hosts')
            const after = countingHighlighter()
            useHighlighter(after)
            assertEqual(after.live.size, base,
                'highlighter subscriptions made for removed hosts')
        } finally {
            armed = 'none'
            for (const el of hosts) el.remove()
            useHighlighter(null)
            await micro()
            probe.restore()
            window.removeEventListener('error', onError)
        }
    },
    { weight:0.1 }
)

/**
 * The setup that threw also left its host listeners (`input` in the
 * capture phase, `keydown`, `beforeinput`) on the host, never aborted.
 * Once the host is inserted again with no fault, the new setup must own
 * the host: one typed edit commits once, is undone by one undo, and the
 * DOM renders the value.
 */
propertyAsync(
    'failed-setup-leaves-no-document-listeners (a host inserted again ' +
        'after a failed setup): the new setup owns its edits',
    async tc => {
        let armed = false
        const faulty:Highlighter = {
            highlight:() => null,
            subscribe () {
                if (armed) throw new Error(SETUP_FAULT)
                return () => {}
            },
        }
        let inserting = false
        const onError = (e:ErrorEvent) => {
            if (inserting) e.preventDefault()
        }
        window.addEventListener('error', onError)
        const style = addStyle()
        const form = newForm()
        const el = document.createElement('markdown-area') as Host
        el.id = uid('again')
        el.setAttribute('name', 'n')
        try {
            useHighlighter(faulty)
            const failures = tc.draw(gs.integers({
                minValue:1,
                maxValue:2
            }), 'failedSetups')
            for (let i = 0; i < failures; i++) {
                armed = true
                inserting = true
                try {
                    form.appendChild(el)
                } finally {
                    inserting = false
                    armed = false
                }
                el.remove()
                await micro()
            }
            useHighlighter(null)
            form.appendChild(el)
            assert(isSetUp(el), 'harness: host set up again')
            const v = tc.draw(markdownLF, 'value')
            el.value = v
            const start = el.value
            await quiet()
            const stops = caretStops(start)
            const at = stops[tc.draw(gs.integers({
                minValue:0,
                maxValue:stops.length - 1,
            }), 'typeAtStop')]
            const ch = tc.draw(gs.sampledFrom(['x', '*', '#', '`']),
                'typed')
            let inputs = 0
            el.addEventListener('input', () => { inputs++ })
            await select(el, at, at)
            userEdit('insertText', ch)
            await quiet()
            const typedValue = start.slice(0, at) + ch + start.slice(at)
            assertEqual(el.value, typedValue, 'value after one typed edit')
            assertEqual(inputs, 1, 'input events for one typed edit')
            assertEqual(formValue(form, 'n'), typedValue,
                'form value after one typed edit')
            assertEqual(serializeNodes(contentNodes(el)),
                renderPreview(typedValue),
                'DOM vs render after one typed edit')
            el.dispatchEvent(undoKey())
            await task()
            assertEqual(el.value, start, 'one undo after one typed edit')
            assertEqual(inputs, 2, 'input events after the undo')
        } finally {
            armed = false
            el.remove()
            form.remove()
            style.remove()
            useHighlighter(null)
            await micro()
            window.removeEventListener('error', onError)
        }
    },
    { weight:0.1 }
)

// =====================================================================
// script-command-throw-keeps-host-and-page-consistent
// =====================================================================

function isCommandFault (err:unknown):boolean {
    return err instanceof Error && err.message === COMMAND_FAULT
}

/** Whether a textarea with `value` fires `input` for the same command. */
function firesInTextarea (
    value:string,
    start:number,
    end:number,
    command:string,
    text?:string,
):boolean {
    const twin = document.createElement('textarea')
    document.body.append(twin)
    let fired = false
    twin.addEventListener('input', () => { fired = true })
    twin.value = value
    twin.focus()
    twin.setSelectionRange(start, end)
    userEdit(command, text)
    twin.remove()
    return fired
}

async function commandThrowCase (
    tc:TC,
    when:gs.PrintableGenerator<ThrowAt>,
):Promise<void> {
    const style = addStyle()
    const form = newForm()
    try {
        const el = makeHost(form, { name:'n' })
        el.value = tc.draw(markdown, 'initial')
        await quiet()
        const before = el.value
        const [a, b] = drawRange(tc, before.length, 'sel')
        const command = tc.draw(gs.sampledFrom(['insertText', 'delete']),
            'command')
        const text = command === 'insertText' ?
            tc.draw(gs.oneOf(inlineText, markdownLF), 'text') :
            undefined
        const at = tc.draw(when, 'throws')
        await select(el, a, b)

        let inputs = 0
        el.addEventListener('input', () => { inputs++ })
        const calls = flakyCalls
        flaky = at
        try {
            scriptEdit(command, text)
        } catch (err) {
            if (!isCommandFault(err)) throw err
        } finally {
            flaky = null
        }
        assert(flakyCalls === calls + 1,
            'harness: the flaky execCommand runs under the wrapper')
        await quiet()

        const after = el.value
        tc.note(`after the throw: ${JSON.stringify(after)}, ` +
            `${inputs} input events`)
        assertEqual(formValue(form, 'n'), after,
            'form value vs value after a throwing command')
        if (at === 'before') {
            // The command never ran.
            assertEqual(after, before, 'value after a throw before editing')
        }
        // README: input fires once for each execCommand edit a page makes.
        // Text over the same text is an edit too, where it is in a textarea.
        const isEdit = after !== before ||
            (at === 'after' && firesInTextarea(before, a, b, command, text))
        assertEqual(inputs, isEdit ? 1 : 0,
            'input events after a throwing command')

        // The next edit commits on its own, and one undo takes back
        // only it.
        await select(el, after.length, after.length)
        inputs = 0
        scriptEdit('insertText', 'Z')
        await quiet()
        assertEqual(el.value, after + 'Z', 'value after the next edit')
        assertEqual(inputs, 1, 'input events for the next edit')
        assertEqual(formValue(form, 'n'), el.value,
            'form value after the next edit')
        el.dispatchEvent(undoKey())
        await task()
        assertEqual(el.value, after,
            'one undo after the next edit returns to the value the ' +
            'throwing command left')
    } finally {
        flaky = null
        form.remove()
        style.remove()
        await micro()
    }
}

propertyAsync(
    'script-command-throw-keeps-host-and-page-consistent: a command ' +
        'that throws does not strand an edit',
    tc => commandThrowCase(tc, gs.sampledFrom<ThrowAt>(['after', 'before'])),
    { weight:0.1 }
)

// =====================================================================
// long-run-host-resources-bounded
// =====================================================================

type LongOp = 'type'|'delete'|'script'|'set'|'undo'|'enter'|'remove'|
    'insert'|'highlighter'|'notify'|'compStart'|'compUpdate'|'compEnd'|
    'abandon'|'frame'|'task'

const LONG_OPS:LongOp[] = [
    'type', 'type', 'type', 'delete', 'script', 'set', 'undo', 'enter',
    'remove', 'insert', 'insert', 'highlighter', 'notify', 'compStart',
    'compUpdate', 'compUpdate', 'compEnd', 'abandon', 'frame', 'task',
]

interface Slot {
    el:Host;
    /**
     * The value and Text node count at the last checkpoint, and whether
     * an op on this host ran since.
     */
    last:{ value:string; texts:number }|null;
    touched:boolean;
    connected:boolean;
    /** Removed, and a microtask has passed: the setup is gone. */
    tornDown:boolean;
    /** The model's open composition. */
    composing:boolean;
}

const typed = gs.oneOf(
    gs.sampledFrom(['a', '*', '**', '`', '\n', '- ', '# ', ' ', '1. ']),
    inlineText
)

function composition (type:string, data = ''):CompositionEvent {
    return new CompositionEvent(type, { bubbles:true, data })
}

/** Text nodes, elements and empty Text nodes in a host. */
function domSize (el:Element):{
    texts:number; elements:number; empty:number;
} {
    const texts = textNodes(el)
    return {
        texts:texts.length,
        elements:elementCount(el),
        empty:texts.filter(t => t.data === '').length,
    }
}

async function longRunCase (
    tc:TC,
    ops:LongOp[],
    maxSteps = 120,
):Promise<void> {
    const style = addStyle()
    const form = newForm()
    const probe = installProbe()
    const slots:Slot[] = []
    const h1 = countingHighlighter()
    const h2 = countingHighlighter()
    let current:Counting|null = null
    try {
        // Subscriptions by hosts and watchers outside this case.
        useHighlighter(h1)
        const base = h1.live.size
        useHighlighter(null)

        const n = tc.draw(gs.integers({ minValue:1, maxValue:3 }), 'hosts')
        for (let i = 0; i < n; i++) {
            const el = makeHost(form, { name:`n${i}` })
            el.value = tc.draw(markdownLF, 'initial')
            slots.push({
                el,
                last:null,
                touched:true,
                connected:true,
                tornDown:false,
                composing:false,
            })
        }
        const perHost = probe.observers.size / n
        assert(perHost >= 1 && Number.isInteger(perHost),
            'harness: setup observes each host')
        const wrapper = Document.prototype.execCommand

        /** Any await while a host is detached lets its teardown run. */
        async function waitAnd (w:() => Promise<void>):Promise<void> {
            await w()
            for (const s of slots) {
                if (!s.connected) {
                    s.tornDown = true
                    s.composing = false
                }
            }
        }

        let checkpoints = 0
        async function checkpoint (where:string):Promise<void> {
            checkpoints++
            await waitAnd(quiet)
            const live = slots.filter(s => s.connected)
            const k = live.length
            const tag = `checkpoint ${checkpoints} (${where})`
            assertEqual(probe.selection.size, k,
                `${tag}: document selectionchange listeners`)
            assertEqual(probe.observers.size, k * perHost,
                `${tag}: MutationObservers on hosts`)
            if (current) {
                assertEqual(current.live.size, base + k,
                    `${tag}: highlighter subscriptions`)
            }
            const composing = slots.some(s => s.composing)
            if (!composing) {
                assertEqual(probe.frames.size, 0,
                    `${tag}: frames still queued`)
            }
            assert(Document.prototype.execCommand === wrapper,
                `${tag}: execCommand wrapped again`)
            for (const s of live) {
                if (s.composing) continue
                const obs = probe.subtree.get(s.el)
                assert(obs, `harness: ${tag}: no edit observer on host`)
                assertEqual(probe.delivered.get(obs) ?? 0, 0,
                    `${tag}: edit records left untaken on ${s.el.id}`)
            }
            // A fresh host with the same value, for the DOM bound.
            for (const s of live) {
                if (s.composing) continue
                const v = s.el.value
                const fresh = makeHost(document.body)
                try {
                    // README "Properties": the `value` setter normalizes
                    // line endings and keeps leading newlines.
                    fresh.value = v
                    assertEqual(fresh.value, v, 'harness: fresh value')
                    const got = domSize(s.el)
                    const want = domSize(fresh)
                    assertEqual(got.empty, 0,
                        `${tag}: empty Text nodes in ${s.el.id}`)
                    assertEqual(got.elements, want.elements,
                        `${tag}: elements in ${s.el.id} vs a fresh host`)
                    assert(got.texts <= 2 * want.texts + 2,
                        `${tag}: ${got.texts} Text nodes in ` +
                        `${s.el.id}, a fresh host has ${want.texts}`)
                    // No op on this host since the last checkpoint and
                    // the same value: re-styles alone add no Text nodes.
                    if (!s.touched && s.last?.value === v) {
                        assert(got.texts <= s.last.texts,
                            `${tag}: Text nodes in ${s.el.id} grew from ` +
                            `${s.last.texts} to ${got.texts} with no edit`)
                    }
                    s.last = { value:v, texts:got.texts }
                } finally {
                    fresh.remove()
                }
            }
            for (const s of slots) s.touched = false
            await micro()
        }

        const steps = tc.draw(gs.integers({
            minValue:10,
            maxValue:maxSteps,
        }), 'steps')
        const every = 15
        for (let step = 0; step < steps; step++) {
            const op = tc.draw(gs.sampledFrom(ops), 'op')
            const s = slots[tc.draw(gs.integers({
                minValue:0,
                maxValue:slots.length - 1,
            }), 'host')]
            const el = s.el
            const usable = s.connected
            if (!['highlighter', 'notify', 'frame', 'task'].includes(op)) {
                s.touched = true
            }
            if (op === 'type' && usable) {
                const at = tc.draw(gs.integers({
                    minValue:0,
                    maxValue:el.value.length,
                }), 'at')
                await waitAnd(() => select(el, at, at))
                userEdit('insertText', tc.draw(typed, 'text'))
            } else if ((op === 'delete' || op === 'script') && usable) {
                const [a, b] = drawRange(tc, el.value.length, 'sel')
                await waitAnd(() => select(el, a, b))
                if (op === 'delete') userEdit('delete')
                else scriptEdit('insertText', tc.draw(typed, 'text'))
            } else if (op === 'set' && usable) {
                el.value = tc.draw(markdownLF, 'value')
            } else if (op === 'undo' && usable) {
                el.focus()
                el.dispatchEvent(undoKey())
            } else if (op === 'enter' && usable) {
                const at = tc.draw(gs.integers({
                    minValue:0,
                    maxValue:el.value.length,
                }), 'at')
                await waitAnd(() => select(el, at, at))
                el.dispatchEvent(enterKey())
            } else if (op === 'remove' && s.connected) {
                el.remove()
                s.connected = false
            } else if (op === 'insert' && !s.connected) {
                form.appendChild(el)
                s.connected = true
                if (s.tornDown) {
                    // A new setup: no composition.
                    s.tornDown = false
                    s.composing = false
                }
            } else if (op === 'highlighter') {
                const next = tc.draw(gs.sampledFrom([0, 1, 2]), 'which')
                current = next === 1 ? h1 : next === 2 ? h2 : null
                useHighlighter(current)
            } else if (op === 'notify') {
                current?.notify()
            } else if (op === 'compStart' && usable && !s.composing) {
                el.focus()
                el.dispatchEvent(composition('compositionstart'))
                s.composing = true
            } else if (op === 'compUpdate' && usable && s.composing) {
                const t = tc.draw(inlineText, 'composed')
                el.focus()
                el.dispatchEvent(composition('compositionupdate', t))
                if (t) userEdit('insertText', t)
            } else if (op === 'compEnd' && usable && s.composing) {
                el.dispatchEvent(composition('compositionend'))
                s.composing = false
            } else if (op === 'abandon' && usable && s.composing) {
                // The end event is lost: blur ends the composition for
                // the user, so the model counts it closed.
                el.blur()
                s.composing = false
            } else if (op === 'frame') {
                await waitAnd(frame)
            } else if (op === 'task') {
                await waitAnd(task)
            }
            if ((step + 1) % every === 0) await checkpoint(`step ${step}`)
        }
        // Close what the model still has open, then a final checkpoint.
        for (const s of slots) {
            if (s.connected && s.composing) {
                s.el.dispatchEvent(composition('compositionend'))
                s.composing = false
            }
        }
        await checkpoint('end')
        tc.note(`${steps} ops, ${checkpoints} checkpoints`)
    } finally {
        for (const s of slots) s.el.remove()
        form.remove()
        style.remove()
        useHighlighter(null)
        await micro()
        probe.restore()
    }
}

propertyAsync(
    'long-run-host-resources-bounded: per-host resources follow the ' +
        'connected hosts and the value, not the run length',
    tc => longRunCase(tc, LONG_OPS),
    { weight:0.5 }
)
