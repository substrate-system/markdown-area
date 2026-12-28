import { test, type Test } from '@substrate-system/tapzero'
import { Lexer } from 'marked'
import { activeFormats } from '../src/active-formats.js'
import {
    formatFor,
    insertPending,
    type FormatCommand,
    type InlineCommand,
} from '../src/format.js'
import { cacheFenceBlocks, tokenizeBlocks } from '../src/tokenizer.js'

/**
 * The formats of a value whose selection is drawn as `|`: one is a bare
 * caret, two are the ends.
 */
function formatsOf (drawn:string):string[] {
    const [before, selected, after] = drawn.split('|')
    if (after === undefined) {
        return activeFormats(before + selected, before.length, before.length)
    }
    const end = before.length + selected.length
    return activeFormats(before + selected + after, before.length, end)
}

function lists (t:Test, drawn:string, expected:string[]):void {
    t.deepEqual(formatsOf(drawn), expected, JSON.stringify(drawn))
}

/**
 * What a command makes of a drawn value, drawn the same way. A caret is
 * one `|`.
 */
function run (command:FormatCommand, drawn:string):string {
    const [before, selected, after] = drawn.split('|')
    const start = before.length
    const end = after === undefined ? start : start + selected.length
    const value = before + selected + (after ?? '')
    const result = formatFor(command)!(value, start, end)
    const { selStart, selEnd } = result
    return result.value.slice(0, selStart) + '|' +
        (selStart === selEnd ?
            '' :
            result.value.slice(selStart, selEnd) + '|') +
        result.value.slice(selEnd)
}

function gives (
    t:Test,
    command:FormatCommand,
    drawn:string,
    expected:string,
):void {
    t.equal(run(command, drawn), expected,
        `${command} on ${JSON.stringify(drawn)}`)
}

// -- A bare caret --

test('a caret inside a run lists its command', t => {
    const runs:[string, string][] = [
        ['**a**', 'bold'],
        ['*a*', 'italic'],
        ['_a_', 'italic'],
        ['__a__', 'underline'],
        ['`a`', 'code'],
    ]
    for (const [run, command] of runs) {
        const value = `x ${run} y`
        const first = 2
        const last = first + run.length
        for (let pos = 0; pos <= value.length; pos++) {
            t.deepEqual(
                activeFormats(value, pos, pos),
                pos > first && pos < last ? [command] : [],
                `${value} at ${pos}`
            )
        }
    }
})

test('nested formats all count', t => {
    lists(t, '**a *b|b* c**', ['bold', 'italic'])
    lists(t, '**a| *b* c**', ['bold'])
    lists(t, '***x|x***', ['bold', 'italic'])
    lists(t, '*a __b|b__*', ['italic', 'underline'])
    lists(t, '[t **b|b**](u)', ['bold', 'link'])
    lists(t, '[t **b|b**][r]\n\n[r]: u', ['bold', 'link'])
    lists(t, '~~a *b|b*~~', ['italic'])
    lists(t, '# **a *b|b***', ['bold', 'italic', 'heading'])
    lists(t, '**a `b|b` c**', ['bold', 'code'])
})

test('nested formats count in containers, over line breaks too', t => {
    const inner = (drawn:string) => formatsOf(drawn)
        .filter(name => name === 'bold' || name === 'italic')
    t.deepEqual(inner('> **a *b|b* c**'), ['bold', 'italic'], 'quote')
    t.deepEqual(inner('- **a *b|b* c**'), ['bold', 'italic'], 'item')
    t.deepEqual(inner('> - *x* **a\n>   b *c|c***'), ['bold', 'italic'],
        'a later line of a quoted item')
    t.deepEqual(inner('> - *x* **a\n>   b| *cc***'), ['bold'],
        'before the inner run there')
})

test('a repeated inner run is not taken for an earlier copy', t => {
    lists(t, '*b* **a *b|b* c**', ['bold', 'italic'])
    lists(t, '**a *b* c|c *b* d**', ['bold'])
    lists(t, '**a *b* c *b|b***', ['bold', 'italic'])
})

test('a run after an image in a link counts', t => {
    lists(t, '[![x](y) **b|b**](u)', ['bold', 'link'])
})

test('a caret in an empty pair lists its command', t => {
    lists(t, 'a **|** b', ['bold'])
    lists(t, 'a *|* b', ['italic'])
    lists(t, 'a __|__ b', ['underline'])
    lists(t, 'a `|` b', ['code'])
    lists(t, '**|**', ['bold'])
    lists(t, '__|__', ['underline'])
    lists(t, '***|***', ['bold', 'italic'])
    lists(t, '**a *|* b**', ['bold', 'italic'])
    lists(t, '**`|`**', ['bold', 'code'])
    lists(t, '**__|__**', ['bold', 'underline'])
    t.ok(formatsOf('- **|**').includes('bold'), 'in a list item')
})

test('markers around a caret that are no empty pair list nothing', t => {
    lists(t, 'a |**** b', [])
    lists(t, 'a \\*|* b', [])
    lists(t, '**a**|** b', [])
    lists(t, '**|**a**', [])
    // In the middle of the marker that opens a run.
    lists(t, 'a `|` b `` c', ['code'])
    lists(t, '*|*a**', ['bold'])
    lists(t, '```\n**|**\n```', ['code'])
    lists(t, 'x\n\n    **|**', [])
    lists(t, '<!-- **|** -->', [])
    lists(t, '[a](**|**)', ['link'])
})

// -- A selection --

test('a selection inside runs of a kind lists the command', t => {
    const runs:[string, string][] = [
        ['**aa bb**', 'bold'],
        ['*aa bb*', 'italic'],
        ['_aa bb_', 'italic'],
        ['__aa bb__', 'underline'],
        ['`aa bb`', 'code'],
    ]
    for (const [run, command] of runs) {
        lists(t, `x |${run}| y`, [command])
        lists(t, `x| ${run} |y`, [command])
        lists(t, `x ${run.replace('aa', '|aa|')} y`, [command])
        lists(t, `x |${run} ${run}| y`, [command])
        lists(t, `|x ${run}| y`, [])
        lists(t, `x |${run} y|`, [])
    }
    lists(t, '|**a**\n**b**|', ['bold'])
    lists(t, '|**a**\n\n**b**|', ['bold'])
    lists(t, '**a|a** **b|b**', ['bold'])
    lists(t, '|**a** b|', [])
    lists(t, '|**a** b **c**|', [])
    lists(t, '|**a** *b*|', [])
})

test('nested runs and their outer run join under a selection', t => {
    lists(t, '|**a *b* c**|', ['bold'])
    lists(t, '**a |*b*| c**', ['bold', 'italic'])
    lists(t, '*a* |***b***| c', ['bold', 'italic'])
})

test('a selection of only whitespace needs one run around it', t => {
    lists(t, '**a| |b**', ['bold'])
    lists(t, '**a|\n|b**', ['bold'])
    lists(t, '**a**| |**b**', [])
    lists(t, 'a| |b', [])
})

test('code is not listed for a selection over a line break', t => {
    // The command then acts on whole lines, with fences.
    lists(t, '|`a`\n`b`|', [])
    lists(t, '`a|\n|b`', [])
})

