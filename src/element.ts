import { define } from 'microtags/generic'
import type {
    MicrotagElementClass,
    StaticRenderFn,
    StaticRenderPartsFn,
} from 'microtags/generic'
import {
    renderSegments,
    rerenderSegments,
    useHighlighter,
    watchHighlighter,
    type Highlighter,
} from './live-preview.js'
import {
    saveCaret,
    restoreCaret,
    keepCaret,
    keepLineEnd,
    lineEnd,
    isText,
    type CaretState,
} from './selection.js'
import {
    cacheFenceBlocks, inFencedCode, localWindow,
} from './tokenizer.js'
import { listEnter } from './list-enter.js'
import {
    formatFor,
    insertPending,
    type FormatCommand,
    type Formatted,
    type InlineCommand,
} from './format.js'
import { activeFormats } from './active-formats.js'
import {
    markupAllowed,
    patchHost,
    watchEdits,
    type Rendered,
} from './patch.js'
import {
    normalizeAndTrim,
    normalizeNewlines,
    TRIMMED_MARK,
} from './default-text.js'
import { UndoHistory } from './history.js'
import { onScriptEdit, routeScriptEdits } from './script-edit.js'
import { listen, newText, unlisten, viewOf } from './document-members.js'

export { useHighlighter }

/** The `inputType` of an Enter. */
const LINE_BREAKS = new Set(['insertLineBreak', 'insertParagraph'])

/** The two ends of a selection. */
interface Offsets {
    start:number;
    end:number;
}

interface EarlyProps {
    value?:string;
    defaultValue?:string;
}

const earlyProps = new WeakMap<HTMLElement, EarlyProps>()

// The disconnected host's accessors still reach its default, history
// and custom validity message.
const wasSetUp = new WeakMap<HTMLElement, {
    readDefault:() => string;
    readCustomError:() => string;
    history:UndoHistory;
}>()

// Attributes that must apply in the task that writes them, as on a
// textarea. microtags observes an attribute only when it is a prop.
const SYNC_ATTRIBUTES = [
    'readonly',
    'required',
    'minlength',
    'maxlength',
    'name',
] as const

/** No pending formats. One array, so that it compares as the same. */
const NONE_PENDING:InlineCommand[] = []

const SELECT_MODES:readonly string[] = ['select', 'start', 'end', 'preserve']

// The key pressed with Ctrl or Cmd, in lower case.
const SHORTCUTS = new Map<string, FormatCommand>([
    ['b', 'bold'],
    ['i', 'italic'],
    ['u', 'underline'],
    ['k', 'link'],
])

const asWritten = (raw:string|null) => raw

// Takes the values of props an effect reads only to follow them.
// Reading a prop's `.value` subscribes the running effect.
function track (...values:unknown[]):unknown[] {
    return values
}

// Members setup defines on the host. A setup that throws removes them,
// so the prototype accessors hold a value until it runs again.
const HOST_MEMBERS = [
    'selectionStart', 'selectionEnd', 'setRangeText', 'setSelectionRange',
    'select', 'format', 'activeFormats', 'value', 'defaultValue', 'name',
    'form', 'labels', 'validity', 'checkValidity', 'reportValidity',
    'setCustomValidity',
] as const

interface SetupContext {
    host:HTMLElement;
    effect(fn:() => void):void;
    onCleanup(fn:() => void):void;
    form(handlers:Record<string, never>):void;
}

/**
 * Run `body` as the host's setup. `body` passes `onRelease` the release
 * of everything it registers, as it registers it. If it throws, all of
 * that is released at once, the host is left uneditable, the error is
 * reported, and setup runs again when the installed highlighter changes
 * (a throwing `subscribe` is the fault that reaches here). A setup that
 * succeeds is released when the host is removed.
 */
function runSetup<C extends SetupContext> (
    ctx:C,
    body:(ctx:C, onRelease:(fn:() => void) => void) => void,
):void {
    const host = ctx.host
    let release:(() => void)|null = null
    ctx.onCleanup(() => {
        const done = release
        release = null
        done?.()
    })

    function attempt ():void {
        const releases:(() => void)[] = []
        let dead = false
        const releaseAll = () => {
            dead = true
            for (const fn of releases.splice(0)) fn()
        }
        release = releaseAll
        // Effects stay with microtags until removal; a dead one reads no
        // signal, so it never runs again.
        const child:C = {
            ...ctx,
            effect:fn => ctx.effect(() => { if (!dead) fn() }),
            onCleanup:fn => { releases.push(fn) },
        }
        try {
            body(child, fn => { releases.push(fn) })
        } catch (error) {
            releaseAll()
            ctx.form({})
            host.removeAttribute('contenteditable')
            for (const key of HOST_MEMBERS) Reflect.deleteProperty(host, key)
            release = retryOnHighlighter()
            reportError(error)
        }
    }

    function retryOnHighlighter ():() => void {
        let first = true
        let queued = false
        let stopped = false
        const stop = watchHighlighter(() => {
            if (first || queued) {
                first = false
                return
            }
            queued = true
            // Not inside the notification: setup adds a watcher.
            queueMicrotask(() => {
                if (stopped) return
                stopped = true
                stop()
                attempt()
            })
        })
        return () => {
            stopped = true
            stop()
        }
    }

    attempt()
}

type HostClass = MicrotagElementClass<Record<never, never>>

// microtags types every class with the render statics. This one has none
// until `render-statics.ts` adds them. `Omit` drops the constructor.
type ElementClass = Omit<HostClass, 'render'|'renderParts'>&{
    new ():InstanceType<HostClass>;
}

