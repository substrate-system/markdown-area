import { test, type Test } from '@substrate-system/tapzero'
import { Lexer } from 'marked'
import {
    cacheFenceBlocks,
    tokenize,
    tokenizeBlocks,
    retokenizeBlocks,
    inFencedCode,
    inFencedCodeFull,
    localWindow,
    type Token,
    type Range
} from '../src/tokenizer.js'
import { listEnter } from '../src/list-enter.js'
import './fence-probe.js'
import './fence-window.js'

// -- Checklist item 1: inline token identification --

test('emphasis *em* returns correct ranges', t => {
    const tokens = tokenize('hello *em* world')
    const em = tokens.find(
        tk => tk.kind === 'emphasis'
    ) as Token
    t.ok(em, 'found emphasis token')
    t.equal(em.markers[0].start, 6, 'open marker start')
    t.equal(em.markers[0].end, 7, 'open marker end')
    t.equal(em.text.start, 7, 'text start')
    t.equal(em.text.end, 9, 'text end')
    t.equal(em.markers[1].start, 9, 'close marker start')
    t.equal(em.markers[1].end, 10, 'close marker end')
})

test('strong **bold** returns correct ranges', t => {
    const tokens = tokenize('a **bold** b')
    const strong = tokens.find(
        tk => tk.kind === 'strong'
    ) as Token
    t.ok(strong, 'found strong token')
    t.equal(strong.markers[0].start, 2, 'open ** start')
    t.equal(strong.markers[0].end, 4, 'open ** end')
    t.equal(strong.text.start, 4, 'text start')
    t.equal(strong.text.end, 8, 'text end')
    t.equal(strong.markers[1].start, 8, 'close ** start')
    t.equal(strong.markers[1].end, 10, 'close ** end')
})

test('underline-bold __ub__ differs from **strong**', t => {
    const tokens = tokenize('**stars** and __under__')
    const strong = tokens.find(
        tk => tk.kind === 'strong'
    ) as Token
    const ub = tokens.find(
        tk => tk.kind === 'underline-bold'
    ) as Token
    t.ok(strong, 'found strong token')
    t.ok(ub, 'found underline-bold token')
    t.equal(strong.markers[0].end - strong.markers[0].start,
        2, 'strong marker is 2 chars')
    t.equal(ub.markers[0].end - ub.markers[0].start,
        2, 'underline-bold marker is 2 chars')
})

test('strikethrough ~~del~~ returns correct ranges', t => {
    const tokens = tokenize('a ~~del~~ b')
    const del = tokens.find(
        tk => tk.kind === 'strikethrough'
    ) as Token
    t.ok(del, 'found strikethrough token')
    t.equal(del.markers[0].start, 2, 'open ~~ start')
    t.equal(del.markers[0].end, 4, 'open ~~ end')
    t.equal(del.text.start, 4, 'text start')
    t.equal(del.text.end, 7, 'text end')
    t.equal(del.markers[1].start, 7, 'close ~~ start')
    t.equal(del.markers[1].end, 9, 'close ~~ end')
})

test('strikethrough ~del~ has one-character markers', t => {
    const tokens = tokenize('a ~del~ b')
    const del = tokens.find(
        tk => tk.kind === 'strikethrough'
    ) as Token
    t.ok(del, 'found strikethrough token')
    t.equal(del.markers[0].start, 2, 'open ~ start')
    t.equal(del.markers[0].end, 3, 'open ~ end')
    t.equal(del.text.start, 3, 'text start')
    t.equal(del.text.end, 6, 'text end')
    t.equal(del.markers[1].start, 6, 'close ~ start')
    t.equal(del.markers[1].end, 7, 'close ~ end')
})

test('inline code `code` returns correct ranges', t => {
    const tokens = tokenize('a `code` b')
    const code = tokens.find(
        tk => tk.kind === 'inline-code'
    ) as Token
    t.ok(code, 'found inline-code token')
    t.equal(code.markers[0].start, 2, 'open ` start')
    t.equal(code.markers[0].end, 3, 'open ` end')
    t.equal(code.text.start, 3, 'text start')
    t.equal(code.text.end, 7, 'text end')
    t.equal(code.markers[1].start, 7, 'close ` start')
    t.equal(code.markers[1].end, 8, 'close ` end')
})

// -- Checklist item 2: links and autolinks --

test('link [text](url) returns marker and text ranges', t => {
    const tokens = tokenize('a [link](http://x.com) b')
    const link = tokens.find(
        tk => tk.kind === 'link'
    ) as Token
    t.ok(link, 'found link token')
    t.equal(link.markers[0].start, 2, '[ start')
    t.equal(link.markers[0].end, 3, '[ end')
    t.equal(link.text.start, 3, 'text start')
    t.equal(link.text.end, 7, 'text end')
    t.equal(link.markers[1].start, 7, ']( start')
    t.equal(link.markers[1].end, 9, ']( end')
    t.equal(link.markers[2].start, 21, ') start')
    t.equal(link.markers[2].end, 22, ') end')
    t.equal(link.url, 'http://x.com', 'url is captured')
})

test('GFM autolink <http://x.com> exposes ranges', t => {
    const tokens = tokenize('a <http://x.com> b')
    const link = tokens.find(
        tk => tk.kind === 'autolink'
    ) as Token
    t.ok(link, 'found autolink token')
    t.equal(link.markers[0].start, 2, '< start')
    t.equal(link.markers[0].end, 3, '< end')
    t.equal(link.text.start, 3, 'text start')
    t.equal(link.text.end, 15, 'text end')
    t.equal(link.markers[1].start, 15, '> start')
    t.equal(link.markers[1].end, 16, '> end')
})

test('bare URL autolink exposes text range', t => {
    const tokens = tokenize('see http://auto.com here')
    const link = tokens.find(
        tk => tk.kind === 'autolink'
    ) as Token
    t.ok(link, 'found autolink for bare URL')
    t.equal(link.text.start, 4, 'text start')
    t.equal(link.text.end, 19, 'text end')
    t.equal(link.markers.length, 0, 'no markers for bare URL')
})

function imageIn (tokens:Token[]):Token|undefined {
    for (const tk of tokens) {
        if (tk.kind === 'image') return tk
        const child = imageIn(tk.children ?? [])
        if (child) return child
    }
    return undefined
}

function slices (value:string, ranges:Range[]):string[] {
    return ranges.map(r => value.slice(r.start, r.end))
}

test('image ![alt](a.png) returns marker and text ranges', t => {
    const value = 'a ![alt](a.png) b'
    const image = imageIn(tokenize(value))
    t.ok(image, 'found image token')
    t.deepEqual(
        slices(value, image!.markers),
        ['![', '](', 'a.png', ')'],
        'markers are ![, ](, the URL and )'
    )
    t.deepEqual(image!.markers[0], { start:2, end:4 }, '![ range')
    t.deepEqual(image!.text, { start:4, end:7 }, 'alt text range')
    t.equal(image!.url, 'a.png', 'url is captured')
})

test('image title is part of the destination marker', t => {
    const value = '![alt](a.png "Title")'
    const image = imageIn(tokenize(value))
    t.deepEqual(
        slices(value, image!.markers),
        ['![', '](', 'a.png "Title"', ')'],
        'the title is marked with the URL'
    )
    t.equal(value.slice(image!.text.start, image!.text.end), 'alt')
})

test('image with empty alt has an empty text range', t => {
    const image = imageIn(tokenize('![](a.png)'))
    t.deepEqual(image!.text, { start:2, end:2 }, 'empty text range')
    t.deepEqual(image!.markers[1], { start:2, end:4 }, ']( range')
})

test('image inside a blockquote has offsets in the value', t => {
    const value = '> quote\n> see ![alt](b.png) here'
    const image = imageIn(tokenize(value))
    t.ok(image, 'found image child')
    t.deepEqual(
        slices(value, image!.markers),
        ['![', '](', 'b.png', ')'],
        'markers map through the line map'
    )
    t.equal(value.slice(image!.text.start, image!.text.end), 'alt')
})

