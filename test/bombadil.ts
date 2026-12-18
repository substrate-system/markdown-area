/**
 * Bombadil specification for the demo page (`npm start`).
 *
 *   bombadil browser test --headless --time-limit 5m \
 *       --exit-on-violation http://localhost:6789/ test/bombadil.ts
 *
 * Bombadil's default `inputs` generator only types into a focused
 * <input> or <textarea>, never a contenteditable host, so this file adds
 * generators that click into a <markdown-area> and edit it. Extractor and
 * custom action bodies run in the page, so they must not close over
 * anything from this module.
 */
import { always } from '@antithesishq/bombadil'
import {
    actions,
    extract,
    getFingerprint,
    registerCustomAction,
    weighted,
} from '@antithesishq/bombadil/browser'
import {
    clicks,
    inputs,
    navigation,
    scroll,
} from '@antithesishq/bombadil/browser/defaults/actions'

export {
    noConsoleErrors,
    noHttpErrorCodes,
    noUncaughtExceptions,
    noUnhandledPromiseRejections,
} from '@antithesishq/bombadil/browser/defaults/properties'

/**
 * Cells
 */

/** Visible hosts, with a click range inside each, clipped to the view. */
const hostTargets = extract(state => {
    const view = state.window
    const out:{
        fingerprint:ReturnType<typeof getFingerprint>;
        x:[number, number];
        y:[number, number];
    }[] = []
    for (const el of state.document.querySelectorAll('markdown-area')) {
        if (!el.matches(':defined')) continue
        const r = el.getBoundingClientRect()
        const left = Math.max(r.left + 2, 0)
        const right = Math.min(r.right - 2, view.innerWidth - 1)
        const top = Math.max(r.top + 2, 0)
        const bottom = Math.min(r.bottom - 2, view.innerHeight - 1)
        if (right <= left || bottom <= top) continue
        out.push({
            fingerprint:getFingerprint(el),
            x:[Math.ceil(left), Math.floor(right)],
            y:[Math.ceil(top), Math.floor(bottom)],
        })
    }
    return out
})

/** True when the focused element is an editable host. */
const hostFocused = extract(state => {
    const el = state.document.activeElement
    return (
        !!el &&
        el.localName === 'markdown-area' &&
        (el as HTMLElement).isContentEditable
    )
})

/** Hosts whose value is longer than their maxlength. */
const overMaxlength = extract(state => {
    const bad:string[] = []
    for (const el of state.document.querySelectorAll('markdown-area')) {
        if (!el.matches(':defined')) continue
        const max = Number(el.getAttribute('maxlength'))
        if (!el.hasAttribute('maxlength') || !(max >= 0)) continue
        const len = (el.textContent ?? '').length
        if (len > max) bad.push(`${el.id}: ${len} > ${max}`)
    }
    return bad
})

/** Named hosts whose form data is not exactly their value. */
const formOutOfSync = extract(state => {
    const bad:string[] = []
    for (const el of state.document.querySelectorAll('markdown-area')) {
        if (!el.matches(':defined')) continue
        const name = el.getAttribute('name')
        const form = el.closest('form')
        if (!name || !form || el.matches(':disabled')) continue
        const got = new FormData(form).getAll(name)
        const value = el.textContent ?? ''
        if (got.length !== 1 || got[0] !== value) {
            bad.push(`${el.id}: ${JSON.stringify(got)}`)
        }
    }
    return bad
})

/** Hosts whose last child is not the line end <br> (ADR-026). */
const missingLineEnd = extract(state => {
    const bad:string[] = []
    for (const el of state.document.querySelectorAll('markdown-area')) {
        if (!el.matches(':defined')) continue
        const last = el.lastChild
        if (!last || last.nodeName !== 'BR') bad.push(el.id)
    }
    return bad
})

/**
 * Properties
 */

export const maxlengthHolds = always(
    () => overMaxlength.current.length === 0
)

export const formValueInSync = always(
    () => formOutOfSync.current.length === 0
)

export const lineEndBreak = always(
    () => missingLineEnd.current.length === 0
)

/**
 * Custom actions
 */

/** Ctrl+key (Shift optional) on the focused element, as the page sees it. */
const shortcut = registerCustomAction(
    'shortcut',
    async (document, _window, key:string, shift:boolean) => {
        const target = document.activeElement
        if (!target) return
        target.dispatchEvent(new KeyboardEvent('keydown', {
            key,
            shiftKey:shift,
            ctrlKey:true,
            bubbles:true,
            cancelable:true,
            composed:true,
        }))
    }
)

/** Move the selection of the focused host. */
const select = registerCustomAction(
    'select',
    async (document, _window, where:string) => {
        const el = document.activeElement as (HTMLElement&{
            setSelectionRange:(start:number, end:number) => void;
            select:() => void;
        })|null
        if (!el || el.localName !== 'markdown-area') return
        const len = (el.textContent ?? '').length
        const half = Math.floor(len / 2)
        if (where === 'all') el.select()
        else if (where === 'start') el.setSelectionRange(0, 0)
        else if (where === 'end') el.setSelectionRange(len, len)
        else if (where === 'firstHalf') el.setSelectionRange(0, half)
        else if (where === 'middle') el.setSelectionRange(half, half)
    }
)

/**
 * Action generators
 */

const clickHost = actions(() => {
    return hostTargets.current.map(t => ({
        Click:{ fingerprint:t.fingerprint, point:{ x:t.x, y:t.y } },
    }))
})

/** Markdown-ish text: markers, words, NBSP, emoji, raw HTML. */
const MARKDOWN = '(# |## |> |- |\\* |1\\. |- \\[ \\] |- \\[x\\] |' +
    '\\*\\*|__|\\*|_|~~|`|```|\\[|\\]\\(|\\)|\\]: |<b>|</b>|&amp;|' +
    ' |\u{1F600}|---|https://x\\.y|[a-z]{1,6}| ){1,8}'

const typing = actions(() => {
    if (!hostFocused.current) return []
    return weighted([
        [6, { TypeText:{ text:{ Regexp:MARKDOWN } } }],
        [1, { TypeText:{ text:{ Text:[1, 40] } } }],
        [3, { PressKey:{ code:13 } }],   // Enter
        [3, { PressKey:{ code:8 } }],    // Backspace
        [1, { PressKey:{ code:46 } }],   // Delete
        [1, { PressKey:{ code:37 } }],   // Left
        [1, { PressKey:{ code:38 } }],   // Up
        [1, { PressKey:{ code:39 } }],   // Right
        [1, { PressKey:{ code:40 } }],   // Down
        [1, { PressKey:{ code:36 } }],   // Home
        [1, { PressKey:{ code:35 } }],   // End
    ]).generate()
})

const shortcuts = actions(() => {
    if (!hostFocused.current) return []
    return [
        shortcut('b', false),
        shortcut('i', false),
        shortcut('u', false),
        shortcut('k', false),
        shortcut('z', false),
        shortcut('z', true),
        shortcut('y', false),
        shortcut('Enter', false),
    ]
})

const selections = actions(() => {
    if (!hostFocused.current) return []
    return ['all', 'start', 'end', 'firstHalf', 'middle'].map(w => {
        return select(w)
    })
})

export const markdownArea = weighted([
    [30, typing],
    [8, shortcuts],
    [6, selections],
    [6, clickHost],
    [10, clicks],
    [3, inputs],
    [3, scroll],
    [1, navigation],
])
