import { test } from '@substrate-system/tapzero'
import 'microtags/render-support'
import {
    MarkdownArea,
    useHighlighter,
    type Highlighter,
} from '../src/index.js'
import { prism } from '../src/prism.js'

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

// -- Code highlighting: the highlighter contract --

function innerOf (html:string):string {
    return html
        .replace(/^<markdown-area[^>]*>/, '')
        .replace(/<\/markdown-area>$/, '')
}

function renderValue (value:string):string {
    return innerOf(MarkdownArea.render({}, { children: value }))
}

/**
 * A fake highlighter that wraps the code in an `x-hl` element (its own
 * tag, not library markup) and records every call.
 */
function fakeHighlighter ():Highlighter & {
    calls:Array<{ code:string; lang:string }>
} {
    const calls:Array<{ code:string; lang:string }> = []
    return {
        calls,
        highlight (code:string, lang:string):string {
            calls.push({ code, lang })
            const escaped = code
                .replace(/&/g, '&amp;')
                .replace(/</g, '&lt;')
                .replace(/>/g, '&gt;')
            return `<x-hl>${escaped}</x-hl>`
        },
    }
}

function highlighted (html:string):string[] {
    return [...html.matchAll(/<x-hl>([\s\S]*?)<\/x-hl>/g)]
        .map(m => decodeHtmlText(m[1]))
}

test('a highlighter renders the token text of a fenced block', t => {
    const fake = fakeHighlighter()
    useHighlighter(fake)
    const value = 'intro\n\n```js\nconst a = 1 < 2\n```\n\nafter'
    const html = renderValue(value)
    useHighlighter(null)

    t.deepEqual(
        highlighted(html),
        ['const a = 1 < 2'],
        'the highlighter element wraps exactly the token text'
    )
    t.equal(
        decodeHtmlText(html),
        value,
        'the markup text equals the value'
    )
})

test('the highlighter gets the lines between fences and the first word',
    t => {
        const fake = fakeHighlighter()
        useHighlighter(fake)
        renderValue('```js title=x\nline one\nline two\n```\n')
        useHighlighter(null)

        t.deepEqual(
            fake.calls,
            [{ code: 'line one\nline two', lang: 'js' }],
            'called once with the code lines and the language name'
        )
    })

test('an unclosed fence passes the text up to the end of the value', t => {
    const fake = fakeHighlighter()
    useHighlighter(fake)
    const value = 'intro\n\n```js\nfoo\n\nbar'
    const html = renderValue(value)
    useHighlighter(null)

    t.deepEqual(
        fake.calls,
        [{ code: 'foo\n\nbar', lang: 'js' }],
        'the code runs to the end of the value'
    )
    t.equal(
        decodeHtmlText(html),
        value,
        'the markup text equals the value'
    )
})

test('a fence with no info string never calls the highlighter', t => {
    const fake = fakeHighlighter()
    useHighlighter(fake)
    renderValue('```\nplain\n```\n\n~~~\nalso plain\n~~~')
    useHighlighter(null)

    t.equal(fake.calls.length, 0, 'the highlighter was not called')
})

const FENCED_VALUES = [
    'intro\n\n```js title=x\nconst a = 1 < 2\n```\n\nafter',
    '```js\nfoo',
    '```js\nfoo\n\nbar\n',
    '```js\n```',
    '```js',
    '```\nplain\n```',
]

test('a highlighter returning null leaves the output unchanged', t => {
    const before = FENCED_VALUES.map(renderValue)
    let calls = 0
    useHighlighter({
        highlight () {
            calls++
            return null
        },
    })
    const after = FENCED_VALUES.map(renderValue)
    useHighlighter(null)

    t.ok(calls > 0, 'the highlighter was asked')
    t.deepEqual(after, before, 'output identical to no highlighter')
})

test('after useHighlighter(null) the output is as with none installed',
    t => {
        const before = FENCED_VALUES.map(renderValue)
        useHighlighter(fakeHighlighter())
        const during = FENCED_VALUES.map(renderValue)
        useHighlighter(null)
        const after = FENCED_VALUES.map(renderValue)

        t.notDeepEqual(during, before, 'the highlighter changed output')
        t.deepEqual(after, before, 'uninstalling restores the output')
    })

// -- Code highlighting: the Prism adapter --

const JS_VALUE = 'intro\n\n```js\nconst a = 1 < 2 && "x"\n```\n\nafter'

/**
 * Real Prism grammar loaders. Prism v1 components write into the global
 * `Prism`, which the adapter provides.
 */
async function loadJs ():Promise<void> {
    await import('prismjs/components/prism-clike.js')
    await import('prismjs/components/prism-javascript.js')
}