test('inside code the other inline commands are not listed', t => {
    lists(t, '`a **b|b** c`', ['code'])
    lists(t, '`a |**b**| c`', ['code'])
    lists(t, '```\n**b|b**\n```', ['code'])
    lists(t, '```\n|**b**|\n```', ['code'])
    lists(t, '    **b|b**', [])
})

test('a run that fills another counts when both are selected', t => {
    lists(t, '|***x***|', ['bold', 'italic'])
    lists(t, '|**__x__**|', ['bold', 'underline'])
    lists(t, '|~~*__`x`__*~~|', ['italic', 'underline', 'code'])
    lists(t, '|**x *y***|', ['bold'])
    // The caret still has to be past the run's own first character.
    lists(t, '*|**x***', ['italic'])
})

// -- Code in a fenced block --

test('code is listed inside the code of a closed fenced block', t => {
    const inCode = [
        '```\na|b\n```',
        '```js\na|b\n```',
        '~~~\n|ab\n~~~',
        '```\nab|\n```',
        '```\n|\n```',
        'x\n\n```\na\n|\nb\n```\n\ny',
        '```\na |b| c\n```',
        '```\na|b\nc|d\n```',
        '```\n|a\nb|\n```',
        // The newline that ends the code
        '```\na\n|b\n|```',
        // The whole block, with the newline after it or without
        '|```\na\n```|',
        'x\n|```js\na\n```\n|y',
        '|```\n```|',
    ]
    for (const drawn of inCode) lists(t, drawn, ['code'])
})

test('code is not listed where the block cannot be unfenced', t => {
    const others:[string, string[]][] = [
        ['    a|b', []],
        ['    |a\n    b|', []],
        ['```\na|b', []],
        ['```\n|a\nb|\n', []],
        ['> ```\n> a|b\n> ```', ['quote']],
        ['> ```\n> |a|b\n> ```', ['quote']],
        ['|> ```\n> a\n> ```|', ['quote']],
        ['- ```\n  a|b\n  ```', []],
        ['- a\n\n  ```\n  |a|b\n  ```', []],
        ['- a\n|  ```\n  x\n  ```|', []],
    ]
    for (const [drawn, expected] of others) lists(t, drawn, expected)
})

test('code is not listed on or over the end of a fenced block', t => {
    const outside = [
        '``|`\na\n```',
        '```|\na\n```',
        '```\na\n|```',
        '```\na\n```|',
        '```\n|```',
        '```\na\n```\n|',
        '|```|\na\n```',
        '|```\na|\nb\n```',
        '```\na\n|b\n```|',
        'x\n|\n```\na|\n```',
        '```\na|\n```\nx|',
        'x|\n```\na\n```|',
        // Between two blocks, with a fence above and below
        '```\na\n```\nx|y\n```\nb\n```',
        '```\na\n```\n|x\ny|\n```\nb\n```',
    ]
    for (const drawn of outside) lists(t, drawn, [])
})

test('code at a caret in the code of a fenced block unfences it', t => {
    const cases:[string, string][] = [
        ['x\n```js\none\nt|wo\n```\ny', 'x\none\nt|wo\ny'],
        ['```\n|ab\n```', '|ab'],
        ['```\nab|\n```', 'ab|'],
        ['```\na\n|\nb\n```', 'a\n|\nb'],
        ['```\n|\n```', '|'],
        ['```\n`|`\n```', '`|`'],
        ['```\na\n```\n\n~~~\nb|\n~~~', '```\na\n```\n\nb|'],
    ]
    for (const [drawn, expected] of cases) gives(t, 'code', drawn, expected)
    // At a bare caret it is pending.
    for (const drawn of [
        '    a|b',
        '```\na|b',
        '> ```\n> a|b\n> ```',
        '- ```\n  a|b\n  ```',
    ]) {
        t.deepEqual(pendingAfter(['code'], drawn),
            { drawn, pending:['code'] }, JSON.stringify(drawn))
    }
})

test('code on part of the code of a fenced block unfences it all', t => {
    const cases:[string, string][] = [
        ['```\na |b| c\n```', 'a |b| c'],
        ['```\nab\nc|d\ne|f\ngh\n```', 'ab\nc|d\ne|f\ngh'],
        ['```\no|ne\ntw|o\n```', 'o|ne\ntw|o'],
        ['```\na\n|b\n|c\n```\nx', 'a\n|b\n|c\nx'],
    ]
    for (const [drawn, expected] of cases) gives(t, 'code', drawn, expected)
})

test('code over an end of a fenced block changes nothing', t => {
    for (const drawn of [
        '|```\na|\nb\n```',
        '```\na\n|b\n```|',
        'x\n|\n```\na|\n```',
        '```\na|\n```\nx|',
        '```|\n|a\n```',
    ]) gives(t, 'code', drawn, drawn)
})

test('code in a block it cannot unfence acts as in other text', t => {
    const cases:[string, string][] = [
        ['    a |b| c', '    a `|b|` c'],
        ['    |a\n    b|', '```\n|    a\n    b|\n```'],
        ['```\n|a\nb|', '```\n|a\nb|'],
        ['> ```\n> |a\n> b|\n> ```', '> ```\n> |a\n> b|\n> ```'],
        // Whole lines of a block in a list item
        ['- a\n|  ```\n  x\n  ```|', '- a\n|  x|'],
        ['- a\n  ```\n  |x\n|  ```', '- a\n|  x|'],
    ]
    for (const [drawn, expected] of cases) gives(t, 'code', drawn, expected)
})

test('code is listed after it fences lines, and gives them back', t => {
    for (const drawn of [
        '|one\ntwo|',
        'a\n|one\n|two',
        '|one\n\ntwo\n|',
        '|x\n```\ny|',
        '|```\na\n```\nb|',
        '|> a\n> b|',
    ]) {
        const fenced = run('code', drawn)
        t.ok(!formatsOf(drawn).includes('code'), 'not listed before')
        t.ok(formatsOf(fenced).includes('code'), 'listed after')
        gives(t, 'code', fenced, drawn)
    }
})

// -- The line commands --

test('a line command is listed when every touched line has it', t => {
    const marked:[string, (n:number) => string][] = [
        ['heading', () => '### '],
        ['quote', () => '> '],
        ['unordered-list', () => '- '],
        ['ordered-list', n => `${n}. `],
        ['task-list', () => '- [ ] '],
    ]
    for (const [command, marker] of marked) {
        const one = marker(1) + 'aa'
        const two = marker(2) + 'bb'
        lists(t, one + '|', [command])
        lists(t, `|${one}`, [command])
        lists(t, `|${one}\n${two}|`, [command])
        lists(t, `${one.slice(0, -1)}|a\nb|b`, [])
        lists(t, `|aa\n${two}|`, [])
        // The line that the selection only reaches is not touched.
        lists(t, `|${one}\n|bb`, [command])
        lists(t, `|aa\n|${two}`, [])
    }
})

