import { escapeHtml } from './live-preview.js'
import { isElement, isText } from './selection.js'

/**
 * Serialize a run of host nodes by the rules `renderPreview` writes
 * with, so the two strings can be compared. `innerHTML` does not work
 * for this: it leaves `"` in text unescaped and writes U+00A0 as
 * `&nbsp;`.
 *
 * Requires a DOM, so it is not part of the pure modules. Nodes are told
 * apart by `nodeType`, as a host moved into another document (an iframe)
 * holds nodes of that document's realm, which `instanceof` does not
 * recognize.
 *
 * @param nodes Sibling nodes, e.g. `host.childNodes`.
 */
export function serializeNodes (nodes:Iterable<Node>):string {
    let html = ''
    for (const node of nodes) {
        if (isText(node)) {
            html += escapeHtml(node.data)
        } else if (isElement(node)) {
            // `renderPreview` only writes spans with a class. Other
            // elements and attributes are written too, so that they
            // never match markup that lacks them.
            let attrs = ''
            for (const { name, value } of node.attributes) {
                attrs += ` ${name}="${escapeHtml(value)}"`
            }
            const inner = serializeNodes(node.childNodes)
            html += `<${node.localName}${attrs}>${inner}</${node.localName}>`
        }
    }
    return html
}
