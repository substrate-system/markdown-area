import type { Segment } from './live-preview.js'
import {
    implementationOf,
    newRange,
    newTextWalker,
} from './document-members.js'
import {
    contentEnd,
    findBoundary,
    keepCaret,
    saveCaret,
} from './selection.js'
import { serializeNodes } from './serialize.js'

/** What a host last rendered. */
export interface Rendered {
    value:string;
    segments:Segment[];
}

/**
 * The text length of each segment of a render. Kept between renders, so
 * only the segments that changed are parsed again.
 */
const measured = new WeakMap<Rendered, number[]>()

/** A range of offsets in the host's text. */
export interface Span {
    start:number;
    end:number;
}

/**
 * Follow the changes made to the host's children by anything other than
 * a render, mostly the browser applying the user's input. An edit can
 * leave the markup of a render unchanged and still undo its nodes (e.g.
 * pasting the same text over a span), which a diff cannot see.
 * `onChange` hears of changes to the children that no render took back.
 */
export function watchEdits (host:HTMLElement, onChange:() => void) {
    let pending:MutationRecord[] = []
    const observer = new MutationObserver(records => {
        // The host's own attributes are not its children. Keeping their
        // records would grow `pending` with every attribute a page sets
        // on the host until the next render.
        const children = records.filter(record => {
            return record.type !== 'attributes' || record.target !== host
        })
        if (!children.length) return
        pending.push(...children)
        onChange()
    })
    observer.observe(host, {
        subtree:true,
        childList:true,
        characterData:true,
        attributes:true,
    })

    function take ():MutationRecord[] {
        const records = pending.concat(observer.takeRecords())
        pending = []
        return records
    }

    return {
        /**
         * The part of the text now in the host that was touched since
         * the last call. `textIsCurrent` says that the text is already
         * what is about to be rendered, so a change to the characters
         * of a top-level text node needs no repair.
         */
        touched (textIsCurrent:boolean):Span|null {
            return touchedSpan(host, take(), textIsCurrent)
        },
        /** Drop the changes a render itself made. */
        forget ():void {
            take()
        },
        /**
         * Make a change that needs no repair without recording it. The
         * changes recorded before it are kept.
         */
        quietly (write:() => void):void {
            const records = take()
            write()
            observer.takeRecords()
            pending = records
        },
        /** Stop watching, on teardown. */
        stop ():void {
            observer.disconnect()
            pending = []
        },
    }
}

function touchedSpan (
    host:HTMLElement,
    records:MutationRecord[],
    textIsCurrent:boolean,
):Span|null {
    const nodes = new Set<Node>()
    let start = Infinity
    let end = -Infinity
    const length = (node:Node) => (node.textContent ?? '').length

    for (const record of records) {
        if (record.target === host) {
            // attributes of the host itself are not its children
            if (record.type !== 'childList') continue
            record.addedNodes.forEach(node => nodes.add(node))
            if (!record.removedNodes.length) continue
            // Removed nodes are located by their neighbours.
            if (record.previousSibling) nodes.add(record.previousSibling)
            else start = 0
            if (record.nextSibling) nodes.add(record.nextSibling)
            else end = length(host)
            continue
        }

        let node:Node|null = record.target
        while (node && node.parentNode !== host) node = node.parentNode
        const textOnly = record.type === 'characterData' &&
            node === record.target
        if (node && !(textOnly && textIsCurrent)) nodes.add(node)
    }

    let offset = 0
    for (const node of host.childNodes) {
        const next = offset + length(node)
        if (nodes.has(node)) {
            start = Math.min(start, offset)
            end = Math.max(end, next)
        }
        offset = next
    }

    if (start === Infinity && end === -Infinity) return null
    return {
        start:Math.min(start, offset),
        end:Math.max(end, 0),
    }
}

/**
 * Count the segments at the front (same range, same markup) and at the
 * back (same markup, range shifted by the change in length) that two
 * renders share. The segments between them are dirty.
 */