test('blank lines do not count against the commands that skip them', t => {
    lists(t, '|### a\n\n### b|', ['heading'])
    lists(t, '|- a\n\n- b|', ['unordered-list'])
    lists(t, '|1. a\n  \n2. b|', ['ordered-list'])
    lists(t, '|- [ ] a\n\n- [x] b|', ['task-list'])
    // A quote marks its blank lines too.
    lists(t, '|> a\n\n> b|', [])
    lists(t, '|> a\n>\n> b|', ['quote'])
})

test('blank lines alone list no line command', t => {
    lists(t, '|', [])
    lists(t, '- a\n|\n- b', [])
    lists(t, '- a\n\n|\n  \n|\n- b', [])
})

test('a list line lists its own list command only', t => {
    lists(t, '- [ ] a|', ['task-list'])
    lists(t, '- a|', ['unordered-list'])
    lists(t, '1. a|', ['ordered-list'])
})

test('heading is listed on an ATX heading of any level', t => {
    for (const marker of ['#', '##', '###', '####', '#####', '######']) {
        for (const indent of ['', ' ', '  ', '   ']) {
            lists(t, `${indent}${marker} a|`, ['heading'])
        }
        lists(t, `|${marker} a\n### b|`, ['heading'])
        lists(t, `${marker}|`, ['heading'])
    }
    lists(t, '####### a|', [])
    lists(t, '#a|', [])
    lists(t, 'a|\n===', [])
    lists(t, 'a|\n---', [])
    lists(t, '    # a|', [])
})

test('heading takes off a marker of any level', t => {
    gives(t, 'heading', '# Title|', 'Title|')
    gives(t, 'heading', '#|# Title', '|Title')
    gives(t, 'heading', '  ###### a|', '  a|')
    gives(t, 'heading', '|# a\n\n### b\n###### c|', '|a\n\nb\nc|')
})

test('heading marks only the lines that are no heading', t => {
    gives(t, 'heading', '|# a\nb\n###### c|', '|# a\n### b\n###### c|')
    gives(t, 'heading', '#a|', '### #a|')
    gives(t, 'heading', '####### a|', '### ####### a|')
})

const EMPTY_LINE:[FormatCommand, string][] = [
    ['heading', '### '],
    ['unordered-list', '- '],
    ['ordered-list', '1. '],
    ['task-list', '- [ ] '],
]

test('a line command marks the empty line of a bare caret', t => {
    for (const [command, marker] of EMPTY_LINE) {
        for (const [before, after] of [
            ['', ''],
            ['a\n', ''],
            ['', '\nb'],
            ['a\n\n', '\n\nb'],
        ]) {
            const empty = `${before}|${after}`
            const marked = `${before}${marker}|${after}`
            lists(t, empty, [])
            gives(t, command, empty, marked)
            lists(t, marked, [command])
            gives(t, command, marked, empty)
        }
    }
})

test('a line of only spaces or tabs is an empty line too', t => {
    // A list marker goes after the indent, and the caret after the marker
    gives(t, 'unordered-list', '- a\n  |', '- a\n  - |')
    gives(t, 'unordered-list', '- a\n|  ', '- a\n  - |')
    gives(t, 'ordered-list', '\t|', '\t1. |')
    gives(t, 'heading', '|  ', '### |  ')
    for (const [command] of EMPTY_LINE) {
        for (const drawn of ['  |', '|  ', ' | ', '\t|']) {
            lists(t, drawn, [])
            const marked = run(command, drawn)
            lists(t, marked, [command])
            t.equal(run(command, marked).replace('|', ''),
                drawn.replace('|', ''), `${command} twice gives it back`)
        }
        // Not white space to a marker, so the line is left alone
        gives(t, command, '\u00a0|', '\u00a0|')
        lists(t, '\u00a0|', [])
    }
})

test('a selection of only blank lines gets no marker but a quote', t => {
    for (const drawn of ['|\n|', 'a\n|\n\n|b', '|  |', '|\n  \n|']) {
        for (const [command] of EMPTY_LINE) {
            gives(t, command, drawn, drawn)
        }
    }
    gives(t, 'quote', '|\n|', '>|\n|')
    gives(t, 'quote', 'a\n|\n\n|b', 'a\n>|\n>\n|b')
    gives(t, 'quote', 'a\n|\nb', 'a\n>|\nb')
    gives(t, 'quote', '|', '>|')
    gives(t, 'quote', '|  ', '>|  ')
})

test('formats come in the order of the FormatCommand type', t => {
    lists(t, '> **a|a**', ['bold', 'quote'])
    lists(t, '- *a `b|b`*', ['italic', 'code', 'unordered-list'])
})

// -- link --

test('a caret in a link lists link', t => {
    lists(t, '[te|xt](url)', ['link'])
    lists(t, '[text](u|rl)', ['link'])
    lists(t, '[text](url "ti|tle")', ['link'])
    lists(t, '[|](url)', ['link'])
    lists(t, '|[text](url)', [])
    lists(t, '[text](url)|', [])
    lists(t, '**[a|](b)**', ['bold', 'link'])
    lists(t, '**x| [a](b)**', ['bold'])
    lists(t, '[t **b|b**](u)', ['bold', 'link'])
    lists(t, '> - [a|](b)', ['link', 'quote'])
})

test('a caret in a reference link lists link', t => {
    const end = '\n\n[x]: u'
    lists(t, '[a|][x]' + end, ['link'])
    lists(t, '[a][x|]' + end, ['link'])
    lists(t, '[x|]' + end, ['link'])
    lists(t, '[x]\n\n[x|]: u', [])
    lists(t, '[a|][y]' + end, [])
})

test('a selection lists link when it lies inside one link', t => {
    lists(t, '[t|ex|t](url)', ['link'])
    lists(t, '[te|xt](u|rl)', ['link'])
    lists(t, 'x |[text](url)| y', ['link'])
    lists(t, 'x| [text](url)| y', [])
    lists(t, '[te|xt](url) y|', [])
    lists(t, '[a|a](b) [c|c](d)', [])
    lists(t, '|[a](b)[c](d)|', [])
})

test('an autolink, a bare URL, an image and code never list link', t => {
    lists(t, '<https://a.ex|ample>', [])
    lists(t, 'https://a.ex|ample', [])
    lists(t, '![al|t](a.png)', [])
    lists(t, '![alt](a.|png)', [])
    lists(t, '`[a|](b)`', ['code'])
    // The link around an image still counts.
    lists(t, '[![al|t](a.png)](b)', ['link'])
})

/** The value and selection a command gives, both drawn with `|`. */
function formatted (command:string, drawn:string):string {
    const parts = drawn.split('|')
    const start = parts[0].length
    const end = parts.length === 2 ? start : start + parts[1].length
    const result = formatFor(command)!(parts.join(''), start, end)
    const { value, selStart, selEnd } = result
    const selected = value.slice(selStart, selEnd)
    return value.slice(0, selStart) + '|' + selected +
        (selStart === selEnd ? '' : '|') + value.slice(selEnd)
}