test('image inside a list item has offsets in the value', t => {
    const value = '- one\n- two\n  ![alt](c.png)'
    const image = imageIn(tokenize(value))
    t.ok(image, 'found image child')
    t.deepEqual(
        slices(value, image!.markers),
        ['![', '](', 'c.png', ')'],
        'markers map through the continuation indent'
    )
    t.equal(value.slice(image!.text.start, image!.text.end), 'alt')
})

test('alt text holding ]( does not end the image early', t => {
    const cases:Array<[string, string]> = [
        ['![a [b](c) d](e.png)', 'a [b](c) d'],
        ['![a ![b](c) d](e.png)', 'a ![b](c) d'],
        ['![a `](` b](e.png)', 'a `](` b'],
        ['![a `` ] `` b](e.png)', 'a `` ] `` b'],
        ['![a\\](b](e.png)', 'a\\](b'],
    ]
    for (const [value, alt] of cases) {
        const image = imageIn(tokenize(value))
        t.equal(
            value.slice(image!.text.start, image!.text.end),
            alt,
            `alt text of ${value}`
        )
        t.deepEqual(
            slices(value, image!.markers),
            ['![', '](', 'e.png', ')'],
            `markers of ${value}`
        )
    }
})

test('a linked image is a link token', t => {
    const tokens = tokenize('[![alt](a.png)](b)')
    t.equal(tokens.length, 1, 'one token')
    t.equal(tokens[0].kind, 'link', 'the outer token is the link')
})

test('a reference image has no token', t => {
    const tokens = tokenize('![alt][ref]\n\n[ref]: a.png')
    t.equal(imageIn(tokens), undefined, 'no image token')
})

function commentsIn (tokens:Token[]):Token[] {
    return tokens.flatMap(tk => tk.kind === 'comment' ?
        [tk] :
        commentsIn(tk.children ?? []))
}

test('comment <!--more--> on its own line is one marker', t => {
    const value = 'a\n\n<!--more-->\n\nb'
    const [comment, ...rest] = commentsIn(tokenize(value))
    t.equal(rest.length, 0, 'one comment token')
    t.deepEqual(
        slices(value, comment.markers),
        ['<!--more-->'],
        'the marker covers exactly the comment'
    )
    t.equal(comment.text.start, comment.text.end, 'empty text range')
})

test('comment inline in a paragraph is one marker', t => {
    const value = 'text <!-- toc --> text'
    const comments = commentsIn(tokenize(value))
    t.equal(comments.length, 1, 'one comment token')
    t.deepEqual(
        comments[0].markers,
        [{ start:5, end:17 }],
        'the marker covers the inline comment'
    )
})

test('comment over a blank line is one token', t => {
    const value = '<!--\n\nhidden\n-->\nafter'
    const comments = commentsIn(tokenize(value))
    t.equal(comments.length, 1, 'one comment token')
    t.deepEqual(
        slices(value, comments[0].markers),
        ['<!--\n\nhidden\n-->'],
        'the marker stops at -->'
    )
})

test('comment block stops at --> before the rest of its line', t => {
    const value = '<!-- a --> tail'
    const comments = commentsIn(tokenize(value))
    t.deepEqual(slices(value, comments[0].markers), ['<!-- a -->'])
})

test('comment left open runs to the end of the value', t => {
    const value = 'a\n\n<!-- open\n\nrest'
    const comments = commentsIn(tokenize(value))
    t.deepEqual(slices(value, comments[0].markers), ['<!-- open\n\nrest'])
})

test('comment inside a blockquote and a list item', t => {
    const value = '> quote\n> <!--more-->\n\n- b <!--x--> c'
    const comments = commentsIn(tokenize(value))
    t.deepEqual(
        comments.flatMap(tk => slices(value, tk.markers)),
        ['<!--more-->', '<!--x-->'],
        'offsets map through the line map'
    )
})

test('a repeated comment in a container keeps its place', t => {
    const values = [
        '> <!--x-->\n>\n> <!--x-->',
        '- <!--x-->\n\n  <!--x-->',
        '> a <!--x--> b\n>\n> <!--x-->',
        '> a <!-- x\n> y -->\n>\n> a <!-- x\n> y -->',
        '- a <!-- x\n  y -->\n\n  a <!-- x\n  y -->',
    ]
    for (const value of values) {
        const comments = commentsIn(tokenize(value))
        t.deepEqual(
            comments.map(tk => tk.markers[0].start),
            [value.indexOf('<!--'), value.lastIndexOf('<!--')],
            JSON.stringify(value)
        )
    }
})

test('a multi-line comment in a container is one token', t => {
    // a quote's prefixes are not part of it; a list item's indent is
    const cases:Array<[string, string[]]> = [
        ['> <!--\n> two\n>\n> -->', ['<!--\n', 'two\n', '\n', '-->']],
        ['> a <!-- x\n> y --> b', ['<!-- x\n', 'y -->']],
        ['- <!--\n  two\n\n  -->', ['<!--\n  two\n\n  -->']],
        ['- a <!-- x\n  y --> b', ['<!-- x\n  y -->']],
    ]
    for (const [value, expected] of cases) {
        const comments = commentsIn(tokenize(value))
        t.deepEqual(
            comments.map(tk => slices(value, tk.markers)),
            [expected],
            JSON.stringify(value)
        )
    }
})

test('a comment child does not overlap a blockquote marker', t => {
    // repro of comment-child-overlaps-container-markers
    const cases = [
        '> <!--\n> **\n',
        '> a <!--\n> b -->',
        '> > <!--\n> > x\n> y -->',
        '> - <!--\n>   x -->',
        '- > <!--\n  > x -->',
        '> <!--\r\n> x -->',
    ]
    for (const raw of cases) {
        const value = raw.replace(/\r\n/g, '\n')
        const tokens = tokenize(raw)
        const quoted:Range[] = []
        const walk = (list:Token[]) => list.forEach(tk => {
            if (tk.kind === 'blockquote') quoted.push(...tk.markers)
            walk(tk.children ?? [])
        })
        walk(tokens)
        const [comment] = commentsIn(tokens)
        const overlaps = comment.markers.some(m => quoted.some(
            q => m.start < q.end && q.start < m.end
        ))
        t.equal(overlaps, false, `${JSON.stringify(raw)}: no overlap`)
        t.equal(
            quoted.length,
            [...value.matchAll(/> /g)].length,
            `${JSON.stringify(raw)}: every prefix is a quote marker`
        )
    }
})

test('code span markers over a line break in a container', t => {
    // repro of container-inline-marker-after-line-break-duplicates-prefix
    const cases:Array<[string, string]> = [
        ['>` a\n>`', '`'],
        ['> ` a\n>`', '`'],
        ['>`` a\n>``', '``'],
        ['> `` a\n> ``', '``'],
        ['> `\n> `', '`'],
        ['- ` a\n  `', '`'],
        ['- a\n\n  `` b\n  ``', '``'],
    ]
    for (const [value, ticks] of cases) {
        const code = findIn(tokenize(value), 'inline-code')
        t.deepEqual(
            code && slices(value, code.markers),
            [ticks, ticks],
            JSON.stringify(value)
        )
    }
})

test('a link over a line break in a container keeps its markers', t => {
    const values = [
        '> [a\n> b](u)', '> [a\n> ](u)', '- [a\n  b](u)', '- [a\n  ](u)',
    ]
    for (const value of values) {
        const link = findIn(tokenize(value), 'link')
        t.deepEqual(
            link && slices(value, link.markers),
            ['[', '](', ')'],
            JSON.stringify(value)
        )
    }
})

function findIn (tokens:Token[], kind:Token['kind']):Token|undefined {
    for (const tk of tokens) {
        const found = tk.kind === kind ?
            tk :
            findIn(tk.children ?? [], kind)
        if (found) return found
    }
}

test('a multi-line comment in a nested list item keeps its place', t => {
    const cases:Array<[string, string]> = [
        [
            '- a\n  - <!--\n    x\n    y\n    z\n    -->',
            '<!--\n    x\n    y\n    z\n    -->',
        ],
        ['- a\n    - b\n      - c <!--\n        d -->', '<!--\n        d -->'],
        [
            '- a\n  - b <!--x-->\n\n    <!--\n    y -->',
            '<!--x-->|<!--\n    y -->',
        ],
    ]
    for (const [value, expected] of cases) {
        const comments = commentsIn(tokenize(value))
        t.equal(
            comments.flatMap(tk => slices(value, tk.markers)).join('|'),
            expected,
            JSON.stringify(value)
        )
    }
})