// No `.render()` here: microtags would call it in the browser for a host
// whose markup is blank, and replace a whitespace-only default with the
// output (ADR-010). `render-statics.ts` adds the `render` statics.
export const MarkdownArea = define('markdown-area')
    .withProps(p => ({
        // Presence attributes are booleans. The lengths stay strings:
        // each new one counts.
        readonly:p.boolean(),
        required:p.boolean(),
        minlength:asWritten,
        maxlength:asWritten,
        name:asWritten,
    }))
    // After `withProps`, whose type drops the form association.
    .formAssociated()
    .setup(outer => runSetup(outer, (ctx, onRelease) => {
        const host = ctx.host
        const internals = ctx.internals

        internals.role = 'textbox'
        internals.ariaMultiLine = 'true'

        // Read here: the form callback reports only a change, and one
        // that fired before setup is lost.
        let isDisabled = host.matches(':disabled')
        // Declared before the first `updateEditable()`, which reads it.
        let composing = false
        // The formats that the next inserted text gets, at the bare caret
        // in `selection`. Any other edit and any change of the selection
        // drops them; a blur does not, as `selection` is kept then.
        let pending = NONE_PENDING

        const isReadonly = () =>
            host.hasAttribute('readonly')

        // True while the tabindex on the host is one this element
        // added; a tabindex the page author wrote is never touched.
        let ownTabindex = false

        // Every `tabindex` write this element does not make is the
        // page's: once the page writes or removes it, it is not ours.
        const tabindexWrites = new MutationObserver(records => {
            if (records.length) ownTabindex = false
        })
        tabindexWrites.observe(host, {
            attributes:true,
            attributeFilter:['tabindex'],
        })
        // The next setup adds it again, so a tabindex it finds is the
        // page's.
        onRelease(() => {
            removeOwnTabindex()
            tabindexWrites.disconnect()
        })

        // Take the page's writes that the observer has not seen yet, so
        // a decision made now sees them.
        function takePageWrites () {
            if (tabindexWrites.takeRecords().length) ownTabindex = false
        }

        function addOwnTabindex () {
            takePageWrites()
            if (host.hasAttribute('tabindex')) return
            host.setAttribute('tabindex', '0')
            ownTabindex = true
            // Drop the record of this element's own write.
            tabindexWrites.takeRecords()
        }

        function removeOwnTabindex () {
            takePageWrites()
            if (!ownTabindex) return
            host.removeAttribute('tabindex')
            ownTabindex = false
            tabindexWrites.takeRecords()
        }

        // A host inserted again still has what the old setup wrote.
        updateEditable()

        // `value` or `defaultValue` set before setup, for example by a
        // framework that sets props before inserting the element.
        const early = takeEarlyProps(host)
        // Always extract, so a fallback textarea is removed.
        const fromChildren = extractDefault(host)
        const previous = wasSetUp.get(host)
        wasSetUp.delete(host)
        const storedDefault = early.defaultValue ??
            previous?.readDefault() ??
            fromChildren
        // A host inserted again keeps its value as is: it is text, not
        // markup, so no leading newline is dropped.
        const initial = early.value ??
            (previous ? host.textContent ?? '' : storedDefault)
        // Set once setup has finished. Until then a release gives the
        // next setup what this one took.
        let complete = false
        onRelease(() => {
            if (complete) return
            if (previous) wasSetUp.set(host, previous)
            earlyProps.set(host, {
                ...early,
                defaultValue:early.defaultValue ??
                    (previous ? undefined : storedDefault),
            })
        })

        // The `change` rule of a textarea (Chromium's). The first user
        // edit since focus or the last `change` saves the value before it
        // in `editBase`; blur fires `change` if the value differs from
        // it. A user edit that brings the value back to it clears it; a
        // script write does not. `quietValue` is the value while none is
        // saved.
        let quietValue = initial
        let editBase:string|null = null
        let lastHostText = initial
        let _defaultValue = storedDefault
        let dispatching = false
        // The text as of the last write or commit. Unlike `lastHostText`
        // it follows a composition.
        let shownText = initial
        // The selection the open composition replaced.
        let compositionPrior:{ start:number; end:number }|undefined
        // Whether it has edits that are not in the history yet.
        let compositionEdited = false
        let rafId = 0
        let pendingRestyle = false

        // What the host's children were last rendered from.
        let rendered:(Rendered&{
            fences:ReturnType<typeof cacheFenceBlocks>;
        })|null = null
        const edits = watchEdits(host, scheduleAdoption)
        // The records go with the observer, and a browser edit since the
        // last render may be among them. Without them the cache no longer
        // describes the host, so the next write covers all of it.
        onRelease(() => {
            edits.stop()
            rendered = null
        })
        // The host's text as of the last edit the element made or saw.
        // Any other text is a write by the page.
        let committed = initial
        let pendingAdoption = false

        // The only place that writes the host's children: `rendered`
        // describes them only as long as that holds. Only the blocks
        // that changed are replaced (ADR-023), and a write keeps the
        // caret, if it is in the host, at the same character offsets.
        function applyPreview (value:string):void {
            const segments = rendered ?
                rerenderSegments(rendered.value, rendered.segments, value) :
                renderSegments(value)
            const next = {
                value,
                segments,
                fences:cacheFenceBlocks(value, segments),
            }
            const touched = edits.touched(host.textContent === value)
            if (markupAllowed()) patchHost(host, rendered, next, touched)
            else showPlain(value)
            keepLineEnd(host)
            edits.forget()
            rendered = next
            shownText = value
            committed = host.textContent ?? ''
            syncEmpty()
        }

        // Part of `applyPreview`, for a page that refused the markup
        // policy: the host's text, with no markup parsed. It leaves out
        // the line end, which `applyPreview` puts back.
        function showPlain (value:string):void {
            const end = lineEnd(host)
            // Every child, not only elements: an XML document can hold a
            // CDATA section, which the selection offsets do not count.
            const plain = [...host.childNodes]
                .every(child => child === end || isText(child))
            if (plain && host.textContent === value) return

            const caret = saveCaret(host)
            const doc = host.ownerDocument
            host.replaceChildren(...(value ? [newText(doc, value)] : []))
            if (caret) keepCaret(host, caret)
        }

        // The line end `<br>` keeps an empty host from matching
        // `:empty`, so the stylesheet shows the placeholder by this
        // state as well.
        function syncEmpty ():void {
            const states = internals.states
            // Missing before Safari 17.4.
            if (!states) return
            if (host.textContent) states.delete('empty')
            else states.add('empty')
        }

        applyPreview(initial)
        // Kept until the render succeeds, so that a setup that runs
        // again after a fault still sees it.
        const mark = trimmedMark(host)
        if (mark) edits.quietly(() => mark.remove())

        const history = previous?.history.current().value === initial ?
            previous.history :
            new UndoHistory({ value:initial, selStart:0, selEnd:0 })
        history.endTypingGroup()

        // The host's own selection, as a textarea has one. It
        // follows the document selection while the host has focus, is
        // kept while it does not, and is put back when focus returns.
        // It is also the selection the next typed edit is made with,
        // which undo restores: the `input` event comes after the edit.
        const lastEntry = history.current()
        let selection:CaretState = {
            start:lastEntry.selStart,
            end:lastEntry.selEnd,
        }

        function hasFocus ():boolean {
            return host.matches(':focus')
        }

        // The stored selection, inside the current text.
        function ownSelection ():CaretState {
            const len = (host.textContent ?? '').length
            return {
                ...selection,
                start:Math.min(selection.start, len),
                end:Math.min(selection.end, len),
            }
        }

        function getSelection ():{
            start:number; end:number;
        } {
            const live = hasFocus() ? saveCaret(host) : null
            const { start, end } = live ?? ownSelection()
            return { start, end }
        }

        /** Whether these are the stored offsets. */
        function isStored ({ start, end }:Offsets):boolean {
            return start === selection.start && end === selection.end
        }

        // Every write of `selection` comes here. The event that causes it
        // can report the same offsets again (a blur, a focus, the
        // `selectionchange` of the element's own caret), which is no
        // change and keeps the pending formats. So does a caret that an
        // IME moves, as its text takes them up at the end.
        function storeSelection (state:CaretState):void {
            if (!composing && !isStored(state)) dropPending()
            selection = { ...state }
        }

        /** `storeSelection` for a selection that the page asks for. */
        function moveSelection (state:CaretState):void {
            if (!isStored(state)) dropPending()
            storeSelection(state)
        }

        function dropPending ():void {
            pending = NONE_PENDING
        }

        /**
         * The pending formats at these offsets: none where the selection
         * has moved and `selectionchange` is still to come. The caret of
         * a composition moves without ending them.
         */
        function pendingAt (at:Offsets):InlineCommand[] {
            return composing || isStored(at) ? pending : NONE_PENDING
        }

        function rememberSelection ():void {
            if (!hasFocus()) return
            storeSelection(saveCaret(host) ?? selection)
        }

        /**
         * Make `state` the host's selection. Only a focused host writes
         * the document selection: writing it would take focus.
         */
        function setSelection (state:CaretState):void {
            moveSelection(state)
            if (hasFocus()) restoreCaret(host, state)
        }

        function followSelection ():void {
            if (!hasFocus()) return
            rememberSelection()
            formatsMayDiffer()
        }

        // One keystroke asks several times: after `input`, on
        // `selectionchange` and at the re-style.
        let lastAnswer:{
            value:string;
            start:number;
            end:number;
            held:InlineCommand[];
            formats:FormatCommand[];
        }|null = null

        function currentFormats ():FormatCommand[] {
            const { start, end } = getSelection()
            const value = host.textContent ?? ''
            const held = pendingAt({ start, end })
            if (
                lastAnswer?.value !== value ||
                lastAnswer.start !== start ||
                lastAnswer.end !== end ||
                lastAnswer.held !== held
            ) {
                const cached = rendered?.fences ?? null
                const formats = activeFormats(
                    value, start, end, cached, held)
                lastAnswer = { value, start, end, held, formats }
            }
            return [...lastAnswer.formats]
        }

        // The active formats at the last event, or at setup. They are
        // always in one order, so the text of two lists compares them.
        let reported = currentFormats().join()

        /**
         * Fire `markdown-area:formatchange` if the active formats differ
         * from the ones at the last event. `emitInput()` calls it after
         * an edit's `input`; any other change of the text or the
         * selection calls `formatsMayDiffer()`.
         */
        function reportFormats ():void {
            // A removed host's members still reach here.
            if (signal.aborted) return
            const formats = currentFormats().join()
            if (formats === reported) return
            // Before the event: a listener can edit the host.
            reported = formats
            host.dispatchEvent(new Event(
                'markdown-area:formatchange',
                { bubbles:true }
            ))
        }

        /**
         * `reportFormats()`, except for a listener's change while an edit
         * still has an `input` event to come or in progress. The edit
         * then reports it.
         */
        function formatsMayDiffer ():void {
            if (!dispatching && !inInputEvent()) reportFormats()
        }

        // Aborted on teardown: a host inserted again runs setup again,
        // and listeners left from the old setup would run first.
        const listeners = new AbortController()
        const { signal } = listeners
        onRelease(() => listeners.abort())

        let doc = host.ownerDocument
        listen(doc, 'selectionchange', followSelection)
        onRelease(() => {
            unlisten(doc, 'selectionchange', followSelection)
        })
        onRelease(() => {
            composing = false
            if (rafId) cancelAnimationFrame(rafId)
            rafId = 0
            pendingRestyle = false
        })

        // A host moved into another document (a same-origin iframe) in
        // one task keeps its setup. It must be focused to be edited, so
        // on focus it follows that document's selection and routes its
        // window's `execCommand`.
        function followDocument ():void {
            if (host.ownerDocument === doc) return
            unlisten(doc, 'selectionchange', followSelection)
            doc = host.ownerDocument
            listen(doc, 'selectionchange', followSelection)
            routeScriptEdits(doc)
        }

        function moveHistory (direction:'undo'|'redo'):void {
            const entry = history[direction]()
            dropPending()
            if (entry) applyHistoryEntry(entry)
            else formatsMayDiffer()
        }

        function applyHistoryEntry (entry:{
            value:string;
            selStart:number;
            selEnd:number;
        }):void {
            lastHostText = entry.value
            applyPreview(entry.value)
            restoreCaret(host, {
                start:entry.selStart,
                end:entry.selEnd,
            })
            rememberSelection()
            syncFormValue()
            updateValidity()
            emitInput()
        }

        /**
         * Fire the element's own `input` event. A page listener can edit
         * the host from inside it, so calls nest.
         */
        /** A write by page script, which is not a user change. */
        function scriptWrote (value:string):void {
            if (editBase === null) quietValue = value
        }

        /** An edit by the user, which fires `input`. */
        function userEdited ():void {
            if (editBase === null) editBase = quietValue
            if ((host.textContent ?? '') === editBase) editBase = null
        }

        function emitInput ():void {
            const outer = dispatching
            dispatching = true
            userEdited()
            host.dispatchEvent(new Event('input', { bubbles:true }))
            dispatching = outer
            // One for the outermost: its later listeners come first.
            if (!outer) reportFormats()
        }

        function scheduleRestyle ():void {
            if (pendingRestyle || composing) return
            pendingRestyle = true
            rafId = requestAnimationFrame(() => {
                pendingRestyle = false
                rafId = 0
                // A composition can start after the frame is queued; its
                // end schedules another.
                if (composing) return
                adoptForeignWrite()
                const val = host.textContent ?? ''
                applyPreview(val)
                formatsMayDiffer()
            })
        }

        // In a task, not a microtask: microtasks run between the listeners
        // of a native `input` event, before the element has recorded the
        // edit, and a task cannot.
        function scheduleAdoption ():void {
            if (pendingAdoption) return
            pendingAdoption = true
            const { port1, port2 } = new MessageChannel()
            port1.onmessage = () => {
                pendingAdoption = false
                port1.close()
                if (listeners.signal.aborted) return
                adoptForeignWrite()
                scheduleRestyle()
                formatsMayDiffer()
            }
            port2.postMessage(null)
        }

        // Take a write to the host's children by page script as the value,
        // in its own undo step and with no `input` event. The next frame
        // re-styles it. Called before a user edit too, so that the edit is
        // not taken together with the write.
        function adoptForeignWrite ():void {
            if (composing) return
            // A write can take the line end with it.
            edits.quietly(() => keepLineEnd(host))
            syncEmpty()
            const text = host.textContent ?? ''
            if (text === committed) return

            dropPending()
            const value = normalizeNewlines(text)
            const caret = saveCaret(host) ??
                { start:value.length, end:value.length }
            // `setRangeText` leaves no step; keep what the write replaced.
            const { value:previous } = history.current()
            if (previous !== committed) {
                history.push({
                    value:committed,
                    selStart:committed.length,
                    selEnd:committed.length,
                }, 'other')
            }
            if (value !== text) applyPreview(value)
            // A delete compares with `shownText`; keep it the written text.
            committed = lastHostText = shownText = value
            scriptWrote(value)
            syncFormValue()
            updateValidity()
            history.push({
                value,
                selStart:caret.start,
                selEnd:caret.end,
            }, 'other', selection)
            rememberSelection()
            // The caller can be a getter, or a step before an edit's
            // `input`, so the formats are compared in a task.
            scheduleAdoption()
        }

        // For the members that read or edit the text: a page can write
        // and call one before the posted task runs. A page's listener can
        // also call one during a native `input` event, before the element
        // has recorded the edit; the text is the user's then.
        function adoptBeforeUse ():void {
            if (!inInputEvent()) adoptForeignWrite()
        }

        /** Whether a listener for the host's `input` event is running. */
        function inInputEvent ():boolean {
            const event = viewOf(host.ownerDocument)?.event
            return event?.type === 'input' && event.target === host
        }

        function syncFormValue () {
            const name = host.getAttribute('name')
            if (name) {
                internals.setFormValue(
                    host.textContent ?? ''
                )
            } else {
                internals.setFormValue(null)
            }
        }

        // Kept across removal, as on a textarea.
        let _customError = previous?.readCustomError() ?? ''

        function updateValidity () {
            const value = host.textContent ?? ''

            if (_customError) {
                internals.setValidity(
                    { customError:true },
                    _customError,
                    host
                )
                return
            }

            if (
                host.hasAttribute('required') &&
                value === ''
            ) {
                internals.setValidity(
                    { valueMissing:true },
                    'Please fill out this field.',
                    host
                )
                return
            }

            const min = parseLength(host.getAttribute('minlength'))
            if (
                min > 0 &&
                value.length > 0 &&
                value.length < min
            ) {
                internals.setValidity(
                    { tooShort:true },
                    `Please lengthen this text to ${min}` +
                        ' characters or more (you are' +
                        ' currently using' +
                        ` ${value.length} characters).`,
                    host
                )
                return
            }

            const max = getMaxlength()
            if (
                max >= 0 &&
                value.length > max
            ) {
                internals.setValidity(
                    { tooLong:true },
                    `Please shorten this text to ${max}` +
                        ' characters or less (you are' +
                        ' currently using' +
                        ` ${value.length} characters).`,
                    host
                )
                return
            }

            internals.setValidity({})
        }

        syncFormValue()
        updateValidity()

        function clamp (n:number, max:number):number {
            // NaN is 0, as Web IDL converts it. Other offsets out of
            // range are clamped, not wrapped as in a textarea (README).
            if (Number.isNaN(n)) return 0
            if (n < 0) return 0
            if (n > max) return max
            return n
        }

        Object.defineProperty(host, 'selectionStart', {
            get () {
                return getSelection().start
            },
            set (v:number) {
                adoptBeforeUse()
                const len = (host.textContent ?? '').length
                const s = clamp(v, len)
                const curEnd = getSelection().end
                const e = Math.max(s, clamp(curEnd, len))
                setSelection({ start:s, end:e })
                formatsMayDiffer()
            },
            configurable:true,
            enumerable:true,
        })

        Object.defineProperty(host, 'selectionEnd', {
            get () {
                return getSelection().end
            },
            set (v:number) {
                adoptBeforeUse()
                const len = (host.textContent ?? '').length
                const e = clamp(v, len)
                const curStart = getSelection().start
                const s = Math.min(clamp(curStart, len), e)
                setSelection({ start:s, end:e })
                formatsMayDiffer()
            },
            configurable:true,
            enumerable:true,
        })

        Object.defineProperty(host, 'setRangeText', {
            value (
                replacement:string,
                start?:number,
                end?:number,
                selectMode?:string,
            ) {
                // Web IDL rejects these before the method runs: no
                // overload takes two arguments, and the mode is an enum.
                if (arguments.length === 2) {
                    throw new TypeError(
                        'setRangeText: a start needs an end.'
                    )
                }
                const mode = selectMode === undefined ?
                    'preserve' :
                    String(selectMode)
                if (!SELECT_MODES.includes(mode)) {
                    throw new TypeError(
                        `setRangeText: '${mode}' is not a valid ` +
                        'SelectionMode.'
                    )
                }
                adoptBeforeUse()
                const val = host.textContent ?? ''
                // Taken before the write, which can clamp it.
                const sel = getSelection()
                let s:number
                let e:number
                if (
                    start !== undefined &&
                    end !== undefined
                ) {
                    // Web IDL `unsigned long`: NaN is 0, a fraction is
                    // truncated, a negative number wraps around.
                    s = start >>> 0
                    e = end >>> 0
                    if (s > e) {
                        throw new DOMException(
                            'The start offset is greater than the end.',
                            'IndexSizeError'
                        )
                    }
                    s = Math.min(s, val.length)
                    e = Math.min(e, val.length)
                } else {
                    s = sel.start
                    e = sel.end
                }

                // The HTML spec measures the new selection with the
                // replacement as given, before its newlines normalize.
                const newLength = replacement.length
                // A textarea normalizes newlines over its whole value, so
                // a CR at the end of the text and an LF after the range
                // are one newline. Unlike the value setter, a leading
                // newline stays: this is text, not markup.
                if (replacement.endsWith('\r') && val[e] === '\n') {
                    replacement = replacement.slice(0, -1)
                }
                replacement = replacement.replace(/\r\n?/g, '\n')

                const before = val.slice(0, s)
                const after = val.slice(e)
                const newVal = before + replacement + after

                dropPending()
                lastHostText = newVal
                applyPreview(newVal)
                scriptWrote(newVal)
                syncFormValue()
                updateValidity()

                const replEnd = s + newLength
                let ns:number
                let ne:number
                if (mode === 'select') {
                    ns = s
                    ne = replEnd
                } else if (mode === 'start') {
                    ns = ne = s
                } else if (mode === 'end') {
                    ns = ne = replEnd
                } else {
                    // The HTML spec's adjustment for 'preserve': each end
                    // of the old selection after the range moves by the
                    // change in length, one inside it goes to the edge.
                    const delta = newLength - (e - s)
                    ns = sel.start
                    ne = sel.end
                    if (ns > e) {
                        ns += delta
                    } else if (ns > s) {
                        ns = s
                    }
                    if (ne > e) {
                        ne += delta
                    } else if (ne > s) {
                        ne = replEnd
                    }
                }
                // Counted before normalizing, an end can pass the value.
                setSelection({
                    start:Math.min(ns, newVal.length),
                    end:Math.min(ne, newVal.length),
                })
                formatsMayDiffer()
            },
            configurable:true,
            writable:true,
        })

        Object.defineProperty(host, 'setSelectionRange', {
            value (start:number, end:number) {
                adoptBeforeUse()
                const len = (host.textContent ?? '').length
                const s = clamp(start, len)
                const e = clamp(end, len)
                setSelection({
                    start:Math.min(s, e),
                    end:Math.max(s, e),
                })
                formatsMayDiffer()
            },
            configurable:true,
            writable:true,
        })

        Object.defineProperty(host, 'select', {
            value () {
                adoptBeforeUse()
                const len = (host.textContent ?? '').length
                // As on a textarea, this one takes focus.
                moveSelection({ start:0, end:len })
                restoreCaret(host, selection)
                formatsMayDiffer()
            },
            configurable:true,
            writable:true,
        })

        Object.defineProperty(host, 'value', {
            get () {
                return host.textContent ?? ''
            },
            set (v:string) {
                const normalized = normalizeNewlines(toValueString('value', v))
                dropPending()
                // A textarea moves its caret to the end of a new value.
                if (!hasFocus() && normalized !== host.textContent) {
                    const end = normalized.length
                    storeSelection({ start:end, end })
                }
                lastHostText = normalized
                applyPreview(normalized)
                scriptWrote(normalized)
                syncFormValue()
                updateValidity()
                history.clear({
                    value:normalized,
                    selStart:0,
                    selEnd:0,
                })
                formatsMayDiffer()
            },
            configurable:true,
            enumerable:true,
        })

        Object.defineProperty(host, 'defaultValue', {
            get () {
                return _defaultValue
            },
            set (v:string) {
                _defaultValue = normalizeNewlines(
                    toValueString('defaultValue', v)
                )
            },
            configurable:true,
            enumerable:true,
        })

        Object.defineProperty(host, 'name', {
            get () {
                return host.getAttribute('name') ?? ''
            },
            set (v:string) {
                host.setAttribute('name', v)
                syncFormValue()
            },
            configurable:true,
            enumerable:true,
        })

        Object.defineProperty(host, 'form', {
            get () {
                return internals.form
            },
            configurable:true,
            enumerable:true,
        })

        Object.defineProperty(host, 'labels', {
            get () {
                return internals.labels
            },
            configurable:true,
            enumerable:true,
        })

        Object.defineProperty(host, 'validity', {
            get () {
                return internals.validity
            },
            configurable:true,
            enumerable:true,
        })

        Object.defineProperty(host, 'checkValidity', {
            value () {
                return internals.checkValidity()
            },
            configurable:true,
            writable:true,
        })

        Object.defineProperty(host, 'reportValidity', {
            value () {
                return internals.reportValidity()
            },
            configurable:true,
            writable:true,
        })

        Object.defineProperty(host, 'setCustomValidity', {
            value (msg:string) {
                // A DOMString, as on a textarea: `null` is "null".
                _customError = String(msg)
                updateValidity()
            },
            configurable:true,
            writable:true,
        })

        host.addEventListener('compositionstart', () => {
            // A caret moved just before ends the pending formats.
            rememberSelection()
            composing = true
            compositionPrior = saveCaret(host) ?? undefined
        }, { signal })

        host.addEventListener('compositionend', endComposition, { signal })

        // Also called when a composition can no longer continue (the
        // host lost focus or editability), as no end event may come.
        function endComposition ():void {
            composing = false
            edits.quietly(() => keepLineEnd(host))
            commitComposition()
            scheduleRestyle()
            formatsMayDiffer()
        }

        // A composition is one undo step, so its updates reach the history
        // only here. As a textarea does, it may run past maxlength and is
        // cut now. `lastHostText` is still the text it started on. The
        // pending formats wait until now too, as their markers cannot be
        // written under the IME.
        function commitComposition ():void {
            const text = host.textContent ?? ''
            const max = getMaxlength()
            const caret = saveCaret(host)
            const prior = compositionPrior
            const isSame = text === lastHostText
            const taken = isSame ? null : takePending(text, pending, prior)
            const limited = !taken && max >= 0 && text.length > max &&
                !isSame ?
                // With the caret gone elsewhere, an offset past the end
                // makes `limitEdit` compare the texts alone.
                limitEdit(lastHostText, text, max,
                    caret?.end ?? text.length + 1, prior) :
                null
            const value = taken?.value ?? limited?.value ?? text
            const changed = value !== text
            const at = taken?.selEnd ?? (changed ? limited!.caret : null)
            const newCaret = at === null ? null : { start:at, end:at }
            lastHostText = value

            if (changed) applyPreview(value)
            // A selection that left the host stays where it went.
            if (caret && newCaret) keepCaret(host, newCaret)
            if (changed) {
                syncFormValue()
                updateValidity()
            }
            if (compositionEdited) {
                compositionEdited = false
                const end = { start:value.length, end:value.length }
                const sel = newCaret ?? caret ?? end
                history.push({
                    value,
                    selStart:sel.start,
                    selEnd:sel.end,
                }, 'other', prior)
            }
            rememberSelection()
            if (taken) {
                // After a blur the stored caret is the only one.
                storeSelection(newCaret!)
                pending = taken.pending
            } else if (prior && !isStored(prior)) {
                dropPending()
            }
            compositionPrior = undefined
            if (changed) emitInput()
        }

        function getMaxlength ():number {
            return parseLength(host.getAttribute('maxlength'))
        }

        // The history commands run in this task. One native undo in
        // WebKit sends several `historyUndo` events.
        const historyRan = new Set<string>()

        // A message, not a timer: it is delivered before a message or
        // a 0ms timer that is queued after it.
        function endHistoryTask ():void {
            const { port1, port2 } = new MessageChannel()
            port1.onmessage = () => {
                historyRan.clear()
                port1.close()
            }
            port2.postMessage(null)
        }

        // The formats that were pending before a drop. The browser puts the
        // caret where the text goes before it fires `beforeinput`, which
        // is no move by the user. If the page cancels the drop, it is one.
        let pendingForDrop = NONE_PENDING

        host.addEventListener('beforeinput', (e) => {
            const itype = (e as InputEvent).inputType
            // Exact where it fires: the selection may have moved since
            // the last `selectionchange`.
            adoptForeignWrite()
            pendingForDrop = itype === 'insertFromDrop' ?
                pending :
                NONE_PENDING
            rememberSelection()
            if (itype !== 'historyUndo' && itype !== 'historyRedo') return
            e.preventDefault()
            // A page can dispatch these on a locked host.
            if (isDisabled || isReadonly()) return
            // The history does not have the composed text yet.
            if (composing || historyRan.has(itype)) return
            if (!historyRan.size) endHistoryTask()
            historyRan.add(itype)
            moveHistory(itype === 'historyUndo' ? 'undo' : 'redo')
        }, { signal })

        // True while `document.execCommand` runs on this host; its
        // `input` events are then folded into one edit.
        let scriptEditing = false
        let scriptChanged = false

        // Capture phase: on the target, capture listeners run before
        // bubble listeners, so this runs first even when a page (or
        // Preact's `onInput`) added its listener before setup ran.
        host.addEventListener('input', (e) => {
            // The browser's events have an `inputType`, the element's
            // own do not. A page listener's edit fires the browser's
            // while the element's event is dispatched.
            if (dispatching && !('inputType' in e)) return
            e.stopImmediatePropagation()
            if (scriptEditing) {
                scriptChanged = true
                return
            }
            const itype = (e as InputEvent).inputType
            if (composing && LINE_BREAKS.has(itype)) dropDoubledBreak()
            commitInput(
                itype === 'insertText' ? 'typing' : 'other',
                selection,
                itype?.startsWith('delete') ? shownText : undefined,
                itype === 'insertFromDrop' ? pendingForDrop : undefined,
            )
        }, { capture:true, signal })

        // The line end cannot be put back while the IME edits the last line,
        // and without it Chromium makes a break there two newlines
        // (ADR-026). Only the second one is taken out, so that the nodes
        // of the composition stay.
        function dropDoubledBreak ():void {
            const { start, end } = selection
            const meant = shownText.slice(0, start) + '\n' +
                shownText.slice(end)
            if (end !== shownText.length ||
                host.textContent !== meant + '\n') return
            let last:Node|null = host
            while (last && !isText(last)) last = last.lastChild
            if (!last?.data.endsWith('\n')) return

            const doubled = last
            edits.quietly(() => {
                doubled.data = doubled.data.slice(0, -1)
                keepLineEnd(host)
            })
            restoreCaret(host, { start:meant.length, end:meant.length })
        }

        // A page edits the value as it would a textarea's: select a
        // range, then `execCommand('insertText')` or `('delete')`. The
        // browser can split the edit and add a trailing newline, so the
        // value is rebuilt from the text and the selection before the
        // command, and the edit is committed once (ADR-025).
        const offScriptEdit = onScriptEdit(host, (run, command, text) => {
            const edits = command === 'insertText' || command === 'delete'
            if (!edits || scriptEditing) return run()
            adoptBeforeUse()

            const before = host.textContent ?? ''
            const sel = getSelection()
            scriptEditing = true
            scriptChanged = false
            try {
                return run()
            } finally {
                scriptEditing = false
                // A command can throw after it edited the host.
                if (scriptChanged) {
                    commitScriptEdit(command, text, before, sel)
                }
            }
        })
        onRelease(offScriptEdit)

        function commitScriptEdit (
            command:string,
            text:string|undefined,
            before:string,
            sel:{ start:number; end:number },
        ):void {
            // Inserted line endings are normalized on their own, so a
            // final CR does not join an LF after the selection.
            const inserted = command === 'insertText' ?
                normalizeNewlines(String(text ?? '')) :
                ''
            // A textarea edits whole characters: it moves an end inside
            // one to the end of it.
            const from = characterEnd(before, sel.start)
            const to = characterEnd(before, sel.end)
            // A collapsed delete removes a character the browser picks.
            if (command === 'insertText' || from !== to) {
                const rest = before.slice(0, from) + before.slice(to)
                // Chromium's textarea: a text that starts with a CRLF is
                // refused where there is no room for it, and then its
                // selection stays. Any other text deletes the selection.
                const max = getMaxlength()
                if (!composing && max >= 0 && rest.length >= max &&
                    sel.start !== sel.end &&
                    String(text ?? '').startsWith('\r\n')) {
                    applyPreview(before)
                    restoreCaret(host, sel)
                    rememberSelection()
                    return
                }
                const at = insertionPoint(
                    rest, from, inserted, before.slice(from, to))
                const value = rest.slice(0, at) + inserted + rest.slice(at)
                // Chromium's textarea: an insert of no text that deletes
                // up to the end of the value leaves the caret before a
                // final newline, not on the empty last line.
                const beforeLineEnd = command === 'insertText' &&
                    inserted === '' && from !== to &&
                    at === value.length && value.endsWith('\n')
                const caret = at + inserted.length - (beforeLineEnd ? 1 : 0)
                if ((host.textContent ?? '') !== value) {
                    applyPreview(value)
                    restoreCaret(host, { start:caret, end:caret })
                } else if (beforeLineEnd) {
                    restoreCaret(host, { start:caret, end:caret })
                }
            }
            // A page's edit is never merged with typing, even when it
            // inserts a single character.
            commitInput(
                'other',
                sel,
                command === 'delete' ? before : undefined,
            )
        }

        /**
         * Record the host's text after an edit: enforce maxlength, sync
         * the form, push history and fire one `input` event. `prior` is
         * the selection before the edit, when known. A delete passes the
         * text it started on as `deletedFrom`: if that is still the text,
         * the browser only removed the line end, and nothing is recorded.
         * `held` are the pending formats, where not those at `prior`.
         */
        function commitInput (
            kind:'typing'|'other',
            prior?:{ start:number; end:number },
            deletedFrom?:string,
            held = prior ? pendingAt(prior) : NONE_PENDING,
        ):void {
            // Typing on the last line removes the line end. Put it back
            // now, before the next key, or an Enter there adds two
            // newlines (ADR-026).
            if (!composing) edits.quietly(() => keepLineEnd(host))
            let newText = host.textContent ?? ''
            if (newText === deletedFrom) {
                scheduleRestyle()
                return
            }
            const placed = composing || !prior ?
                null :
                placeInPair(lastHostText, newText, prior, getMaxlength())
            if (placed) {
                newText = placed.value
                applyPreview(newText)
                restoreCaret(host, { start:placed.caret, end:placed.caret })
            }
            // A composition takes them up when it ends.
            const taken = composing ? null : takePending(newText, held, prior)
            if (taken) {
                if (taken.value !== newText) {
                    newText = taken.value
                    kind = 'other'
                    applyPreview(newText)
                }
                // The browser selects text that is dropped.
                restoreCaret(host, {
                    start:taken.selStart,
                    end:taken.selEnd,
                })
            }
            shownText = newText
            const max = getMaxlength()
            const over = max >= 0 && newText.length > max
            const limited = over && !composing ?
                limitEdit(lastHostText, newText, max, getSelection().end,
                    prior) :
                null

            if (limited && limited.value !== newText) {
                const trimmed = limited.value
                const prevText = lastHostText
                applyPreview(trimmed)
                restoreCaret(host, {
                    start:limited.caret,
                    end:limited.caret,
                })
                lastHostText = trimmed
                syncFormValue()
                updateValidity()

                // Text over a selection is an edit even if it is the same.
                const isOver = !!prior && prior.start !== prior.end
                if (trimmed !== prevText || isOver) {
                    const sel = getSelection()
                    history.push({
                        value:trimmed,
                        selStart:sel.start,
                        selEnd:sel.end,
                    }, kind, prior)
                    emitInput()
                } else if (!dispatching) {
                    // No `input` comes, but a pending format can be gone.
                    reportFormats()
                }
                rememberSelection()
                return
            }

            // The cut at the end of a composition compares with the text
            // it started on.
            if (!composing) lastHostText = newText
            committed = newText
            syncFormValue()
            updateValidity()
            syncEmpty()

            const sel = getSelection()
            if (composing) {
                compositionEdited = true
            } else {
                history.push({
                    value:newText,
                    selStart:sel.start,
                    selEnd:sel.end,
                }, kind, prior)
            }
            rememberSelection()
            if (taken) pending = taken.pending

            emitInput()
            scheduleRestyle()
        }

        /**
         * End the pending formats, as an edit does, and give the value
         * with the markers of `held` around the text that the edit
         * inserted. For text of only whitespace the value is `text`, with
         * the formats that are still pending. Null where the edit takes
         * nothing up: nothing was pending, it is not a plain insert at the
         * caret, it holds a line break (Enter), or the text or its markers
         * do not fit.
         */
        function takePending (
            text:string,
            held:InlineCommand[],
            prior?:Offsets,
        ):ReturnType<typeof insertPending>|null {
            dropPending()
            if (!prior || !held.length) return null

            const at = characterEnd(lastHostText, prior.start)
            const end = at + text.length - lastHostText.length
            const inserted = text.slice(at, end)
            const isInsert = end > at && text ===
                lastHostText.slice(0, at) + inserted + lastHostText.slice(at)
            if (!isInsert || inserted.includes('\n')) return null

            const result = insertPending(lastHostText, at, inserted, held)
            const max = getMaxlength()
            return max >= 0 && result.value.length > max ? null : result
        }

        function applyListEdit (
            newValue:string,
            newPos:number,
            priorSel?:{ start:number; end:number },
        ):void {
            const prior = priorSel ?? {
                start:newPos, end:newPos,
            }
            dropPending()
            lastHostText = newValue
            applyPreview(newValue)
            restoreCaret(host, {
                start:newPos,
                end:newPos,
            })
            rememberSelection()
            syncFormValue()
            updateValidity()
            history.push({
                value:newValue,
                selStart:newPos,
                selEnd:newPos,
            }, 'other', prior)
            emitInput()
        }

        /**
         * Commit a format as a user edit; false if it changes nothing or
         * does not fit. One that only moves the selection, or sets or
         * drops a pending format, is no edit.
         */
        function executeFormat (
            result:Formatted,
            prior:{ start:number; end:number },
        ):boolean {
            const text = host.textContent ?? ''
            const { selStart, selEnd } = result
            if (result.value === text) {
                const moves = selStart !== prior.start ||
                    selEnd !== prior.end
                if (!moves && !result.pending) return false
                if (!hasFocus()) host.focus()
                setSelection({ start:selStart, end:selEnd })
                pending = result.pending ?? NONE_PENDING
                formatsMayDiffer()
                return true
            }
            const max = getMaxlength()
            // An unwrap only shrinks, so it applies over the limit too.
            const length = text.length
            if (max >= 0 && result.value.length > Math.max(max, length)) {
                return false
            }

            // Before the write: the `focus` listener takes the text it
            // finds as the one that `change` compares with.
            if (!hasFocus()) host.focus()
            dropPending()
            lastHostText = result.value
            applyPreview(result.value)
            setSelection({ start:selStart, end:selEnd })
            syncFormValue()
            updateValidity()

            history.push(
                { value:result.value, selStart, selEnd }, 'other', prior)

            emitInput()
            return true
        }

        /**
         * Apply a command to the host's own selection, which it keeps
         * while another control has focus. The shortcuts and `format()`
         * both come here, so they cannot differ (ADR-030).
         */
        function runFormat (command:FormatCommand):boolean {
            const format = formatFor(command)
            if (!format) {
                throw new TypeError(
                    `format: '${String(command)}' is not a format command.`
                )
            }
            if (isDisabled || isReadonly() || composing) return false
            adoptBeforeUse()
            const sel = getSelection()
            const value = host.textContent ?? ''
            const result = format(value, sel.start, sel.end, pendingAt(sel))
            return executeFormat(result, sel)
        }

        Object.defineProperty(host, 'format', {
            value:runFormat,
            configurable:true,
            writable:true,
        })

        Object.defineProperty(host, 'activeFormats', {
            value:():FormatCommand[] => {
                adoptBeforeUse()
                return currentFormats()
            },
            configurable:true,
            writable:true,
        })

        host.addEventListener('keydown', (e:KeyboardEvent) => {
            // A listener that ran first (a capture-phase autocomplete,
            // say) owns this key.
            if (e.defaultPrevented) return
            const mod = e.ctrlKey || e.metaKey
            // An Enter that commits an IME candidate belongs to the
            // composition; rewriting the DOM here would break it.
            const imeEnter = e.key === 'Enter' && (
                e.isComposing ||
                composing ||
                e.keyCode === 229
            )
            if (imeEnter) return
            // The history does not have the composed text yet, and a
            // format would rewrite the host under the IME.
            if (composing && mod && /^[zybiuk]$/i.test(e.key)) {
                e.preventDefault()
                return
            }
            adoptForeignWrite()

            if (
                e.key === 'Enter' &&
                !mod &&
                !isDisabled &&
                !isReadonly()
            ) {
                const value = host.textContent ?? ''
                const sel = getSelection()
                const fences = rendered?.fences ?? null
                const edit = listEnter(value, sel.start, sel.end,
                    localWindow(value, sel.start, sel.end, fences))
                if (!edit || inFencedCode(value, sel.start, fences)) return

                e.preventDefault()

                const max = getMaxlength()
                if (!edit.exit && max >= 0 && edit.value.length > max) {
                    // The marker does not fit; insert a bare newline if
                    // that does, as a textarea would.
                    const plain = value.slice(0, sel.start) + '\n' +
                        value.slice(sel.end)
                    if (plain.length <= max) {
                        applyListEdit(plain, sel.start + 1, sel)
                    } else {
                        dropPending()
                        formatsMayDiffer()
                    }
                    return
                }
                applyListEdit(edit.value, edit.caret, sel)
                return
            }

            // Shift and Caps Lock report the letter as "Z".
            const zKey = e.key === 'z' || e.key === 'Z'

            if (
                mod &&
                zKey &&
                !e.shiftKey &&
                !isDisabled &&
                !isReadonly()
            ) {
                e.preventDefault()
                moveHistory('undo')
                return
            }

            if (
                mod &&
                ((zKey && e.shiftKey) ||
                    e.key === 'y') &&
                !isDisabled &&
                !isReadonly()
            ) {
                e.preventDefault()
                moveHistory('redo')
                return
            }

            const command = mod && SHORTCUTS.get(e.key.toLowerCase())
            if (command && !isDisabled && !isReadonly()) {
                e.preventDefault()
                runFormat(command)
                return
            }

            if (
                e.key === 'Enter' &&
                mod &&
                !isDisabled &&
                !isReadonly()
            ) {
                e.preventDefault()
                const submit = new Event(
                    'markdown-area:submit',
                    { bubbles:true, cancelable:true }
                )
                const allowed = host.dispatchEvent(submit)
                if (allowed && internals.form) {
                    internals.form.requestSubmit()
                }
            }
        }, { signal })

        host.addEventListener('focus', () => {
            followDocument()
            quietValue = host.textContent ?? ''
            editBase = null
            // As a textarea does, the host gets back its own selection,
            // unless a selection placed in it is what focused it.
            // Chromium's `focus()` puts the caret at the start first.
            const live = saveCaret(host)
            if (!live || live.end === 0) restoreCaret(host, ownSelection())
            // No `selectionchange` follows for a selection it had already.
            formatsMayDiffer()
        }, { signal })

        host.addEventListener('blur', () => {
            // The document selection is still in the host here; a
            // `selectionchange` queued before the blur comes too late.
            storeSelection(saveCaret(host) ?? selection)
            if (composing) endComposition()
            const current = host.textContent ?? ''
            const changed = editBase !== null && current !== editBase
            quietValue = current
            editBase = null
            if (changed) {
                host.dispatchEvent(
                    new Event('change', { bubbles:true })
                )
            }
            formatsMayDiffer()
        }, { signal })

        // Without contenteditable a readonly host is still a textbox,
        // so say it is read-only, as a readonly <textarea> does.
        function syncReadOnly () {
            internals.ariaReadOnly = isReadonly() ? 'true' : 'false'
        }

        function updateEditable () {
            syncReadOnly()
            const isLocked = isDisabled || isReadonly()
            if (composing && isLocked) endComposition()
            if (isDisabled) {
                host.removeAttribute('contenteditable')
                removeOwnTabindex()
            } else if (isReadonly()) {
                host.removeAttribute('contenteditable')
                addOwnTabindex()
            } else {
                removeOwnTabindex()
                host.setAttribute(
                    'contenteditable',
                    'plaintext-only'
                )
            }
            // Setup calls this before the formats can be compared, but
            // nothing is pending then.
            if (isLocked && pending.length) {
                dropPending()
                formatsMayDiffer()
            }
        }

        function syncPlaceholder () {
            internals.ariaPlaceholder =
                host.getAttribute('placeholder') || null
        }
        syncPlaceholder()

        function syncRequired () {
            internals.ariaRequired =
                host.hasAttribute('required') ? 'true' : 'false'
        }

        const observer = new MutationObserver(syncPlaceholder)
        observer.observe(host, {
            attributes:true,
            attributeFilter:['placeholder'],
        })
        onRelease(() => observer.disconnect())

        // These run as the attribute is written; a MutationObserver
        // would leave the host editable until a microtask later.
        ctx.effect(() => {
            track(ctx.props.readonly.value)
            updateEditable()
        })
        ctx.effect(() => {
            track(ctx.props.required.value)
            syncRequired()
            updateValidity()
        })
        ctx.effect(() => {
            track(ctx.props.minlength.value, ctx.props.maxlength.value)
            updateValidity()
        })
        // An unnamed host set a null form value, which a new name
        // does not replace by itself.
        ctx.effect(() => {
            track(ctx.props.name.value)
            syncFormValue()
        })

        ctx.form({
            reset () {
                dropPending()
                lastHostText = _defaultValue
                applyPreview(_defaultValue)
                scriptWrote(_defaultValue)
                syncFormValue()
                updateValidity()
                // Like the value setter: the old steps would undo to
                // values from before the reset.
                history.clear({
                    value:_defaultValue,
                    selStart:0,
                    selEnd:0,
                })
                formatsMayDiffer()
            },
            disabled (dis:boolean) {
                isDisabled = dis
                updateEditable()
            },
            restore (
                state:FormData|string|null,
            ) {
                if (typeof state === 'string') {
                    // The state is a value this host saved, so a
                    // leading newline is content, not markup.
                    const normalized = normalizeNewlines(state)
                    dropPending()
                    lastHostText = normalized
                    applyPreview(normalized)
                    scriptWrote(normalized)
                    syncFormValue()
                    updateValidity()
                    history.clear({
                        value:normalized,
                        selStart:0,
                        selEnd:0,
                    })
                    formatsMayDiffer()
                }
            },
        })

        // The cached markup came from the old highlighter output.
        function restyleAll ():void {
            rendered = null
            scheduleRestyle()
        }

        // Follow the installed highlighter. A notification means a block
        // may highlight differently now (e.g. its grammar arrived), so
        // re-style. That changes no value: no history, events or validity.
        let unsubscribeHighlighter:(() => void)|null = null
        let firstHighlighter = true
        const unwatchHighlighter = watchHighlighter(highlighter => {
            unsubscribeHighlighter?.()
            unsubscribeHighlighter = highlighter?.subscribe ?
                highlighter.subscribe(restyleAll) :
                null
            if (!firstHighlighter) restyleAll()
            firstHighlighter = false
        })

        onRelease(() => {
            unwatchHighlighter()
            unsubscribeHighlighter?.()
            unsubscribeHighlighter = null
        })

        onRelease(() => {
            wasSetUp.set(host, {
                readDefault:() => _defaultValue,
                readCustomError:() => _customError,
                history,
            })
        })
        complete = true
    // The props only drive setup. Typed with them, `render` would
    // require a value for each.
    })) as unknown as ElementClass