test('link on a selection in a link leaves its text, selected', t => {
    const cases:[string, string][] = [
        ['x [t|ex|t](url) y', 'x |text| y'],
        ['x |[text](url)| y', 'x |text| y'],
        ['x [te|xt](u|rl) y', 'x |text| y'],
        ['x [text](|url|) y', 'x |text| y'],
        ['[|text|](url "title")', '|text|'],
        ['[t **|b|**](u)', '|t **b**|'],
        ['**[|a|](b)**', '**|a|**'],
        ['x [](|url|) y', 'x | y'],
    ]
    for (const [before, after] of cases) {
        t.equal(formatted('link', before), after, before)
        t.ok(!formatsOf(after).includes('link'), 'link is then off')
    }
})

test('link at a caret in a link leaves its text and the caret', t => {
    const cases:[string, string][] = [
        ['x [te|xt](url) y', 'x te|xt y'],
        ['x [|text](url) y', 'x |text y'],
        ['x [text|](url) y', 'x text| y'],
        ['x [text]|(url) y', 'x text| y'],
        ['x [text](u|rl) y', 'x text| y'],
        ['[te|xt](url "title")', 'te|xt'],
        ['[text](url "ti|tle")', 'text|'],
        ['[t **b|**](u)', 't **b|**'],
        ['**[a](b|)**', '**a|**'],
        ['> - [a|b](c)', '> - a|b'],
        ['> [a\n> b|](c)', '> a\n> b|'],
        // The text can hold what looks like its own end.
        ['[![alt](a.png)](b|)', '![alt](a.png)|'],
        ['[![alt](a.png) x|y](b)', '![alt](a.png) x|y'],
        ['[`](` x|y](b)', '`](` x|y'],
        ['[a\\](b x|y](c)', 'a\\](b x|y'],
    ]
    for (const [before, after] of cases) {
        t.equal(formatted('link', before), after, before)
        t.ok(!formatsOf(after).includes('link'), 'link is then off')
    }
})

test('link on a reference link leaves its definition', t => {
    const end = '\n\n[x]: u'
    t.equal(formatted('link', '[a|b][x]' + end), 'a|b' + end)
    t.equal(formatted('link', '[ab][|x]' + end), 'ab|' + end)
    t.equal(formatted('link', '|[x]|' + end), '|x|' + end)
    t.equal(formatted('link', '[![q](w)][|x]' + end), '![q](w)|' + end)
})

test('link where there is none wraps, and is then listed', t => {
    const cases:[string, string][] = [
        ['see |docs| now', 'see [docs](|url|) now'],
        ['see | now', 'see [](|url|) now'],
        ['|', '[](|url|)'],
        ['|[a](b) c|', '[[a](b) c](|url|)'],
        ['a [b](c)|', 'a [b](c)[](|url|)'],
    ]
    for (const [before, after] of cases) {
        t.equal(formatted('link', before), after, before)
    }
    for (const [, after] of cases.filter(([v]) => !v.includes('['))) {
        t.deepEqual(formatsOf(after), ['link'], 'link is then on')
    }
})

test('link keeps all of a text with uneven backticks', t => {
    t.equal(formatted('link', '[``](u``|)'), '``|')
    t.equal(formatted('link', '[``<<]```b](u|)'), '``<<]```b|')
    t.equal(formatted('link', '[a `\\[` \\[b\\]](u|)'), 'a `\\[` \\[b\\]|')
})

test('link takes off a link that the first one hid', t => {
    const end = '\n\n[x]: u'
    t.equal(formatted('link', '[[|x]]' + end), '|x' + end)
    t.equal(formatted('link', '[|[x]|]' + end), '|x|' + end)
})

// -- The inline commands on a selection --

/** Each inline command, with the marker it writes. */
const INLINE:[InlineCommand, string][] = [
    ['bold', '**'],
    ['italic', '*'],
    ['underline', '__'],
    ['code', '`'],
]

/** Run a command on a drawn value, and draw the result. */
function press (command:FormatCommand, drawn:string):string {
    const [before, selected, after] = drawn.split('|')
    const start = before.length
    const { value, selStart, selEnd } = formatFor(command)!(
        before + selected + after, start, start + selected.length
    )
    return value.slice(0, selStart) + '|' +
        value.slice(selStart, selEnd) + '|' + value.slice(selEnd)
}

/**
 * A press gives `expected`, and turns the command from listed to not
 * listed, or the other way round.
 */
function toggles (
    t:Test,
    command:FormatCommand,
    drawn:string,
    expected:string,
):void {
    const name = `${command} on ${JSON.stringify(drawn)}`
    const result = press(command, drawn)
    t.equal(result, expected, name)
    const [was, is] = [drawn, result]
        .map(state => formatsOf(state).includes(command))
    t.ok(was !== is, `${name}: listed ${was ? 'before' : 'after'} only`)
}

test('a command on a whole run removes its markers', t => {
    for (const [command, m] of INLINE) {
        toggles(t, command, `x ${m}|aa bb|${m} y`, 'x |aa bb| y')
        toggles(t, command, `x |${m}aa bb${m}| y`, 'x |aa bb| y')
        toggles(t, command, `x| ${m}aa${m} |y`, 'x| aa |y')
        toggles(t, command, `|${m}a${m} ${m}b${m}|`, '|a b|')
    }
    toggles(t, 'bold', '|**a *b* c**|', '|a *b* c|')
    toggles(t, 'bold', '|**a**\n**b**|', '|a\nb|')
})

test('a run loses its own markers, whatever they are', t => {
    toggles(t, 'italic', '_|x|_', '|x|')
    toggles(t, 'italic', '|_x_|', '|x|')
    toggles(t, 'code', '``|a`b|``', '|a`b|')
    toggles(t, 'italic', '*a _|b|_ c*', '*a* |b| *c*')
})

test('a command on a part of a run splits it', t => {
    for (const [command, m] of INLINE) {
        toggles(t, command, `${m}bold |text| here${m}`,
            `${m}bold${m} |text| ${m}here${m}`)
        toggles(t, command, `${m}|bold| text${m}`, `|bold| ${m}text${m}`)
        toggles(t, command, `|${m}bold| text${m}`, `|bold| ${m}text${m}`)
        toggles(t, command, `${m}bold |text|${m}`, `${m}bold${m} |text|`)
        // Inside a word, `__` is plain text.
        if (command === 'underline') continue
        toggles(t, command, `${m}a|b c|d${m}`, `${m}a${m}|b c|${m}d${m}`)
        toggles(t, command, `${m}a b|b${m} ${m}c|c d${m}`,
            `${m}a b${m}|b c|${m}c d${m}`)
    }
    toggles(t, 'italic', '_a|b|c_', '*a*|b|*c*')
})

test('a run that cannot be split loses its format as a whole', t => {
    toggles(t, 'underline', '__a|b|c__', 'a|b|c')
    toggles(t, 'bold', '**a"|b|"c**', 'a"|b|"c')
})

test('a split leaves no marker against whitespace', t => {
    for (const [command, m] of INLINE) {
        toggles(t, command, `${m}a  |b|  c${m}`,
            `${m}a${m}  |b|  ${m}c${m}`)
        toggles(t, command, `${m}a| b |c${m}`, `${m}a${m}| b |${m}c${m}`)
        toggles(t, command, `${m}a| |c${m}`, `${m}a${m}| |${m}c${m}`)
    }
    toggles(t, 'bold', '**a |b|\nc**', '**a** |b|\n**c**')
    toggles(t, 'bold', '> **a |b|\n> c**', '> **a** |b|\n> **c**')
    toggles(t, 'bold', '- **a\n  |b| c**', '- **a**\n  |b| **c**')
})

