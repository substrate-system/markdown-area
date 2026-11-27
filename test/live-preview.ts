import { test } from '@substrate-system/tapzero'
import { renderPreview } from '../src/live-preview.js'

function textOf (html:string):string {
    const div = (
        typeof document !== 'undefined' ?
            document.createElement('div') :
            null
    )
    if (!div) {
        return html
            .replace(/<[^>]+>/g, '')
            .replace(/&amp;/g, '&')
            .replace(/&lt;/g, '<')
            .replace(/&gt;/g, '>')
            .replace(/&quot;/g, '"')
    }
    div.innerHTML = html
    return div.textContent ?? ''
}

// -- Checklist item 3: formatting preserves complete value --

test('renderPreview preserves plain text', t => {
    const html = renderPreview('hello world')
    t.equal(
        textOf(html),
        'hello world',
        'plain text round-trips'
    )
})

test('renderPreview preserves markers in output text', t => {
    const html = renderPreview('a **bold** b')
    const decoded = textOf(html)
    t.equal(
        decoded,
        'a **bold** b',
        'markers are present in decoded text'
    )
})

test('renderPreview escapes HTML-sensitive characters', t => {
    const value = '<div> & "hi" </div>'
    const html = renderPreview(value)
    t.ok(
        !html.includes('<div>'),
        'angle brackets are escaped in HTML output'
    )
    t.equal(
        textOf(html),
        value,
        'decoded text preserves the original value'
    )
})

test('renderPreview preserves whitespace and newlines', t => {
    const value = 'line1\n  indented\n\nblank above'
    const html = renderPreview(value)
    t.equal(
        textOf(html),
        value,
        'whitespace and newlines preserved'
    )
})

test('renderPreview handles emphasis tokens', t => {
    const html = renderPreview('a *em* b')
    t.equal(
        textOf(html),
        'a *em* b',
        'emphasis text round-trips with markers'
    )
})

test('renderPreview handles inline code', t => {
    const html = renderPreview('a `code` b')
    t.equal(
        textOf(html),
        'a `code` b',
        'inline code text round-trips with markers'
    )
})

test('renderPreview handles link', t => {
    const html = renderPreview('a [link](http://x.com) b')
    t.equal(
        textOf(html),
        'a [link](http://x.com) b',
        'link text round-trips with markers'
    )
})

test('renderPreview handles mixed inline tokens', t => {
    const value = '*em* **bold** `code` ~~del~~'
    const html = renderPreview(value)
    t.equal(
        textOf(html),
        value,
        'mixed inline tokens round-trip'
    )
})

test('renderPreview unsupported syntax stays literal', t => {
    const value = '| a | b |\n| - | - |\n| 1 | 2 |'
    const html = renderPreview(value)
    t.equal(
        textOf(html),
        value,
        'table syntax stays literal'
    )
})

// -- Ticket 03: block token text fidelity --

test('renderPreview heading preserves full text', t => {
    const value = '# Hello world'
    const html = renderPreview(value)
    t.equal(
        textOf(html),
        value,
        'heading text round-trips with marker'
    )
})

test('renderPreview thematic break preserves text', t => {
    const value = 'above\n\n---\n\nbelow'
    const html = renderPreview(value)
    t.equal(
        textOf(html),
        value,
        'thematic break preserves surrounding text'
    )
})

test('renderPreview fenced code preserves text', t => {
    const value = '```js\nconst x = 1\n```'
    const html = renderPreview(value)
    t.equal(
        textOf(html),
        value,
        'fenced code round-trips'
    )
})

test('renderPreview blockquote preserves text', t => {
    const value = '> quoted text'
    const html = renderPreview(value)
    t.equal(
        textOf(html),
        value,
        'blockquote text round-trips'
    )
})

test('renderPreview multi-line blockquote text', t => {
    const value = '> line1\n> line2'
    const html = renderPreview(value)
    t.equal(
        textOf(html),
        value,
        'multi-line blockquote round-trips'
    )
})

test('renderPreview list preserves text', t => {
    const value = '- item1\n- item2'
    const html = renderPreview(value)
    t.equal(
        textOf(html),
        value,
        'list items round-trip'
    )
})

test('renderPreview ordered list preserves text', t => {
    const value = '1. first\n2. second'
    const html = renderPreview(value)
    t.equal(
        textOf(html),
        value,
        'ordered list round-trips'
    )
})

test('renderPreview task list preserves text', t => {
    const value = '- [x] done\n- [ ] todo'
    const html = renderPreview(value)
    t.equal(
        textOf(html),
        value,
        'task list round-trips'
    )
})

test('renderPreview nested list preserves text', t => {
    const value = '- outer\n  - inner'
    const html = renderPreview(value)
    t.equal(
        textOf(html),
        value,
        'nested list round-trips'
    )
})

test('renderPreview heading with emphasis', t => {
    const value = '# Hello *world*'
    const html = renderPreview(value)
    t.equal(
        textOf(html),
        value,
        'heading with inline tokens round-trips'
    )
})

test('renderPreview blockquote with emphasis', t => {
    const value = '> *quoted* text'
    const html = renderPreview(value)
    t.equal(
        textOf(html),
        value,
        'blockquote with inline round-trips'
    )
})

test('renderPreview setext heading stays plain', t => {
    const value = 'heading\n======='
    const html = renderPreview(value)
    t.equal(
        textOf(html),
        value,
        'setext heading text round-trips as plain'
    )
})

test('renderPreview raw HTML stays plain', t => {
    const value = '<div>hello</div>'
    const html = renderPreview(value)
    t.equal(
        textOf(html),
        value,
        'raw HTML text round-trips as plain'
    )
})

test('renderPreview HTML entities in code spans', t => {
    const value = '`<div>&amp;</div>`'
    const html = renderPreview(value)
    t.equal(
        textOf(html),
        value,
        'HTML entities in code span preserved'
    )
})
