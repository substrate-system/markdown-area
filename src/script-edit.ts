import { activeIn, viewOf } from './document-members.js'
import { isShadowRoot } from './selection.js'

/**
 * Runs `document.execCommand` for a markdown area. `run` performs the
 * command; the handler returns its result.
 */
export type ScriptEditHandler = (
    run:() => boolean,
    command:string,
    value:string|undefined,
) => boolean

// Iterated by `focusedHandler`; a host is removed on teardown.
const handlers = new Map<Element, ScriptEditHandler>()
// The `Document.prototype` of each realm whose `execCommand` is wrapped.
const wrapped = new WeakSet<object>()

/**
 * Route `document.execCommand` to `handler` while `host` is the focused
 * element. A contenteditable host gets a multi-line `insertText` as one
 * edit per line and per newline, each with its own `input` event, and
 * Chromium adds a newline at the end of the value. A `<textarea>` makes
 * it one edit, so the handler turns the result into one (ADR-025).
 * Returns a function that removes the handler.
 *
 * A host moved into another document (a same-origin iframe) is edited
 * through that window's `execCommand`; call `routeScriptEdits()` with
 * the new document.
 */
export function onScriptEdit (
    host:Element,
    handler:ScriptEditHandler,
):() => void {
    routeScriptEdits(host.ownerDocument)
    handlers.set(host, handler)
    return () => {
        if (handlers.get(host) === handler) handlers.delete(host)
    }
}

/**
 * Wrap the `Document.prototype.execCommand` of the realm `doc` belongs
 * to, once per realm. A command while no markdown area is focused runs
 * as it would without the wrapper. A document with no window (a
 * template's, or a removed iframe's) runs no commands to route.
 */
export function routeScriptEdits (doc:Document):void {
    const proto = viewOf(doc)?.Document?.prototype
    if (!proto || wrapped.has(proto)) return
    wrapped.add(proto)
    const original = proto.execCommand
    proto.execCommand = function (
        this:Document,
        command:string,
        showUI?:boolean,
        value?:string,
    ):boolean {
        const run = () => original.call(this, command, showUI, value)
        const handler = focusedHandler(this)
        return handler ? handler(run, command, value) : run()
    }
}

/** The handler of the markdown area that has focus in `doc`. */
function focusedHandler (doc:Document):ScriptEditHandler|undefined {
    for (const [host, handler] of handlers) {
        if (isFocused(host, doc)) return handler
    }
}

/**
 * Whether `element` is focused, however many shadow roots it is inside.
 * `document.activeElement` names only the outermost shadow host, and the
 * way down from there stops at a closed root, so this goes up from the
 * element: each root on the way must have it, or its shadow host, active.
 */
function isFocused (element:Element, doc:Document):boolean {
    let node = element
    while (true) {
        const root = node.getRootNode() as Document|ShadowRoot
        // The getter takes only a document, and `root` can be a shadow
        // root, which nothing shadows, or the top of a detached tree.
        const active = root === doc ? activeIn(doc) : root.activeElement
        if (active !== node) return false
        if (root === doc) return true
        if (!isShadowRoot(root)) return false
        node = root.host
    }
}