// The accessors microtags adds for its props would make a framework set
// a property where it should write the attribute.
for (const name of SYNC_ATTRIBUTES) {
    Reflect.deleteProperty(MarkdownArea.prototype, name)
}

/**
 * Setup defines `value` and `defaultValue` on each host, but only when
 * the host connects. Preact (and other renderers) set props on a new
 * element before inserting it, and they write an attribute instead when
 * the element has no property by that name. These prototype accessors
 * make the properties exist from creation; values set before setup are
 * held here and applied by setup. The accessors setup defines on the
 * host shadow these from then on.
 */
for (const key of ['value', 'defaultValue'] as const) {
    Object.defineProperty(MarkdownArea.prototype, key, {
        get (this:HTMLElement):string {
            const early = earlyProps.get(this)
            const fallback = early?.defaultValue ?? readText(this)
            // As with <textarea>, the value follows the default until
            // the value itself is set.
            return key === 'value' ?
                (early?.value ?? fallback) :
                fallback
        },
        set (this:HTMLElement, v:string) {
            const early = earlyProps.get(this) ?? {}
            early[key] = normalizeNewlines(toValueString(key, v))
            earlyProps.set(this, early)
        },
        configurable:true,
        enumerable:true,
    })
}

/**
 * Convert what a page assigns to `value` or `defaultValue` as a
 * `<textarea>` does: a DOMString, except that `value` reads `null` as
 * the empty string. A template literal converts like ToString, so a
 * symbol throws, as it does on a textarea.
 */