function diffSegments (
    previous:Rendered,
    next:Rendered,
):{ prefix:number; suffix:number } {
    const before = previous.segments
    const after = next.segments
    const shared = Math.min(before.length, after.length)
    const delta = next.value.length - previous.value.length

    let prefix = 0
    while (
        prefix < shared &&
        before[prefix].start === after[prefix].start &&
        before[prefix].end === after[prefix].end &&
        before[prefix].html === after[prefix].html
    ) prefix++

    let suffix = 0
    while (suffix < shared - prefix) {
        const a = before[before.length - 1 - suffix]
        const b = after[after.length - 1 - suffix]
        if (
            a.html !== b.html ||
            a.start + delta !== b.start ||
            a.end + delta !== b.end
        ) break
        suffix++
    }

    return { prefix, suffix }
}

/**
 * Make the host's children match `next`, replacing only the range that
 * holds the segments that changed since `previous`, and any `touched`
 * since then. Writes nothing, and
 * leaves the selection alone, when that range already matches (ADR-022).
 * With no `previous` render the range is the whole host.
 */
export function patchHost (
    host:HTMLElement,
    previous:Rendered|null,
    next:Rendered,
    touched:Span|null,
):void {
    const { segments } = next
    const { prefix, suffix } = previous ?
        diffSegments(previous, next) :
        { prefix:0, suffix:0 }
    // A segment's text is not always its range of the value, and its
    // markup can be a highlighter's, so DOM offsets come from the text
    // the parser makes of it.
    const known = previous ? measured.get(previous) : undefined
    const lengths = segments.map((segment, i) => {
        const fromBack = segments.length - i
        if (known && i < prefix) return known[i]
        if (known && fromBack <= suffix) return known[known.length - fromBack]
        const { content } = parseMarkup(segment.html)
        return (content.textContent ?? '').length
    })
    measured.set(next, lengths)
    const total = (host.textContent ?? '').length

    // The dirty segments are [from, to). The DOM offsets are measured
    // from the front for its start and from the back for its end, since
    // the host may hold either the old text or the new.
    let from = prefix
    let to = segments.length - suffix
    let startOffset = sum(lengths.slice(0, from))
    let endOffset = total - sum(lengths.slice(to))
    if (touched) {
        while (from > 0 && startOffset > touched.start) {
            startOffset -= lengths[--from]
        }
        while (to < segments.length && endOffset < touched.end) {
            endOffset += lengths[to++]
        }
    }

    let start:ReturnType<typeof findBoundary> = null
    let end:ReturnType<typeof findBoundary> = null

    // A boundary inside an element takes in the next segment over.
    while (!start) {
        start = from === 0 ?
            { node:host, offset:0 } :
            findBoundary(host, startOffset, 'start')
        if (!start) startOffset -= lengths[--from]
    }
    while (!end) {
        end = to === segments.length ?
            { node:host, offset:contentEnd(host) } :
            findBoundary(host, endOffset, 'end')
        if (!end) endOffset += lengths[to++]
    }
    // The line end is not part of any segment.
    const last = contentEnd(host)
    if (start.node === host && start.offset > last) start.offset = last
    if (end.node === host && end.offset > last) end.offset = last

    const range = newRange(host.ownerDocument)
    range.setStart(start.node, start.offset)
    range.setEnd(end.node, end.offset)

    const markup = segments.slice(from, to).map(s => s.html).join('')
    // Highlighter output need not be escaped the way the serializer
    // escapes, so compare against the parsed markup.
    const parsed = parseMarkup(markup)
    // An empty Text node serializes to nothing, so it is checked apart.
    const current = range.cloneContents()
    if (
        !hasEmptyText(current) &&
        serializeNodes(current.childNodes) ===
        serializeNodes(parsed.content.childNodes)
    ) return

    const caret = saveCaret(host)
    range.deleteContents()
    range.insertNode(parsed.content)
    if (caret) keepCaret(host, caret)
}

