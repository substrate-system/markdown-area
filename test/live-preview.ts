import { test } from '@substrate-system/tapzero'
import { Lexer } from 'marked'
import {
    escapeHtml,
    renderPreview,
    renderSegments,
    rerenderSegments,
    useHighlighter,
    watchHighlighter
} from '../src/live-preview.js'
import { lex, MAX_NESTING } from '../src/bounded-lex.js'
import { tokenize, tokenizeBlocks } from '../src/tokenizer.js'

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

test('renderPreview keeps the text of single-tilde strikethrough',
    t => {
        // Typing H~2~O in the editor became H~22O..., because the
        // markers were taken as two characters wide.
        for (const value of [
            'H~2~O is water',
            'a ~b~ c',
            '> quote ~b~ c',
            '- item ~b~ c',
        ]) {
            t.equal(textOf(renderPreview(value)), value, value)
        }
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

const IMAGES = [
    'a ![alt](a.png) b',
    '![](a.png)',
    '![alt](a.png "Title") and [](empty)',
    '> ![alt](b.png)\n- ![alt](c.png)',
    '> ![multi\n> line](d.png)',
    '[![alt](a.png)](b)',
]

test('renderPreview preserves the text of images', t => {
    for (const value of IMAGES) {
        t.equal(textOf(renderPreview(value)), value, JSON.stringify(value))
    }
})

const COMMENTS = [
    '<!--more-->',
    'a\n\n<!-- toc -->\n\nb <!--paywall--> c',
    '<!--\n\nhidden\n-->\nafter',
    '<!-- open\n\nrest\n',
    '> <!--more-->\n> <!--\n> two\n> -->',
    '- <!-- c -->\n- b <!--x--> y',
    '> <!--x-->\n>\n> <!--x-->',
    '- <!--x-->\n\n  <!--x-->',
    '> a <!-- x\n> y --> b\n\n- <!--\n\n  z\n  -->',
    '> a <!-- x\n> y -->\n>\n> a <!-- x\n> y -->',
    '- a <!-- x\n  y -->\n\n  a <!-- x\n  y -->',
    '- a\n  - <!--\n    x\n    y\n    z\n    -->',
    '- a\n    - b\n      - c <!--\n        d -->',
]

test('renderPreview preserves the text of comments', t => {
    for (const value of COMMENTS) {
        t.equal(textOf(renderPreview(value)), value, JSON.stringify(value))
    }
})

// An inline token over a line break in a container holds the next line's
// container prefix
const INLINE_OVER_LINES = [
    '> *a\n> b*',
    '> **wrapped\n> bold** text',
    '> __a\n> b__',
    '> `code\n> span`',
    '> ~~a\n> b~~',
    '> [link\n> text](u)',
    '> a *b\n> c\n> d* e',
    '- *a\n  b*',
    '- **a\n  b** c',
    '- [a\n  bc](u)',
    '- > *a\n  > b*',
    '>` a\n>`',
    '> ` a\n>`',
    '> `` a\n> ``',
    '> [a\n> b](u)',
    '> [a\n> ](u)',
    '- ` a\n  `',
    '- [a\n  ](u)',
]

test('renderPreview keeps the text of inline tokens over lines', t => {
    for (const value of INLINE_OVER_LINES) {
        t.equal(textOf(renderPreview(value)), value, JSON.stringify(value))
    }
})

/** The text of each marker span, in order. */
function markerTexts (html:string):string[] {
    return [...html.matchAll(/<span class="md-marker">([^<]*)<\/span>/g)]
        .map(m => textOf(m[1]))
}

test('a quote prefix inside an inline token stays a marker', t => {
    t.deepEqual(
        markerTexts(renderPreview('> *a\n> b*')),
        ['> ', '*', '> ', '*'],
        'both prefixes and both emphasis markers'
    )
})

test('a quote prefix inside a comment stays a marker', t => {
    const marked = markerTexts(renderPreview('> <!--\n> **\n'))
    t.equal(
        marked.filter(text => text === '> ').length,
        2,
        'each prefix is a marker of its own'
    )
})

test('a code span over a quoted line marks only its backticks', t => {
    t.deepEqual(
        markerTexts(renderPreview('> ` a\n>`')),
        ['> ', '`', '>', '`'],
    )
})

test('renderPreview preserves a tab-indented nested list', t => {
    const value = '- -\n \n\t-'
    t.equal(textOf(renderPreview(value)), value, JSON.stringify(value))
})

test('renderPreview wraps a comment in md-comment', t => {
    const html = renderPreview('<!--more-->')
    t.ok(html.includes('class="md-comment"'), 'has the comment class')
})

test('renderPreview wraps an image in md-image', t => {
    const html = renderPreview('![alt](a.png)')
    t.ok(html.includes('class="md-image"'), 'has the image class')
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

// -- Unclosed fences --

/** The text inside the fenced code block's span. */
function fenceText (html:string):string {
    const start = html.indexOf('<span class="md-fenced-code">')
    if (start === -1) return ''
    const tags = /<span\b[^>]*>|<\/span>/g
    tags.lastIndex = start
    let depth = 0
    for (let tag = tags.exec(html); tag; tag = tags.exec(html)) {
        depth += tag[0] === '</span>' ? -1 : 1
        if (depth === 0) return textOf(html.slice(start, tags.lastIndex))
    }
    return ''
}

// Each value opens a fence that is never closed
const UNCLOSED_FENCES:Array<[string, string]> = [
    ['one code line', '```\n(>'],
    ['info string', '```js\nconst a = 1'],
    ['tildes', '~~~\nab'],
    ['below a paragraph', 'intro\n\n```\nx'],
    ['blank lines and final newline', '```js\nfoo\n\nbar\n'],
    ['open line only', '```'],
    ['open line and newline', '```\n'],
    ['shorter fence in the code', '````\n```'],
    ['other fence character in the code', '```\n~~~'],
    ['fence with an info string in the code', '```\n```js'],
    ['shorter fence then blank lines', '````\n```\n\n'],
]

test('an unclosed fence span holds the rest of the value', t => {
    for (const [name, value] of UNCLOSED_FENCES) {
        const fence = value.slice(value.search(/```|~~~/))
        t.equal(fenceText(renderPreview(value)), fence, name)
    }
})

// Each value closes its fence, then carries on
const CLOSED_FENCES:Array<[string, string, string]> = [
    ['backticks', '```\na\n```\n\nb', '```\na\n```'],
    ['longer closing fence', '```\na\n````\nb', '```\na\n````'],
    ['indented closing fence', '~~~\na\n  ~~~\nb', '~~~\na\n  ~~~'],
    ['tab after the closing fence', '```\na\n```\t\nb', '```\na\n```\t'],
]

test('a closed fence span ends at its closing line', t => {
    for (const [name, value, fence] of CLOSED_FENCES) {
        t.equal(fenceText(renderPreview(value)), fence, name)
    }
})

// -- CRLF and CR values --

type Call = [string, string]

function highlightCalls (value:string):Call[] {
    const calls:Call[] = []
    useHighlighter({
        highlight:(code, lang) => {
            calls.push([code, lang])
            return null
        }
    })
    renderPreview(value)
    useHighlighter(null)
    return calls
}

test('a fence in a CRLF value gets its own code highlighted', t => {
    t.deepEqual(highlightCalls('```js\r\n```js\n'), [['```js\n', 'js']])
    t.deepEqual(highlightCalls('a\r\n\r\n```js\r\nx\r\n```\r\n'),
        [['x', 'js']])
})

const LINE_END_VALUES:Array<[string, string]> = [
    ['closed', '```js\nx\n```\n'],
    ['text above', '# a\n\nb\nc\n\n```js\nx < y\n\nz\n```\n\nd'],
    ['unclosed', 'a\n\n```js\nb & c\n\nd\n\n'],
    ['two fences', '```js\na\nb\n```\n```css x\nc\n```'],
    ['empty', '```js\n```\n\n```js\n\n```'],
    ['no code line', 'a\n```js'],
    ['indented fence', 'a\n\n  ~~~js\n  b\n  c\n  ~~~\n'],
    ['blank lines above', '\n\n\n```js\nx\n```'],
]

test('CRLF and CR values highlight the same code as LF values', t => {
    for (const [name, value] of LINE_END_VALUES) {
        const expected = highlightCalls(value)
        t.ok(expected.length > 0, `${name}: highlighted`)
        for (const end of ['\r\n', '\r']) {
            t.deepEqual(
                highlightCalls(value.replace(/\n/g, end)),
                expected,
                `${name}: ${JSON.stringify(end)}`
            )
        }
    }
})

test('a highlighted CRLF or CR value keeps its text', t => {
    // Newlines inside tags and comments are not text
    useHighlighter({
        highlight:code => '<i title="a>\nb"><!-- \n -->' +
            code.replace(/&/g, '&amp;').replace(/</g, '&lt;') + '</i>'
    })
    for (const [name, value] of LINE_END_VALUES) {
        for (const end of ['\r\n', '\r']) {
            const source = value.replace(/\n/g, end)
            const text = renderPreview(source)
                .replace(/<!--[\s\S]*?-->/g, '')
                .replace(/<(?:[^>"]|"[^"]*")*>/g, '')
                .replace(/&lt;/g, '<')
                .replace(/&gt;/g, '>')
                .replace(/&amp;/g, '&')
            t.equal(text, source, `${name}: ${JSON.stringify(end)}`)
        }
    }
    useHighlighter(null)
})

// -- Segments --

const SEGMENT_VALUES:Array<[string, string]> = [
    ['empty value', ''],
    ['only blank lines', '\n\n'],
    ['plain blocks', 'a\n\nb\n\n\n\nc'],
    ['mixed blocks', '# h\n\n**b** and *c*\n\n- d\n- e\n\n> f\n\n---\n'],
    ['CRLF', '# a\r\n\r\n**b**\r\n\r\n```js\r\nc\r\n```\r\n'],
    ['NBSP', 'a\u00a0b\n\n\u00a0\n\n*c*'],
    ['closed fence', 'a\n\n```js\n<b>\n```\n\nd'],
    ['unclosed fence', 'a\n\n```js\nb & c\n\nd\n\n'],
    ['bare reference link', '[x]: -\n\n[x]'],
    ['indented code', '    a\n\n# b\n\n    c'],
    ['unfinished heading', 'a\n\n##'],
    ['reference definition', '[x]: /a\n[x]: /b\n\n[x] "y"'],
]

function checkJoinedSegments (
    equal:(actual:string, expected:string, msg:string) => void,
    label:string
):void {
    for (const [name, value] of SEGMENT_VALUES) {
        const joined = renderSegments(value).map(s => s.html).join('')
        equal(joined, renderPreview(value), `${name}: ${label}`)
    }
}

test('joined segment markup equals renderPreview', t => {
    checkJoinedSegments(t.equal.bind(t), 'no highlighter')
})

test('joined segment markup equals renderPreview, highlighted', t => {
    useHighlighter({
        highlight:code => `<i>${code.replace(/</g, '&lt;')}</i>`
    })
    checkJoinedSegments(t.equal.bind(t), 'with a highlighter')
    useHighlighter(null)
})

test('segments carry the range and tokens of each block', t => {
    for (const [name, value] of SEGMENT_VALUES) {
        const actual = renderSegments(value).map(s => {
            return [s.start, s.end, s.tokens]
        })
        const expected = tokenizeBlocks(value).map(b => {
            return [b.start, b.end, b.tokens]
        })
        t.deepEqual(actual, expected, `${name}: matches the blocks`)
    }
})

test('the tokens of a block do not depend on the text below it', t => {
    const head = 'p<e>\n\t www.b\n|-\n\n'
    const tokensOf = (value:string) => tokenizeBlocks(value)[0].tokens
    t.deepEqual(
        tokensOf(head + 'y\n\n'),
        tokensOf(head + 'y\n '),
        'same tokens whatever follows'
    )
})

test('segment markup holds the text of its range', t => {
    const value = '# h\n\n**b**\n\n- d\n\n```js\ne\n```\n\nf'
    const segments = renderSegments(value)
    t.ok(segments.length > 5, 'one segment per block')
    for (const s of segments) {
        t.equal(textOf(s.html), value.slice(s.start, s.end), 'same text')
    }
})

// -- Incremental re-render (ADR-024) --

function rerender (before:string, after:string) {
    return rerenderSegments(before, renderSegments(before), after)
}

const EDITS:Array<[string, string, string]> = [
    [
        'setext underline makes the paragraph above a heading',
        'a\n\ntitle\n\n\nz',
        'a\n\ntitle\n---\n\nz',
    ],
    [
        'opening fence reaches the end of the value',
        'a\n\nb\n\nc\n\nd *e*\n\nf\n\ng',
        'a\n\n```\nb\n\nc\n\nd *e*\n\nf\n\ng',
    ],
    [
        'reference definition changes a link in another block',
        'see [x]\n\nb\n\nc\n\nd',
        'see [x]\n\nb\n\nc\n\n[x]: /url',
    ],
    [
        'removing a reference definition',
        'see [x]\n\nb\n\nc\n\n[x]: /url',
        'see [x]\n\nb\n\nc\n\nd',
    ],
    [
        'deleting a blank line joins two blocks',
        'a\n\n**b\n\nc**\n\nd',
        'a\n\n**b\nc**\n\nd',
    ],
    [
        'a list takes in the block after a blank line',
        'd\n\n  d',
        '- d\n\n  d',
    ],
    [
        'a list takes in blocks past an NBSP line',
        'w\n\n\u00a0\n- r',
        '- w\n\n\u00a0\n- r',
    ],
    [
        'an underline below makes a heading of the lines above',
        '>y\nl\n-\t-\n=',
        '>\nl\n-\t-\n=',
    ],
    [
        'a block that ends inside a line',
        '- ~\n2. ~\n--\u00a0',
        ' ~\n2. ~\n--\u00a0',
    ],
    [
        'an empty list item reaches a block far above',
        '- \n\u00a0\n\nq',
        '- \n\u00a0\n\n\tq',
    ],
    [
        'a setext heading starting with # links to text far below',
        '#[a](/u)\n=\n\nb\n\nc\n\nd',
        '#[a](/u)\n=\n\nb\n\nc\n\nd [a](/u)',
    ],
    [
        'an unclosed <a> tag turns off autolinks far below',
        'see <a href=x> here\n\nb\n\nc\n\nwww.a.com',
        'see <a href=x> here\n\nb\n\nc\n\nwww.a.com!',
    ],
    [
        'typing an <a> tag above a URL',
        'see\n\nb\n\nc\n\nwww.a.com',
        'see <a href=x>\n\nb\n\nc\n\nwww.a.com',
    ],
    [
        'closing an <a> tag turns autolinks back on',
        '<A href=x>y\n\nb\n\nc\n\nwww.a.com',
        '<A href=x>y</a>\n\nb\n\nc\n\nwww.a.com',
    ],
    [
        'trailing whitespace of a line is not a blank line',
        '`\n*\t w \nd\n\n',
        '`\n*\t w \nd\n--',
    ],
    [
        'an inline token is not found in text far below',
        'p<e>\n\t www.b\n|-\n\ny\n\n',
        'p<e>\n\t www.b\n|-\n\ny\n ',
    ],
    [
        'an edit inside an image',
        'a\n\n![alt](a.png)\n\nb',
        'a\n\n![alt text](a.png "T")\n\nb',
    ],
    [
        'an edit that makes a link an image',
        'a\n\nsee [alt](a.png)\n\nb',
        'a\n\nsee ![alt](a.png)\n\nb',
    ],
    [
        'an edit inside a comment over a blank line',
        'a\n\n<!--\n\nhidden\n-->\n\nb',
        'a\n\n<!--\n\nhidden text\n-->\n\nb',
    ],
    [
        'opening a comment hides the blocks below',
        'a\n\nb *c*\n\nd\n\n-->\n\ne',
        '<!--a\n\nb *c*\n\nd\n\n-->\n\ne',
    ],
    [
        'closing a comment shows the blocks below',
        'a\n\n<!--b\n\nc *d*\n\ne',
        'a\n\n<!--b-->\n\nc *d*\n\ne',
    ],
    [
        'removing the end of a comment',
        'a\n\n<!--b\n\nc-->\n\nd *e*\n\n-->\n\nf',
        'a\n\n<!--b\n\nc\n\nd *e*\n\n-->\n\nf',
    ],
    ['deleting everything', 'a\n\n*b*', ''],
    ['typing into an empty value', '', '*a*'],
    ['CRLF', '# a\r\n\r\nb\r\n\r\n*c*', '# a\r\n\r\nbb\r\n\r\n*c*'],
]

for (const [name, before, after] of EDITS) {
    test(`incremental render: ${name}`, t => {
        t.deepEqual(
            rerender(before, after),
            renderSegments(after),
            'equals the full render'
        )
    })
}

test('an edit does not highlight a fence elsewhere', t => {
    const calls:string[] = []
    useHighlighter({
        highlight:code => {
            calls.push(code)
            return null
        }
    })
    const before = '```js\nfirst\n```\n\na\n\nb\n\nc\n\n' +
        'd\n\n```js\nlast\n```\n'
    const previous = renderSegments(before)

    calls.length = 0
    rerenderSegments(before, previous, before.replace('b', 'bb'))
    t.deepEqual(calls, [], 'no fence was highlighted')

    rerenderSegments(before, previous, before.replace('last', 'lasts'))
    t.deepEqual(calls, ['lasts'], 'only the edited fence')
    useHighlighter(null)
})

// -- Differential: incremental against full --

/** mulberry32: a seeded generator of numbers in [0, 1). */
function seeded (seed:number):() => number {
    let state = seed
    return () => {
        state = (state + 0x6d2b79f5) | 0
        let t = Math.imul(state ^ (state >>> 15), 1 | state)
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
}

const FRAGMENTS = [
    'word', 'two words', ' ', ' ', '\n', '\n', '\n\n', '\n\n', '\n\n\n',
    '# ', '## head', '\n---\n', '\n===\n', '---', '***', '*', '**', '_',
    '~~', '`', '[', ']', '(', ')', '[a](/u)', '<http://a.b>',
    '- ', '- item', '\n- item', '1. ', '\n2. next', '\n\n- loose',
    '- [ ] ', '- [x] done', '  ', '    ', '\t', '> ', '> > ', '\n> quote',
    'lazy\nline', '```', '```\n', '```js\n', '\n```\n', '~~~\n',
    '| a | b |\n| - | - |\n| 1 | 2 |', '|', '<div>', '<!--', '-->',
    '<pre>', '</pre>', ' ', '&amp;', '\\',
    '!', '![a](/i.png)', '<!--more-->', '<!-- c -->',
]
// Rare on their own: each one forces a full lex, or misaligns markup.
const DEFINITIONS = [
    '[a]: /url\n', '\n\n[two words]: <x>\n', '[a]', '<a href=x>', '</a>',
]
const NEWLINES = ['\r\n', '\r']

// Whole blocks, so that many values stay clear of the full-lex cases
const BLOCKS = [
    'para *em*', 'two\nlines **b**', '# head `c`', 'title\n===',
    '- a\n- b', '- a\n\n- loose', '1. one\n2. two', '- [x] done',
    '> quote\nlazy', '> > nested', '```js\nx < y\n```', '```\nbare\n```',
    '| a | b |\n| - | - |\n| 1 | 2 |', '    indented', '---',
    '<http://a.b> [a](/u)', 'a\u00a0b ~~del~~', '\u00a0', 'www.a.com',
    '<a href=x> y', '![alt](/i.png "t")',
    '<!--more-->', '<!--\nhidden\n\nlines\n-->', 'see <!-- toc --> here',
    // Whitespace-led blocks, and blocks that nothing can continue past
    '  two-space lead', ' lead', '\u00a0lead', '***', '- outer\n\n  inner',
    // Fences in containers
    '- ```js\n  x\n  ```', '> ```js\n> a < b\n>\n> c\n> ```',
]
const SEPARATORS = ['\n\n', '\n\n', '\n\n', '\n', '\n\n\n']

function pick<T> (random:() => number, list:T[]):T {
    return list[Math.floor(random() * list.length)]
}

function fragments (random:() => number, count:number):string {
    let value = ''
    for (let i = 0; i < count; i++) {
        const roll = random()
        const list = roll < 0.01 ? DEFINITIONS :
            roll < 0.015 ? NEWLINES :
                FRAGMENTS
        value += pick(random, list)
    }
    return value
}

/** A value to start editing from. */
function generate (random:() => number):string {
    const count = Math.floor(random() * 40)
    if (random() < 0.3) return fragments(random, count)
    let value = ''
    for (let i = 0; i < count / 3; i++) {
        value += pick(random, BLOCKS) + pick(random, SEPARATORS)
    }
    return value
}

/** An insert, delete or replacement, often at the edge of a segment. */
function edit (
    random:() => number,
    value:string,
    segments:Array<{ start:number }>,
):string {
    let at = Math.floor(random() * (value.length + 1))
    if (segments.length && random() < 0.6) {
        const nudge = Math.floor(random() * 5) - 2
        at = pick(random, segments).start + nudge
        at = Math.max(0, Math.min(at, value.length))
    }
    const kind = random()
    const removed = kind < 0.4 ? 0 :
        1 + Math.floor(random() * (random() < 0.9 ? 4 : 40))
    const inserted = kind >= 0.4 && kind < 0.65 ? '' :
        fragments(random, random() < 0.85 ? 1 : 8)
    return value.slice(0, at) + inserted + value.slice(at + removed)
}

/**
 * Edit generated values over and over, each render built on the last
 * incremental one, and return the first edit that differs from a full
 * render.
 */
/**
 * A segment with tokens that renders as escaped plain text has fallen
 * back to the safety net (ADR-027): every token draws a span.
 */
function fellBack (segments:Array<{ html:string, tokens:unknown[] }>) {
    return segments.some(s => s.tokens.length > 0 && !s.html.includes('<'))
}

function differential (
    seed:number,
    values:number,
    edits:number,
):[string, string]|null {
    const random = seeded(seed)
    for (let i = 0; i < values; i++) {
        let value = generate(random)
        let segments = renderSegments(value)
        for (let j = 0; j < edits; j++) {
            const next = edit(random, value, segments)
            const actual = rerenderSegments(value, segments, next)
            const expected = renderSegments(next)
            const joined = actual.map(s => s.html).join('')
            if (
                JSON.stringify(actual) !== JSON.stringify(expected) ||
                joined !== renderPreview(next) ||
                fellBack(expected)
            ) return [value, next]
            value = next
            segments = actual
        }
    }
    return null
}

const CASES = { values:250, edits:12 }

test('incremental render equals the full render', t => {
    t.deepEqual(
        differential(1, CASES.values, CASES.edits),
        null,
        'no generated edit differs',
    )
})

test('incremental render equals the full render, highlighted', t => {
    useHighlighter({
        highlight:(code, lang) => lang === 'js' ?
            `<i>${code.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</i>` :
            null
    })
    t.deepEqual(
        differential(2, CASES.values, CASES.edits),
        null,
        'no generated edit differs',
    )
    useHighlighter(null)
})

test('a throwing highlighter renders the same as one returning null', t => {
    const values = ['```js\n', '```js\na\n```']
    const render = () => values.map(value => ({
        preview:renderPreview(value),
        segments:renderSegments(value),
        rerendered:rerenderSegments('x', renderSegments('x'), value),
    }))

    useHighlighter({ highlight:() => null })
    const expected = render()
    let calls = 0
    useHighlighter({
        highlight () {
            calls++
            throw new Error('highlighter failed')
        },
    })
    try {
        t.deepEqual(render(), expected, 'plain text, as for null')
        t.ok(calls > 0, 'the highlighter was asked')
    } catch (err) {
        t.fail(`render threw: ${err}`)
    } finally {
        useHighlighter(null)
    }
})

// -- Highlighter watchers --

test('a watcher unsubscribed during a notification is not called', t => {
    const calls:string[] = []
    let stopB = () => {}
    const stopA = watchHighlighter(() => {
        calls.push('a')
        stopB()
    })
    stopB = watchHighlighter(() => { calls.push('b') })
    calls.length = 0

    useHighlighter({ highlight:() => null })

    t.deepEqual(calls, ['a'], 'only the live watcher is called')
    stopA()
    useHighlighter(null)
})

test('a watcher whose first call throws is not left watching', t => {
    let calls = 0
    let armed = true
    t.throws(() => {
        watchHighlighter(() => {
            calls++
            if (armed) throw new Error('first call')
        })
    }, /first call/, 'the throw reaches the caller')
    armed = false

    useHighlighter({ highlight:() => null })
    useHighlighter(null)

    t.equal(calls, 1, 'not called by a later install')
})

test('a throwing watcher does not stop the later watchers', t => {
    const scope = globalThis as { reportError?:(error:unknown) => void }
    const original = scope.reportError
    const reported:unknown[] = []
    scope.reportError = error => { reported.push(error) }
    const failure = new Error('a failed')
    let armed = false
    let laterCalls = 0
    const stopA = watchHighlighter(() => {
        if (armed) throw failure
    })
    const stopB = watchHighlighter(() => { if (armed) laterCalls++ })
    armed = true

    try {
        // A throw here fails the test.
        useHighlighter({ highlight:() => null })
        t.equal(laterCalls, 1, 'the later watcher is called once')
        t.equal(reported.length, 1, 'one error is reported')
        t.equal(reported[0], failure, 'the thrown error is reported')
    } finally {
        armed = false
        stopA()
        stopB()
        useHighlighter(null)
        scope.reportError = original
    }
})

// -- Indented code is code, not a fence --

const INDENTED_VALUES = [
    '    a',
    '\t1',
    '    a\n    ```',
    '    ```\n    a',
    '    a\n\n    b\n\np',
    'p\n\n    a\n',
]

// The full render, and the incremental one after typing the last character.
function indentedRenders (value:string):string[] {
    const before = value.slice(0, -1)
    return [
        renderSegments(value),
        rerenderSegments(before, renderSegments(before), value),
    ].map(segments => segments.map(s => s.html).join(''))
}

test('indented code renders with no fence marker and the same text', t => {
    for (const value of INDENTED_VALUES) {
        for (const html of indentedRenders(value)) {
            const label = JSON.stringify(value)
            t.equal(textOf(html), value, `${label}: text is the value`)
            t.ok(html.includes('md-fenced-code'), `${label}: is code`)
            t.ok(!html.includes('md-marker'), `${label}: no marker`)
        }
    }
})

test('the highlighter is never called for indented code', t => {
    const calls:string[] = []
    useHighlighter({
        highlight:code => {
            calls.push(code)
            return null
        }
    })
    INDENTED_VALUES.forEach(indentedRenders)
    useHighlighter(null)
    t.deepEqual(calls, [], 'no calls')
})

// -- Containers inside containers --

const NESTED_QUOTES = [
    '> > **\n> **',
    '> > \t',
    '>\t> \n',
    '>\t> a',
    '> \t> a',
    '> > a\n> > b',
    '> > \n> > \n',
]

test('nested blockquotes keep exactly the text of the value', t => {
    for (const value of NESTED_QUOTES) {
        const once = textOf(renderPreview(value))
        t.equal(once, value, JSON.stringify(value))
        t.equal(textOf(renderPreview(once)), once, 'read-back is stable')
    }
})

test('nested blockquote read-back stays well-formed UTF-16', t => {
    const value = '> > **\n>😀'
    const out = textOf(renderPreview(value))
    t.ok(!/\p{Surrogate}/u.test(out), 'no lone surrogate')
})

test('containers nested in containers keep the text of the value', t => {
    const values = [
        '> - **a**\n> - b',
        '- > **a**\n  > b',
        '> > - *a*\n> >   *b*',
        '- a\n\n\t> b',
        '>\t- a\n>\t  b',
        '> - [x] a\n>   b',
        '> -\n> a',
        '- > > *a*\n  > > b',
        '> - a\n\nb',
        '> > a\nlazy',
        '>  > a',
    ]
    for (const value of values) {
        t.equal(textOf(renderPreview(value)), value, JSON.stringify(value))
    }
})

test('markup grows linearly with blockquote depth', t => {
    for (const depth of [200, 400]) {
        const value = ('> '.repeat(depth) + 'a\n').repeat(2)
        const ratio = renderPreview(value).length / value.length
        t.ok(ratio < 30, `depth ${depth}: output/input is ${ratio}`)
    }
})

test('an inner block that marked rewrites does not duplicate text', t => {
    for (const value of ['>>\n>>-\nh', '>>\n>>\n ', '>>`d`\n>\t>\n]']) {
        t.equal(textOf(renderPreview(value)), value, JSON.stringify(value))
    }
})

test('a block after a mangled inner quote stays on its own line', t => {
    const value = '>>\t1.\n\t\t`\n>1.'
    t.equal(textOf(renderPreview(value)), value)
})

test('a last inner list with no newline stays on its own line', t => {
    for (const value of ['>*\n\th\n>- ', '>>a\nc\n>* ', '> - ** \n    code']) {
        t.equal(textOf(renderPreview(value)), value, JSON.stringify(value))
    }
})

test('an inner block that gained a line does not duplicate text', t => {
    for (const value of ['>>- y \n  y\n', '>- * \n\t*\n*']) {
        t.equal(textOf(renderPreview(value)), value, JSON.stringify(value))
    }
})

test('a blank line in a list item keeps the next paragraph in place', t => {
    const value = '- [ ]\t😀![i](u)\n\n  [i](u)'
    t.equal(textOf(renderPreview(value)), value)
})

test('a block after a two-line mangled quote is placed below it', t => {
    const value = '>>\t1. c\n**\n>*'
    t.equal(textOf(renderPreview(value)), value)
})

test('a mangled quoted paragraph takes no token from the next block', t => {
    const value = '>**\n\t*  \n[i](u)\n>* [i](u)'
    t.equal(textOf(renderPreview(value)), value)
})

test('a checkbox takes no line from the blocks after it', t => {
    const value = '- [ ] *b*\n\t>*b*'
    t.equal(textOf(renderPreview(value)), value)
})

test('a quote whose text gained lines does not duplicate text', t => {
    const value = '>>\n>>**\n**\n>* a\n\n'
    t.equal(textOf(renderPreview(value)), value)
})

// -- marked's superlinear rules are bounded --

/** Calls to `exec` of the regexes `counts` picks while rendering. */
function execCalls (
    value:string,
    counts:(regex:RegExp) => boolean = () => true
):number {
    const proto = RegExp.prototype
    const real = proto.exec
    let calls = 0
    proto.exec = function (this:RegExp, str:string) {
        if (counts(this)) calls++
        return real.call(this, str)
    }
    try {
        renderPreview(value)
    } finally {
        proto.exec = real
    }
    return calls
}

function longListItem (lines:number, line:string):string {
    return '- a\n' + line.repeat(lines)
}

test('a long list item does not scan for a setext underline per line', t => {
    const setext = Lexer.rules.block.gfm.lheading
    for (const line of ['  more *e*\n', '  more e\n', '> more\n']) {
        const value = longListItem(1000, line)
        const calls = execCalls(value, regex => regex === setext)
        t.ok(calls <= 2, `${JSON.stringify(line)}: ${calls} calls`)
        t.equal(textOf(renderPreview(value)), value, 'text is kept')
    }
})

// marked adds each text line of a list item to the one before, and reads
// the whole text so far to do it.
test('a long list item is not lexed one text line at a time', t => {
    const text = Lexer.rules.block.gfm.text
    const lines = [
        '  more *e*\n', '  *e* more\n', '  2024 was\n', '  a | b\n',
        '   more\n',
    ]
    for (const line of lines) {
        const value = longListItem(1000, line)
        const calls = execCalls(value, regex => regex === text)
        t.ok(calls <= 2, `${JSON.stringify(line)}: ${calls} calls`)
        t.equal(textOf(renderPreview(value)), value, 'text is kept')
    }
})

test('unclosed emphasis lexes in near-linear work', t => {
    const families:[string, (n:number) => string][] = [
        ['*a with one closer in the middle', n => {
            const s = '*a '.repeat(n)
            const mid = s.length >> 1
            return s.slice(0, mid) + 'x' + s.slice(mid)
        }],
        ['mixed *a_', n => '*a_'.repeat(n)],
        ['mixed _a*', n => '_a*'.repeat(n)],
        ['mixed **a_', n => '**a_'.repeat(n)],
        ['mixed *a_ with a closer at the end', n => '*a_'.repeat(n) + '*'],
    ]
    for (const [name, build] of families) {
        const small = execCalls(build(500))
        const large = execCalls(build(1000))
        t.ok(large < 3 * small, `${name}: ${small} -> ${large}`)
        const value = build(200)
        t.equal(textOf(renderPreview(value)), value, 'text is kept')
    }
})

test('text with no @ is not searched for an email address', t => {
    const email = Lexer.rules.inline.gfm.text
    const value = '*a_'.repeat(1000)
    t.equal(execCalls(value, regex => regex === email), 0, 'no search')
    t.equal(textOf(renderPreview(value)), value, 'text is kept')
})

// Oracle: marked without the bounds.
test('the bounded lexer gives the tokens marked gives', t => {
    const alphabets = [
        ['*', '*', '*', '_', '_', '__', '**', ' ', ' ', 'a', 'x', '.', '~',
            '\n'],
        ['- ', 'a', 'a', '\n', '\n', '  ', '-', '---', '=', ' ', '> ',
            '1. ', '# ', '```', '*a*'],
        ['a', 'b', '.', '_', '*', '@', ' ', 'www.', 'http://', '-', '+',
            '\n'],
    ]
    let seed = 1
    const random = (n:number) => {
        seed = (seed * 48271) % 2147483647
        return seed % n
    }
    // A single opener inside a run of the other delimiter.
    const differing:string[] = [
        '*__x *x__*.__.a_ *_a',
        'a_b@c.de *x* f@g.hi',
        'see *a* www.b.com c@d.ef',
        // A setext underline in a list item, with a tab after it.
        '- b\n  =\t\nc',
        '- b\n -\t \n a',
        // marked trims any whitespace from the end of a list item.
        '- a\n=\u00a0',
        '- a\n  -\u2003\n',
    ].filter(value => {
        const expected = JSON.stringify(Lexer.lex(value, { gfm:true }))
        return JSON.stringify(lex(value)) !== expected
    })

    for (let i = 0; i < 20000 && !differing.length; i++) {
        const alphabet = alphabets[i % alphabets.length]
        let value = ''
        for (let j = 1 + random(22); j > 0; j--) {
            value += alphabet[random(alphabet.length)]
        }
        const expected = JSON.stringify(Lexer.lex(value, { gfm:true }))
        if (JSON.stringify(lex(value)) !== expected) differing.push(value)
    }

    t.deepEqual(differing, [], 'no generated value differs')
})

// Oracle: marked without the bounds. The lines are what a run of text
// lines in a list item can meet: each block marked could start there, an
// indented line (which joins the text above it) and a setext underline.
test('text lines of a list item lex as marked lexes them', t => {
    const lines = [
        '- a\n', '  b\n', '  c\n', '  | d |\n', '  |-|\n', '  ---\n',
        '  ===\n', '      e\n', '  \tf\n', '\n', '  1. g\n', '  - h\n',
        '  > i\n', '  [j]: k\n', '  <div>\n', '  ```\n', '  # l\n',
        '  *m*\n', 'n\n', '  2. o\n', '  -\n', '  a|b\n', '  -|-\n',
        '   p\n', ' q\n', '  ***\n',
    ]
    const random = seeded(11)
    // marked throws on a few values, and then both must.
    const outcome = (tokens:() => unknown):string => {
        try {
            return JSON.stringify(tokens())
        } catch {
            return 'threw'
        }
    }
    const differing:string[] = []

    for (let i = 0; i < 8000 && !differing.length; i++) {
        let value = ''
        for (let j = 2 + Math.floor(random() * 20); j > 0; j--) {
            value += lines[Math.floor(random() * lines.length)]
        }
        const expected = outcome(() => Lexer.lex(value, { gfm:true }))
        if (outcome(() => lex(value)) !== expected) differing.push(value)
    }

    t.deepEqual(differing, [], 'no generated value differs')
})

test('nesting up to the cap lexes as marked does', t => {
    // Each value nests `depth` levels: a `- > ` is two containers, and a
    // pair of stars on each side is one strong span.
    const nested:Array<[string, (depth:number) => string]> = [
        ['quotes', d => '> '.repeat(d) + '**a**'],
        ['bare quotes', d => '>'.repeat(d) + ' a'],
        ['bullets', d => '- '.repeat(d) + '*a*'],
        ['ordered', d => '1. '.repeat(d) + 'a'],
        ['quote in list', d => '- > '.repeat(d / 2) + 'a'],
        ['two quote lines', d => ('> '.repeat(d) + 'a\n').repeat(2)],
        ['strong', d => '*'.repeat(2 * d) + 'a' + '*'.repeat(2 * d)],
        ['emphasis', d => '*a '.repeat(d) + 'b' + ' c*'.repeat(d)],
        ['strikethrough', d => '~~a '.repeat(d) + 'b' + ' c~~'.repeat(d)],
    ]
    // More containers and spans than the cap, side by side, so each is
    // one level deep.
    const many = 2 * MAX_NESTING
    const values:Array<[string, string]> = [
        ...nested.map(([name, build]):[string, string] => {
            return [name, build(MAX_NESTING)]
        }),
        ['quotes side by side', '> a\n\n'.repeat(many)],
        ['lists side by side', '- a\n\npara\n\n'.repeat(many)],
        ['spans side by side', '*a* ~~b~~ '.repeat(many)],
    ]
    for (const [name, value] of values) {
        const expected = JSON.stringify(Lexer.lex(value, { gfm:true }))
        t.ok(JSON.stringify(lex(value)) === expected, name)
    }
})

test('deeply nested values render their own text', t => {
    const values = [
        '> - '.repeat(1173),
        '>'.repeat(5000),
        '> '.repeat(5000),
        '- '.repeat(5000),
        '- '.repeat(5000) + 'a',
        '*'.repeat(5000) + 'a' + '*'.repeat(5000),
        ('- > '.repeat(1600) + 'a\n').repeat(2),
    ]
    for (const value of values) {
        const name = JSON.stringify(value.slice(0, 8))
        const segments = renderSegments(value)
        t.ok(textOf(renderPreview(value)) === value, 'full ' + name)
        const next = value + 'x'
        const again = rerenderSegments(value, segments, next)
        const html = again.map(s => s.html).join('')
        t.ok(textOf(html) === next, 'incremental ' + name)
    }
})

test('a block marked throws on renders as plain text', t => {
    const value = '**a**\n\n- : \n    > 1. \na|\n\n**b**'
    const html = renderPreview(value)
    t.equal(textOf(html), value, 'text is kept')
    t.equal(html.split('class="md-strong"').length, 3, 'the rest renders')
})

// -- Fenced code in containers --

test('a fence in a list item reaches the highlighter', t => {
    t.deepEqual(highlightCalls('- ```js\n  ```'), [['', 'js']])
})

test('a fence in a quote or list item gets its code unprefixed', t => {
    const values = [
        '> ```js\n> a\n> ```',
        '- ```js\n  a\n  ```',
        '1. ```js\n   a\n   ```',
        '> - ```js\n>   a\n>   ```',
    ]
    for (const value of values) {
        t.deepEqual(highlightCalls(value), [['a', 'js']],
            JSON.stringify(value))
    }
    t.deepEqual(highlightCalls('> ```js\n> a\n>\n> b\n> ```'),
        [['a\n\nb', 'js']], 'over several lines')
    t.deepEqual(highlightCalls('> ```js\r\n> a\r\n> b\r\n> ```'),
        [['a\nb', 'js']], 'CRLF')
})

const CONTAINER_FENCES = [
    '- ```js\n  ```',
    '> ```js\n> a\n> ```',
    '- ```js\n  a\n  ```',
    '1. ```css\n   b\n   ```',
    '> ```js\n> a < b\n>\n> c & d\n> ```',
    '> - ```js\n>   a\n>   b\n>   ```\n> - c',
    '- > ```js\n  > a\n  > ```',
    '> ```js\r\n> a\r\n> b\r\n> ```',
    '> ```js\n> a',
    '- ```js\n  a\n- b',
    'p\n\n- ```js\n  a\n  ```\n\n  more',
]

test('a fence in a container keeps the text of the value', t => {
    for (const value of CONTAINER_FENCES) {
        t.equal(textOf(renderPreview(value)), value,
            'plain ' + JSON.stringify(value))
    }
    useHighlighter({
        // Spans that run over lines, as Prism's do for comments
        highlight:code => '<i title="a\nb">' +
            code.replace(/&/g, '&amp;').replace(/</g, '&lt;') + '</i>'
    })
    for (const value of CONTAINER_FENCES) {
        const html = renderPreview(value)
        t.ok(html.includes('<i title'), 'highlighted ' + JSON.stringify(value))
        t.equal(textOf(html), value, 'highlighted ' + JSON.stringify(value))
    }
    useHighlighter(null)
})

// Each container above the fence has its own marker on a code line.
test('a highlighter that only escapes renders a nested fence as none does',
    t => {
        const values = [
            ...CONTAINER_FENCES,
            '> > ~~~js\n> > x\n',
            '> > ```js\n> > \n> > ```\n',
            '> >```js\n> >a\n>>b\n',
            '> > > ```js\n> > > a\n> > > ```',
            '> - > ```js\n>   > a\n>   > ```',
        ]
        for (const value of values) {
            const plain = renderPreview(value)
            useHighlighter({ highlight:code => escapeHtml(code) })
            const highlighted = renderPreview(value)
            useHighlighter(null)
            t.equal(highlighted, plain, JSON.stringify(value))
        }
    })

test('a fence in a container renders the same incrementally', t => {
    useHighlighter({
        highlight:code => '<i>' +
            code.replace(/&/g, '&amp;').replace(/</g, '&lt;') + '</i>'
    })
    for (const value of CONTAINER_FENCES) {
        for (const before of [value.replace('a', ''), 'x\n\n' + value]) {
            const actual = rerenderSegments(before, renderSegments(before),
                value)
            t.deepEqual(actual, renderSegments(value),
                JSON.stringify(before) + ' -> ' + JSON.stringify(value))
        }
    }
    useHighlighter(null)
})

// -- a long blockquote renders in near-linear work --

const ARRAY_METHODS = [
    'filter', 'some', 'every', 'find', 'findIndex', 'map', 'forEach',
    'reduce', 'includes', 'indexOf', 'flatMap', 'sort', 'slice', 'concat',
] as const

/** Array elements that array methods are called on while `fn` runs. */
function arrayWork (fn:() => void):number {
    const proto = Array.prototype as unknown as Record<string, unknown>
    const real = ARRAY_METHODS.map(m => proto[m])
    let iterated = 0
    ARRAY_METHODS.forEach((m, k) => {
        const method = real[k] as (...a:unknown[]) => unknown
        proto[m] = function (this:unknown[], ...args:unknown[]) {
            iterated += this.length
            return method.apply(this, args)
        }
    })
    try {
        fn()
    } finally {
        ARRAY_METHODS.forEach((m, k) => { proto[m] = real[k] })
    }
    return iterated
}

/** A long quote with an inline token on every line. */
function longQuote (lines:number):string {
    return '> quote _e_\n'.repeat(lines)
}

/** The value with one character typed inside its first line. */
function typedIn (value:string):string {
    return value.slice(0, 6) + 'x' + value.slice(6)
}

test('a long blockquote renders and re-renders in near-linear work', t => {
    // faults/long-blockquote-render-quadratic.md
    const work = (lines:number) => {
        const value = longQuote(lines)
        return arrayWork(() => {
            const segments = renderSegments(value)
            rerenderSegments(value, segments, typedIn(value))
        })
    }
    const small = work(2000)
    const large = work(4000)
    t.ok(large <= 2.2 * small, `${small} -> ${large}`)
})

test('a long blockquote tokenizes in near-linear work', t => {
    const small = arrayWork(() => tokenize(longQuote(2000)))
    const large = arrayWork(() => tokenize(longQuote(4000)))
    t.ok(large <= 2.2 * small, `${small} -> ${large}`)
})

test('full and incremental render agree on a long blockquote', t => {
    for (const lines of [2000, 4000]) {
        const value = longQuote(lines)
        const edited = typedIn(value)
        const incremental = rerenderSegments(
            value, renderSegments(value), edited
        )
        t.deepEqual(incremental, renderSegments(edited), `${lines} lines`)
        t.equal(textOf(renderPreview(edited)), edited, 'text is kept')
    }
})

// -- Leaf token ranges inside the value and their block --

const LEAF_RANGE_VALUES = [
    '[x]\n\n[x]: /u',
    '\u{10000}[x]\n\n[x]: /u',
    '[x]: https://x.y\n**\n[x]: https://x.y',
    '[x]: https://x.y\n===\n[x]: https://x.y',
    '[x][y]\n\n[y]: /u',
    '[x][]\n\n[x]: /u',
    '[x]: -\n\n[x]',
    '10. \n    - \n',
    '- - \n',
    '1. *\n',
    '-\t\u00a0\n',
    '#',
    '###',
    '#\n\na',
    '- **0** ',
    '<!--c-->\n ',
]

test('reference links and empty leaves keep the text of the value', t => {
    for (const value of LEAF_RANGE_VALUES) {
        const once = textOf(renderPreview(value))
        t.equal(once, value, JSON.stringify(value))
        t.equal(textOf(renderPreview(once)), once, 'read-back is stable')
        t.ok(!/\p{Surrogate}/u.test(once), 'read-back is well-formed UTF-16')
        const joined = renderSegments(value).map(s => s.html).join('')
        t.equal(textOf(joined), value, 'segments keep the text')
    }
})

// -- Plain-text safety net (ADR-027) --

/** Highlighters whose output text is not the code they were given. */
const UNFAITHFUL:Array<[string, (code:string) => string]> = [
    ['drops the code', () => '<span class="x">x</span>'],
    ['adds text', code => code.replace(/&/g, '&amp;')
        .replace(/</g, '&lt;') + ' extra'],
    ['leaves a tag open', code => '<b class="' + code],
    ['turns newlines into br', code => code.replace(/&/g, '&amp;')
        .replace(/</g, '&lt;').replace(/\n/g, '<br>')],
]

const NET_VALUES = [
    'a\n\n```js\nlet x = 1\nlet y = 2\n```\n\nb *c*',
    '> ```js\n> a < b\n> ```\n',
    '- ```js\n  a\n  ```\n\n# d',
    'a\r\n\r\n```js\r\nx\r\n```\r\n',
]

test('a highlighter that changes its code does not change the text', t => {
    for (const [name, highlight] of UNFAITHFUL) {
        useHighlighter({ highlight })
        for (const value of NET_VALUES) {
            const label = `${name}: ${JSON.stringify(value)}`
            t.equal(textOf(renderPreview(value)), value, label)
            const before = value.replace('```js', '```py')
            const incremental = rerenderSegments(
                before, renderSegments(before), value,
            ).map(s => s.html).join('')
            t.equal(textOf(incremental), value, `${label}, incremental`)
        }
        useHighlighter(null)
    }
})

test('the rest of the value keeps its styling', t => {
    useHighlighter({ highlight:() => 'x' })
    const html = renderPreview(NET_VALUES[0])
    t.ok(html.includes('md-em'), 'emphasis after the fence is styled')
    useHighlighter(null)
})

const STYLED_VALUES = [
    '# a\r\n\r\n**b**\r\n\r\n- c\r\n- *d*\r\n',
    '# a\r\rb **c**\r\r> d\r> e\r',
    '> a\r\n> **b**\r\n\r\n```js\r\nx\r\n```\r\n\r\n- [ ] e\r\n',
    '    code\n    more\n\n# b\n\n    c',
    '    a\r\n\r\n    b\r\n\r\n*c*',
    'p\n\n\tcode\n\n**d**',
]

test('CRLF, CR and indented code keep their token styling', t => {
    const highlighter = {
        highlight:(code:string) => code.replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
    }
    for (const installed of [null, highlighter]) {
        useHighlighter(installed)
        for (const value of STYLED_VALUES) {
            const segments = renderSegments(value)
            const label = JSON.stringify(value)
            t.ok(segments.some(s => s.tokens.length), `${label} has tokens`)
            t.ok(!fellBack(segments), `${label} keeps its styling`)
            t.equal(textOf(renderPreview(value)), value, `${label} text`)
        }
        useHighlighter(null)
    }
})

// -- the safety net reads markup in linear work --

/** Characters `String.prototype.indexOf` looks at while `fn` runs. */
function scannedWork (fn:() => void):number {
    const proto = String.prototype
    const real = proto.indexOf
    let scanned = 0
    proto.indexOf = function (this:string, sub:string, from?:number) {
        const at = real.call(this, sub, from)
        const start = Math.max(0, Math.min(this.length, from ?? 0))
        scanned += (at < 0 ? this.length : at + String(sub).length) - start
        return at
    }
    try {
        fn()
    } finally {
        proto.indexOf = real
    }
    return scanned
}

test('text full of escaped markup characters renders in linear work', t => {
    for (const unit of ['<', '&', 'a<', '&<b']) {
        const work = (n:number) => scannedWork(() => {
            renderPreview(unit.repeat(n))
        })
        const small = work(1000)
        const large = work(4000)
        t.ok(large <= 6 * Math.max(small, 1), `${unit}: ${small} -> ${large}`)
        t.equal(textOf(renderPreview(unit.repeat(50))), unit.repeat(50),
            `${unit}: text kept`)
    }
})