test('a split keeps the other formats inside the run', t => {
    toggles(t, 'bold', '**a |b| *c* d**', '**a** |b| ***c* d**')
    toggles(t, 'bold', '**a *b |c| d* e**',
        '**a *b*** *|c|* ***d* e**')
    toggles(t, 'bold', '**a [b |c| d](u) e**',
        '**a** [**b** |c| **d**](u) **e**')
    toggles(t, 'bold', '**a |[b](u)| c**', '**a** |[b](u)| **c**')
    // Code is all bold or not at all.
    toggles(t, 'bold', '**a `b |c|` d**', '**a** `b |c|` **d**')
})

test('a command on plain text gives one run over it', t => {
    for (const [command, m] of INLINE) {
        toggles(t, command, 'x |aa bb| y', `x ${m}|aa bb|${m} y`)
        toggles(t, command, '|a|', `${m}|a|${m}`)
    }
    toggles(t, 'bold', '|a\nb|', '**|a\nb|**')
    toggles(t, 'bold', '- |a|', '- **|a|**')
})

test('runs of the same kind in the selection become one', t => {
    for (const [command, m] of INLINE) {
        toggles(t, command, `|plain ${m}bold${m}|`,
            `${m}|plain bold|${m}`)
        toggles(t, command, `a |${m}b${m} c ${m}d${m}| e`,
            `a ${m}|b c d|${m} e`)
    }
    toggles(t, 'italic', '|a _b_ c|', '*|a b c|*')
})

test('a run that the selection cuts into is extended', t => {
    for (const [command, m] of INLINE) {
        toggles(t, command, `a ${m}b |c${m} d|`, `a ${m}b |c d|${m}`)
        toggles(t, command, `|a ${m}b| c${m} d`, `${m}|a b| c${m} d`)
        toggles(t, command, `${m}a |b${m} c ${m}d| e${m}`,
            `${m}a |b c d| e${m}`)
        // Next to a run, two pairs of markers would be one. (`__a__b` has
        // no run.)
        if (command === 'underline') continue
        toggles(t, command, `${m}a${m}|b|`, `${m}a|b|${m}`)
    }
})

test('whitespace at the edges stays outside the markers', t => {
    for (const [command, m] of INLINE) {
        toggles(t, command, 'x| a b |y', `x| ${m}a b${m} |y`)
        toggles(t, command, `|a ${m}b${m} |y`, `${m}|a b${m} |y`)
    }
    toggles(t, 'bold', '|a\n|b', '**|a**\n|b')
})

test('an inline format goes inside or around the others', t => {
    toggles(t, 'italic', '**|x|**', '***|x|***')
    lists(t, '***|x|***', ['bold', 'italic'])
    toggles(t, 'underline', '**|x|**', '**__|x|__**')
    toggles(t, 'underline', '|**x**|', '__|**x**|__')
    toggles(t, 'bold', '|a *b* c|', '**|a *b* c|**')
    toggles(t, 'bold', '*a |b| c*', '*a **|b|** c*')
    toggles(t, 'bold', '[a |b|](u)', '[a **|b|**](u)')
    toggles(t, 'code', '**|x|**', '**`|x|`**')
})

test('a selection that cuts into another format splits that one', t => {
    toggles(t, 'italic', 'a **b |c** d|', 'a **b** ***|c** d|*')
    toggles(t, 'italic', '|a **b| c** d', '*|a **b|*** **c** d')
    toggles(t, 'italic', '|**a| b**', '*|**a|*** **b**')
    // Markers are plain text in code, so the bold ends before it.
    toggles(t, 'code', 'a **b |c** d|', 'a **b** `|c d|`')
})

test('a link, an image or code in part of the selection is all in', t => {
    toggles(t, 'bold', '|a [b| c](u) d', '**|a [b| c](u)** d')
    toggles(t, 'bold', '|a `b| c` d', '**|a `b| c`** d')
    toggles(t, 'bold', '|a ![b| c](u) d', '**|a ![b| c](u)** d')
    toggles(t, 'bold', '[a](|u|)', '**[a](|u|)**')
})

test('a command writes its markers inside code, as plain text', t => {
    const cases:[string, string][] = [
        ['`a |b| c`', '`a **|b|** c`'],
        ['`a| |c`', '`a**| |**c`'],
        ['```\na |b| c\n```', '```\na **|b|** c\n```'],
        ['    a |b| c', '    a **|b|** c'],
    ]
    for (const [drawn, expected] of cases) {
        t.equal(press('bold', drawn), expected, JSON.stringify(drawn))
        t.ok(!formatsOf(drawn).includes('bold'), 'not listed before')
        t.ok(!formatsOf(expected).includes('bold'), 'nor after')
    }
})

test('a selection of whitespace outside a run is left alone', t => {
    for (const [command] of INLINE) {
        for (const drawn of ['a|  |b', '**a**| |*b*', '| |']) {
            t.equal(press(command, drawn), drawn, `${command} on ${drawn}`)
        }
    }
})

test('a second press gives back a selection with a marker in it', t => {
    // `marked` takes the last star in `**X***` for text, not the first.
    const cases:[FormatCommand, string][] = [
        ['bold', '|X*|'],
        ['bold', '|*X|'],
        ['italic', '_|_|'],
        ['underline', '|a|a__'],
        ['bold', '|*X**|'],
        ['italic', 'a|a* |'],
        ['italic', '|*_|'],
        ['underline', '|a_|'],
        // The new markers can pair up with the ones next to them.
        ['italic', '|_a_|X'],
        ['italic', '_|a_|X'],
        ['italic', '*a|_|_'],
        ['italic', '|_|a**'],
        ['underline', '*__*|*|a'],
        ['bold', 'a|_|a_**_'],
    ]
    for (const [command, drawn] of cases) {
        const once = press(command, drawn)
        t.ok(formatsOf(once).includes(command), `${once} is on`)
        toggles(t, command, once, drawn)
    }
    // Markers next to the selection can be those of two other runs.
    toggles(t, 'bold', '**|a** **b|**', '|a b|')
})