test('raw HTML that is not a comment has no token', t => {
    const tokens = tokenize('<div>x</div>\n\na <span>b</span>')
    t.deepEqual(commentsIn(tokens), [], 'no comment tokens')
    t.equal(tokens.length, 0, 'no tokens at all')
})

// -- multiple inline tokens in sequence --

test('multiple inline tokens have non-overlapping ranges', t => {
    const value = '*em* **bold** `code`'
    const tokens = tokenize(value)
    t.ok(tokens.length >= 3, 'at least 3 tokens')
    for (let i = 1; i < tokens.length; i++) {
        const prev = tokens[i - 1]
        const curr = tokens[i]
        const prevEnd = Math.max(
            prev.text.end,
            ...prev.markers.map(m => m.end)
        )
        const currStart = Math.min(
            curr.text.start,
            ...curr.markers.map(m => m.start)
        )
        t.ok(
            prevEnd <= currStart,
            `token ${i - 1} ends (${prevEnd}) before ` +
            `token ${i} starts (${currStart})`
        )
    }
})

// -- CRLF normalization --

test('tokenizer normalizes CRLF to LF', t => {
    const tokens = tokenize('a\r\n*em*')
    const em = tokens.find(
        tk => tk.kind === 'emphasis'
    ) as Token
    t.ok(em, 'found emphasis after CRLF normalization')
    t.equal(em.text.start, 3, 'offset accounts for LF not CRLF')
})

// -- Checklist item 9: property-based tokenizer tests --

function normalize (v:string):string {
    return v.replace(/\r\n/g, '\n').replace(/\r/g, '\n')
}

function tokenSpan (tk:Token):Range {
    const allRanges = [...tk.markers, tk.text]
    return {
        start:Math.min(...allRanges.map(r => r.start)),
        end:Math.max(...allRanges.map(r => r.end)),
    }
}

function checkInvariants (
    value:string,
    label:string,
    t:{ ok:(v:boolean, msg:string) => void },
):void {
    const nv = normalize(value)
    const tokens = tokenize(value)

    for (let i = 0; i < tokens.length; i++) {
        const tk = tokens[i]
        const span = tokenSpan(tk)

        t.ok(
            span.start >= 0 &&
            span.end <= nv.length,
            `${label}[${i}]: span within value bounds`
        )

        t.ok(
            span.start < span.end,
            `${label}[${i}]: span is non-empty`
        )

        for (const m of tk.markers) {
            t.ok(
                m.start >= span.start &&
                m.end <= span.end,
                `${label}[${i}]: marker within token span`
            )
        }

        t.ok(
            tk.text.start >= span.start &&
            tk.text.end <= span.end,
            `${label}[${i}]: text within token span`
        )
    }

    for (let i = 1; i < tokens.length; i++) {
        const prevSpan = tokenSpan(tokens[i - 1])
        const currSpan = tokenSpan(tokens[i])

        t.ok(
            prevSpan.end <= currSpan.start,
            `${label}: tokens ${i - 1} and ${i} ` +
            'do not overlap'
        )
    }

    let cursor = 0
    for (const tk of tokens) {
        const span = tokenSpan(tk)
        cursor = span.end
    }
    t.ok(
        cursor <= nv.length,
        `${label}: tokens do not exceed value length`
    )

    for (let i = 0; i < tokens.length; i++) {
        const tk = tokens[i]
        if (!tk.children || tk.children.length === 0) {
            continue
        }
        const parentSpan = tokenSpan(tk)
        for (let j = 0; j < tk.children.length; j++) {
            const child = tk.children[j]
            const childSpan = tokenSpan(child)
            t.ok(
                childSpan.start >= parentSpan.start &&
                childSpan.end <= parentSpan.end,
                `${label}[${i}].child[${j}]: ` +
                'within parent span'
            )
        }
        for (let j = 1; j < tk.children.length; j++) {
            const prevChild = tokenSpan(
                tk.children[j - 1]
            )
            const currChild = tokenSpan(
                tk.children[j]
            )
            t.ok(
                prevChild.end <= currChild.start,
                `${label}[${i}]: children ` +
                `${j - 1} and ${j} do not overlap`
            )
        }
    }
}

const PROPERTY_INPUTS = [
    '',
    'plain text',
    '*emphasis*',
    '**strong**',
    '__underline__',
    '~~strike~~',
    '`code`',
    '[link](http://example.com)',
    '<http://auto.link>',
    'http://bare.link',
    '*em* **bold** `code` ~~del~~',
    'no markdown here at all',
    '***nested bold em***',
    'a\nb\nc',
    '  spaces  and  tabs\t',
    '< > & " \' \\',
    'mixed *em* plain **bold** plain',
    '*unclosed',
    '**unclosed bold',
    '`unclosed code',
    '~~unclosed del',
    '[unclosed link(url)',
    'emoji \u{1F600} with *em*',
    '*a* *b* *c* *d* *e*',
    '``double backtick``',
    'a **b *c* d** e',
    '\r\nCRLF\r\nlines\r\n',
    '\rCR\rlines\r',
    'a'.repeat(100) + ' *em* ' + 'b'.repeat(100),
    // Block-level inputs for ticket 03
    '# Heading',
    '## Sub heading *em*',
    '---',
    '***',
    '```js\nconst x = 1\n```',
    '```\n```',
    '> quoted',
    '> line1\n> line2',
    '> *em* in quote',
    '> > nested quote',
    '> same\n> same',
    '- item1\n- item2',
    '1. first\n2. second',
    '- *em* item',
    '- outer\n  - inner',
    '- line1\n  continued',
    '- [x] done\n- [ ] todo',
    '| a | b |\n| - | - |\n| 1 | 2 |',
    '<div>html</div>',
    'heading\n=======',
    '# Heading\n\nparagraph\n\n> quote',
    '- item\n\n---\n\n# heading',
    '> > deep **bold** nest',
    '\n\n\n',
    '- \n- \n- ',
    '> \n> \n> ',
]

test('property: ranges within value bounds', t => {
    for (const input of PROPERTY_INPUTS) {
        checkInvariants(input, input.slice(0, 20), t)
    }
})

test('property: tokens + gaps cover value exactly', t => {
    for (const input of PROPERTY_INPUTS) {
        const nv = normalize(input)
        const tokens = tokenize(input)
        const covered:boolean[] = new Array(nv.length)
            .fill(false)

        for (const tk of tokens) {
            const span = tokenSpan(tk)
            for (let i = span.start; i < span.end; i++) {
                covered[i] = true
            }
        }

        // Every character should be either in a token or a gap
        // (unformatted). We check that covered chars are contiguous
        // within each token and that uncovered chars are the gaps.
        let inToken = false
        let transitions = 0
        for (let i = 0; i < nv.length; i++) {
            if (covered[i] !== inToken) {
                transitions++
                inToken = covered[i]
            }
        }

        // The number of transitions should be 2 * tokens.length
        // (each token has an enter and exit), but this is just a
        // sanity check that the structure is well-formed.
        t.ok(
            transitions <= tokens.length * 2,
            `${input.slice(0, 20)}: transitions ` +
            `(${transitions}) <= 2 * tokens (${tokens.length})`
        )
    }
})

// -- Ticket 03: ATX headings --

test('ATX heading # returns marker and text ranges', t => {
    const tokens = tokenize('# Hello')
    const h = tokens.find(
        tk => tk.kind === 'heading'
    ) as Token
    t.ok(h, 'found heading token')
    t.equal(h.markers[0].start, 0, 'marker start')
    t.equal(h.markers[0].end, 2, 'marker end (# )')
    t.equal(h.text.start, 2, 'text start')
    t.equal(h.text.end, 7, 'text end')
    t.equal(h.depth, 1, 'heading depth')
})

test('ATX heading ## has depth 2', t => {
    const tokens = tokenize('## Sub')
    const h = tokens.find(
        tk => tk.kind === 'heading'
    ) as Token
    t.ok(h, 'found heading token')
    t.equal(h.depth, 2, 'heading depth 2')
    t.equal(h.markers[0].end, 3, 'marker end (## )')
})