function toValueString (
    key:'value'|'defaultValue',
    v:unknown
):string {
    if (key === 'value' && v === null) return ''
    return `${v as string}`
}

function takeEarlyProps (host:HTMLElement):EarlyProps {
    const early = earlyProps.get(host) ?? {}
    earlyProps.delete(host)
    return early
}

export type {
    FormatCommand,
    Highlighter,
    StaticRenderFn,
    StaticRenderPartsFn,
}

/**
 * A `<markdown-area>` element: the members it shares with `<textarea>`.
 * Offsets count characters in `value`.
 */
export interface MarkdownAreaElement extends HTMLElement {
    value:string;
    defaultValue:string;
    name:string;
    readonly form:HTMLFormElement|null;
    readonly labels:NodeList;
    selectionStart:number;
    selectionEnd:number;
    readonly validity:ValidityState;
    setSelectionRange(start:number, end:number):void;
    select():void;
    setRangeText(replacement:string):void;
    setRangeText(
        replacement:string,
        start:number,
        end:number,
        selectionMode?:SelectionMode,
    ):void;
    /**
     * Apply a formatting command to the selection as a user edit: one
     * undo step and one `input` event. A command that only makes a
     * format pending, drops a pending one, or moves the caret out of a
     * run is no edit and does neither. Returns whether the value, the
     * selection or the pending formats changed, and then the host has
     * focus.
     */
    format(command:FormatCommand):boolean;
    /**
     * The commands whose format all of the selection has, or whose format
     * is pending, in the order of the `FormatCommand` type. A new array
     * each time.
     */
    activeFormats():FormatCommand[];
    checkValidity():boolean;
    reportValidity():boolean;
    setCustomValidity(message:string):void;
}

