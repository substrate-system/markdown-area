export interface CaretState {
    start:number;
    end:number;
}

export function saveCaret (host:HTMLElement):CaretState|null {
    const sel = host.ownerDocument.getSelection()
    if (!sel || sel.rangeCount === 0) return null

    const range = sel.getRangeAt(0)
    if (!host.contains(range.startContainer)) return null

    return {
        start: charOffset(host, range.startContainer,
            range.startOffset),
        end: charOffset(host, range.endContainer,
            range.endOffset),
    }
}

export function restoreCaret (
    host:HTMLElement,
    state:CaretState,
):void {
    const sel = host.ownerDocument.getSelection()
    if (!sel) return

    const range = host.ownerDocument.createRange()
    const startPos = findPosition(host, state.start)
    const endPos = findPosition(host, state.end)

    range.setStart(startPos.node, startPos.offset)
    range.setEnd(endPos.node, endPos.offset)
    sel.removeAllRanges()
    sel.addRange(range)
}

function charOffset (
    root:Node,
    node:Node,
    offset:number,
):number {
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
            return {
                node: textNode,
                offset: targetOffset - count,
            }
        }
        count += len
    }
    return { node: root, offset: root.childNodes.length }
}