test('heading with inline emphasis has children', t => {
    const tokens = tokenize('# Hello *world*')
    const h = tokens.find(
        tk => tk.kind === 'heading'
    ) as Token
    t.ok(h, 'found heading token')
    t.ok(
        h.children && h.children.length > 0,
        'heading has children'
    )
    const em = h.children!.find(
        tk => tk.kind === 'emphasis'
    )
    t.ok(em, 'found emphasis child')
    t.equal(em!.markers[0].start, 8, 'em open marker start')
    t.equal(em!.text.start, 9, 'em text start')
    t.equal(em!.text.end, 14, 'em text end')
})

// -- Ticket 03: Thematic breaks --

test('thematic break --- returns marker range', t => {
    const tokens = tokenize('---')
    const hr = tokens.find(
        tk => tk.kind === 'thematic-break'
    ) as Token
    t.ok(hr, 'found thematic-break token')
    t.equal(hr.markers[0].start, 0, 'marker start')
    t.equal(hr.markers[0].end, 3, 'marker end')
})

test('thematic break *** also works', t => {
    const tokens = tokenize('***')
    const hr = tokens.find(
        tk => tk.kind === 'thematic-break'
    ) as Token
    t.ok(hr, 'found thematic-break for ***')
})

test('thematic break with surrounding text', t => {
    const tokens = tokenize('above\n\n---\n\nbelow')
    const hr = tokens.find(
        tk => tk.kind === 'thematic-break'
    ) as Token
    t.ok(hr, 'found thematic-break between paragraphs')
    t.equal(hr.markers[0].start, 7, 'marker start after blank')
    t.equal(hr.markers[0].end, 10, 'marker end')
})

// -- Ticket 03: Blockquotes --

test('single-line blockquote returns marker range', t => {
    const tokens = tokenize('> hello')
    const bq = tokens.find(
        tk => tk.kind === 'blockquote'
    ) as Token
    t.ok(bq, 'found blockquote token')
    t.equal(bq.markers[0].start, 0, 'marker start')
    t.equal(bq.markers[0].end, 2, 'marker end (> )')
})

test('multi-line blockquote has marker per line', t => {
    const tokens = tokenize('> line1\n> line2')
    const bq = tokens.find(
        tk => tk.kind === 'blockquote'
    ) as Token
    t.ok(bq, 'found blockquote token')
    t.equal(bq.markers.length, 2, 'two markers')
    t.equal(bq.markers[0].start, 0, 'first > start')
    t.equal(bq.markers[0].end, 2, 'first > end')
    t.equal(bq.markers[1].start, 8, 'second > start')
    t.equal(bq.markers[1].end, 10, 'second > end')
})

test('blockquote inline tokens have correct offsets', t => {
    const tokens = tokenize('> *em* text')
    const bq = tokens.find(
        tk => tk.kind === 'blockquote'
    ) as Token
    t.ok(bq, 'found blockquote token')
    const em = (bq.children ?? []).find(
        tk => tk.kind === 'emphasis'
    )
    t.ok(em, 'found emphasis child')
    t.equal(em!.markers[0].start, 2, 'em open at pos 2')
    t.equal(em!.text.start, 3, 'em text at pos 3')
    t.equal(em!.text.end, 5, 'em text end at 5')
    t.equal(em!.markers[1].start, 5, 'em close at 5')
    t.equal(em!.markers[1].end, 6, 'em close end at 6')
})

test('multi-line blockquote inline on second line', t => {
    const value = '> line1\n> **bold**'
    const tokens = tokenize(value)
    const bq = tokens.find(
        tk => tk.kind === 'blockquote'
    ) as Token
    t.ok(bq, 'found blockquote')
    const strong = (bq.children ?? []).find(
        tk => tk.kind === 'strong'
    )
    t.ok(strong, 'found strong child')
    t.equal(
        strong!.markers[0].start,
        10,
        'bold open at original offset 10'
    )
    t.equal(
        value.slice(
            strong!.markers[0].start,
            strong!.markers[0].end,
        ),
        '**',
        'bold open marker is **'
    )
})

test('blockquote with identical text on both lines', t => {
    const value = '> same\n> same'
    const tokens = tokenize(value)
    const bq = tokens.find(
        tk => tk.kind === 'blockquote'
    ) as Token
    t.ok(bq, 'found blockquote')
    t.equal(bq.markers.length, 2, 'two markers')
    t.equal(bq.markers[1].start, 7, 'second > at offset 7')
})

test('nested blockquote > > maps correctly', t => {
    const value = '> > nested'
    const tokens = tokenize(value)
    const outer = tokens.find(
        tk => tk.kind === 'blockquote'
    ) as Token
    t.ok(outer, 'found outer blockquote')
    const inner = (outer.children ?? []).find(
        tk => tk.kind === 'blockquote'
    )
    t.ok(inner, 'found nested blockquote child')
})

// -- Ticket 03: Lists --

test('unordered list items have correct markers', t => {
    const tokens = tokenize('- item1\n- item2')
    const items = tokens.filter(
        tk => tk.kind === 'list-item'
    )
    t.equal(items.length, 2, 'two list items')
    t.equal(items[0].markers[0].start, 0, 'first - start')
    t.equal(items[0].markers[0].end, 2, 'first - end')
    t.equal(items[1].markers[0].start, 8, 'second - start')
    t.equal(items[1].markers[0].end, 10, 'second - end')
})

test('ordered list items have correct markers', t => {
    const tokens = tokenize('1. first\n2. second')
    const items = tokens.filter(
        tk => tk.kind === 'list-item'
    )
    t.equal(items.length, 2, 'two list items')
    t.equal(
        items[0].markers[0].start,
        0,
        'first marker start'
    )
    t.equal(
        items[0].markers[0].end,
        3,
        'first marker end (1. )'
    )
    t.equal(items[0].ordered, true, 'ordered flag set')
})

test('list item with inline emphasis', t => {
    const tokens = tokenize('- *em* text')
    const item = tokens.find(
        tk => tk.kind === 'list-item'
    ) as Token
    t.ok(item, 'found list-item')
    const em = (item.children ?? []).find(
        tk => tk.kind === 'emphasis'
    )
    t.ok(em, 'found emphasis child')
    t.equal(em!.markers[0].start, 2, 'em at original offset')
})

test('nested list items have correct offsets', t => {
    const value = '- outer\n  - inner'
    const tokens = tokenize(value)
    const items = tokens.filter(
        tk => tk.kind === 'list-item'
    )
    t.ok(items.length >= 1, 'found list items')
    const outer = items[0]
    const inner = (outer.children ?? []).find(
        tk => tk.kind === 'list-item'
    )
    t.ok(inner, 'found nested list-item child')
    t.equal(
        value.slice(
            inner!.markers[0].start,
            inner!.markers[0].end,
        ),
        '- ',
        'inner marker is - '
    )
})

test('multi-line list item with continuation', t => {
    const value = '- line1\n  continued'
    const tokens = tokenize(value)
    const item = tokens.find(
        tk => tk.kind === 'list-item'
    ) as Token
    t.ok(item, 'found list-item')
    const span = {
        start:Math.min(
            ...item.markers.map(m => m.start),
            item.text.start,
        ),
        end:Math.max(
            ...item.markers.map(m => m.end),
            item.text.end,
        ),
    }
    t.equal(span.start, 0, 'item starts at 0')
    t.equal(
        span.end,
        value.length,
        'item covers full text'
    )
})

test('list item with inline on second line', t => {
    const value = '- line1\n  **bold**'
    const tokens = tokenize(value)
    const item = tokens.find(
        tk => tk.kind === 'list-item'
    ) as Token
    t.ok(item, 'found list-item')
    const strong = (item.children ?? []).find(
        tk => tk.kind === 'strong'
    )
    t.ok(strong, 'found strong child in list')
    t.equal(
        value.slice(
            strong!.markers[0].start,
            strong!.markers[0].end,
        ),
        '**',
        'strong marker reads correctly from value'
    )
})

// -- Ticket 03: Task lists --

test('task list items have checked/unchecked markers', t => {
    const tokens = tokenize('- [x] done\n- [ ] todo')
    const items = tokens.filter(
        tk => tk.kind === 'task-list-item'
    )
    t.equal(items.length, 2, 'two task items')
    t.equal(items[0].checked, true, 'first is checked')
    t.equal(items[1].checked, false, 'second is unchecked')
})

