import { test } from '@substrate-system/tapzero'
import 'microtags/render-support'
import { MarkdownArea } from '../src/index.js'

function decodeHtmlText (html:string):string {
    return html
        .replace(/<[^>]+>/g, '')
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
}

test('importing the component module does not throw', t => {
    t.ok(MarkdownArea, 'MarkdownArea is defined')
    t.ok(MarkdownArea.TAG, 'MarkdownArea.TAG is defined')
})

test('render returns markup with tag and empty content', t => {
    const html = MarkdownArea.render({})

    t.ok(
        html.includes(MarkdownArea.TAG),
        'markup contains the tag name'
    )
    t.ok(
        html.includes('<markdown-area'),
        'markup contains opening tag'
    )
    t.ok(
        html.includes('</markdown-area>'),
        'markup contains closing tag'
    )
})

test('render with name attribute includes it in markup', t => {
    const html = MarkdownArea.render(
        {},
        { attrs: { name: 'body' } }
    )

    t.ok(
        html.includes('name="body"'),
        'name attribute present in rendered markup'
    )
})

// -- Checklist item 7: server render text fidelity --

test('render with children produces correct text', t => {
    const html = MarkdownArea.render(
        {},
        { children: 'hello **bold** world' },
    )
    const text = decodeHtmlText(html)
    t.ok(
        text.includes('hello **bold** world'),
        'decoded text includes the full default value'
    )
})

test('render with HTML-sensitive text escapes it', t => {
    const value = '<script>alert("xss")</script>'
    const html = MarkdownArea.render(
        {},
        { children: value },
    )
    t.ok(
        !html.includes('<script>'),
        'script tag is escaped in HTML output'
    )
    const text = decodeHtmlText(html)
    t.ok(
        text.includes(value),
        'decoded text preserves the original value'
    )
})

test('render preserves newlines in value', t => {
    const value = 'line1\nline2\nline3'
    const html = MarkdownArea.render(
        {},
        { children: value },
    )
    const text = decodeHtmlText(html)
    t.ok(
        text.includes(value),
        'newlines preserved in decoded text'
    )
})

test('render with leading newline in children', t => {
    const html = MarkdownArea.render(
        {},
        { children: '\nhello' },
    )
    const text = decodeHtmlText(html)
    t.ok(
        text.includes('hello'),
        'leading newline dropped, hello present'
    )
    t.ok(
        !text.startsWith('\nhello'),
        'no leading newline in decoded text'
    )
})

test('render with inline formatting tokens', t => {
    const value = '*em* `code` ~~del~~'
    const html = MarkdownArea.render(
        {},
        { children: value },
    )
    const text = decodeHtmlText(html)
    t.ok(
        text.includes(value),
        'formatted text round-trips through render'
    )
})

test('render with no children produces empty inner', t => {
    const html = MarkdownArea.render({})
    const inner = html.replace(
        /^<markdown-area[^>]*>/, ''
    ).replace(/<\/markdown-area>$/, '')
    t.equal(inner, '', 'inner HTML is empty with no children')
})

// -- Ticket 03: Block content SSR --

test('render heading with markers', t => {
    const value = '# Hello **bold**'
    const html = MarkdownArea.render(
        {},
        { children: value },
    )
    const text = decodeHtmlText(html)
    t.ok(
        text.includes(value),
        'heading text round-trips through SSR'
    )
})

test('render blockquote preserves text', t => {
    const value = '> quoted *em*'
    const html = MarkdownArea.render(
        {},
        { children: value },
    )
    const text = decodeHtmlText(html)
    t.ok(
        text.includes(value),
        'blockquote text round-trips through SSR'
    )
})

test('render fenced code preserves text', t => {
    const value = '```js\nconst x = 1\n```'
    const html = MarkdownArea.render(
        {},
        { children: value },
    )
    const text = decodeHtmlText(html)
    t.ok(
        text.includes(value),
        'fenced code text round-trips through SSR'
    )
})