test('a selection over several blocks gets a run in each', t => {
    const cases:[string, string, string][] = [
        ['|one\n\ntwo|', '**|one**\n\n**two|**', '|one\n\ntwo|'],
        ['- |one\n- two|', '- **|one**\n- **two|**', '- |one\n- two|'],
        ['o|ne\n\ntw|o', 'o**|ne**\n\n**tw|**o', 'o|ne\n\ntw|o'],
        ['# |a\nb\nc|', '# **|a**\n**b\nc|**', '# |a\nb\nc|'],
        ['> |a\n>\n> b\n> c|', '> **|a**\n>\n> **b\n> c|**',
            '> |a\n>\n> b\n> c|'],
        ['- [ ] |a\n  - b|', '- [ ] **|a**\n  - **b|**',
            '- [ ] |a\n  - b|'],
        ['|a\n\n---\n\nb|', '**|a**\n\n---\n\n**b|**',
            '|a\n\n---\n\nb|'],
    ]
    for (const [drawn, on, off] of cases) {
        toggles(t, 'bold', drawn, on)
        toggles(t, 'bold', on, off)
    }
    toggles(t, 'italic', '|one\n\ntwo|', '*|one*\n\n*two|*')
    toggles(t, 'underline', '|one\n\ntwo|', '__|one__\n\n__two|__')
    // A link in one of the blocks
    toggles(t, 'bold', '|[a](u)\n\nb|', '**|[a](u)**\n\n**b|**')
    toggles(t, 'bold', '[a](|u)\n\nb|', '**[a](|u)**\n\n**b|**')
    toggles(t, 'bold', '|a\n\n[b](|u)', '**|a**\n\n**[b](|u)**')
    toggles(t, 'bold', '|# a\nb|', '|# **a**\n**b|**')
})

test('runs in a selection over several blocks do not nest', t => {
    toggles(t, 'bold', '|**one**\n\ntwo|', '**|one**\n\n**two|**')
    toggles(t, 'bold', '|a **b** c\n\ntwo|', '**|a b c**\n\n**two|**')
    toggles(t, 'bold', '**a |b**\n\ntw|o', '**a |b**\n\n**tw|**o')
    toggles(t, 'bold', '|a *b*\n\ntwo|', '**|a *b***\n\n**two|**')
})

test('the marker of a block in a selection does not count', t => {
    lists(t, '|- **a**\n- **b**|', ['bold', 'unordered-list'])
    lists(t, '|- **a**\n- b|', ['unordered-list'])
    lists(t, '|# **a**|', ['bold', 'heading'])
    lists(t, '|- |**a**', ['unordered-list'])
    toggles(t, 'bold', '|- a|', '|- **a|**')
    toggles(t, 'bold', '|- **a**|', '|- a|')
    toggles(t, 'italic', '|---\n*|i*', '|---\n|i')
    toggles(t, 'bold', '**b|**\n> |c', 'b|\n> |c')
    // It stays selected, though part of another run's marker does not.
    toggles(t, 'bold', '|- a\n- b _|c_', '|- **a**\n- **b|** _c_')
    // With nothing else selected it is text: `0.` is an empty item.
    toggles(t, 'bold', '|0|.', '**|0|**.')
})

test('a selection that no run can hold gets plain markers', t => {
    t.equal(press('bold', 'x|"a"|y'), 'x**|"a"|**y', 'no place to open')
    t.equal(press('underline', '|foo|bar'), '__|foo|__bar', 'in a word')
})

test('a second press takes plain markers off again', t => {
    const cases:[FormatCommand, string][] = [
        ['underline', '|foo|bar'],
        ['underline', 'f|o|o'],
        ['bold', 'x|"a"|y'],
        ['bold', '|a\n\n```\nb\n```\n\nc|'],
        ['bold', '`a |b| c`'],
        ['italic', '    a |b| c'],
        ['italic', '`a |b| c`'],
    ]
    for (const [command, drawn] of cases) {
        const once = press(command, drawn)
        t.ok(once !== drawn, `${command} on ${JSON.stringify(drawn)}`)
        t.ok(!formatsOf(once).includes(command), 'is not listed')
        t.equal(press(command, once), drawn, 'and comes off')
    }
})

test('the markers of two runs are not taken for plain ones', t => {
    toggles(t, 'bold', '**|a** b **c|** d', '**|a b c|** d')
    toggles(t, 'underline', '__|a__ b __c|__', '__|a b c|__')
})

test('plain markers are not put around a run of the same kind', t => {
    const once = press('underline', '|__foo__ b|ar')
    t.equal(once, '__|foo b|__ar', 'the run is gone')
    t.equal(press('underline', once), '|foo b|ar', 'then the markers')
    t.equal(press('bold', '|**a**\n\n```\nb\n```|'),
        '**|a\n\n```\nb\n```|**', 'over a block of code')
})

test('markers that the new run does not hold are not selected', t => {
    toggles(t, 'bold', '|a _|b_', '**|a|** _b_')
    toggles(t, 'italic', '**a|** b|c', '**a** *|b|*c')
})

test('text outside the basic plane does not shift the check', t => {
    toggles(t, 'bold', '\u{1F600} **a |b| \u{1F600}**',
        '\u{1F600} **a** |b| **\u{1F600}**')
    toggles(t, 'bold', '\u{1F600}\u{1F600} |a *b| c*',
        '\u{1F600}\u{1F600} **|a *b|*** *c*')
})

// -- The inline commands at a bare caret --

/** A press at a caret gives `expected`, and the command is listed no more. */
function leaves (
    t:Test,
    command:FormatCommand,
    drawn:string,
    expected:string,
):void {
    gives(t, command, drawn, expected)
    const name = `${command} at ${JSON.stringify(drawn)}`
    t.ok(formatsOf(drawn).includes(command), `${name}: listed before`)
    t.ok(!formatsOf(expected).includes(command), `${name}: not after`)
}

test('a command at the end of a run steps out of it', t => {
    for (const [command, m] of INLINE) {
        leaves(t, command, `x ${m}aa bb|${m} y`, `x ${m}aa bb${m}| y`)
        leaves(t, command, `${m}a|${m}`, `${m}a${m}|`)
    }
    leaves(t, 'italic', '_a|_', '_a_|')
    leaves(t, 'code', '``a`b|``', '``a`b``|')
    leaves(t, 'bold', '> - **a\n>   b|**', '> - **a\n>   b**|')
})

test('a command elsewhere in a run takes its markers off', t => {
    for (const [command, m] of INLINE) {
        leaves(t, command, `x ${m}aa |bb${m} y`, 'x aa |bb y')
        leaves(t, command, `x ${m}|aa bb${m} y`, 'x |aa bb y')
    }
    leaves(t, 'italic', '_a|b_', 'a|b')
    leaves(t, 'code', '``a`|b``', 'a`|b')
    leaves(t, 'bold', '**a|\nb**', 'a|\nb')
    leaves(t, 'bold', '**a** **b|b**', '**a** b|b')
})

test('a command inside a marker of a run takes the run off', t => {
    leaves(t, 'bold', 'x *|*aa** y', 'x |aa y')
    leaves(t, 'bold', 'x **aa*|* y', 'x aa| y')
    leaves(t, 'underline', 'x _|_aa__ y', 'x |aa y')
    leaves(t, 'underline', 'x __aa_|_ y', 'x aa| y')
    leaves(t, 'code', 'x `|`aa`` y', 'x |aa y')
    leaves(t, 'code', 'x ``aa`|` y', 'x aa| y')
})

test('code on a span over quoted lines keeps the prefix', t => {
    // The closing marker is right after the prefix of its line.
    leaves(t, 'code', '> x `b|\n> ` c', '> x b|\n>  c')
    leaves(t, 'code', '> x `a|b\n> ` c', '> x a|b\n>  c')
    toggles(t, 'code', '> x `|b|\n> ` c', '> x |b|\n>  c')
    toggles(t, 'code', '> |x `b|\n> ` c', '> `|x b|`\n>  c')
    leaves(t, 'code', '> - `b|\n>   ` c', '> - b|\n>    c')
})