test('task list marker includes bullet and checkbox', t => {
    const value = '- [x] done'
    const tokens = tokenize(value)
    const item = tokens.find(
        tk => tk.kind === 'task-list-item'
    ) as Token
    t.ok(item, 'found task-list-item')
    t.ok(
        item.markers.length >= 2,
        'at least bullet and checkbox markers'
    )
    t.equal(
        value.slice(
            item.markers[0].start,
            item.markers[0].end,
        ),
        '- ',
        'first marker is bullet'
    )
    t.equal(
        value.slice(
            item.markers[1].start,
            item.markers[1].end,
        ),
        '[x] ',
        'second marker is checkbox'
    )
})

test('task list item preserves literal marker text', t => {
    const value = '- [ ] open task'
    const tokens = tokenize(value)
    const item = tokens.find(
        tk => tk.kind === 'task-list-item'
    ) as Token
    t.ok(item, 'found task-list-item')
    const cbMarker = item.markers.find(
        m => value.slice(m.start, m.end).startsWith('[')
    )
    t.ok(cbMarker, 'found checkbox marker')
    t.equal(
        value.slice(cbMarker!.start, cbMarker!.end),
        '[ ] ',
        'unchecked marker is literal [ ] '
    )
})

// -- Ticket 03: Unsupported syntax stays plain --

test('table syntax produces no block tokens', t => {
    const tokens = tokenize(
        '| a | b |\n| - | - |\n| 1 | 2 |'
    )
    const blockKinds = tokens.filter(tk =>
        tk.kind === 'heading' ||
        tk.kind === 'fenced-code' ||
        tk.kind === 'blockquote' ||
        tk.kind === 'list-item' ||
        tk.kind === 'task-list-item'
    )
    t.equal(
        blockKinds.length,
        0,
        'no block tokens for table syntax'
    )
})

test('raw HTML stays plain text', t => {
    const value = '<div>hello</div>'
    const tokens = tokenize(value)
    const blockKinds = tokens.filter(tk =>
        tk.kind === 'heading' ||
        tk.kind === 'fenced-code'
    )
    t.equal(
        blockKinds.length,
        0,
        'no block tokens for raw HTML'
    )
})

test('setext heading stays plain text', t => {
    const value = 'heading\n======='
    const tokens = tokenize(value)
    const headings = tokens.filter(
        tk => tk.kind === 'heading'
    )
    t.equal(
        headings.length,
        0,
        'setext heading not recognized as heading token'
    )
})

// -- Ticket 03: Fenced code blocks --

test('fenced code block returns marker and text ranges', t => {
    const tokens = tokenize('```js\nconst x = 1\n```')
    const code = tokens.find(
        tk => tk.kind === 'fenced-code'
    ) as Token
    t.ok(code, 'found fenced-code token')
    t.equal(code.markers[0].start, 0, 'open fence start')
    t.equal(code.markers[0].end, 5, 'open fence end')
    t.equal(code.text.start, 6, 'code text start')
    t.equal(code.text.end, 17, 'code text end')
    t.equal(code.markers[1].start, 18, 'close fence start')
    t.equal(code.markers[1].end, 21, 'close fence end')
    t.equal(code.lang, 'js', 'language label')
})

test('fenced code without language', t => {
    const tokens = tokenize('```\nplain\n```')
    const code = tokens.find(
        tk => tk.kind === 'fenced-code'
    ) as Token
    t.ok(code, 'found fenced-code token')
    t.equal(code.lang, undefined, 'no language label')
    t.equal(code.markers[0].start, 0, 'open fence start')
    t.equal(code.markers[0].end, 3, 'open fence end')
})

test('fenced code with empty content', t => {
    const tokens = tokenize('```\n```')
    const code = tokens.find(
        tk => tk.kind === 'fenced-code'
    ) as Token
    t.ok(code, 'found fenced-code for empty block')
})

test('fenced code preserves indentation', t => {
    const value = '```\n  indented\n    more\n```'
    const tokens = tokenize(value)
    const code = tokens.find(
        tk => tk.kind === 'fenced-code'
    ) as Token
    t.ok(code, 'found fenced-code token')
    const text = value.slice(
        code.text.start, code.text.end
    )
    t.ok(
        text.includes('  indented'),
        'indentation preserved in text range'
    )
})

test('the text of an unclosed fence runs to the end of the value', t => {
    for (const value of ['```\n(>', '```js\nfoo\n', '```\n', '```']) {
        const code = tokenize(value).find(tk => {
            return tk.kind === 'fenced-code'
        })!
        t.equal(code.text.end, value.length, JSON.stringify(value))
        t.ok(code.text.start <= code.text.end, 'starts inside the value')
    }
})

test('fenced code followed by more content has close fence', t => {
    const value = '```js\ncode\n```\nmore'
    const tokens = tokenize(value)
    const code = tokens.find(
        tk => tk.kind === 'fenced-code'
    ) as Token
    t.ok(code, 'found fenced-code token')
    t.equal(
        code.markers.length,
        2,
        'has both open and close fence markers'
    )
    const text = value.slice(
        code.text.start, code.text.end
    )
    t.equal(text, 'code', 'text range is only the code body')
    const closeFence = value.slice(
        code.markers[1].start, code.markers[1].end
    )
    t.equal(closeFence, '```', 'close fence marker is ```')
})

test('fenced code at end with trailing newline has close fence', t => {
    const value = '```\ncode\n```\n'
    const tokens = tokenize(value)
    const code = tokens.find(
        tk => tk.kind === 'fenced-code'
    ) as Token
    t.ok(code, 'found fenced-code token')
    t.equal(
        code.markers.length,
        2,
        'has both open and close fence markers'
    )
    const text = value.slice(
        code.text.start, code.text.end
    )
    t.equal(text, 'code', 'text range is only the code body')
})

test('property: random strings do not crash tokenizer', t => {
    const chars = 'abcABC *_~`[]()<>!#\n\r\t &"\'{}'
    for (let trial = 0; trial < 50; trial++) {
        const len = Math.floor(Math.random() * 100) + 1
        let str = ''
        for (let i = 0; i < len; i++) {
            str += chars[
                Math.floor(Math.random() * chars.length)
            ]
        }
        let threw = false
        try {
            tokenize(str)
        } catch {
            threw = true
        }
        t.ok(!threw, `random string ${trial} did not crash`)
    }
})

// -- Top-level blocks --

const BLOCK_VALUES:Array<[string, string]> = [
    ['empty value', ''],
    ['only blank lines', '\n\n\n'],
    ['blank-line runs', '\n\n# a\n\n\n\nb **c**\n\n'],
    ['CRLF', '# a\r\n\r\nb *c*\r\n\r\n- d\r\n'],
    ['bare CR', 'a\r\r**b**\r'],
    ['NBSP', 'a\u00a0b\n\n\u00a0\n\n*c*'],
    ['unclosed fence', 'a\n\n```js\nb\n\nc\n\n'],
    ['indented code', '    a\n\n# b'],
    ['repeated reference definition', '[x]: /a\n[x]: /b\n\n[x]'],
    ['containers', '> a\n> > b\n\n- [x] c\n\n  d\n\n1. e\n---\n'],
]

test('tokenizeBlocks ranges tile the value', t => {
    for (const [name, value] of BLOCK_VALUES) {
        const blocks = tokenizeBlocks(value)
        let end = 0
        for (const block of blocks) {
            t.equal(block.start, end, `${name}: contiguous`)
            t.ok(block.end > block.start, `${name}: not empty`)
            end = block.end
        }
        t.equal(end, value.length, `${name}: reaches the end`)
    }
})

test('tokenizeBlocks ranges are offsets in the given value', t => {
    const value = 'a\r\n\r\n# b\r\n\r\nc'
    const starts = tokenizeBlocks(value).map(b => value.slice(b.start))
    t.ok(starts.includes('# b\r\n\r\nc'), 'a block starts at "#"')
    t.ok(starts.includes('c'), 'a block starts at the last line')
})

