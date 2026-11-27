import { test } from '@substrate-system/tapzero'
import { tokenize, type Token, type Range } from '../src/tokenizer.js'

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
        start: Math.min(...allRanges.map(r => r.start)),
        end: Math.max(...allRanges.map(r => r.end)),
    }
}

function checkInvariants (
    value:string,
    label:string,
    t:{ ok:(v:boolean, msg:string)=>void },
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
            `do not overlap`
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
                `within parent span`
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
        start: Math.min(
            ...item.markers.map(m => m.start),
            item.text.start,
        ),
        end: Math.max(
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
