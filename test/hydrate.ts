/**
 * The hydrate build on a page that starts with server-rendered markup.
 *
 * `test/build-hydrate.mjs` bundles this suite with the `hydrate` export
 * condition and embeds markup made by the server build. The hosts are in
 * the page before the package is imported, as in a real page.
 */
import { test, GLOBAL_TEST_RUNNER } from '@substrate-system/tapzero'
import { waitFor } from '@substrate-system/dom'
import { nodesOf, parsedChildren, parsedNodes } from './_server-page.js'
import { MarkdownArea } from '@substrate-system/markdown-area'

declare const SERVER_VALUE:string

declare global {
    interface Window {
        testsFinished:boolean;
        testsFailed:boolean;
    }
}

GLOBAL_TEST_RUNNER.onFinish(({ fail }) => {
    if (fail > 0) window.testsFailed = true
    window.testsFinished = true
})

type MdArea = HTMLElement&{
    value:string;
    setSelectionRange(start:number, end:number):void;
    activeFormats():string[];
}

/** Wait for a frame, in which a pending re-style runs. */
function frame ():Promise<void> {
    return new Promise(resolve => {
        requestAnimationFrame(() => setTimeout(resolve, 0))
    })
}

test('the bundle has no server render code', t => {
    t.ok(!('render' in MarkdownArea), 'no render')
    t.ok(!('renderParts' in MarkdownArea), 'no renderParts')
    t.ok(!(Symbol.for('microtags.render') in globalThis),
        'no render support registered')
})

test('a server-rendered host keeps its nodes', async t => {
    const el = await waitFor('#hy-server') as MdArea
    await frame()

    t.ok(parsedNodes.length > parsedChildren.length,
        'control: the server markup has nested nodes')
    const children = Array.from(el.childNodes)
    t.ok(parsedChildren.every((node, i) => children[i] === node),
        'its children are the parsed ones, in place')
    // Setup ends the text with a line end (ADR-026).
    t.equal(
        children.slice(parsedChildren.length)
            .map(node => node.nodeName).join(),
        'BR',
        'only the line end is added'
    )
    const nodes = nodesOf(el)
    t.ok(nodes.length === parsedNodes.length + 1 &&
        parsedNodes.every((node, i) => nodes[i] === node),
    'so are the nodes inside them')
})

test('a server-rendered host lists the formats at its caret', async t => {
    const el = await waitFor('#hy-server') as MdArea
    const inBold = SERVER_VALUE.indexOf('bold') + 1

    el.focus()
    el.setSelectionRange(inBold, inBold)
    t.deepEqual(el.activeFormats(), ['bold'], 'the caret is in the bold')
    const plain = SERVER_VALUE.indexOf('&')
    el.setSelectionRange(plain, plain)
    t.deepEqual(el.activeFormats(), [], 'and here in plain text')
})

test('a server-rendered host is a working form field', async t => {
    const el = await waitFor('#hy-server') as MdArea
    const form = document.getElementById('hy-form') as HTMLFormElement

    t.equal(el.value, SERVER_VALUE, 'the value is the rendered one')
    t.ok(el.isContentEditable, 'the host is editable')
    t.equal(new FormData(form).get('body'), SERVER_VALUE,
        'the form has the value')

    el.focus()
    el.setSelectionRange(0, 0)
    document.execCommand('insertText', false, 'x')
    t.equal(el.value, 'x' + SERVER_VALUE, 'an edit changes the value')
    t.equal(new FormData(form).get('body'), 'x' + SERVER_VALUE,
        'the form has the edited value')
    form.remove()
})

test('an empty host gets its live preview', async t => {
    const el = await waitFor('#hy-empty') as MdArea

    t.equal(el.value, '', 'the value is empty')
    t.ok(el.isContentEditable, 'the host is editable')

    el.focus()
    document.execCommand('insertText', false, '**bold**')
    await frame()
    t.equal(el.value, '**bold**', 'typed text is the value')
    t.equal(el.querySelector('.md-strong')?.textContent, '**bold**',
        'typed Markdown is styled')
    el.remove()
})
