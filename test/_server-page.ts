/**
 * The page of the hydrate suite before any script ran: a form with a
 * server-rendered host, and an empty host. Import this before the
 * package; ES module order runs it first.
 */
declare const SERVER_MARKUP:string

document.body.insertAdjacentHTML(
    'beforeend',
    `<form id="hy-form">${SERVER_MARKUP}</form>` +
        '<markdown-area id="hy-empty"></markdown-area>'
)

const host = document.getElementById('hy-server') as HTMLElement

/** Every node in a tree under `root`, in document order. */
export function nodesOf (root:Node):Node[] {
    return Array.from(root.childNodes)
        .flatMap(node => [node, ...nodesOf(node)])
}

/** The server-rendered host's nodes, as the parser made them. */
export const parsedChildren = Array.from(host.childNodes)
export const parsedNodes = nodesOf(host)
