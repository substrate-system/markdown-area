/**
 * Hegel properties for the live DOM of `<markdown-area>`: re-style
 * convergence, value stability across re-styles, equivalent edit paths,
 * write minimality, the line-end `<br>`, composition, the element
 * allowlist, recovery from a throwing highlighter and the shared
 * highlighter seam (catalog category 5 plus three related entries).
 *
 * Browser only. Run alone with
 *   node test/hegel/build-browser.mjs test/hegel/restyle.entry.ts |
 *       npx tapout -t 3600000
 *
 * Every case creates its own hosts with unique ids and removes them, and
 * restores the module-global highlighter, in a `finally`, because Hegel
 * reruns the body while shrinking.
 */
import * as gs from '@hegeldev/hegel/generators'
import type * as hegel from '@hegeldev/hegel'
import type { PrintableGenerator } from '@hegeldev/hegel/generators'
import { waitFor } from '@substrate-system/dom'
import 'microtags/render-support'
import {
    useHighlighter,
    type Highlighter,
    type MarkdownAreaElement,
} from '../../src/index.js'
import { renderPreview, escapeHtml } from '../../src/live-preview.js'
import { UndoHistory } from '../../src/history.js'
import { serializeNodes } from '../../src/serialize.js'
import { propertyAsync, assert, assertEqual } from './_property.js'
import {
    markdown,
    markdownLF,
    inlineText,
    newline,
    INLINE,
} from './_generators.js'

type TC = hegel.TestCase
type Host = MarkdownAreaElement

// -- Typing versus a page's script edit --------------------------------

// `src/script-edit.ts` wraps `Document.prototype.execCommand` at the
// first setup, not at import. Taken here, before any host exists, the
// original runs a command as a plain browser edit with a native `input`
// event, as a keystroke does (AGENTS.md, "Script edits through
// execCommand").
const nativeExecCommand = Document.prototype.execCommand
const NATIVE_CAPTURED = /\[native code\]/.test(
    Function.prototype.toString.call(nativeExecCommand)
)

/** A keystroke-like edit, outside the element's script-edit handler. */
function userEdit (command:string, value?:string):boolean {
    assert(NATIVE_CAPTURED, 'userEdit was taken after the wrapper')
    return nativeExecCommand.call(document, command, false, value)
}

/** A page's edit: goes through the element's script-edit handler. */
function scriptEdit (command:string, value?:string):boolean {
    return document.execCommand(command, false, value)
}

// -- Waits ---------------------------------------------------------------

type Wait = 'none'|'microtask'|'task'|'frame'

const WAITS:Wait[] = ['none', 'microtask', 'task', 'frame']

function frame ():Promise<void> {
    return new Promise(resolve => requestAnimationFrame(() => resolve()))
}

/** Two frames: a re-style queued by the last edit has run. */
async function settle ():Promise<void> {
    await frame()
    await frame()
}

function task ():Promise<void> {
    return new Promise(resolve => setTimeout(resolve, 0))
}

/** microtags runs teardown one microtask after removal. */
async function microtasks ():Promise<void> {
    for (let i = 0; i < 3; i++) await Promise.resolve()
}

async function wait (w:Wait):Promise<void> {
    if (w === 'microtask') await Promise.resolve()
    else if (w === 'task') await task()
    else if (w === 'frame') await frame()
}

// -- Hosts ---------------------------------------------------------------

let hostSeq = 0

function nextId ():string {
    return `hegel-restyle-${++hostSeq}`
}

/** Insert a host (unique id) and wait for it, as AGENTS.md asks. */
async function makeHost (
    attrs = '',
    parent:Element = document.body,
    inner = '',
):Promise<Host> {
    const id = nextId()
    parent.insertAdjacentHTML(
        'beforeend',
        `<markdown-area id="${id}" ${attrs}>${inner}</markdown-area>`
    )
    const el = await waitFor<Host>('#' + id)
    assert(el, `host #${id} did not appear`)
    return el
}

/** A form holding the hosts of a case, removed with them. */
function makeForm ():HTMLFormElement {
    const form = document.createElement('form')
    form.id = nextId()
    document.body.appendChild(form)
    return form
}

/** Remove the case's nodes and let microtags tear the hosts down. */
async function cleanup (nodes:Iterable<Element|null|undefined>) {
    for (const node of nodes) node?.remove()
    useHighlighter(null)
    await microtasks()
}

/**
 * Errors thrown where the test cannot catch them (the re-style frame,
 * event listeners) are reported to `window`. They fail the property
 * that caused them: recorded here and cancelled so that the runner
 * does not also count them as a page error. Call `check()` at each
 * assertion point and `stop()` in `finally`.
 */
function trapPageErrors () {
    const errors:string[] = []
    const onError = (e:ErrorEvent) => {
        errors.push(String(e.error?.stack ?? e.message).split('\n')
            .slice(0, 3).join(' | '))
        e.preventDefault()
    }
    window.addEventListener('error', onError)
    return {
        check (where:string) {
            assertEqual(errors, [], `uncaught errors ${where}`)
        },
        stop () {
            window.removeEventListener('error', onError)
        },
    }
}

/** The host's children without the `<br>` that ends its last line. */
function contentNodes (el:Element):Node[] {
    const nodes = Array.from(el.childNodes)
    const last = nodes[nodes.length - 1]
    if (last instanceof HTMLBRElement) nodes.pop()
    return nodes
}

/** `<br>` elements in the host other than the line end. */
function innerBreaks (el:Element):number {
    return Array.from(el.querySelectorAll('br'))
        .filter(br => br !== el.lastChild).length
}

/** The host's markup in `renderPreview`'s format. */
function markup (el:Element):string {
    return serializeNodes(contentNodes(el))
}

function hasLineEnd (el:Element):boolean {
    return el.lastChild instanceof HTMLBRElement && innerBreaks(el) === 0
}

function isEmptyState (el:Element):boolean {
    return el.matches(':state(empty)')
}

// -- Models --------------------------------------------------------------

/** Line endings as the value setter normalizes them (README). */
function lf (v:string):string {
    return v.replace(/\r\n?/g, '\n')
}

/**
 * The value the setter makes of `v`. README "Properties" (README.md:259):
 * "The `value` and `defaultValue` setters normalize line endings and keep
 * leading newlines."
 */
function setterModel (v:string):string {
    return lf(v)
}

/** Set `v` and return the value the README says the host now holds. */
function assign (el:Host, v:string):string {
    el.value = v
    return setterModel(v)
}

/**
 * Make the value exactly `v` (LF only): the setter keeps leading
 * newlines (README.md:259), so `v` goes in as is.
 */
function setExact (el:Host, v:string):void {
    el.value = v
}

/** The text the HTML parser makes of `html` (independent of patch.ts). */
function htmlText (html:string):string {
    const t = document.createElement('template')
    t.innerHTML = html
    return t.content.textContent ?? ''
}

/**
 * Whether the full render keeps the text of `v` (under the highlighter
 * installed now). Only gates a DOM-vs-render check (AGENTS.md).
 */
function preserved (v:string):boolean {
    return htmlText(renderPreview(v)) === v
}

const graphemes = new Intl.Segmenter(undefined, { granularity:'grapheme' })

/**
 * Move `i` back to a grapheme boundary. A caret cannot sit inside a
 * grapheme (Chromium moves an edit there to the cluster's end), so an
 * exact string model needs boundary offsets. Offsets inside graphemes
 * are `selection-range-clamping-parity`'s.
 */