/** Whether a Text node under `root` has no characters. */
function hasEmptyText (root:Node):boolean {
    const walker = newTextWalker(root.ownerDocument!, root)
    while (walker.nextNode()) {
        if ((walker.currentNode as Text).length === 0) return true
    }
    return false
}

// TypeScript's DOM types have no Trusted Types, so these are local.
interface MarkupPolicy {
    createHTML(markup:string):unknown;
}
interface PolicyFactory {
    createPolicy(
        name:string,
        rules:{ createHTML:(markup:string) => string },
    ):MarkupPolicy;
}

const POLICY_NAME = 'markdown-area'

// `undefined` until first needed, `null` on a page with no Trusted Types
// or one that refused the policy.
let policy:MarkupPolicy|null|undefined
let refused = false

/**
 * The page's Trusted Types policy for the element's markup. Made on
 * first use, as this module loads in Node too, and only once, as a page
 * can refuse a second policy of the same name. It returns its input on
 * purpose: the markup is a render of the value, already escaped
 * (ADR-027). A page that does not list the name refuses the policy, and
 * that is reported here, once.
 *
 * An element with the id `trustedTypes` fills that name in a browser
 * without Trusted Types, so only an object with a `createPolicy` method
 * counts as the factory.
 */
function markupPolicy ():MarkupPolicy|null {
    if (policy !== undefined) return policy
    const factory = (globalThis as { trustedTypes?:PolicyFactory })
        .trustedTypes
    try {
        policy = typeof factory?.createPolicy === 'function' ?
            factory.createPolicy(POLICY_NAME, {
                createHTML:markup => markup,
            }) :
            null
    } catch (cause) {
        policy = null
        refused = true
        reportError(new Error(
            `The page refused the Trusted Types policy "${POLICY_NAME}", ` +
            'so markdown areas show their text without the live preview. ' +
            `Add ${POLICY_NAME} to the trusted-types directive of the ` +
            'Content-Security-Policy.',
            { cause },
        ))
    }
    return policy
}

/**
 * Whether markup can be parsed on this page. False once the page has
 * refused the policy; the host then shows its text plain.
 */
export function markupAllowed ():boolean {
    markupPolicy()
    return !refused
}

/** `markup` as the page's policy requires it for an HTML sink. */
function trusted (markup:string):string {
    const made = markupPolicy()
    // A `TrustedHTML` object where there is a policy.
    return made ? made.createHTML(markup) as string : markup
}

// Made on first use, as this module loads in Node too.
let inert:Document|undefined

/**
 * Parse `markup` in a `<template>`, keeping U+0000. The HTML parser
 * drops that character from text (and reads `&#0;` as U+FFFD), so one
 * the markup does not use stands in for it while parsing.
 *
 * The template is made in an inert HTML document of the element's own
 * realm, not in the host's document: in an XML document, `innerHTML` is
 * parsed as XML and a `template` need not be an HTML one.
 */
function parseMarkup (markup:string):HTMLTemplateElement {
    inert ??= implementationOf(document).createHTMLDocument('')
    const template = inert.createElement('template')
    template.innerHTML = trusted(markup)
    if (!markup.includes('\0')) return template

    // Look in the parsed text too: an entity can spell the stand-in.
    const used = markup + template.content.textContent
    let code = 0xe000
    while (used.includes(String.fromCharCode(code))) code++
    const standIn = String.fromCharCode(code)
    template.innerHTML = trusted(markup.replaceAll('\0', standIn))

    const texts = inert.createTreeWalker(
        template.content,
        NodeFilter.SHOW_TEXT,
    )
    while (texts.nextNode()) {
        const text = texts.currentNode as Text
        text.data = text.data.replaceAll(standIn, '\0')
    }
    return template
}

function sum (numbers:number[]):number {
    return numbers.reduce((total, n) => total + n, 0)
}