test('a command at the caret of an empty pair steps out of it', t => {
    for (const [command, m] of INLINE) {
        gives(t, command, `${m}|${m}`, `${m}${m}|`)
        gives(t, command, `x ${m}|${m} y`, `x ${m}${m}| y`)
    }
})

test('in nested runs each command leaves its own run', t => {
    leaves(t, 'italic', '**a *b|* c**', '**a *b*| c**')
    lists(t, '**a *b*| c**', ['bold'])
    leaves(t, 'bold', '**a *b|* c**', 'a *b|* c')
    lists(t, 'a *b|* c', ['italic'])
    leaves(t, 'bold', '***x|***', '***x**|*')
    lists(t, '***x**|*', ['italic'])
    // The caret is not at the closing marker of the outer run.
    leaves(t, 'italic', '***x|***', '**x|**')
    leaves(t, 'italic', '***x**|*', '***x***|')
})

test('a command leaves every run of its kind around the caret', t => {
    leaves(t, 'italic', '_a *b|b* c_', 'a b|b c')
    leaves(t, 'italic', '_a *b|* c_', 'a b| c')
})

test('spaces before a closing marker do not end the run', t => {
    for (const [command, m] of INLINE) {
        for (const spaces of [' ', '   ', '\t', '\u00a0']) {
            leaves(t, command, `${m}world${spaces}|${m}`,
                `${m}world${m}${spaces}|`)
            leaves(t, command, `a ${m}b c${spaces}|${m} d`,
                `a ${m}b c${m}${spaces}| d`)
        }
        // Only spaces from the caret to the marker
        leaves(t, command, `${m}world|  ${m}`, `${m}world${m}|  `)
        leaves(t, command, `${m}world | ${m}`, `${m}world${m} | `)
    }
    lists(t, '***x |***', ['bold', 'italic'])
    leaves(t, 'bold', '***x |***', '***x** |*')
    lists(t, '***x** |*', ['italic'])
    leaves(t, 'italic', '***x** |*', '***x*** |')
    leaves(t, 'italic', '**a *b |***', '**a *b* |**')
    lists(t, '**a *b* |**', ['bold'])
    leaves(t, 'bold', '**a *b |***', 'a *b |*')
    leaves(t, 'bold', '- **a |**', '- **a** |')
})

test('spaces in front of other markers list nothing', t => {
    lists(t, '** |**', [])
    lists(t, 'a ** |** b', [])
    lists(t, '**a** |**', [])
    lists(t, '**a** |**b**', [])
    // Text there is italic, behind a star.
    lists(t, '**a |*', ['italic'])
    lists(t, '**a |b**', ['bold'])
    lists(t, '*a |*b*', [])
    lists(t, '**wor|ld **', [])
    lists(t, '`**a |**`', ['code'])
    lists(t, '```\n**a |**\n```', ['code'])
    lists(t, '\\*\\*a |**', [])
    // A line break ends the run, also with a prefix on the next line.
    lists(t, '**a\n|**', [])
    lists(t, '- **a\n  |**', [])
    lists(t, '> **a\n> |**', ['quote'])
})

test('a step out leaves the spaces that code needs', t => {
    leaves(t, 'code', '`` a` |``', '`` a` ``|')
    leaves(t, 'code', '` |`', '` `|')
})

// -- With the blocks of the last render --

/** The number of characters that `run` has lexed as blocks. */
function lexedBy (run:() => void):number {
    const original = Lexer.lex
    let count = 0
    Lexer.lex = (source, options) => {
        count += source.length
        return original(source, options)
    }
    try {
        run()
    } finally {
        Lexer.lex = original
    }
    return count
}

// -- Pending formats --

/** Press commands one after the other at the drawn caret. */
function pendingAfter (commands:FormatCommand[], drawn:string):{
    drawn:string;
    pending:InlineCommand[];
} {
    let [before, after] = drawn.split('|')
    let pending:InlineCommand[] = []
    for (const command of commands) {
        const at = before.length
        const result = formatFor(command)!(before + after, at, at, pending)
        before = result.value.slice(0, result.selStart)
        after = result.value.slice(result.selEnd)
        pending = result.pending ?? []
    }
    return { drawn:`${before}|${after}`, pending }
}

/** Insert text at the drawn caret, and draw the result. */
function insertAt (
    drawn:string,
    text:string,
    pending:InlineCommand[],
):string {
    const [before, after] = drawn.split('|')
    const { value, selStart, selEnd } = insertPending(
        before + after, before.length, text, pending)
    return value.slice(0, selStart) + '|' + value.slice(selEnd)
}

test('an inline command at a caret without its format is pending', t => {
    for (const [command] of INLINE) {
        for (const drawn of ['|', 'a|b', 'one | two', '- |', '`a |b`']) {
            if (command === 'code' && drawn.startsWith('`')) continue
            const once = pendingAfter([command], drawn)
            t.equal(once.drawn, drawn, `${command}: the text is kept`)
            t.deepEqual(once.pending, [command], `${command} is pending`)
            const twice = pendingAfter([command, command], drawn)
            t.deepEqual(twice, { drawn, pending:[] },
                `${command} again drops it`)
        }
    }
    t.deepEqual(pendingAfter(['italic'], '**|**'),
        { drawn:'**|**', pending:['italic'] }, 'in an empty bold pair')
})

test('only an inline command at a caret leaves a format pending', t => {
    t.deepEqual(pendingAfter(['bold', 'heading'], 'a|').pending, [],
        'a line command drops it')
    t.deepEqual(pendingAfter(['bold', 'link'], 'a|').pending, [],
        'link drops it')
})

test('a pending format is active, with what the caret has', t => {
    const formats = (drawn:string, pending:InlineCommand[]) => {
        const [before, after] = drawn.split('|')
        const at = before.length
        return activeFormats(before + after, at, at, null, pending)
    }
    t.deepEqual(formats('a|', ['bold']), ['bold'], 'in plain text')
    t.deepEqual(formats('> **a |b**', ['code', 'italic']),
        ['bold', 'italic', 'code', 'quote'], 'in the order of the type')
})

test('text inserted at a caret takes a pending format up', t => {
    for (const [command, m] of INLINE) {
        t.equal(insertAt('one | two', 'x', [command]),
            `one ${m}x|${m} two`, command)
        t.equal(insertAt('|', 'x', [command]), `${m}x|${m}`, command)
        t.ok(formatsOf(`one ${m}x|${m} two`).includes(command),
            `${command} is still active`)
    }
    t.equal(insertAt('a|', 'x', []), 'ax|', 'none pending')
})

