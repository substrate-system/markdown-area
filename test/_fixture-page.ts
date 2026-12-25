/**
 * The fixture-page helper. A fixture page is an `<iframe>` whose `src`
 * is a Blob URL. It runs the element in its own realm, so a test can
 * drive the element on a page of its own: a page that enforces Trusted
 * Types, a page served as XHTML, or an XML document.
 *
 * `test/build-pages.mjs` embeds the element bundle as `ELEMENT_BUNDLE`
 * and this module as the suite. Import it first in `test/pages.ts`.
 */
import type { FormatCommand } from '../src/format.js'
import { serializeNodes } from '../src/serialize.js'

declare const ELEMENT_BUNDLE:string

const XHTML = 'http://www.w3.org/1999/xhtml'

/**
 * The main page's `execCommand`, taken before the element wraps its
 * own. A command run with it is a plain browser edit with a native
 * `input` event, as a keystroke is, not a script edit.
 */
const nativeExec = Document.prototype.execCommand

/** The host a test drives, across the iframe boundary. */
export interface MdArea extends HTMLElement {
    value:string;
    defaultValue:string;
    selectionStart:number|null;
    selectionEnd:number|null;
    setSelectionRange(start:number, end:number):void;
    format(command:FormatCommand):boolean;
}

export interface PageOptions {
    /** `'html'` (the default), or `'xhtml'`. */
    type?:'html'|'xhtml';
    /** A Content-Security-Policy, set by a `<meta>` in the head. */
    csp?:string;
    /** HTML markup of the body, parsed before the element is defined. */
    body?:string;
    /** Script source that runs before anything else on the page. */
    before?:string;
}

export interface FixturePage {
    win:Window&typeof globalThis;
    doc:Document;
    /** Messages of the page's uncaught errors so far (a copy). */
    readonly errors:string[];
    /** One entry per `securitypolicyviolation` event so far (a copy). */
    readonly violations:string[];
    /** The markdown area with this id. */
    host(id:string):MdArea;
    /** Every node under that host as the parser made it, in order. */
    parsed(id:string):Node[];
    /** Remove the iframe and revoke its Blob URLs. */
    close():void;
}

/** Resolve in a task after the next animation frame: a re-style has run. */
export function nextFrame ():Promise<void> {
    return new Promise(resolve => {
        requestAnimationFrame(() => setTimeout(resolve, 0))
    })
}

/** Resolve in a task. */
export function nextTask ():Promise<void> {
    return new Promise(resolve => setTimeout(resolve, 0))
}

// First script on the page. A cancelled error does not
// fail the run.
const TRAP = `
window.__errors = [];
window.__violations = [];
addEventListener('error', function (event) {
    __errors.push(String(event.message));
    event.preventDefault();
});
document.addEventListener('securitypolicyviolation', function (event) {
    __violations.push(event.violatedDirective + ' ' + event.sample);
});
`

// After the body is parsed, before the element is defined. A named
// element in the body can shadow a member of `document`, so the method
// comes from the prototype.
const SNAPSHOT = `
window.__parsed = {};
Document.prototype.querySelectorAll.call(
    document,
    'markdown-area[id]'
).forEach(function (host) {
    var nodes = [];
    (function walk (node) {
        node.childNodes.forEach(function (child) {
            nodes.push(child);
            walk(child);
        });
    })(host);
    __parsed[host.id] = nodes;
});
`

function blobUrl (text:string, type:string):string {
    return URL.createObjectURL(new Blob([text], { type }))
}

/** The same markup as well-formed XML, for an XHTML page. */
function asXml (html:string):string {
    const template = document.createElement('template')
    template.innerHTML = html
    const xml = new XMLSerializer()
    return Array.from(template.content.childNodes)
        .map(node => xml.serializeToString(node))
        .join('')
}

/** The page markup, given the three script Blob URLs in order. */
function pageMarkup (options:PageOptions, urls:string[]):string {
    const [trap, snapshot, element] = urls
        .map(url => `<script src="${url}"></script>`)
    const meta = options.csp ?
        '<meta http-equiv="Content-Security-Policy" ' +
            `content="${options.csp}"/>` :
        ''
    const body = options.body ?? ''
    return options.type === 'xhtml' ?
        '<?xml version="1.0" encoding="utf-8"?>' +
            `<html xmlns="${XHTML}"><head><title>fixture</title>` +
            `${meta}${trap}</head><body>${asXml(body)}` +
            `${snapshot}${element}</body></html>` :
        '<!doctype html><html><head><meta charset="utf-8"/>' +
            `${meta}${trap}</head><body>${body}` +
            `${snapshot}${element}</body></html>`
}

/** Open a fixture page and wait for it to load and settle. */
export async function openPage (options:PageOptions = {}):Promise<FixturePage> {
    const urls = [
        blobUrl(TRAP + (options.before ?? ''), 'text/javascript'),
        blobUrl(SNAPSHOT, 'text/javascript'),
        blobUrl(ELEMENT_BUNDLE, 'text/javascript')
    ]
    const type = options.type === 'xhtml' ?
        'application/xhtml+xml' :
        'text/html'
    const pageUrl = blobUrl(pageMarkup(options, urls), type)

    const iframe = document.createElement('iframe')
    const loaded = new Promise<void>(resolve => {
        iframe.addEventListener('load', () => resolve(), { once:true })
    })
    iframe.src = pageUrl
    document.body.appendChild(iframe)
    await loaded
    await nextFrame()

    const win = iframe.contentWindow as Window&typeof globalThis
    const doc = iframe.contentDocument as Document
    const realm = win as unknown as Record<string, unknown>
    const parsed = realm.__parsed as Record<string, Node[]>
    const errors = realm.__errors as string[]
    const violations = realm.__violations as string[]

    const close = () => {
        iframe.remove()
        for (const url of [pageUrl, ...urls]) URL.revokeObjectURL(url)
    }

    return {
        win,
        doc,
        get errors () { return [...errors] },
        get violations () { return [...violations] },
        host (id:string):MdArea {
            // From the prototype: a named element can shadow it.
            return Document.prototype.getElementById
                .call(doc, id) as MdArea
        },
        parsed (id:string):Node[] {
            return parsed[id] ?? []
        },
        close
    }
}

/** Type into the page's focused host, as a keystroke would. */
export function typeText (page:FixturePage, text:string):void {
    typeInto(page.doc, text)
}

/**
 * Type into the focused host of `doc`, as a keystroke would. For a host
 * moved into another document than its page's, an iframe's.
 */
export function typeInto (doc:Document, text:string):void {
    nativeExec.call(doc, 'insertText', false, text)
}

/** Undo one step on the host. */
export function undo (host:MdArea):void {
    // The prototype's getter: a named element can shadow `defaultView`.
    const win = Object
        .getOwnPropertyDescriptor(Document.prototype, 'defaultView')!
        .get!.call(host.ownerDocument) as Window&typeof globalThis
    host.dispatchEvent(new win.InputEvent('beforeinput', {
        inputType:'historyUndo',
        bubbles:true,
        cancelable:true
    }))
}

/**
 * Two assertions: the hosts have the same `value`, and their serialized
 * nodes are equal. `serializeNodes` compares by `localName` and
 * `nodeType`, so it works across documents and document types.
 */
export function sameAsTwin (
    t:{ ok(v:boolean, msg:string):void },
    host:MdArea,
    twin:MdArea,
    what:string
):void {
    t.ok(host.value === twin.value, `${what}: same value`)
    t.ok(
        serializeNodes(host.childNodes) === serializeNodes(twin.childNodes),
        `${what}: same preview nodes`
    )
}
