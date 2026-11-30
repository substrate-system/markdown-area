import '../src/index.css'
import './_vars.css'
import './style.css'
import 'prismjs/themes/prism.css'
import 'microtags/render-support'
import { MarkdownArea, useHighlighter } from '../src/index.js'
import { prism } from '../src/prism.js'
import { Marked } from 'marked'

if (import.meta.env.DEV || import.meta.env.MODE !== 'production') {
    localStorage.setItem('DEBUG', 'markdown-area')
} else {
    localStorage.removeItem('DEBUG')
}

/**
 * Code highlighting. Each loader imports a Prism grammar and the
 * grammars it depends on, in order. Names that share a loader share one
 * download.
 */
async function loadJs ():Promise<void> {
    await import('prismjs/components/prism-clike.js')
    await import('prismjs/components/prism-javascript.js')
}

async function loadTs ():Promise<void> {
    await loadJs()
    await import('prismjs/components/prism-typescript.js')
}

async function loadCss ():Promise<void> {
    await import('prismjs/components/prism-css.js')
}

async function loadHtml ():Promise<void> {
    await import('prismjs/components/prism-markup.js')
}

async function loadJson ():Promise<void> {
    await import('prismjs/components/prism-json.js')
}

useHighlighter(prism({
    js:loadJs,
    javascript:loadJs,
    ts:loadTs,
    typescript:loadTs,
    css:loadCss,
    html:loadHtml,
    json:loadJson,
}))

type MarkdownAreaElement = HTMLElement&{
    value:string;
    defaultValue:string;
    selectionStart:number;
    selectionEnd:number;
    setSelectionRange(start:number, end:number):void;
    setRangeText(
        replacement:string,
        start?:number,
        end?:number,
        selectMode?:'select'|'start'|'end'|'preserve',
    ):void;
}

/**
 * Basic use: read the value and log native events.
 */
const basic = byId<MarkdownAreaElement>('basic-area')
const basicValue = byId('basic-value')
const basicOutput = byId('basic-output')
const basicLog = byId('basic-log')

/**
 * Renders the value as HTML. Raw HTML in the Markdown is shown as
 * text, so typing a tag cannot inject markup into the page.
 */
const outputMarked = new Marked({
    gfm:true,
    renderer:{
        html ({ text }) {
            return escapeHtml(text)
        }
    }
})

function renderOutput ():void {
    basicOutput.innerHTML = outputMarked.parse(basic.value, { async:false })
}

function escapeHtml (text:string):string {
    return text
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
}

function logEvent (ev:Event):void {
    const item = document.createElement('li')
    item.textContent = `${ev.type}: ${JSON.stringify(basic.value)}`
    basicLog.prepend(item)
    while (basicLog.children.length > 8) {
        basicLog.lastElementChild?.remove()
    }
}

basic.addEventListener('input', ev => {
    basicValue.textContent = basic.value
    renderOutput()
    logEvent(ev)
})
basic.addEventListener('change', logEvent)

/**
 * Forms: validation, reset, and the submit shortcut.
 */
const post = byId<HTMLFormElement>('post')
const postBody = byId<MarkdownAreaElement>('post-body')
const postResult = byId('post-result')
const cancelShortcut = byId<HTMLInputElement>('cancel-shortcut')

postBody.addEventListener('markdown-area:submit', ev => {
    if (!cancelShortcut.checked) return  // the form submits natively
    ev.preventDefault()
    postResult.textContent =
        'Shortcut canceled. Handled by script:\n' + postBody.value
})

post.addEventListener('submit', ev => {
    ev.preventDefault()
    showFormData(post, postResult)
})

post.addEventListener('reset', () => {
    postResult.textContent = ''
})

/**
 * Fallback textarea.
 */
const fallbackForm = byId<HTMLFormElement>('fallback-form')
const fallbackResult = byId('fallback-result')

fallbackForm.addEventListener('submit', ev => {
    ev.preventDefault()
    showFormData(fallbackForm, fallbackResult)
})

/**
 * Selection and formatting.
 */
const sel = byId<MarkdownAreaElement>('sel-area')
const selStart = byId('sel-start')
const selEnd = byId('sel-end')

function showSelection ():void {
    if (!sel.contains(document.getSelection()?.anchorNode ?? null)) {
        return
    }
    selStart.textContent = String(sel.selectionStart)
    selEnd.textContent = String(sel.selectionEnd)
}

document.addEventListener('selectionchange', showSelection)

byId('select-world').addEventListener('click', () => {
    sel.focus()
    sel.setSelectionRange(6, 11)
})

byId('replace-selection').addEventListener('click', () => {
    sel.focus()
    sel.setRangeText(
        'there',
        sel.selectionStart,
        sel.selectionEnd,
        'end'
    )
    showSelection()
})

byId('select-reset').addEventListener('click', () => {
    sel.value = 'hello world'
    sel.focus()
    showSelection()
})

/**
 * Server rendering. On a real server this call runs in Node.
 */
const serverHtml = MarkdownArea.render({}, {
    attrs:{ name:'body', required:'', 'aria-label':'Server' },
    children:'Hello **world** & <friends>'
})
byId('server-html').textContent = serverHtml
byId('server-slot').innerHTML = serverHtml

const serverForm = byId<HTMLFormElement>('server-form')
const serverResult = byId('server-result')
serverForm.addEventListener('submit', ev => {
    ev.preventDefault()
    showFormData(serverForm, serverResult)
})

/**
 * Reveal the page once the element is defined.
 */
await Promise.race([
    Promise.allSettled([
        customElements.whenDefined('markdown-area')
    ]),
    new Promise(resolve => {
        setTimeout(resolve, 2000)
    })
])

document.documentElement.classList.remove('reduce-fouce')

function byId<T extends HTMLElement> (id:string):T {
    return document.getElementById(id) as T
}

function showFormData (form:HTMLFormElement, out:HTMLElement):void {
    const entries = [...new FormData(form).entries()]
    out.textContent = JSON.stringify(entries, null, 2)
}