function snap (s:string, i:number):number {
    let at = 0
    for (const { index } of graphemes.segment(s)) {
        if (index > i) break
        at = index
    }
    return i >= s.length ? s.length : at
}

function splice (s:string, i:number, j:number, ins:string):string {
    return s.slice(0, i) + ins + s.slice(j)
}

/** Ends of the host's top-level nodes: where Enter at a span end goes. */
function nodeEnds (el:Element):number[] {
    const ends:number[] = []
    let offset = 0
    for (const node of contentNodes(el)) {
        offset += (node.textContent ?? '').length
        ends.push(offset)
    }
    return ends
}

/** An offset in `[0, len]`, sometimes one of `biased`, never mid-pair. */
function drawOffset (
    tc:TC,
    s:string,
    name:string,
    biased:number[] = [],
):number {
    const len = s.length
    const pick = biased.length && tc.draw(gs.booleans(), `${name}AtEnd`) ?
        tc.draw(gs.sampledFrom(biased), name) :
        tc.draw(gs.integers({ minValue:0, maxValue:len }), name)
    return snap(s, Math.min(pick, len))
}

function drawRange (tc:TC, s:string):[number, number] {
    const a = drawOffset(tc, s, 'start')
    const b = drawOffset(tc, s, 'end')
    return a <= b ? [a, b] : [b, a]
}

/** Place the caret and let the queued `selectionchange` run. */
async function select (el:Host, i:number, j:number):Promise<void> {
    el.focus()
    el.setSelectionRange(i, j)
    await task()
}

/**
 * Replace `[i, j)` with `text` (LF only) as a user would: typed runs and
 * line breaks as separate native edits, a task apart.
 */
async function typeOver (
    el:Host,
    i:number,
    j:number,
    text:string,
):Promise<void> {
    await select(el, i, j)
    if (text === '') {
        if (i < j) userEdit('delete')
        return
    }
    const lines = text.split('\n')
    for (let x = 0; x < lines.length; x++) {
        if (x > 0) {
            userEdit('insertLineBreak')
            await task()
        }
        if (lines[x]) {
            userEdit('insertText', lines[x])
            await task()
        }
    }
}

function isMac ():boolean {
    return navigator.platform.indexOf('Mac') !== -1
}