declare global {
    interface HTMLElementTagNameMap {
        'markdown-area':MarkdownAreaElement
    }

    interface HTMLElementEventMap {
        'markdown-area:formatchange':Event
    }
}

/**
 * Cut the text an edit inserted so the value fits in `max`, as a
 * textarea does. The text around the edit is kept even when it alone is
 * longer than `max`, so a deletion is never cut, and a surrogate pair
 * is never split. `caret` is the end of the edit in `next`, and `prior`
 * the selection before it. Returns the value and the caret after the
 * kept text.
 *
 * A deletion can join two surrogate halves into one pair, so where the
 * edit is known exactly, its ends are not moved off a pair.
 */
function limitEdit (
    prev:string,
    next:string,
    max:number,
    caret:number,
    prior?:{ start:number; end:number },
):{ value:string; caret:number } {
    // A delete with no selection inserts nothing.
    if (prior && prior.start === prior.end && isDeletion(prev, next)) {
        return { value:next, caret }
    }

    // Where `next` is `prev` with the prior selection replaced by text
    // that ends at the caret, that text is what the edit inserted.
    if (prior) {
        const rest = prev.slice(0, characterEnd(prev, prior.start)) +
            prev.slice(characterEnd(prev, prior.end))
        const length = next.length - rest.length
        const at = caret - length
        if (
            at >= 0 && at <= caret &&
            next === rest.slice(0, at) + next.slice(at, caret) + rest.slice(at)
        ) {
            return cutInserted(next, at, caret, max)
        }
        // Text put in front of a combining mark or an emoji modifier
        // joins it into one character, and the caret ends after that
        // character. The text is then at the start of the selection,
        // and the caret stays after the character the kept text joins.
        const from = characterEnd(prev, prior.start)
        const to = from + length
        if (
            length > 0 &&
            next === rest.slice(0, from) + next.slice(from, to) +
                rest.slice(from)
        ) {
            const cut = cutInserted(next, from, to, max)
            return {
                value:cut.value,
                caret:characterEnd(cut.value, cut.caret),
            }
        }
    }

    // The text after the caret is unchanged, unless the caret is not
    // where the edit ended; then the edit ends before the longest
    // unchanged tail.
    let tail = next.length - caret
    if (tail < 0 || tail > prev.length || !prev.endsWith(next.slice(caret))) {
        tail = 0
        const shorter = Math.min(prev.length, next.length)
        while (
            tail < shorter &&
            prev[prev.length - 1 - tail] === next[next.length - 1 - tail]
        ) tail++
    }
    // It starts at the prior selection if that ends where the edit
    // does: text typed over a selection all counts, even where it
    // repeats the selected text. Otherwise it starts after the longest
    // unchanged head.
    let head = 0
    if (
        prior &&
        prior.start <= caret &&
        prev.length - prior.end === tail &&
        next.startsWith(prev.slice(0, prior.start))
    ) {
        head = prior.start
    } else {
        const headMax = Math.min(prev.length, next.length) - tail
        while (head < headMax && prev[head] === next[head]) head++
    }
    if (splitsPair(next, head)) head--
    if (splitsPair(next, next.length - tail)) tail--

    return cutInserted(next, head, next.length - tail, max)
}