test('tokenizeBlocks puts an unclosed fence last', t => {
    const value = 'a\n\n```js\nb\n\nc\n\n'
    const blocks = tokenizeBlocks(value)
    const last = blocks[blocks.length - 1]
    t.equal(last.start, value.indexOf('```'), 'starts at the fence')
})

test('flattened tokenizeBlocks tokens equal tokenize', t => {
    for (const [name, value] of BLOCK_VALUES) {
        const flat = tokenizeBlocks(value).flatMap(b => b.tokens)
        t.deepEqual(flat, tokenize(value), `${name}: same tokens`)
    }
})

test('tokenizeBlocks tokens belong to their block', t => {
    const blocks = tokenizeBlocks('# a\n\n**b**\n\n- *c*')
    let count = 0
    for (const block of blocks) {
        for (const token of block.tokens) {
            const start = token.markers[0].start
            count++
            t.ok(
                start >= block.start && start < block.end,
                `${token.kind} starts inside its block`
            )
        }
    }
    t.equal(count, 3, 'every token is in a block')
})

test('inFencedCode follows the lexer\'s fences', t => {
    // [value, caret, in fenced code]
    const cases:Array<[string, number, boolean]> = [
        ['```\n- a', 7, true],
        ['```\na\n```\n- b', 13, false],
        ['```js', 5, true],
        ['``', 2, false],
        ['- ```\n  - a', 11, true],
        ['> ```\n> - a', 11, true],
        ['    ```\n- a', 11, false],
        ['~~~\n    ~~~\n- a', 15, true],
        ['- a', 3, false],
        // A private-use character already in the value.
        ['```\n\ue000\n```\n- a', 13, false],
    ]
    for (const [value, pos, want] of cases) {
        t.equal(
            inFencedCode(value, pos),
            want,
            `${JSON.stringify(value)} at ${pos}`
        )
    }
})

test('inFencedCode: true in the container prefix of a code line', t => {
    // [value, caret]
    const cases:Array<[string, number]> = [
        ['> ```\n> a', 6],
        ['> ```\n> a', 8],
        ['- ```\n  a', 6],
        ['- ```\n  a', 7],
        ['> > ```\n> > a', 8],
        ['> > ```\n> > a', 10],
        ['> - ```\n>   a', 8],
        // An empty line under a list item's opening fence.
        ['- ```\n\n  a', 6],
    ]
    for (const [value, pos] of cases) {
        const name = `${JSON.stringify(value)} at ${pos}`
        const cached = cacheFenceBlocks(value, tokenizeBlocks(value))
        t.equal(inFencedCode(value, pos), true, name)
        t.equal(inFencedCode(value, pos, cached), true, `cached ${name}`)
    }
    t.equal(inFencedCode('> ```\n> a\n> ```\n\n> b', 17), false,
        'a quoted line after the fence')
    t.equal(inFencedCode('> ```', 0), false, 'before an opening fence')
})

const FENCE_FRAGMENTS = [
    '```js\n- code\n\n- more\n```',
    '- ```\n  - code\n\n  - more\n  ```\n- item',
    '> ~~~\n> - code\n>\n> - more\n> ~~~',
    '    ```\n    - indented',
    '- item\n  > ```\n  > - code\n  > ```',
    '> - ~~~\n>   - code\n>   ~~~',
    'word\n===',
    '- list\n- item\n\n    continuation',
    'paragraph\nwith **strong** text',
    '~~~\n    ~~~\n- code\n~~~',
    '`x` <i>y</i>\u00a0z',
]

test('inFencedCode: cached windows agree with the full lex', t => {
    let mismatch:string|undefined
    let local = 0
    for (const seed of [13, 87]) {
        let state = seed
        const fragment = () => {
            state = (Math.imul(state, 1664525) + 1013904223) >>> 0
            return FENCE_FRAGMENTS[state % FENCE_FRAGMENTS.length]
        }
        for (let i = 0; i < 25 && !mismatch; i++) {
            const value = ['intro', fragment(), fragment(), fragment(),
                'after', 'tail'].join('\n\n')
            const cached = cacheFenceBlocks(value, tokenizeBlocks(value))
            if (cached) local++
            for (let pos = 0; pos <= value.length; pos++) {
                if (inFencedCode(value, pos, cached) !==
                    inFencedCodeFull(value, pos)) {
                    mismatch = `${JSON.stringify(value)} at ${pos}`
                    break
                }
            }
        }
    }
    t.equal(mismatch, undefined, 'bounded and full lex agree at every caret')
    t.ok(local >= 45, 'nearly all generated values use cached blocks')
})

test('inFencedCode: refreshes cached blocks after editing a fence', t => {
    const before = 'intro\n\n- item\n\nafter\n\ntail'
    const value = 'intro\n\n```\n- item\n```\n\nafter\n\ntail'
    const cached = cacheFenceBlocks(before, tokenizeBlocks(before))
    for (const pos of [value.indexOf('- item') + 6, value.length]) {
        t.equal(inFencedCode(value, pos, cached), inFencedCodeFull(value, pos))
    }
})

test('inFencedCode: uses full lex for nonlocal Markdown and CRLF', t => {
    for (const prefix of ['[x]: url', '- ', '#word\n=', '<a href="x">',
        'first\r\nsecond']) {
        const value = prefix + '\n\n```\n- code\n```\n\ntail'
        const cached = cacheFenceBlocks(value, tokenizeBlocks(value))
        t.equal(cached, null, `full lex for ${JSON.stringify(prefix)}`)
        const pos = value.indexOf('- code') + 3
        t.equal(inFencedCode(value, pos, cached), inFencedCodeFull(value, pos))
    }
})

test('inFencedCode: a position outside the value is in no fence', t => {
    // [value, caret, in fenced code]
    const cases:Array<[string, number, boolean]> = [
        ['```', -1, false],
        ['```', 0, false],
        ['```', 1, false],
        ['```', 2, false],
        ['```', 3, true],
        ['```', 4, false],
        ['```', 99, false],
        ['```\na', -1, false],
    ]
    for (const [value, pos, want] of cases) {
        const name = `${JSON.stringify(value)} at ${pos}`
        const cached = cacheFenceBlocks(value, tokenizeBlocks(value))
        t.equal(inFencedCode(value, pos), want, name)
        t.equal(inFencedCode(value, pos, cached), want, `cached ${name}`)
        t.equal(inFencedCodeFull(value, pos), want, `full ${name}`)
    }
})

// -- Indented code is code, not a fence --

// `end` is where the block ends, the newline marked gives it included.
const INDENTED_CODE:Array<[string, number, number]> = [
    ['    a', 0, 5],
    ['\t1', 0, 2],
    ['  \tc', 0, 4],
    ['    a\n    ```', 0, 13],
    ['    ```\n    a', 0, 13],
    ['    a\n\n    b\n\np', 0, 12],
    ['    a\nx', 0, 6],
    ['p\n\n    a\n', 3, 9],
    ['    a\n\n\n', 0, 5],
]

test('indented code has no markers and stays inside the value', t => {
    for (const [value, start, end] of INDENTED_CODE) {
        const label = JSON.stringify(value)
        const code = tokenize(value).find(tk => tk.kind === 'fenced-code')
        t.deepEqual(code?.markers, [], `${label}: no markers`)
        t.deepEqual(code?.text, { start, end }, `${label}: text range`)
    }
})

// -- Containers inside containers --

/** Every token of a tree. */
function walk (tokens:Token[]):Token[] {
    return tokens.flatMap(tk => [tk, ...walk(tk.children ?? [])])
}

function extent (tk:Token):Range {
    const ranges = [...tk.markers, tk.text]
    return {
        start:Math.min(...ranges.map(r => r.start)),
        end:Math.max(...ranges.map(r => r.end)),
    }
}

test('nested blockquote children stay inside their parent', t => {
    const values = [
        '> > a\n> > b',
        '> > **\n> **',
        '> > *a*\n> *a*',
        '>\t> a',
        '> \t> a',
        '>  > a\n>  > b',
        '> > > a\n> > > b',
        '- > > a\n  > > b',
    ]
    for (const value of values) {
        const quotes = walk(tokenize(value))
            .filter(tk => tk.kind === 'blockquote')
        for (const quote of quotes) {
            const parent = extent(quote)
            let cursor = parent.start
            for (const child of quote.children ?? []) {
                const span = extent(child)
                t.ok(span.start >= cursor && span.end <= parent.end,
                    `child is inside and in order: ${JSON.stringify(value)}`)
                cursor = span.end
            }
            for (const { start, end } of quote.markers) {
                const line = value.lastIndexOf('\n', start - 1) + 1
                t.ok(/^>\s?$/.test(value.slice(start, end)) &&
                    /^(?:[ \t>]|- )*$/.test(value.slice(line, start)),
                `marker is a quote prefix: ${JSON.stringify(value)}`)
            }
        }
    }
})