test('render list preserves text', t => {
    const value = '- item1\n- item2'
    const html = MarkdownArea.render(
        {},
        { children: value },
    )
    const text = decodeHtmlText(html)
    t.ok(
        text.includes(value),
        'list text round-trips through SSR'
    )
})

test('render task list preserves text', t => {
    const value = '- [x] done\n- [ ] todo'
    const html = MarkdownArea.render(
        {},
        { children: value },
    )
    const text = decodeHtmlText(html)
    t.ok(
        text.includes(value),
        'task list text round-trips through SSR'
    )
})

test('render mixed blocks preserves text', t => {
    const value =
        '# Title\n\n> quote\n\n- list\n\n---'
    const html = MarkdownArea.render(
        {},
        { children: value },
    )
    const text = decodeHtmlText(html)
    t.ok(
        text.includes(value),
        'mixed blocks round-trip through SSR'
    )
})

// -- Ticket 10: consumer styling hooks preserve text --

test('render underline-bold preserves text', t => {
    const value = '__underline bold__'
    const html = MarkdownArea.render(
        {},
        { children: value },
    )
    const text = decodeHtmlText(html)
    t.ok(
        text.includes(value),
        'underline-bold text round-trips through SSR'
    )
})

test('render link preserves text', t => {
    const value = '[text](http://example.com)'
    const html = MarkdownArea.render(
        {},
        { children: value },
    )
    const text = decodeHtmlText(html)
    t.ok(
        text.includes(value),
        'link text round-trips through SSR'
    )
})

test('render autolink preserves text', t => {
    const value = 'http://example.com'
    const html = MarkdownArea.render(
        {},
        { children: value },
    )
    const text = decodeHtmlText(html)
    t.ok(
        text.includes(value),
        'autolink text round-trips through SSR'
    )
})

test('render thematic break preserves text', t => {
    const value = '---'
    const html = MarkdownArea.render(
        {},
        { children: value },
    )
    const text = decodeHtmlText(html)
    t.ok(
        text.includes(value),
        'thematic break text round-trips through SSR'
    )
})

test('render all token kinds together preserves text', t => {
    const value = [
        '# Heading',
        '',
        '*em* **strong** __ubold__ ~~del~~ `code`',
        '',
        '> blockquote',
        '',
        '- list item',
        '- [x] task done',
        '',
        '```js',
        'const x = 1',
        '```',
        '',
        '---',
        '',
        '[link](http://x.com)',
    ].join('\n')

    const html = MarkdownArea.render(
        {},
        { children: value },
    )
    const text = decodeHtmlText(html)
    t.equal(
        text,
        value,
        'all token kinds round-trip through SSR'
    )
})

test('render needs no browser DOM', t => {
    t.equal(
        typeof document,
        'undefined',
        'document is not defined in Node'
    )
    const html = MarkdownArea.render(
        {},
        { children: '**works** in Node' },
    )
    t.ok(html.length > 0, 'render succeeds without DOM')
})

// -- Ticket 11: documented server example --

test('documented server example emits the value as text', t => {
    const value = 'Hello **world** & <friends>'
    const html = MarkdownArea.render({}, {
        attrs: { name: 'body', required: '' },
        children: value,
    })
    const open = html.match(/^<markdown-area[^>]*>/)
    t.ok(open, 'starts with the host tag')
    t.ok(
        open![0].includes('name="body"'),
        'host carries the name attribute'
    )
    const inner = html
        .replace(/^<markdown-area[^>]*>/, '')
        .replace(/<\/markdown-area>$/, '')
    t.equal(
        decodeHtmlText(inner),
        value,
        'decoded inner text is exactly the value'
    )
})

test('server render drops exactly one leading newline', t => {
    const html = MarkdownArea.render(
        {},
        { children: '\n\n# Title' },
    )
    const inner = html
        .replace(/^<markdown-area[^>]*>/, '')
        .replace(/<\/markdown-area>$/, '')
    t.equal(
        decodeHtmlText(inner),
        '\n# Title',
        'one newline dropped, the second kept'
    )
})