/** Cut the text `next[from..to]` so that `next` fits in `max`. */
function cutInserted (
    next:string,
    from:number,
    to:number,
    max:number,
):{ value:string; caret:number } {
    const inserted = next.slice(from, to)
    let room = Math.max(0, max - (next.length - inserted.length))
    if (room < inserted.length && splitsPair(inserted, room)) room--
    const kept = inserted.slice(0, room)

    return {
        value:next.slice(0, from) + kept + next.slice(to),
        caret:from + kept.length,
    }
}

/** Whether `next` is `prev` with one run of text taken out. */
function isDeletion (prev:string, next:string):boolean {
    if (next.length >= prev.length) return false
    let head = 0
    while (head < next.length && prev[head] === next[head]) head++
    return prev.endsWith(next.slice(head))
}

const characters = new Intl.Segmenter()

/**
 * Offset `i`, or the end of the grapheme cluster (a surrogate pair, a
 * character and its modifiers) that `i` is inside.
 */
function characterEnd (s:string, i:number):number {
    const found = characters.segment(s).containing(i)
    if (!found || found.index === i) return i
    return found.index + found.segment.length
}

/**
 * Where `text` goes in `rest`, what is left after the selection at `i` is
 * deleted. Deleting can join two halves into a pair around `i`. Chromium
 * then puts text whose first line is empty or holds a space or tab after
 * the pair, and any other text between the halves. Where the `deleted`
 * text had a line break, all text goes between them.
 */