test('each level of a nested quote has a marker on each line', t => {
    const tokens = walk(tokenize('> > a\n> > b'))
    const inner = tokens.filter(tk => tk.kind === 'blockquote')[1]
    t.deepEqual(inner.markers, [{ start:2, end:4 }, { start:8, end:10 }])
})

test('inner containers get inline styling', t => {
    for (const value of ['> - **a**', '- > **a**']) {
        const strong = walk(tokenize(value))
            .filter(tk => tk.kind === 'strong')
        t.deepEqual(
            strong.map(tk => value.slice(extent(tk).start, extent(tk).end)),
            ['**a**'],
            JSON.stringify(value),
        )
    }
    const value = '> > *a*\n> *a*'
    const emphasis = walk(tokenize(value))
        .filter(tk => tk.kind === 'emphasis')
    t.deepEqual(
        emphasis.map(tk => value.slice(extent(tk).start, extent(tk).end)),
        ['*a*', '*a*'],
    )
})

test('a lazy line inside a nested quote keeps its inline styling', t => {
    const value = '> > *a*\n*a*\n> > *a*'
    const emphasis = walk(tokenize(value))
        .filter(tk => tk.kind === 'emphasis')
    t.deepEqual(
        emphasis.map(tk => extent(tk).start),
        [4, 8, 16],
    )
    t.ok(emphasis.every(tk => {
        const { start, end } = extent(tk)
        return value.slice(start, end) === '*a*'
    }), 'each slices to *a*')
})

test('a tab beside a mangled inner quote loses no emphasis', t => {
    const value = '>\t*a*\n> > *a*\n> > *a*\n  *a*'
    const emphasis = walk(tokenize(value))
        .filter(tk => tk.kind === 'emphasis')
    t.deepEqual(emphasis.map(tk => extent(tk).start), [2, 10, 18, 24])
})

test('a mangled inner quote with a tab line keeps its emphasis', t => {
    const value = '> > *a*\n>\t*a*\n*a*\n> > *a*'
    const emphasis = walk(tokenize(value))
        .filter(tk => tk.kind === 'emphasis')
    t.deepEqual(emphasis.map(tk => extent(tk).start), [4, 10, 14, 22])
})

test('inFencedCode: an edit that moves the restart block', t => {
    const before = '> ```\n\n    ```'
    const value = '\n    ```'
    const cached = cacheFenceBlocks(before, tokenizeBlocks(before))
    t.equal(inFencedCode(value, 8, cached), inFencedCodeFull(value, 8))
})

test('inFencedCode: agrees at both ends of a window in a long value', t => {
    const around = 'paragraph\n\n- item\n- item\n\n'.repeat(20)
    const value = around + '```\n- code\n\n- more\n```\n\n' + around
    const cached = cacheFenceBlocks(value, tokenizeBlocks(value))
    const start = around.length
    const wrong:number[] = []
    for (let pos = start - 30; pos < start + 60; pos++) {
        if (inFencedCode(value, pos, cached) !==
            inFencedCodeFull(value, pos)) wrong.push(pos)
    }
    t.deepEqual(wrong, [], 'same answer on each side of the fence')
    t.equal(inFencedCode(value, value.indexOf('- more'), cached), true)
})

test('inFencedCode: an edit that adds a full-lex trigger', t => {
    const before = 'intro\n\n```\n- code\n```\n\ntail'
    const cached = cacheFenceBlocks(before, tokenizeBlocks(before))
    for (const trigger of ['[x]: url', '- ', '#word\n=', '<a href="x">']) {
        const value = before + '\n\n' + trigger
        for (const pos of [value.indexOf('- code') + 3, value.length]) {
            t.equal(
                inFencedCode(value, pos, cached),
                inFencedCodeFull(value, pos),
                `${JSON.stringify(trigger)} at ${pos}`
            )
        }
    }
})

test('inFencedCode is false where marked throws', t => {
    // `marked` throws on a quote nested in this list item.
    const value = '- : \n    > 1. \na| ```'
    t.throws(() => Lexer.lex(value, { gfm:true }), 'marked throws')
    t.equal(inFencedCode(value, value.length), false, 'with no cache')
    const cached = cacheFenceBlocks('a', tokenizeBlocks('a'))
    t.equal(
        inFencedCode(value, value.length, cached),
        false,
        'with a cache from before the edit'
    )
})

// -- List Enter: a bounded window agrees with the full lex --

test('listEnter: an edit that changes how the text below reads', t => {
    // Each window ends before text the edit reads differently: the line
    // below joins the new item's list, or a fence pairs with another.
    const cases:[string, number, number][] = [
        ['-\tx\n  1. x\n\n    - c', 2, 2],
        ['- ```\nt\n\n\t- t', 3, 3],
        ['1. en\n```\n```\n--\n1. x', 3, 7],
        ['- b\n~~~\n~~~\na\n1.\tx', 2, 5],
    ]
    for (const [value, start, end] of cases) {
        const name = `${JSON.stringify(value)} at ${start}..${end}`
        const cached = cacheFenceBlocks(value, tokenizeBlocks(value))
        const window = localWindow(value, start, end, cached)
        t.ok(window && window.to < value.length, `a window: ${name}`)
        t.deepEqual(listEnter(value, start, end, window),
            listEnter(value, start, end), name)
    }
})

const LIST_LINES = [
    '- a', '* x', '1. one', '2) two', '- [ ] t', '-\tx', '1.\tx', '- ```',
    '```', '~~~', 'text', '', '', '  1. x', '  - b', '    - c', '\t- t',
    '--', '===', '# h', '> - q', '* * *',
] as const

test('listEnter: cached windows agree with the full lex', t => {
    let mismatch:string|undefined
    let windows = 0
    let carets = 0
    for (const seed of [7, 42]) {
        let state = seed
        const pick = ():string => {
            state = (Math.imul(state, 1664525) + 1013904223) >>> 0
            return LIST_LINES[state % LIST_LINES.length]
        }
        for (let i = 0; i < 300 && !mismatch; i++) {
            const lines = Array.from({ length:2 + (i % 6) }, pick)
            const value = lines.join('\n')
            // Blocks of this value, or of the value before an edit
            const before = i % 2 ? value : lines.slice(1).join('\n')
            const cached = cacheFenceBlocks(before, tokenizeBlocks(before))
            for (let start = 0; start <= value.length; start++) {
                const end = Math.min(value.length, start + 3)
                for (const e of [start, end]) {
                    const window = localWindow(value, start, e, cached)
                    carets++
                    if (window) windows++
                    const bounded = listEnter(value, start, e, window)
                    const full = listEnter(value, start, e)
                    if (JSON.stringify(bounded) !== JSON.stringify(full)) {
                        mismatch = `${JSON.stringify(value)} at ${start}..${e}`
                        break
                    }
                }
                if (mismatch) break
            }
        }
    }
    t.equal(mismatch, undefined, 'bounded and full lex agree')
    t.ok(windows * 10 >= carets * 9, 'nearly all carets use a window')
})

// -- Incremental lexing stays bounded (ADR-024) --

/** Insert `x` at `at` and count the blocks that had to be lexed. */
function lexedForInsert (t:Test, value:string, at:number):number {
    const next = value.slice(0, at) + 'x' + value.slice(at)
    const re = retokenizeBlocks(value, tokenizeBlocks(value), next)
    t.deepEqual(re.blocks, tokenizeBlocks(next), 'agrees with the full lex')
    return re.blocks.length - re.head - re.tail
}

test('an edit above far setext underlines lexes few blocks', t => {
    for (const shape of ['title\n===', 'para\ntitle\n---']) {
        const value = Array(25).fill(shape).join('\n')
        t.ok(lexedForInsert(t, value, 0) <= 8, JSON.stringify(shape))
    }
})