function key (k:string, shift = false):KeyboardEvent {
    return new KeyboardEvent('keydown', {
        key:k,
        shiftKey:shift,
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

// -- Generators ------------------------------------------------------------

/** Paste text: lines joined by LF, CRLF or a bare CR. */
const pasteText = gs.arrays(gs.tuples(inlineText, newline), { maxSize:4 })
    .map(lines => lines.map(([l, nl], x) =>
        x === lines.length - 1 ? l : l + nl).join(''))

/** Values of each class the renderer is known not to preserve. */
const GAP_VALUES = [
    '[x]\n\n[x]: /u',
    '> > a\n> > b',
    '1. *\n',
    '- - \n',
    'a\0b',
] as const

const LANGS = ['js', 'ts', 'x y', 'c++', 'md'] as const

/** A document with a fenced block that has an info string. */
const fencedDoc = gs.tuples(
    markdownLF,
    gs.sampledFrom([...LANGS]),
    gs.arrays(inlineText, { maxSize:3 }),
    gs.booleans(),
    markdownLF,
).map(([before, lang, code, closed, after]) => {
    const fence = '```' + lang + '\n' + code.join('\n') +
        (closed ? '\n```\n\n' : '\n')
    return (before ? before + '\n\n' : '') + fence + after
})

const highlightedValue = gs.oneOf(fencedDoc, fencedDoc, markdownLF)

/** Hostile text: payloads that would run if they became elements. */
const HOSTILE = [
    '<img src=x onerror="window.__xss=1">',
    '<script>window.__xss=1</script>',
    '"><svg onload="window.__xss=1">',
    '<span class="md-strong">',
    '</span>',
    '<br>',
    '&lt;b&gt;',
    '&#60;i&#62;',
    '<a href="javascript:window.__xss=1">x</a>',
    '<!--',
    '-->',
    '<![CDATA[',
    '<style>',
    '</markdown-area>',
] as const

const hostileText = gs.arrays(
    gs.oneOf(gs.sampledFrom([...HOSTILE]), gs.sampledFrom([...INLINE])),
    { maxSize:5 }
).map(parts => parts.join(''))

const hostileValue = gs.arrays(
    gs.tuples(gs.oneOf(markdownLF, hostileText), gs.sampledFrom(['\n', ''])),
    { maxSize:4 }
).map(parts => parts.map(([a, b]) => a + b).join(''))

// -- Highlighters ----------------------------------------------------------

interface TestHighlighter extends Highlighter {
    live:Set<() => void>;
    notify():void;
}

/** A highlighter with a `subscribe`, the seam notifications go through. */
function makeHighlighter (
    highlight:(code:string, lang:string) => string|null
):TestHighlighter {
    const live = new Set<() => void>()
    return {
        live,
        highlight,
        subscribe (listener) {
            live.add(listener)
            return () => { live.delete(listener) }
        },
        notify () {
            for (const listener of [...live]) listener()
        },
    }
}

/** Output in exactly the serializer's format, so markup can be compared. */
function plainSpan (cls:string) {
    return (code:string) => `<span class="${cls}">${escapeHtml(code)}</span>`
}

type Encoding = 'escaped'|'named'|'decimal'|'hex'|'wrapped'

const ENCODINGS:Encoding[] = ['escaped', 'named', 'decimal', 'hex', 'wrapped']

const NAMED:Record<string, string> = {
    '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', ' ':'&nbsp;',
}

/**
 * A contract-conforming adversarial highlighter: the text of its output
 * equals the code, but it uses named, decimal and hex entities and
 * attributes holding `>` (ADR-021). Deterministic for a given code.
 */
function adversarialHighlight (allowed:Encoding[]) {
    return (code:string):string => {
        let out = ''
        let n = 0
        for (const ch of code) {
            let enc = allowed[n++ % allowed.length]
            const cp = ch.codePointAt(0) ?? 0
            // The HTML parser maps these references to other characters
            // (U+0080-U+009F to Windows-1252, NUL and surrogates to
            // U+FFFD), so they would not keep the code's text.
            const mapped = cp === 0 || (cp >= 0x80 && cp <= 0x9f) ||
                (cp >= 0xd800 && cp <= 0xdfff)
            if (mapped && (enc === 'decimal' || enc === 'hex')) {
                enc = 'escaped'
            }
            if (enc === 'decimal') out += `&#${cp};`
            else if (enc === 'hex') out += `&#x${cp.toString(16)};`
            else if (enc === 'named') out += NAMED[ch] ?? escapeHtml(ch)
            else if (enc === 'wrapped') {
                out += `<span class="t" data-x="a>b">${escapeHtml(ch)}</span>`
            } else out += escapeHtml(ch)
        }
        return out
    }
}

// -- Edits on one host with a string model -----------------------------

type EditKind =
    'set'|'type'|'enter'|'delete'|'script'|'rangeText'|'undo'|'redo'

const EDIT_KINDS:EditKind[] = [
    'set', 'type', 'type', 'enter', 'delete', 'script', 'script',
    'rangeText', 'undo', 'redo',
]

interface EditOptions {
    valueGen:PrintableGenerator<string>;
    textGen:PrintableGenerator<string>;
    pasteGen:PrintableGenerator<string>;
}

/**
 * Apply one drawn edit to `el` and return the new model value. After
 * undo and redo the model takes the host's value: what history restores
 * is `undo-redo-restores-value-and-selection`'s to check.
 */
async function applyEdit (
    tc:TC,
    el:Host,
    model:string,
    opts:EditOptions,
):Promise<string> {
    const kind = tc.draw(gs.sampledFrom(EDIT_KINDS), 'edit')
    if (kind === 'set') {
        const v = tc.draw(opts.valueGen, 'value')
        return assign(el, v)
    }
    if (kind === 'type' || kind === 'enter') {
        const i = drawOffset(tc, model, 'caret', nodeEnds(el))
        const text = kind === 'enter' ?
            '\n' :
            tc.draw(opts.textGen.filter(t => t.length > 0), 'typed')
        await select(el, i, i)
        if (kind === 'enter') userEdit('insertLineBreak')
        else userEdit('insertText', text)
        return splice(model, i, i, text)
    }
    if (kind === 'delete') {
        const [i, j] = drawRange(tc, model)
        if (i === j) return model
        await select(el, i, j)
        userEdit('delete')
        return splice(model, i, j, '')
    }
    if (kind === 'script') {
        const [i, j] = drawRange(tc, model)
        const s = tc.draw(opts.pasteGen, 'pasted')
        await select(el, i, j)
        scriptEdit('insertText', s)
        // Textarea parity (ADR-025): the text's own line endings land as
        // LF. A textarea's execCommand keeps a CR that ends the text as
        // a line break of its own, even before an LF: "a\n" with "\r"
        // at 1 gives "a\n\n" (setRangeText and `value =` join the two).
        return splice(model, i, j, lf(s))
    }
    if (kind === 'rangeText') {
        const [i, j] = drawRange(tc, model)
        const s = tc.draw(opts.pasteGen, 'replacement')
        el.setRangeText(s, i, j)
        return lf(splice(model, i, j, s))
    }
    el.focus()
    el.dispatchEvent(kind === 'undo' ? key('z') : key('z', true))
    return el.value
}

// Hostile text too: whether its value survives is this property's,
// not host-dom-only-spans-after-edits'.
const editOpts:EditOptions = {
    valueGen:gs.oneOf(markdown, hostileValue),
    textGen:gs.oneOf(inlineText, hostileText),
    pasteGen:gs.oneOf(pasteText, hostileText),
}

// =========================================================================
// dom-matches-render-after-edits
// =========================================================================

/**
 * Runs an edit script with 0-2 awaits after each edit; at quiescence
 * (two frames) the value equals the model and, where the render keeps the
 * text, the DOM serializes to `renderPreview(model)`.
 */
async function domMatchesCase (
    tc:TC,
    highlighter:TestHighlighter|null,
    opts:EditOptions,
    throwsOnly = false,
):Promise<void> {
    const el = await makeHost()
    const trap = trapPageErrors()
    try {
        if (highlighter) useHighlighter(highlighter)
        let model = assign(el, tc.draw(opts.valueGen, 'initial'))
        const steps = tc.draw(gs.integers({ minValue:1, maxValue:6 }),
            'steps')
        for (let step = 0; step < steps; step++) {
            model = await applyEdit(tc, el, model, opts)
            const waits = tc.draw(gs.arrays(gs.sampledFrom(WAITS),
                { maxSize:2 }), 'awaits')
            for (const w of waits) await wait(w)
            if (tc.draw(gs.booleans(), 'checkNow')) {
                await settle()
                trap.check('in the re-style')
                if (!throwsOnly) {
                    checkConverged(el, model, highlighter)
                }
            }
        }
        await settle()
        trap.check('in the re-style')
        if (!throwsOnly) {
            checkConverged(el, model, highlighter)
        }
    } finally {
        trap.stop()
        await cleanup([el])
    }
}

function checkConverged (
    el:Host,
    model:string,
    highlighter:TestHighlighter|null,
):void {
    assertEqual(el.value, model, 'value after quiescence')
    assert(hasLineEnd(el), 'one line-end <br> after quiescence')
    if (!preserved(model)) return
    // Highlighter output is not in the serializer's format, so with one
    // installed the render is parsed and serialized first.
    assertEqual(markup(el), highlighter ?
        reserialize(renderPreview(model)) :
        renderPreview(model), 'DOM vs render')
}

/** `html` parsed and serialized in `renderPreview`'s format. */
function reserialize (html:string):string {
    const t = document.createElement('template')
    t.innerHTML = html
    return serializeNodes(Array.from(t.content.childNodes))
}

propertyAsync(
    'dom-matches-render-after-edits: value and DOM converge',
    tc => domMatchesCase(tc, null, editOpts),
    { weight:0.2 }
)

// Convergence needs the re-style to finish. This variant checks only
// that the re-style never throws.
propertyAsync(
    'dom-matches-render-after-edits: the re-style never throws',
    tc => domMatchesCase(tc, null, editOpts, true),
    { weight:0.2 }
)

async function adversarialCase (tc:TC) {
    const allowed = tc.draw(gs.arrays(gs.sampledFrom(ENCODINGS),
        { minSize:1, maxSize:4 }), 'encodings')
    const h = makeHighlighter(adversarialHighlight(allowed))
    await domMatchesCase(tc, h, {
        ...editOpts,
        valueGen:highlightedValue,
    })
}

propertyAsync(
    'dom-matches-render-after-edits (adversarial highlighter): value ' +
        'and DOM survive conforming highlighter output',
    tc => adversarialCase(tc),
    { weight:0.2 }
)

// =========================================================================
// restyle-never-changes-value
// =========================================================================

interface FormSnapshot {
    value:string;
    form:string|null;
    valueMissing:boolean;
    tooLong:boolean;
    valid:boolean;
}

function formSnapshot (el:Host, form:HTMLFormElement):FormSnapshot {
    const entry = new FormData(form).get('f')
    return {
        value:el.value,
        form:typeof entry === 'string' ? entry : null,
        valueMissing:el.validity.valueMissing,
        tooLong:el.validity.tooLong,
        valid:el.validity.valid,
    }
}

/** Validity as AGENTS.md "Constraint validation" defines it. */
function expectedValidity (
    value:string,
    required:boolean,
    max:number|null,
):Pick<FormSnapshot, 'valueMissing'|'tooLong'|'valid'> {
    const valueMissing = required && value === ''
    const tooLong = !valueMissing && max !== null && value.length > max
    return { valueMissing, tooLong, valid:!valueMissing && !tooLong }
}

type RestyleOp =
    'notify'|'install'|'uninstall'|'scriptThenNotify'|'type'|'script'|'set'

const RESTYLE_OPS:RestyleOp[] = [
    'notify', 'install', 'uninstall', 'scriptThenNotify', 'type',
    'script', 'set',
]

/**
 * The host's undo depth: undo until an undo fires no `input`, then redo
 * as many times. The value must come back.
 */
function historyDepth (el:Host, limit:number):number {
    const value = el.value
    let fired = 0
    const onInput = () => { fired++ }
    el.addEventListener('input', onInput)
    let n = 0
    try {
        el.focus()
        while (n <= limit) {
            const f0 = fired
            el.dispatchEvent(key('z'))
            if (fired === f0) break
            n++
        }
        for (let x = 0; x < n; x++) el.dispatchEvent(key('z', true))
    } finally {
        el.removeEventListener('input', onInput)
    }
    assertEqual(el.value, value, 'value after probing the undo depth')
    return n
}

async function restyleCase (tc:TC):Promise<void> {
    const form = makeForm()
    let el:Host|null = null
    let trap:ReturnType<typeof trapPageErrors>|null = null
    // Every edit is its own undo step, so the depth has a plain model.
    const savedTimeout = UndoHistory.groupTimeout
    UndoHistory.groupTimeout = 0
    try {
        const max = tc.draw(gs.oneOf(gs.just(null),
            gs.integers({ minValue:0, maxValue:40 })), 'maxlength')
        const required = tc.draw(gs.booleans(), 'required')
        const attrs = 'name="f"' +
            (max === null ? '' : ` maxlength="${max}"`) +
            (required ? ' required' : '')
        el = await makeHost(attrs, form)
        const trapped = trapPageErrors()
        trap = trapped
        let inputs = 0
        el.addEventListener('input', () => { inputs++ })

        const hl:{ current:TestHighlighter|null } = { current:null }
        const install = () => {
            hl.current = makeHighlighter(() => null)
            useHighlighter(hl.current)
        }

        const initial = tc.draw(gs.oneOf(markdown,
            gs.sampledFrom([...GAP_VALUES])), 'initial')
        el.value = initial
        await settle()
        // README: setting `value` clears the undo history.
        let depth = 0

        const steps = tc.draw(gs.integers({ minValue:1, maxValue:5 }),
            'steps')
        for (let step = 0; step < steps; step++) {
            const op = tc.draw(gs.sampledFrom(RESTYLE_OPS), 'op')
            let before:FormSnapshot
            if (op === 'set') {
                const v = tc.draw(markdown, 'value')
                el.value = v
                depth = 0
                before = formSnapshot(el, form)
            } else if (op === 'type' || op === 'script' ||
                op === 'scriptThenNotify') {
                const i = drawOffset(tc, el.value, 'caret')
                const text = tc.draw(inlineText.filter(t => t.length > 0),
                    'text')
                await select(el, i, i)
                const old = el.value
                if (op === 'type') userEdit('insertText', text)
                else scriptEdit('insertText', text)
                // One step per edit that changed the value (a maxlength
                // cut can leave nothing to insert).
                if (el.value !== old) depth++
                // The edit is committed; the frame that follows is the
                // re-style under test.
                before = formSnapshot(el, form)
                if (op === 'scriptThenNotify') {
                    if (!hl.current) install()
                    else hl.current.notify()
                }
            } else {
                before = formSnapshot(el, form)
                if (op === 'install' || (op === 'notify' && !hl.current)) {
                    install()
                } else if (op === 'notify') hl.current?.notify()
                else {
                    hl.current = null
                    useHighlighter(null)
                }
            }
            inputs = 0
            await settle()
            trapped.check(`in the re-style (${op})`)
            const after = formSnapshot(el, form)
            assertEqual(after.value, before.value, `value across ${op}`)
            assertEqual(after.form, after.value, `FormData after ${op}`)
            assertEqual(inputs, 0, `input events during the re-style (${op})`)
            const expected = expectedValidity(after.value, required, max)
            assertEqual(
                [after.valueMissing, after.tooLong, after.valid],
                [expected.valueMissing, expected.tooLong, expected.valid],
                `validity after ${op} ([valueMissing, tooLong, valid])`
            )
            assertEqual(historyDepth(el, depth + 2), depth,
                `undo depth after ${op}`)
        }
    } finally {
        UndoHistory.groupTimeout = savedTimeout
        trap?.stop()
        await cleanup([el, form])
    }
}

propertyAsync(
    'restyle-never-changes-value: value, form value, events and ' +
        'validity are stable across a re-style',
    tc => restyleCase(tc),
    { weight:0.2 }
)

// =========================================================================
// equivalent-edit-paths-converge
// =========================================================================

interface PathSnapshot {
    value:string;
    markup:string;
    form:string|null;
    validity:boolean[];
    empty:boolean;
    lineEnd:boolean;
}

function pathSnapshot (el:Host, form:HTMLFormElement):PathSnapshot {
    const entry = new FormData(form).get(el.getAttribute('name') ?? '')
    const v = el.validity
    return {
        value:el.value,
        markup:markup(el),
        form:typeof entry === 'string' ? entry : null,
        validity:[v.valid, v.valueMissing, v.tooLong, v.tooShort],
        empty:isEmptyState(el),
        lineEnd:hasLineEnd(el),
    }
}

/** Insert strings for the edit: newlines of every kind, markers, emoji. */
const pathInsert = gs.arrays(gs.oneOf(
    gs.sampledFrom(['\r\n', '\r', '\n', '\n\n', '\r\n\r\n']),
    gs.sampledFrom(['**', '*', '`', '# ', '- ', '> ', '```', '\u{1F600}',
        'a', 'b c', '[x]', '---']),
    inlineText,
), { maxSize:4 }).map(parts => parts.join(''))

async function pathsCase (tc:TC):Promise<void> {
    const form = makeForm()
    const hosts:Host[] = []
    const trap = trapPageErrors()
    try {
        const v = tc.draw(markdownLF, 'v')
        const [i, j] = drawRange(tc, v)
        const s = tc.draw(pathInsert, 's')
        // A textarea's own paths disagree on a CR that ends `s` before
        // an LF: execCommand keeps it as a line break, setRangeText and
        // `value =` join it with the LF. There is no one answer for the
        // paths to converge on, so leave that boundary out.
        tc.assume(!(s.endsWith('\r') && v[j] === '\n'))
        const model = lf(splice(v, i, j, s))
        const inserted = model.slice(i, model.length - (v.length - j))
        const k = drawOffset(tc, model, 'followAt')
        const q = tc.draw(gs.sampledFrom(['Q', '*', '\n', '`', '# ']),
            'followText')
        // Constraints: a maxlength the edits fit in (cutting is
        // maxlength-never-exceeded-no-split's), required, minlength.
        const max = tc.draw(gs.optional(gs.integers({
            minValue:model.length + q.length,
            maxValue:model.length + q.length + 8,
        })), 'maxlength')
        const min = tc.draw(gs.optional(gs.integers({
            minValue:0,
            maxValue:model.length + 4,
        })), 'minlength')
        const required = tc.draw(gs.booleans(), 'required')
        // A fourth host gets the edit as keystrokes, through the
        // browser's own execCommand (catalog "Hegel test" row).
        const typed = tc.draw(gs.booleans(), 'typed')
        const attrs = (max === null ? '' : ` maxlength="${max}"`) +
            (min === null ? '' : ` minlength="${min}"`) +
            (required ? ' required' : '')
        for (const name of typed ? ['a', 'b', 'c', 'd'] : ['a', 'b', 'c']) {
            hosts.push(await makeHost(`name="${name}"${attrs}`, form))
        }
        const [A, B, C, D] = hosts
        for (const el of hosts) setExact(el, v)
        await settle()

        await select(A, i, j)
        scriptEdit('insertText', s)
        B.setRangeText(s, i, j)
        setExact(C, model)
        if (D) await typeOver(D, i, j, inserted)
        await settle()

        trap.check('after the edit')
        const snaps = hosts.map(el => pathSnapshot(el, form))
        assertEqual(A.value, model, 'execCommand value vs model')
        assertEqual(snaps[1], snaps[0], 'setRangeText vs execCommand')
        assertEqual(snaps[2], snaps[0], 'value= vs execCommand')
        if (D) assertEqual(snaps[3], snaps[0], 'typing vs execCommand')

        // Hidden state (lastHostText, lastSelection, rendered) shows in
        // the answer to an identical next edit.
        for (const el of hosts) {
            await select(el, k, k)
            scriptEdit('insertText', q)
        }
        await settle()
        trap.check('after the follow-up')
        const next = hosts.map(el => pathSnapshot(el, form))
        assertEqual(A.value, splice(model, k, k, q), 'follow-up value')
        assertEqual(next[1], next[0], 'follow-up: setRangeText path')
        assertEqual(next[2], next[0], 'follow-up: value= path')
        if (D) assertEqual(next[3], next[0], 'follow-up: typing path')
    } finally {
        trap.stop()
        await cleanup([...hosts, form])
    }
}

propertyAsync(
    'equivalent-edit-paths-converge: execCommand, setRangeText and ' +
        'value= agree',
    tc => pathsCase(tc),
    { weight:0.2 }
)

// =========================================================================
// element-idempotent-value-and-reset
// =========================================================================

/** childList and characterData records only (writes to the children). */
function childWrites (records:MutationRecord[]):number {
    return records.filter(r => r.type !== 'attributes').length
}

interface ChildWatch {
    /** Every record since the last call, delivered or not. */
    take():MutationRecord[];
    disconnect():void;
}

/** Records are kept from the callback too: `takeRecords()` alone misses
 * the ones delivered during an await. */
function watchChildren (el:Element):ChildWatch {
    let seen:MutationRecord[] = []
    const observer = new MutationObserver(records => {
        seen.push(...records)
    })
    observer.observe(el, {
        subtree:true,
        childList:true,
        characterData:true,
    })
    return {
        take () {
            const all = seen.concat(observer.takeRecords())
            seen = []
            return all
        },
        disconnect () {
            observer.disconnect()
        },
    }
}

propertyAsync(
    'element-idempotent-value-and-reset: the same value set twice ' +
        'writes nothing',
    async tc => {
        const el = await makeHost()
        const observer = watchChildren(el)
        try {
            const v = tc.draw(markdown, 'v')
            el.value = v
            await settle()
            const len = el.value.length
            const k = drawOffset(tc, el.value, 'caret')
            await select(el, k, Math.min(len, k + 1))
            const sel = [el.selectionStart, el.selectionEnd]
            const nodes = Array.from(el.childNodes)
            observer.take()
            el.value = v
            assertEqual(childWrites(observer.take()), 0,
                'child records on the second set')
            await settle()
            assertEqual(childWrites(observer.take()), 0,
                'child records in the frames after it')
            assert(
                nodes.length === el.childNodes.length &&
                    nodes.every((n, x) => n === el.childNodes[x]),
                'the same child nodes'
            )
            assertEqual([el.selectionStart, el.selectionEnd], sel,
                'selection')
        } finally {
            observer.disconnect()
            await cleanup([el])
        }
    },
    { weight:0.2 }
)

async function roundTripCase (tc:TC) {
    const el = await makeHost()
    try {
        const v = tc.draw(markdown, 'v')
        const first = assign(el, v)
        const w = el.value
        assertEqual(w, first, 'value after the first set')
        // The identity: the setter keeps leading newlines (README.md:259).
        el.value = w
        assertEqual(el.value, w, 'value = value')
    } finally {
        await cleanup([el])
    }
}

propertyAsync(
    'element-idempotent-value-and-reset: value = value is the identity',
    tc => roundTripCase(tc),
    { weight:0.3 }
)

async function sameRestyleCase (tc:TC) {
    const el = await makeHost()
    const observer = watchChildren(el)
    try {
        const v = tc.draw(gs.oneOf(markdown, highlightedValue), 'v')
        const output = tc.draw(gs.sampledFrom(['null', 'span']), 'output')
        const h = makeHighlighter(output === 'null' ?
            () => null :
            plainSpan('hl'))
        el.value = v
        useHighlighter(h)
        await settle()
        const value = el.value
        const nodes = Array.from(el.childNodes)
        observer.take()
        h.notify()
        await settle()
        assertEqual(childWrites(observer.take()), 0,
            'child records after a same-output notification')
        assert(nodes.every((n, x) => n === el.childNodes[x]),
            'the same child nodes')
        assertEqual(el.value, value, 'value')
    } finally {
        observer.disconnect()
        await cleanup([el])
    }
}

propertyAsync(
    'element-idempotent-value-and-reset: a same-output re-style writes ' +
        'nothing',
    tc => sameRestyleCase(tc),
    { weight:0.2 }
)

async function resetCase (tc:TC):Promise<void> {
    const form = makeForm()
    let el:Host|null = null
    try {
        // The HTML parser drops U+0000 from a host's children and reads
        // it as U+FFFD in a textarea, so no default from markup holds one
        // and the twin could not agree on it.
        const d = tc.draw(markdownLF, 'default').replace(/\0/g, '')
        el = await makeHost('name="f"', form, escapeHtml(d))
        form.insertAdjacentHTML('beforeend',
            `<textarea name="t">${escapeHtml(d)}</textarea>`)
        const ta = form.querySelector('textarea') as HTMLTextAreaElement
        const host = el
        if (tc.draw(gs.booleans(), 'editFirst')) {
            const w = tc.draw(markdownLF, 'edited')
            host.value = w
            ta.value = w
        }
        if (tc.draw(gs.booleans(), 'scriptEdit')) {
            const k = drawOffset(tc, host.value, 'at')
            await select(host, k, k)
            scriptEdit('insertText', 'Z')
        }
        await settle()
        let events = 0
        const count = () => { events++ }
        host.addEventListener('input', count)
        host.addEventListener('change', count)

        form.reset()
        await settle()
        const once = pathSnapshot(host, form)
        const nodes = Array.from(host.childNodes)
        const observer = watchChildren(host)
        form.reset()
        let writes = childWrites(observer.take())
        await settle()
        writes += childWrites(observer.take())
        observer.disconnect()
        const twice = pathSnapshot(host, form)

        assertEqual(twice, once, 'state after two resets vs one')
        assertEqual(writes, 0, 'child records on the second reset')
        assert(nodes.every((n, x) => n === host.childNodes[x]),
            'the same child nodes after the second reset')
        assertEqual(events, 0, 'input/change events from reset')
        assertEqual(host.value, host.defaultValue, 'value is default')
        if (preserved(ta.value)) {
            assertEqual(host.value, ta.value, 'value vs textarea twin')
        }
    } finally {
        await cleanup([el, form])
    }
}

propertyAsync(
    'element-idempotent-value-and-reset: reset twice equals reset once',
    tc => resetCase(tc),
    { weight:0.2 }
)

// =========================================================================
// element-line-end-br-after-lifecycle
// =========================================================================

type LifeOp =
    'set'|'setDefault'|'remove'|'insert'|'move'|'reset'|'restore'|
    'readonly'|'disabled'|'placeholder'|'undo'|'redo'|'type'|'enter'

const LIFE_OPS:LifeOp[] = [
    'set', 'setDefault', 'remove', 'insert', 'move', 'reset', 'restore',
    'readonly', 'disabled', 'placeholder', 'undo', 'redo', 'type', 'type',
    'enter',
]

propertyAsync(
    'element-line-end-br-after-lifecycle: one line-end <br> after ' +
        'every lifecycle step',
    async tc => {
        const forms = [makeForm(), makeForm()]
        let el:Host|null = null
        const trap = trapPageErrors()
        try {
            el = await makeHost('name="f"', forms[0])
            const host = el
            let at = 0
            let connected = true
            const steps = tc.draw(gs.integers({ minValue:1, maxValue:8 }),
                'steps')
            for (let step = 0; step < steps; step++) {
                const op = tc.draw(gs.sampledFrom(LIFE_OPS), 'op')
                if (op === 'set') host.value = tc.draw(markdown, 'value')
                else if (op === 'setDefault') {
                    host.defaultValue = tc.draw(markdownLF, 'default')
                } else if (op === 'remove') {
                    host.remove()
                    connected = false
                    await microtasks()
                } else if (op === 'insert') {
                    forms[at].appendChild(host)
                    connected = true
                } else if (op === 'move') {
                    at = 1 - at
                    forms[at].appendChild(host)
                    connected = true
                } else if (op === 'reset') forms[at].reset()
                else if (op === 'restore') {
                    const state = tc.draw(markdownLF, 'state')
                    const restorable = host as unknown as {
                        formStateRestoreCallback(s:string, m:string):void
                    }
                    restorable.formStateRestoreCallback(state, 'restore')
                } else if (op === 'readonly' || op === 'disabled') {
                    host.toggleAttribute(op)
                } else if (op === 'placeholder') {
                    host.setAttribute('placeholder', 'p')
                } else if (op === 'undo' || op === 'redo') {
                    host.dispatchEvent(op === 'undo' ?
                        key('z') :
                        key('z', true))
                } else if (connected) {
                    const v = host.value
                    const i = drawOffset(tc, v, 'caret', [v.length])
                    await select(host, i, i)
                    if (op === 'enter') userEdit('insertLineBreak')
                    else {
                        userEdit('insertText',
                            tc.draw(inlineText.filter(t => t.length > 0),
                                'typed'))
                    }
                }
                if (!connected) continue
                await settle()
                trap.check(`after ${op}`)
                const value = host.value
                assert(host.lastChild instanceof HTMLBRElement,
                    `last child is the line-end <br> after ${op}`)
                assertEqual(innerBreaks(host), 0, `inner <br>s after ${op}`)
                assertEqual(isEmptyState(host), value === '',
                    `:state(empty) after ${op}`)
                if (preserved(value)) {
                    assertEqual(markup(host), renderPreview(value),
                        `DOM vs render after ${op}`)
                }
            }
        } finally {
            trap.stop()
            await cleanup([el, ...forms])
        }
    },
    { weight:0.2 }
)

// =========================================================================
// composition-defers-restyle-and-recovers
// =========================================================================

/**
 * Count the element's own writes to `host` while `armed()`: the DOM calls
 * `patchHost`, `keepLineEnd` and `restoreCaret` make. The browser's own
 * edits (`execCommand`) do not go through these JS entry points, so they
 * are not counted. The test's own selection calls are made with
 * `quiet` set.
 */
function recordWrites (host:() => Element|null, armed:() => boolean) {
    const writes:string[] = []
    let quiet = false
    const rangeProto = Range.prototype
    const nodeProto = Node.prototype
    const selProto = Selection.prototype
    const saved = {
        deleteContents:rangeProto.deleteContents,
        insertNode:rangeProto.insertNode,
        appendChild:nodeProto.appendChild,
        addRange:selProto.addRange,
    }
    const inHost = (n:Node|null) => {
        const h = host()
        return !!(h && n && h.contains(n))
    }
    rangeProto.deleteContents = function (this:Range) {
        if (armed() && inHost(this.commonAncestorContainer)) {
            writes.push('range.deleteContents')
        }
        return saved.deleteContents.call(this)
    }
    rangeProto.insertNode = function (this:Range, node:Node) {
        if (armed() && inHost(this.commonAncestorContainer)) {
            writes.push('range.insertNode')
        }
        return saved.insertNode.call(this, node)
    }
    nodeProto.appendChild = function <T extends Node>(this:Node, n:T):T {
        if (armed() && this === host()) writes.push('appendChild')
        return saved.appendChild.call(this, n) as T
    }
    selProto.addRange = function (this:Selection, range:Range) {
        if (!quiet && armed() && inHost(range.startContainer)) {
            writes.push('selection.addRange')
        }
        return saved.addRange.call(this, range)
    }
    return {
        writes,
        async quietly<T> (fn:() => Promise<T>|T):Promise<T> {
            quiet = true
            try {
                return await fn()
            } finally {
                quiet = false
            }
        },
        restore () {
            rangeProto.deleteContents = saved.deleteContents
            rangeProto.insertNode = saved.insertNode
            nodeProto.appendChild = saved.appendChild
            selProto.addRange = saved.addRange
        },
    }
}

function composition (type:string, data = ''):CompositionEvent {
    return new CompositionEvent(type, { bubbles:true, data })
}

type CompOp =
    'type'|'compStart'|'compUpdate'|'compEnd'|'frame'|'maxlength'|'caret'

const COMP_OPS:CompOp[] = [
    'type', 'type', 'compStart', 'compUpdate', 'compUpdate', 'compEnd',
    'frame', 'maxlength', 'caret',
]

propertyAsync(
    'composition-defers-restyle-and-recovers: no element write while ' +
        'composing',
    async tc => {
        let el:Host|null = null
        let composing = false
        const rec = recordWrites(() => el, () => composing)
        const trap = trapPageErrors()
        try {
            el = await makeHost()
            const host = el
            el.value = tc.draw(markdownLF, 'initial')
            await settle()
            await rec.quietly(() => select(host, host.value.length,
                host.value.length))
            const steps = tc.draw(gs.integers({ minValue:1, maxValue:8 }),
                'steps')
            for (let step = 0; step < steps; step++) {
                const op = tc.draw(gs.sampledFrom(COMP_OPS), 'op')
                if (op === 'type' || op === 'compUpdate') {
                    const text = tc.draw(gs.oneOf(
                        gs.sampledFrom(['*', '**', '`', '#', ' ', 'あ']),
                        inlineText.filter(t => t.length > 0)
                    ), 'text')
                    if (op === 'compUpdate') {
                        host.dispatchEvent(composition('compositionupdate',
                            text))
                    }
                    userEdit('insertText', text)
                } else if (op === 'compStart' && !composing) {
                    composing = true
                    host.dispatchEvent(composition('compositionstart'))
                } else if (op === 'compEnd' && composing) {
                    // Over before the event: its handler may write (the
                    // maxlength cut).
                    composing = false
                    host.dispatchEvent(composition('compositionend'))
                } else if (op === 'frame') await frame()
                else if (op === 'maxlength') {
                    const n = tc.draw(gs.integers({
                        minValue:0,
                        maxValue:host.value.length + 2
                    }), 'max')
                    host.setAttribute('maxlength', String(n))
                } else if (op === 'caret') {
                    const k = drawOffset(tc, host.value, 'caret')
                    await rec.quietly(() => select(host, k, k))
                }
                assertEqual(rec.writes, [],
                    `element writes while composing (after ${op})`)
            }
            if (composing) {
                await frame()
                assertEqual(rec.writes, [], 'element writes while composing')
                composing = false
                host.dispatchEvent(composition('compositionend'))
            }
            // Recovery: after the composition the host converges.
            await settle()
            trap.check('in the re-style')
            const value = host.value
            assert(hasLineEnd(host), 'line-end <br> after composition')
            if (preserved(value)) {
                assertEqual(markup(host), renderPreview(value),
                    'DOM vs render after composition')
            }
        } finally {
            trap.stop()
            rec.restore()
            await cleanup([el])
        }
    },
    { weight:0.2 }
)

// =========================================================================
// composition-flag-never-stuck
// =========================================================================

type Abandon = 'blur'|'disabled'|'readonly'|'reinsert'|'fieldset'

const ABANDONS:Abandon[] = ['blur', 'disabled', 'readonly', 'reinsert',
    'fieldset']

propertyAsync(
    'composition-flag-never-stuck: the host recovers after a ' +
        'composition that never ends',
    async tc => {
        const fieldset = document.createElement('fieldset')
        const form = makeForm()
        form.appendChild(fieldset)
        let el:Host|null = null
        const trap = trapPageErrors()
        try {
            el = await makeHost('name="f"', fieldset)
            const host = el
            const v = tc.draw(markdownLF, 'initial')
            host.value = v
            await settle()
            await select(host, host.value.length, host.value.length)
            host.dispatchEvent(composition('compositionstart'))
            const typed = tc.draw(gs.arrays(inlineText, { maxSize:2 }),
                'composed')
            for (const t of typed) {
                host.dispatchEvent(composition('compositionupdate', t))
                if (t) userEdit('insertText', t)
            }
            const how = tc.draw(gs.sampledFrom(ABANDONS), 'abandon')
            // `compositionend` is usually lost here: the case under test.
            const ended = tc.draw(gs.integers({ minValue:0, maxValue:4 }),
                'endChance') === 0
            if (ended) host.dispatchEvent(composition('compositionend'))
            if (how === 'blur') host.blur()
            else if (how === 'disabled') host.setAttribute('disabled', '')
            else if (how === 'readonly') host.setAttribute('readonly', '')
            else if (how === 'fieldset') fieldset.disabled = true
            else {
                host.remove()
                await microtasks()
                fieldset.appendChild(host)
            }
            await settle()
            // Composition is no longer possible; make the host editable
            // again and probe re-style, line end, script edits and list
            // Enter.
            host.removeAttribute('disabled')
            host.removeAttribute('readonly')
            fieldset.disabled = false
            await task()

            const start = host.value
            await select(host, start.length, start.length)
            scriptEdit('insertText', ' **b**')
            await settle()
            trap.check('after recovery')
            const value = host.value
            assertEqual(value, start + ' **b**', 'script edit committed')
            assert(hasLineEnd(host), 'line-end <br> after recovery')
            if (preserved(value)) {
                assertEqual(markup(host), renderPreview(value),
                    'DOM vs render after recovery')
            }
            assertEqual(new FormData(form).get('f'), value,
                'form value after recovery')

            host.value = '- a'
            await select(host, 3, 3)
            host.dispatchEvent(enterKey())
            assertEqual(host.value, '- a\n- ', 'list Enter after recovery')
        } finally {
            trap.stop()
            await cleanup([el, form])
        }
    },
    { weight:0.2 }
)

// =========================================================================
// host-dom-only-spans-after-edits
// =========================================================================

declare global {
    interface Window { __xss?:number }
}

/** Every element is a `span` with only an `md-` class, or the line end. */
function foreignElements (el:Element):string[] {
    const bad:string[] = []
    for (const node of el.querySelectorAll('*')) {
        if (node === el.lastChild && node.localName === 'br' &&
            node.attributes.length === 0) continue
        const attrs = Array.from(node.attributes).map(a => a.name)
        const cls = (node.getAttribute('class') ?? '').split(/\s+/)
        const ok = node.localName === 'span' &&
            attrs.length === 1 && attrs[0] === 'class' &&
            cls.length > 0 && cls.every(c => c.startsWith('md-'))
        if (!ok) bad.push(node.outerHTML.slice(0, 80))
    }
    return bad
}

propertyAsync(
    'host-dom-only-spans-after-edits: only md- spans and the line end',
    async tc => {
        const el = await makeHost()
        window.__xss = 0
        const trap = trapPageErrors()
        try {
            let model = assign(el, tc.draw(hostileValue, 'initial'))
            const steps = tc.draw(gs.integers({ minValue:1, maxValue:6 }),
                'steps')
            const opts:EditOptions = {
                valueGen:hostileValue,
                textGen:hostileText,
                pasteGen:gs.oneOf(hostileText, pasteText),
            }
            for (let step = 0; step < steps; step++) {
                model = await applyEdit(tc, el, model, opts)
                await wait(tc.draw(gs.sampledFrom(WAITS), 'await'))
                assertEqual(foreignElements(el), [],
                    'foreign elements in the host')
            }
            await settle()
            await task()
            trap.check('in the re-style')
            assertEqual(foreignElements(el), [], 'foreign elements')
            assertEqual(window.__xss, 0, 'canary')
            // The value is dom-matches-render-after-edits', which draws
            // the same hostile values.
        } finally {
            trap.stop()
            await cleanup([el])
        }
    },
    { weight:0.2 }
)

// =========================================================================
// host-recovers-after-failed-restyle
// =========================================================================

const FAULT = 'hegel-injected-highlighter-fault'

function isFault (err:unknown):boolean {
    return err instanceof Error && err.message === FAULT
}

type Schedule = 'always'|'nth'|'once'|'lang'

let oracleRendering = false

/** `renderPreview` for the oracle, without tripping the schedule. */
function oracleRender (v:string):string {
    oracleRendering = true
    try {
        return renderPreview(v)
    } finally {
        oracleRendering = false
    }
}

/** `preserved` for the oracle, without tripping the fault schedule. */
function oraclePreserved (v:string):boolean {
    oracleRendering = true
    try {
        return preserved(v)
    } finally {
        oracleRendering = false
    }
}

/**
 * A highlighter that throws by a call-count schedule: on every call, on
 * the nth call only, on the first call only, or only for `js`. Its other
 * output is in the serializer's format.
 */
function faultyHighlighter (schedule:Schedule, n:number):TestHighlighter {
    let calls = 0
    const ok = plainSpan('hl')
    return makeHighlighter((code, lang) => {
        // The test's own oracle renders neither throw nor count.
        if (oracleRendering) return ok(code)
        calls++
        const fail = schedule === 'always' ||
            (schedule === 'nth' && calls === n) ||
            (schedule === 'once' && calls === 1) ||
            (schedule === 'lang' && lang === 'js')
        if (fail) throw new Error(FAULT)
        return ok(code)
    })
}

type FaultOp = 'type'|'script'|'set'|'undo'|'redo'|'faulty'|'ok'|'none'|
    'frame'

const FAULT_OPS:FaultOp[] = [
    'type', 'script', 'set', 'undo', 'redo', 'faulty', 'faulty', 'ok',
    'none', 'frame',
]

/**
 * The thrown highlighter error is the injected fault, expected by this
 * property's contract (ADR-021 trusts the highlighter; the catalog asks
 * only for recovery). Uncaught copies from the frame and from keydown
 * listeners are reported to `window` 'error', where this property
 * cancels them; any other error still reaches the runner.
 */
async function recoverCase (tc:TC):Promise<void> {
    const form = makeForm()
    let el:Host|null = null
    let thrown = 0
    const onError = (e:ErrorEvent) => {
        if (isFault(e.error)) {
            thrown++
            e.preventDefault()
        }
    }
    window.addEventListener('error', onError)
    // A sync throw out of a write path is the same fault.
    const guarded = (fn:() => void):boolean => {
        try {
            fn()
            return true
        } catch (err) {
            if (!isFault(err)) throw err
            thrown++
            return false
        }
    }
    try {
        const initial = tc.draw(highlightedValue, 'initial')
        // A host can also be set up while the fault is installed:
        // its first render throws inside setup.
        const atSetup = tc.draw(gs.booleans(), 'faultyAtSetup')
        if (atSetup) useHighlighter(faultyHighlighter('always', 1))
        el = await makeHost('name="f"', form, atSetup ?
            escapeHtml(initial) :
            '')
        const host = el
        if (atSetup) {
            // Remove the fault: the host must come up usable.
            useHighlighter(null)
            await settle()
            assert(Object.prototype.hasOwnProperty.call(host, 'value'),
                'host is set up once a fault during setup is removed')
            // AGENTS.md: a DOM-vs-render check skips values the render
            // does not preserve.
            if (oraclePreserved(host.value)) {
                assertEqual(markup(host), oracleRender(host.value),
                    'DOM vs render once a setup fault is removed')
            }
        }
        // README "Default value": text content drops one leading newline.
        // The HTML parser drops U+0000 from the markup's text.
        let model = atSetup ?
            lf(initial).replace(/^\n/, '').replace(/\0/g, '') :
            assign(host, initial)
        const steps = tc.draw(gs.integers({ minValue:1, maxValue:7 }),
            'steps')
        for (let step = 0; step < steps; step++) {
            const op = tc.draw(gs.sampledFrom(FAULT_OPS), 'op')
            if (op === 'faulty') {
                const schedule = tc.draw(gs.sampledFrom<Schedule>(
                    ['always', 'nth', 'once', 'lang']), 'schedule')
                const n = tc.draw(gs.integers({
                    minValue:1,
                    maxValue:4
                }), 'n')
                useHighlighter(faultyHighlighter(schedule, n))
            } else if (op === 'ok') {
                useHighlighter(makeHighlighter(plainSpan('hl')))
            } else if (op === 'none') useHighlighter(null)
            else if (op === 'frame') await frame()
            else if (op === 'set') {
                const v = tc.draw(highlightedValue, 'value')
                // A throwing setter leaves the old text in place.
                let next = model
                if (guarded(() => { next = assign(host, v) })) {
                    model = next
                }
            } else if (op === 'undo' || op === 'redo') {
                host.focus()
                host.dispatchEvent(op === 'undo' ?
                    key('z') :
                    key('z', true))
                model = host.value
            } else {
                const i = drawOffset(tc, model, 'caret')
                const text = tc.draw(inlineText.filter(
                    t => t.length > 0), 'text')
                await select(host, i, i)
                if (op === 'type') userEdit('insertText', text)
                else guarded(() => { scriptEdit('insertText', text) })
                model = splice(model, i, i, text)
            }
            await settle()
            assertEqual(host.value, model, `value after ${op}`)
            assertEqual(new FormData(form).get('f'), host.value,
                `form value after ${op}`)
        }
        // Remove the fault, then one edit: the host must re-style.
        useHighlighter(tc.draw(gs.booleans(), 'recoverWithOk') ?
            makeHighlighter(plainSpan('hl')) :
            null)
        await select(host, model.length, model.length)
        userEdit('insertText', 'x')
        model += 'x'
        await settle()
        tc.note(`faults thrown: ${thrown}`)
        if (thrown) tc.event('a fault was thrown')
        const value = host.value
        assert(hasLineEnd(host), 'line-end <br> after recovery')
        assertEqual(value, model, 'value after recovery')
        assertEqual(new FormData(form).get('f'), value,
            'form value after recovery')
        // AGENTS.md: a DOM-vs-render check skips values the render does
        // not preserve.
        if (oraclePreserved(value)) {
            assertEqual(markup(host), oracleRender(value),
                'DOM vs render after recovery')
        }
    } finally {
        window.removeEventListener('error', onError)
        await cleanup([el, form])
    }
}

propertyAsync(
    'host-recovers-after-failed-restyle: the host recovers once the ' +
        'fault is removed',
    tc => recoverCase(tc),
    { weight:0.2 }
)

// =========================================================================
// highlighter-seam-multi-host
// =========================================================================

/** A highlighter whose output names its version, so a missed
 * notification leaves visibly stale markup. */
function versioned ():TestHighlighter&{ version:number } {
    const h:TestHighlighter&{ version:number } = Object.assign(
        makeHighlighter(code => plainSpan(`hl-v${h.version}`)(code)),
        { version:1 }
    )
    return h
}

type SeamOp = 'add'|'remove'|'install'|'uninstall'|'notify'|
    'removeAndInstall'|'frame'

const SEAM_OPS:SeamOp[] = [
    'add', 'remove', 'install', 'install', 'uninstall', 'notify',
    'notify', 'removeAndInstall', 'frame',
]

propertyAsync(
    'highlighter-seam-multi-host: the highlighter reaches exactly the ' +
        'connected hosts',
    async tc => {
        const all:Host[] = []
        const trap = trapPageErrors()
        try {
            // Hosts other suites left connected subscribe too.
            const probe = makeHighlighter(() => null)
            useHighlighter(probe)
            const others = probe.live.size
            useHighlighter(null)

            const connected:Host[] = []
            const removed = new Map<Host, { value:string; markup:string }>()
            const old:TestHighlighter[] = [probe]
            let current:(TestHighlighter&{ version:number })|null = null

            const add = async () => {
                const el = await makeHost()
                el.value = tc.draw(highlightedValue, 'value')
                all.push(el)
                connected.push(el)
            }
            const remove = () => {
                if (!connected.length) return
                const x = tc.draw(gs.integers({
                    minValue:0,
                    maxValue:connected.length - 1
                }), 'which')
                const [el] = connected.splice(x, 1)
                el.remove()
                removed.set(el, { value:el.value, markup:markup(el) })
            }
            const install = () => {
                if (current) old.push(current)
                current = versioned()
                useHighlighter(current)
            }

            const initial = tc.draw(gs.integers({ minValue:1, maxValue:4 }),
                'hosts')
            for (let n = 0; n < initial; n++) await add()
            const steps = tc.draw(gs.integers({ minValue:1, maxValue:8 }),
                'steps')
            for (let step = 0; step < steps; step++) {
                const op = tc.draw(gs.sampledFrom(SEAM_OPS), 'op')
                if (op === 'add' && connected.length < 4) await add()
                else if (op === 'remove') remove()
                else if (op === 'install') install()
                else if (op === 'removeAndInstall') {
                    // Same task: teardown is still a microtask away.
                    remove()
                    install()
                } else if (op === 'uninstall') {
                    if (current) old.push(current)
                    current = null
                    useHighlighter(null)
                } else if (op === 'notify' && current) {
                    const h:TestHighlighter&{ version:number } = current
                    h.version++
                    h.notify()
                } else if (op === 'frame') await frame()
                await microtasks()

                if (current) {
                    const h:TestHighlighter = current
                    assertEqual(h.live.size, others + connected.length,
                        `subscriptions to the current highlighter (${op})`)
                }
                for (const h of old) {
                    assertEqual(h.live.size, 0,
                        `subscriptions to a replaced highlighter (${op})`)
                }
                await settle()
                trap.check(`after ${op}`)
                for (const el of connected) {
                    const value = el.value
                    if (preserved(value)) {
                        assertEqual(markup(el), renderPreview(value),
                            `connected host DOM vs render (${op})`)
                    }
                }
                for (const [el, was] of removed) {
                    assertEqual({ value:el.value, markup:markup(el) }, was,
                        `removed host unchanged (${op})`)
                }
            }
        } finally {
            trap.stop()
            await cleanup(all)
        }
    },
    { weight:0.2 }
)