/** Count of elements inside the fenced code block's token text. */
function codeElementCount (html:string):number {
    const block = html.match(
        /<span class="md-fenced-code">([\s\S]*)<\/span>/
    )
    if (!block) return 0
    // markers are spans of class md-marker; count anything else
    const tags = [...block[1].matchAll(/<(\w+)([^>]*)>/g)]
        .filter(m => !/md-marker|md-fenced-code/.test(m[2]))
    return tags.length
}

test('after load(), Prism highlights a js block and keeps the text',
    async t => {
        const hl = prism({ js: loadJs })
        await hl.load('js')
        useHighlighter(hl)
        const html = renderValue(JS_VALUE)
        useHighlighter(null)

        t.ok(
            codeElementCount(html) > 0,
            'highlight elements inside the code block'
        )
        t.equal(
            decodeHtmlText(html),
            JS_VALUE,
            'the markup text equals the value'
        )
    })

test('Prism keeps a non-breaking space in a highlighted block',
    async t => {
        const value = '```js\nlet a = "x y" + 1\n```'
        const hl = prism({ js: loadJs })
        await hl.load('js')
        useHighlighter(hl)
        const html = renderValue(value)
        useHighlighter(null)

        t.ok(
            codeElementCount(html) > 0,
            'highlight elements inside the code block'
        )
        t.equal(
            decodeHtmlText(html),
            value,
            'the markup text equals the value'
        )
    })

test('without loading first, a js block renders plain', t => {
    let calls = 0
    const hl = prism({
        js: () => {
            calls++
            return loadJs()
        },
    })
    useHighlighter(hl)
    const html = renderValue(JS_VALUE)
    useHighlighter(null)

    t.equal(codeElementCount(html), 0, 'no elements in the code block')
    t.equal(decodeHtmlText(html), JS_VALUE, 'the markup text is the value')
    t.equal(calls, 1, 'the render started the load')
})

test('a language not in the map renders plain and loads nothing', t => {
    let calls = 0
    const hl = prism({
        js: () => {
            calls++
            return loadJs()
        },
    })
    useHighlighter(hl)
    const html = renderValue('```python\nx = 1 < 2\n```\n')
    useHighlighter(null)

    t.equal(codeElementCount(html), 0, 'no elements in the code block')
    t.equal(calls, 0, 'no loader was called')
})

test('two keys sharing a loader load once, and both highlight',
    async t => {
        let calls = 0
        const shared = () => {
            calls++
            return loadJs()
        }
        const hl = prism({ js: shared, javascript: shared })
        await hl.load('js')
        useHighlighter(hl)
        const jsHtml = renderValue('```js\nconst a = 1\n```\n')
        const longHtml = renderValue('```javascript\nconst a = 1\n```\n')
        useHighlighter(null)

        t.equal(calls, 1, 'the shared loader ran once')
        t.ok(codeElementCount(jsHtml) > 0, 'js highlights')
        t.ok(codeElementCount(longHtml) > 0, 'javascript highlights')
    })

test('repeated highlight() before a load settles starts one load',
    async t => {
        let calls = 0
        const hl = prism({
            js: () => {
                calls++
                return loadJs()
            },
        })
        hl.highlight('a', 'js')
        hl.highlight('b', 'js')
        hl.highlight('c', 'js')
        await hl.load('js')
        hl.highlight('d', 'js')

        t.equal(calls, 1, 'the loader ran once')
    })

test('a rejecting loader leaves blocks plain and is not retried',
    async t => {
        let calls = 0
        const hl = prism({
            js: () => {
                calls++
                return Promise.reject(new Error('nope'))
            },
        })
        useHighlighter(hl)
        renderValue(JS_VALUE)
        await hl.load('js')
        const html = renderValue(JS_VALUE)
        renderValue(JS_VALUE)
        useHighlighter(null)

        t.equal(codeElementCount(html), 0, 'the block stays plain')
        t.equal(calls, 1, 'the loader was not called again')
    })

test('a loader that does not register the grammar leaves it plain',
    async t => {
        const hl = prism({ nolang: () => Promise.resolve() })
        await hl.load('nolang')
        useHighlighter(hl)
        const html = renderValue('```nolang\nconst a = 1\n```\n')
        useHighlighter(null)

        t.equal(codeElementCount(html), 0, 'the block stays plain')
    })

test('a subscriber is called once when a language becomes available',
    async t => {
        let notified = 0
        const hl = prism({ js: loadJs })
        hl.subscribe(() => { notified++ })
        hl.highlight('a', 'js')
        await hl.load('js')
        hl.highlight('a', 'js')
        await hl.load('js')

        t.equal(notified, 1, 'notified exactly once')
    })
