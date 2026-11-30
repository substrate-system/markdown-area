// An empty host calls the render link when it connects (ADR-010), and
// the link throws unless render-support is loaded. Load it here so a
// page that imports only this module works.
import 'microtags/render-support'
import { define } from 'microtags'
import type { StaticRenderFn, StaticRenderPartsFn } from 'microtags'
import {
    renderPreview,
    useHighlighter,
    watchHighlighter,
    type Highlighter,
} from './live-preview.js'
import { saveCaret, restoreCaret } from './selection.js'
import { UndoHistory } from './history.js'

export { useHighlighter }

export const MarkdownArea = define('markdown-area')
    .formAssociated()
    .render((ctx) => {
        if (ctx.children) {
            return renderPreview(normalizeAndTrim(ctx.children))
        }
        return ''
    })
    .setup(ctx => {
        const host = ctx.host
        const internals = ctx.internals

        internals.role = 'textbox'
        internals.ariaMultiLine = 'true'

        let isDisabled = false

        const isReadonly = () =>
            host.hasAttribute('readonly')

        // True while the tabindex on the host is one this element
        // added; a tabindex the page author wrote is never touched.
        let ownTabindex = false

        function addOwnTabindex () {
            if (host.hasAttribute('tabindex')) return
            host.setAttribute('tabindex', '0')
            ownTabindex = true
        }

        function removeOwnTabindex () {
            if (!ownTabindex) return
            host.removeAttribute('tabindex')
            ownTabindex = false
        }

        if (isReadonly()) {
            addOwnTabindex()
        } else {
            host.setAttribute(
                'contenteditable',
                'plaintext-only'
            )
        }

        // `value` or `defaultValue` set before setup, for example by a
        // framework that sets props before inserting the element.
        const early = takeEarlyProps(host)
        // Always extract, so a fallback textarea is removed.
        const fromChildren = extractDefault(host)
        const storedDefault = early.defaultValue ?? fromChildren
        const initial = early.value ?? storedDefault

        let valueAtFocus = initial
        let lastHostText = initial
        let _defaultValue = storedDefault
        let dispatching = false
        let composing = false
        let rafId = 0
        let pendingRestyle = false

        applyPreview(host, initial)

        function getSelection ():{
            start:number; end:number;
        } {
            const sel = host.ownerDocument.getSelection()
            if (!sel || sel.rangeCount === 0) {
                return { start:0, end:0 }
            }
            const caret = saveCaret(host)
            return caret ?? { start:0, end:0 }
        }

        const history = new UndoHistory({
            value:initial,
            selStart:0,
            selEnd:0,
        })

        function applyHistoryEntry (entry:{
            value:string;
            selStart:number;
            selEnd:number;
        }):void {
            lastHostText = entry.value
            host.innerHTML = renderPreview(entry.value)
            restoreCaret(host, {
                start:entry.selStart,
                end:entry.selEnd,
            })
            syncFormValue()
            dispatching = true
            host.dispatchEvent(
                new Event('input', { bubbles:true })
            )
            dispatching = false
        }

        function scheduleRestyle ():void {
            if (pendingRestyle || composing) return
            pendingRestyle = true
            rafId = requestAnimationFrame(() => {
                pendingRestyle = false
                rafId = 0
                const val = host.textContent ?? ''
                applyPreview(host, val)
            })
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

        let _customError = ''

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

            const minlength = host.getAttribute('minlength')
            if (minlength !== null) {
                const min = parseInt(minlength, 10)
                if (
                    !isNaN(min) &&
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
            }

            const maxlength = host.getAttribute('maxlength')
            if (maxlength !== null) {
                const max = parseInt(maxlength, 10)
                if (
                    !isNaN(max) &&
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
            }

            internals.setValidity({})
        }

        syncFormValue()
        updateValidity()

        function clamp (n:number, max:number):number {
            if (n < 0) return 0
            if (n > max) return max
            return n
        }

        Object.defineProperty(host, 'selectionStart', {
            get () {
                return getSelection().start
            },
            set (v:number) {
                const len = (host.textContent ?? '').length
                const s = clamp(v, len)
                const curEnd = getSelection().end
                const e = Math.max(s, clamp(curEnd, len))
                restoreCaret(host, { start:s, end:e })
            },
            configurable:true,
            enumerable:true,
        })

        Object.defineProperty(host, 'selectionEnd', {
            get () {
                return getSelection().end
            },
            set (v:number) {
                const len = (host.textContent ?? '').length
                const e = clamp(v, len)
                const curStart = getSelection().start
                const s = Math.min(clamp(curStart, len), e)
                restoreCaret(host, { start:s, end:e })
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
                const val = host.textContent ?? ''
                let s:number
                let e:number
                if (
                    start !== undefined &&
                    end !== undefined
                ) {
                    s = start
                    e = end
                } else {
                    const sel = getSelection()
                    s = sel.start
                    e = sel.end
                }

                const before = val.slice(0, s)
                const after = val.slice(e)
                const newVal = before + replacement + after

                lastHostText = newVal
                applyPreview(host, newVal)
                syncFormValue()
                updateValidity()

                const mode = selectMode ?? 'preserve'
                const replEnd = s + replacement.length

                if (mode === 'select') {
                    restoreCaret(host, {
                        start:s,
                        end:replEnd,
                    })
                } else if (mode === 'start') {
                    restoreCaret(host, {
                        start:s,
                        end:s,
                    })
                } else if (mode === 'end') {
                    restoreCaret(host, {
                        start:replEnd,
                        end:replEnd,
                    })
                } else {
                    const sel = getSelection()
                    const delta =
                        replacement.length - (e - s)
                    let ns = sel.start
                    let ne = sel.end
                    if (ns >= e) {
                        ns += delta
                        ne += delta
                    } else if (ns >= s) {
                        ns = s
                        ne = s
                    }
                    restoreCaret(host, {
                        start:ns,
                        end:ne,
                    })
                }
            },
            configurable:true,
            writable:true,
        })

        Object.defineProperty(host, 'setSelectionRange', {
            value (start:number, end:number) {
                const len = (host.textContent ?? '').length
                const s = clamp(start, len)
                const e = clamp(end, len)
                restoreCaret(host, {
                    start:Math.min(s, e),
                    end:Math.max(s, e),
                })
            },
            configurable:true,
            writable:true,
        })

        Object.defineProperty(host, 'select', {
            value () {
                const len = (host.textContent ?? '').length
                restoreCaret(host, { start:0, end:len })
            },
            configurable:true,
            writable:true,
        })

        Object.defineProperty(host, 'value', {
            get () {
                return host.textContent ?? ''
            },
            set (v:string) {
                const normalized = normalizeAndTrim(v)
                lastHostText = normalized
                applyPreview(host, normalized)
                valueAtFocus = normalized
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
                _defaultValue = normalizeAndTrim(v)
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
                _customError = msg
                updateValidity()
            },
            configurable:true,
            writable:true,
        })

        host.addEventListener('compositionstart', () => {
            composing = true
        })

        host.addEventListener('compositionend', () => {
            composing = false
            lastHostText = host.textContent ?? ''
            scheduleRestyle()
        })

        function getMaxlength ():number {
            const attr = host.getAttribute('maxlength')
            if (attr === null) return -1
            const n = parseInt(attr, 10)
            return isNaN(n) ? -1 : n
        }

        host.addEventListener('beforeinput', (e) => {
            const itype = (e as InputEvent).inputType
            if (itype === 'historyUndo') {
                e.preventDefault()
                const entry = history.undo()
                if (entry) applyHistoryEntry(entry)
                return
            }
            if (itype === 'historyRedo') {
                e.preventDefault()
                const entry = history.redo()
                if (entry) applyHistoryEntry(entry)
            }
        })

        // Capture phase: on the target, capture listeners run before
        // bubble listeners, so this runs first even when a page (or
        // Preact's `onInput`) added its listener before setup ran.
        host.addEventListener('input', (e) => {
            if (dispatching) return
            e.stopImmediatePropagation()

            const newText = host.textContent ?? ''
            const max = getMaxlength()

            if (max >= 0 && newText.length > max) {
                const trimmed = newText.slice(0, max)
                const prevText = lastHostText
                applyPreview(host, trimmed)
                lastHostText = trimmed
                syncFormValue()
                updateValidity()

                if (trimmed !== prevText) {
                    dispatching = true
                    host.dispatchEvent(
                        new Event('input', {
                            bubbles:true,
                        })
                    )
                    dispatching = false
                }
                return
            }

            lastHostText = newText
            syncFormValue()
            updateValidity()

            const sel = getSelection()
            const itype = (e as InputEvent).inputType
            const kind = (
                itype === 'insertText'
            ) ? 'typing' as const : 'other' as const
            history.push({
                value:lastHostText,
                selStart:sel.start,
                selEnd:sel.end,
            }, kind)

            dispatching = true
            host.dispatchEvent(
                new Event('input', { bubbles:true })
            )
            dispatching = false
            scheduleRestyle()
        }, { capture:true })

        function isInFencedCode (
            value:string,
            pos:number,
        ):boolean {
            const lines = value.slice(0, pos).split('\n')
            let inFence = false
            let fenceChar = ''
            let fenceLen = 0
            for (const line of lines) {
                const trimmed = line.trimStart()
                if (!inFence) {
                    const m = trimmed.match(
                        /^(`{3,}|~{3,})/
                    )
                    if (m) {
                        inFence = true
                        fenceChar = m[1][0]
                        fenceLen = m[1].length
                    }
                } else {
                    const m = trimmed.match(
                        /^(`{3,}|~{3,})\s*$/
                    )
                    if (
                        m &&
                        m[1][0] === fenceChar &&
                        m[1].length >= fenceLen
                    ) {
                        inFence = false
                    }
                }
            }
            return inFence
        }

        interface ListMatch {
            empty:boolean;
            marker:string;
        }

        // `line` is the text before the caret; `rest` is the text after
        // the selection, up to the end of the line. An item is only
        // empty when both are blank.
        function getListContinuation (
            line:string,
            rest:string,
        ):ListMatch|null {
            const taskMatch = line.match(
                /^(\s*)([-*+]) \[([ xX])\] (.*)/
            )
            if (taskMatch) {
                const [, indent, bullet, , text] =
                    taskMatch
                if ((text + rest).trim() === '') {
                    return { empty:true, marker:'' }
                }
                return {
                    empty:false,
                    marker:indent + bullet +
                        ' [ ] ',
                }
            }

            const orderedMatch = line.match(
                /^(\s*)(\d+)([.)]) (.*)/
            )
            if (orderedMatch) {
                const [, indent, num, sep, text] =
                    orderedMatch
                if ((text + rest).trim() === '') {
                    return { empty:true, marker:'' }
                }
                const next = parseInt(num, 10) + 1
                return {
                    empty:false,
                    marker:indent + next + sep +
                        ' ',
                }
            }

            const ulMatch = line.match(
                /^(\s*)([-*+]) (.*)/
            )
            if (ulMatch) {
                const [, indent, bullet, text] =
                    ulMatch
                if ((text + rest).trim() === '') {
                    return { empty:true, marker:'' }
                }
                return {
                    empty:false,
                    marker:indent + bullet + ' ',
                }
            }

            return null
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
            host.innerHTML = renderPreview(newValue)
            restoreCaret(host, {
                start:newPos,
                end:newPos,
            })
            syncFormValue()
            updateValidity()
            // Record the pre-edit selection on the current entry so
            // undo restores the selection the user had before the list
            // edit, not the caret stored when that entry was created.
            history.updateCurrentSel(prior.start, prior.end)
            history.push({
                value:newValue,
                selStart:newPos,
                selEnd:newPos,
            }, 'other')
            dispatching = true
            host.dispatchEvent(
                new Event('input', { bubbles:true })
            )
            dispatching = false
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
            if (
                max >= 0 &&
                result.value.length > max
            ) {
                return
            }

            lastHostText = result.value
            applyPreview(host, result.value)
            restoreCaret(host, {
                start:result.selStart,
                end:result.selEnd,
            })
            syncFormValue()
            updateValidity()

            // As in applyListEdit: undo restores the selection the
            // user had before formatting.
            history.updateCurrentSel(prior.start, prior.end)
            history.push({
                value:result.value,
                selStart:result.selStart,
                selEnd:result.selEnd,
            }, 'other')

            dispatching = true
            host.dispatchEvent(
                new Event('input', { bubbles:true })
            )
            dispatching = false
        }

        host.addEventListener('keydown', (e:KeyboardEvent) => {
            const mod = e.ctrlKey || e.metaKey
            // An Enter that commits an IME candidate belongs to the
            // composition; rewriting the DOM here would break it.
            const imeEnter = e.key === 'Enter' && (
                e.isComposing ||
                composing ||
                e.keyCode === 229
            )
            if (imeEnter) return

            if (
                e.key === 'Enter' &&
                !mod &&
                !isDisabled &&
                !isReadonly()
            ) {
                const value = host.textContent ?? ''
                const sel = getSelection()
                const pos = sel.start

                if (isInFencedCode(value, pos)) {
                    return
                }

                const lineStart =
                    value.lastIndexOf('\n', pos - 1) + 1
                const line =
                    value.slice(lineStart, pos)
                const nextNl = value.indexOf('\n', sel.end)
                const rest = value.slice(
                    sel.end,
                    nextNl === -1 ? value.length : nextNl
                )
                // GFM reads `* * *` and `- - -` as thematic breaks,
                // not list items.
                const isBreak = /^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/
                    .test(line + rest)
                const cont = isBreak ?
                    null :
                    getListContinuation(line, rest)

                if (!cont) return

                e.preventDefault()

                if (cont.empty) {
                    const before =
                        value.slice(0, lineStart)
                    const after =
                        value.slice(sel.end)
                    const newValue = before + after
                    applyListEdit(
                        newValue,
                        lineStart,
                        sel,
                    )
                } else {
                    const before =
                        value.slice(0, sel.start)
                    const after =
                        value.slice(sel.end)
                    const inserted =
                        '\n' + cont.marker
                    const max = getMaxlength()
                    const newValue =
                        before + inserted + after
                    if (
                        max >= 0 &&
                        newValue.length > max
                    ) {
                        // The marker does not fit; insert a bare
                        // newline if that does, as a textarea would.
                        const plain = before + '\n' + after
                        if (plain.length <= max) {
                            applyListEdit(
                                plain,
                                sel.start + 1,
                                sel,
                            )
                        }
                        return
                    }
                    applyListEdit(
                        newValue,
                        sel.start + inserted.length,
                        sel,
                    )
                }
                return
            }

            if (
                mod &&
                e.key === 'z' &&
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
                ((e.key === 'z' && e.shiftKey) ||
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
        })

        host.addEventListener('focus', () => {
            valueAtFocus = host.textContent ?? ''
        })

        host.addEventListener('blur', () => {
            const current = host.textContent ?? ''
            if (current !== valueAtFocus) {
                host.dispatchEvent(
                    new Event('change', { bubbles:true })
                )
            }
        })

        function updateEditable () {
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

        const observer = new MutationObserver((mutations) => {
            for (const m of mutations) {
                if (m.attributeName === 'readonly') {
                    updateEditable()
                }
                if (
                    m.attributeName === 'required' ||
                    m.attributeName === 'minlength' ||
                    m.attributeName === 'maxlength'
                ) {
                    updateValidity()
                }
                if (m.attributeName === 'placeholder') {
                    syncPlaceholder()
                }
            }
        })
        observer.observe(host, {
            attributes:true,
            attributeFilter:[
                'readonly',
                'required',
                'minlength',
                'maxlength',
                'placeholder',
            ],
        })

        ctx.form({
            reset () {
                lastHostText = _defaultValue
                applyPreview(host, _defaultValue)
                valueAtFocus = _defaultValue
                syncFormValue()
                updateValidity()
            },
            disabled (dis:boolean) {
                isDisabled = dis
                updateEditable()
            },
            restore (
                state:FormData|string|null,
            ) {
                if (typeof state === 'string') {
                    const normalized = normalizeAndTrim(state)
                    lastHostText = normalized
                    applyPreview(host, normalized)
                    syncFormValue()
                    updateValidity()
                }
            },
        })

        // Follow the installed highlighter. A notification means a block
        // may highlight differently now (e.g. its grammar arrived), so
        // re-style. That changes no value: no history, events or validity.
        let unsubscribeHighlighter:(() => void)|null = null
        let firstHighlighter = true
        const unwatchHighlighter = watchHighlighter(highlighter => {
            unsubscribeHighlighter?.()
            unsubscribeHighlighter = highlighter?.subscribe ?
                highlighter.subscribe(scheduleRestyle) :
                null
            if (!firstHighlighter) scheduleRestyle()
            firstHighlighter = false
        })

        // microtags runs cleanups registered here when the host is
        // removed; it ignores a function returned from setup.
        ctx.onCleanup(() => {
            unwatchHighlighter()
            unsubscribeHighlighter?.()
            unsubscribeHighlighter = null
            if (rafId) cancelAnimationFrame(rafId)
            rafId = 0
            pendingRestyle = false
        })
    })

interface EarlyProps {
    value?:string;
    defaultValue?:string;
}

const earlyProps = new WeakMap<HTMLElement, EarlyProps>()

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
            const fallback = early?.defaultValue ??
                normalizeAndTrim(this.textContent ?? '')
            // As with <textarea>, the value follows the default until
            // the value itself is set.
            return key === 'value' ?
                (early?.value ?? fallback) :
                fallback
        },
        set (this:HTMLElement, v:string) {
            const early = earlyProps.get(this) ?? {}
            early[key] = normalizeAndTrim(String(v))
            earlyProps.set(this, early)
        },
        configurable:true,
        enumerable:true,
    })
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

declare global {
    interface HTMLElementTagNameMap {
        'markdown-area':InstanceType<typeof MarkdownArea>
    }
}

function normalizeAndTrim (value:string):string {
    return value
        .replace(/\r\n/g, '\n')
        .replace(/\r/g, '\n')
        .replace(/^\n/, '')
}

function extractDefault (host:HTMLElement):string {
    const textarea = host.querySelector('textarea')

    if (
        textarea instanceof HTMLElement &&
        'defaultValue' in textarea
    ) {
        const value =
            (textarea as HTMLTextAreaElement).defaultValue
        textarea.remove()
        return normalizeAndTrim(value)
    }

    const text = host.textContent ?? ''
    return normalizeAndTrim(text)
}

function applyPreview (host:HTMLElement, value:string):void {
    const caret = saveCaret(host)
    host.innerHTML = renderPreview(value)
    if (caret) restoreCaret(host, caret)
}