test('two pending formats are written in one order', t => {
    for (const [one] of INLINE) {
        for (const [two] of INLINE) {
            if (one === two) continue
            const name = `${one} and ${two}`
            const [first, second] = [[one, two], [two, one]].map(pressed => {
                const { drawn, pending } = pendingAfter(pressed, 'a |')
                return insertAt(drawn, 'x', pending)
            })
            t.equal(first, second, `${name}: the same value`)
            const formats = formatsOf(first)
            t.ok(formats.includes(one) && formats.includes(two),
                `${name}: both active`)
            if (one === 'code' || two === 'code') {
                t.ok(first.includes('`x|`'), `${name}: code is innermost`)
            }
        }
    }
    t.equal(insertAt('|', 'x', ['code', 'underline', 'italic', 'bold']),
        '***__`x|`__***', 'all four')
})

test('whitespace inserted with a pending format leaves it pending', t => {
    for (const space of [' ', '\t', '   ', '\u00a0', '\u3000']) {
        const name = JSON.stringify(space)
        const once = insertPending('ab', 1, space, ['bold'])
        t.deepEqual(once, {
            value:`a${space}b`,
            selStart:1 + space.length,
            selEnd:1 + space.length,
            pending:['bold'],
        }, `${name} is plain, and bold still pending`)

        const word = insertPending(
            once.value, once.selEnd, 'x', once.pending!)
        t.equal(word.value, `a${space}**x**b`, `${name}: then a word`)
        t.deepEqual(word.pending, [], `${name}: which takes it up`)
    }
})

test('inserted text with a line break drops the pending formats', t => {
    for (const text of ['\n', 'one\ntwo', ' \n ', 'x\n']) {
        t.deepEqual(insertPending('ab', 1, text, ['bold', 'code']), {
            value:`a${text}b`,
            selStart:1 + text.length,
            selEnd:1 + text.length,
            pending:[],
        }, JSON.stringify(text))
    }
})

test('whitespace at the edges of inserted text stays outside', t => {
    t.equal(insertAt('|', ' a b ', ['bold']), ' **a b** |')
    t.equal(insertAt('x|y', ' a', ['bold']), 'x **a|**y', 'before it')
    t.equal(insertAt('x|y', 'a\t ', ['italic']), 'x*a*\t |y', 'after it')
    t.equal(insertAt('|', ' a ', ['code', 'bold']), ' **`a`** |',
        'two formats')
})

test('inserted text joins a run of the same kind next to it', t => {
    for (const [command, m] of INLINE) {
        t.equal(insertAt(`${m}a${m}|`, 'b', [command]), `${m}ab|${m}`,
            `${command}: after a run`)
        t.equal(insertAt(`|${m}a${m}`, 'b', [command]), `${m}b|a${m}`,
            `${command}: before a run`)
        t.equal(insertAt(`${m}a${m}|${m}b${m}`, 'x', [command]),
            `${m}ax|b${m}`, `${command}: between two`)
        t.equal(insertAt(`${m}a.${m}|`, 'b', [command]), `${m}a.b|${m}`,
            `${command}: after a run that ends in punctuation`)
    }
    t.equal(insertAt('***a***|', 'x', ['bold', 'italic']), '***ax|***',
        'both formats of a run')
    t.equal(insertAt('_a_|', 'x', ['italic']), '_ax|_'.replace(/_/g, '*'),
        'the other italic marker')
    t.equal(insertAt('**a**|', '**b** c', ['bold']), '**ab c|**',
        'runs in the text itself')
})

test('inserted text joins no run that it is not next to', t => {
    t.equal(insertAt('*a*|', 'x', ['bold']), '*a***x|**', 'another kind')
    t.equal(insertAt('**a**|', ' x', ['bold']), '**a** **x|**',
        'a space between')
    t.equal(insertAt('|**a**', 'x ', ['bold']), '**x** |**a**',
        'a space after')
    t.equal(insertAt('[**a**](u)|', 'x', ['bold']), '[**a**](u)**x|**',
        'a link between')
    t.equal(insertAt('**a**|', 'x', []), '**a**x|', 'none pending')
})

test('text that is a marker keeps to itself', t => {
    t.equal(insertAt('*a|', '*', ['bold']), '*a***|**', 'a closing star')
    t.equal(insertAt('a|', '#', ['bold']), 'a**#|**', 'a hash')
    t.equal(insertAt('`a|b`', 'x', ['bold']), '`a**x|**b`', 'in code')
    t.equal(insertAt('[a](|u)', '`c`', ['code']), '[a](``c`|`u)',
        'in the URL of a link')
})

test('activeFormats lexes only near the selection of a long value', t => {
    const part = '# head\n\nplain **a *b* c** text\n\n- x\n- **y**\n\n'
    const value = part.repeat(200)
    const cached = cacheFenceBlocks(value, tokenizeBlocks(value))
    const caret = part.length * 100 + part.indexOf('*b*') + 1

    const near = lexedBy(() => {
        t.deepEqual(activeFormats(value, caret, caret, cached),
            ['bold', 'italic'], 'the caret in the middle')
    })
    t.ok(near < part.length * 5, `an unchanged value (${near})`)

    const edited = value.slice(0, caret) + '**' + value.slice(caret)
    const afterEdit = lexedBy(() => {
        t.ok(activeFormats(edited, caret + 1, caret + 1, cached)
            .includes('bold'), 'an empty pair just typed')
    })
    t.ok(afterEdit < part.length * 20, `an edited value (${afterEdit})`)
})

const FORMAT_LINES = [
    '**a**', '*a **b***', '**', '****', '__', '__a__ `b`', '`', '``', '*',
    'a *b', 'c* d', '- **a**', '- *a', '1. `x`', '  b* c', '> **a', '> b**',
    '> - *q*', '```', '~~~', '    **x**', '', '', '', '---', '===', '# *h*', '**a **', '*b  *', '__a __',
    '[a **b**](u)', '~~s *t*~~', '* * *', '<!-- **', '-->', '| a | *b* |',
    '| --- | --- |', '-', '#word *x*',
] as const

test('activeFormats with cached blocks agrees with the full lex', t => {
    let mismatch:string|undefined
    let cases = 0
    let short = 0
    for (const seed of [7, 42]) {
        let state = seed
        const pick = ():string => {
            state = (Math.imul(state, 1664525) + 1013904223) >>> 0
            return FORMAT_LINES[(state >>> 8) % FORMAT_LINES.length]
        }
        for (let i = 0; i < 60 && !mismatch; i++) {
            const lines = Array.from({ length:2 + (i % 9) }, pick)
            const value = lines.join('\n')
            // Blocks of this value, or of the value before an edit
            const before = i % 2 ? value : lines.slice(1).join('\n')
            const cached = cacheFenceBlocks(before, tokenizeBlocks(before))
            for (let at = 0; at <= value.length && !mismatch; at++) {
                for (const end of [at, Math.min(value.length, at + 4)]) {
                    let found:string[] = []
                    const lexed = lexedBy(() => {
                        found = activeFormats(value, at, end, cached)
                    })
                    cases++
                    if (lexed < value.length) short++
                    const full = activeFormats(value, at, end)
                    if (found.join() === full.join()) continue
                    mismatch = `${JSON.stringify(value)} at ${at}..${end}: ` +
                        `${found} for ${full}`
                }
            }
        }
    }
    t.equal(mismatch, undefined, 'the cached and the full answer agree')
    t.ok(short * 10 > cases, `many lexed less than the value (${short})`)
})