function insertionPoint (
    rest:string,
    i:number,
    text:string,
    deleted:string,
):number {
    const isAfter = splitsPair(rest, i) && !deleted.includes('\n') &&
        /^\n|^[^\n]*[ \t]/.test(text)
    return isAfter ? i + 1 : i
}

/**
 * The value and caret of a textarea after an insert over a selection whose
 * deletion joined two halves into a pair. A textarea places the text by
 * `insertionPoint()` once it is cut to `max`, while the browser places a
 * typed text in the host as it was given. Null where nothing changes, and
 * for any other edit.
 */
function placeInPair (
    prev:string,
    next:string,
    prior:Offsets,
    max:number,
):{ value:string; caret:number }|null {
    const start = characterEnd(prev, prior.start)
    const end = characterEnd(prev, prior.end)
    const rest = prev.slice(0, start) + prev.slice(end)
    const length = next.length - rest.length
    if (length <= 0 || !splitsPair(rest, start)) return null

    const put = (text:string, at:number) => {
        return rest.slice(0, at) + text + rest.slice(at)
    }
    const from = [start, start + 1].find(at => {
        return next === put(next.slice(at, at + length), at)
    })
    if (from === undefined) return null

    const fits = max < 0 ?
        next :
        cutInserted(next, from, from + length, max).value
    const text = fits.slice(from, from + fits.length - rest.length)
    if (!text) return null
    const at = insertionPoint(rest, start, text, prev.slice(start, end))
    const value = put(text, at)
    return value === next ? null : { value, caret:at + text.length }
}

