/**
 * The `<br>` that ends the host's last line, or `null`. In a
 * `plaintext-only` host a final newline does not start a line that can
 * be drawn, so the browser adds a second newline on Enter and takes one
 * away when the empty line is typed on. With a `<br>` after the text, it
 * does neither (ADR-026). The `<br>` has no text, so `textContent` is
 * still the value.
 */
export function lineEnd (host:Node):Element|null {
    const last = host.lastChild
    return last && isElement(last) && last.localName === 'br' ?
        last :
        null
}

const XHTML = 'http://www.w3.org/1999/xhtml'

/**
 * Put the `<br>` back after the host's text if an edit removed it. In an
 * XML document `createElement('br')` need not make a line break, so the
 * namespace is given.
 */
export function keepLineEnd (host:HTMLElement):void {
    if (lineEnd(host)) return
    host.appendChild(host.ownerDocument.createElementNS(XHTML, 'br'))
}

/** The number of children before the line end. */
export function contentEnd (host:Node):number {
    return host.childNodes.length - (lineEnd(host) ? 1 : 0)
}

export interface CaretState {
    start:number;
    end:number;
    /** The anchor is at `end`, as after selecting right to left. */
    backward?:boolean;
}

export function saveCaret (host:HTMLElement):CaretState|null {
    const sel = host.ownerDocument.getSelection()
    if (!sel || sel.rangeCount === 0) return null

    const range = selectedRange(host, sel)
    if (!range || !host.contains(range.startContainer)) return null

    return {
        start:charOffset(host, range.startContainer,
            range.startOffset),
        end:charOffset(host, range.endContainer,
            range.endOffset),
        backward:!range.collapsed &&
            sel.anchorNode === range.endContainer &&
            sel.anchorOffset === range.endOffset,
    }
}

export function restoreCaret (
    host:HTMLElement,
    state:CaretState,
):void {
    const sel = host.ownerDocument.getSelection()
    if (!sel) return

    const startPos = findPosition(host, state.start)
    const endPos = findPosition(host, state.end)
    const anchor = state.backward ? endPos : startPos
    const focus = state.backward ? startPos : endPos

    // Unlike `addRange`, this keeps which end is the anchor.
    sel.setBaseAndExtent(
        anchor.node,
        anchor.offset,
        focus.node,
        focus.offset,
    )
}

/**
 * Node type tests that hold for nodes of any realm. A host moved into
 * another document (an iframe) holds nodes whose constructors are that
 * window's, so `instanceof Text` against this window is false for them.
 */
export function isText (node:Node):node is Text {
    return node.nodeType === Node.TEXT_NODE
}

export function isElement (node:Node):node is Element {
    return node.nodeType === Node.ELEMENT_NODE
}

/**
 * Whether `node` is a shadow root, from any realm. `'host' in node` alone
 * is also true of a link, of a form with a `host` field, and of a document
 * with an element named `host`.
 */
export function isShadowRoot (node:Node):node is ShadowRoot {
    return node.nodeType === Node.DOCUMENT_FRAGMENT_NODE && 'host' in node
}

/**
 * The selected range, with its ends inside the host's shadow root when it
 * has one. There `getRangeAt()` moves a selection the browser made out to
 * the shadow host, and only `getComposedRanges()` given the root (closed
 * or open) keeps the real ends.
 */
function selectedRange (
    host:HTMLElement,
    sel:Selection,
):AbstractRange|undefined {
    const root = host.getRootNode()
    // Missing from older browsers and from the TypeScript DOM types.
    const composed = sel as Selection&{
        getComposedRanges?:(options:{ shadowRoots:Node[] }) => StaticRange[];
    }
    if (!isShadowRoot(root) || !composed.getComposedRanges) {
        return sel.getRangeAt(0)
    }
    return composed.getComposedRanges({ shadowRoots:[root] })[0]
}

/**
 * `restoreCaret` for a caret that was in the host before a write: it
 * never takes focus. Adding a range to an editable host focuses it, but
 * moving the ends of the selection's own range does not.
 */
export function keepCaret (
    host:HTMLElement,
    state:CaretState,
):void {
    const sel = host.ownerDocument.getSelection()
    if (host.matches(':focus') || !sel?.rangeCount) {
        return restoreCaret(host, state)
    }
    setOffsets(host, sel.getRangeAt(0), state)
}

function setOffsets (
    host:HTMLElement,
    range:Range,
    state:CaretState,
):void {
    const startPos = findPosition(host, state.start)
    const endPos = findPosition(host, state.end)
    range.setStart(startPos.node, startPos.offset)
    range.setEnd(endPos.node, endPos.offset)
}

function charOffset (
    root:Node,
    node:Node,
    offset:number,
):number {
    // In an element the offset counts child nodes, not characters.
    if (isElement(node) && root.contains(node)) {
        const before = root.ownerDocument!.createRange()
        before.setStart(root, 0)
        before.setEnd(node, offset)
        return before.toString().length
    }

    const walker = root.ownerDocument!.createTreeWalker(
        root,
        NodeFilter.SHOW_TEXT,
    )
    let count = 0
    while (walker.nextNode()) {
        if (walker.currentNode === node) {
            return count + offset
        }
        count += (walker.currentNode as Text).length
    }
    return count + offset
}

interface NodePosition {
    node:Node;
    offset:number;
}

/**
 * The DOM position of a character offset. An offset between two Text
 * nodes goes at the end of the first, except after a newline: there it
 * goes at the start of the next node, because the end of a node that
 * ends in a newline can be drawn before the newline (for example when
 * the node ends a block span), and typing would land on the line above.
 * After a final newline it goes before the line end, which is the only
 * place a caret on the last, empty line is drawn.
 */
function findPosition (
    root:HTMLElement,
    targetOffset:number,
):NodePosition {
    const walker = root.ownerDocument.createTreeWalker(
        root,
        NodeFilter.SHOW_TEXT,
    )
    let count = 0
    while (walker.nextNode()) {
        const textNode = walker.currentNode as Text
        const len = textNode.length
        if (count + len >= targetOffset) {
            const atEnd = count + len === targetOffset
            if (atEnd && textNode.data.endsWith('\n')) {
                const next = walker.nextNode()
                if (next) return { node:next, offset:0 }
                if (lineEnd(root)) {
                    return { node:root, offset:contentEnd(root) }
                }
            }
            return {
                node:textNode,
                offset:targetOffset - count,
            }
        }
        count += len
    }
    return { node:root, offset:contentEnd(root) }
}

/**
 * The boundary at `offset` that is not inside any element: between two
 * children of `root`, or within one of its Text children. Replacing a
 * range between two such boundaries cannot leave an element emptied.
 * Returns `null` when the offset falls strictly inside an element.
 *
 * Empty children at the offset are left after a `'start'` boundary and
 * before an `'end'` boundary, so a range between the two covers them.
 */
export function findBoundary (
    root:Node,
    offset:number,
    side:'start'|'end',
):{ node:Node; offset:number }|null {
    const children = root.childNodes
    let count = 0
    let i = 0

    for (; i < children.length; i++) {
        if (side === 'start' && count === offset) break
        const child = children[i]
        const len = (child.textContent ?? '').length
        if (count + len > offset) {
            if (count === offset) break
            return isText(child) ?
                { node:child, offset:offset - count } :
                null
        }
        count += len
    }

    return { node:root, offset:i }
}