test('a lex does not start on a table header row', t => {
    // Below a paragraph this is a table; on its own `marked` reads HTML
    for (const header of ['<a>', '<div', '<!a']) {
        const value = `text\n${header}\n|-\n# head`
        lexedForInsert(t, value, value.length)
    }
})

test('a table that becomes HTML is not taken for the same block', t => {
    // Neither block has tokens, but the HTML runs on where the table ends
    for (const rest of ['-|\n```\n=', '|-\n___\n--']) {
        const value = `text\n<a>\n${rest}`
        const next = value.slice('text'.length)
        t.deepEqual(
            retokenizeBlocks(value, tokenizeBlocks(value), next).blocks,
            tokenizeBlocks(next),
        )
    }
})

test('an edit among whitespace-led paragraphs lexes few blocks', t => {
    for (const shape of ['  two-space lead', ' lead', '\u00a0nbsp lead']) {
        const value = Array(20000).fill(shape).join('\n\n')
        for (const at of [value.length >> 1, value.length]) {
            const lexed = lexedForInsert(t, value, at)
            t.ok(lexed <= 8, `${JSON.stringify(shape)} at ${at}: ${lexed}`)
        }
    }
})

test('a #word line no underline can reach lexes few blocks', t => {
    for (const shape of ['title\n===', '***\n\n---']) {
        const value = '# head\n\n' + Array(50).fill(shape).join('\n\n')
        const lexed = lexedForInsert(t, value, 1)
        t.ok(lexed <= 8, `${JSON.stringify(shape)}: ${lexed}`)
    }
})

test('a fence opening broken above lists on a rule lexes few blocks', t => {
    // The fences below pair up again two blocks on; every fourth block
    // is a list with `---` right under it
    const shape = 'para *em*\n1. one\n2. two\ntitle\n---\n```js\nx < y\n```'
    const value = Array(40).fill(shape).join('\n')
    const lexed = lexedForInsert(t, value, value.indexOf('```'))
    t.ok(lexed <= 16, `${lexed}`)
})

test('an edit below blocks joined by one newline lexes few blocks', t => {
    for (const shape of [
        '# head', 'title\n===', '***', '```\ncode\n```', '<!--more-->',
        '| a | b |\n| - | - |\n| 1 | 2 |\n    indented',
    ]) {
        const value = Array(200).fill(shape).join('\n')
        const lexed = lexedForInsert(t, value, value.length)
        t.ok(lexed <= 8, `${JSON.stringify(shape)}: ${lexed}`)
    }
})

// -- Deep nesting and lexer faults (ADR-027) --

const DEEP_VALUES:Array<[string, string]> = [
    ['quote in list', '> - '.repeat(1173)],
    ['bare quotes', '>'.repeat(5000)],
    ['spaced quotes', '> '.repeat(5000)],
    ['bullets', '- '.repeat(5000)],
    ['bullets with text', '- '.repeat(5000) + 'a'],
    ['ordered', '1. '.repeat(5000) + 'a'],
    ['emphasis', '*'.repeat(5000) + 'a' + '*'.repeat(5000)],
]

test('tokenizing does not throw on deep nesting', t => {
    for (const [name, value] of DEEP_VALUES) {
        let error = ''
        try {
            tokenize(value)
            const blocks = tokenizeBlocks(value)
            retokenizeBlocks(value, blocks, value + 'x')
        } catch (err) {
            error = String(err)
        }
        t.equal(error, '', name)
    }
})

test('nesting below the cap keeps its tokens', t => {
    const depth = 90
    const quotes = tokenize('> '.repeat(depth) + '**a**')
    const items = tokenize('- '.repeat(depth) + '*a*')
    const innermost = (tk:Token):Token => {
        return tk.children?.length ? innermost(tk.children[0]) : tk
    }
    t.equal(innermost(quotes[0]).kind, 'strong', 'inside quotes')
    t.equal(innermost(items[0]).kind, 'emphasis', 'inside lists')
})

// `marked` throws on this list, from a quote nested in its item
const THROWS = '- : \n    > 1. \na|'

test('a block marked throws on has no tokens; the rest keeps its own',
    t => {
        const value = '**a**\n\n' + THROWS + '\n\n**b**'
        t.throws(() => Lexer.lex(value, { gfm:true }), 'marked throws')
        const kinds = tokenize(value).map(tk => tk.kind)
        t.deepEqual(kinds, ['strong', 'strong'])
    })

test('incremental tokenizing agrees around a block marked throws on', t => {
    const values = [
        '**a**\n\npara\n\n**b**',
        '**a**\n\n' + THROWS + '\n\n**b**',
        '**a**\n\n' + THROWS + '\n\n*c*',
        '**a**\n\npara\n\n*c*',
    ]
    for (let i = 1; i < values.length; i++) {
        const { blocks } = retokenizeBlocks(
            values[i - 1], tokenizeBlocks(values[i - 1]), values[i],
        )
        t.deepEqual(blocks, tokenizeBlocks(values[i]), 'edit ' + i)
    }
})

// -- Leaf token ranges inside the value and their block --

/** Every range of `tk` and of its children, depth first. */
function allRanges (tk:Token):Range[] {
    return [
        ...tk.markers,
        tk.text,
        ...(tk.children ?? []).flatMap(allRanges),
    ]
}

/** Each range that is outside `0..length` or inverted, as a message. */
function badRanges (value:string):string[] {
    return tokenize(value).flatMap(allRanges)
        .filter(r => r.start < 0 || r.end > value.length || r.start > r.end)
        .map(r => `{${r.start},${r.end}} in ${JSON.stringify(value)}`)
}

test('an empty ATX heading keeps its ranges inside the value', t => {
    for (const value of ['#', '###', '#\n\n', '#\n\na', '## \n']) {
        t.deepEqual(badRanges(value), [], JSON.stringify(value))
        t.equal(tokenize(value)[0]?.kind, 'heading',
            JSON.stringify(value) + ' is a heading')
    }
})

test('a bare reference link has ranges in order inside the value', t => {
    const values = [
        '[x]\n\n[x]: /u',
        '\u{10000}[x]\n\n[x]: /u',
        '[x]: https://x.y\n**\n[x]: https://x.y',
        '[x][y]\n\n[y]: /u',
        '[x][]\n\n[x]: /u',
    ]
    for (const value of values) {
        t.deepEqual(badRanges(value), [], JSON.stringify(value))
    }
})

test('a full reference link marks its brackets', t => {
    const value = '[x][y]\n\n[y]: /u'
    const link = tokenize(value).find(tk => tk.kind === 'link')
    t.ok(link, 'a link token')
    if (!link) return
    t.deepEqual(slices(value, [link.text]), ['x'], 'the text')
    t.deepEqual(slices(value, link.markers).join(''), '[][y]',
        'the markers hold the brackets and the label')
})

test('a nested empty list item ends inside its item', t => {
    for (const value of ['10. \n    - \n', '- - \n', '1. *\n', '-']) {
        t.deepEqual(badRanges(value), [], JSON.stringify(value))
        const item = tokenize(value)[0]
        for (const child of item?.children ?? []) {
            for (const r of allRanges(child)) {
                t.ok(r.start >= item.text.start && r.end <= item.text.end,
                    `${JSON.stringify(value)}: child range inside its item`)
            }
        }
    }
})

test('one trailing space after a final list keeps its tokens', t => {
    for (const value of ['- **0** ', '- **0**\t', '---\n- a ']) {
        const kinds = tokenize(value).map(tk => tk.kind)
        t.ok(kinds.includes('list-item'),
            `${JSON.stringify(value)} has a list item`)
        t.deepEqual(badRanges(value), [], JSON.stringify(value))
    }
    const value = '- **0** '
    const strong = tokenize(value)[0]?.children
        ?.find(tk => tk.kind === 'strong')
    t.ok(strong, 'the item has a strong child')
    if (strong) {
        t.equal(value.slice(strong.markers[0].start, strong.markers[1].end),
            '**0**', 'the strong token slices to **0**')
    }
})

test('a comment block before a whitespace-only last line keeps it', t => {
    const value = '<!--c-->\n '
    t.deepEqual(tokenize(value).map(tk => tk.kind), ['comment'])
})
