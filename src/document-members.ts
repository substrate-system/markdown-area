/**
 * The members of a document that the element uses. An element with a
 * `name` (`<img name="createRange">`) shadows the member of `document`
 * with that name, so each is taken from the prototype, and no other
 * module reads a member on a document object.
 *
 * The prototype is looked up in each call, never when this loads: Node
 * loads the module too, and a page can patch the prototype later. This
 * realm's prototype serves a document of any realm, XML ones included.
 */

/** An attribute of a document, read with the prototype's getter. */
function read<T> (doc:Document, key:string):T {
    return Object.getOwnPropertyDescriptor(Document.prototype, key)!
        .get!.call(doc) as T
}

/** The window of `doc`, or `null` for a document that has none. */
export function viewOf (doc:Document):(Window&typeof globalThis)|null {
    return read(doc, 'defaultView')
}

export function activeIn (doc:Document):Element|null {
    return read(doc, 'activeElement')
}

export function implementationOf (doc:Document):DOMImplementation {
    return read(doc, 'implementation')
}

export function selectionOf (doc:Document):Selection|null {
    return Document.prototype.getSelection.call(doc)
}

export function newRange (doc:Document):Range {
    return Document.prototype.createRange.call(doc)
}

/** A walker over the Text nodes under `root`. */
export function newTextWalker (doc:Document, root:Node):TreeWalker {
    return Document.prototype.createTreeWalker
        .call(doc, root, NodeFilter.SHOW_TEXT)
}

export function newElement (
    doc:Document,
    namespace:string,
    name:string,
):Element {
    return Document.prototype.createElementNS.call(doc, namespace, name)
}

export function newText (doc:Document, data:string):Text {
    return Document.prototype.createTextNode.call(doc, data)
}

export function listen (
    doc:Document,
    type:string,
    listener:() => void,
):void {
    EventTarget.prototype.addEventListener.call(doc, type, listener)
}

export function unlisten (
    doc:Document,
    type:string,
    listener:() => void,
):void {
    EventTarget.prototype.removeEventListener.call(doc, type, listener)
}
