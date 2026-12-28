/**
 * Page side of ./real-input.mjs. Puts a `<markdown-area>` and a
 * `<textarea>` on the page and exposes `window.__h`, which the Node
 * driver calls between real (CDP) input operations to set up a case,
 * place the selection and read back what each element did.
 */
import css from '../../src/index.css'
import { renderPreview } from '../../src/live-preview.js'
import { serializeNodes } from '../../src/serialize.js'
import { UndoHistory } from '../../src/history.js'
import '../../src/index.js'

declare const GROUP_TIMEOUT:string|undefined
UndoHistory.groupTimeout = Number(
    typeof GROUP_TIMEOUT !== 'undefined' ? GROUP_TIMEOUT : 50
)

const style = document.createElement('style')
style.textContent = css + `
    markdown-area, textarea {
        font: 16px monospace;
        width: 4000px;
        min-height: 200px;
        margin: 0;
        padding: 0;
        border: 0;
    }
`
document.head.appendChild(style)

type Which = 'md'|'ta'

interface Field extends HTMLElement {
    value:string;
    selectionStart:number;
    selectionEnd:number;
    setSelectionRange(a:number, b:number):void;
}

interface EventRecord {
    type:string;
    value:string;
    inputType:string|null;
    isComposing:boolean|null;
    isInputEvent:boolean;
    // Whether a composition was active (by the composition events).
    inComposition:boolean;
}

let el:Field|null = null
let events:EventRecord[] = []
let composing = false
// Values the field held while a composition was active.
let preedits:string[] = []

function record (e:Event):void {
    if (!el || e.target !== el) return
    const ie = e instanceof InputEvent ? e : null
    if (e.type === 'compositionstart') composing = true
    if (e.type === 'compositionend') composing = false
    if (e.type === 'input' && composing) preedits.push(el.value)
    events.push({
        type:e.type,
        value:el.value,
        inputType:ie ? ie.inputType : null,
        isComposing:ie ? ie.isComposing : null,
        isInputEvent:!!ie,
        inComposition:composing,
    })
}

// Bubble phase on the document: for the markdown area this sees only
// the events it re-dispatches, which is what a page sees.
for (const type of [
    'input', 'compositionstart', 'compositionupdate', 'compositionend',
    'change',
]) {
    document.addEventListener(type, record)
}

function contentNodes (host:Element):Node[] {
    const nodes = Array.from(host.childNodes)
    const last = nodes[nodes.length - 1]
    if (last instanceof HTMLBRElement) nodes.pop()
    return nodes
}

function nextFrame ():Promise<void> {
    return new Promise(resolve => {
        requestAnimationFrame(() => resolve())
    })
}

/** Snap a UTF-16 offset back onto a code point boundary. */
function snap (value:string, n:number):number {
    if (n > 0 && n < value.length) {
        const lo = value.charCodeAt(n - 1)
        if (lo >= 0xd800 && lo <= 0xdbff) return n - 1
    }
    return n
}

let counter = 0

const h = {
    /** Make a fresh field of one kind with `initial` as its value. */
    async setup (
        which:Which,
        initial:string,
        maxlength:number|null,
    ):Promise<void> {
        el?.remove()
        events = []
        preedits = []
        composing = false
        const id = `f${++counter}`
        const field = document.createElement(
            which === 'md' ? 'markdown-area' : 'textarea'
        ) as Field
        field.id = id
        if (which === 'ta') field.setAttribute('wrap', 'off')
        if (maxlength !== null) {
            field.setAttribute('maxlength', String(maxlength))
        }
        document.body.appendChild(field)
        // Set after connection, so the markdown area's setup has run
        // and the value setter clears its history.
        field.value = initial
        el = field
        field.focus()
        field.setSelectionRange(initial.length, initial.length)
        await nextFrame()
        await nextFrame()
        events = []
    },

    /** Place the selection by fractions of the current length. */
    select (a:number, b:number):[number, number] {
        if (!el) throw new Error('no field')
        const v = el.value
        let s = snap(v, Math.floor(a * (v.length + 1)))
        let e = snap(v, Math.floor(b * (v.length + 1)))
        if (s > v.length) s = v.length
        if (e > v.length) e = v.length
        if (s > e) [s, e] = [e, s]
        el.setSelectionRange(s, e)
        return [s, e]
    },

    async clearClipboard ():Promise<void> {
        try {
            await navigator.clipboard.writeText('c*\n- d')
        } catch {
            // Permission missing: copy and paste still work inside
            // the page, from a possibly stale clipboard.
        }
    },

    /** Read back the field, then reset the event log. */
    async snapshot (settle:boolean):Promise<unknown> {
        if (!el) throw new Error('no field')
        if (settle) {
            await nextFrame()
            await nextFrame()
        }
        const snap = {
            value:el.value,
            selStart:el.selectionStart,
            selEnd:el.selectionEnd,
            events,
            composing,
            preedits:preedits.slice(),
            health:null as unknown,
            active:document.activeElement === el,
        }
        events = []
        if (el.localName === 'markdown-area') {
            snap.health = health(el, settle && !composing)
        }
        return snap
    },
}

/**
 * The line end `<br>`, no other `<br>`, and after a re-style the same
 * markup a fresh render gives. A fresh element is the reference rather
 * than `renderPreview()` alone, so values the renderer does not keep
 * (see AGENTS.md) are not reported as patching bugs.
 */
function health (host:Field, settled:boolean):unknown {
    const problems:string[] = []
    const last = host.lastChild
    if (!(last instanceof HTMLBRElement)) {
        problems.push('last child is not the line-end <br>')
    }
    const inner = Array.from(host.querySelectorAll('br'))
        .filter(br => br !== host.lastChild).length
    if (inner) problems.push(`${inner} inner <br>`)
    const others = Array.from(host.querySelectorAll('*'))
        .filter(n => n.localName !== 'span' && n.localName !== 'br')
    if (others.length) {
        problems.push('unexpected elements: ' +
            others.map(n => n.localName).join(','))
    }
    if (settled) {
        const live = serializeNodes(contentNodes(host))
        const want = renderPreview(host.value)
        if (live !== want) {
            const fresh = document.createElement('markdown-area') as Field
            fresh.style.display = 'none'
            document.body.appendChild(fresh)
            fresh.value = host.value
            const ref = serializeNodes(contentNodes(fresh))
            fresh.remove()
            if (ref === want) {
                problems.push('markup differs from renderPreview: ' +
                    JSON.stringify({ live, want }))
            }
        }
    }
    return problems
}

(window as any).__h = h
