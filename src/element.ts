import { renderHost, renderParts } from 'microtags/render-support'
import { define } from 'microtags/generic'
import type {
    MicrotagElementClass,
    StaticRenderFn,
    StaticRenderPartsFn,
} from 'microtags/generic'
import {
    renderPreview,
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
    type CaretState,
} from './selection.js'
import {
    cacheFenceBlocks, inFencedCode, localWindow,
} from './tokenizer.js'
import { listEnter } from './list-enter.js'
import { patchHost, watchEdits, type Rendered } from './patch.js'
import { UndoHistory } from './history.js'
import { onScriptEdit, routeScriptEdits } from './script-edit.js'

export { useHighlighter }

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

const SELECT_MODES:readonly string[] = ['select', 'start', 'end', 'preserve']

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
    'select', 'value', 'defaultValue', 'name', 'form', 'labels',
    'validity', 'checkValidity', 'reportValidity', 'setCustomValidity',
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

// First child of server markup whose text starts with a newline: the
// render already dropped the markup's one, so this one is content.
const TRIMMED_MARK = 'md-trimmed'

// No `.render()` here: microtags would call it in the browser for a host
// whose markup is blank, and replace a whitespace-only default with the
// output (ADR-010). The `render` statics are added below.
const MarkdownAreaHost = define('markdown-area')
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
            patchHost(host, rendered, next, touched)
            keepLineEnd(host)
            edits.forget()
            rendered = next
            shownText = value
            committed = host.textContent ?? ''
            syncEmpty()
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

        function rememberSelection ():void {
            if (!hasFocus()) return
            selection = saveCaret(host) ?? selection
        }

        /**
         * Make `state` the host's selection. Only a focused host writes
         * the document selection: writing it would take focus.
         */
        function setSelection (state:CaretState):void {
            selection = { ...state }
            if (hasFocus()) restoreCaret(host, state)
        }

        // Aborted on teardown: a host inserted again runs setup again,
        // and listeners left from the old setup would run first.
        const listeners = new AbortController()
        const { signal } = listeners
        onRelease(() => listeners.abort())

        let doc = host.ownerDocument
        doc.addEventListener('selectionchange', rememberSelection)
        onRelease(() => {
            doc.removeEventListener('selectionchange', rememberSelection)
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
            doc.removeEventListener('selectionchange', rememberSelection)
            doc = host.ownerDocument
            doc.addEventListener('selectionchange', rememberSelection)
            routeScriptEdits(doc)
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
        }

        // For the members that read or edit the text: a page can write
        // and call one before the posted task runs. A page's listener can
        // also call one during a native `input` event, before the element
        // has recorded the edit; the text is the user's then.
        function adoptBeforeUse ():void {
            const event = host.ownerDocument.defaultView?.event
            if (event?.type === 'input' && event.target === host) return
            adoptForeignWrite()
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
            },
            configurable:true,
            writable:true,
        })

        Object.defineProperty(host, 'select', {
            value () {
                adoptBeforeUse()
                const len = (host.textContent ?? '').length
                // As on a textarea, this one takes focus.
                selection = { start:0, end:len }
                restoreCaret(host, selection)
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
                // A textarea moves its caret to the end of a new value.
                if (!hasFocus() && normalized !== host.textContent) {
                    const end = normalized.length
                    selection = { start:end, end }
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
        }

        // A composition is one undo step, so its updates reach the history
        // only here. As a textarea does, it may run past maxlength and is
        // cut now. `lastHostText` is still the text it started on.
        function commitComposition ():void {
            const text = host.textContent ?? ''
            const max = getMaxlength()
            const caret = saveCaret(host)
            const limited = max >= 0 && text.length > max &&
                text !== lastHostText ?
                // With the caret gone elsewhere, an offset past the end
                // makes `limitEdit` compare the texts alone.
                limitEdit(lastHostText, text, max,
                    caret?.end ?? text.length + 1, compositionPrior) :
                null
            const value = limited?.value ?? text
            const cut = value !== text
            lastHostText = value

            if (cut) {
                applyPreview(value)
                // A selection that left the host stays where it went.
                if (caret) {
                    keepCaret(host, {
                        start:limited!.caret,
                        end:limited!.caret,
                    })
                }
                syncFormValue()
                updateValidity()
            }
            if (compositionEdited) {
                compositionEdited = false
                const end = { start:value.length, end:value.length }
                const sel = cut ?
                    { start:limited!.caret, end:limited!.caret } :
                    caret ?? end
                history.push({
                    value,
                    selStart:sel.start,
                    selEnd:sel.end,
                }, 'other', compositionPrior)
            }
            rememberSelection()
            if (!cut) return
            emitInput()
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

        host.addEventListener('beforeinput', (e) => {
            // Exact where it fires: the selection may have moved since
            // the last `selectionchange`.
            adoptForeignWrite()
            rememberSelection()
            const itype = (e as InputEvent).inputType
            if (itype !== 'historyUndo' && itype !== 'historyRedo') return
            e.preventDefault()
            // A page can dispatch these on a locked host.
            if (isDisabled || isReadonly()) return
            // The history does not have the composed text yet.
            if (composing || historyRan.has(itype)) return
            if (!historyRan.size) endHistoryTask()
            historyRan.add(itype)
            const entry = itype === 'historyUndo' ?
                history.undo() :
                history.redo()
            if (entry) applyHistoryEntry(entry)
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
            commitInput(
                itype === 'insertText' ? 'typing' : 'other',
                selection,
                itype?.startsWith('delete') ? shownText : undefined,
            )
        }, { capture:true, signal })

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
                const at = insertionPoint(rest, from, inserted)
                const value = rest.slice(0, at) + inserted + rest.slice(at)
                if ((host.textContent ?? '') !== value) {
                    const caret = at + inserted.length
                    applyPreview(value)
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
         */
        function commitInput (
            kind:'typing'|'other',
            prior?:{ start:number; end:number },
            deletedFrom?:string,
        ):void {
            // Typing on the last line removes the line end. Put it back
            // now, before the next key, or an Enter there adds two
            // newlines (ADR-026).
            if (!composing) edits.quietly(() => keepLineEnd(host))
            const newText = host.textContent ?? ''
            if (newText === deletedFrom) {
                scheduleRestyle()
                return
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

                if (trimmed !== prevText) {
                    const sel = getSelection()
                    history.push({
                        value:trimmed,
                        selStart:sel.start,
                        selEnd:sel.end,
                    }, kind, prior)
                    emitInput()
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

            emitInput()
            scheduleRestyle()
        }

        function applyListEdit (
            newValue:string,
            newPos:number,
            priorSel?:{ start:number; end:number },
        ):void {
            const prior = priorSel ?? {
                start:newPos, end:newPos,
            }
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

        function applyFormatting (
            val:string,
            s:number,
            e:number,
            marker:string,
        ):{
            value:string;
            selStart:number;
            selEnd:number;
        } {
            const ml = marker.length
            const before = val.slice(
                Math.max(0, s - ml), s
            )
            const after = val.slice(e, e + ml)

            if (
                before === marker &&
                after === marker
            ) {
                const newVal =
                    val.slice(0, s - ml) +
                    val.slice(s, e) +
                    val.slice(e + ml)
                return {
                    value:newVal,
                    selStart:s - ml,
                    selEnd:e - ml,
                }
            }

            const selected = val.slice(s, e)
            const newVal =
                val.slice(0, s) +
                marker + selected + marker +
                val.slice(e)
            if (s === e) {
                return {
                    value:newVal,
                    selStart:s + ml,
                    selEnd:s + ml,
                }
            }
            return {
                value:newVal,
                selStart:s + ml,
                selEnd:e + ml,
            }
        }

        function applyLinkFormat (
            val:string,
            s:number,
            e:number,
        ):{
            value:string;
            selStart:number;
            selEnd:number;
        } {
            const selected = val.slice(s, e)
            const linked =
                '[' + selected + '](url)'
            const newVal =
                val.slice(0, s) + linked + val.slice(e)
            const urlStart = s + selected.length + 3
            const urlEnd = urlStart + 3
            return {
                value:newVal,
                selStart:urlStart,
                selEnd:urlEnd,
            }
        }

        function executeFormat (
            result:{
                value:string;
                selStart:number;
                selEnd:number;
            },
            prior:{ start:number; end:number },
        ):void {
            const max = getMaxlength()
            // An unwrap only shrinks, so it applies over the limit too.
            const length = (host.textContent ?? '').length
            if (max >= 0 && result.value.length > Math.max(max, length)) {
                return
            }

            lastHostText = result.value
            applyPreview(result.value)
            restoreCaret(host, {
                start:result.selStart,
                end:result.selEnd,
            })
            rememberSelection()
            syncFormValue()
            updateValidity()

            history.push({
                value:result.value,
                selStart:result.selStart,
                selEnd:result.selEnd,
            }, 'other', prior)

            emitInput()
        }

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
                const entry = history.undo()
                if (entry) applyHistoryEntry(entry)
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
                const entry = history.redo()
                if (entry) applyHistoryEntry(entry)
                return
            }

            if (
                mod &&
                !isDisabled &&
                !isReadonly() &&
                (e.key === 'b' || e.key === 'B')
            ) {
                e.preventDefault()
                const sel = getSelection()
                const val = host.textContent ?? ''
                const result = applyFormatting(
                    val, sel.start, sel.end, '**'
                )
                executeFormat(result, sel)
                return
            }

            if (
                mod &&
                !isDisabled &&
                !isReadonly() &&
                (e.key === 'i' || e.key === 'I')
            ) {
                e.preventDefault()
                const sel = getSelection()
                const val = host.textContent ?? ''
                const result = applyFormatting(
                    val, sel.start, sel.end, '*'
                )
                executeFormat(result, sel)
                return
            }

            if (
                mod &&
                !isDisabled &&
                !isReadonly() &&
                (e.key === 'u' || e.key === 'U')
            ) {
                e.preventDefault()
                const sel = getSelection()
                const val = host.textContent ?? ''
                const result = applyFormatting(
                    val, sel.start, sel.end, '__'
                )
                executeFormat(result, sel)
                return
            }

            if (
                mod &&
                !isDisabled &&
                !isReadonly() &&
                (e.key === 'k' || e.key === 'K')
            ) {
                e.preventDefault()
                const sel = getSelection()
                const val = host.textContent ?? ''
                const result = applyLinkFormat(
                    val, sel.start, sel.end
                )
                executeFormat(result, sel)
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
        }, { signal })

        host.addEventListener('blur', () => {
            // The document selection is still in the host here; a
            // `selectionchange` queued before the blur comes too late.
            selection = saveCaret(host) ?? selection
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
        }, { signal })

        // Without contenteditable a readonly host is still a textbox,
        // so say it is read-only, as a readonly <textarea> does.
        function syncReadOnly () {
            internals.ariaReadOnly = isReadonly() ? 'true' : 'false'
        }

        function updateEditable () {
            syncReadOnly()
            if (composing && (isDisabled || isReadonly())) endComposition()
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
    })) as unknown as MicrotagElementClass<Record<never, never>>

// The accessors microtags adds for its props would make a framework set
// a property where it should write the attribute.
for (const name of SYNC_ATTRIBUTES) {
    Reflect.deleteProperty(MarkdownAreaHost.prototype, name)
}

const renderRecord:Parameters<typeof renderHost>[0] = {
    t:'markdown-area',
    m:{},
    r:{},
    f:({ children }) => {
        if (!children) return ''
        const value = normalizeAndTrim(children)
        const mark = value.startsWith('\n') ? `<!--${TRIMMED_MARK}-->` : ''
        // The parser drops a raw U+0000 from text but reads `&#0;` as
        // U+FFFD, as a <textarea> reads a raw one (ADR-028).
        return mark + renderPreview(value).replace(/\0/g, '&#0;')
    },
}

export const MarkdownArea = Object.assign(MarkdownAreaHost, {
    render:((props, options) => {
        return renderHost(renderRecord, props, options)
    }) as StaticRenderFn<Record<never, never>>,
    renderParts:((props, options) => {
        return renderParts(renderRecord, props, options)
    }) as StaticRenderPartsFn<Record<never, never>>,
})

// microtags reads `this.constructor.renderParts` as a host connects, and
// would fill a blank one with it. Give hosts a constructor without one.
Object.defineProperty(MarkdownArea.prototype, 'constructor', {
    // `HTMLElement` in the browser; Node has no such global
    value:Object.getPrototypeOf(MarkdownAreaHost),
    configurable:true,
    writable:true,
})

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
    checkValidity():boolean;
    reportValidity():boolean;
    setCustomValidity(message:string):void;
}

declare global {
    interface HTMLElementTagNameMap {
        'markdown-area':MarkdownAreaElement
    }
}

function normalizeNewlines (value:string):string {
    return value.replace(/\r\n/g, '\n').replace(/\r/g, '\n')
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
        const at = caret - (next.length - rest.length)
        if (
            at >= 0 && at <= caret &&
            next === rest.slice(0, at) + next.slice(at, caret) + rest.slice(at)
        ) {
            return cutInserted(next, at, caret, max)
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
 * the pair, and any other text between the halves.
 */
function insertionPoint (rest:string, i:number, text:string):number {
    return splitsPair(rest, i) && /^\n|^[^\n]*[ \t]/.test(text) ? i + 1 : i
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

function normalizeAndTrim (value:string):string {
    return normalizeNewlines(value).replace(/^\n/, '')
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