/** Whether offset `i` falls between the two halves of a pair. */
function splitsPair (s:string, i:number):boolean {
    return i > 0 && i < s.length &&
        isHighSurrogate(s.charCodeAt(i - 1)) &&
        isLowSurrogate(s.charCodeAt(i))
}

function isHighSurrogate (code:number):boolean {
    return code >= 0xd800 && code <= 0xdbff
}

function isLowSurrogate (code:number):boolean {
    return code >= 0xdc00 && code <= 0xdfff
}

/**
 * Read a `maxlength` or `minlength` attribute as a textarea does, by the
 * HTML rules for parsing non-negative integers: leading ASCII
 * whitespace and a `+` are skipped, and the digits read up to the first
 * other character. A missing or invalid value (`-1`, `abc`, an empty
 * string) is -1, no limit.
 */
function parseLength (attr:string|null):number {
    const match = attr === null ?
        null :
        /^[\t\n\f\r ]*([+-]?)(\d+)/.exec(attr)
    if (!match) return -1
    const n = Number(match[2])
    return match[1] === '-' && n !== 0 ? -1 : n
}

function trimmedMark (host:HTMLElement):Comment|null {
    const first = host.firstChild as Comment|null
    return first?.nodeType === Node.COMMENT_NODE &&
        first.data === TRIMMED_MARK ?
        first :
        null
}

/** The default value that the host's markup text gives. */
function readText (host:HTMLElement):string {
    const text = host.textContent ?? ''
    return trimmedMark(host) ?
        normalizeNewlines(text) :
        normalizeAndTrim(text)
}

function extractDefault (host:HTMLElement):string {
    const textarea = host.querySelector('textarea')

    if (textarea && 'defaultValue' in textarea) {
        const value =
            (textarea as HTMLTextAreaElement).defaultValue
        textarea.remove()
        // The HTML parser already dropped the markup's leading newline.
        return normalizeNewlines(value)
    }

    return readText(host)
}
