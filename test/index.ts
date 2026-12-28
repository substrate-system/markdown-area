import {
    nativeExec,
    userEdit,
    throwAfterNextCommand,
} from './_page-exec.js'
import './_early-default-host.js'
import {
    test,
    GLOBAL_TEST_RUNNER,
    type Test,
} from '@substrate-system/tapzero'
import { waitFor } from '@substrate-system/dom'
import {
    MarkdownArea,
    useHighlighter,
    type FormatCommand,
    type Highlighter,
} from '../src/index.js'
import { UndoHistory } from '../src/history.js'
import { prism } from '../src/prism.js'
import { renderPreview } from '../src/live-preview.js'
import { serializeNodes } from '../src/serialize.js'
import 'microtags/render-support'
import stylesheet from '../src/index.css'

declare global {
    interface Window {
        testsFinished:boolean;
        testsFailed:boolean;
    }
}

/** The host's children without the `<br>` that ends its last line. */
function contentNodes (el:Element):Node[] {
    const nodes = Array.from(el.childNodes)
    const last = nodes[nodes.length - 1]
    if (last instanceof HTMLBRElement) nodes.pop()
    return nodes
}

/** `<br>` elements in the host other than the line end. */
function innerBreaks (el:Element):number {
    return Array.from(el.querySelectorAll('br'))
        .filter(br => br !== el.lastChild).length
}

GLOBAL_TEST_RUNNER.onFinish(({ fail }) => {
    if (fail > 0) window.testsFailed = true
    window.testsFinished = true
})

type MdArea = HTMLElement&{
    value:string;
    defaultValue:string;
    selectionStart:number;
    selectionEnd:number;
    setSelectionRange(
        start:number, end:number
    ):void;
    select():void;
    setRangeText(
        replacement:string,
        start?:number,
        end?:number,
        selectMode?:string,
    ):void;
    format(command:FormatCommand):boolean;
    activeFormats():FormatCommand[];
}

// The default entry registers its engine before `define()` upgrades a
// host already in the page. No engine is registered before the entry in
// this bundle, so the host made by `_early-default-host` upgrades on the
// entry's own engine or not at all.
test('a host in the page before the default entry upgrades', async t => {
    const el = await waitFor('#ix-early') as MdArea
    t.equal(
        el.getAttribute('contenteditable'),
        'plaintext-only',
        'the host is editable'
    )
    t.equal(el.value, 'early', 'the value comes from its children')
    el.value = 'later'
    t.equal(el.textContent, 'later', 'a value write shows in the host')
    el.remove()
})

test('empty host upgrades to a usable markdown area', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<markdown-area id="empty-host"></markdown-area>'
    )

    const el = await waitFor('#empty-host') as MdArea
    t.ok(el, 'element should exist after upgrade')
    t.equal(
        el.getAttribute('contenteditable'),
        'plaintext-only',
        'host should be contenteditable'
    )
    t.equal(
        el.textContent,
        '',
        'empty host should have empty textContent'
    )
    t.equal(
        typeof el.value,
        'string',
        'value property should be accessible'
    )
    t.equal(
        typeof el.defaultValue,
        'string',
        'defaultValue property should be accessible'
    )
    el.remove()
})

test('importing MarkdownArea in the browser does not throw',
    async t => {
        let threw = false
        try {
            await import('../src/index.js')
        } catch {
            threw = true
        }
        t.ok(!threw, 'importing MarkdownArea should not throw')
    }
)

test('MarkdownArea exports are defined', t => {
    t.ok(MarkdownArea, 'MarkdownArea is defined')
    t.equal(
        MarkdownArea.TAG,
        'markdown-area',
        'TAG matches element name'
    )
})

test('value property reads and writes textContent', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<markdown-area id="value-rw"></markdown-area>'
    )

    const el = await waitFor('#value-rw') as MdArea

    el.value = 'hello world'
    t.equal(
        el.textContent,
        'hello world',
        'textContent should reflect the value property'
    )
    t.equal(
        el.value,
        'hello world',
        'reading value should return the current textContent'
    )

    el.value = ''
    t.equal(el.textContent, '', 'empty value should clear textContent')
    t.equal(
        el.value,
        '',
        'reading value after clearing should return empty string'
    )
    el.remove()
})

// -- Checklist item 2: authored text -> value and defaultValue --

test('authored text becomes value and defaultValue', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<markdown-area id="authored-text">hello</markdown-area>'
    )

    const el = await waitFor('#authored-text') as MdArea
    t.equal(el.value, 'hello', 'value equals authored text')
    t.equal(
        el.defaultValue,
        'hello',
        'defaultValue equals authored text'
    )
    el.remove()
})

test('setup drops one leading newline', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<markdown-area id="leading-nl">\nhello</markdown-area>'
    )

    const el = await waitFor('#leading-nl') as MdArea
    t.equal(el.value, 'hello', 'leading newline is stripped')
    t.equal(
        el.defaultValue,
        'hello',
        'defaultValue also has leading newline stripped'
    )
    el.remove()
})

test('value and defaultValue preserve leading newlines like a textarea',
    async t => {
        const form = document.createElement('form')
        form.innerHTML = '<markdown-area id="setter-leading-newlines">' +
            'initial</markdown-area><textarea>initial</textarea>'
        document.body.appendChild(form)
        const el = await waitFor('#setter-leading-newlines') as MdArea
        const ta = form.querySelector('textarea')!

        for (const value of ['\nx', '\r\nx', '\n\nx']) {
            const label = JSON.stringify(value)
            el.value = value
            ta.value = value
            t.equal(el.value, ta.value, `value after setting ${label}`)
            el.defaultValue = value
            ta.defaultValue = value
            form.reset()
            // The textarea keeps raw line endings in defaultValue.
            // Its value after reset gives the normalized default.
            t.equal(el.defaultValue, ta.value, `default for ${label}`)
            t.equal(el.value, ta.value, `value after resetting ${label}`)
        }
        el.remove()
        form.remove()
    })

test('values assigned before setup preserve leading newlines', async t => {
    const ta = document.createElement('textarea')
    for (const [i, value] of ['\nx', '\r\nx', '\n\nx'].entries()) {
        const el = document.createElement('markdown-area') as MdArea
        el.id = `early-leading-newlines-${i}`
        el.defaultValue = value
        ta.defaultValue = value
        el.value = value
        ta.value = value
        document.body.appendChild(el)
        await waitFor(`#${el.id}`)
        t.equal(el.value, ta.value, `value for ${JSON.stringify(value)}`)
        t.equal(el.defaultValue, ta.value, 'normalized default matches')
        el.remove()
    }
})

test('setup normalizes CRLF and CR to LF', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<markdown-area id="crlf-norm">a\r\nb\rc</markdown-area>'
    )

    const el = await waitFor('#crlf-norm') as MdArea
    t.equal(
        el.value,
        'a\nb\nc',
        'CRLF and CR normalized to LF'
    )
    el.remove()
})

test('whitespace-only content is kept as the default', async t => {
    for (const [i, text] of [' ', '\t', '  \n  '].entries()) {
        const id = `whitespace-default-${i}`
        document.body.insertAdjacentHTML(
            'beforeend',
            `<markdown-area id="${id}">${text}</markdown-area>`
        )
        const el = await waitFor('#' + id) as MdArea
        t.equal(el.value, text, 'value')
        t.equal(el.defaultValue, text, 'defaultValue')
        el.remove()
    }
})

test('hydrating a server render drops one leading newline', async t => {
    const cases = [['\n\n', '\n'], ['\n\n# T', '\n# T'], ['\nx', 'x']]
    for (const [i, [children, expected]] of cases.entries()) {
        const id = `hydrate-newlines-${i}`
        const form = document.createElement('form')
        const box = document.createElement('div')
        box.innerHTML = MarkdownArea.render({}, {
            attrs:{ id, name:'n' },
            children,
        })
        const unconnected = box.firstElementChild as MdArea
        t.equal(unconnected.value, expected, 'value before upgrade')
        form.appendChild(box)
        document.body.appendChild(form)

        const el = await waitFor('#' + id) as MdArea
        t.equal(el.value, expected, 'value')
        t.equal(el.defaultValue, expected, 'defaultValue')
        t.deepEqual(new FormData(form).getAll('n'), [expected], 'FormData')
        t.ok(
            Array.from(el.childNodes).every(n => !(n instanceof Comment)),
            'no comment is left in the host'
        )
        form.remove()
    }
})

test('a server render with U+0000 hydrates as a textarea would',
    async t => {
        const cases = ['a\u0000b', '\u0000', '```js\n\u0000\n```', '**\u0000**']
        for (const [i, children] of cases.entries()) {
            const id = `hydrate-nul-${i}`
            const form = document.createElement('form')
            const box = document.createElement('div')
            // A <textarea> in markup: its text is read as RCDATA.
            const holder = document.createElement('div')
            holder.innerHTML = '<textarea>' + children.replace(/&/g, '&amp;')
                .replace(/</g, '&lt;') + '</textarea>'
            const twin = holder.firstElementChild as HTMLTextAreaElement
            box.innerHTML = MarkdownArea.render({}, {
                attrs:{ id, name:'n' },
                children,
            })
            form.appendChild(box)
            document.body.appendChild(form)

            const el = await waitFor('#' + id) as MdArea
            t.equal(el.value, twin.value, `${JSON.stringify(children)} value`)
            t.deepEqual(new FormData(form).getAll('n'), [twin.value],
                `${JSON.stringify(children)} FormData`)
            form.remove()
        }
    })

test('a fallback textarea drops only the parser newline', async t => {
    const cases = [['\n\n', '\n'], ['\n\nfoo', '\nfoo'], ['\nx', 'x']]
    for (const [i, [markup, expected]] of cases.entries()) {
        const id = `fb-newlines-${i}`
        const form = document.createElement('form')
        form.innerHTML = `<markdown-area id="${id}" name="n">` +
            `<textarea name="n">${markup}</textarea></markdown-area>`
        document.body.appendChild(form)

        const el = await waitFor('#' + id) as MdArea
        t.equal(el.value, expected, 'value')
        t.equal(el.defaultValue, expected, 'defaultValue')
        t.deepEqual(new FormData(form).getAll('n'), [expected], 'FormData')
        form.remove()
    }
})

// -- Checklist item 3: fallback textarea --

test('fallback textarea supplies defaultValue', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<markdown-area id="fb-textarea">' +
            '<textarea>fallback text</textarea>' +
        '</markdown-area>'
    )

    const el = await waitFor('#fb-textarea') as MdArea
    t.equal(
        el.value,
        'fallback text',
        'value comes from fallback textarea'
    )
    t.equal(
        el.defaultValue,
        'fallback text',
        'defaultValue comes from fallback textarea'
    )
    t.equal(
        el.querySelector('textarea'),
        null,
        'fallback textarea is removed after setup'
    )
    el.remove()
})

test('fallback textarea with HTML entities', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<markdown-area id="fb-entities">' +
            '<textarea>&lt;div&gt; &amp; &quot;hi&quot;</textarea>' +
        '</markdown-area>'
    )

    const el = await waitFor('#fb-entities') as MdArea
    t.equal(
        el.value,
        '<div> & "hi"',
        'angle brackets and ampersands survive literally'
    )
    el.remove()
})

test('fallback textarea takes precedence over text', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<markdown-area id="fb-precedence">' +
            'other text' +
            '<textarea>wins</textarea>' +
        '</markdown-area>'
    )

    const el = await waitFor('#fb-precedence') as MdArea
    t.equal(
        el.value,
        'wins',
        'textarea value takes precedence over other text'
    )
    el.remove()
})

// -- Checklist item 5: value setter and defaultValue behavior --

test('value setter normalizes line endings', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<markdown-area id="val-norm"></markdown-area>'
    )

    const el = await waitFor('#val-norm') as MdArea
    el.value = 'a\r\nb\rc'
    t.equal(el.value, 'a\nb\nc', 'CRLF and CR normalized to LF')
    t.equal(
        el.textContent,
        'a\nb\nc',
        'textContent matches normalized value'
    )
    el.remove()
})

test('value setter does not fire input or change', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<markdown-area id="val-no-ev"></markdown-area>'
    )

    const el = await waitFor('#val-no-ev') as MdArea
    const events:string[] = []
    el.addEventListener('input', () => events.push('input'))
    el.addEventListener('change', () => events.push('change'))

    el.value = 'programmatic'
    await new Promise(r => setTimeout(r, 50))

    t.equal(events.length, 0, 'no events fired on value set')
    el.remove()
})

test('defaultValue setter does not overwrite user edit',
    async t => {
        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="dv-no-clobber">' +
                'initial' +
            '</markdown-area>'
        )

        const el = await waitFor('#dv-no-clobber') as MdArea

        // Simulate a user edit
        el.focus()
        document.execCommand('selectAll')
        document.execCommand('insertText', false, 'user typed')

        el.defaultValue = 'new default'
        t.equal(
            el.defaultValue,
            'new default',
            'defaultValue is updated'
        )
        t.equal(
            el.value,
            'user typed',
            'value still reflects user edit'
        )
        el.remove()
    }
)

// -- Checklist item 6: typing/editing keeps textContent === value --

test('typing updates value and textContent', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<markdown-area id="type-val"></markdown-area>'
    )

    const el = await waitFor('#type-val') as MdArea
    el.focus()
    document.execCommand('insertText', false, 'hello')

    t.equal(el.value, 'hello', 'value reflects typed text')
    t.equal(
        el.textContent,
        'hello',
        'textContent equals value after typing'
    )
    el.remove()
})

test('deleting text updates value', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<markdown-area id="del-val">abc</markdown-area>'
    )

    const el = await waitFor('#del-val') as MdArea
    el.focus()
    document.execCommand('selectAll')
    document.execCommand('insertText', false, 'x')

    t.equal(el.value, 'x', 'value reflects deletion + insert')
    t.equal(el.textContent, 'x', 'textContent matches')
    el.remove()
})

test('HTML-like text survives literally in value', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<markdown-area id="html-literal"></markdown-area>'
    )

    const el = await waitFor('#html-literal') as MdArea
    el.focus()
    document.execCommand(
        'insertText', false, '<div>&amp;</div>'
    )

    t.equal(
        el.value,
        '<div>&amp;</div>',
        'HTML-like text is literal in value'
    )
    t.equal(
        el.textContent,
        '<div>&amp;</div>',
        'textContent matches literal HTML text'
    )
    el.remove()
})

test('Enter inserts LF, not a DOM break', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<markdown-area id="enter-lf"></markdown-area>'
    )

    const el = await waitFor('#enter-lf') as MdArea
    el.focus()
    document.execCommand('insertText', false, 'line1\nline2')

    t.ok(
        el.value.includes('line1\nline2'),
        'value contains LF between lines'
    )
    t.equal(
        el.textContent,
        el.value,
        'textContent equals value'
    )
    t.equal(innerBreaks(el), 0, 'no BR element inserted')
    el.remove()
})

// -- Checklist item 7: exactly one input event per change --

test('typing fires exactly one input event at the host',
    async t => {
        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="input-ev"></markdown-area>'
        )

        const el = await waitFor('#input-ev') as MdArea
        const events:Event[] = []
        el.addEventListener('input', (e) => events.push(e))

        el.focus()
        document.execCommand('insertText', false, 'a')

        t.equal(events.length, 1, 'exactly one input event')
        t.equal(
            events[0].target,
            el,
            'event target is the host element'
        )
        t.equal(
            el.value,
            'a',
            'value is updated when event fires'
        )
        el.remove()
    }
)

test('ancestor listener sees input event', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<div id="input-ancestor-wrap">' +
            '<markdown-area id="input-ancestor">' +
            '</markdown-area>' +
        '</div>'
    )

    const el = await waitFor('#input-ancestor') as MdArea
    const wrap = document.getElementById('input-ancestor-wrap')!
    const events:Event[] = []
    wrap.addEventListener('input', (e) => events.push(e))

    el.focus()
    document.execCommand('insertText', false, 'b')

    t.equal(events.length, 1, 'ancestor sees one input event')
    t.equal(
        events[0].target,
        el,
        'ancestor sees host as target'
    )
    wrap.remove()
})

// -- Checklist item 8: change event on blur --

test('blur fires change when value differs from focus',
    async t => {
        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="change-ev"></markdown-area>'
        )

        const el = await waitFor('#change-ev') as MdArea
        const events:Event[] = []
        el.addEventListener('change', (e) => events.push(e))

        el.focus()
        document.execCommand('insertText', false, 'typed')
        el.blur()

        t.equal(events.length, 1, 'one change event on blur')
        t.equal(
            events[0].target,
            el,
            'change target is the host'
        )
        el.remove()
    }
)

test('blur does not fire change when value unchanged',
    async t => {
        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="no-change">same</markdown-area>'
        )

        const el = await waitFor('#no-change') as MdArea
        const events:Event[] = []
        el.addEventListener('change', (e) => events.push(e))

        el.focus()
        el.blur()

        t.equal(
            events.length,
            0,
            'no change event when value unchanged'
        )
        el.remove()
    }
)

test('programmatic value change does not produce change event',
    async t => {
        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="prog-no-change">' +
            '</markdown-area>'
        )

        const el = await waitFor('#prog-no-change') as MdArea
        const events:Event[] = []
        el.addEventListener('change', (e) => events.push(e))

        el.focus()
        el.value = 'programmatic'
        el.blur()

        t.equal(
            events.length,
            0,
            'no change from programmatic set alone'
        )
        el.remove()
    }
)

test('change at blur matches a textarea after script writes',
    async t => {
        type Op = 'type'|'retype'|'value'|'valueBack'|'valueSame'|
            'setRangeText'|'reset'
        const sequences:Op[][] = [
            ['type', 'reset'],
            ['type', 'value'],
            ['type', 'valueSame'],
            ['value'],
            ['valueSame'],
            ['reset'],
            ['setRangeText'],
            ['type', 'setRangeText'],
            ['setRangeText', 'type'],
            ['value', 'type'],
            ['value', 'type', 'reset'],
            ['value', 'type', 'value'],
            ['type', 'value', 'type'],
            ['setRangeText', 'type', 'reset'],
            ['type', 'valueBack', 'value'],
            ['type', 'valueBack'],
            ['retype', 'reset'],
            ['value', 'retype', 'reset'],
            ['type', 'retype', 'value'],
        ]

        document.body.insertAdjacentHTML(
            'beforeend',
            '<form id="change-parity-host">' +
            '<markdown-area id="change-parity">d</markdown-area>' +
            '</form>' +
            '<form id="change-parity-twin">' +
            '<textarea id="change-parity-ta">d</textarea>' +
            '</form>'
        )
        const el = await waitFor('#change-parity') as MdArea
        const ta = document.getElementById(
            'change-parity-ta'
        ) as HTMLTextAreaElement

        type Target = HTMLTextAreaElement|MdArea
        async function run (target:Target, ops:Op[]):Promise<number> {
            target.value = 'd'
            let changes = 0
            const count = () => { changes++ }
            target.addEventListener('change', count)
            target.focus()
            for (const op of ops) {
                // A caret the browser moved is seen after a task.
                await new Promise(resolve => setTimeout(resolve, 0))
                if (op === 'type') {
                    userEdit('insertText', false, 'a')
                } else if (op === 'retype') {
                    // Typing the selected text over itself.
                    const text = target.value
                    target.select()
                    await new Promise(resolve => setTimeout(resolve, 0))
                    userEdit('insertText', false, text)
                } else if (op === 'valueBack') {
                    target.value = 'd'
                } else if (op === 'value') {
                    target.value = 'x'
                } else if (op === 'valueSame') {
                    // eslint-disable-next-line no-self-assign
                    target.value = target.value
                } else if (op === 'setRangeText') {
                    target.setRangeText('b', 0, 0)
                } else {
                    (target.closest('form') as HTMLFormElement).reset()
                }
            }
            target.blur()
            target.removeEventListener('change', count)
            return changes
        }

        for (const ops of sequences) {
            const expected = await run(ta, ops)
            const actual = await run(el, ops)
            t.equal(
                actual,
                expected,
                `change events for ${ops.join(', ')}: ` +
                    `textarea ${expected}`
            )
        }

        document.getElementById('change-parity-host')!.remove()
        document.getElementById('change-parity-twin')!.remove()
    }
)

// -- Checklist item 9: Tab does not insert text --

test('Tab does not insert text into the editor', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<markdown-area id="tab-nav"></markdown-area>'
    )

    const el = await waitFor('#tab-nav') as MdArea
    el.focus()
    document.execCommand('insertText', false, 'before')

    el.dispatchEvent(new KeyboardEvent('keydown', {
        key:'Tab',
        bubbles:true,
    }))

    t.equal(
        el.value,
        'before',
        'Tab does not insert any text'
    )
    el.remove()
})

// -- Ticket 02: caret preservation after re-styling --

test('caret position preserved after rAF re-style', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<markdown-area id="caret-restyle"></markdown-area>'
    )

    const el = await waitFor('#caret-restyle') as MdArea
    el.focus()
    document.execCommand('insertText', false, 'hello *world*')

    await new Promise(r => requestAnimationFrame(r))
    await new Promise(r => requestAnimationFrame(r))

    const sel = document.getSelection()
    if (sel && sel.rangeCount > 0) {
        const range = sel.getRangeAt(0)
        t.ok(
            el.contains(range.startContainer),
            'caret is still inside the host after re-style'
        )
    }

    t.equal(
        el.value,
        'hello *world*',
        'value preserved after re-style'
    )
    el.remove()
})

test('caret at token boundary preserved', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<markdown-area id="caret-boundary"></markdown-area>'
    )

    const el = await waitFor('#caret-boundary') as MdArea
    el.focus()
    document.execCommand('insertText', false, '**bold**more')

    await new Promise(r => requestAnimationFrame(r))
    await new Promise(r => requestAnimationFrame(r))

    t.equal(
        el.value,
        '**bold**more',
        'value at token boundary correct'
    )
    t.equal(
        el.textContent,
        el.value,
        'textContent matches value after boundary edit'
    )
    el.remove()
})

test('caret after a newline that ends a span lands on the next line',
    async t => {
        // Typing ``` then Enter renders two newlines inside the fence
        // span. When the span is a block, as in the demo, the next
        // character must not land on the fence line.
        const unstyle = useStylesheet()
        const block = document.createElement('style')
        block.textContent =
            '#caret-span-newline .md-fenced-code { display: block }'
        document.head.appendChild(block)
        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="caret-span-newline"></markdown-area>'
        )
        const el = await waitFor('#caret-span-newline') as MdArea
        const frames = async () => {
            await new Promise(r => requestAnimationFrame(r))
            await new Promise(r => requestAnimationFrame(r))
        }
        el.focus()
        userEdit('insertText', false, '```')
        await frames()
        userEdit('insertLineBreak')
        await frames()
        userEdit('insertText', false, 'x')

        t.equal(el.value, '```\nx', 'the character starts line two')
        t.equal(el.selectionStart, 5, 'the caret follows it')
        el.remove()
        block.remove()
        unstyle()
    })

test('caret restored after a newline that ends a block span',
    async t => {
        // A heading span ends with its newline. When the span is a
        // block, a caret restored to the end of that text is drawn
        // before the newline, so typing landed on the heading line.
        const unstyle = useStylesheet()
        const block = document.createElement('style')
        block.textContent =
            '#caret-block-end .md-heading { display: block }'
        document.head.appendChild(block)
        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="caret-block-end"></markdown-area>'
        )
        const el = await waitFor('#caret-block-end') as MdArea
        el.value = '# a\nb'
        el.focus()
        el.setSelectionRange(4, 4)
        userEdit('insertText', false, 'x')

        t.equal(el.value, '# a\nxb', 'the character starts line two')
        el.remove()
        block.remove()
        unstyle()
    })

test('forward Delete removes the last character of an unclosed fence',
    async t => {
        // A block fence span, as in the demo, puts a character left
        // outside it on its own line, where Delete cannot reach it.
        const unstyle = useStylesheet()
        const block = document.createElement('style')
        block.textContent =
            '#fence-last-char .md-fenced-code { display: block }'
        document.head.appendChild(block)
        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="fence-last-char"></markdown-area>'
        )
        const el = await waitFor('#fence-last-char') as MdArea
        el.value = '```\n(>'
        el.focus()
        el.setSelectionRange(5, 5)
        userEdit('forwardDelete')

        t.equal(el.value, '```\n(', 'the last character is removed')
        el.remove()
        block.remove()
        unstyle()
    })

test('supplementary Unicode character offsets', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<markdown-area id="caret-emoji"></markdown-area>'
    )

    const el = await waitFor('#caret-emoji') as MdArea
    el.focus()
    document.execCommand(
        'insertText', false, '\u{1F600} *em*'
    )

    await new Promise(r => requestAnimationFrame(r))
    await new Promise(r => requestAnimationFrame(r))

    t.ok(
        el.value.includes('\u{1F600}'),
        'supplementary char preserved in value'
    )
    t.ok(
        el.value.includes('*em*'),
        'emphasis markers preserved after emoji'
    )
    t.equal(
        el.textContent,
        el.value,
        'textContent matches value with emoji'
    )
    el.remove()
})

// -- Ticket 02: rAF batching --

test('multiple edits before rAF coalesce', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<markdown-area id="raf-batch"></markdown-area>'
    )

    const el = await waitFor('#raf-batch') as MdArea
    const inputEvents:Event[] = []
    el.addEventListener('input', (e) => inputEvents.push(e))

    el.focus()
    document.execCommand('insertText', false, 'a')
    document.execCommand('insertText', false, 'b')
    document.execCommand('insertText', false, 'c')

    t.equal(
        inputEvents.length,
        3,
        'three input events fired synchronously'
    )
    t.equal(
        el.value,
        'abc',
        'all edits reflected in value before rAF'
    )

    await new Promise(r => requestAnimationFrame(r))
    await new Promise(r => requestAnimationFrame(r))

    t.equal(
        el.value,
        'abc',
        'value preserved after rAF re-style'
    )
    t.equal(
        el.textContent,
        'abc',
        'textContent matches after batched re-style'
    )
    el.remove()
})

// -- Ticket 02: composition handling --

test('composition flags prevent re-style during compose',
    async t => {
        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="compose-guard">' +
            '</markdown-area>'
        )

        const el = await waitFor('#compose-guard') as MdArea
        el.focus()
        document.execCommand('insertText', false, 'before ')

        el.dispatchEvent(
            new CompositionEvent('compositionstart', {
                bubbles:true,
            })
        )

        document.execCommand('insertText', false, 'composing')

        await new Promise(r => requestAnimationFrame(r))
        await new Promise(r => requestAnimationFrame(r))

        t.ok(
            el.value.includes('composing'),
            'composing text visible in value'
        )

        el.dispatchEvent(
            new CompositionEvent('compositionend', {
                bubbles:true,
            })
        )

        await new Promise(r => requestAnimationFrame(r))
        await new Promise(r => requestAnimationFrame(r))

        t.equal(
            el.textContent,
            el.value,
            'textContent matches value after compositionend'
        )
        el.remove()
    }
)

// -- An IME composition is left alone --

function compose (el:Element, type:'start'|'end'):void {
    el.dispatchEvent(new CompositionEvent(`composition${type}`, {
        bubbles:true,
    }))
}

async function twoFrames ():Promise<void> {
    await new Promise(resolve => requestAnimationFrame(resolve))
    await new Promise(resolve => requestAnimationFrame(resolve))
}

async function composingHost (id:string, attrs = ''):Promise<MdArea> {
    document.body.insertAdjacentHTML(
        'beforeend',
        `<markdown-area id="${id}" ${attrs}></markdown-area>`
    )
    const el = await waitFor(`#${id}`) as MdArea
    el.focus()
    return el
}

test('a re-style queued before a composition writes nothing',
    async t => {
        const el = await composingHost('compose-queued')
        userEdit('insertText', false, '*')
        compose(el, 'start')

        const writes = new MutationObserver(() => {})
        writes.observe(el, {
            childList:true,
            characterData:true,
            subtree:true,
        })
        await twoFrames()
        t.equal(writes.takeRecords().length, 0, 'no write while composing')
        writes.disconnect()

        compose(el, 'end')
        await twoFrames()
        t.ok(el.querySelector('span'), 're-styled after the composition')
        el.remove()
    }
)

test('a line break during a composition is one newline', async t => {
    const unstyle = useStylesheet()
    const el = await composingHost('compose-break')
    for (const value of ['', 'ab\n', '```hm\n\n']) {
        el.value = value
        el.setSelectionRange(value.length, value.length)
        await twoFrames()
        compose(el, 'start')
        userEdit('insertText', false, 'a')
        await new Promise(resolve => setTimeout(resolve, 0))
        userEdit('insertLineBreak')
        t.equal(el.value, value + 'a\n', 'after the break')
        await new Promise(resolve => setTimeout(resolve, 0))
        userEdit('insertText', false, 'b')
        t.equal(el.value, value + 'a\nb', 'the next text is on its line')
        compose(el, 'end')
        await twoFrames()
        t.equal(el.value, value + 'a\nb', 'after the composition')
        el.dispatchEvent(undoKey())
        t.equal(el.value, value, 'one undo step')
    }
    el.remove()
    unstyle()
})

test('maxlength waits for the composition to end', async t => {
    const el = await composingHost('compose-max', 'maxlength="4"')
    userEdit('insertText', false, 'ad')
    el.setSelectionRange(1, 1)
    await new Promise(resolve => setTimeout(resolve, 0))
    let inputs = 0
    el.addEventListener('input', () => inputs++)

    compose(el, 'start')
    userEdit('insertText', false, 'xyz')
    await twoFrames()
    t.equal(el.value, 'axyzd', 'nothing is cut while composing')

    compose(el, 'end')
    t.equal(el.value, 'axyd', 'the composed text is cut at its end')
    t.equal(el.selectionStart, 3, 'caret after the kept text')
    t.equal(inputs, 2, 'the page hears of the cut')
    el.dispatchEvent(undoKey())
    t.equal(el.value, 'ad', 'undo gives the value before')
    el.dispatchEvent(redoKeyShift())
    t.equal(el.value, 'axyd', 'no step over the limit')
    el.remove()
})

const ABANDONED:[string, (el:MdArea) => void, (el:MdArea) => void][] = [
    ['blur', el => el.blur(), () => {}],
    ['disconnect', el => el.remove(), el => document.body.append(el)],
    [
        'disabled',
        el => el.setAttribute('disabled', ''),
        el => el.removeAttribute('disabled'),
    ],
    [
        'readonly',
        el => el.setAttribute('readonly', ''),
        el => el.removeAttribute('readonly'),
    ],
]

for (const [how, lose, regain] of ABANDONED) {
    test(`a composition abandoned by ${how} is over`, async t => {
        const el = await composingHost(`compose-lost-${how}`)
        compose(el, 'start')
        lose(el)
        await twoFrames()
        regain(el)
        await twoFrames()

        el.focus()
        el.setSelectionRange(0, 0)
        document.execCommand('insertText', false, '- a\n**b**')
        t.equal(el.value, '- a\n**b**', 'script insert keeps newlines')
        await twoFrames()
        t.ok(el.querySelector('span'), 're-styled')

        el.setSelectionRange(3, 3)
        el.dispatchEvent(new KeyboardEvent('keydown', {
            key:'Enter',
            bubbles:true,
            cancelable:true,
        }))
        t.equal(el.value, '- a\n- \n**b**', 'Enter continues the list')
        el.remove()
    })
}

for (const max of [2, 100]) {
    test(`abandoning a composition leaves focus, maxlength ${max}`,
        async t => {
            const el = await composingHost(
                `compose-focus-${max}`,
                `maxlength="${max}"`
            )
            const other = document.createElement('button')
            document.body.append(other)
            compose(el, 'start')
            userEdit('insertText', false, '**a**')
            other.focus()
            t.equal(document.activeElement, other, 'focus stays at once')
            await twoFrames()
            t.equal(document.activeElement, other, 'and after the re-style')
            t.equal(el.value, '**a**'.slice(0, max), 'the value is cut')
            t.equal(el.selectionStart, Math.min(max, 5), 'caret is kept')
            other.remove()
            el.remove()
        }
    )
}

test('a composition abandoned over maxlength is cut', async t => {
    const el = await composingHost('compose-lost-max', 'maxlength="2"')
    compose(el, 'start')
    userEdit('insertText', false, 'abc')
    el.blur()
    t.equal(el.value, 'ab', 'cut when the composition is lost')
    el.remove()
})

// -- A committed composition is one undo step --

/**
 * One update as an IME sends it: the browser replaces the composed range
 * and fires `input` with `insertCompositionText`.
 */
function imeUpdate (el:MdArea, from:number, text:string):void {
    el.setSelectionRange(from, el.selectionEnd)
    const swallow = (e:Event) => e.stopImmediatePropagation()
    window.addEventListener('input', swallow, { capture:true })
    userEdit('insertText', false, text)
    window.removeEventListener('input', swallow, { capture:true })
    el.dispatchEvent(new InputEvent('input', {
        inputType:'insertCompositionText',
        data:text,
        bubbles:true,
    }))
}

async function composeAfter (
    id:string,
    before:string,
    updates:string[],
):Promise<MdArea> {
    const el = await composingHost(id)
    userEdit('insertText', false, before)
    await nextTask()
    compose(el, 'start')
    for (const text of updates) imeUpdate(el, before.length, text)
    return el
}

test('a composition is one undo step', async t => {
    const el = await composeAfter('compose-step', 'hi ', ['b', 'br', 'bro'])
    compose(el, 'end')
    el.dispatchEvent(undoKey())
    t.equal(el.value, 'hi ', 'one undo takes back the whole composition')
    t.equal(el.selectionStart, 3, 'caret from before the composition')
    el.dispatchEvent(redoKeyShift())
    t.equal(el.value, 'hi bro', 'redo gives the committed text')
    el.dispatchEvent(undoKey())
    el.dispatchEvent(undoKey())
    t.equal(el.value, '', 'no partial string before it')
    el.remove()
})

test('equal composition updates add no undo step', async t => {
    const el = await composeAfter('compose-equal', '', ['a', 'a'])
    compose(el, 'end')
    el.dispatchEvent(undoKey())
    t.equal(el.value, '', 'one undo')
    el.dispatchEvent(redoKeyShift())
    t.equal(el.value, 'a', 'one redo')
    el.remove()
})

test('history commands wait for the composition to end', async t => {
    const el = await composeAfter('compose-undo', 'x ', ['b', 'br'])
    el.dispatchEvent(undoKey())
    t.equal(el.value, 'x br', 'undo key does nothing while composing')
    t.ok(historyCommand(el, 'historyUndo'), 'native undo is cancelled')
    t.equal(el.value, 'x br', 'historyUndo does nothing while composing')
    const bold = new KeyboardEvent('keydown', {
        key:'b',
        ctrlKey:true,
        bubbles:true,
        cancelable:true,
    })
    el.dispatchEvent(bold)
    t.equal(el.value, 'x br', 'no formatting while composing')
    compose(el, 'end')
    el.dispatchEvent(undoKey())
    t.equal(el.value, 'x ', 'undo after it takes back the composition')
    el.remove()
})

for (const [how, lose, regain] of ABANDONED) {
    test(`undo after a composition abandoned by ${how}`, async t => {
        const el = await composeAfter(
            `compose-undo-${how}`,
            'x ',
            ['b', 'br'],
        )
        lose(el)
        await twoFrames()
        regain(el)
        await twoFrames()
        el.focus()
        el.dispatchEvent(undoKey())
        t.equal(el.value, 'x ', 'back to the value before it')
        el.dispatchEvent(redoKeyShift())
        t.equal(el.value, 'x br', 'redo gives what was left')
        el.remove()
    })
}

// -- Ticket 02: hydration of server-rendered markup --

test('hydrating server-rendered markup recovers value',
    async t => {
        // Simulate server-rendered markup by inserting HTML with
        // span-wrapped content (what MarkdownArea.render produces)
        const { renderPreview } = await import(
            '../src/live-preview.js'
        )
        const defaultText = 'hello **bold** *em*'
        const innerHtml = renderPreview(defaultText)

        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="hydrate-ssr">' +
                innerHtml +
            '</markdown-area>'
        )

        const el = await waitFor('#hydrate-ssr') as MdArea
        t.equal(
            el.value,
            defaultText,
            'value recovered from server-rendered markup'
        )
        t.equal(
            el.defaultValue,
            defaultText,
            'defaultValue matches server-rendered text'
        )
        el.remove()
    }
)

test('hydrated element accepts edits', async t => {
    const { renderPreview } = await import(
        '../src/live-preview.js'
    )
    const defaultText = 'initial'
    const innerHtml = renderPreview(defaultText)

    document.body.insertAdjacentHTML(
        'beforeend',
        '<markdown-area id="hydrate-edit">' +
            innerHtml +
        '</markdown-area>'
    )

    const el = await waitFor('#hydrate-edit') as MdArea
    el.focus()
    document.execCommand('selectAll')
    document.execCommand('insertText', false, 'edited')

    t.equal(
        el.value,
        'edited',
        'value reflects edit after hydration'
    )
    t.equal(
        el.textContent,
        'edited',
        'textContent matches after edit'
    )
    el.remove()
})

test('hydrated element with HTML-sensitive text', async t => {
    const { renderPreview } = await import(
        '../src/live-preview.js'
    )
    const defaultText = '<b>not bold</b> & "quotes"'
    const innerHtml = renderPreview(defaultText)

    document.body.insertAdjacentHTML(
        'beforeend',
        '<markdown-area id="hydrate-html">' +
            innerHtml +
        '</markdown-area>'
    )

    const el = await waitFor('#hydrate-html') as MdArea
    t.equal(
        el.value,
        defaultText,
        'HTML-sensitive text recovered from hydration'
    )
    el.remove()
})

// -- Checklist item 4: undefined-host CSS, fallback FormData --
// Manual checks (CSS not loaded in test runner):
// 1. Load page with JS disabled; verify fallback textarea is visible.
// 2. Submit form with JS disabled; verify textarea name=value in
//    FormData.
// The :not(:defined) { display:none } rule has been removed so the
// fallback textarea is visible before upgrade.

// -- Ticket 07: Form participation and submission --

test('named host contributes value to FormData', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<form id="fd-form">' +
            '<markdown-area id="fd-host" name="body">' +
                'hello' +
            '</markdown-area>' +
        '</form>'
    )

    await waitFor('#fd-host')
    const form = document.getElementById('fd-form') as
        HTMLFormElement
    const fd = new FormData(form)

    t.equal(
        fd.get('body'),
        'hello',
        'FormData includes value under name'
    )
    form.remove()
})

test('unnamed host contributes no FormData entry', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<form id="fd-unnamed-form">' +
            '<markdown-area id="fd-unnamed">content' +
            '</markdown-area>' +
        '</form>'
    )

    await waitFor('#fd-unnamed')
    const form = document.getElementById('fd-unnamed-form') as
        HTMLFormElement
    const fd = new FormData(form)
    const entries = [...fd.entries()]

    t.equal(
        entries.length,
        0,
        'unnamed host contributes no entry'
    )
    form.remove()
})

test('name property exposes the name attribute', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<form id="name-form">' +
            '<markdown-area id="name-host" name="note">' +
            '</markdown-area>' +
        '</form>'
    )

    const el = await waitFor('#name-host') as MdArea &
        { name:string }
    t.equal(el.name, 'note', 'name property reads attribute')

    el.name = 'memo'
    t.equal(
        el.getAttribute('name'),
        'memo',
        'name setter updates attribute'
    )
    const form = document.getElementById('name-form') as
        HTMLFormElement
    const fd = new FormData(form)
    t.equal(
        fd.get('memo'),
        '',
        'FormData uses updated name'
    )
    form.remove()
})

test('form property exposes the associated form', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<form id="assoc-form">' +
            '<markdown-area id="assoc-host" name="x">' +
            '</markdown-area>' +
        '</form>'
    )

    const el = await waitFor('#assoc-host') as MdArea &
        { form:HTMLFormElement|null }
    const form = document.getElementById('assoc-form') as
        HTMLFormElement
    t.equal(el.form, form, 'form property exposes the form')
    form.remove()
})

// -- disabled --

test('disabled host is not editable', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<form id="dis-form">' +
            '<markdown-area id="dis-host" name="d"' +
                ' disabled>initial' +
            '</markdown-area>' +
        '</form>'
    )

    const el = await waitFor('#dis-host') as MdArea
    t.equal(
        el.hasAttribute('contenteditable'),
        false,
        'disabled host has no contenteditable'
    )

    el.focus()
    document.execCommand('insertText', false, 'nope')
    t.equal(
        el.value,
        'initial',
        'typing into disabled host does not change value'
    )
    el.remove()
})

test('disabled host excluded from FormData', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<form id="dis-fd-form">' +
            '<markdown-area id="dis-fd" name="d"' +
                ' disabled>val' +
            '</markdown-area>' +
        '</form>'
    )

    await waitFor('#dis-fd')
    const form = document.getElementById('dis-fd-form') as
        HTMLFormElement
    const fd = new FormData(form)

    t.equal(
        fd.has('d'),
        false,
        'disabled host excluded from FormData'
    )
    form.remove()
})

test('enabling a disabled host restores editability',
    async t => {
        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="dis-enable" disabled>' +
            '</markdown-area>'
        )

        const el = await waitFor('#dis-enable') as MdArea
        t.equal(
            el.hasAttribute('contenteditable'),
            false,
            'initially not editable'
        )

        el.removeAttribute('disabled')
        await new Promise(r => setTimeout(r, 50))

        t.equal(
            el.getAttribute('contenteditable'),
            'plaintext-only',
            'contenteditable restored after enabling'
        )
        el.remove()
    }
)

test('fieldset-disabled host is not editable', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<form id="fs-dis-form">' +
            '<fieldset disabled>' +
                '<markdown-area id="fs-dis" name="f">' +
                    'inside' +
                '</markdown-area>' +
            '</fieldset>' +
        '</form>'
    )

    const el = await waitFor('#fs-dis') as MdArea
    t.equal(
        el.hasAttribute('contenteditable'),
        false,
        'fieldset-disabled host has no contenteditable'
    )

    const form = document.getElementById('fs-dis-form') as
        HTMLFormElement
    const fd = new FormData(form)
    t.equal(
        fd.has('f'),
        false,
        'fieldset-disabled host excluded from FormData'
    )
    form.remove()
})

// -- locked hosts --

function scriptHost (id:string, attrs:string[] = []):MdAreaValidity {
    const el = document.createElement('markdown-area') as
        unknown as MdAreaValidity
    el.id = id
    for (const attr of attrs) el.setAttribute(attr, '')
    return el
}

/** Focus the host and try a page's edit at its start. */
function tryScriptInsert (el:MdAreaValidity):void {
    el.focus()
    el.setSelectionRange(0, 0)
    document.execCommand('insertText', false, 'nope')
}

function lockedOut (t:Test, el:MdAreaValidity, what:string):void {
    t.equal(el.hasAttribute('contenteditable'), false,
        `${what}: not contenteditable`)
    t.equal(el.getAttribute('tabindex'), null, `${what}: no tabindex`)
    tryScriptInsert(el)
    t.equal(el.value, '', `${what}: a script insert changes nothing`)
}

test('a host disabled before it connects is locked', async t => {
    const el = scriptHost('lock-dis', ['disabled'])
    document.body.appendChild(el)
    lockedOut(t, el, 'disabled before connect')

    el.remove()
    await nextTask()
    document.body.appendChild(el)
    lockedOut(t, el, 're-inserted while disabled')
    el.remove()

    const both = scriptHost('lock-dis-ro', ['disabled', 'readonly'])
    document.body.appendChild(both)
    lockedOut(t, both, 'disabled and readonly')
    both.remove()

    const fieldset = document.createElement('fieldset')
    fieldset.disabled = true
    document.body.appendChild(fieldset)
    const inside = scriptHost('lock-fs')
    fieldset.appendChild(inside)
    lockedOut(t, inside, 'connected in a disabled fieldset')
    fieldset.remove()
})

test('readonly added while the host is detached locks it', async t => {
    const el = scriptHost('lock-ro-detached')
    document.body.appendChild(el)
    el.remove()
    await nextTask()
    el.setAttribute('readonly', '')
    document.body.appendChild(el)

    t.equal(el.hasAttribute('contenteditable'), false,
        'not contenteditable')
    t.equal(el.getAttribute('tabindex'), '0', 'has the element tabindex')
    tryScriptInsert(el)
    t.equal(el.value, '', 'a script insert changes nothing')
    el.remove()
})

test('readonly refuses an edit made in the same task', async t => {
    const el = scriptHost('lock-ro-task')
    document.body.appendChild(el)
    el.value = 'ab'
    el.focus()
    el.setSelectionRange(2, 2)
    await nextTask()

    el.setAttribute('readonly', '')
    document.execCommand('insertText', false, 'XY')
    t.equal(el.value, 'ab', 'a script insert changes nothing')
    userEdit('insertText', false, 'Z')
    t.equal(el.value, 'ab', 'a native edit changes nothing')

    el.removeAttribute('readonly')
    el.focus()
    el.setSelectionRange(2, 2)
    document.execCommand('insertText', false, 'c')
    t.equal(el.value, 'abc', 'editable again in the same task')
    el.remove()
})

test('constraint attributes update validity in the same task', t => {
    const el = scriptHost('lock-constraints')
    document.body.appendChild(el)

    el.setAttribute('required', '')
    t.equal(el.validity.valueMissing, true, 'required')
    el.removeAttribute('required')
    t.equal(el.validity.valueMissing, false, 'required removed')

    el.value = 'abc'
    el.setAttribute('minlength', '5')
    t.equal(el.validity.tooShort, true, 'minlength')
    el.removeAttribute('minlength')
    t.equal(el.validity.tooShort, false, 'minlength removed')

    el.setAttribute('maxlength', '2')
    t.equal(el.validity.tooLong, true, 'maxlength')
    el.setAttribute('maxlength', '9')
    t.equal(el.validity.tooLong, false, 'maxlength raised')
    el.remove()
})

test('the element tabindex stays its own across a re-insert', async t => {
    const el = scriptHost('lock-own-tab', ['readonly'])
    document.body.appendChild(el)
    el.remove()
    await nextTask()
    document.body.appendChild(el)
    t.equal(el.getAttribute('tabindex'), '0', 'readonly has a tabindex')

    el.removeAttribute('readonly')
    await nextTask()
    t.equal(el.getAttribute('tabindex'), null, 'gone once writable')
    el.remove()
})

test('an author tabindex survives a re-insert', async t => {
    const el = scriptHost('lock-author-tab', ['readonly'])
    document.body.appendChild(el)
    el.remove()
    await nextTask()
    // Written while detached, over the element's own.
    el.setAttribute('tabindex', '0')
    document.body.appendChild(el)
    el.removeAttribute('readonly')
    await nextTask()
    t.equal(el.getAttribute('tabindex'), '0', 'the page tabindex stays')
    el.remove()
})

// -- readonly --

test('readonly host rejects user edits', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<markdown-area id="ro-edit" readonly>' +
            'original' +
        '</markdown-area>'
    )

    const el = await waitFor('#ro-edit') as MdArea
    t.equal(
        el.hasAttribute('contenteditable'),
        false,
        'readonly host has no contenteditable'
    )

    el.focus()
    document.execCommand('insertText', false, 'nope')
    t.equal(
        el.value,
        'original',
        'typing into readonly host does not change value'
    )
    el.remove()
})

test('readonly host is focusable', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<markdown-area id="ro-focus" readonly>' +
            'text' +
        '</markdown-area>'
    )

    const el = await waitFor('#ro-focus') as MdArea
    el.focus()
    t.equal(
        document.activeElement,
        el,
        'readonly host can receive focus'
    )
    el.remove()
})

test('readonly host contributes to FormData', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<form id="ro-form">' +
            '<markdown-area id="ro-fd" name="ro"' +
                ' readonly>data' +
            '</markdown-area>' +
        '</form>'
    )

    await waitFor('#ro-fd')
    const form = document.getElementById('ro-form') as
        HTMLFormElement
    const fd = new FormData(form)
    t.equal(
        fd.get('ro'),
        'data',
        'readonly host contributes value to FormData'
    )
    form.remove()
})

// -- form.reset() --

test('form.reset() restores stored default value', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<form id="reset-form">' +
            '<markdown-area id="reset-host" name="r">' +
                'default text' +
            '</markdown-area>' +
        '</form>'
    )

    const el = await waitFor('#reset-host') as MdArea
    el.focus()
    document.execCommand('selectAll')
    document.execCommand('insertText', false, 'edited')

    t.equal(el.value, 'edited', 'value changed by user')

    const form = document.getElementById('reset-form') as
        HTMLFormElement
    form.reset()

    t.equal(
        el.value,
        'default text',
        'value restored to default after reset'
    )
    t.equal(
        el.textContent,
        'default text',
        'textContent matches default after reset'
    )
    form.remove()
})

test('undo after form.reset() and an edit gives the reset value',
    async t => {
        document.body.insertAdjacentHTML(
            'beforeend',
            '<form id="reset-undo-form">' +
                '<markdown-area id="reset-undo" name="r">' +
                    'D' +
                '</markdown-area>' +
            '</form>'
        )

        const el = await waitFor('#reset-undo') as MdArea
        const form = document.getElementById('reset-undo-form') as
            HTMLFormElement
        el.value = 'A'
        el.focus()
        el.setSelectionRange(1, 1)
        document.execCommand('insertText', false, 'b')
        form.reset()
        el.setSelectionRange(1, 1)
        document.execCommand('insertText', false, 'c')
        t.equal(el.value, 'Dc', 'edited after reset')

        el.dispatchEvent(undoKey())
        t.equal(el.value, 'D', 'undo gives the value reset left')
        form.remove()
    })

test('undo after a state restore and an edit gives the restored value',
    async t => {
        document.body.insertAdjacentHTML(
            'beforeend',
            '<form id="restore-undo-form">' +
                '<markdown-area id="restore-undo" name="r">' +
                    'orig' +
                '</markdown-area>' +
            '</form>'
        )

        const el = await waitFor('#restore-undo') as MdArea
        ;(el as any).formStateRestoreCallback('restored', 'restore')
        el.focus()
        el.setSelectionRange(8, 8)
        document.execCommand('insertText', false, 'X')
        t.equal(el.value, 'restoredX', 'edited after restore')

        el.dispatchEvent(undoKey())
        t.equal(el.value, 'restored', 'undo gives the restored value')
        document.getElementById('restore-undo-form')!.remove()
    })

test('form.reset() uses updated defaultValue', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<form id="reset-dv-form">' +
            '<markdown-area id="reset-dv" name="r">' +
                'original' +
            '</markdown-area>' +
        '</form>'
    )

    const el = await waitFor('#reset-dv') as MdArea
    el.defaultValue = 'new default'
    el.focus()
    document.execCommand('selectAll')
    document.execCommand('insertText', false, 'edited')

    const form = document.getElementById('reset-dv-form') as
        HTMLFormElement
    form.reset()

    t.equal(
        el.value,
        'new default',
        'reset uses the updated defaultValue'
    )
    form.remove()
})

test('form.reset() does not fire input or change', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<form id="reset-ev-form">' +
            '<markdown-area id="reset-ev" name="r">' +
                'default' +
            '</markdown-area>' +
        '</form>'
    )

    const el = await waitFor('#reset-ev') as MdArea
    el.focus()
    document.execCommand('selectAll')
    document.execCommand('insertText', false, 'edited')
    el.blur()

    const events:string[] = []
    el.addEventListener('input', () => events.push('input'))
    el.addEventListener('change', () => events.push('change'))

    const form = document.getElementById('reset-ev-form') as
        HTMLFormElement
    form.reset()

    await new Promise(r => setTimeout(r, 50))

    t.equal(
        events.length,
        0,
        'no input or change events from reset'
    )
    form.remove()
})

test('form.reset() preserves live preview spans', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<form id="reset-preview-form">' +
            '<markdown-area id="reset-preview" name="r">' +
                '**bold**' +
            '</markdown-area>' +
        '</form>'
    )

    const el = await waitFor('#reset-preview') as MdArea
    t.ok(
        el.querySelector('span'),
        'has preview spans before edit'
    )

    el.focus()
    document.execCommand('selectAll')
    document.execCommand('insertText', false, 'plain')

    const form = document.getElementById(
        'reset-preview-form'
    ) as HTMLFormElement
    form.reset()

    t.equal(el.value, '**bold**', 'value restored')
    t.ok(
        el.querySelector('span'),
        'live preview spans present after reset'
    )
    form.remove()
})

// -- form state restore --

test('formStateRestoreCallback restores value', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<form id="restore-form">' +
            '<markdown-area id="restore-host" name="r">' +
                'original' +
            '</markdown-area>' +
        '</form>'
    )

    const el = await waitFor('#restore-host') as MdArea
    const events:string[] = []
    el.addEventListener('input', () => events.push('input'))
    el.addEventListener('change', () => events.push('change'))

    ;(el as any).formStateRestoreCallback(
        'restored text',
        'restore'
    )

    t.equal(
        el.value,
        'restored text',
        'value restored from callback'
    )
    t.equal(
        el.textContent,
        'restored text',
        'textContent matches restored value'
    )

    const form = document.getElementById('restore-form') as
        HTMLFormElement
    const fd = new FormData(form)
    t.equal(
        fd.get('r'),
        'restored text',
        'FormData reflects restored value'
    )

    await new Promise(r => setTimeout(r, 50))
    t.equal(
        events.length,
        0,
        'no events from restore callback'
    )
    form.remove()
})

test('formStateRestoreCallback keeps a leading newline', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<form id="restore-newline-form">' +
            '<markdown-area id="restore-newline" name="r">' +
                'x' +
            '</markdown-area>' +
        '</form>'
    )

    const el = await waitFor('#restore-newline') as MdArea
    const form = document.getElementById('restore-newline-form') as
        HTMLFormElement

    // A user can type a newline at the start, so the saved state can
    // start with one. Restoring it must give the same value back.
    ;(el as any).formStateRestoreCallback('\nrestored', 'restore')

    t.equal(el.value, '\nrestored', 'leading newline kept')
    t.equal(
        new FormData(form).get('r'),
        '\nrestored',
        'FormData holds the restored state'
    )
    form.remove()
})

test('formStateRestoreCallback preserves live preview', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<form id="restore-preview-form">' +
            '<markdown-area id="restore-preview" name="r">' +
                'plain' +
            '</markdown-area>' +
        '</form>'
    )

    const el = await waitFor('#restore-preview') as MdArea

    ;(el as any).formStateRestoreCallback(
        '**bold**',
        'restore'
    )

    t.equal(el.value, '**bold**', 'value restored')
    t.ok(
        el.querySelector('span'),
        'live preview spans present after restore'
    )
    const form = document.getElementById(
        'restore-preview-form'
    ) as HTMLFormElement
    form.remove()
})

// -- moving between forms --

test('moving host between forms preserves value', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<form id="move-form1">' +
            '<markdown-area id="move-host" name="m">' +
                'content' +
            '</markdown-area>' +
        '</form>' +
        '<form id="move-form2"></form>'
    )

    const el = await waitFor('#move-host') as MdArea
    el.focus()
    document.execCommand('selectAll')
    document.execCommand('insertText', false, 'edited')

    const form2 = document.getElementById('move-form2') as
        HTMLFormElement
    form2.appendChild(el)

    t.equal(
        el.value,
        'edited',
        'value preserved after moving to new form'
    )

    const fd = new FormData(form2)
    t.equal(
        fd.get('m'),
        'edited',
        'new form gets current value in FormData'
    )

    const form1 = document.getElementById('move-form1') as
        HTMLFormElement
    const fd1 = new FormData(form1)
    t.equal(
        fd1.has('m'),
        false,
        'old form no longer has the entry'
    )
    form1.remove()
    form2.remove()
})

test('reconnecting host preserves value', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<form id="reconnect-form">' +
            '<markdown-area id="reconnect-host" name="rc">' +
                'initial' +
            '</markdown-area>' +
        '</form>'
    )

    const el = await waitFor('#reconnect-host') as MdArea
    el.focus()
    document.execCommand('selectAll')
    document.execCommand('insertText', false, 'changed')

    const form = document.getElementById('reconnect-form') as
        HTMLFormElement
    el.remove()

    t.equal(
        el.value,
        'changed',
        'value preserved while disconnected'
    )

    form.appendChild(el)
    await new Promise(r => setTimeout(r, 50))

    t.equal(
        el.value,
        'changed',
        'value preserved after reconnection'
    )

    const fd = new FormData(form)
    t.equal(
        fd.get('rc'),
        'changed',
        'FormData has correct value after reconnection'
    )
    form.remove()
})

// -- labels --

test('labels exposes associated labels', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<div id="labels-wrap">' +
            '<label for="labels-host" id="label-a">A</label>' +
            '<markdown-area id="labels-host" name="l">' +
            '</markdown-area>' +
        '</div>'
    )

    const el = await waitFor('#labels-host') as MdArea &
        { labels:NodeList }
    const label = document.getElementById('label-a')!
    t.equal(el.labels.length, 1, 'one label associated')
    t.equal(
        el.labels[0],
        label,
        'labels contains the matching label'
    )
    document.getElementById('labels-wrap')!.remove()
})

test('clicking a label focuses the host', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<div id="label-focus-wrap">' +
            '<label for="label-focus-host" id="lf-label">' +
                'Label' +
            '</label>' +
            '<markdown-area id="label-focus-host" name="lf">' +
            '</markdown-area>' +
        '</div>'
    )

    const el = await waitFor('#label-focus-host') as MdArea
    const label = document.getElementById('lf-label')!
    label.click()
    await new Promise(r => setTimeout(r, 50))

    t.equal(
        document.activeElement,
        el,
        'clicking label focuses the host'
    )
    document.getElementById('label-focus-wrap')!.remove()
})

// -- Ctrl/Cmd+Enter submit --

test('Ctrl+Enter emits cancelable markdown-area:submit',
    async t => {
        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="submit-ev">' +
            '</markdown-area>'
        )

        const el = await waitFor('#submit-ev') as MdArea
        const events:Event[] = []
        el.addEventListener(
            'markdown-area:submit',
            (e) => events.push(e)
        )

        el.focus()
        document.execCommand('insertText', false, 'text')

        el.dispatchEvent(new KeyboardEvent('keydown', {
            key:'Enter',
            ctrlKey:true,
            bubbles:true,
            cancelable:true,
        }))

        t.equal(
            events.length,
            1,
            'one submit event emitted'
        )
        t.equal(
            events[0].cancelable,
            true,
            'submit event is cancelable'
        )
        t.equal(
            el.value,
            'text',
            'no newline inserted'
        )
        el.remove()
    }
)

test('canceling submit prevents requestSubmit', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<form id="cancel-submit-form">' +
            '<markdown-area id="cancel-submit" name="s">' +
            '</markdown-area>' +
        '</form>'
    )

    const el = await waitFor('#cancel-submit') as MdArea
    let submitCalled = false
    const form = document.getElementById(
        'cancel-submit-form'
    ) as HTMLFormElement
    form.addEventListener('submit', (e) => {
        e.preventDefault()
        submitCalled = true
    })

    el.addEventListener('markdown-area:submit', (e) => {
        e.preventDefault()
    })

    el.focus()
    el.dispatchEvent(new KeyboardEvent('keydown', {
        key:'Enter',
        ctrlKey:true,
        bubbles:true,
        cancelable:true,
    }))

    await new Promise(r => setTimeout(r, 50))
    t.equal(
        submitCalled,
        false,
        'form submit not called when event canceled'
    )
    form.remove()
})

test('uncanceled submit calls requestSubmit', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<form id="req-submit-form">' +
            '<markdown-area id="req-submit" name="s">' +
            '</markdown-area>' +
        '</form>'
    )

    const el = await waitFor('#req-submit') as MdArea
    let submitCalled = false
    const form = document.getElementById(
        'req-submit-form'
    ) as HTMLFormElement
    form.addEventListener('submit', (e) => {
        e.preventDefault()
        submitCalled = true
    })

    el.focus()
    el.dispatchEvent(new KeyboardEvent('keydown', {
        key:'Enter',
        ctrlKey:true,
        bubbles:true,
        cancelable:true,
    }))

    await new Promise(r => setTimeout(r, 50))
    t.equal(
        submitCalled,
        true,
        'form requestSubmit called'
    )
    form.remove()
})

test('submit without form does not throw', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<markdown-area id="submit-no-form">' +
        '</markdown-area>'
    )

    const el = await waitFor('#submit-no-form') as MdArea
    const events:Event[] = []
    el.addEventListener(
        'markdown-area:submit',
        (e) => events.push(e)
    )

    el.focus()
    let threw = false
    try {
        el.dispatchEvent(new KeyboardEvent('keydown', {
            key:'Enter',
            ctrlKey:true,
            bubbles:true,
            cancelable:true,
        }))
    } catch {
        threw = true
    }

    t.equal(threw, false, 'no error without a form')
    t.equal(
        events.length,
        1,
        'submit event still emitted without form'
    )
    el.remove()
})

test('disabled host does not emit submit', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<markdown-area id="dis-submit" disabled>' +
        '</markdown-area>'
    )

    const el = await waitFor('#dis-submit') as MdArea
    const events:Event[] = []
    el.addEventListener(
        'markdown-area:submit',
        (e) => events.push(e)
    )

    el.dispatchEvent(new KeyboardEvent('keydown', {
        key:'Enter',
        ctrlKey:true,
        bubbles:true,
        cancelable:true,
    }))

    t.equal(
        events.length,
        0,
        'no submit event from disabled host'
    )
    el.remove()
})

test('readonly host does not emit submit', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<markdown-area id="ro-submit" readonly>' +
        '</markdown-area>'
    )

    const el = await waitFor('#ro-submit') as MdArea
    const events:Event[] = []
    el.addEventListener(
        'markdown-area:submit',
        (e) => events.push(e)
    )

    el.dispatchEvent(new KeyboardEvent('keydown', {
        key:'Enter',
        ctrlKey:true,
        bubbles:true,
        cancelable:true,
    }))

    t.equal(
        events.length,
        0,
        'no submit event from readonly host'
    )
    el.remove()
})

test('Meta+Enter also triggers submit', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<markdown-area id="meta-submit">' +
        '</markdown-area>'
    )

    const el = await waitFor('#meta-submit') as MdArea
    const events:Event[] = []
    el.addEventListener(
        'markdown-area:submit',
        (e) => events.push(e)
    )

    el.focus()
    el.dispatchEvent(new KeyboardEvent('keydown', {
        key:'Enter',
        metaKey:true,
        bubbles:true,
        cancelable:true,
    }))

    t.equal(
        events.length,
        1,
        'Meta+Enter triggers submit event'
    )
    el.remove()
})

// -- server-rendered hydration --

// -- Ticket 03: block content in browser --

test('block content value preserved after rAF', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<markdown-area id="block-raf"></markdown-area>'
    )

    const el = await waitFor('#block-raf') as MdArea
    el.focus()
    document.execCommand(
        'insertText',
        false,
        '# Heading\n\n> quote\n\n- list',
    )

    await new Promise(r => requestAnimationFrame(r))
    await new Promise(r => requestAnimationFrame(r))

    t.ok(
        el.value.includes('# Heading'),
        'heading preserved in value'
    )
    t.ok(
        el.value.includes('> quote'),
        'blockquote preserved in value'
    )
    t.ok(
        el.value.includes('- list'),
        'list preserved in value'
    )
    t.equal(
        el.textContent,
        el.value,
        'textContent matches value with blocks'
    )
    el.remove()
})

test('editing across block boundaries preserves value',
    async t => {
        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="block-edit">' +
                '# Title\n\nparagraph' +
            '</markdown-area>'
        )

        const el = await waitFor('#block-edit') as MdArea
        el.focus()
        document.execCommand('selectAll')
        document.execCommand(
            'insertText',
            false,
            '> new quote\n\n---',
        )

        await new Promise(r => requestAnimationFrame(r))
        await new Promise(r => requestAnimationFrame(r))

        t.ok(
            el.value.includes('> new quote'),
            'new block content in value'
        )
        t.equal(
            el.textContent,
            el.value,
            'textContent equals value after block edit'
        )
        el.remove()
    }
)

test('hydrating block-rich server markup', async t => {
    const { renderPreview } = await import(
        '../src/live-preview.js'
    )
    const defaultText =
        '# Title\n\n> *quoted*\n\n- item'
    const innerHtml = renderPreview(defaultText)

    document.body.insertAdjacentHTML(
        'beforeend',
        '<markdown-area id="hydrate-blocks">' +
            innerHtml +
        '</markdown-area>'
    )

    const el = await waitFor('#hydrate-blocks') as MdArea
    t.equal(
        el.value,
        defaultText,
        'value recovered from block-rich SSR markup'
    )
    t.equal(
        el.defaultValue,
        defaultText,
        'defaultValue matches SSR text'
    )
    el.remove()
})

test('hydrated block content accepts edits', async t => {
    const { renderPreview } = await import(
        '../src/live-preview.js'
    )
    const defaultText = '## Heading\n\n```\ncode\n```'
    const innerHtml = renderPreview(defaultText)

    document.body.insertAdjacentHTML(
        'beforeend',
        '<markdown-area id="hydrate-block-edit">' +
            innerHtml +
        '</markdown-area>'
    )

    const el = await waitFor(
        '#hydrate-block-edit'
    ) as MdArea
    el.focus()
    document.execCommand('selectAll')
    document.execCommand(
        'insertText', false, 'replaced'
    )

    t.equal(
        el.value,
        'replaced',
        'value reflects edit after block hydration'
    )
    el.remove()
})

test('server-rendered host gains form behavior', async t => {
    const html = MarkdownArea.render({})
    const wrapper = document.createElement('form')
    wrapper.id = 'ssr-form'
    wrapper.innerHTML = html
    const host = wrapper.querySelector('markdown-area')!
    host.id = 'ssr-host'
    host.setAttribute('name', 'ssr')
    host.textContent = 'server content'
    document.body.appendChild(wrapper)

    const el = await waitFor('#ssr-host') as MdArea
    t.equal(
        el.value,
        'server content',
        'value reads server content after hydration'
    )
    t.equal(
        el.defaultValue,
        'server content',
        'defaultValue preserved from server content'
    )

    const form = document.getElementById('ssr-form') as
        HTMLFormElement
    const fd = new FormData(form)
    t.equal(
        fd.get('ssr'),
        'server content',
        'FormData includes server value'
    )

    el.focus()
    document.execCommand('selectAll')
    document.execCommand('insertText', false, 'edited')
    form.reset()
    t.equal(
        el.value,
        'server content',
        'reset restores server default'
    )
    form.remove()
})

// -- Ticket 08: Constraint validation and input limits --

type MdAreaValidity = MdArea&{
    validity:ValidityState;
    checkValidity():boolean;
    reportValidity():boolean;
    setCustomValidity(msg:string):void;
}

test('empty required host has valueMissing', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<form id="req-form">' +
            '<markdown-area id="req-host" name="r"' +
                ' required>' +
            '</markdown-area>' +
        '</form>'
    )

    const el = await waitFor('#req-host') as MdAreaValidity
    t.equal(
        el.validity.valueMissing,
        true,
        'empty required host has valueMissing'
    )
    t.equal(
        el.checkValidity(),
        false,
        'checkValidity returns false for empty required'
    )
    document.getElementById('req-form')!.remove()
})

test('entering value clears valueMissing', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<form id="req-clear-form">' +
            '<markdown-area id="req-clear" name="r"' +
                ' required>' +
            '</markdown-area>' +
        '</form>'
    )

    const el = await waitFor('#req-clear') as MdAreaValidity
    t.equal(
        el.validity.valueMissing,
        true,
        'initially valueMissing'
    )

    el.focus()
    document.execCommand('insertText', false, 'text')

    t.equal(
        el.validity.valueMissing,
        false,
        'valueMissing cleared after typing'
    )
    t.equal(
        el.checkValidity(),
        true,
        'checkValidity returns true with value'
    )
    document.getElementById('req-clear-form')!.remove()
})

test('non-required empty host is valid', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<markdown-area id="no-req"></markdown-area>'
    )

    const el = await waitFor('#no-req') as MdAreaValidity
    t.equal(
        el.validity.valueMissing,
        false,
        'non-required host has no valueMissing'
    )
    t.equal(
        el.checkValidity(),
        true,
        'checkValidity true for non-required empty'
    )
    el.remove()
})

test('minlength produces tooShort when value is short',
    async t => {
        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="minl-host" minlength="5">' +
            '</markdown-area>'
        )

        const el = await waitFor('#minl-host') as MdAreaValidity
        // empty value does not trigger tooShort
        // (matches textarea: minlength only applies
        // when value is non-empty)
        t.equal(
            el.validity.tooShort,
            false,
            'empty value does not trigger tooShort'
        )

        el.focus()
        document.execCommand('insertText', false, 'ab')

        t.equal(
            el.validity.tooShort,
            true,
            'short value triggers tooShort'
        )
        t.equal(
            el.checkValidity(),
            false,
            'checkValidity false when tooShort'
        )

        document.execCommand('insertText', false, 'cde')
        t.equal(
            el.validity.tooShort,
            false,
            'tooShort cleared at minlength'
        )
        el.remove()
    }
)

test('maxlength produces tooLong for programmatic value',
    async t => {
        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="maxl-host" maxlength="3">' +
            '</markdown-area>'
        )

        const el = await waitFor('#maxl-host') as MdAreaValidity
        // programmatic value is not truncated
        el.value = 'abcde'
        t.equal(
            el.value,
            'abcde',
            'programmatic value is not truncated'
        )
        t.equal(
            el.validity.tooLong,
            true,
            'over-maxlength programmatic value is tooLong'
        )
        t.equal(
            el.checkValidity(),
            false,
            'checkValidity false when tooLong'
        )
        el.remove()
    }
)

// A textarea reads these by the HTML rules for non-negative integers,
// and an invalid one sets no limit.
const LENGTH_ATTRS = ['1', '3', '-1', '', 'abc', ' 3', '3abc', '+3', '3.5',
    '\t3', '0', '-0', ' 3', '  -2']

test('maxlength and minlength values read as a textarea reads them',
    async t => {
        let n = 0
        for (const attr of ['maxlength', 'minlength']) {
            for (const v of LENGTH_ATTRS) {
                const ta = document.createElement('textarea')
                ta.setAttribute(attr, v)
                const limit = attr === 'maxlength' ?
                    ta.maxLength :
                    ta.minLength
                document.body.appendChild(ta)
                ta.focus()
                userEdit('insertText', false, 'abcd')
                const typed = ta.value
                ta.remove()

                const id = `length-attr-${n++}`
                document.body.insertAdjacentHTML(
                    'beforeend',
                    `<markdown-area id="${id}"></markdown-area>`
                )
                const el = await waitFor('#' + id) as MdAreaValidity
                el.setAttribute(attr, v)
                el.focus()
                userEdit('insertText', false, 'abcd')
                const name = `${attr}=${JSON.stringify(v)}`
                t.equal(el.value, typed, `${name}: typed text`)

                el.value = 'ab'
                const flag = attr === 'maxlength' ? 'tooLong' : 'tooShort'
                const limited = limit >= 0 && (attr === 'maxlength' ?
                    limit < 2 :
                    limit > 2)
                t.equal(el.validity[flag], limited, `${name}: ${flag}`)
                el.remove()
            }
        }
    }
)

test('changing constraint attributes recomputes validity',
    async t => {
        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="attr-change">' +
            '</markdown-area>'
        )

        const el = await waitFor(
            '#attr-change'
        ) as MdAreaValidity

        t.equal(
            el.checkValidity(),
            true,
            'initially valid'
        )

        el.setAttribute('required', '')
        await new Promise(r => setTimeout(r, 0))
        t.equal(
            el.validity.valueMissing,
            true,
            'adding required makes empty host invalid'
        )

        el.removeAttribute('required')
        await new Promise(r => setTimeout(r, 0))
        t.equal(
            el.checkValidity(),
            true,
            'removing required restores validity'
        )
        el.remove()
    }
)

// `internals` is private to the host, so the instance is taken as the
// host attaches it.
async function hostWithInternals (id:string, attrs:string) {
    const attach = HTMLElement.prototype.attachInternals
    const attached = new Map<HTMLElement, ElementInternals>()
    HTMLElement.prototype.attachInternals = function () {
        const internals = attach.call(this)
        attached.set(this, internals)
        return internals
    }

    try {
        document.body.insertAdjacentHTML(
            'beforeend',
            `<markdown-area id="${id}" ${attrs}></markdown-area>`
        )
        const el = await waitFor(`#${id}`) as MdAreaValidity
        return { el, internals:attached.get(el)! }
    } finally {
        HTMLElement.prototype.attachInternals = attach
    }
}

test('a required host is exposed as required', async t => {
    const { el, internals } =
        await hostWithInternals('aria-req', 'required')

    t.equal(internals.ariaRequired, 'true', 'required on setup')
    el.remove()
})

test('a readonly host is exposed as read-only', async t => {
    const { el, internals } =
        await hostWithInternals('aria-ro', 'readonly')

    t.equal(internals.ariaReadOnly, 'true', 'read-only on setup')
    el.remove()
})

test('the read-only state follows the readonly attribute', async t => {
    const { el, internals } =
        await hostWithInternals('aria-ro-change', '')

    t.equal(internals.ariaReadOnly, 'false', 'editable on setup')

    el.setAttribute('readonly', '')
    await new Promise(r => setTimeout(r, 0))
    t.equal(internals.ariaReadOnly, 'true', 'read-only once added')

    el.removeAttribute('readonly')
    await new Promise(r => setTimeout(r, 0))
    t.equal(internals.ariaReadOnly, 'false', 'cleared on removal')
    el.remove()
})

test('the required state follows the required attribute', async t => {
    const { el, internals } =
        await hostWithInternals('aria-req-change', '')

    t.equal(internals.ariaRequired, 'false', 'not required on setup')

    el.setAttribute('required', '')
    await new Promise(r => setTimeout(r, 0))
    t.equal(internals.ariaRequired, 'true', 'required once added')

    el.removeAttribute('required')
    await new Promise(r => setTimeout(r, 0))
    t.equal(internals.ariaRequired, 'false', 'cleared on removal')

    el.setAttribute('required', '')
    await new Promise(r => setTimeout(r, 0))
    t.equal(internals.ariaRequired, 'true', 'required when re-added')
    el.remove()
})

test('checkValidity fires invalid event when invalid',
    async t => {
        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="inv-ev" required>' +
            '</markdown-area>'
        )

        const el = await waitFor('#inv-ev') as MdAreaValidity
        const events:Event[] = []
        el.addEventListener('invalid', (e) => events.push(e))

        el.checkValidity()

        t.equal(events.length, 1, 'invalid event fired')
        el.remove()
    }
)

test('form submission blocked by invalid required field',
    async t => {
        document.body.insertAdjacentHTML(
            'beforeend',
            '<form id="inv-submit-form">' +
                '<markdown-area id="inv-submit" name="x"' +
                    ' required>' +
                '</markdown-area>' +
            '</form>'
        )

        const el = await waitFor('#inv-submit') as MdAreaValidity
        const form = document.getElementById(
            'inv-submit-form'
        ) as HTMLFormElement

        let submitted = false
        form.addEventListener('submit', (e) => {
            e.preventDefault()
            submitted = true
        })

        const invalidEvents:Event[] = []
        el.addEventListener(
            'invalid',
            (e) => invalidEvents.push(e)
        )

        try {
            form.requestSubmit()
        } catch {
            // some browsers throw on invalid submit
        }

        await new Promise(r => setTimeout(r, 50))
        t.equal(
            submitted,
            false,
            'form did not submit with invalid field'
        )
        t.ok(
            invalidEvents.length > 0,
            'invalid event fired during submission'
        )
        form.remove()
    }
)

test('reportValidity returns false when invalid', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<markdown-area id="report-inv" required>' +
        '</markdown-area>'
    )

    const el = await waitFor('#report-inv') as MdAreaValidity
    t.equal(
        el.reportValidity(),
        false,
        'reportValidity returns false for invalid'
    )
    el.remove()
})

test('reportValidity returns true when valid', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<markdown-area id="report-val">text' +
        '</markdown-area>'
    )

    const el = await waitFor('#report-val') as MdAreaValidity
    t.equal(
        el.reportValidity(),
        true,
        'reportValidity returns true for valid'
    )
    el.remove()
})

test('setCustomValidity blocks validation', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<markdown-area id="custom-inv">has text' +
        '</markdown-area>'
    )

    const el = await waitFor('#custom-inv') as MdAreaValidity
    t.equal(
        el.checkValidity(),
        true,
        'initially valid'
    )

    el.setCustomValidity('custom error')
    t.equal(
        el.validity.customError,
        true,
        'customError flag is set'
    )
    t.equal(
        el.checkValidity(),
        false,
        'checkValidity false with custom error'
    )
    el.remove()
})

test('clearing custom validity removes custom error',
    async t => {
        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="custom-clear" required>' +
            '</markdown-area>'
        )

        const el = await waitFor(
            '#custom-clear'
        ) as MdAreaValidity

        el.setCustomValidity('blocked')
        t.equal(
            el.validity.customError,
            true,
            'custom error set'
        )

        el.setCustomValidity('')
        t.equal(
            el.validity.customError,
            false,
            'custom error cleared'
        )
        // required still applies
        t.equal(
            el.validity.valueMissing,
            true,
            'underlying required error remains'
        )
        t.equal(
            el.checkValidity(),
            false,
            'still invalid from required'
        )
        el.remove()
    }
)

// -- Checklist item 5: maxlength user-input clamping --

test('typing at maxlength is rejected', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<markdown-area id="max-type" maxlength="5">' +
        '</markdown-area>'
    )

    const el = await waitFor('#max-type') as MdAreaValidity
    el.focus()
    document.execCommand('insertText', false, 'abcde')

    t.equal(el.value, 'abcde', 'value at maxlength')

    const events:Event[] = []
    el.addEventListener('input', (e) => events.push(e))

    document.execCommand('insertText', false, 'f')
    t.equal(
        el.value,
        'abcde',
        'typing beyond maxlength is rejected'
    )
    t.equal(
        events.length,
        0,
        'no input event for rejected input'
    )
    el.remove()
})

test('pasting beyond maxlength is truncated', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<markdown-area id="max-paste" maxlength="5">' +
        '</markdown-area>'
    )

    const el = await waitFor('#max-paste') as MdAreaValidity
    el.focus()
    document.execCommand('insertText', false, 'ab')

    document.execCommand('insertText', false, 'cdefgh')
    t.equal(
        el.value,
        'abcde',
        'paste truncated to available length'
    )
    el.remove()
})

test('an edit truncated by maxlength is an undo step', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<markdown-area id="max-undo" maxlength="4">' +
        '</markdown-area>'
    )

    const el = await waitFor('#max-undo') as MdAreaValidity
    el.focus()
    document.execCommand('insertText', false, 'ab')
    document.execCommand('insertText', false, 'cdef')
    t.equal(el.value, 'abcd', 'truncated')

    el.dispatchEvent(undoKey())
    t.equal(el.value, 'ab', 'undo gives the value before the edit')
    el.dispatchEvent(redoKeyShift())
    t.equal(el.value, 'abcd', 'redo gives the truncated value')
    el.remove()
})

type Edit = { value:string; start:number; end:number }

/**
 * Run a browser edit on a focused `<textarea>` with the same maxlength,
 * the model for how a limit treats user input.
 */
function textareaEdit (
    max:number,
    before:Edit,
    command:string,
    text?:string,
):Edit {
    const ta = document.createElement('textarea')
    ta.maxLength = max
    document.body.appendChild(ta)
    ta.value = before.value
    ta.focus()
    ta.setSelectionRange(before.start, before.end)
    userEdit(command, false, text)
    const after = {
        value:ta.value,
        start:ta.selectionStart,
        end:ta.selectionEnd,
    }
    ta.remove()
    return after
}

// [maxlength, value, selection start, end, command, text]
const LIMITED_EDITS:[number, string, number, number, string, string?][] = [
    // Typed before the end, the cut text is from the input.
    [3, 'ab', 0, 0, 'insertText', 'xy'],
    [3, 'ab', 1, 1, 'insertText', 'bx'],
    [3, ' a', 0, 0, 'insertText', ' a'],
    // A value set by script is kept longer than the limit.
    [2, 'abcd', 4, 4, 'delete'],
    [2, 'abcd', 0, 0, 'forwardDelete'],
    [2, 'abcd', 4, 4, 'insertText', 'x'],
    [2, 'abcd', 1, 3, 'insertText', 'x'],
    // A surrogate pair is not split.
    [3, 'aa', 2, 2, 'insertText', '\u{1F600}'],
    // Text typed in front of a modifier or combining mark joins it, and
    // the caret ends after both. Only the typed text is cut.
    [0, '\u{1F3FB}\n\n', 0, 0, 'insertText', '#'],
    [4, '\u{1F3FB}\n\n', 0, 0, 'insertText', '#'],
    [5, '\u{1F3FB}\n\n', 0, 0, 'insertText', '#'],
    [2, '\u0301ab', 0, 0, 'insertText', 'e'],
    [3, 'a\u0301', 1, 1, 'insertText', 'xy'],
    [3, '\u{1F3FB}', 0, 0, 'insertText', 'ab'],
    [2, 'ab\u0301', 0, 2, 'insertText', 'xyz'],
]

// Text typed over a selection all counts, even where it repeats the
// selected text. Telling it apart takes the selection from before the
// edit, which a typed edit gets at `beforeinput`, and `userEdit` does
// not fire that, so these are not typed at once.
const LIMITED_REPLACEMENTS:typeof LIMITED_EDITS = [
    [1, 'abcd', 0, 3, 'insertText', 'a'],
    [2, 'abcd', 0, 2, 'insertText', 'ax'],
]

test('maxlength limits an edit as it limits a textarea', async t => {
    type Run = (c:string, u:boolean, v?:string) => boolean
    // Typed at once: before the `selectionchange` of the caret move.
    const runs:[string, Run, boolean][] = [
        ['typed', userEdit, true],
        ['typed at once', userEdit, false],
        ['script', (c, u, v) => document.execCommand(c, u, v), true],
    ]
    const cases = [
        ...LIMITED_EDITS.map(c => [c, true] as const),
        ...LIMITED_REPLACEMENTS.map(c => [c, false] as const),
    ]
    let n = 0
    for (const [[max, value, start, end, command, text], atOnce] of cases) {
        for (const [how, run, settle] of runs) {
            if (!settle && !atOnce) continue
            const id = `max-edit-${n++}`
            document.body.insertAdjacentHTML(
                'beforeend',
                `<markdown-area id="${id}" maxlength="${max}">` +
                '</markdown-area>'
            )
            const el = await waitFor('#' + id) as MdAreaValidity
            el.value = value
            el.focus()
            el.setSelectionRange(start, end)
            if (settle) await selectionSettled()
            run(command, false, text)
            // Read before the textarea takes the focus.
            const got = {
                value:el.value,
                start:el.selectionStart,
                end:el.selectionEnd,
            }
            el.remove()

            const want = textareaEdit(max, { value, start, end }, command,
                text)
            const name = how + ' ' +
                JSON.stringify([max, value, start, end, command, text])
            t.deepEqual(got, want, name)
        }
    }
})

// Text over a selection is an edit in a textarea, even where what is left
// of it after the cut is the text that was selected.
test('an insert over a selection fires input as in a textarea', async t => {
    const script = (c:string, u:boolean, v?:string) => {
        return document.execCommand(c, u, v)
    }
    type Run = typeof script
    // [maxlength, value, selection start, end, text]
    const cases:[number, string, number, number, string][] = [
        [2, 'xa', 0, 1, 'xy'],
        [2, 'xa', 1, 1, 'xy'],
        // An end inside a surrogate pair selects nothing of it.
        [2, '\u{1F600}', 1, 2, 'x'],
    ]
    // Chromium's textarea takes nothing from a text that starts with a
    // CRLF where there is no room, and then deletes nothing.
    const scriptCases:typeof cases = [
        [0, 'aab', 0, 2, '\r\n'],
        [1, 'aab', 1, 2, '\r\nx'],
        [2, 'aab', 1, 2, '\r\nx'],
        [3, 'aab', 1, 2, '\r\nx'],
        [0, 'aab', 1, 2, '\n'],
    ]
    const runs:[string, Run, typeof cases][] = [
        ['typed', userEdit, cases],
        ['script', script, [...cases, ...scriptCases]],
    ]
    for (const [how, run, list] of runs) {
        for (const [max, value, start, end, text] of list) {
            const edit = async (el:MdArea|HTMLTextAreaElement) => {
                el.setAttribute('maxlength', String(max))
                el.value = value
                el.focus()
                el.setSelectionRange(start, end)
                await selectionSettled()
                let inputs = 0
                el.addEventListener('input', () => inputs++)
                run('insertText', false, text)
                const after = { value:el.value, fired:inputs > 0 }
                el.remove()
                return after
            }
            const got = await edit(await scriptEditHost('', 0, 0))
            const ta = document.createElement('textarea')
            document.body.append(ta)
            t.deepEqual(got, await edit(ta), how + ' ' +
                JSON.stringify([max, value, start, end, text]))
        }
    }
})

test('text goes where a textarea puts it when a deletion joins a pair',
    async t => {
        // [maxlength, value, selection start, end]
        const cases:[number, string, number, number][] = [
            [99, 'a\ud83dx\ude00', 2, 3],
            [99, 'a\ud83d\n\ude00', 2, 3],
            [99, 'a\ud83dx\n\ude00b', 2, 4],
            // The text is cut before its place is chosen.
            [4, 'a\ud83dx\ude00', 2, 3],
            [4, 'a\ud83d\n\ude00', 2, 3],
        ]
        const runs = [
            ['typed', userEdit],
            ['script', (c:string, u:boolean, v?:string) => {
                return document.execCommand(c, u, v)
            }],
        ] as const
        for (const [max, value, start, end] of cases) {
            for (const text of [' ', 'a', '\n', 'a ', ' a']) {
                for (const [how, run] of runs) {
                    const el = await scriptEditHost(value, start, end)
                    el.setAttribute('maxlength', String(max))
                    await selectionSettled()
                    run('insertText', false, text)
                    const got = {
                        value:el.value,
                        start:el.selectionStart,
                        end:el.selectionEnd,
                    }
                    el.remove()
                    const want = textareaEdit(
                        max, { value, start, end }, 'insertText', text)
                    t.deepEqual(got, want, how + ' ' +
                        JSON.stringify([max, value, start, end, text]))
                }
            }
        }
    }
)

// A deletion can join the two halves around it into one character,
// which the cut must not take for inserted text.
test('maxlength keeps a pair that a deletion joined', async t => {
    // [value, selection start, end, command, text]
    const cases:[string, number, number, string, string?][] = [
        ['aa\ud83daa\ude00', 3, 5, 'insertText', ' '],
        ['aa\ud83daa\ude00', 3, 5, 'delete'],
        ['aa\ud83dx\ude00', 4, 4, 'delete'],
        ['aa\ud83dx\ude00', 3, 3, 'forwardDelete'],
    ]
    const runs = [
        ['typed', userEdit],
        ['script', (c:string, u:boolean, v?:string) => {
            return document.execCommand(c, u, v)
        }],
    ] as const
    for (const [value, start, end, command, text] of cases) {
        for (const [how, run] of runs) {
            const el = await scriptEditHost(value, start, end)
            el.setAttribute('maxlength', '0')
            await selectionSettled()

            run(command, false, text)

            t.equal(el.value, 'aa\u{1F600}',
                `${how} ${command} at ${start}: the pair stays`)
            el.remove()
        }
    }
})

test('replacing selection with maxlength uses available room',
    async t => {
        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="max-sel" maxlength="5">' +
            '</markdown-area>'
        )

        const el = await waitFor('#max-sel') as MdAreaValidity
        el.focus()
        document.execCommand('insertText', false, 'abcde')

        // Select "bcd" (3 chars) and replace
        document.execCommand('selectAll')
        document.execCommand('insertText', false, 'xyz')

        t.ok(
            el.value.length <= 5,
            'value does not exceed maxlength after replace'
        )
        el.remove()
    }
)

test('deleting text allows subsequent insertion', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<markdown-area id="max-del" maxlength="5">' +
        '</markdown-area>'
    )

    const el = await waitFor('#max-del') as MdAreaValidity
    el.focus()
    document.execCommand('insertText', false, 'abcde')

    // Delete all and re-type
    document.execCommand('selectAll')
    document.execCommand('insertText', false, 'xy')

    t.equal(
        el.value,
        'xy',
        'can type after deleting below maxlength'
    )
    el.remove()
})

// -- Checklist item 7: programmatic value not truncated --

test('programmatic value not truncated by maxlength',
    async t => {
        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="prog-maxl" maxlength="3">' +
            '</markdown-area>'
        )

        const el = await waitFor(
            '#prog-maxl'
        ) as MdAreaValidity

        const events:string[] = []
        el.addEventListener(
            'input',
            () => events.push('input')
        )
        el.addEventListener(
            'change',
            () => events.push('change')
        )

        el.value = 'abcdefgh'
        await new Promise(r => setTimeout(r, 50))

        t.equal(
            el.value,
            'abcdefgh',
            'programmatic value not truncated'
        )
        t.equal(
            el.validity.tooLong,
            true,
            'tooLong validity flag set'
        )
        t.equal(
            events.length,
            0,
            'no events from programmatic set'
        )
        el.remove()
    }
)

// -- Ticket 04: Grouped undo and redo --

UndoHistory.groupTimeout = 20

function isMac ():boolean {
    return navigator.platform.indexOf('Mac') !== -1
}

function undoKey ():KeyboardEvent {
    return new KeyboardEvent('keydown', {
        key:'z',
        ctrlKey:!isMac(),
        metaKey:isMac(),
        bubbles:true,
        cancelable:true,
    })
}

function redoKeyShift ():KeyboardEvent {
    return new KeyboardEvent('keydown', {
        key:'z',
        shiftKey:true,
        ctrlKey:!isMac(),
        metaKey:isMac(),
        bubbles:true,
        cancelable:true,
    })
}

function redoKeyY ():KeyboardEvent {
    return new KeyboardEvent('keydown', {
        key:'y',
        ctrlKey:!isMac(),
        metaKey:isMac(),
        bubbles:true,
        cancelable:true,
    })
}

test('Ctrl/Cmd+Z undoes; Shift+Z and Ctrl+Y redo',
    async t => {
        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="undo-basic"></markdown-area>'
        )

        const el = await waitFor('#undo-basic') as MdArea
        el.focus()
        document.execCommand('insertText', false, 'hello')

        await new Promise(r => setTimeout(r, 30))

        document.execCommand('insertText', false, ' world')

        el.dispatchEvent(undoKey())

        t.equal(
            el.value,
            'hello',
            'undo restores prior value'
        )
        t.equal(
            el.textContent,
            el.value,
            'textContent equals value after undo'
        )

        el.dispatchEvent(redoKeyShift())
        t.equal(
            el.value,
            'hello world',
            'Shift+Ctrl/Cmd+Z redoes'
        )

        el.dispatchEvent(undoKey())
        t.equal(el.value, 'hello', 'undo again')

        el.dispatchEvent(redoKeyY())
        t.equal(
            el.value,
            'hello world',
            'Ctrl+Y redoes'
        )
        el.remove()
    }
)

// -- Checklist item 8: disabled/readonly/reset validation --

test('disabled host barred from constraint validation',
    async t => {
        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="dis-barred" required' +
                ' disabled>' +
            '</markdown-area>'
        )

        const el = await waitFor(
            '#dis-barred'
        ) as MdAreaValidity
        t.equal(
            el.checkValidity(),
            true,
            'disabled host passes checkValidity'
        )
        el.remove()
    }
)

test('historyUndo/historyRedo beforeinput uses same history',
    async t => {
        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="hist-input">' +
            '</markdown-area>'
        )

        const el = await waitFor('#hist-input') as MdArea
        el.focus()
        document.execCommand('insertText', false, 'aaa')

        await new Promise(r => setTimeout(r, 30))

        document.execCommand('insertText', false, 'bbb')

        const inputEvents:Event[] = []
        el.addEventListener('input', e => inputEvents.push(e))

        el.dispatchEvent(new InputEvent('beforeinput', {
            inputType:'historyUndo',
            bubbles:true,
            cancelable:true,
        }))

        t.equal(
            el.value,
            'aaa',
            'historyUndo restores prior value'
        )
        t.equal(
            inputEvents.length,
            1,
            'one input event from historyUndo'
        )

        el.dispatchEvent(new InputEvent('beforeinput', {
            inputType:'historyRedo',
            bubbles:true,
            cancelable:true,
        }))

        t.equal(
            el.value,
            'aaabbb',
            'historyRedo restores next value'
        )
        t.equal(
            inputEvents.length,
            2,
            'one input event from historyRedo'
        )
        el.remove()
    }
)

test('undo and redo recompute validity', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<markdown-area id="hist-validity" required minlength="3">' +
            '</markdown-area>'
    )
    const el = await waitFor('#hist-validity') as MdAreaValidity
    el.focus()
    userEdit('insertText', false, 'a')

    el.dispatchEvent(undoKey())
    t.ok(el.validity.valueMissing, 'valueMissing after undo')
    t.ok(!el.validity.tooShort, 'not tooShort after undo')

    el.dispatchEvent(redoKeyY())
    t.ok(!el.validity.valueMissing, 'not valueMissing after redo')
    t.ok(el.validity.tooShort, 'tooShort after redo')

    el.removeAttribute('minlength')
    el.select()
    userEdit('delete')
    el.setAttribute('maxlength', '0')
    el.dispatchEvent(undoKey())
    t.equal(el.value, 'a', 'undo restores a value over maxlength')
    t.ok(el.validity.tooLong, 'tooLong after undo')
    el.dispatchEvent(redoKeyY())
    t.ok(!el.validity.tooLong, 'not tooLong after redo')
    t.ok(el.validity.valueMissing, 'valueMissing after redo')
    el.remove()
})

test('Ctrl or Meta+Shift+Z redoes when the key is "Z"', async t => {
    const el = await scriptEditHost('', 0, 0)
    document.execCommand('insertText', false, 'a')
    document.execCommand('insertText', false, 'b')

    for (const mod of ['ctrlKey', 'metaKey']) {
        el.dispatchEvent(undoKey())
        t.equal(el.value, 'a', 'undone')
        el.dispatchEvent(new KeyboardEvent('keydown', {
            key:'Z',
            shiftKey:true,
            [mod]:true,
            bubbles:true,
            cancelable:true,
        }))
        t.equal(el.value, 'ab', `redone with ${mod}`)
    }
    el.remove()
})

function historyCommand (
    el:HTMLElement,
    inputType:'historyUndo'|'historyRedo',
):boolean {
    const event = new InputEvent('beforeinput', {
        inputType,
        bubbles:true,
        cancelable:true,
    })
    el.dispatchEvent(event)
    return event.defaultPrevented
}

function nextTask ():Promise<void> {
    return new Promise(resolve => setTimeout(resolve, 0))
}

test('history beforeinput does nothing on a locked host', async t => {
    for (const lock of ['readonly', 'disabled']) {
        const el = await scriptEditHost('', 0, 0)
        document.execCommand('insertText', false, 'one')
        document.execCommand('insertText', false, 'two')
        historyCommand(el, 'historyUndo')
        await nextTask()
        el.setAttribute(lock, '')
        const inputs = countInputs(el)

        historyCommand(el, 'historyUndo')
        t.equal(el.value, 'one', `${lock} host is not undone`)
        historyCommand(el, 'historyRedo')
        t.equal(el.value, 'one', `${lock} host is not redone`)
        t.equal(inputs(), 0, `no input event on a ${lock} host`)
        el.remove()
    }
})

test('history events in one task move the history one step',
    async t => {
        const el = await scriptEditHost('', 0, 0)
        for (const text of ['a', 'b', 'c']) {
            document.execCommand('insertText', false, text)
        }

        t.ok(historyCommand(el, 'historyUndo'), 'first is cancelled')
        await Promise.resolve()
        t.ok(historyCommand(el, 'historyUndo'), 'repeat is cancelled')
        t.equal(el.value, 'ab', 'one step back for one task')
        await nextTask()
        historyCommand(el, 'historyUndo')
        t.equal(el.value, 'a', 'a second step in the next task')

        await nextTask()
        historyCommand(el, 'historyRedo')
        historyCommand(el, 'historyRedo')
        t.equal(el.value, 'ab', 'one step forward for one task')
        await nextTask()
        historyCommand(el, 'historyRedo')
        t.equal(el.value, 'abc', 'a second step in the next task')
        el.remove()
    })

test('readonly host barred from constraint validation',
    async t => {
        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="ro-barred" required' +
                ' readonly>' +
            '</markdown-area>'
        )

        const el = await waitFor(
            '#ro-barred'
        ) as MdAreaValidity
        t.equal(
            el.checkValidity(),
            true,
            'readonly host barred like textarea'
        )
        el.remove()
    }
)

test('reset recomputes validity', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<form id="v-reset-form">' +
            '<markdown-area id="v-reset" name="r"' +
                ' required>text' +
            '</markdown-area>' +
        '</form>'
    )

    const el = await waitFor('#v-reset') as MdAreaValidity
    t.equal(
        el.checkValidity(),
        true,
        'initially valid with text'
    )

    el.value = ''
    t.equal(
        el.validity.valueMissing,
        true,
        'invalid after clearing'
    )

    const form = document.getElementById('v-reset-form') as
        HTMLFormElement
    form.reset()
    t.equal(
        el.checkValidity(),
        true,
        'valid again after reset'
    )
    form.remove()
})

// -- Checklist item 9: rejected input events --

test('rejected input at maxlength fires no input event',
    async t => {
        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="rej-noinput" maxlength="3">' +
            '</markdown-area>'
        )

        const el = await waitFor(
            '#rej-noinput'
        ) as MdAreaValidity
        el.focus()
        document.execCommand('insertText', false, 'abc')

        const events:Event[] = []
        el.addEventListener('input', (e) => events.push(e))

        document.execCommand('insertText', false, 'x')
        t.equal(
            el.value,
            'abc',
            'value unchanged by rejected input'
        )
        t.equal(
            events.length,
            0,
            'no input event for rejected input'
        )
        t.equal(
            el.textContent,
            el.value,
            'textContent equals value after rejection'
        )
        el.remove()
    }
)

test('a formatting unwrap applies over maxlength, a wrap does not',
    async t => {
        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="unwrap-over-max" maxlength="0">' +
            '</markdown-area>'
        )
        const el = await waitFor('#unwrap-over-max') as MdArea
        const events:Event[] = []
        el.addEventListener('input', (e) => events.push(e))

        const press = (
            value:string, start:number, end:number, key:string
        ) => {
            el.value = value
            el.focus()
            el.setSelectionRange(start, end)
            events.length = 0
            el.dispatchEvent(new KeyboardEvent('keydown', {
                key, ctrlKey:true, bubbles:true, cancelable:true,
            }))
            return [
                el.value,
                el.selectionStart,
                el.selectionEnd,
                events.length,
            ]
        }

        t.deepEqual(press('**ab**', 3, 3, 'b'), ['ab', 1, 1, 1],
            'a run around the caret is unwrapped, still over the limit')
        t.deepEqual(press('****x', 2, 2, 'b'), ['****x', 4, 4, 0],
            'a step out of an empty pair applies')
        t.deepEqual(press('__abc__', 2, 5, 'u'), ['abc', 0, 3, 1],
            'a wrapped selection is unwrapped')
        t.deepEqual(press('abc', 0, 3, 'b'), ['abc', 0, 3, 0],
            'a wrap of an over-long value is refused')
        el.setAttribute('maxlength', '6')
        t.deepEqual(press('abc', 0, 3, 'b'), ['abc', 0, 3, 0],
            'a wrap that would pass the limit is refused')
        el.remove()
    }
)

test('continuous typing undoes as one group', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<markdown-area id="group-type"></markdown-area>'
    )

    const el = await waitFor('#group-type') as MdArea
    el.focus()
    typeChars('abc')
    t.equal(el.value, 'abc', 'typed')

    el.dispatchEvent(undoKey())

    t.equal(
        el.value,
        '',
        'continuous typing undoes as one group'
    )
    el.remove()
})

test('idle period starts a new undo group', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<markdown-area id="group-idle"></markdown-area>'
    )

    const el = await waitFor('#group-idle') as MdArea
    el.focus()
    document.execCommand('insertText', false, 'first')

    await new Promise(r => setTimeout(r, 30))

    document.execCommand('insertText', false, 'second')

    el.dispatchEvent(undoKey())
    t.equal(
        el.value,
        'first',
        'idle break creates separate undo group'
    )

    el.dispatchEvent(undoKey())
    t.equal(
        el.value,
        '',
        'second undo restores initial empty state'
    )
    el.remove()
})

test('word boundary starts a new undo group', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<markdown-area id="group-word"></markdown-area>'
    )

    const el = await waitFor('#group-word') as MdArea
    el.focus()
    document.execCommand('insertText', false, 'hello')
    document.execCommand('insertText', false, ' ')
    document.execCommand('insertText', false, 'world')

    el.dispatchEvent(undoKey())
    t.ok(
        el.value.length < 'hello world'.length,
        'word boundary created a new undo group'
    )
    el.remove()
})

test('newline starts a new undo group', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<markdown-area id="group-nl"></markdown-area>'
    )

    const el = await waitFor('#group-nl') as MdArea
    el.focus()
    document.execCommand('insertText', false, 'line1')
    document.execCommand('insertText', false, '\n')
    document.execCommand('insertText', false, 'line2')

    el.dispatchEvent(undoKey())
    t.ok(
        !el.value.includes('line2'),
        'newline created a new undo group'
    )
    el.remove()
})

test('caret move before typing creates new undo group',
    async t => {
        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="group-caret">' +
            '</markdown-area>'
        )

        const el = await waitFor('#group-caret') as MdArea
        el.focus()
        document.execCommand('insertText', false, 'abc')

        await new Promise(r => requestAnimationFrame(r))

        const sel = document.getSelection()!
        const range = document.createRange()
        const walker = document.createTreeWalker(
            el, NodeFilter.SHOW_TEXT
        )
        const textNode = walker.nextNode()
        if (textNode) {
            range.setStart(textNode, 0)
            range.collapse(true)
            sel.removeAllRanges()
            sel.addRange(range)
        }

        document.execCommand('insertText', false, 'X')

        el.dispatchEvent(undoKey())
        t.equal(
            el.value,
            'abc',
            'undo after caret move restores pre-move value'
        )

        el.dispatchEvent(redoKeyShift())
        t.equal(
            el.value,
            'Xabc',
            'redo restores the insertion at moved caret'
        )
        el.remove()
    }
)

test('accepted partial input fires one input event',
    async t => {
        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="partial-input"' +
                ' maxlength="5">' +
            '</markdown-area>'
        )

        const el = await waitFor(
            '#partial-input'
        ) as MdAreaValidity
        el.focus()
        document.execCommand('insertText', false, 'abc')

        const events:Event[] = []
        el.addEventListener('input', (e) => events.push(e))

        document.execCommand('insertText', false, 'defgh')
        t.equal(
            el.value,
            'abcde',
            'value truncated to maxlength'
        )
        t.equal(
            events.length,
            1,
            'one input event for partial accept'
        )
        t.equal(
            el.textContent,
            el.value,
            'textContent equals value'
        )
        el.remove()
    }
)

test('undo restores selection position', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<markdown-area id="undo-sel"></markdown-area>'
    )

    const el = await waitFor('#undo-sel') as MdArea
    el.focus()
    document.execCommand('insertText', false, 'hello')

    await new Promise(r => setTimeout(r, 30))

    document.execCommand('insertText', false, ' world')

    el.dispatchEvent(undoKey())

    const sel = document.getSelection()!
    if (sel.rangeCount > 0) {
        t.ok(
            el.contains(sel.getRangeAt(0).startContainer),
            'selection is inside the host after undo'
        )
    }
    t.equal(
        el.value,
        'hello',
        'value restored'
    )
    el.remove()
})

test('paste restores as a whole action on undo', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<markdown-area id="paste-undo"></markdown-area>'
    )

    const el = await waitFor('#paste-undo') as MdArea
    el.focus()
    document.execCommand('insertText', false, 'before')

    await new Promise(r => setTimeout(r, 30))

    document.execCommand('insertText', false, 'pasted text')

    el.dispatchEvent(undoKey())
    t.equal(
        el.value,
        'before',
        'paste undone as one action'
    )
    el.remove()
})

test('select-all and replace undoes as one action',
    async t => {
        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="replace-undo">' +
                'original' +
            '</markdown-area>'
        )

        const el = await waitFor('#replace-undo') as MdArea
        el.focus()
        document.execCommand('selectAll')
        document.execCommand(
            'insertText', false, 'replaced'
        )

        el.dispatchEvent(undoKey())
        t.equal(
            el.value,
            'original',
            'replacement undone as one action'
        )
        el.remove()
    }
)

test('deletion undoes as one action', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<markdown-area id="delete-undo">hello world' +
        '</markdown-area>'
    )

    const el = await waitFor('#delete-undo') as MdArea
    el.focus()
    document.execCommand('selectAll')
    document.execCommand('delete')

    t.equal(el.value, '', 'text deleted')

    el.dispatchEvent(undoKey())
    t.equal(
        el.value,
        'hello world',
        'deletion undone, full value restored'
    )
    el.remove()
})

test('new edit after undo discards redo branch', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<markdown-area id="redo-discard">' +
        '</markdown-area>'
    )

    const el = await waitFor('#redo-discard') as MdArea
    el.focus()
    document.execCommand('insertText', false, 'one')

    await new Promise(r => setTimeout(r, 30))

    document.execCommand('insertText', false, 'two')

    el.dispatchEvent(undoKey())
    t.equal(el.value, 'one', 'undo to one')

    document.execCommand('insertText', false, 'three')

    el.dispatchEvent(redoKeyShift())
    t.equal(
        el.value,
        'onethree',
        'redo does nothing after new edit'
    )
    el.remove()
})

test('undo at start of history leaves value unchanged',
    async t => {
        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="undo-start">' +
            '</markdown-area>'
        )

        const el = await waitFor('#undo-start') as MdArea
        el.focus()
        document.execCommand('insertText', false, 'text')

        el.dispatchEvent(undoKey())
        t.equal(el.value, '', 'undone to empty')

        el.dispatchEvent(undoKey())
        t.equal(
            el.value,
            '',
            'extra undo leaves value unchanged'
        )
        el.remove()
    }
)

test('redo at end of history leaves value unchanged',
    async t => {
        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="redo-end">' +
            '</markdown-area>'
        )

        const el = await waitFor('#redo-end') as MdArea
        el.focus()
        document.execCommand('insertText', false, 'text')

        el.dispatchEvent(redoKeyShift())
        t.equal(
            el.value,
            'text',
            'redo at end leaves value unchanged'
        )
        el.remove()
    }
)

test('assigning value clears history', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<markdown-area id="val-clear-hist">' +
        '</markdown-area>'
    )

    const el = await waitFor('#val-clear-hist') as MdArea
    el.focus()
    document.execCommand('insertText', false, 'typed')

    el.value = 'programmatic'

    el.dispatchEvent(undoKey())
    t.equal(
        el.value,
        'programmatic',
        'undo does nothing after value assignment'
    )
    el.remove()
})

test('assigning same value still clears history', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<markdown-area id="val-same-clear">' +
        '</markdown-area>'
    )

    const el = await waitFor('#val-same-clear') as MdArea
    el.focus()
    document.execCommand('insertText', false, 'same')

    el.value = 'same'

    el.dispatchEvent(undoKey())
    t.equal(
        el.value,
        'same',
        'undo cannot resurrect earlier text'
    )
    el.remove()
})

test('undo emits exactly one host-targeted input event',
    async t => {
        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="undo-ev">' +
            '</markdown-area>'
        )

        const el = await waitFor('#undo-ev') as MdArea
        el.focus()
        document.execCommand('insertText', false, 'typed')

        const events:Event[] = []
        el.addEventListener('input', e => events.push(e))

        el.dispatchEvent(undoKey())

        t.equal(
            events.length,
            1,
            'exactly one input event from undo'
        )
        t.equal(
            events[0].target,
            el,
            'input event target is the host'
        )
        t.equal(
            el.textContent,
            el.value,
            'textContent equals value after undo'
        )
        el.remove()
    }
)

test('redo emits exactly one host-targeted input event',
    async t => {
        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="redo-ev">' +
            '</markdown-area>'
        )

        const el = await waitFor('#redo-ev') as MdArea
        el.focus()
        document.execCommand('insertText', false, 'typed')

        el.dispatchEvent(undoKey())

        const events:Event[] = []
        el.addEventListener('input', e => events.push(e))

        el.dispatchEvent(redoKeyShift())

        t.equal(
            events.length,
            1,
            'exactly one input event from redo'
        )
        t.equal(
            events[0].target,
            el,
            'redo input event target is the host'
        )
        t.equal(
            el.textContent,
            el.value,
            'textContent equals value after redo'
        )
        el.remove()
    }
)

// -- Ticket 06: List continuation and exit --

function enterKey ():KeyboardEvent {
    return new KeyboardEvent('keydown', {
        key:'Enter',
        bubbles:true,
        cancelable:true,
    })
}

test('Enter in non-empty unordered item continues the list',
    async t => {
        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="list-ul-cont">' +
            '</markdown-area>'
        )

        const el = await waitFor(
            '#list-ul-cont'
        ) as MdArea
        el.focus()
        document.execCommand(
            'insertText', false, '- item one'
        )

        t.equal(
            el.value,
            '- item one',
            'value before Enter'
        )

        el.dispatchEvent(enterKey())

        t.ok(
            el.value.includes('- item one\n- '),
            'value has continuation marker'
        )
        t.equal(
            el.textContent,
            el.value,
            'textContent equals value'
        )
        el.remove()
    }
)

test('Enter in non-empty unordered * item continues with *',
    async t => {
        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="list-star-cont">' +
            '</markdown-area>'
        )

        const el = await waitFor(
            '#list-star-cont'
        ) as MdArea
        el.focus()
        document.execCommand(
            'insertText', false, '* starred item'
        )

        el.dispatchEvent(enterKey())

        t.ok(
            el.value.includes('* starred item\n* '),
            'continuation uses same marker style'
        )
        el.remove()
    }
)

test('Enter preserves indentation on unordered continuation',
    async t => {
        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="list-indent-cont">' +
            '</markdown-area>'
        )

        const el = await waitFor(
            '#list-indent-cont'
        ) as MdArea
        el.focus()
        document.execCommand(
            'insertText', false, '  - indented item'
        )

        el.dispatchEvent(enterKey())

        t.ok(
            el.value.includes(
                '  - indented item\n  - '
            ),
            'continuation preserves indentation'
        )
        el.remove()
    }
)

test('Enter in non-empty ordered item continues with next num',
    async t => {
        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="list-ol-cont">' +
            '</markdown-area>'
        )

        const el = await waitFor(
            '#list-ol-cont'
        ) as MdArea
        el.focus()
        document.execCommand(
            'insertText', false, '1. first item'
        )

        el.dispatchEvent(enterKey())

        t.ok(
            el.value.includes('1. first item\n2. '),
            'ordered continuation increments number'
        )
        t.equal(
            el.textContent,
            el.value,
            'textContent equals value'
        )
        el.remove()
    }
)

test('Enter in ordered item preserves indent and separator',
    async t => {
        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="list-ol-sep">' +
            '</markdown-area>'
        )

        const el = await waitFor(
            '#list-ol-sep'
        ) as MdArea
        el.focus()
        document.execCommand(
            'insertText', false, '  3) third thing'
        )

        el.dispatchEvent(enterKey())

        t.ok(
            el.value.includes(
                '  3) third thing\n  4) '
            ),
            'preserves indent and ) separator'
        )
        el.remove()
    }
)

test('Enter in non-empty task item starts unchecked task',
    async t => {
        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="list-task-cont">' +
            '</markdown-area>'
        )

        const el = await waitFor(
            '#list-task-cont'
        ) as MdArea
        el.focus()
        document.execCommand(
            'insertText', false, '- [x] done task'
        )

        el.dispatchEvent(enterKey())

        t.ok(
            el.value.includes(
                '- [x] done task\n- [ ] '
            ),
            'continuation is unchecked task'
        )
        t.equal(
            el.textContent,
            el.value,
            'textContent equals value'
        )
        el.remove()
    }
)

test('Enter in unchecked task continues with unchecked',
    async t => {
        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="list-task-unc">' +
            '</markdown-area>'
        )

        const el = await waitFor(
            '#list-task-unc'
        ) as MdArea
        el.focus()
        document.execCommand(
            'insertText', false, '- [ ] todo item'
        )

        el.dispatchEvent(enterKey())

        t.ok(
            el.value.includes(
                '- [ ] todo item\n- [ ] '
            ),
            'unchecked task continues with unchecked'
        )
        el.remove()
    }
)

test('Enter in task preserves existing checked state',
    async t => {
        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="list-task-keep">' +
            '</markdown-area>'
        )

        const el = await waitFor(
            '#list-task-keep'
        ) as MdArea
        el.focus()
        document.execCommand(
            'insertText',
            false,
            '- [x] checked task',
        )

        t.ok(
            el.value.includes('- [x] checked task'),
            'original checked state preserved'
        )
        el.remove()
    }
)

test('Enter on empty unordered item removes marker',
    async t => {
        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="list-ul-exit">' +
            '</markdown-area>'
        )

        const el = await waitFor(
            '#list-ul-exit'
        ) as MdArea
        el.focus()
        document.execCommand(
            'insertText', false, '- item'
        )
        // Use continuation to create the empty item
        el.dispatchEvent(enterKey())
        t.ok(
            el.value.includes('- item\n- '),
            'continuation created empty item'
        )

        // Now press Enter on the empty item to exit
        el.dispatchEvent(enterKey())

        t.ok(
            !el.value.includes('- \n') &&
            !el.value.endsWith('- '),
            'empty marker removed'
        )
        t.equal(
            el.textContent,
            el.value,
            'textContent equals value'
        )
        el.remove()
    }
)

test('Enter on empty ordered item removes marker',
    async t => {
        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="list-ol-exit">' +
            '</markdown-area>'
        )

        const el = await waitFor(
            '#list-ol-exit'
        ) as MdArea
        el.focus()
        document.execCommand(
            'insertText', false, '1. first'
        )
        el.dispatchEvent(enterKey())
        t.ok(
            el.value.includes('1. first\n2. '),
            'ordered continuation created'
        )

        el.dispatchEvent(enterKey())

        t.ok(
            !el.value.includes('2. '),
            'empty ordered marker removed'
        )
        el.remove()
    }
)

// `marked` reads a bare `- [ ] ` as a plain item with the text `[ ]`
// (faults/list-enter-continues-where-marked-sees-no-item.md), so Enter
// continues it, and the next Enter, on the empty `- `, ends the list.
test('Enter on a bare task box continues, then ends the list',
    async t => {
        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="list-task-exit">' +
            '</markdown-area>'
        )

        const el = await waitFor(
            '#list-task-exit'
        ) as MdArea
        el.focus()
        document.execCommand(
            'insertText', false, '- [x] done'
        )
        el.dispatchEvent(enterKey())
        t.ok(
            el.value.includes('- [x] done\n- [ ] '),
            'task continuation created'
        )

        el.dispatchEvent(enterKey())
        t.equal(el.value, '- [x] done\n- [ ] \n- ',
            'a bare box is continued as a plain item')

        el.dispatchEvent(enterKey())
        t.equal(el.value, '- [x] done\n- [ ] \n',
            'the empty item is removed')
        el.remove()
    }
)

test('Enter on indented empty item removes marker and indent',
    async t => {
        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="list-indent-exit">' +
            '</markdown-area>'
        )

        const el = await waitFor(
            '#list-indent-exit'
        ) as MdArea
        el.focus()
        document.execCommand(
            'insertText', false, '  - item'
        )
        el.dispatchEvent(enterKey())
        t.ok(
            el.value.includes('  - item\n  - '),
            'indented continuation created'
        )

        el.dispatchEvent(enterKey())

        t.ok(
            !el.value.endsWith('  - '),
            'indented empty marker fully removed'
        )
        el.remove()
    }
)

test('Enter outside a list does not prevent default',
    async t => {
        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="list-no-cont">' +
            '</markdown-area>'
        )

        const el = await waitFor(
            '#list-no-cont'
        ) as MdArea
        el.focus()
        document.execCommand(
            'insertText', false, 'plain text'
        )

        const ev = enterKey()
        el.dispatchEvent(ev)

        t.equal(
            ev.defaultPrevented,
            false,
            'Enter not prevented outside a list'
        )
        t.ok(
            !el.value.includes('- ') &&
            !el.value.includes('1. '),
            'no list marker invented'
        )
        el.remove()
    }
)

test('Enter inside fenced code does not continue list',
    async t => {
        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="list-fence">' +
            '</markdown-area>'
        )

        const el = await waitFor(
            '#list-fence'
        ) as MdArea
        el.focus()
        document.execCommand(
            'insertText', false, '```\n- not a list'
        )

        const ev = enterKey()
        el.dispatchEvent(ev)

        t.equal(
            ev.defaultPrevented,
            false,
            'Enter not prevented in fenced code'
        )
        el.remove()
    }
)

/** Press Enter at the end of `value`; return whether it was handled. */
async function enterAtEnd (el:MdArea, value:string):Promise<boolean> {
    el.value = value
    el.focus()
    el.setSelectionRange(value.length, value.length)
    // Let `selectionchange` record the caret, as a user's would be.
    await new Promise(r => setTimeout(r, 0))
    const ev = enterKey()
    el.dispatchEvent(ev)
    return ev.defaultPrevented
}

test('Enter at column 0 of a quoted fenced line continues no list',
    async t => {
        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="list-fence-column-zero"></markdown-area>'
        )
        const el = await waitFor('#list-fence-column-zero') as MdArea
        const value = '> ```\n> - a'
        el.value = value
        el.focus()
        el.setSelectionRange(6, 6)
        await new Promise(r => setTimeout(r, 0))
        const ev = enterKey()
        el.dispatchEvent(ev)
        t.equal(ev.defaultPrevented, false, 'Enter was left to the browser')
        t.equal(el.value, value, 'no marker was added')
        el.remove()
    }
)

test('Enter in a fence opened inside a list item adds no marker',
    async t => {
        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="list-fence-in-item"></markdown-area>'
        )
        const el = await waitFor('#list-fence-in-item') as MdArea
        const value = '- ```\n  - a'
        const handled = await enterAtEnd(el, value)
        t.equal(handled, false, 'Enter is left to the browser')
        t.equal(el.value, value, 'no list marker in the code')
        el.remove()
    }
)

test('Enter after an indented code line with a fence continues the list',
    async t => {
        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="list-fence-indented"></markdown-area>'
        )
        const el = await waitFor('#list-fence-indented') as MdArea
        const value = '    ```\n- a'
        const handled = await enterAtEnd(el, value)
        t.equal(handled, true, 'Enter continues the list')
        t.equal(el.value, value + '\n- ', 'a new item follows')
        el.remove()
    }
)

test('an indented fence line does not close a fence for Enter',
    async t => {
        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="list-fence-close"></markdown-area>'
        )
        const el = await waitFor('#list-fence-close') as MdArea
        const value = '~~~\n    ~~~\n- a'
        const handled = await enterAtEnd(el, value)
        t.equal(handled, false, 'Enter is left to the browser')
        t.equal(el.value, value, 'no list marker in the code')
        el.remove()
    }
)

test('list continuation with active selection replaces it',
    async t => {
        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="list-sel-replace">' +
            '</markdown-area>'
        )

        const el = await waitFor(
            '#list-sel-replace'
        ) as MdArea
        el.focus()
        document.execCommand(
            'insertText', false, '- hello world'
        )

        // Select " world" (last 6 chars)
        const sel = document.getSelection()!
        const walker = document.createTreeWalker(
            el, NodeFilter.SHOW_TEXT
        )
        let textNode = walker.nextNode()
        while (walker.nextNode()) {
            textNode = walker.currentNode
        }
        if (textNode) {
            const range = document.createRange()
            const text = textNode as Text
            // const fullLen = el.textContent!.length
            range.setStart(
                text, text.length - 6
            )
            range.setEnd(text, text.length)
            sel.removeAllRanges()
            sel.addRange(range)
        }

        el.dispatchEvent(enterKey())

        t.ok(
            el.value.includes('- hello\n- '),
            'selected text replaced and list continued'
        )
        t.ok(
            !el.value.includes('world'),
            'selected text was removed'
        )
        el.remove()
    }
)

test('list continuation undoes as one complete action',
    async t => {
        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="list-undo">' +
            '</markdown-area>'
        )

        const el = await waitFor('#list-undo') as MdArea
        el.focus()
        document.execCommand(
            'insertText', false, '- item'
        )

        await new Promise(r => setTimeout(r, 30))

        el.dispatchEvent(enterKey())

        t.ok(
            el.value.includes('- item\n- '),
            'continuation applied'
        )

        el.dispatchEvent(undoKey())

        t.equal(
            el.value,
            '- item',
            'undo restores pre-continuation value'
        )

        el.dispatchEvent(redoKeyShift())

        t.ok(
            el.value.includes('- item\n- '),
            'redo restores continuation'
        )
        el.remove()
    }
)

test('list exit undoes as one complete action',
    async t => {
        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="list-exit-undo">' +
            '</markdown-area>'
        )

        const el = await waitFor(
            '#list-exit-undo'
        ) as MdArea
        el.focus()
        document.execCommand(
            'insertText', false, '- item'
        )

        await new Promise(r => setTimeout(r, 30))

        el.dispatchEvent(enterKey())
        // Now on empty "- " line
        const beforeExit = el.value

        el.dispatchEvent(enterKey())
        // Exited: marker removed
        t.ok(
            !el.value.endsWith('- '),
            'exit applied'
        )

        el.dispatchEvent(undoKey())

        t.equal(
            el.value,
            beforeExit,
            'undo restores pre-exit value with marker'
        )
        el.remove()
    }
)

test('list continuation undo restores prior selection',
    async t => {
        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="list-sel-undo">' +
            '</markdown-area>'
        )

        const el = await waitFor(
            '#list-sel-undo'
        ) as MdArea

        // Set the value synchronously; the preview is built in setup,
        // so the text nodes are current and no restyle is pending when
        // we select below.
        el.value = '- hello world'
        el.focus()

        // The preview renders the item as separate text nodes for the
        // marker and the content; find the content node by its text and
        // select the last 5 characters of it.
        const walker = document.createTreeWalker(
            el, NodeFilter.SHOW_TEXT
        )
        const nodes:Node[] = []
        while (walker.nextNode()) {
            nodes.push(walker.currentNode)
        }

        const content = (nodes.find(
            n => (n as Text).textContent === 'hello world'
        ) ?? null) as Text|null

        t.ok(
            content !== null,
            'content text node exists after value set'
        )

        // Sum of the lengths of the preceding text nodes gives the
        // host offset of the content node.
        let nodeOffset = 0
        for (const n of nodes) {
            if (n === content) break
            nodeOffset += (n as Text).length
        }

        const sel = document.getSelection()!
        const range = document.createRange()
        range.setStart(content as Node, 5)
        range.setEnd(content as Node, 10)
        sel.removeAllRanges()
        sel.addRange(range)

        const startOff = nodeOffset + 5
        const endOff = nodeOffset + 10

        const saved = sel.getRangeAt(0)
        t.equal(
            saved.startOffset,
            5,
            'selection start in the content text node'
        )
        t.equal(
            saved.endOffset,
            10,
            'selection end in the content text node'
        )

        el.dispatchEvent(enterKey())

        t.ok(
            el.value.includes('- hello\n- '),
            'continuation applied'
        )

        el.dispatchEvent(undoKey())

        t.equal(
            el.value,
            '- hello world',
            'undo restores prior value'
        )

        // Verify the restored selection against the host offsets, since
        // the rebuilt preview may split the item into different text
        // nodes than the pre-edit tree.
        const after = document.getSelection()!
        if (after.rangeCount === 0) {
            t.fail('undo restores a selection range')
            el.remove()
            return
        }
        const ar = after.getRangeAt(0)
        const freshWalker = document.createTreeWalker(
            el, NodeFilter.SHOW_TEXT
        )
        let hostOff = 0
        let startHost = -1
        let endHost = -1
        while (freshWalker.nextNode()) {
            const n = freshWalker.currentNode
            if (n === ar.startContainer) {
                startHost = hostOff + ar.startOffset
            }
            if (n === ar.endContainer) {
                endHost = hostOff + ar.endOffset
            }
            hostOff += (n as Text).length
        }
        t.equal(
            startHost,
            startOff,
            'undo restores selection start offset'
        )
        t.equal(
            endHost,
            endOff,
            'undo restores selection end offset'
        )

        el.remove()
    }
)

test('caret is placed for continued typing after continuation',
    async t => {
        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="list-caret">' +
            '</markdown-area>'
        )

        const el = await waitFor(
            '#list-caret'
        ) as MdArea
        el.focus()
        document.execCommand(
            'insertText', false, '- item'
        )

        el.dispatchEvent(enterKey())

        // Type on the new line
        document.execCommand(
            'insertText', false, 'next'
        )

        t.ok(
            el.value.includes('- item\n- next'),
            'typing continues after continuation marker'
        )
        el.remove()
    }
)

test('list continuation emits one host-targeted input event',
    async t => {
        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="list-input-ev">' +
            '</markdown-area>'
        )

        const el = await waitFor(
            '#list-input-ev'
        ) as MdArea
        el.focus()
        document.execCommand(
            'insertText', false, '- item'
        )

        const events:Event[] = []
        el.addEventListener('input', e => events.push(e))

        el.dispatchEvent(enterKey())

        t.equal(
            events.length,
            1,
            'exactly one input event from continuation'
        )
        t.equal(
            events[0].target,
            el,
            'input event target is the host'
        )
        t.equal(
            el.textContent,
            el.value,
            'textContent equals value after continuation'
        )
        el.remove()
    }
)

test('list exit emits one host-targeted input event',
    async t => {
        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="list-exit-ev">' +
            '</markdown-area>'
        )

        const el = await waitFor(
            '#list-exit-ev'
        ) as MdArea
        el.focus()
        document.execCommand(
            'insertText', false, '- item'
        )
        el.dispatchEvent(enterKey())

        const events:Event[] = []
        el.addEventListener('input', e => events.push(e))

        el.dispatchEvent(enterKey())

        t.equal(
            events.length,
            1,
            'exactly one input event from exit'
        )
        t.equal(
            events[0].target,
            el,
            'exit input event target is the host'
        )
        t.equal(
            el.textContent,
            el.value,
            'textContent equals value after exit'
        )
        el.remove()
    }
)

test('disabled host rejects list continuation',
    async t => {
        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="list-dis" disabled>' +
                '- item' +
            '</markdown-area>'
        )

        const el = await waitFor(
            '#list-dis'
        ) as MdArea
        const before = el.value

        el.dispatchEvent(enterKey())

        t.equal(
            el.value,
            before,
            'disabled host value unchanged by Enter'
        )
        el.remove()
    }
)

test('readonly host rejects list continuation',
    async t => {
        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="list-ro" readonly>' +
                '- item' +
            '</markdown-area>'
        )

        const el = await waitFor(
            '#list-ro'
        ) as MdArea
        const before = el.value

        el.dispatchEvent(enterKey())

        t.equal(
            el.value,
            before,
            'readonly host value unchanged by Enter'
        )
        el.remove()
    }
)

test('undo participates in blur-time change behavior',
    async t => {
        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="undo-change">' +
            '</markdown-area>'
        )

        const el = await waitFor('#undo-change') as MdArea
        const changes:Event[] = []
        el.addEventListener('change', e => changes.push(e))

        el.focus()
        document.execCommand('insertText', false, 'typed')
        el.dispatchEvent(undoKey())
        el.blur()

        t.equal(
            changes.length,
            0,
            'no change when undo restores focus value'
        )

        el.focus()
        document.execCommand(
            'insertText', false, 'different'
        )
        el.blur()

        t.equal(
            changes.length,
            1,
            'change fires when value differs at blur'
        )
        el.remove()
    }
)

// -- Ticket 05: Selection API and formatting shortcuts --

test('selectionStart/End read caret position after typing',
    async t => {
        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="sel-read">' +
            '</markdown-area>'
        )

        const el = await waitFor('#sel-read') as MdArea
        el.focus()
        document.execCommand('insertText', false, 'hello')

        t.equal(
            el.selectionStart,
            5,
            'selectionStart at end after typing'
        )
        t.equal(
            el.selectionEnd,
            5,
            'selectionEnd at end after typing'
        )
        el.remove()
    }
)

test('selectionStart/End reflect selection across spans',
    async t => {
        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="sel-spans">' +
            '</markdown-area>'
        )

        const el = await waitFor('#sel-spans') as MdArea
        el.focus()
        document.execCommand(
            'insertText', false, 'ab **cd** ef'
        )

        await new Promise(r => requestAnimationFrame(r))
        await new Promise(r => requestAnimationFrame(r))

        el.select()

        t.equal(
            el.selectionStart,
            0,
            'selectionStart is 0 after selectAll'
        )
        t.equal(
            el.selectionEnd,
            12,
            'selectionEnd covers full value'
        )
        el.remove()
    }
)

test('selectionStart/End with supplementary Unicode',
    async t => {
        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="sel-emoji">' +
            '</markdown-area>'
        )

        const el = await waitFor('#sel-emoji') as MdArea
        el.focus()
        document.execCommand(
            'insertText', false, '\u{1F600}ab'
        )

        t.equal(
            el.selectionStart,
            4,
            'selectionStart uses UTF-16 indexing (emoji=2)'
        )
        t.equal(
            el.selectionEnd,
            4,
            'selectionEnd uses UTF-16 indexing'
        )
        el.remove()
    }
)

test('setting selectionStart moves the caret', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<markdown-area id="sel-set-start">' +
        '</markdown-area>'
    )

    const el = await waitFor('#sel-set-start') as MdArea
    el.focus()
    document.execCommand('insertText', false, 'hello')

    el.selectionStart = 2
    t.equal(
        el.selectionStart,
        2,
        'selectionStart setter moves caret start'
    )
    el.remove()
})

test('setting selectionEnd adjusts selection end', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<markdown-area id="sel-set-end">' +
        '</markdown-area>'
    )

    const el = await waitFor('#sel-set-end') as MdArea
    el.focus()
    document.execCommand('insertText', false, 'hello')

    el.selectionStart = 1
    el.selectionEnd = 4

    t.equal(
        el.selectionStart,
        1,
        'selectionStart is 1'
    )
    t.equal(
        el.selectionEnd,
        4,
        'selectionEnd is 4'
    )
    el.remove()
})

test('setSelectionRange selects a range', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<markdown-area id="ssr-range">' +
        '</markdown-area>'
    )

    const el = await waitFor('#ssr-range') as MdArea
    el.focus()
    document.execCommand('insertText', false, 'hello')

    el.setSelectionRange(1, 4)
    t.equal(
        el.selectionStart,
        1,
        'setSelectionRange sets start'
    )
    t.equal(
        el.selectionEnd,
        4,
        'setSelectionRange sets end'
    )
    el.remove()
})

test('setSelectionRange after live preview rebuild',
    async t => {
        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="ssr-rebuild">' +
            '</markdown-area>'
        )

        const el = await waitFor('#ssr-rebuild') as MdArea
        el.focus()
        document.execCommand(
            'insertText', false, '**bold** text'
        )

        await new Promise(r => requestAnimationFrame(r))
        await new Promise(r => requestAnimationFrame(r))

        el.setSelectionRange(2, 6)
        t.equal(
            el.selectionStart,
            2,
            'start correct after rebuild'
        )
        t.equal(
            el.selectionEnd,
            6,
            'end correct after rebuild'
        )
        el.remove()
    }
)

test('setSelectionRange clamps to value length', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<markdown-area id="ssr-clamp">' +
        '</markdown-area>'
    )

    const el = await waitFor('#ssr-clamp') as MdArea
    el.focus()
    document.execCommand('insertText', false, 'abc')

    el.setSelectionRange(0, 999)
    t.equal(el.selectionEnd, 3, 'end clamped to length')

    el.setSelectionRange(-5, 2)
    t.equal(el.selectionStart, 0, 'start clamped to 0')
    el.remove()
})

test('select() selects the entire value', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<markdown-area id="sel-all">' +
        '</markdown-area>'
    )

    const el = await waitFor('#sel-all') as MdArea
    el.focus()
    document.execCommand(
        'insertText', false, 'hello world'
    )

    el.setSelectionRange(3, 3)
    el.select()

    t.equal(
        el.selectionStart,
        0,
        'select() sets start to 0'
    )
    t.equal(
        el.selectionEnd,
        11,
        'select() sets end to value length'
    )
    el.remove()
})

test('setRangeText replaces specified range', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<markdown-area id="srt-range">' +
        '</markdown-area>'
    )

    const el = await waitFor('#srt-range') as MdArea
    el.value = 'hello world'

    el.setRangeText('beautiful ', 6, 6)
    t.equal(
        el.value,
        'hello beautiful world',
        'text inserted at position'
    )
    t.equal(
        el.textContent,
        el.value,
        'textContent matches value'
    )
    el.remove()
})

test('setRangeText replaces current selection', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<markdown-area id="srt-sel">' +
        '</markdown-area>'
    )

    const el = await waitFor('#srt-sel') as MdArea
    el.focus()
    document.execCommand(
        'insertText', false, 'hello world'
    )

    el.setSelectionRange(0, 5)
    el.setRangeText('goodbye')

    t.equal(
        el.value,
        'goodbye world',
        'current selection replaced'
    )
    el.remove()
})

test('setRangeText fires no events', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<markdown-area id="srt-noev">' +
        '</markdown-area>'
    )

    const el = await waitFor('#srt-noev') as MdArea
    el.value = 'test'

    const events:string[] = []
    el.addEventListener('input', () => events.push('input'))
    el.addEventListener('change', () => events.push('change'))

    el.setRangeText('X', 0, 1)
    await new Promise(r => setTimeout(r, 50))

    t.equal(
        events.length,
        0,
        'no events from setRangeText'
    )
    el.remove()
})

test('setRangeText mode "select" selects replacement',
    async t => {
        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="srt-select">' +
            '</markdown-area>'
        )

        const el = await waitFor('#srt-select') as MdArea
        el.value = 'abcdef'
        el.focus()

        el.setRangeText('XYZ', 2, 4, 'select')
        t.equal(el.value, 'abXYZef', 'replacement applied')
        t.equal(
            el.selectionStart,
            2,
            'select mode: start at replacement start'
        )
        t.equal(
            el.selectionEnd,
            5,
            'select mode: end at replacement end'
        )
        el.remove()
    }
)

test('setRangeText mode "start" collapses before replacement',
    async t => {
        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="srt-start">' +
            '</markdown-area>'
        )

        const el = await waitFor('#srt-start') as MdArea
        el.value = 'abcdef'
        el.focus()

        el.setRangeText('XYZ', 2, 4, 'start')
        t.equal(el.value, 'abXYZef', 'replacement applied')
        t.equal(
            el.selectionStart,
            2,
            'start mode: caret at replacement start'
        )
        t.equal(
            el.selectionEnd,
            2,
            'start mode: selection collapsed'
        )
        el.remove()
    }
)

test('setRangeText mode "end" collapses after replacement',
    async t => {
        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="srt-end">' +
            '</markdown-area>'
        )

        const el = await waitFor('#srt-end') as MdArea
        el.value = 'abcdef'
        el.focus()

        el.setRangeText('XYZ', 2, 4, 'end')
        t.equal(el.value, 'abXYZef', 'replacement applied')
        t.equal(
            el.selectionStart,
            5,
            'end mode: caret after replacement'
        )
        t.equal(
            el.selectionEnd,
            5,
            'end mode: selection collapsed'
        )
        el.remove()
    }
)

test('setRangeText mode "preserve" preserves selection',
    async t => {
        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="srt-preserve">' +
            '</markdown-area>'
        )

        const el = await waitFor('#srt-preserve') as MdArea
        el.value = 'abcdef'
        el.focus()
        el.setSelectionRange(0, 1)

        el.setRangeText('XYZ', 2, 4, 'preserve')
        t.equal(el.value, 'abXYZef', 'replacement applied')
        t.equal(
            el.selectionStart,
            0,
            'preserve mode: start unchanged (before range)'
        )
        t.equal(
            el.selectionEnd,
            1,
            'preserve mode: end unchanged (before range)'
        )
        el.remove()
    }
)

test('setRangeText converts and checks offsets like a textarea',
    async t => {
        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="srt-offsets">' +
            '</markdown-area>'
        )

        const el = await waitFor('#srt-offsets') as MdArea
        const ta = document.createElement('textarea')
        document.body.appendChild(ta)

        // [start, end, selectMode] on 'abc' with the caret at 0
        const cases:[number, number, string|undefined][] = [
            // start > end throws IndexSizeError and changes nothing.
            [2, 1, 'select'],
            [99, 1, 'select'],
            // A negative offset wraps to a large one, so this is
            // start > end too.
            [-1, 2, 'select'],
            // Offsets past the end are clamped to the length.
            [-1, -1, 'select'],
            [1, 99, 'select'],
            [99, 99, 'select'],
            // Fractions are truncated and NaN is 0.
            [1.7, 2.9, 'select'],
            [NaN, NaN, 'select'],
            // Used to throw from the caret restore after the write.
            [-3, -1, undefined],
        ]

        function run (
            x:MdArea|HTMLTextAreaElement,
            [start, end, mode]:[number, number, string|undefined],
        ):[string, number|null, number|null, string|null] {
            let threw:string|null = null
            try {
                if (mode === undefined) {
                    x.setRangeText('X', start, end)
                } else {
                    x.setRangeText(
                        'X',
                        start,
                        end,
                        mode as SelectionMode
                    )
                }
            } catch (err) {
                threw = (err as Error).name
            }
            return [x.value, x.selectionStart, x.selectionEnd, threw]
        }

        for (const c of cases) {
            el.value = 'abc'
            el.focus()
            el.setSelectionRange(0, 0)
            ta.value = 'abc'
            ta.setSelectionRange(0, 0)
            t.deepEqual(
                run(el, c),
                run(ta, c),
                `${JSON.stringify(c.map(String))}: as a textarea`
            )
        }

        ta.remove()
        el.remove()
    }
)

test('setRangeText mode "preserve" adjusts the selection like a textarea',
    async t => {
        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="srt-preserve-spec">' +
            '</markdown-area>'
        )

        const el = await waitFor('#srt-preserve-spec') as MdArea
        const ta = document.createElement('textarea')
        document.body.appendChild(ta)

        // [value, selection start, selection end, replacement, start, end]
        const cases:[string, number, number, string, number, number][] = [
            // A caret at the start of the range stays there.
            ['', 0, 0, 'a', 0, 0],
            ['abc', 1, 1, 'XY', 1, 2],
            // A caret after the range moves by the change in length.
            ['abc', 3, 3, '', 0, 1],
            // The end moves on its own when only it is after the range.
            ['abcdef', 0, 5, 'XY', 2, 3],
            // An end inside the range goes to the end of the replacement.
            ['abcdef', 0, 3, 'XYZ', 2, 4],
            // A start inside the range goes to the start of it.
            ['abcdef', 3, 6, '', 2, 4],
        ]

        for (const [value, s, e, text, from, to] of cases) {
            el.value = value
            el.focus()
            el.setSelectionRange(s, e)
            el.setRangeText(text, from, to)

            ta.value = value
            ta.setSelectionRange(s, e)
            ta.setRangeText(text, from, to)

            const label = JSON.stringify([value, s, e, text, from, to])
            t.equal(el.value, ta.value, `${label}: value`)
            t.deepEqual(
                [el.selectionStart, el.selectionEnd],
                [ta.selectionStart, ta.selectionEnd],
                `${label}: selection`
            )
        }

        ta.remove()
        el.remove()
    }
)

test('setRangeText with CR or CRLF selects like a textarea', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<markdown-area id="srt-newlines"></markdown-area>'
    )

    const el = await waitFor('#srt-newlines') as MdArea
    const ta = document.createElement('textarea')
    document.body.appendChild(ta)

    const values = ['', 'ab', '```', 'a\n\n', 'a\nb', 'x\ny\nz']
    const texts = ['\r\n', '*\r\n', 'a\rb\r\n', '\r\nx', '\r', 'x\r',
        '\r\r\n']
    const modes:(SelectionMode|null)[] = [
        null, 'select', 'start', 'end', 'preserve',
    ]

    let mismatches = 0
    for (const value of values) {
        const len = value.length
        const ranges = [[0, 0], [0, Math.min(1, len)], [len, len],
            [Math.min(1, len), len]]
        for (const [a, b] of ranges) {
            for (const text of texts) {
                for (const mode of modes) {
                    el.value = value
                    el.focus()
                    el.setSelectionRange(a, b)
                    ta.value = value
                    ta.setSelectionRange(a, b)
                    if (mode === null) {
                        el.setRangeText(text)
                        ta.setRangeText(text)
                    } else {
                        el.setRangeText(text, a, b, mode)
                        ta.setRangeText(text, a, b, mode)
                    }
                    const got = [el.value, el.selectionStart,
                        el.selectionEnd]
                    const want = [ta.value, ta.selectionStart,
                        ta.selectionEnd]
                    if (JSON.stringify(got) !== JSON.stringify(want)) {
                        mismatches++
                        t.deepEqual(got, want,
                            JSON.stringify([value, a, b, text, mode]))
                    }
                }
            }
        }
    }
    t.equal(mismatches, 0, 'value and selection match a textarea')

    ta.remove()
    el.remove()
})

test('setRangeText CR replacement over "```" selects 0..2', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<markdown-area id="srt-cr-fence"></markdown-area>'
    )
    const el = await waitFor('#srt-cr-fence') as MdArea
    const ta = document.createElement('textarea')
    document.body.appendChild(ta)

    for (const x of [el, ta]) {
        x.value = '```'
        x.focus()
        x.setSelectionRange(0, 1)
        x.setRangeText('\r\n')
    }
    t.equal(el.value, ta.value, 'value as a textarea')
    t.deepEqual([el.selectionStart, el.selectionEnd],
        [ta.selectionStart, ta.selectionEnd], 'selection as a textarea')

    ta.remove()
    el.remove()
})

test('setRangeText rejects the arguments a textarea rejects', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<markdown-area id="srt-reject"></markdown-area>'
    )
    const el = await waitFor('#srt-reject') as MdArea
    const ta = document.createElement('textarea')
    document.body.appendChild(ta)

    const calls:[string, (x:any) => void][] = [
        ['start without end', x => x.setRangeText('x', 0)],
        ['empty mode', x => x.setRangeText('x', 0, 1, '')],
        ['unknown mode', x => x.setRangeText('x', 0, 1, 'Select')],
    ]
    for (const [label, call] of calls) {
        el.value = 'abc'
        ta.value = 'abc'
        let elErr:string|null = null
        let taErr:string|null = null
        try { call(el) } catch (err) { elErr = (err as Error).name }
        try { call(ta) } catch (err) { taErr = (err as Error).name }
        t.ok(taErr !== null, `${label}: the textarea throws`)
        t.equal(elErr, taErr, `${label}: same exception`)
        t.equal(el.value, 'abc', `${label}: value unchanged`)
    }

    ta.remove()
    el.remove()
})

function formatKey (
    key:string,
):KeyboardEvent {
    return new KeyboardEvent('keydown', {
        key,
        ctrlKey:!isMac(),
        metaKey:isMac(),
        bubbles:true,
        cancelable:true,
    })
}

test('Ctrl/Cmd+B wraps selection in **', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<markdown-area id="bold-wrap">' +
        '</markdown-area>'
    )

    const el = await waitFor('#bold-wrap') as MdArea
    el.focus()
    document.execCommand(
        'insertText', false, 'hello world'
    )

    el.setSelectionRange(6, 11)
    el.dispatchEvent(formatKey('b'))

    t.equal(
        el.value,
        'hello **world**',
        'Ctrl+B wraps selection in **'
    )
    t.equal(
        el.textContent,
        el.value,
        'textContent matches value'
    )
    el.remove()
})

test('Ctrl/Cmd+B preserves selected text in value',
    async t => {
        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="bold-preserve">' +
            '</markdown-area>'
        )

        const el = await waitFor(
            '#bold-preserve'
        ) as MdArea
        el.focus()
        document.execCommand(
            'insertText', false, 'abc def ghi'
        )

        el.setSelectionRange(4, 7)
        el.dispatchEvent(formatKey('b'))

        t.ok(
            el.value.includes('def'),
            'selected text preserved in value'
        )
        t.ok(
            el.value.includes('**def**'),
            'text wrapped in bold markers'
        )
        el.remove()
    }
)

// -- Checklist item 5: B/I/U toggle removes markers --

test('Ctrl/Cmd+B on **wrapped** selection removes markers',
    async t => {
        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="bold-toggle">' +
            '</markdown-area>'
        )

        const el = await waitFor('#bold-toggle') as MdArea
        el.value = 'a **bold** z'

        el.focus()
        el.setSelectionRange(4, 8)

        el.dispatchEvent(formatKey('b'))

        t.equal(
            el.value,
            'a bold z',
            'bold markers removed'
        )
        el.remove()
    }
)

test('Ctrl/Cmd+I on *wrapped* selection removes marker',
    async t => {
        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="italic-toggle">' +
            '</markdown-area>'
        )

        const el = await waitFor(
            '#italic-toggle'
        ) as MdArea
        el.value = 'x *italic* y'

        el.focus()
        el.setSelectionRange(3, 9)

        el.dispatchEvent(formatKey('i'))

        t.equal(
            el.value,
            'x italic y',
            'italic markers removed'
        )
        el.remove()
    }
)

test('Ctrl/Cmd+U on __wrapped__ selection removes markers',
    async t => {
        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="uline-toggle">' +
            '</markdown-area>'
        )

        const el = await waitFor(
            '#uline-toggle'
        ) as MdArea
        el.value = 'x __under__ y'

        el.focus()
        el.setSelectionRange(4, 9)

        el.dispatchEvent(formatKey('u'))

        t.equal(
            el.value,
            'x under y',
            'underline markers removed'
        )
        el.remove()
    }
)

// -- Checklist item 6: Ctrl/Cmd+K link --

test('Ctrl/Cmd+K wraps selection as markdown link',
    async t => {
        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="link-wrap">' +
            '</markdown-area>'
        )

        const el = await waitFor('#link-wrap') as MdArea
        el.focus()
        document.execCommand(
            'insertText', false, 'click here'
        )

        el.setSelectionRange(6, 10)
        el.dispatchEvent(formatKey('k'))

        t.equal(
            el.value,
            'click [here](url)',
            'link format applied'
        )
        t.equal(
            el.selectionStart,
            13,
            'selection start at url'
        )
        t.equal(
            el.selectionEnd,
            16,
            'selection end after url'
        )
        el.remove()
    }
)

// -- Checklist item 7: formatting is one undo action --

test('bold wrapping undoes with one undo', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<markdown-area id="bold-undo">' +
        '</markdown-area>'
    )

    const el = await waitFor('#bold-undo') as MdArea
    el.focus()
    document.execCommand(
        'insertText', false, 'hello world'
    )

    await new Promise(r => setTimeout(r, 30))

    el.setSelectionRange(6, 11)
    el.dispatchEvent(formatKey('b'))

    t.equal(
        el.value,
        'hello **world**',
        'bold applied'
    )

    el.dispatchEvent(undoKey())

    t.equal(
        el.value,
        'hello world',
        'one undo restores original'
    )

    el.dispatchEvent(redoKeyShift())

    t.equal(
        el.value,
        'hello **world**',
        'redo restores formatted'
    )
    el.remove()
})

// -- Checklist item 8: formatting fires input, honors
//    disabled/readonly --

test('formatting fires one input event', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<markdown-area id="fmt-ev">' +
        '</markdown-area>'
    )

    const el = await waitFor('#fmt-ev') as MdArea
    el.focus()
    document.execCommand(
        'insertText', false, 'text'
    )

    const events:Event[] = []
    el.addEventListener('input', e => events.push(e))

    el.setSelectionRange(0, 4)
    el.dispatchEvent(formatKey('b'))

    t.equal(events.length, 1, 'one input event')
    t.equal(
        events[0].target,
        el,
        'target is host'
    )
    t.equal(
        el.textContent,
        el.value,
        'textContent equals value'
    )
    el.remove()
})

test('disabled host rejects formatting', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<markdown-area id="fmt-dis"' +
            ' disabled>text' +
        '</markdown-area>'
    )

    const el = await waitFor('#fmt-dis') as MdArea
    el.dispatchEvent(formatKey('b'))

    t.equal(
        el.value,
        'text',
        'disabled host rejects bold'
    )
    el.remove()
})

test('readonly host rejects formatting', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<markdown-area id="fmt-ro"' +
            ' readonly>text' +
        '</markdown-area>'
    )

    const el = await waitFor('#fmt-ro') as MdArea
    el.dispatchEvent(formatKey('b'))

    t.equal(
        el.value,
        'text',
        'readonly host rejects bold'
    )
    el.remove()
})

test('Ctrl/Cmd+I wraps selection in *', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<markdown-area id="italic-wrap">' +
        '</markdown-area>'
    )

    const el = await waitFor('#italic-wrap') as MdArea
    el.focus()
    document.execCommand(
        'insertText', false, 'hello world'
    )

    el.setSelectionRange(6, 11)
    el.dispatchEvent(formatKey('i'))

    t.equal(
        el.value,
        'hello *world*',
        'Ctrl+I wraps in *'
    )
    el.remove()
})

test('Ctrl/Cmd+U wraps selection in __', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<markdown-area id="uline-wrap">' +
        '</markdown-area>'
    )

    const el = await waitFor('#uline-wrap') as MdArea
    el.focus()
    document.execCommand(
        'insertText', false, 'hello world'
    )

    el.setSelectionRange(6, 11)
    el.dispatchEvent(formatKey('u'))

    t.equal(
        el.value,
        'hello __world__',
        'Ctrl+U wraps in __'
    )
    el.remove()
})

test('formatting across token boundaries', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<markdown-area id="fmt-boundary">' +
        '</markdown-area>'
    )

    const el = await waitFor('#fmt-boundary') as MdArea
    el.focus()
    document.execCommand(
        'insertText', false, 'plain **bold** more'
    )

    await new Promise(r => requestAnimationFrame(r))
    await new Promise(r => requestAnimationFrame(r))

    el.setSelectionRange(0, 19)
    el.dispatchEvent(formatKey('i'))

    t.ok(
        el.value.includes('*'),
        'italic marker applied across boundaries'
    )
    t.equal(
        el.textContent,
        el.value,
        'textContent matches value'
    )
    el.remove()
})

test('selectionStart/End clamp to value length',
    async t => {
        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="sel-clamp">' +
            '</markdown-area>'
        )

        const el = await waitFor('#sel-clamp') as MdArea
        el.focus()
        document.execCommand('insertText', false, 'abc')

        el.selectionStart = 999
        t.equal(
            el.selectionStart,
            3,
            'selectionStart clamped to value length'
        )

        el.selectionEnd = -1
        t.equal(
            el.selectionEnd,
            0,
            'negative selectionEnd clamped to 0'
        )
        el.remove()
    }
)

test('NaN and fractional offsets convert like a textarea',
    async t => {
        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="sel-convert">' +
            '</markdown-area>'
        )

        const el = await waitFor('#sel-convert') as MdArea
        const ta = document.createElement('textarea')
        document.body.appendChild(ta)

        type Target = MdArea|HTMLTextAreaElement
        // Web IDL `unsigned long`: NaN is 0, fractions are truncated.
        // Negative and infinite offsets are left out: the host clamps
        // them (README), where a textarea wraps them or makes them 0.
        const cases:[string, (x:Target) => void][] = [
            ['selectionStart = NaN', x => { x.selectionStart = NaN }],
            ['selectionEnd = NaN', x => { x.selectionEnd = NaN }],
            ['selectionStart = 1.9', x => { x.selectionStart = 1.9 }],
            ['setSelectionRange(NaN, 2)', x => {
                x.setSelectionRange(NaN, 2)
            }],
            ['setSelectionRange(NaN, NaN)', x => {
                x.setSelectionRange(NaN, NaN)
            }],
            ['setSelectionRange(1.9, 2.9)', x => {
                x.setSelectionRange(1.9, 2.9)
            }],
        ]

        for (const [label, act] of cases) {
            el.value = 'abc'
            el.focus()
            el.setSelectionRange(0, 1)
            ta.value = 'abc'
            ta.setSelectionRange(0, 1)
            act(el)
            act(ta)
            t.deepEqual(
                [el.selectionStart, el.selectionEnd],
                [ta.selectionStart, ta.selectionEnd],
                `${label}: as a textarea`
            )
        }

        ta.remove()
        el.remove()
    }
)
// -- Ticket 09: Accessible host behavior --

test('focus() targets the host itself', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<markdown-area id="focus-host"></markdown-area>'
    )

    const el = await waitFor('#focus-host') as MdArea
    el.focus()
    t.equal(
        document.activeElement,
        el,
        'focus() puts focus on the host element'
    )
    el.remove()
})

test('label activation focuses the host', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<div id="label-act-wrap">' +
            '<label for="label-act-host">' +
                'Write here' +
            '</label>' +
            '<markdown-area id="label-act-host">' +
            '</markdown-area>' +
        '</div>'
    )

    const el = await waitFor('#label-act-host') as MdArea
    const label = document.querySelector(
        'label[for="label-act-host"]'
    )!
    label.dispatchEvent(
        new MouseEvent('click', { bubbles:true })
    )
    await new Promise(r => setTimeout(r, 50))

    t.equal(
        document.activeElement,
        el,
        'label click focuses the host'
    )
    document.getElementById('label-act-wrap')!.remove()
})

test('no extra tab stops inside the host', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<markdown-area id="no-extra-tab">' +
            'some text' +
        '</markdown-area>'
    )

    const el = await waitFor('#no-extra-tab') as MdArea
    await new Promise(r => requestAnimationFrame(r))
    await new Promise(r => requestAnimationFrame(r))

    const focusable = el.querySelectorAll(
        '[tabindex], a[href], button, input, select, textarea'
    )
    t.equal(
        focusable.length,
        0,
        'no focusable children inside the host'
    )
    el.remove()
})

// -- placeholder --

test('placeholder attribute is preserved on the host',
    async t => {
        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="ph-aria"' +
                ' placeholder="Type here...">' +
            '</markdown-area>'
        )

        const el = await waitFor('#ph-aria') as MdArea
        t.equal(
            el.getAttribute('placeholder'),
            'Type here...',
            'placeholder attribute is set'
        )

        el.setAttribute('placeholder', 'New hint')
        t.equal(
            el.getAttribute('placeholder'),
            'New hint',
            'placeholder attribute can be changed'
        )
        el.remove()
    }
)

test('placeholder does not affect value or defaultValue',
    async t => {
        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="ph-no-val"' +
                ' placeholder="hint">' +
            '</markdown-area>'
        )

        const el = await waitFor('#ph-no-val') as MdArea
        t.equal(el.value, '', 'value is empty with placeholder')
        t.equal(
            el.defaultValue,
            '',
            'defaultValue is empty with placeholder'
        )
        el.remove()
    }
)

test('changing placeholder does not fire events', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<markdown-area id="ph-no-ev"' +
            ' placeholder="old">' +
        '</markdown-area>'
    )

    const el = await waitFor('#ph-no-ev') as MdArea
    const events:string[] = []
    el.addEventListener('input', () => events.push('input'))
    el.addEventListener('change', () => events.push('change'))

    el.setAttribute('placeholder', 'new')
    await new Promise(r => setTimeout(r, 50))

    t.equal(
        events.length,
        0,
        'no events from placeholder change'
    )
    el.remove()
})

test('placeholder does not appear in FormData', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<form id="ph-form">' +
            '<markdown-area id="ph-fd" name="note"' +
                ' placeholder="Write...">' +
            '</markdown-area>' +
        '</form>'
    )

    await waitFor('#ph-fd')
    const form = document.getElementById('ph-form') as
        HTMLFormElement
    const fd = new FormData(form)
    t.equal(
        fd.get('note'),
        '',
        'FormData value is empty, not placeholder'
    )
    form.remove()
})

// -- author-supplied ARIA --

test('aria-label survives edits and re-styling', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<markdown-area id="aria-label-host"' +
            ' aria-label="Notes field">' +
        '</markdown-area>'
    )

    const el = await waitFor('#aria-label-host') as MdArea
    t.equal(
        el.getAttribute('aria-label'),
        'Notes field',
        'aria-label present after setup'
    )

    el.focus()
    document.execCommand('insertText', false, '**bold**')
    await new Promise(r => requestAnimationFrame(r))
    await new Promise(r => requestAnimationFrame(r))

    t.equal(
        el.getAttribute('aria-label'),
        'Notes field',
        'aria-label survives after re-styling'
    )
    el.remove()
})

test('aria-describedby survives disabled/readonly transitions',
    async t => {
        document.body.insertAdjacentHTML(
            'beforeend',
            '<p id="desc-text">Help text</p>' +
            '<markdown-area id="aria-desc-host"' +
                ' aria-describedby="desc-text">' +
            '</markdown-area>'
        )

        const el = await waitFor('#aria-desc-host') as MdArea
        t.equal(
            el.getAttribute('aria-describedby'),
            'desc-text',
            'aria-describedby present initially'
        )

        el.setAttribute('disabled', '')
        await new Promise(r => setTimeout(r, 50))
        t.equal(
            el.getAttribute('aria-describedby'),
            'desc-text',
            'aria-describedby survives disabled'
        )

        el.removeAttribute('disabled')
        el.setAttribute('readonly', '')
        await new Promise(r => setTimeout(r, 50))
        t.equal(
            el.getAttribute('aria-describedby'),
            'desc-text',
            'aria-describedby survives readonly'
        )

        el.removeAttribute('readonly')
        await new Promise(r => setTimeout(r, 50))
        t.equal(
            el.getAttribute('aria-describedby'),
            'desc-text',
            'aria-describedby survives re-enabling'
        )
        el.remove()
        document.getElementById('desc-text')!.remove()
    }
)

// -- autofocus --

test('autofocus host receives focus on insertion',
    async t => {
        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="autofocus-host" autofocus>' +
            '</markdown-area>'
        )

        const el = await waitFor('#autofocus-host') as MdArea
        await new Promise(r => setTimeout(r, 100))

        t.equal(
            document.activeElement,
            el,
            'autofocus host has focus after insertion'
        )
        el.remove()
    }
)

test('routine edit does not steal focus from another element',
    async t => {
        document.body.insertAdjacentHTML(
            'beforeend',
            '<input id="other-input" type="text">' +
            '<markdown-area id="no-steal-focus">' +
                'content' +
            '</markdown-area>'
        )

        const el = await waitFor('#no-steal-focus') as MdArea
        const input = document.getElementById(
            'other-input'
        ) as HTMLInputElement
        input.focus()
        t.equal(
            document.activeElement,
            input,
            'other input has focus'
        )

        el.value = 'updated'
        await new Promise(r => requestAnimationFrame(r))
        await new Promise(r => requestAnimationFrame(r))

        t.equal(
            document.activeElement,
            input,
            'focus stays on other input after edit'
        )
        el.remove()
        input.remove()
    }
)

// -- spellcheck --

test('spellcheck attribute survives preview rebuild',
    async t => {
        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="spell-host"' +
                ' spellcheck="true">' +
            '</markdown-area>'
        )

        const el = await waitFor('#spell-host') as MdArea
        t.equal(
            el.getAttribute('spellcheck'),
            'true',
            'spellcheck attribute present after setup'
        )

        el.focus()
        document.execCommand(
            'insertText', false, 'misspeled wrods'
        )
        await new Promise(r => requestAnimationFrame(r))
        await new Promise(r => requestAnimationFrame(r))

        t.equal(
            el.getAttribute('spellcheck'),
            'true',
            'spellcheck survives preview rebuild'
        )
        t.equal(
            el.spellcheck,
            true,
            'spellcheck property is true after rebuild'
        )
        el.remove()
    }
)

test('spellcheck=false is preserved', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<markdown-area id="spell-false"' +
            ' spellcheck="false">' +
        '</markdown-area>'
    )

    const el = await waitFor('#spell-false') as MdArea
    el.focus()
    document.execCommand('insertText', false, 'text')
    await new Promise(r => requestAnimationFrame(r))
    await new Promise(r => requestAnimationFrame(r))

    t.equal(
        el.spellcheck,
        false,
        'spellcheck=false preserved after rebuild'
    )
    el.remove()
})

// -- tab and disabled focus behavior --

test('editable host is focusable via focus()', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<markdown-area id="tab-editable">' +
        '</markdown-area>'
    )

    const el = await waitFor('#tab-editable') as MdArea
    el.focus()
    t.equal(
        document.activeElement,
        el,
        'editable host receives focus'
    )
    el.remove()
})

test('readonly host is focusable', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<markdown-area id="tab-ro" readonly>' +
        '</markdown-area>'
    )

    const el = await waitFor('#tab-ro') as MdArea
    el.focus()
    t.equal(
        document.activeElement,
        el,
        'readonly host receives focus'
    )
    el.remove()
})

test('disabled host does not receive focus', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<input id="dis-focus-input" type="text">' +
        '<markdown-area id="dis-focus" disabled>' +
        '</markdown-area>'
    )

    const el = await waitFor('#dis-focus') as MdArea
    const input = document.getElementById(
        'dis-focus-input'
    ) as HTMLInputElement
    input.focus()
    t.equal(
        document.activeElement,
        input,
        'input has focus initially'
    )

    el.focus()
    t.notEqual(
        document.activeElement,
        el,
        'disabled host does not take focus'
    )
    el.remove()
    input.remove()
})

// -- Review fixes: Enter list handling --

test('Enter with caret right after marker keeps the item text',
    async t => {
        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="list-mid-marker">' +
            '</markdown-area>'
        )

        const el = await waitFor(
            '#list-mid-marker'
        ) as MdArea

        const cases:[string, number][] = [
            ['- foo', 2],
            ['1. foo', 3],
            ['- [ ] foo', 6],
        ]
        for (const [val, pos] of cases) {
            el.value = val
            el.focus()
            el.setSelectionRange(pos, pos)
            el.dispatchEvent(enterKey())
            t.ok(
                el.value.includes('foo') &&
                el.value.includes('\n'),
                `"${val}" keeps text and splits the line`
            )
            t.equal(
                el.value.slice(0, pos),
                val.slice(0, pos),
                `"${val}" keeps the marker before the caret`
            )
        }
        el.remove()
    }
)

// faults/list-enter-continues-where-marked-sees-no-item.md
test('Enter leaves lines that marked does not read as list items',
    async t => {
        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="list-not-item">' +
            '</markdown-area>'
        )
        const el = await waitFor('#list-not-item') as MdArea

        const cases:[string, number, number][] = [
            ['* * *', 2, 3],
            ['    - a', 7, 7],
            ['1234567890. a', 13, 13],
            ['para\n2. x', 9, 9],
            ['<div>\n- [ ] ', 9, 9],
            ['para\n- [ ] ', 7, 7],
        ]
        for (const [val, start, end] of cases) {
            el.value = val
            el.focus()
            el.setSelectionRange(start, end)
            await new Promise(r => setTimeout(r, 0))
            const ev = enterKey()
            el.dispatchEvent(ev)
            t.equal(el.value, val, `${JSON.stringify(val)} unchanged`)
            t.ok(!ev.defaultPrevented,
                `${JSON.stringify(val)} Enter left to the browser`)
        }
        el.remove()
    }
)

// faults/list-enter-continues-where-marked-sees-no-item.md: marked
// reads `- [ ] ` as a plain item whose text is `[ ]`.
test('Enter on a bare task box continues a plain item', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<markdown-area id="list-bare-box"></markdown-area>'
    )
    const el = await waitFor('#list-bare-box') as MdArea
    el.value = '- [ ] '
    el.focus()
    el.setSelectionRange(6, 6)
    await new Promise(r => setTimeout(r, 0))
    el.dispatchEvent(enterKey())
    t.equal(el.value, '- [ ] \n- ', 'continued as a plain item')
    el.remove()
})

// faults/list-enter-ignores-tab-after-marker.md
test('Enter continues an item with a tab after its marker',
    async t => {
        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="list-tab-marker">' +
            '</markdown-area>'
        )
        const el = await waitFor('#list-tab-marker') as MdArea

        const cases:[string, number, string][] = [
            ['-\t**', 2, '-\t\n- **'],
            ['1.\t**', 3, '1.\t\n2. **'],
            ['- [ ]\t**', 6, '- [ ]\t\n- [ ] **'],
            ['*\tx', 3, '*\tx\n* '],
            ['1.\tx', 4, '1.\tx\n2. '],
            ['- [ ]\tx', 7, '- [ ]\tx\n- [ ] '],
        ]
        for (const [val, pos, expected] of cases) {
            el.value = val
            el.focus()
            el.setSelectionRange(pos, pos)
            await new Promise(r => setTimeout(r, 0))
            el.dispatchEvent(enterKey())
            t.equal(el.value, expected,
                `${JSON.stringify(val)} continues`)
        }
        el.remove()
    }
)

// faults/list-enter-continues-where-marked-sees-no-item.md: Enter adds
// exactly one item. Here the new item would also take in the last line,
// indented code until then, as an item of its own.
test('Enter leaves an item whose new line changes the lines below',
    async t => {
        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="list-enter-below"></markdown-area>'
        )
        const el = await waitFor('#list-enter-below') as MdArea
        const val = '-\tx\n  1. x\n\n    - c'
        el.value = val
        el.focus()
        el.setSelectionRange(2, 2)
        await new Promise(r => setTimeout(r, 0))
        const ev = enterKey()
        el.dispatchEvent(ev)
        t.equal(el.value, val, 'value unchanged')
        t.ok(!ev.defaultPrevented, 'Enter left to the browser')
        el.remove()
    }
)

test('list continuation entry stores the post-edit caret',
    async t => {
        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="list-post-sel">' +
            '</markdown-area>'
        )

        const el = await waitFor(
            '#list-post-sel'
        ) as MdArea
        el.value = '- a'
        el.focus()
        el.setSelectionRange(3, 3)
        el.dispatchEvent(enterKey())
        t.equal(el.value, '- a\n- ', 'continued')
        t.equal(el.selectionStart, 6, 'caret after new marker')

        el.dispatchEvent(formatKey('k'))
        t.equal(el.value, '- a\n- [](url)', 'link applied')

        el.dispatchEvent(undoKey())
        t.equal(el.value, '- a\n- ', 'undo link')
        t.equal(
            el.selectionStart,
            6,
            'undo restores caret after the marker'
        )

        el.dispatchEvent(undoKey())
        t.equal(el.value, '- a', 'undo continuation')
        el.dispatchEvent(redoKeyShift())
        t.equal(el.value, '- a\n- ', 'redo continuation')
        t.equal(
            el.selectionStart,
            6,
            'redo restores caret after the marker'
        )
        el.remove()
    }
)

test('Enter during IME composition is left to the browser',
    async t => {
        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="list-ime">' +
            '</markdown-area>'
        )

        const el = await waitFor('#list-ime') as MdArea
        el.value = '- a'
        el.focus()
        el.setSelectionRange(3, 3)

        const ev = new KeyboardEvent('keydown', {
            key:'Enter',
            isComposing:true,
            bubbles:true,
            cancelable:true,
        })
        el.dispatchEvent(ev)
        t.equal(ev.defaultPrevented, false, 'Enter not prevented')
        t.equal(el.value, '- a', 'no list continuation')

        let submitted = 0
        el.addEventListener('markdown-area:submit', () => {
            submitted++
        })
        const modEv = new KeyboardEvent('keydown', {
            key:'Enter',
            ctrlKey:true,
            isComposing:true,
            bubbles:true,
            cancelable:true,
        })
        el.dispatchEvent(modEv)
        t.equal(submitted, 0, 'no submit event during composition')
        t.equal(
            modEv.defaultPrevented,
            false,
            'Ctrl+Enter not prevented during composition'
        )
        el.remove()
    }
)

test('author tabindex survives readonly and disabled toggles',
    async t => {
        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="tab-author-a" tabindex="-1">' +
            '</markdown-area>' +
            '<markdown-area id="tab-author-b" readonly' +
            ' tabindex="3"></markdown-area>'
        )

        const a = await waitFor('#tab-author-a') as MdArea
        const b = await waitFor('#tab-author-b') as MdArea
        const flush = () => new Promise(r => setTimeout(r, 0))

        t.equal(
            b.getAttribute('tabindex'),
            '3',
            'readonly setup keeps author tabindex'
        )

        a.setAttribute('readonly', '')
        await flush()
        a.removeAttribute('readonly')
        await flush()
        t.equal(
            a.getAttribute('tabindex'),
            '-1',
            'readonly toggle keeps author tabindex'
        )

        a.setAttribute('disabled', '')
        await flush()
        a.removeAttribute('disabled')
        await flush()
        t.equal(
            a.getAttribute('tabindex'),
            '-1',
            'disabled toggle keeps author tabindex'
        )
        a.remove()
        b.remove()
    }
)

test('a tabindex the page writes over the added one is kept',
    async t => {
        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="tab-over-a" readonly></markdown-area>' +
            '<markdown-area id="tab-over-b" readonly></markdown-area>' +
            '<markdown-area id="tab-over-c" readonly></markdown-area>'
        )
        const a = await waitFor('#tab-over-a') as MdArea
        const b = await waitFor('#tab-over-b') as MdArea
        const c = await waitFor('#tab-over-c') as MdArea
        const flush = () => new Promise(r => setTimeout(r, 0))
        t.equal(a.getAttribute('tabindex'), '0', 'readonly adds one')

        // Both in the same task, before the observer runs.
        a.setAttribute('tabindex', '-1')
        a.removeAttribute('readonly')
        await flush()
        t.equal(
            a.getAttribute('tabindex'),
            '-1',
            'removing readonly keeps the page tabindex'
        )

        b.setAttribute('tabindex', '2')
        await flush()
        b.setAttribute('disabled', '')
        await flush()
        t.equal(
            b.getAttribute('tabindex'),
            '2',
            'disabling keeps the page tabindex'
        )

        // The page takes the added tabindex away, then writes its own.
        c.removeAttribute('tabindex')
        await flush()
        c.setAttribute('tabindex', '-1')
        await flush()
        c.removeAttribute('readonly')
        await flush()
        t.equal(
            c.getAttribute('tabindex'),
            '-1',
            'a tabindex written after removing the added one is kept'
        )
        a.remove()
        b.remove()
        c.remove()
    }
)

test('readonly adds a tabindex again after the page removed it',
    async t => {
        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="tab-readd" readonly></markdown-area>'
        )
        const el = await waitFor('#tab-readd') as MdArea
        const flush = () => new Promise(r => setTimeout(r, 0))

        el.removeAttribute('tabindex')
        await flush()
        el.removeAttribute('readonly')
        await flush()
        t.equal(el.hasAttribute('tabindex'), false, 'none while editable')

        el.setAttribute('readonly', '')
        await flush()
        t.equal(el.getAttribute('tabindex'), '0', 'readonly adds one')
        el.removeAttribute('readonly')
        await flush()
        t.equal(
            el.hasAttribute('tabindex'),
            false,
            'and removes it again'
        )
        el.remove()
    }
)

test('Enter after a spaced thematic break is not a list item',
    async t => {
        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="list-hr">' +
            '</markdown-area>'
        )

        const el = await waitFor('#list-hr') as MdArea
        for (const val of ['* * *', '- - -', '  - - - -']) {
            el.value = val
            el.focus()
            el.setSelectionRange(val.length, val.length)
            const ev = enterKey()
            el.dispatchEvent(ev)
            t.equal(
                ev.defaultPrevented,
                false,
                `"${val}" Enter not prevented`
            )
            t.equal(el.value, val, `"${val}" gets no list marker`)
        }
        el.remove()
    }
)

test('Enter falls back to a bare newline at maxlength',
    async t => {
        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="list-maxlen" maxlength="5">' +
            '</markdown-area>'
        )

        const el = await waitFor('#list-maxlen') as MdArea
        el.value = '- ab'
        el.focus()
        el.setSelectionRange(4, 4)
        el.dispatchEvent(enterKey())
        t.equal(el.value, '- ab\n', 'plain newline inserted')
        t.equal(el.selectionStart, 5, 'caret after the newline')

        el.value = '- abc'
        el.setSelectionRange(5, 5)
        el.dispatchEvent(enterKey())
        t.equal(el.value, '- abc', 'nothing inserted when full')
        el.remove()
    }
)

// -- Ticket 10: Theming and bounded auto-growth --

/**
 * Apply the element's real stylesheet for the duration of one test.
 * The runner bundles JS only, so CSS is imported as text.
 */
function useStylesheet ():() => void {
    const style = document.createElement('style')
    style.textContent = stylesheet as unknown as string
    document.head.appendChild(style)
    return () => style.remove()
}

function lines (n:number):string {
    return Array.from({ length:n }, (_, i) => `line ${i}`).join('\n')
}

test('host grows to the author max-height, scrolls, and shrinks',
    async t => {
        const unstyle = useStylesheet()
        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="grow-host" style="' +
            'min-height: 40px; max-height: 120px; ' +
            'font: 16px/20px monospace; padding: 0; border: 0' +
            '"></markdown-area>'
        )
        const el = await waitFor('#grow-host') as MdArea

        t.equal(el.offsetHeight, 40, 'empty host sits at min-height')

        el.value = lines(4)
        const grown = el.offsetHeight
        t.ok(
            grown > 40 && grown < 120,
            'a few lines grow the host past min-height'
        )
        t.equal(
            el.scrollHeight,
            el.clientHeight,
            'below the cap, content is not clipped'
        )

        el.value = lines(30)
        t.equal(el.offsetHeight, 120, 'a long value stops at max-height')
        t.ok(
            el.scrollHeight > el.clientHeight,
            'content past the cap overflows'
        )
        el.scrollTop = 10_000
        t.ok(el.scrollTop > 0, 'the host scrolls inside the cap')

        el.value = 'short'
        t.equal(
            el.offsetHeight,
            40,
            'reducing the value shrinks back to min-height'
        )

        el.remove()
        unstyle()
    }
)

test('editing at a capped height keeps value and selection',
    async t => {
        const unstyle = useStylesheet()
        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="cap-edit" style="' +
            'max-height: 60px; font: 16px/20px monospace' +
            '"></markdown-area>'
        )
        const el = await waitFor('#cap-edit') as MdArea
        const start = lines(30)
        el.value = start
        el.focus()

        const at = start.indexOf('line 25')
        el.setSelectionRange(at, at)
        document.execCommand('insertText', false, '**x** ')
        await new Promise(resolve => requestAnimationFrame(resolve))

        const expected = start.slice(0, at) + '**x** ' + start.slice(at)
        t.equal(el.value, expected, 'edit lands at the caret')
        t.equal(el.textContent, expected, 'host text equals value')
        t.equal(el.selectionStart, at + 6, 'caret after insertion')
        t.equal(el.selectionEnd, at + 6, 'selection is collapsed')

        el.setSelectionRange(3, 8)
        t.equal(el.selectionStart, 3, 'selection moves near the top')
        t.equal(el.selectionEnd, 8, 'selection end near the top')
        t.ok(el.offsetHeight <= 60, 'host stays capped while editing')

        el.remove()
        unstyle()
    }
)

test('long value is fully preserved in value and textContent',
    async t => {
        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="long-val"></markdown-area>'
        )

        const el = await waitFor('#long-val') as MdArea
        const lines:string[] = []
        for (let i = 0; i < 30; i++) {
            lines.push(`line ${i}`)
        }
        const longText = lines.join('\n')

        el.value = longText
        t.equal(
            el.value,
            longText,
            'long value fully preserved'
        )
        t.equal(
            el.textContent,
            longText,
            'long textContent matches value'
        )
        el.remove()
    }
)

test('reducing value after long content works correctly',
    async t => {
        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="reduce-val"></markdown-area>'
        )

        const el = await waitFor('#reduce-val') as MdArea
        const lines:string[] = []
        for (let i = 0; i < 20; i++) {
            lines.push(`line ${i}`)
        }
        el.value = lines.join('\n')

        el.value = 'short'
        t.equal(
            el.value,
            'short',
            'value reduced correctly'
        )
        t.equal(
            el.textContent,
            'short',
            'textContent matches reduced value'
        )
        el.remove()
    }
)

test('long value with blocks preserved after rAF', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<markdown-area id="long-blocks"></markdown-area>'
    )

    const el = await waitFor('#long-blocks') as MdArea
    el.focus()
    const lines:string[] = []
    for (let i = 0; i < 5; i++) {
        lines.push(`## Heading ${i}`)
        lines.push('')
        lines.push(`> blockquote ${i}`)
        lines.push('')
    }
    const longBlocks = lines.join('\n')
    el.value = longBlocks

    t.equal(
        el.textContent,
        el.value,
        'textContent equals value for long block content'
    )
    t.ok(
        el.value.includes('## Heading 0'),
        'first heading preserved'
    )
    t.ok(
        el.value.includes('## Heading 4'),
        'last heading preserved'
    )
    el.remove()
})

test('caret preserved after editing multiline content',
    async t => {
        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="caret-long"></markdown-area>'
        )

        const el = await waitFor('#caret-long') as MdArea
        el.focus()
        document.execCommand(
            'insertText',
            false,
            'L1\nL2\nL3\nL4\nL5\nL6\nL7\nL8',
        )

        await new Promise(r => requestAnimationFrame(r))

        const sel = document.getSelection()
        if (sel && sel.rangeCount > 0) {
            t.ok(
                el.contains(
                    sel.getRangeAt(0).startContainer
                ),
                'caret inside host after multiline edit'
            )
        }

        t.equal(
            el.textContent,
            el.value,
            'textContent equals value after multiline'
        )
        el.remove()
    }
)

test('custom properties do not alter value or selection',
    async t => {
        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="custom-props">' +
                '**bold** *em* `code`' +
            '</markdown-area>'
        )

        const el = await waitFor('#custom-props') as MdArea
        const original = el.value

        el.style.setProperty('--md-marker-color', 'red')
        el.style.setProperty('--md-code-bg', 'blue')
        el.style.setProperty('--md-link-color', 'green')

        await new Promise(r => requestAnimationFrame(r))

        t.equal(
            el.value,
            original,
            'value unchanged after custom property change'
        )
        t.equal(
            el.textContent,
            original,
            'textContent unchanged after custom property'
        )
        el.remove()
    }
)

test('styling hooks leave every token kind intact',
    async t => {
        const value = [
            '# Heading',
            '',
            '*em* **strong** __ubold__ ~~del~~ `code`',
            '',
            '> *quoted*',
            '',
            '- item',
            '- [x] done',
            '',
            '```js',
            'const x = 1',
            '```',
            '',
            '---',
            '',
            '[link](http://x.com)',
            '',
            'http://auto.example',
        ].join('\n')

        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="token-kinds"></markdown-area>'
        )

        const el = await waitFor('#token-kinds') as MdArea
        el.value = value
        t.equal(
            el.value,
            value,
            'value holds all token kinds'
        )

        // Author-level styles through the documented hooks.
        const style = document.createElement('style')
        style.id = 'token-kind-styles'
        style.textContent = [
            'markdown-area#token-kinds {',
            '    --md-marker-color: red;',
            '    --md-code-bg: blue;',
            '    --md-link-color: green;',
            '    font-size: 1.2em;',
            '}',
            'markdown-area#token-kinds .md-marker {',
            '    color: purple;',
            '}',
            'markdown-area#token-kinds .md-strong {',
            '    font-weight: normal;',
            '}',
            'markdown-area#token-kinds .md-code {',
            '    background: black;',
            '}',
        ].join('\n')
        document.head.appendChild(style)

        // Jump edit through the styled spans at offset zero.
        el.focus()
        el.setSelectionRange(2, 2)
        document.execCommand('insertText', false, 'z')
        t.equal(
            el.value,
            value.slice(0, 2) + 'z' + value.slice(2),
            'jump edit at offset two rewrites value'
        )

        await new Promise(r => requestAnimationFrame(r))

        const styledValue = el.value

        // Move the selection across the styled span boundaries.
        el.setSelectionRange(1, 1)
        await new Promise(r => requestAnimationFrame(r))
        el.setSelectionRange(
            styledValue.length - 15,
            styledValue.length - 10
        )
        await new Promise(r => requestAnimationFrame(r))

        t.equal(
            el.value,
            styledValue,
            'value unchanged after author styles'
        )
        t.equal(
            el.textContent,
            styledValue,
            'textContent unchanged after author styles'
        )
        t.equal(
            el.selectionStart,
            styledValue.length - 15,
            'selectionStart preserved across restyles'
        )
        t.equal(
            el.selectionEnd,
            styledValue.length - 10,
            'selectionEnd preserved across restyles'
        )

        style.remove()
        el.remove()
    }
)

test('author styles do not change server-rendered text',
    async t => {
        const value = [
            '# Heading',
            '',
            '*em* **strong** __ubold__ ~~del~~ `code`',
            '',
            '> *quoted*',
            '',
            '- item',
            '- [x] done',
            '',
            '```js',
            'const x = 1',
            '```',
            '',
            '---',
            '',
            '[link](http://x.com)',
            '',
            'http://auto.example',
        ].join('\n')

        const html = MarkdownArea.render(
            {},
            { children:value },
        )
        const style = document.createElement('style')
        style.id = 'ssr-styles'
        style.textContent = [
            'markdown-area#ssr-tokens {',
            '    --md-marker-color: red;',
            '    --md-code-bg: blue;',
            '    --md-link-color: green;',
            '}',
            'markdown-area#ssr-tokens .md-marker {',
            '    color: purple;',
            '}',
            'markdown-area#ssr-tokens .md-strong {',
            '    font-weight: normal;',
            '}',
            'markdown-area#ssr-tokens .md-code {',
            '    background: black;',
            '}',
        ].join('\n')
        document.head.appendChild(style)
        document.body.insertAdjacentHTML(
            'beforeend',
            html.replace(
                '<markdown-area>',
                '<markdown-area id="ssr-tokens">'
            )
        )

        const el = await waitFor('#ssr-tokens') as MdArea
        await new Promise(r => requestAnimationFrame(r))

        t.equal(
            el.value,
            value,
            'decoded SSR text unchanged by author styles'
        )
        t.equal(
            el.defaultValue,
            value,
            'default value unchanged by author styles'
        )
        t.equal(
            el.textContent,
            value,
            'textContent unchanged by author styles'
        )

        el.focus()
        el.select()
        document.execCommand('insertText', false, 'edited')

        t.equal(
            el.value,
            'edited',
            'edit accepted through styled spans'
        )
        t.equal(
            el.textContent,
            'edited',
            'textContent matches edited value'
        )

        style.remove()
        el.remove()
    }
)

test('empty value has no sentinel or extra elements',
    async t => {
        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="empty-sentinel">' +
            '</markdown-area>'
        )

        const el = await waitFor(
            '#empty-sentinel'
        ) as MdArea
        t.equal(el.value, '', 'empty value')
        t.equal(el.textContent, '', 'empty textContent')
        t.equal(innerBreaks(el), 0, 'no BR elements in empty host')
        t.equal(contentNodes(el).length, 0, 'no content nodes')
        el.remove()
    }
)

test('terminal newline preserved without sentinel',
    async t => {
        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="term-nl"></markdown-area>'
        )

        const el = await waitFor('#term-nl') as MdArea
        el.focus()
        document.execCommand(
            'insertText', false, 'hello\n'
        )

        t.ok(
            el.value.includes('hello\n'),
            'terminal newline in value'
        )
        t.equal(
            el.textContent,
            el.value,
            'textContent matches value with terminal nl'
        )
        el.remove()
    }
)

test('literal tab survives restyle', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<markdown-area id="tab-survive"></markdown-area>'
    )

    const el = await waitFor('#tab-survive') as MdArea
    el.focus()
    document.execCommand(
        'insertText', false, 'before\tafter'
    )

    await new Promise(r => requestAnimationFrame(r))

    t.ok(
        el.value.includes('\t'),
        'tab character in value after restyle'
    )
    t.equal(
        el.textContent,
        el.value,
        'textContent matches value with tab'
    )
    el.remove()
})

test('whitespace-only value survives restyle', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<markdown-area id="ws-survive"></markdown-area>'
    )

    const el = await waitFor('#ws-survive') as MdArea
    el.focus()
    document.execCommand('insertText', false, '   ')

    await new Promise(r => requestAnimationFrame(r))

    t.equal(
        el.value,
        '   ',
        'whitespace-only value preserved'
    )
    t.equal(
        el.textContent,
        el.value,
        'textContent matches whitespace value'
    )
    el.remove()
})

test('appending to multiline content preserves value',
    async t => {
        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="append-long"></markdown-area>'
        )

        const el = await waitFor('#append-long') as MdArea
        el.focus()
        document.execCommand(
            'insertText', false, 'A\nB\nC\nD\nE'
        )

        document.execCommand(
            'insertText', false, '\nappended'
        )

        t.ok(
            el.value.includes('appended'),
            'appended text in value'
        )
        t.equal(
            el.textContent,
            el.value,
            'textContent matches after append'
        )
        el.remove()
    }
)

test('undo participates in blur-time change behavior',
    async t => {
        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="undo-change">' +
            '</markdown-area>'
        )

        const el = await waitFor('#undo-change') as MdArea
        const changes:Event[] = []
        el.addEventListener('change', e => changes.push(e))

        el.focus()
        document.execCommand('insertText', false, 'typed')
        el.dispatchEvent(undoKey())
        el.blur()

        t.equal(
            changes.length,
            0,
            'no change when undo restores focus value'
        )

        el.focus()
        document.execCommand(
            'insertText', false, 'different'
        )
        el.blur()

        t.equal(
            changes.length,
            1,
            'change fires when value differs at blur'
        )
        el.remove()
    }
)

// -- Ticket 11: documented examples --

test('documented formatting example survives undo', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<markdown-area id="doc-format"></markdown-area>'
    )

    const el = await waitFor('#doc-format') as MdArea
    el.value = 'hello world'
    el.focus()
    el.setSelectionRange(6, 11)
    el.dispatchEvent(formatKey('b'))

    t.equal(el.value, 'hello **world**', 'bold applied')
    t.equal(el.selectionStart, 8, 'selection start after bold')
    t.equal(el.selectionEnd, 13, 'selection end after bold')

    el.dispatchEvent(undoKey())
    t.equal(el.value, 'hello world', 'undo restores the value')
    t.equal(el.selectionStart, 6, 'undo restores selection start')
    t.equal(el.selectionEnd, 11, 'undo restores selection end')

    el.dispatchEvent(redoKeyShift())
    t.equal(el.value, 'hello **world**', 'redo reapplies bold')
    t.equal(el.selectionStart, 8, 'redo restores selection start')
    t.equal(el.selectionEnd, 13, 'redo restores selection end')
    el.remove()
})

test('documented format command examples', async t => {
    const el = await scriptEditHost('', 0, 0)
    const button = document.createElement('button')
    button.addEventListener('click', () => el.format('bold'))
    document.body.append(button)
    // Press the button on a value with its selection drawn as `|`, then
    // type a text, and draw the result.
    const press = async (drawn:string, typed = ''):Promise<string> => {
        const [before, selected, after] = drawn.split('|')
        const rest = after === undefined ? selected : after
        const held = after === undefined ? '' : selected
        el.value = before + held + rest
        el.setSelectionRange(before.length, before.length + held.length)
        await selectionSettled()
        button.focus()
        button.click()
        t.ok(el.matches(':focus'), `focus is back after ${drawn}`)
        if (typed) userEdit('insertText', false, typed)
        const { value, selectionStart:start, selectionEnd:end } = el
        return value.slice(0, start) + '|' + (start === end ?
            '' :
            value.slice(start, end) + '|') + value.slice(end)
    }

    t.equal(await press('**bold |text| here**'), '**bold** |text| **here**')
    t.equal(await press('**world |**'), '**world** |')
    t.equal(await press('**bo|ld**'), 'bo|ld')
    t.equal(await press('|', 'a'), '**a|**')
    t.equal(await press('|', ' a b '), ' **a b** |')
    t.equal(await press('**a**|', 'b'), '**ab|**')

    const value = await press('|')
    t.equal(value, '|', 'a pending format changes no value')
    t.deepEqual(el.activeFormats(), ['bold'], 'and is listed')
    button.remove()
    el.remove()
})

test('documented setRangeText example', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<markdown-area id="doc-range"></markdown-area>'
    )

    const el = await waitFor('#doc-range') as MdArea
    el.value = 'hello world'
    el.focus()
    el.setSelectionRange(6, 11)
    el.setRangeText(
        'there', el.selectionStart, el.selectionEnd, 'end'
    )
    t.equal(el.value, 'hello there', 'range replaced')
    t.equal(el.selectionStart, 11, 'caret after the replacement')
    t.equal(el.selectionEnd, 11, 'collapsed selection')
    el.remove()
})

const FALLBACK_FORM = (
    '<markdown-area name="notes">' +
        '<textarea name="notes">\n' +
        'Raw <b>tags</b> & &lt;/textarea> text' +
        '</textarea>' +
    '</markdown-area>'
)
const FALLBACK_VALUE = 'Raw <b>tags</b> & </textarea> text'

test('fallback markup submits under its name without JS',
    async t => {
        const frame = document.createElement('iframe')
        frame.srcdoc = (
            '<!doctype html><form id="f">' + FALLBACK_FORM +
            '</form>'
        )
        const loaded = new Promise(resolve => {
            frame.addEventListener('load', resolve, { once:true })
        })
        document.body.appendChild(frame)
        await loaded

        const doc = frame.contentDocument!
        const host = doc.querySelector('markdown-area')!
        const textarea = doc.querySelector('textarea')!
        t.ok(
            !frame.contentWindow!.customElements.get('markdown-area'),
            'component script is not loaded in the frame'
        )
        t.ok(host.contains(textarea), 'textarea is still in place')
        t.ok(
            textarea.getClientRects().length > 0,
            'textarea is rendered'
        )

        const form = doc.getElementById('f') as HTMLFormElement
        const fd = new FormData(form)
        t.deepEqual(
            fd.getAll('notes'),
            [FALLBACK_VALUE],
            'textarea submits its value under the name'
        )
        frame.remove()
    }
)

test('fallback markup submits once after upgrade', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<form id="doc-fallback">' + FALLBACK_FORM + '</form>'
    )

    const form = await waitFor('#doc-fallback') as HTMLFormElement
    const el = await waitFor(
        '#doc-fallback markdown-area'
    ) as MdArea

    t.equal(el.value, FALLBACK_VALUE, 'value from the textarea')
    t.equal(
        el.defaultValue,
        FALLBACK_VALUE,
        'defaultValue from the textarea'
    )
    t.deepEqual(
        new FormData(form).getAll('notes'),
        [FALLBACK_VALUE],
        'one entry under the name'
    )

    el.focus()
    document.execCommand('selectAll')
    document.execCommand('insertText', false, 'changed')
    form.reset()
    t.equal(el.value, FALLBACK_VALUE, 'reset restores the default')
    form.remove()
})

test('documented server example hydrates into a form control',
    async t => {
        const value = 'Hello **world** & <friends>'
        const html = MarkdownArea.render({}, {
            attrs:{ name:'body', required:'' },
            children:value,
        })
        document.body.insertAdjacentHTML(
            'beforeend',
            '<form id="doc-ssr">' + html + '</form>'
        )

        const form = await waitFor('#doc-ssr') as HTMLFormElement
        const el = await waitFor('#doc-ssr markdown-area') as MdArea

        t.equal(el.value, value, 'value is the server text')
        t.equal(el.defaultValue, value, 'defaultValue matches')
        t.equal(
            el.getAttribute('contenteditable'),
            'plaintext-only',
            'host is editable'
        )
        t.deepEqual(
            new FormData(form).getAll('body'),
            [value],
            'submits once under its name'
        )

        el.focus()
        document.execCommand('selectAll')
        document.execCommand('insertText', false, 'edited')
        t.equal(
            new FormData(form).get('body'),
            'edited',
            'edits reach FormData'
        )

        el.focus()
        document.execCommand('selectAll')
        document.execCommand('delete')
        const control = el as MdArea&{ checkValidity():boolean }
        t.equal(
            control.checkValidity(),
            false,
            'required applies after hydration'
        )
        form.reset()
        t.equal(el.value, value, 'reset restores server value')
        form.remove()
    }
)

// -- Code highlighting: re-style when a grammar arrives --

const HL_VALUE = 'intro\n\n```js\nconst a = 1 < 2 && "x"\n```\n\nafter'

/**
 * A loader for the real Prism js grammar that waits until the test
 * calls `release()` (or `fail()`, which rejects it instead).
 */
function gatedJsLoader ():{
    loader:() => Promise<void>;
    release:() => void;
    fail:() => void;
    calls:() => number;
} {
    let open!:() => void
    let reject!:(err:Error) => void
    const gate = new Promise<void>((resolve, rej) => {
        open = resolve
        reject = rej
    })
    let calls = 0
    return {
        loader:async () => {
            calls++
            await gate
            await import('prismjs/components/prism-clike.js')
            await import('prismjs/components/prism-javascript.js')
        },
        release:() => open(),
        fail:() => reject(new Error('no grammar')),
        calls:() => calls,
    }
}

/** Count of elements in the code block's token text (not markers). */
function codeElements (el:HTMLElement):number {
    return el.querySelectorAll(
        '.md-fenced-code *:not(.md-marker)'
    ).length
}

function nextFrame ():Promise<void> {
    return new Promise(resolve => requestAnimationFrame(() => resolve()))
}

test('a js block re-colors when its grammar arrives', async t => {
    const gate = gatedJsLoader()
    const hl = prism({ js:gate.loader })
    useHighlighter(hl)

    document.body.insertAdjacentHTML(
        'beforeend',
        '<markdown-area id="hl-arrive"></markdown-area>'
    )
    const el = await waitFor('#hl-arrive') as MdArea
    el.value = HL_VALUE
    await nextFrame()

    t.equal(codeElements(el), 0, 'plain before the grammar loads')
    t.equal(gate.calls(), 1, 'rendering started the load')

    gate.release()
    await hl.load('js')
    await nextFrame()

    t.ok(codeElements(el) > 0, 'highlighted after the grammar loads')

    useHighlighter(null)
    el.remove()
})

test('a highlighter subscribe that throws leaves later areas following',
    async t => {
        for (const id of ['hl-throw-first', 'hl-throw-second']) {
            document.body.insertAdjacentHTML(
                'beforeend',
                `<markdown-area id="${id}"></markdown-area>`
            )
        }
        const first = await waitFor('#hl-throw-first') as MdArea
        const second = await waitFor('#hl-throw-second') as MdArea
        first.value = HL_VALUE
        second.value = HL_VALUE
        await nextFrame()

        // A real report reaches tapout's own `error` listener, which
        // fails the run, so stand in for `reportError`.
        const errors:unknown[] = []
        const original = window.reportError
        window.reportError = error => { errors.push(error) }

        const failure = new Error('subscribe failed')
        let thrown = false
        useHighlighter({
            highlight:code => `<i>${code}</i>`,
            subscribe () {
                if (!thrown) {
                    thrown = true
                    throw failure
                }
                return () => {}
            }
        })
        await nextFrame()

        t.ok(codeElements(second) > 0, 'the later area is re-styled')
        t.equal(errors.length, 1, 'one error is reported')
        t.equal(errors[0], failure, 'the thrown error is reported')

        window.reportError = original
        useHighlighter(null)
        first.remove()
        second.remove()
    })

test('value and textContent stay exact while a grammar arrives',
    async t => {
        const gate = gatedJsLoader()
        const hl = prism({ js:gate.loader })
        useHighlighter(hl)

        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="hl-exact"></markdown-area>'
        )
        const el = await waitFor('#hl-exact') as MdArea
        el.value = HL_VALUE
        await nextFrame()
        t.equal(el.value, HL_VALUE, 'value before the grammar loads')
        t.equal(el.textContent, HL_VALUE, 'textContent before')

        gate.release()
        await hl.load('js')
        t.equal(el.value, HL_VALUE, 'value as the grammar arrives')
        await nextFrame()

        t.ok(codeElements(el) > 0, 'the block is highlighted')
        t.equal(el.value, HL_VALUE, 'value after highlighting')
        t.equal(el.textContent, HL_VALUE, 'textContent after')

        useHighlighter(null)
        el.remove()
    })

test('a grammar arriving keeps the selection in a focused area',
    async t => {
        const gate = gatedJsLoader()
        const hl = prism({ js:gate.loader })
        useHighlighter(hl)

        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="hl-caret"></markdown-area>'
        )
        const el = await waitFor('#hl-caret') as MdArea
        el.value = HL_VALUE
        await nextFrame()
        el.focus()
        // "1 < 2" inside the code block
        const start = HL_VALUE.indexOf('1 < 2')
        el.setSelectionRange(start, start + 5)

        gate.release()
        await hl.load('js')
        await nextFrame()

        t.ok(codeElements(el) > 0, 'the block is highlighted')
        t.equal(el.selectionStart, start, 'selectionStart unchanged')
        t.equal(el.selectionEnd, start + 5, 'selectionEnd unchanged')

        useHighlighter(null)
        el.remove()
    })

test('a grammar arriving fires no input and adds no undo step',
    async t => {
        const gate = gatedJsLoader()
        const hl = prism({ js:gate.loader })
        useHighlighter(hl)

        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="hl-undo"></markdown-area>'
        )
        const el = await waitFor('#hl-undo') as MdArea
        el.value = HL_VALUE
        await nextFrame()
        el.focus()
        el.setSelectionRange(HL_VALUE.length, HL_VALUE.length)
        document.execCommand('insertText', false, '!')
        t.equal(el.value, HL_VALUE + '!', 'the user typed')

        let inputs = 0
        let changes = 0
        el.addEventListener('input', () => { inputs++ })
        el.addEventListener('change', () => { changes++ })

        gate.release()
        await hl.load('js')
        await nextFrame()

        t.ok(codeElements(el) > 0, 'the block is highlighted')
        t.equal(inputs, 0, 'no input event')
        t.equal(changes, 0, 'no change event')

        el.dispatchEvent(undoKey())
        t.equal(el.value, HL_VALUE, 'undo removes what the user typed')

        useHighlighter(null)
        el.remove()
    })

test('a throwing highlighter leaves the value and host editable',
    async t => {
        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="hl-throws"></markdown-area>'
        )
        const el = await waitFor('#hl-throws') as MdArea
        const value = '```js\na\n```'
        el.value = value
        await nextFrame()

        // A throw while installing reaches this call; one in the
        // re-style frame would only reach `window`.
        try {
            useHighlighter({
                highlight:() => {
                    throw new Error('highlighter failed')
                },
            })
            await nextFrame()

            t.equal(el.value, value, 'value unchanged')
            t.ok(el.isContentEditable, 'host stays editable')
            t.equal(
                serializeNodes(contentNodes(el)),
                renderPreview(el.value),
                'DOM matches the render'
            )

            el.value = value + '\nmore'
            t.equal(el.textContent, value + '\nmore', 'value is writable')
        } catch (err) {
            t.fail(`threw: ${err}`)
        } finally {
            useHighlighter(null)
            el.remove()
        }
    })

test('unlisted and failed languages stay plain and throw nothing',
    async t => {
        let errors = 0
        const onError = () => { errors++ }
        window.addEventListener('error', onError)
        window.addEventListener('unhandledrejection', onError)

        const gate = gatedJsLoader()
        const hl = prism({ js:gate.loader })
        useHighlighter(hl)

        const python = '```python\nx = 1 < 2\n```\n'
        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="hl-unlisted"></markdown-area>' +
            '<markdown-area id="hl-failed"></markdown-area>'
        )
        const unlisted = await waitFor('#hl-unlisted') as MdArea
        const failed = await waitFor('#hl-failed') as MdArea
        unlisted.value = python
        failed.value = HL_VALUE
        await nextFrame()

        gate.fail()
        await hl.load('js')
        await nextFrame()
        await nextFrame()

        t.equal(gate.calls(), 1, 'only the listed language loaded')
        t.equal(codeElements(unlisted), 0, 'unlisted block is plain')
        t.equal(codeElements(failed), 0, 'failed block is plain')
        t.equal(unlisted.textContent, python, 'unlisted text exact')
        t.equal(failed.textContent, HL_VALUE, 'failed text exact')
        t.equal(errors, 0, 'nothing thrown')

        window.removeEventListener('error', onError)
        window.removeEventListener('unhandledrejection', onError)
        useHighlighter(null)
        unlisted.remove()
        failed.remove()
    })

test('typing in a highlighted block keeps it highlighted',
    async t => {
        const gate = gatedJsLoader()
        const hl = prism({ js:gate.loader })
        gate.release()
        await hl.load('js')
        useHighlighter(hl)

        const unclosed = 'text\n\n```js\nconst a = 1'
        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="hl-type"></markdown-area>' +
            '<markdown-area id="hl-type-open"></markdown-area>'
        )
        const closedEl = await waitFor('#hl-type') as MdArea
        const openEl = await waitFor('#hl-type-open') as MdArea
        closedEl.value = HL_VALUE
        openEl.value = unclosed
        await nextFrame()

        const at = HL_VALUE.indexOf(' && "x"')
        closedEl.focus()
        closedEl.setSelectionRange(at, at)
        document.execCommand('insertText', false, ' + b')
        await nextFrame()

        const closedValue = HL_VALUE.slice(0, at) + ' + b' +
            HL_VALUE.slice(at)
        t.ok(codeElements(closedEl) > 0, 'closed block highlighted')
        t.equal(closedEl.value, closedValue, 'closed block value exact')
        t.equal(
            closedEl.textContent,
            closedValue,
            'closed block textContent exact'
        )

        openEl.focus()
        openEl.setSelectionRange(unclosed.length, unclosed.length)
        document.execCommand('insertText', false, ' < 2')
        await nextFrame()

        t.ok(codeElements(openEl) > 0, 'unclosed block highlighted')
        t.equal(openEl.value, unclosed + ' < 2', 'unclosed value exact')
        t.equal(
            openEl.textContent,
            unclosed + ' < 2',
            'unclosed textContent exact'
        )

        useHighlighter(null)
        closedEl.remove()
        openEl.remove()
    })

test('a grammar arriving during IME composition waits for its end',
    async t => {
        const gate = gatedJsLoader()
        const hl = prism({ js:gate.loader })
        useHighlighter(hl)

        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="hl-ime"></markdown-area>'
        )
        const el = await waitFor('#hl-ime') as MdArea
        el.value = HL_VALUE
        await nextFrame()
        el.focus()
        el.setSelectionRange(HL_VALUE.length, HL_VALUE.length)

        el.dispatchEvent(
            new CompositionEvent('compositionstart', { bubbles:true })
        )
        gate.release()
        await hl.load('js')
        await nextFrame()
        t.equal(codeElements(el), 0, 'no re-style during composition')

        el.dispatchEvent(
            new CompositionEvent('compositionend', { bubbles:true })
        )
        await nextFrame()
        t.ok(codeElements(el) > 0, 're-styled after composition ends')

        document.execCommand('insertText', false, ' **b**')
        await nextFrame()
        t.ok(
            el.querySelector('.md-strong'),
            'later edits are still re-styled'
        )
        t.equal(el.value, HL_VALUE + ' **b**', 'value exact')

        useHighlighter(null)
        el.remove()
    })

test('a removed area is not re-styled when a grammar arrives',
    async t => {
        const gate = gatedJsLoader()
        const hl = prism({ js:gate.loader })
        useHighlighter(hl)

        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="hl-removed"></markdown-area>'
        )
        const el = await waitFor('#hl-removed') as MdArea
        el.value = HL_VALUE
        await nextFrame()
        el.remove()

        gate.release()
        await hl.load('js')
        await nextFrame()

        t.equal(codeElements(el), 0, 'removed area stays plain')

        useHighlighter(null)
    })

test('areas follow the installed highlighter only', async t => {
    const live:Set<() => void>[] = []
    function counting ():Highlighter {
        const listeners = new Set<() => void>()
        live.push(listeners)
        return {
            highlight:() => null,
            subscribe (listener) {
                listeners.add(listener)
                return () => { listeners.delete(listener) }
            },
        }
    }

    // Earlier tests leave areas connected, and they subscribe too, so
    // count relative to them.
    const first = counting()
    useHighlighter(first)
    const others = live[0].size
    document.body.insertAdjacentHTML(
        'beforeend',
        '<markdown-area id="hl-follow"></markdown-area>'
    )
    const el = await waitFor('#hl-follow') as MdArea
    t.equal(live[0].size, others + 1, 'subscribed to the first')

    const second = counting()
    useHighlighter(second)
    t.equal(live[0].size, 0, 'unsubscribed from the first')
    t.equal(live[1].size, others + 1, 'subscribed to the second')

    useHighlighter(null)
    t.equal(live[1].size, 0, 'unsubscribed after uninstall')

    useHighlighter(second)
    el.remove()
    // teardown runs a microtask after removal
    await Promise.resolve()
    await Promise.resolve()
    t.equal(live[1].size, others, 'unsubscribed after removal')
    useHighlighter(null)
})

test('a host inserted again after teardown has one live setup',
    async t => {
        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="reinsert-host">a</markdown-area>'
        )
        const el = await waitFor('#reinsert-host') as MdArea
        el.remove()
        // teardown runs a microtask after removal
        await Promise.resolve()
        await Promise.resolve()
        document.body.appendChild(el)
        await new Promise(r => setTimeout(r, 0))

        // The value setter clears the history of the setup that
        // defined it; the shortcuts must use that same history.
        el.value = 'ab'
        el.focus()
        el.setSelectionRange(0, 2)
        el.dispatchEvent(formatKey('b'))
        t.equal(el.value, '**ab**', 'formatted')
        el.dispatchEvent(undoKey())
        t.equal(el.value, 'ab', 'undo gives the value set last')
        el.remove()
    })

test('a host inserted again keeps its value and default', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<form id="reinsert-form">' +
            '<markdown-area id="reinsert-default" name="r">' +
                'orig' +
            '</markdown-area>' +
        '</form>'
    )
    const el = await waitFor('#reinsert-default') as MdArea
    const form = document.getElementById('reinsert-form') as
        HTMLFormElement
    el.focus()
    el.setSelectionRange(0, 0)
    document.execCommand('insertText', false, '\nnew ')
    t.equal(el.value, '\nnew orig', 'edited')

    el.remove()
    // teardown runs a microtask after removal
    await Promise.resolve()
    await Promise.resolve()
    form.appendChild(el)
    await new Promise(r => setTimeout(r, 0))

    t.equal(el.value, '\nnew orig', 'value kept')
    t.equal(el.defaultValue, 'orig', 'default kept')
    form.reset()
    t.equal(el.value, 'orig', 'reset gives the default')
    form.remove()
})

async function disconnectForTeardown (el:MdArea):Promise<void> {
    el.remove()
    await Promise.resolve()
    await Promise.resolve()
}

test('undo and redo after reinsertion restore values and selections',
    async t => {
        const moved = await scriptEditHost('abcd', 1, 3)
        document.execCommand('insertText', false, 'xy')
        const control = await scriptEditHost('abcd', 1, 3)
        document.execCommand('insertText', false, 'xy')

        await disconnectForTeardown(moved)
        document.body.appendChild(moved)
        await waitFor(`#${moved.id}`)

        for (const [key, value] of [
            [undoKey, 'abcd'], [redoKeyShift, 'axyd'],
        ] as const) {
            control.focus()
            control.dispatchEvent(key())
            const { selectionStart, selectionEnd } = control
            moved.focus()
            moved.dispatchEvent(key())
            t.equal(moved.value, value, 'value restored')
            selectionIs(t, moved, selectionStart, selectionEnd,
                'matches the connected history')
        }
        moved.remove()
        control.remove()
    })

test('typing after reinsertion starts a new undo step', async t => {
    const timeout = UndoHistory.groupTimeout
    const el = await scriptEditHost('', 0, 0)
    try {
        UndoHistory.groupTimeout = Infinity
        typeChars('ab')
        await disconnectForTeardown(el)
        document.body.appendChild(el)
        await waitFor(`#${el.id}`)
        el.focus()
        el.setSelectionRange(2, 2)
        await selectionSettled()
        typeChars('c')
        el.dispatchEvent(undoKey())
        t.equal(el.value, 'ab', 'first undo stops at reinsertion')
        el.dispatchEvent(undoKey())
        t.equal(el.value, '', 'second undo reaches the original value')
    } finally {
        UndoHistory.groupTimeout = timeout
        el.remove()
    }
})

test('assigning value or changing text while disconnected resets undo',
    async t => {
        for (const change of ['value', 'textContent'] as const) {
            const el = await scriptEditHost('original', 8, 8)
            document.execCommand('insertText', false, '!')
            t.equal(el.value, 'original!', 'edit creates an undo step')
            await disconnectForTeardown(el)
            el[change] = 'replacement'
            document.body.appendChild(el)
            await waitFor(`#${el.id}`)
            el.focus()
            el.dispatchEvent(undoKey())
            t.equal(el.value, 'replacement', `undo stops after ${change}`)
            el.remove()
        }
    })

test('a value set after teardown covers a browser edit of that frame',
    async t => {
        const el = await scriptEditHost('one\n\ntwo', 2, 2)
        await selectionSettled()
        userEdit('insertText', false, 'X')
        t.equal(el.value, 'onXe\n\ntwo', 'the browser edit')
        await disconnectForTeardown(el)
        el.value = 'one\n\ntwo!'
        t.equal(el.value, 'one\n\ntwo!', 'the value set while disconnected')
        document.body.appendChild(el)
        await waitFor(`#${el.id}`)
        await twoFrames()
        t.equal(el.value, 'one\n\ntwo!', 'the value after reinsertion')
        t.equal(serializeNodes(contentNodes(el)),
            renderPreview(el.value), 'the host holds the render')
        el.remove()
    })

// A different value would not match the history entry at re-insertion
// anyway, so only the current one shows that the setter cleared it.
test('assigning the current value while disconnected clears undo',
    async t => {
        const el = await scriptEditHost('original', 8, 8)
        document.execCommand('insertText', false, '!')
        await disconnectForTeardown(el)
        el.value = 'original!'
        document.body.appendChild(el)
        await waitFor(`#${el.id}`)
        el.focus()
        el.dispatchEvent(undoKey())
        t.equal(el.value, 'original!', 'no undo to the earlier value')
        el.remove()
    })

test('the host serializes to the same markup renderPreview wrote',
    async t => {
        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="serialize-host"></markdown-area>'
        )
        const el = await waitFor('#serialize-host') as MdArea
        el.value = '# "a" <b> & c\u00a0d\n\n' +
            '**"x"** <y> &amp; `\u00a0<z>`\n\n' +
            '> - [ ] "q" & [l](u?a="1"&b=<2>)\n\n' +
            '```js\nif (a < "b" && c)\u00a0{}\n```\n' +
            'tail "<&\u00a0'

        t.equal(
            serializeNodes(contentNodes(el)),
            renderPreview(el.value),
            'serialized host equals the full render'
        )
        el.remove()
    })

function serializedIsFullRender (t:Test, el:MdArea, msg:string):void {
    t.equal(
        serializeNodes(contentNodes(el)),
        renderPreview(el.value),
        `serialized host equals the full render ${msg}`
    )
}

function selectionIs (
    t:Test,
    el:MdArea,
    start:number,
    end:number,
    msg:string,
):void {
    t.deepEqual(
        [el.selectionStart, el.selectionEnd],
        [start, end],
        `selection ${msg}`
    )
}

function pressKey (el:MdArea, key:string, init:KeyboardEventInit = {}):void {
    el.dispatchEvent(new KeyboardEvent(
        'keydown',
        { key, bubbles:true, cancelable:true, ...init }
    ))
}

test('typing, undo and redo keep the host a full render', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<markdown-area id="write-undo"></markdown-area>'
    )
    const el = await waitFor('#write-undo') as MdArea
    el.value = '**a** "b" <c> & d\u00a0e'
    el.focus()
    el.setSelectionRange(8, 8)
    document.execCommand('insertText', false, 'XY')
    await nextFrame()
    const typed = '**a** "bXY" <c> & d\u00a0e'
    t.equal(el.value, typed, 'typed value')
    serializedIsFullRender(t, el, 'after typing')
    selectionIs(t, el, 10, 10, 'after typing')

    pressKey(el, 'z', { ctrlKey:true })
    t.equal(el.value, '**a** "b" <c> & d\u00a0e', 'undone value')
    serializedIsFullRender(t, el, 'after undo')
    selectionIs(t, el, 8, 8, 'after undo')

    pressKey(el, 'z', { ctrlKey:true, shiftKey:true })
    t.equal(el.value, typed, 'redone value')
    serializedIsFullRender(t, el, 'after redo')
    selectionIs(t, el, 10, 10, 'after redo')
    el.remove()
})

test('list continuation and exit keep the host a full render',
    async t => {
        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="write-list"></markdown-area>'
        )
        const el = await waitFor('#write-list') as MdArea
        // Splitting an item leaves two non-empty ones. A trailing empty
        // item renders as plain text, which any write path would match.
        el.value = '1. "a" & <b>'
        el.focus()
        el.setSelectionRange(6, 6)

        pressKey(el, 'Enter')
        t.equal(el.value, '1. "a"\n2.  & <b>', 'continued value')
        serializedIsFullRender(t, el, 'after list continuation')
        selectionIs(t, el, 10, 10, 'after list continuation')

        el.value = '1. "a" & <b>\n2. '
        el.setSelectionRange(16, 16)
        pressKey(el, 'Enter')
        t.equal(el.value, '1. "a" & <b>\n', 'exited value')
        serializedIsFullRender(t, el, 'after list exit')
        selectionIs(t, el, 13, 13, 'after list exit')
        el.remove()
    })

test('formatting shortcuts keep the host a full render', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<markdown-area id="write-format"></markdown-area>'
    )
    const el = await waitFor('#write-format') as MdArea
    const plain = '"a" word <b>'
    const cases:[string, string, number, number][] = [
        ['b', '"a" **word** <b>', 6, 10],
        ['i', '"a" *word* <b>', 5, 9],
        ['u', '"a" __word__ <b>', 6, 10],
        ['k', '"a" [word](url) <b>', 11, 14],
    ]

    for (const [key, formatted, start, end] of cases) {
        el.value = plain
        el.focus()
        el.setSelectionRange(4, 8)
        pressKey(el, key, { ctrlKey:true })
        t.equal(el.value, formatted, `value after Ctrl+${key}`)
        serializedIsFullRender(t, el, `after Ctrl+${key}`)
        selectionIs(t, el, start, end, `after Ctrl+${key}`)

        if (key !== 'k') {
            pressKey(el, key, { ctrlKey:true })
            t.equal(el.value, plain, `value after Ctrl+${key} twice`)
            serializedIsFullRender(t, el, `after Ctrl+${key} twice`)
            selectionIs(t, el, 4, 8, `after Ctrl+${key} twice`)
        }
    }
    el.remove()
})

test('the value setter keeps the host a full render', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<markdown-area id="write-setter">"a" word <b></markdown-area>'
    )
    const el = await waitFor('#write-setter') as MdArea
    el.focus()
    el.setSelectionRange(4, 8)
    el.value = '# "x" & <y>\u00a0\n\n- **z**'
    serializedIsFullRender(t, el, 'after the value setter')
    selectionIs(t, el, 4, 8, 'after the value setter')
    el.remove()
})

test('form reset keeps the host a full render', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<form id="write-reset-form">' +
            '<markdown-area id="write-reset" name="body">' +
            '**"a"** &amp; &lt;b&gt;</markdown-area></form>'
    )
    const el = await waitFor('#write-reset') as MdArea
    const form = document.querySelector(
        '#write-reset-form'
    ) as HTMLFormElement
    el.focus()
    el.setSelectionRange(3, 3)
    document.execCommand('insertText', false, 'zz')
    await nextFrame()
    form.reset()
    t.equal(el.value, '**"a"** & <b>', 'reset value')
    serializedIsFullRender(t, el, 'after form reset')
    selectionIs(t, el, 5, 5, 'after form reset')
    form.remove()
})

test('typing a plain character in a word keeps its Text node',
    async t => {
        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="skip-typing"></markdown-area>'
        )
        const el = await waitFor('#skip-typing') as MdArea
        el.value = 'some **bold** words'
        el.focus()
        el.setSelectionRange(17, 17)
        const tail = contentNodes(el).pop() as Text

        document.execCommand('insertText', false, 'X')
        await nextFrame()

        t.equal(el.value, 'some **bold** worXds', 'typed value')
        t.ok(
            contentNodes(el).pop() === tail,
            'the Text node is the same object'
        )
        selectionIs(t, el, 18, 18, 'after typing')
        el.remove()
    })

test('closing a strong marker re-styles the host', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<markdown-area id="skip-structure"></markdown-area>'
    )
    const el = await waitFor('#skip-structure') as MdArea
    el.value = 'a **strong* b'
    el.focus()
    el.setSelectionRange(11, 11)

    document.execCommand('insertText', false, '*')
    await nextFrame()

    t.equal(el.value, 'a **strong** b', 'typed value')
    t.ok(el.querySelector('span'), 'the new token has a span')
    serializedIsFullRender(t, el, 'after closing the marker')
    selectionIs(t, el, 12, 12, 'after closing the marker')
    el.remove()
})

test('a matching server-rendered host keeps its nodes', async t => {
    const markup = renderPreview('# "a" <b>\n\n**c** & d e')
    const wrapper = document.createElement('div')
    // parsed while detached, so the nodes exist before setup runs
    wrapper.innerHTML = '<markdown-area id="skip-ssr">' + markup +
        '</markdown-area>'
    const host = wrapper.firstElementChild as HTMLElement
    const before = Array.from(host.childNodes)
    document.body.appendChild(wrapper)

    const el = await waitFor('#skip-ssr') as MdArea
    const after = contentNodes(el)
    t.equal(after.length, before.length, 'same number of children')
    t.ok(
        after.every((node, i) => node === before[i]),
        'every child is the same node'
    )
    wrapper.remove()
})

test('unescaped highlighter output does not force a write', async t => {
    // Like Prism, leaves `>` and `"` as they are
    useHighlighter({
        highlight:(code) => `<span class="hl">${code}</span>`
    })
    document.body.insertAdjacentHTML(
        'beforeend',
        '<markdown-area id="skip-highlight"></markdown-area>'
    )
    const el = await waitFor('#skip-highlight') as MdArea
    el.value = '```js\na > "b"\n```\ntail'
    el.focus()
    el.setSelectionRange(el.value.length, el.value.length)
    const code = el.querySelector('.hl') as HTMLElement

    document.execCommand('insertText', false, 'X')
    await nextFrame()

    t.ok(el.querySelector('.hl') === code, 'highlighted nodes are kept')
    el.remove()
    useHighlighter(null)
})

test('highlighter output that changes only an attribute is written',
    async t => {
        let tone = 'one'
        let notify = () => {}
        useHighlighter({
            highlight:(code) => `<span data-tone="${tone}">${code}</span>`,
            subscribe:(listener) => {
                notify = listener
                return () => {}
            },
        })
        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="skip-attr"></markdown-area>'
        )
        const el = await waitFor('#skip-attr') as MdArea
        el.value = '```js\na\n```'

        tone = 'two'
        notify()
        await nextFrame()

        t.ok(el.querySelector('[data-tone="two"]'), 'new output is shown')
        el.remove()
        useHighlighter(null)
    })

test('editing one block keeps the nodes of other blocks', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<markdown-area id="patch-identity"></markdown-area>'
    )
    const el = await waitFor('#patch-identity') as MdArea
    el.value = '**first**\n\nword\n\n*third*'
    const first = el.querySelector('.md-strong')
    const third = el.querySelector('.md-em')
    el.focus()
    el.setSelectionRange(11, 15)

    pressKey(el, 'b', { ctrlKey:true })

    t.equal(el.value, '**first**\n\n**word**\n\n*third*', 'bolded')
    serializedIsFullRender(t, el, 'after bolding')
    selectionIs(t, el, 13, 17, 'after bolding')
    t.ok(el.querySelector('.md-strong') === first, 'first block kept')
    t.ok(el.querySelector('.md-em') === third, 'third block kept')
    el.remove()
})

test('pasting the same text over a span keeps it styled', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<markdown-area id="patch-same-text"></markdown-area>'
    )
    const el = await waitFor('#patch-same-text') as MdArea
    el.value = '**a**\n\nb'
    el.focus()
    el.setSelectionRange(0, 5)

    document.execCommand('insertText', false, '**a**')
    await nextFrame()

    t.equal(el.value, '**a**\n\nb', 'same value')
    serializedIsFullRender(t, el, 'after pasting the same text')
    selectionIs(t, el, 5, 5, 'after pasting the same text')
    el.remove()
})

test('an empty nested quote reads back and re-styles without writes',
    async t => {
        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="nested-empty-quote"></markdown-area>'
        )
        const el = await waitFor('#nested-empty-quote') as MdArea
        const value = '> > \n> > \n'
        el.value = value
        t.equal(el.value, value, 'reads back unchanged')

        const observer = new MutationObserver(() => {})
        observer.observe(el, { childList:true, subtree:true })
        const same = el.value
        el.value = same
        await nextFrame()
        t.equal(el.value, value, 'still unchanged')
        t.equal(observer.takeRecords().length, 0, 'no child records')
        observer.disconnect()
        el.remove()
    })

test('edits at block boundaries leave no emptied span', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<markdown-area id="patch-boundary"></markdown-area>'
    )
    const el = await waitFor('#patch-boundary') as MdArea
    // [what, value, selection start, selection end, command, text]
    const edits:[string, string, number, number, string, string][] = [
        ['joining paragraphs', '**a**\n\n*b*', 6, 7, 'delete', ''],
        ['splitting a paragraph', '**a**\n*b*', 6, 6, 'insertText', '\n'],
        ['a setext underline', '**a**\n\n*b*\n', 11, 11, 'insertText', '==='],
        ['opening a fence', 'x\n\n**a**\n\n*b*', 2, 2, 'insertText', '```'],
        ['breaking the fence', '```\n**a**\n```', 0, 1, 'delete', ''],
        ['typing after a heading', '# a\n**b**', 4, 4, 'insertText', 'x'],
        ['indented code', '    a\n\n**b**', 7, 7, 'insertText', 'x'],
        ['editing indented code', '    a\n\n**b**', 5, 5, 'insertText', 'x'],
        ['deleting a block', '**a**\n\n# b\n\n*c*', 7, 12, 'delete', ''],
        ['deleting the tail', '**a**\n\n*c*', 5, 10, 'delete', ''],
        ['deleting everything', '# a\n\n*c*', 0, 8, 'delete', ''],
    ]

    for (const [what, value, start, end, command, text] of edits) {
        el.value = value
        el.focus()
        el.setSelectionRange(start, end)
        document.execCommand(command, false, text)
        await nextFrame()
        t.ok(el.value !== value, `${what} changed the value`)
        serializedIsFullRender(t, el, `after ${what}`)
    }
    el.remove()
})

test('installing and notifying a highlighter re-styles in full',
    async t => {
        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="patch-highlight"></markdown-area>'
        )
        const el = await waitFor('#patch-highlight') as MdArea
        el.value = '**a**\n\n```js\nb\n```\n\n*c*'

        let tone = 'one'
        let notify = () => {}
        useHighlighter({
            highlight:(code) => `<span data-tone="${tone}">${code}</span>`,
            subscribe:(listener) => {
                notify = listener
                return () => {}
            },
        })
        await nextFrame()
        t.ok(el.querySelector('[data-tone="one"]'), 'highlighted')
        serializedIsFullRender(t, el, 'after installing')

        tone = 'two'
        notify()
        await nextFrame()
        t.ok(el.querySelector('[data-tone="two"]'), 'highlighted again')
        serializedIsFullRender(t, el, 'after a notification')

        useHighlighter(null)
        await nextFrame()
        serializedIsFullRender(t, el, 'after uninstalling')
        el.remove()
    })

test('typing does not highlight a code block elsewhere', async t => {
    const calls:string[] = []
    useHighlighter({
        highlight:code => {
            calls.push(code)
            return null
        },
    })
    document.body.insertAdjacentHTML(
        'beforeend',
        '<markdown-area id="incremental-highlight"></markdown-area>'
    )
    const el = await waitFor('#incremental-highlight') as MdArea
    el.value = 'a\n\nb\n\nc\n\n```js\nd\n```\n'
    await nextFrame()

    calls.length = 0
    el.focus()
    el.setSelectionRange(1, 1)
    document.execCommand('insertText', false, 'x')
    await nextFrame()

    t.ok(el.value.startsWith('ax'), 'the edit was made')
    t.equal(calls.length, 0, 'the fence was not highlighted again')

    useHighlighter(null)
    el.remove()
})

// -- A prevented keydown belongs to whoever prevented it --

/** Prevent `keys` in the capture phase, as an autocomplete would. */
function ownKeys (el:HTMLElement, keys:string[]):void {
    el.addEventListener('keydown', e => {
        if (keys.includes(e.key)) e.preventDefault()
    }, { capture:true })
}

function countInputs (el:HTMLElement):() => number {
    let n = 0
    el.addEventListener('input', () => { n++ })
    return () => n
}

test('a prevented Enter does not continue a list', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<markdown-area id="prevented-enter"></markdown-area>'
    )
    const el = await waitFor('#prevented-enter') as MdArea
    el.value = '- one'
    el.focus()
    el.setSelectionRange(5, 5)
    ownKeys(el, ['Enter'])
    const inputs = countInputs(el)

    el.dispatchEvent(enterKey())

    t.equal(el.value, '- one', 'no new list item')
    t.equal(inputs(), 0, 'no input event')
    el.remove()
})

test('a prevented Enter does not exit an empty list item', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<markdown-area id="prevented-exit"></markdown-area>'
    )
    const el = await waitFor('#prevented-exit') as MdArea
    el.value = '- one\n- '
    el.focus()
    el.setSelectionRange(8, 8)
    ownKeys(el, ['Enter'])

    el.dispatchEvent(enterKey())

    t.equal(el.value, '- one\n- ', 'the empty item stays')
    el.remove()
})

test('prevented formatting shortcuts leave the value alone', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<markdown-area id="prevented-format"></markdown-area>'
    )
    const el = await waitFor('#prevented-format') as MdArea
    el.value = 'hello world'
    el.focus()
    ownKeys(el, ['b', 'i', 'u', 'k'])
    const inputs = countInputs(el)

    for (const key of ['b', 'i', 'u', 'k']) {
        el.setSelectionRange(6, 11)
        el.dispatchEvent(formatKey(key))
        t.equal(el.value, 'hello world', `prevented ${key} does nothing`)
    }
    t.equal(inputs(), 0, 'no input event')
    el.remove()
})

test('a prevented Ctrl/Cmd+Enter does not submit', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<form id="prevented-submit-form">' +
            '<markdown-area id="prevented-submit" name="s">' +
            '</markdown-area>' +
        '</form>'
    )
    const el = await waitFor('#prevented-submit') as MdArea
    const form = document.getElementById(
        'prevented-submit-form'
    ) as HTMLFormElement
    let submits = 0
    let events = 0
    form.addEventListener('submit', e => {
        e.preventDefault()
        submits++
    })
    el.addEventListener('markdown-area:submit', () => { events++ })
    ownKeys(el, ['Enter'])

    el.focus()
    el.dispatchEvent(formatKey('Enter'))
    await new Promise(r => setTimeout(r, 20))

    t.equal(events, 0, 'no markdown-area:submit event')
    t.equal(submits, 0, 'the form was not submitted')
    form.remove()
})

test('prevented undo and redo keys do nothing', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<markdown-area id="prevented-undo"></markdown-area>'
    )
    const el = await waitFor('#prevented-undo') as MdArea
    el.focus()
    document.execCommand('insertText', false, 'hello')

    let owned = true
    el.addEventListener('keydown', e => {
        if (owned) e.preventDefault()
    }, { capture:true })

    el.dispatchEvent(undoKey())
    t.equal(el.value, 'hello', 'a prevented undo does not undo')

    owned = false
    el.dispatchEvent(undoKey())
    t.equal(el.value, '', 'an undo nobody prevented still undoes')

    owned = true
    el.dispatchEvent(redoKeyShift())
    el.dispatchEvent(redoKeyY())
    t.equal(el.value, '', 'a prevented redo does not redo')
    el.remove()
})

// -- A page edits the value with execCommand, as with a textarea --

const SCRIPT_INSERTS:Array<[string, number, number, string]> = [
    ['ab', 1, 1, 'X'],
    ['ab', 1, 1, 'line1\nline2'],
    ['ab', 2, 2, 'line1\nline2'],
    ['', 0, 0, 'line1\nline2'],
    ['ab', 2, 2, '\n![alt](a.png)\n'],
    ['# t\n\n- a', 8, 8, '\n<!--more-->\n\n'],
    ['hello world', 6, 11, 'there\nfriend'],
    // Newlines at the end, where the browser adds or needs its own.
    ['ab\n', 3, 3, 'x'],
    ['ab', 2, 2, 'c\n'],
    ['ab', 2, 2, '\n\n'],
    ['', 0, 0, '\n'],
    ['ab', 1, 1, '\n'],
    ['ab\ncd', 0, 5, 'x\ny'],
    // Inside styled markdown, and an empty replacement.
    ['**bold** and *it*', 4, 4, 'x\ny'],
    ['hello world', 5, 11, ''],
]

let scriptEditHosts = 0

/** A focused host holding `value`, with `start..end` selected. */
async function scriptEditHost (
    value:string,
    start:number,
    end:number,
):Promise<MdArea> {
    const id = `script-edit-${scriptEditHosts++}`
    document.body.insertAdjacentHTML(
        'beforeend',
        `<markdown-area id="${id}"></markdown-area>`
    )
    const el = await waitFor('#' + id) as MdArea
    el.value = value
    el.focus()
    el.setSelectionRange(start, end)
    return el
}

test('execCommand insertText reaches a host inside a shadow root',
    async t => {
        const cases:[string, ShadowRootMode[]][] = [
            ['open', ['open']],
            ['nested', ['open', 'open']],
            ['closed', ['closed']],
            ['nested closed', ['closed', 'closed']],
        ]

        for (const [name, modes] of cases) {
            const outer = document.createElement('div')
            document.body.appendChild(outer)
            let parent:HTMLElement = outer
            for (const mode of modes) {
                const inner = document.createElement('div')
                parent.attachShadow({ mode }).appendChild(inner)
                parent = inner
            }
            const el = document.createElement('markdown-area') as MdArea
            parent.appendChild(el)
            el.value = 'XY'
            el.focus()
            el.setSelectionRange(1, 1)
            await selectionSettled()
            const inputs = countInputs(el)

            document.execCommand('insertText', false, 'aa\naa')

            t.equal(el.value, 'Xaa\naaY', `${name}: both lines`)
            t.equal(inputs(), 1, `${name}: one input event`)
            selectionIs(t, el, 6, 6, `${name}: is after the text`)

            el.dispatchEvent(new KeyboardEvent('keydown', {
                key:'z',
                ctrlKey:true,
                bubbles:true,
                cancelable:true,
            }))
            t.equal(el.value, 'XY', `${name}: one undo step`)
            selectionIs(t, el, 1, 1, `${name}: is restored by undo`)

            // A caret the browser placed, as after a keystroke.
            userEdit('insertText', false, 'q')
            selectionIs(t, el, 2, 2, `${name}: is after typing`)
            await selectionSettled()
            document.execCommand('insertText', false, 'bb')
            t.equal(el.value, 'XqbbY', `${name}: lands at the caret`)
            outer.remove()
        }
    })

test('an area still takes a value after its form or link is removed',
    async t => {
        // Both roots have a `host` property, as a shadow root does: a
        // form through its field of that name, a link through its URL.
        const hostForm = document.createElement('form')
        hostForm.innerHTML = '<input name="host">'
        const cases:[string, HTMLElement][] = [
            ['form-with-host-field', hostForm],
            ['link', document.createElement('a')],
        ]

        for (const [name, root] of cases) {
            const id = `detached-${name}`
            root.insertAdjacentHTML(
                'beforeend',
                `<markdown-area id="${id}"></markdown-area>`
            )
            document.body.appendChild(root)
            const el = await waitFor('#' + id) as MdArea
            root.remove()
            // A caret elsewhere in the page.
            document.getSelection()!.collapse(document.body, 0)

            el.value = 'abc'

            t.equal(el.value, 'abc', `${name}: takes the value`)
            // A textarea moves its caret to the end of a new value.
            t.equal(el.selectionStart, 3, `${name}: reads its selection`)
        }
    })

test('an element named host does not change how a host routes',
    async t => {
        // Such an element makes `'host' in document` true.
        document.body.insertAdjacentHTML(
            'beforeend',
            '<img id="named-host" name="host" alt="">'
        )
        const el = await scriptEditHost('XY', 1, 1)
        const inputs = countInputs(el)

        document.execCommand('insertText', false, 'aa\naa')

        t.equal(el.value, 'Xaa\naaY', 'both lines')
        t.equal(inputs(), 1, 'one input event')
        selectionIs(t, el, 6, 6, 'is after the text')

        el.remove()
        document.querySelector('#named-host')!.remove()
    })

test('execCommand insertText lands exactly as given', async t => {
    for (const [value, start, end, text] of SCRIPT_INSERTS) {
        const el = await scriptEditHost(value, start, end)
        const inputs = countInputs(el)
        const name = JSON.stringify([value, start, end, text])

        document.execCommand('insertText', false, text)

        t.equal(
            el.value,
            value.slice(0, start) + text + value.slice(end),
            `${name}: the text is spliced in`
        )
        t.equal(inputs(), 1, `${name}: one input event`)
        const caret = start + text.length
        selectionIs(t, el, caret, caret, `${name}: after the text`)
        await nextFrame()
        serializedIsFullRender(t, el, name)
        el.remove()
    }
})

test('execCommand delete removes exactly the selection', async t => {
    const cases:Array<[string, number, number]> = [
        ['hello world', 5, 11],
        ['a\nb\nc', 1, 4],
        ['- one\n- two\n', 5, 12],
        ['abc\n', 1, 2],
        ['ab\nc', 3, 4],
        ['a\n', 1, 2],
        ['abc', 0, 3],
    ]
    for (const [value, start, end] of cases) {
        const el = await scriptEditHost(value, start, end)
        const inputs = countInputs(el)
        const name = JSON.stringify([value, start, end])

        document.execCommand('delete')

        t.equal(
            el.value,
            value.slice(0, start) + value.slice(end),
            `${name}: the selection is removed`
        )
        t.equal(inputs(), 1, `${name}: one input event`)
        selectionIs(t, el, start, start, `${name}: caret at the start`)
        await nextFrame()
        serializedIsFullRender(t, el, name)
        el.remove()
    }
})

// [value, selection start, end]: each selection has an end inside a
// surrogate pair or a longer grapheme cluster.
const SPLIT_SELECTIONS:[string, number, number][] = [
    ['\u{10000}', 0, 1],
    ['\u{10000}', 1, 1],
    ['\u{10000}', 1, 2],
    ['a\u{10000}b', 2, 4],
    ['```\u{10000}\u{10001}\n', 4, 6],
    ['0\u{1F3FB}x', 0, 1],
    ['0\u{1F3FB}x', 1, 2],
]

test('execCommand edits a split character as a textarea does', async t => {
    for (const [value, start, end] of SPLIT_SELECTIONS) {
        for (const [command, text] of [['delete'], ['insertText', 'Q']]) {
            const want = textareaEdit(1000, { value, start, end }, command,
                text)
            const el = await scriptEditHost(value, start, end)
            const name = JSON.stringify([value, start, end, command])

            document.execCommand(command, false, text)

            t.equal(el.value, want.value, `${name}: value`)
            selectionIs(t, el, want.start, want.end, `${name}: selection`)
            el.dispatchEvent(undoKey())
            t.equal(el.value, value, `${name}: undo gives the value`)
            selectionIs(t, el, start, end, `${name}: undo selection`)
            el.remove()
        }
    }
})

// [value, maxlength, offset, text, expected value, expected caret]
const CR_INSERTS:[string, number, number, string, string, number][] = [
    ['', 1000, 0, 'a\r\nb', 'a\nb', 3],
    ['> ', 1000, 0, '\r\n', '\n> ', 1],
    ['ab', 1000, 1, 'x\r\ny\r\n', 'ax\ny\nb', 5],
    ['\n', 1000, 0, '\r', '\n\n', 1],
    ['a\n', 1000, 1, '\r', 'a\n\n', 2],
    ['abcdef', 3, 2, '\r\n', 'abcdef', 2],
    ['abc', 4, 1, 'x\r\ny', 'axbc', 2],
]

test('execCommand insertText with CR puts the caret after it',
    async t => {
        for (const [value, max, at, text, want, caret] of CR_INSERTS) {
            const el = await scriptEditHost(value, at, at)
            el.setAttribute('maxlength', String(max))
            const name = JSON.stringify([value, max, at, text])

            document.execCommand('insertText', false, text)

            t.equal(el.value, want, `${name}: value`)
            selectionIs(t, el, caret, caret, `${name}: caret`)
            await nextFrame()
            t.equal(el.value, want, `${name}: value after the re-style`)
            el.remove()
        }
    })

test('execCommand inserts where a textarea does when it joins halves',
    async t => {
        const value = 'aa\ud83daa\ude00'
        for (const text of [' ', '\n', 'a b', 'Q', 'Q\nR', '.\n']) {
            const want = textareaEdit(1000, { value, start:3, end:5 },
                'insertText', text)
            const el = await scriptEditHost(value, 3, 5)
            const name = JSON.stringify(text)

            document.execCommand('insertText', false, text)

            t.equal(el.value, want.value, `${name}: value`)
            selectionIs(t, el, want.start, want.end, `${name}: caret`)
            el.remove()
        }
    })

// [value, start, end]. Chromium's textarea leaves the caret before a final
// newline, not on the empty last line, after an insert of no text.
const EMPTY_INSERTS:[string, number, number][] = [
    ['\na', 1, 2],
    ['b\na', 2, 3],
    ['\n\n', 1, 2],
    ['a\nbc', 2, 4],
    ['a\n\nb', 3, 4],
    ['x\na\n', 2, 3],
    ['\n a', 2, 3],
    ['a\n', 0, 1],
    ['ab', 1, 2],
    ['\na', 0, 2],
    // With nothing selected the caret stays.
    ['a\n', 2, 2],
    ['\na', 1, 1],
]

test('execCommand insertText of no text leaves the caret as a textarea does',
    async t => {
        for (const [value, start, end] of EMPTY_INSERTS) {
            const want = textareaEdit(1000, { value, start, end },
                'insertText', '')
            const el = await scriptEditHost(value, start, end)
            const name = JSON.stringify([value, start, end])

            document.execCommand('insertText', false, '')

            t.equal(el.value, want.value, `${name}: value`)
            selectionIs(t, el, want.start, want.end, `${name}: caret`)
            el.dispatchEvent(undoKey())
            t.equal(el.value, value, `${name}: undo gives the value`)
            selectionIs(t, el, start, end, `${name}: undo selection`)
            el.remove()
        }
    })

test('execCommand on another element is left alone', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<textarea id="script-edit-textarea"></textarea>'
    )
    const area = document.getElementById(
        'script-edit-textarea'
    ) as HTMLTextAreaElement
    area.focus()
    document.execCommand('insertText', false, 'a\nb')
    t.equal(area.value, 'a\nb', 'the textarea got the text')
    area.remove()
})

// -- A script edit is its own undo step --

/** Type `text` into the focused host one character at a time. */
function typeChars (text:string):void {
    for (const char of text) {
        userEdit('insertText', false, char)
    }
}

test('undo removes a script insert, not the typing before it', async t => {
    const el = await scriptEditHost('', 0, 0)
    typeChars('hello')
    document.execCommand('insertText', false, 'world')

    el.dispatchEvent(undoKey())
    t.equal(el.value, 'hello', 'first undo removes the insert')
    el.dispatchEvent(undoKey())
    t.equal(el.value, '', 'second undo removes the typing')
    el.remove()
})

test('typing after a script insert is a separate undo step', async t => {
    const el = await scriptEditHost('ab', 2, 2)
    document.execCommand('insertText', false, '\n![alt](a.png)\n')
    typeChars('x')

    el.dispatchEvent(undoKey())
    t.equal(el.value, 'ab\n![alt](a.png)\n', 'undo removes the typing')
    el.dispatchEvent(undoKey())
    t.equal(el.value, 'ab', 'undo removes the insert')
    el.remove()
})

test('an emoji that replaces typed text is its own undo step', async t => {
    const el = await scriptEditHost('', 0, 0)
    typeChars('hi :fr')
    el.setSelectionRange(3, 6)
    document.execCommand('insertText', false, '\u{1F1EB}\u{1F1F7}')
    t.equal(el.value, 'hi \u{1F1EB}\u{1F1F7}', 'the emoji replaced :fr')

    el.dispatchEvent(undoKey())
    t.equal(el.value, 'hi :fr', 'undo brings back the typed text')
    selectionIs(t, el, 3, 6, 'is the replaced text')
    el.remove()
})

test('a script-inserted emoji is not merged with typing', async t => {
    // A flag (two code points) and a ZWJ family.
    for (const emoji of [
        '\u{1F1EB}\u{1F1F7}',
        '\u{1F468}‍\u{1F469}‍\u{1F467}',
    ]) {
        const el = await scriptEditHost('', 0, 0)
        typeChars('hi')
        document.execCommand('insertText', false, emoji)
        typeChars('x')
        t.equal(el.value, `hi${emoji}x`, 'all three edits landed')

        el.dispatchEvent(undoKey())
        t.equal(el.value, `hi${emoji}`, 'undo removes the typed char')
        el.dispatchEvent(undoKey())
        t.equal(el.value, 'hi', 'then only the emoji')
        el.dispatchEvent(undoKey())
        t.equal(el.value, '', 'then the typing')
        el.remove()
    }
})

test('a one-character script insert is its own undo step', async t => {
    // One UTF-16 code unit each, as typed characters are.
    for (const text of ['\u2B50', '\n', 'y']) {
        // Typed before a `.`: a keystroke after a final newline lands
        // before it.
        const el = await scriptEditHost('.', 0, 0)
        const name = JSON.stringify(text)
        typeChars('hi')
        document.execCommand('insertText', false, text)
        typeChars('x')
        t.equal(el.value, `hi${text}x.`, `${name}: all edits landed`)

        el.dispatchEvent(undoKey())
        t.equal(el.value, `hi${text}.`, `${name}: undo removes the typing`)
        el.dispatchEvent(undoKey())
        t.equal(el.value, 'hi.', `${name}: then only the insert`)
        el.dispatchEvent(undoKey())
        t.equal(el.value, '.', `${name}: then the typing before it`)
        el.remove()
    }
})

test('undo of a script replace restores value and selection', async t => {
    const el = await scriptEditHost('hello world', 6, 11)
    document.execCommand('insertText', false, 'there')
    t.equal(el.value, 'hello there', 'replaced')

    el.dispatchEvent(undoKey())
    t.equal(el.value, 'hello world', 'undo restores the value')
    selectionIs(t, el, 6, 11, 'is the one replaced')
    el.dispatchEvent(redoKeyShift())
    t.equal(el.value, 'hello there', 'redo replaces again')
    el.remove()
})

test('undo of a script delete restores the text and selection', async t => {
    const el = await scriptEditHost('a\nb\nc', 1, 4)
    const inputs = countInputs(el)
    document.execCommand('delete')
    t.equal(el.value, 'ac', 'deleted')

    el.dispatchEvent(undoKey())
    t.equal(el.value, 'a\nb\nc', 'undo restores the text')
    selectionIs(t, el, 1, 4, 'is the deleted range')
    el.dispatchEvent(redoKeyShift())
    t.equal(el.value, 'ac', 'redo deletes again')
    t.equal(inputs(), 3, 'one input each for delete, undo and redo')
    el.remove()
})

// -- A page's edit is committed once, whatever goes wrong around it --

test('a command that throws after editing is still committed', async t => {
    const el = await scriptEditHost('0', 0, 1)
    const inputs = countInputs(el)

    throwAfterNextCommand()
    t.throws(
        () => document.execCommand('delete'),
        /page fault/,
        'the caller sees the exception'
    )

    t.equal(el.value, '', 'the edit stays')
    t.equal(inputs(), 1, 'one input event')
    el.dispatchEvent(undoKey())
    t.equal(el.value, '0', 'one undo step')
    el.remove()
})

test('a multi-line script insert during a composition', async t => {
    const el = await scriptEditHost('xy', 1, 1)
    const inputs = countInputs(el)
    compose(el, 'start')

    document.execCommand('insertText', false, 'a\nb')

    t.equal(el.value, 'xa\nby', 'keeps both lines')
    t.equal(inputs(), 1, 'one input event')
    compose(el, 'end')
    await nextFrame()
    t.equal(el.value, 'xa\nby', 'after the composition')
    el.remove()
})

test('a script edit made by an input listener is committed', async t => {
    const form = document.createElement('form')
    form.innerHTML = '<markdown-area id="reentrant" name="body">' +
        '</markdown-area>'
    document.body.appendChild(form)
    const el = await waitFor('#reentrant') as MdArea
    el.focus()
    let inputs = 0
    let raw = 0
    el.addEventListener('input', e => {
        inputs++
        if (e instanceof InputEvent) raw++
        const i = el.value.indexOf('--')
        if (i < 0) return
        el.setSelectionRange(i, i + 2)
        document.execCommand('insertText', false, '\u2014')
    })

    // A keystroke is no command, so the listener may run one. Chromium
    // refuses one nested in `userEdit`.
    el.textContent = 'a--'
    el.dispatchEvent(new InputEvent('input', {
        bubbles:true,
        inputType:'insertText',
    }))

    t.equal(el.value, 'a\u2014', 'the listener replaced the dashes')
    t.equal(new FormData(form).get('body'), 'a\u2014', 'form value')
    t.equal(inputs, 2, 'an input event for each edit')
    t.equal(raw, 0, 'no raw InputEvent reaches the page')
    el.dispatchEvent(undoKey())
    // The listener replaces the dashes again as soon as undo shows them.
    t.equal(el.value, 'a\u2014', 'undo ran the listener')
    t.equal(new FormData(form).get('body'), 'a\u2014', 'form value')
    t.equal(raw, 0, 'still no raw InputEvent')
    form.remove()
})

test('a delete that changes nothing is not an edit', async t => {
    const deletes:[string, () => void][] = [
        ['execCommand delete', () => document.execCommand('delete')],
        ['Backspace', () => userEdit('delete')],
    ]
    for (const [name, remove] of deletes) {
        const el = await scriptEditHost('a', 0, 1)
        document.execCommand('delete')
        await nextFrame()
        const inputs = countInputs(el)

        remove()

        t.equal(inputs(), 0, `${name}: no input event`)
        t.ok(el.lastChild instanceof HTMLBRElement,
            `${name}: the line end is last`)
        el.dispatchEvent(undoKey())
        t.equal(el.value, 'a', `${name}: no undo step`)
        el.remove()
    }
})

test('a delete that changes nothing, at the end or composing', async t => {
    const el = await scriptEditHost('a', 1, 1)
    const inputs = countInputs(el)
    userEdit('forwardDelete')
    t.equal(inputs(), 0, 'forward Delete at the end: no input event')

    el.value = ''
    compose(el, 'start')
    userEdit('delete')
    t.equal(inputs(), 0, 'Backspace composing: no input event')

    userEdit('insertText', false, 'a')
    userEdit('delete')
    t.equal(inputs(), 2, 'typing and deleting it are both edits')
    compose(el, 'end')
    el.remove()
})

// -- Undo restores the selection from before a typed edit --

/** Long enough for the queued `selectionchange` of a caret move. */
function selectionSettled ():Promise<void> {
    return new Promise(r => setTimeout(r, 10))
}

test('undo of typing after a caret move restores the caret', async t => {
    const el = await scriptEditHost('', 0, 0)
    typeChars('abcd')
    el.setSelectionRange(2, 2)
    await selectionSettled()
    userEdit('insertText', false, 'X')
    t.equal(el.value, 'abXcd', 'typed at the caret')

    el.dispatchEvent(undoKey())
    t.equal(el.value, 'abcd', 'undo restores the value')
    selectionIs(t, el, 2, 2, 'is the caret from before typing')
    el.remove()
})

test('undo of typing over a selection restores it', async t => {
    const el = await scriptEditHost('hello **world**', 15, 15)
    await selectionSettled()
    el.setSelectionRange(6, 15)
    await selectionSettled()
    userEdit('insertText', false, 'Q')
    t.equal(el.value, 'hello Q', 'selection replaced')

    el.dispatchEvent(undoKey())
    t.equal(el.value, 'hello **world**', 'undo restores the value')
    selectionIs(t, el, 6, 15, 'is the one replaced')
    el.remove()
})

test('undo of a select-all delete selects the whole value', async t => {
    const el = await scriptEditHost('# a\n\n- b', 8, 8)
    await selectionSettled()
    el.select()
    await selectionSettled()
    userEdit('delete')
    t.equal(el.value, '', 'everything deleted')

    el.dispatchEvent(undoKey())
    t.equal(el.value, '# a\n\n- b', 'undo restores the value')
    selectionIs(t, el, 0, 8, 'is the whole value')
    el.remove()
})

test('redo of typing over a selection restores the caret', async t => {
    const el = await scriptEditHost('', 0, 0)
    typeChars('abc')
    el.select()
    await selectionSettled()
    userEdit('insertText', false, 'x')
    t.equal(el.value, 'x', 'selection replaced')

    el.dispatchEvent(undoKey())
    el.dispatchEvent(undoKey())
    el.dispatchEvent(redoKeyShift())
    t.equal(el.value, 'abc', 'redo brings the typing back')
    selectionIs(t, el, 3, 3, 'is the caret after typing')
    el.remove()
})

// A real key fires `beforeinput` with the selection it edits. The
// runner's `execCommand` does not, so this dispatches one by hand, in
// the same task as the caret move and so before `selectionchange`.
test('beforeinput gives the selection ahead of selectionchange', async t => {
    const el = await scriptEditHost('abcd', 4, 4)
    await selectionSettled()
    el.setSelectionRange(1, 3)
    el.dispatchEvent(new InputEvent('beforeinput', {
        inputType:'insertText',
        data:'X',
        bubbles:true,
        cancelable:true,
    }))
    userEdit('insertText', false, 'X')
    t.equal(el.value, 'aXd', 'selection replaced')

    el.dispatchEvent(undoKey())
    t.equal(el.value, 'abcd', 'undo restores the value')
    selectionIs(t, el, 1, 3, 'is the one replaced')
    el.remove()
})

test('typing right after a shortcut edit restores its caret', async t => {
    const mod = isMac() ? { metaKey:true } : { ctrlKey:true }

    const format = await scriptEditHost('abc', 0, 3)
    await selectionSettled()
    pressKey(format, 'b', mod)
    userEdit('insertText', false, 'Z')
    format.dispatchEvent(undoKey())
    t.equal(format.value, '**abc**', 'typing undone after a format')
    selectionIs(t, format, 2, 5, 'is the formatted one')
    format.remove()

    const list = await scriptEditHost('- a', 3, 3)
    await selectionSettled()
    pressKey(list, 'Enter')
    userEdit('insertText', false, 'Z')
    list.dispatchEvent(undoKey())
    t.equal(list.value, '- a\n- ', 'typing undone after a list edit')
    selectionIs(t, list, 6, 6, 'is after the new marker')
    list.remove()

    const undone = await scriptEditHost('xy', 2, 2)
    await selectionSettled()
    typeChars('abc')
    undone.setSelectionRange(0, 0)
    await selectionSettled()
    undone.dispatchEvent(undoKey())
    userEdit('insertText', false, 'Z')
    undone.dispatchEvent(undoKey())
    t.equal(undone.value, 'xy', 'typing undone after an undo')
    selectionIs(t, undone, 2, 2, 'is the one that undo restored')
    undone.remove()
})

test('typed text still groups by word, pause and caret move', async t => {
    const timeout = UndoHistory.groupTimeout
    // Long enough that the waits between keys cannot end a group.
    UndoHistory.groupTimeout = 100
    const el = await scriptEditHost('', 0, 0)
    // A keystroke at a time, with `selectionchange` between them.
    async function type (text:string):Promise<void> {
        for (const char of text) {
            userEdit('insertText', false, char)
            await new Promise(r => setTimeout(r, 0))
        }
    }

    await type('one two')
    await new Promise(r => setTimeout(r, 120))
    await type('ab')
    el.setSelectionRange(0, 0)
    await selectionSettled()
    await type('xy')

    const steps = ['one twoab', 'one two', 'one', '']
    for (const value of steps) {
        el.dispatchEvent(undoKey())
        t.equal(el.value, value, `undo to ${JSON.stringify(value)}`)
    }

    UndoHistory.groupTimeout = timeout
    el.remove()
})

// -- A final newline is a line the caret can be on --

test('Enter at the end gives one newline, before the next key',
    async t => {
        const el = await scriptEditHost('', 0, 0)
        typeChars('abc')
        userEdit('insertLineBreak')
        t.equal(el.value, 'abc\n', 'one newline')
        selectionIs(t, el, 4, 4, 'is on the new line')

        await nextFrame()
        t.equal(el.value, 'abc\n', 'one newline after a re-style')
        userEdit('insertText', false, 'x')
        t.equal(el.value, 'abc\nx', 'typing lands on line two')
        el.remove()
    })

test('Enter and typing with no frame between keys', async t => {
    const el = await scriptEditHost('', 0, 0)
    typeChars('a')
    userEdit('insertLineBreak')
    typeChars('b')
    userEdit('insertLineBreak')
    t.equal(el.value, 'a\nb\n', 'one newline per Enter')
    typeChars('c')
    t.equal(el.value, 'a\nb\nc', 'no newline lost')
    el.remove()
})

test('Enter then Backspace in an empty required field', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<markdown-area id="final-nl-empty" required minlength="3"' +
            ' placeholder="hint"></markdown-area>'
    )
    const el = await waitFor('#final-nl-empty') as MdAreaValidity
    el.focus()
    userEdit('insertLineBreak')
    t.equal(el.value, '\n', 'one newline')
    t.ok(!el.matches(':state(empty)'), 'not empty with a newline')

    userEdit('delete')
    t.equal(el.value, '', 'empty again')
    t.ok(el.matches(':state(empty)'), 'empty, so the placeholder shows')
    t.ok(el.validity.valueMissing, 'reports valueMissing')
    t.ok(!el.validity.tooShort, 'not tooShort')
    el.remove()
})

test('Enter then forward Delete in the middle', async t => {
    const el = await scriptEditHost('', 0, 0)
    typeChars('ab')
    await nextFrame()
    el.setSelectionRange(1, 1)
    await selectionSettled()
    userEdit('insertLineBreak')
    userEdit('forwardDelete')
    userEdit('insertText', false, 'x')
    t.equal(el.value, 'a\nx', 'as a textarea')
    el.remove()
})

test('typing after a lone newline keeps it', async t => {
    const el = await scriptEditHost('', 0, 0)
    userEdit('insertLineBreak')
    await nextFrame()
    selectionIs(t, el, 1, 1, 'is after the newline')
    userEdit('insertText', false, '1')
    t.equal(el.value, '\n1', 'the newline stays')
    el.remove()
})

test('the caret set after a final newline is on the last line',
    async t => {
        const el = await scriptEditHost('abc\n', 4, 4)
        await selectionSettled()
        userEdit('insertText', false, 'x')
        t.equal(el.value, 'abc\nx', 'typed on the last line')

        el.value = 'abc\n'
        el.setSelectionRange(4, 4)
        await selectionSettled()
        userEdit('insertLineBreak')
        t.equal(el.value, 'abc\n\n', 'Enter adds exactly one newline')
        el.remove()
    })

// A highlighter that writes every character as a numeric entity.
const entityHighlighter:Highlighter = {
    highlight:code => {
        return Array.from(code, c => `&#${c.codePointAt(0)};`).join('')
    },
}

// A highlighter whose attribute values hold `>`.
const attributeHighlighter:Highlighter = {
    highlight:code => {
        return Array.from(code, c => {
            return `<span data-x="a>b">${c === '\n' ? '&#10;' : c}</span>`
        }).join('')
    },
}

/** Collect the errors thrown by frames while a test runs. */
function trapErrors () {
    const errors:string[] = []
    const onError = (ev:ErrorEvent) => {
        errors.push(ev.message)
        ev.preventDefault()
    }
    window.addEventListener('error', onError)
    return {
        errors,
        stop:() => window.removeEventListener('error', onError),
    }
}

test('typing after a fence highlighted with astral entities', async t => {
    useHighlighter(entityHighlighter)
    const value = '```js\n\u{10000}\n```\n\nhello'
    const el = await scriptEditHost(value, value.length, value.length)
    await nextFrame()
    await selectionSettled()
    userEdit('insertText', false, '!')
    await nextFrame()
    t.equal(el.textContent, value + '!', 'no text is lost')
    el.remove()
    useHighlighter(null)
})

test('undo after a fence highlighted with astral entities', async t => {
    useHighlighter(entityHighlighter)
    const value = '```js\n\u{10000}\n```\n\n'
    const el = await scriptEditHost(value, value.length, value.length)
    await selectionSettled()
    userEdit('insertText', false, 'a')
    await nextFrame()
    el.dispatchEvent(undoKey())
    await nextFrame()
    t.equal(el.value, value, 'undo keeps the newline after the fence')
    el.remove()
    useHighlighter(null)
})

test('a script edit before a fence with > in attributes', async t => {
    useHighlighter(attributeHighlighter)
    const trap = trapErrors()
    const el = await scriptEditHost('\n\n\n```ts\n\n', 0, 0)
    document.execCommand('insertText', false, '**')
    await nextFrame()
    await nextFrame()
    t.equal(el.value, '**\n\n\n```ts\n\n', 'the value is the edit')
    t.deepEqual(trap.errors, [], 'nothing throws')

    el.value = '```js\n\n'
    t.equal(el.textContent, '```js\n\n', 'a value write lands')
    trap.stop()
    el.remove()
    useHighlighter(null)
})

function emptyTextNodes (el:Element):number {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
    let count = 0
    while (walker.nextNode()) {
        if ((walker.currentNode as Text).data === '') count++
    }
    return count
}

test('a re-style removes the empty Text node of a script edit',
    async t => {
        const el = await scriptEditHost('a', 0, 1)
        await nextFrame()
        document.execCommand('insertText', false, '')
        await nextFrame()
        t.equal(el.value, '', 'the text is removed')
        t.equal(emptyTextNodes(el), 0, 'no empty Text node is left')
        el.remove()
    })

test('emptying a host repeatedly adds no empty Text nodes', async t => {
    const el = await scriptEditHost('', 0, 0)
    for (let i = 0; i < 3; i++) {
        typeChars('ab')
        el.setSelectionRange(0, 2)
        document.execCommand('insertText', false, '')
        await nextFrame()
    }
    t.equal(el.value, '', 'the host is empty')
    t.equal(emptyTextNodes(el), 0, 'no empty Text node is left')
    el.remove()
})

// faults/nul-dropped-from-value.md
function keepsValue (t:Test, el:MdArea, expected:string, msg:string):void {
    t.equal(el.value, expected, `${msg}: value`)
    t.equal(serializeNodes(contentNodes(el)), renderPreview(expected),
        `${msg}: DOM`)
}

test('setRangeText of U+0000 keeps it, as a textarea', async t => {
    const el = await scriptEditHost('', 0, 0)
    const textarea = document.createElement('textarea')
    textarea.setRangeText('\u0000')
    el.setRangeText('\u0000')
    keepsValue(t, el, textarea.value, 'setRangeText')
    el.remove()
})

test('the value setter and typing keep U+0000', async t => {
    const el = await scriptEditHost('', 0, 0)
    // The private use characters must come through as themselves.
    const value = '\ue000a\u0000**b\u0000**\ue001\n\n\u0000'
    el.value = value
    keepsValue(t, el, value, 'value setter')

    el.value = 'ab'
    el.setSelectionRange(1, 1)
    await selectionSettled()
    userEdit('insertText', false, '\u0000')
    await nextFrame()
    keepsValue(t, el, 'a\u0000b', 'typed')
    el.remove()
})

test('an edit after blocks holding U+0000 keeps the text', async t => {
    const el = await scriptEditHost('', 0, 0)
    el.value = '\u0000\u0000\n\nabc\n\ndef'
    el.value = '\u0000\u0000\n\nabcd\n\ndef'
    keepsValue(t, el, '\u0000\u0000\n\nabcd\n\ndef', 'second write')
    el.remove()
})

test('script edits, undo and redo keep U+0000', async t => {
    const el = await scriptEditHost('ab', 1, 1)
    document.execCommand('insertText', false, '\u0000')
    keepsValue(t, el, 'a\u0000b', 'insertText')
    el.setSelectionRange(3, 3)
    document.execCommand('insertText', false, 'c')

    const press = (shiftKey:boolean) => el.dispatchEvent(
        new KeyboardEvent('keydown', {
            key:'z',
            ctrlKey:true,
            shiftKey,
            bubbles:true,
            cancelable:true,
        }))
    press(false)
    keepsValue(t, el, 'a\u0000b', 'undo to it')
    press(false)
    keepsValue(t, el, 'ab', 'undo past it')
    press(true)
    keepsValue(t, el, 'a\u0000b', 'redo')
    el.remove()
})

test('form reset to a default holding U+0000 keeps it', async t => {
    const el = await scriptEditHost('', 0, 0)
    const form = document.createElement('form')
    document.body.appendChild(form)
    form.appendChild(el)
    await nextFrame()
    el.defaultValue = 'a\u0000b'
    el.value = 'x'
    form.reset()
    keepsValue(t, el, 'a\u0000b', 'reset')
    el.remove()
    form.remove()
})

test('highlighted code keeps U+0000', async t => {
    useHighlighter({
        highlight:code => `<span class="t">${code}</span>`,
    })
    const el = await scriptEditHost('', 0, 0)
    const value = '```js\na\u0000b\n```'
    el.value = value
    keepsValue(t, el, value, 'highlighted')
    el.remove()
    useHighlighter(null)
})

/** The live selection's direction, which the element does not expose. */
function liveDirection ():'forward'|'backward'|'none' {
    const sel = document.getSelection()!
    if (sel.isCollapsed) return 'none'
    const range = sel.getRangeAt(0)
    const backward = sel.anchorNode === range.endContainer &&
        sel.anchorOffset === range.endOffset
    return backward ? 'backward' : 'forward'
}

/** Select from `anchor` to `focus`, as Shift+Arrow or a drag does. */
function selectFromTo (el:MdArea, anchor:number, focus:number):void {
    const sel = document.getSelection()!
    el.setSelectionRange(anchor, anchor)
    const from = sel.getRangeAt(0).cloneRange()
    el.setSelectionRange(focus, focus)
    const to = sel.getRangeAt(0)
    sel.setBaseAndExtent(
        from.startContainer, from.startOffset,
        to.startContainer, to.startOffset
    )
}

test('a re-style keeps the direction of the selection', async t => {
    const cases = [
        { name:'backward', anchor:5, focus:0, direction:'backward' },
        { name:'forward', anchor:0, focus:5, direction:'forward' },
        { name:'collapsed', anchor:3, focus:3, direction:'none' },
    ] as const

    for (const { name, anchor, focus, direction } of cases) {
        const id = `restyle-direction-${name}`
        document.body.insertAdjacentHTML(
            'beforeend',
            `<markdown-area id="${id}"></markdown-area>`
        )
        const el = await waitFor(`#${id}`) as MdArea
        try {
            el.value = '```js'
            await nextFrame()
            el.focus()
            selectFromTo(el, anchor, focus)
            await selectionSettled()
            t.equal(liveDirection(), direction, `${name}: selected`)

            useHighlighter({
                highlight:code => `<span class="hl">${code}</span>`,
            })
            await nextFrame()
            t.ok(el.querySelector('.hl'), `${name}: the host is rewritten`)

            t.equal(el.selectionStart, Math.min(anchor, focus),
                `${name}: start`)
            t.equal(el.selectionEnd, Math.max(anchor, focus), `${name}: end`)
            t.equal(liveDirection(), direction, `${name}: direction`)
        } finally {
            useHighlighter(null)
            el.remove()
        }
    }
})

// -- Failed setup: faults/failed-setup-leaks-listeners-and-observers.md,
// faults/setup-aborts-when-first-render-throws.md --

/**
 * A highlighter whose `subscribe` throws while `armed` is set: the
 * fault that makes a host's setup throw. `live` counts subscriptions.
 */
function setupFaultHighlighter ():Highlighter&{
    armed:boolean;
    live:Set<() => void>;
} {
    const live = new Set<() => void>()
    const hl = {
        armed:true,
        live,
        highlight:() => null,
        subscribe (listener:() => void) {
            if (hl.armed) throw new Error('setup fault')
            live.add(listener)
            return () => { live.delete(listener) }
        },
    }
    return hl
}

/** Stand in for `reportError`, which tapout would take as a failure. */
function catchReports ():{ errors:unknown[]; restore():void } {
    const errors:unknown[] = []
    const original = window.reportError
    window.reportError = error => { errors.push(error) }
    return { errors, restore:() => { window.reportError = original } }
}

function taskTurn ():Promise<void> {
    return new Promise(resolve => setTimeout(resolve, 0))
}

test('a setup that throws releases what it registered', async t => {
    const reports = catchReports()
    const counting = setupFaultHighlighter()
    counting.armed = false
    useHighlighter(counting)
    const base = counting.live.size

    let selectionListeners = 0
    const addListener = document.addEventListener
    const removeListener = document.removeEventListener
    document.addEventListener = function (
        this:Document, ...args:Parameters<Document['addEventListener']>
    ) {
        if (args[0] === 'selectionchange') selectionListeners++
        return addListener.apply(this, args)
    }
    document.removeEventListener = function (
        this:Document, ...args:Parameters<Document['removeEventListener']>
    ) {
        if (args[0] === 'selectionchange') selectionListeners--
        return removeListener.apply(this, args)
    }
    const observing = new Set<MutationObserver>()
    const observe = MutationObserver.prototype.observe
    const disconnect = MutationObserver.prototype.disconnect
    MutationObserver.prototype.observe = function (target, options) {
        if (target instanceof Element &&
            target.id === 'failed-setup-leak') {
            observing.add(this)
        }
        return observe.call(this, target, options)
    }
    MutationObserver.prototype.disconnect = function () {
        observing.delete(this)
        return disconnect.call(this)
    }

    const faulty = setupFaultHighlighter()
    const el = document.createElement('markdown-area') as MdArea
    el.id = 'failed-setup-leak'
    el.textContent = 'abc'
    try {
        useHighlighter(faulty)
        document.body.appendChild(el)
        t.equal(reports.errors.length, 1, 'the setup error is reported')
        t.ok(!el.isContentEditable,
            'a host whose setup threw is not editable')
        el.remove()
        await Promise.resolve()
        await Promise.resolve()
        await taskTurn()

        t.equal(selectionListeners, 0,
            'no selectionchange listener is left')
        t.equal(observing.size, 0, 'no observer watches the removed host')
        useHighlighter(counting)
        t.equal(counting.live.size, base,
            'a later highlighter gets no subscription for it')
    } finally {
        document.addEventListener = addListener
        document.removeEventListener = removeListener
        MutationObserver.prototype.observe = observe
        MutationObserver.prototype.disconnect = disconnect
        reports.restore()
        useHighlighter(null)
        el.remove()
    }
})

test('a host whose setup threw sets up once the fault is removed',
    async t => {
        const reports = catchReports()
        const faulty = setupFaultHighlighter()
        const form = document.createElement('form')
        form.id = 'failed-setup-recover-form'
        const el = document.createElement('markdown-area') as MdArea
        el.id = 'failed-setup-recover'
        el.setAttribute('name', 'f')
        el.textContent = 'abc'
        form.appendChild(el)
        try {
            useHighlighter(faulty)
            document.body.appendChild(form)
            t.equal(reports.errors.length, 1, 'the setup error is reported')

            faulty.armed = false
            useHighlighter(null)
            await nextFrame()

            t.ok(el.isContentEditable, 'the host is editable again')
            t.equal(el.value, 'abc', 'value')
            t.equal(new FormData(form).get('f'), 'abc', 'form value')

            el.focus()
            el.setSelectionRange(3, 3)
            await taskTurn()
            userEdit('insertText', false, 'x')
            t.equal(el.value, 'abcx', 'value after typing')
            t.equal(new FormData(form).get('f'), 'abcx',
                'form value after typing')
            el.dispatchEvent(undoKey())
            t.equal(el.value, 'abc', 'undo')
            el.value = 'new'
            t.equal(new FormData(form).get('f'), 'new',
                'form value after a value write')
            await nextFrame()
            t.equal(serializeNodes(contentNodes(el)),
                renderPreview(el.value), 'the DOM is rendered')
        } finally {
            reports.restore()
            useHighlighter(null)
            form.remove()
        }
    })

test('a host inserted again after a failed setup owns its edits',
    async t => {
        const reports = catchReports()
        const faulty = setupFaultHighlighter()
        const el = document.createElement('markdown-area') as MdArea
        el.id = 'failed-setup-again'
        el.textContent = 'abc'
        try {
            useHighlighter(faulty)
            document.body.appendChild(el)
            t.equal(reports.errors.length, 1, 'the setup error is reported')
            el.remove()
            await Promise.resolve()
            await Promise.resolve()

            useHighlighter(null)
            document.body.appendChild(el)
            t.equal(el.value, 'abc', 'value once set up again')
            el.value = 'xyz'
            await nextFrame()
            let inputs = 0
            el.addEventListener('input', () => { inputs++ })
            el.focus()
            el.setSelectionRange(3, 3)
            await taskTurn()
            userEdit('insertText', false, 'x')
            t.equal(el.value, 'xyzx', 'value after typing')
            t.equal(inputs, 1, 'one input event')
            el.dispatchEvent(undoKey())
            t.equal(el.value, 'xyz', 'one undo restores the value')
        } finally {
            reports.restore()
            useHighlighter(null)
            el.remove()
        }
    })

const microtasks = async (n:number) => {
    for (let i = 0; i < n; i++) await Promise.resolve()
}

test('a name attribute added after setup puts the host in FormData',
    async t => {
        const form = document.createElement('form')
        form.innerHTML = '<markdown-area id="name-attr-late">hi' +
            '</markdown-area>'
        document.body.appendChild(form)
        const el = await waitFor('#name-attr-late') as MdArea
        try {
            el.setAttribute('name', 'n')
            t.deepEqual(new FormData(form).getAll('n'), ['hi'],
                'same task as the write')

            el.remove()
            el.setAttribute('name', 'm')
            form.appendChild(el)
            t.deepEqual(new FormData(form).getAll('m'), ['hi'],
                'renamed while detached, same task')

            el.remove()
            await microtasks(3)
            el.setAttribute('name', 'k')
            form.appendChild(el)
            await microtasks(3)
            t.deepEqual(new FormData(form).getAll('k'), ['hi'],
                'renamed while torn down')
        } finally {
            form.remove()
        }
    })

test('setCustomValidity converts its argument like a textarea', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<markdown-area id="custom-validity-convert"></markdown-area>'
    )
    const el = await waitFor('#custom-validity-convert') as MdArea&{
        setCustomValidity(m:unknown):void;
        validity:ValidityState;
        checkValidity():boolean;
    }
    const ta = document.createElement('textarea')
    try {
        for (const msg of [null, undefined, 0, '', 'bad']) {
            const label = String(msg)
            ta.setCustomValidity(msg as unknown as string)
            el.setCustomValidity(msg)
            t.equal(el.validity.customError, ta.validity.customError,
                `customError for ${label}`)
            t.equal(el.checkValidity(), ta.checkValidity(),
                `checkValidity for ${label}`)
        }
    } finally {
        el.remove()
    }
})

test('setCustomValidity gives the message a textarea gives', async t => {
    const { el, internals } =
        await hostWithInternals('custom-validity-message', '')
    const ta = document.createElement('textarea')
    try {
        for (const msg of [null, undefined, 0]) {
            ta.setCustomValidity(msg as unknown as string)
            el.setCustomValidity(msg as unknown as string)
            t.equal(internals.validationMessage, ta.validationMessage,
                `message for ${String(msg)}`)
        }
    } finally {
        el.remove()
    }
})

test('a custom validity message survives removal and reinsertion',
    async t => {
        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="custom-validity-reinsert"></markdown-area>'
        )
        const el = await waitFor('#custom-validity-reinsert') as MdArea&{
            setCustomValidity(m:string):void;
            validity:ValidityState;
            checkValidity():boolean;
        }
        try {
            el.setCustomValidity('bad')
            el.remove()
            await microtasks(3)
            document.body.appendChild(el)
            await microtasks(3)
            t.equal(el.validity.customError, true, 'customError is kept')
            t.equal(el.checkValidity(), false, 'still invalid')

            el.remove()
            await microtasks(3)
            el.setCustomValidity('')
            document.body.appendChild(el)
            await microtasks(3)
            t.equal(el.validity.customError, false,
                'cleared while torn down')
        } finally {
            el.remove()
        }
    })

test('value setters convert non-strings like a textarea', async t => {
    const inputs:unknown[] = [null, undefined, 0, { a:1 }, 'x']
    for (const [i, input] of inputs.entries()) {
        for (const key of ['value', 'defaultValue'] as const) {
            const label = `${key} = ${String(input)}`
            const ta = document.createElement('textarea')
            ;(ta as any)[key] = input

            const early = document.createElement('markdown-area') as MdArea
            early.id = `convert-early-${key}-${i}`
            ;(early as any)[key] = input
            document.body.appendChild(early)
            await waitFor('#' + early.id)
            t.equal(early.value, ta.value, `${label} before setup: value`)
            t.equal(early.defaultValue, ta.defaultValue,
                `${label} before setup: defaultValue`)
            early.remove()

            const late = document.createElement('markdown-area') as MdArea
            late.id = `convert-late-${key}-${i}`
            document.body.appendChild(late)
            await waitFor('#' + late.id)
            try {
                ;(late as any)[key] = input
                // After setup the value no longer follows the default,
                // so only the written property is compared.
                t.equal(late[key], ta[key], `${label} after setup`)
            } catch (err) {
                t.fail(`${label} after setup threw ${String(err)}`)
            } finally {
                late.remove()
            }
        }
    }
})

// faults/set-range-text-without-range-uses-document-selection.md
test('an unfocused host keeps its own selection', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<markdown-area id="own-sel"></markdown-area>' +
        '<input id="own-sel-other">'
    )
    const el = await waitFor('#own-sel') as MdArea
    const other = await waitFor('#own-sel-other') as HTMLInputElement
    try {
        el.value = 'hello world'
        el.focus()
        el.setSelectionRange(2, 5)
        await nextTask()
        other.focus()
        await nextTask()
        t.deepEqual([el.selectionStart, el.selectionEnd], [2, 5],
            'the selection it had before losing focus')

        el.setSelectionRange(1, 3)
        t.equal(document.activeElement, other, 'focus stays put')
        t.deepEqual([el.selectionStart, el.selectionEnd], [1, 3],
            'the selection set by script')

        el.setRangeText('X')
        t.equal(document.activeElement, other, 'focus stays put')
        t.equal(el.value, 'hXlo world', 'the stored selection is replaced')
        t.deepEqual([el.selectionStart, el.selectionEnd], [1, 2],
            'preserve mode adjusts the stored selection')

        el.setRangeText('YY', 0, 1, 'select')
        t.equal(document.activeElement, other, 'focus stays put')
        t.deepEqual([el.selectionStart, el.selectionEnd], [0, 2],
            'select mode selects the replacement')
    } finally {
        el.remove()
        other.remove()
    }
})

test('a page selection that focuses the host is kept', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<markdown-area id="own-sel-page"></markdown-area>'
    )
    const el = await waitFor('#own-sel-page') as MdArea
    try {
        el.value = 'hello'
        const text = contentNodes(el)
            .find(node => node.nodeType === Node.TEXT_NODE)!
        document.getSelection()!.collapse(text, 3)
        await nextTask()
        t.equal(document.activeElement, el, 'the selection focused the host')
        t.deepEqual([el.selectionStart, el.selectionEnd], [3, 3],
            'the page selection')
        userEdit('insertText', false, 'X')
        t.equal(el.value, 'helXlo', 'typing lands at the page selection')
    } finally {
        el.remove()
    }
})

test('setRangeText on an unfocused host replaces its selection',
    async t => {
        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="own-sel-zero"></markdown-area>'
        )
        const el = await waitFor('#own-sel-zero') as MdArea
        try {
            el.value = '0'
            el.setSelectionRange(0, 1)
            el.setRangeText('')
            t.equal(el.value, '', 'the selected text is replaced')
        } finally {
            el.remove()
        }
    })

test('a host never selected reports what a textarea does', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<markdown-area id="own-sel-new">abc</markdown-area>'
    )
    const el = await waitFor('#own-sel-new') as MdArea
    const tw = document.createElement('textarea')
    tw.textContent = 'abc'
    document.body.appendChild(tw)
    try {
        t.deepEqual([el.selectionStart, el.selectionEnd],
            [tw.selectionStart, tw.selectionEnd], 'from markup')
        el.value = 'hello'
        tw.value = 'hello'
        t.deepEqual([el.selectionStart, el.selectionEnd],
            [tw.selectionStart, tw.selectionEnd], 'after a value set')
    } finally {
        el.remove()
        tw.remove()
    }
})

test('focus puts the selection back, direction included', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<markdown-area id="own-sel-focus"></markdown-area>' +
        '<input id="own-sel-focus-other">'
    )
    const el = await waitFor('#own-sel-focus') as MdArea
    const other = await waitFor('#own-sel-focus-other') as HTMLInputElement
    try {
        el.value = 'hello world'
        el.focus()
        selectFromTo(el, 5, 1)
        await selectionSettled()
        other.focus()
        await nextTask()
        el.focus()
        t.deepEqual([el.selectionStart, el.selectionEnd], [1, 5],
            'the offsets it had')
        t.equal(liveDirection(), 'backward', 'the direction it had')

        other.focus()
        el.setSelectionRange(2, 4)
        el.focus()
        t.deepEqual([el.selectionStart, el.selectionEnd], [2, 4],
            'the selection set while unfocused')
        t.equal(liveDirection(), 'forward', 'set forward')
    } finally {
        el.remove()
        other.remove()
    }
})

// faults/undo-caret-stale-after-script-caret-move.md
test('undo restores a caret moved by script in the same task',
    async t => {
        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="undo-script-caret"></markdown-area>'
        )
        const el = await waitFor('#undo-script-caret') as MdArea
        try {
            el.focus()
            await nextTask()
            userEdit('insertText', false, 'a')
            el.setSelectionRange(0, 0)
            userEdit('insertText', false, 'b')
            t.equal(el.value, 'ba', 'typed at the moved caret')
            el.dispatchEvent(undoKey())
            t.equal(el.value, 'a', 'one step undone')
            selectionIs(t, el, 0, 0, 'the caret the edit was made at')
        } finally {
            el.remove()
        }
    })

/** A same-origin iframe and a host moved into it in the same task. */
async function hostInFrame (id:string, value:string):Promise<{
    el:MdArea;
    idoc:Document;
    done:() => void;
}> {
    const iframe = document.createElement('iframe')
    document.body.appendChild(iframe)
    const idoc = iframe.contentDocument!
    document.body.insertAdjacentHTML(
        'beforeend',
        `<markdown-area id="${id}"></markdown-area>`
    )
    const el = await waitFor(`#${id}`) as MdArea
    el.value = value
    await nextTask()
    // A framework moves an element in the task that created it.
    idoc.body.appendChild(el)
    await nextFrame()
    return {
        el,
        idoc,
        done:() => {
            el.remove()
            iframe.remove()
        },
    }
}

function rendersValue (t:Test, el:MdArea, what:string):void {
    t.equal(serializeNodes(contentNodes(el)), renderPreview(el.value),
        `${what}: the host shows the rendered value`)
}

test('a host moved into an iframe takes value writes and undoes',
    async t => {
        const { el, idoc, done } = await hostInFrame('adopted-writes', '')
        try {
            el.value = '**a**'
            t.equal(el.value, '**a**', 'value reads back')
            await nextFrame()
            rendersValue(t, el, 'after a value write')

            el.focus()
            el.setSelectionRange(5, 5)
            await nextTask()
            nativeExec.call(idoc, 'insertText', false, 'b')
            t.equal(el.value, '**a**b', 'typing lands')
            await nextFrame()
            rendersValue(t, el, 'after typing')

            historyCommand(el, 'historyUndo')
            t.equal(el.value, '**a**', 'undo restores the earlier value')
            await nextFrame()
            rendersValue(t, el, 'after undo')
        } finally {
            done()
        }
    })

test('execCommand in an iframe reaches a host moved there', async t => {
    const { el, idoc, done } = await hostInFrame('adopted-script', 'XY')
    try {
        el.focus()
        el.setSelectionRange(1, 1)
        await selectionSettled()
        const inputs = countInputs(el)
        idoc.execCommand('insertText', false, 'aa\naa')
        t.equal(el.value, 'Xaa\naaY', 'both lines')
        t.equal(inputs(), 1, 'one input event')
        historyCommand(el, 'historyUndo')
        t.equal(el.value, 'XY', 'one undo step')
    } finally {
        done()
    }
})

test('a host moved back from an iframe still renders and undoes',
    async t => {
        const { el, done } = await hostInFrame('adopted-back', 'a')
        try {
            el.value = '*x*'
            await nextFrame()
            document.body.appendChild(el)
            await nextFrame()
            el.value = '# b'
            await nextFrame()
            rendersValue(t, el, 'after a value write')

            el.focus()
            el.setSelectionRange(3, 3)
            await selectionSettled()
            const inputs = countInputs(el)
            document.execCommand('insertText', false, 'c\nd')
            t.equal(el.value, '# bc\nd', 'script edit lands')
            t.equal(inputs(), 1, 'one input event')
            await nextFrame()
            rendersValue(t, el, 'after the edit')

            historyCommand(el, 'historyUndo')
            t.equal(el.value, '# b', 'undo restores the earlier value')
        } finally {
            done()
        }
    })

// -- Foreign DOM writes: page script writes the host's children --

async function foreignHost (id:string, value:string, attrs = '') {
    const form = document.createElement('form')
    form.innerHTML = `<markdown-area id="${id}" name="n" ${attrs}>` +
        '</markdown-area>'
    document.body.appendChild(form)
    const el = await waitFor(`#${id}`) as MdArea&{ validity:ValidityState }
    el.value = value
    await twoFrames()
    const inputs = { count:0 }
    el.addEventListener('input', () => { inputs.count++ })
    return { el, form, inputs }
}

function reconciled (
    t:Test,
    el:MdArea,
    form:HTMLFormElement,
    what:string,
):void {
    const value = el.value
    t.equal(value, el.textContent, `${what}: value is the host text`)
    t.equal(new FormData(form).get('n'), value, `${what}: form value`)
    t.equal(el.matches(':state(empty)'), value === '', `${what}: empty`)
    t.ok(el.lastChild instanceof HTMLBRElement, `${what}: line end`)
    t.equal(
        serializeNodes(contentNodes(el)),
        renderPreview(value),
        `${what}: the host holds the render`
    )
}

const foreignWrites:[string, (el:Element) => void, string][] = [
    ['textContent', el => { el.textContent = 'x' }, 'x'],
    ['append an element', el => {
        const b = document.createElement('b')
        b.textContent = 'X'
        el.appendChild(b)
    }, '**a** bX'],
    ['remove a span', el => { el.querySelector('span')!.remove() }, ' b'],
    ['change a text node', el => {
        (el.lastChild!.previousSibling as Text).data = ' c'
    }, '**a** c'],
    ['remove the line end', el => { el.lastChild!.remove() }, '**a** b'],
    ['write CRLF', el => { el.textContent = 'a\r\nb' }, 'a\nb'],
]

for (const [name, write, expected] of foreignWrites) {
    test(`a foreign write is adopted by the next frame: ${name}`,
        async t => {
            const id = `foreign-${name.replaceAll(' ', '-')}`
            const { el, form, inputs } = await foreignHost(id, '**a** b')
            write(el)
            await twoFrames()
            t.equal(el.value, expected, 'the value')
            reconciled(t, el, form, name)
            t.equal(inputs.count, 0, 'no input event')

            el.dispatchEvent(undoKey())
            t.equal(el.value, '**a** b', 'one undo restores the value')
            form.remove()
        })
}

test('a foreign write that empties a required host is valueMissing',
    async t => {
        const { el, form } = await foreignHost('foreign-required', '>',
            'required')
        el.querySelector('span')?.remove()
        el.textContent = ''
        await twoFrames()
        reconciled(t, el, form, 'emptied')
        t.ok(el.validity.valueMissing, 'valueMissing')
        form.remove()
    })

test('a foreign write on a host removed and inserted again is adopted',
    async t => {
        const { el, form } = await foreignHost('foreign-reinsert', '>')
        el.remove()
        el.textContent = 'foo'
        form.appendChild(el)
        await twoFrames()
        t.equal(el.value, 'foo')
        reconciled(t, el, form, 'reinsert')
        form.remove()
    })

test('typing right after a foreign write keeps the written text',
    async t => {
        const { el, form } = await foreignHost('foreign-typed', '',
            'maxlength="2"')
        el.appendChild(document.createTextNode('**'))
        el.focus()
        el.setSelectionRange(0, 0)
        // queued before the element can post a task of its own
        await new Promise(resolve => setTimeout(resolve))
        userEdit('insertText', false, 'x')
        await twoFrames()
        t.equal(el.value, '**', 'only the typed character is cut')
        reconciled(t, el, form, 'typed')
        form.remove()
    })

test('typing after a final newline once a write took the line end',
    async t => {
        const { el, form } = await foreignHost('foreign-lineend', '')
        el.textContent = 'a\n'
        el.focus()
        el.setSelectionRange(2, 2)
        await selectionSettled()
        userEdit('insertText', false, 'x')
        await twoFrames()
        t.equal(el.value, 'a\nx')
        el.dispatchEvent(undoKey())
        t.equal(el.value, 'a\n', 'the written value is its own step')
        form.remove()
    })

test('the element writes are not adopted as foreign writes', async t => {
    const { el, form } = await foreignHost('foreign-own', 'a')
    el.focus()
    el.setSelectionRange(1, 1)
    await selectionSettled()
    userEdit('insertText', false, 'b')
    await twoFrames()
    el.dispatchEvent(undoKey())
    await twoFrames()
    t.equal(el.value, 'a', 'typing is one step')

    el.value = 'c'
    el.setRangeText('d', 1, 1)
    await twoFrames()
    el.dispatchEvent(undoKey())
    await twoFrames()
    t.equal(el.value, 'cd', 'the element writes add no undo step')

    const writes = new MutationObserver(() => {})
    writes.observe(el, { childList:true, characterData:true, subtree:true })
    await twoFrames()
    await twoFrames()
    t.equal(writes.takeRecords().length, 0, 'no frame loop')
    writes.disconnect()
    form.remove()
})

test('undo after a foreign write that follows setRangeText',
    async t => {
        const { el, form } = await foreignHost('foreign-range', 'a')
        el.setRangeText('b', 1, 1)
        el.textContent = 'z'
        await twoFrames()
        el.dispatchEvent(undoKey())
        t.equal(el.value, 'ab', 'the value before the foreign write')
        form.remove()
    })

test('a foreign write during a composition is adopted after it',
    async t => {
        const { el, form, inputs } =
            await foreignHost('foreign-composing', 'a')
        el.focus()
        compose(el, 'start')
        el.textContent = 'b'
        await twoFrames()
        t.equal(new FormData(form).get('n'), 'a', 'not during')
        t.ok(!(el.lastChild instanceof HTMLBRElement), 'no write')
        compose(el, 'end')
        await twoFrames()
        reconciled(t, el, form, 'after')
        t.equal(inputs.count, 0, 'no input event')
        el.dispatchEvent(undoKey())
        t.equal(el.value, 'a', 'its own undo step')
        form.remove()
    })

test('a script edit right after a foreign write is a second step',
    async t => {
        const { el, form } = await foreignHost('foreign-then-api', 'a')
        el.textContent = 'b'
        el.setRangeText('c', 1, 1)
        await twoFrames()
        el.dispatchEvent(undoKey())
        t.equal(el.value, 'a', 'the write has a step of its own')

        el.value = 'a'
        el.textContent = 'b'
        el.focus()
        el.setSelectionRange(1, 1)
        document.execCommand('insertText', false, 'c')
        await twoFrames()
        el.dispatchEvent(undoKey())
        t.equal(el.value, 'b', 'undo keeps the written value')
        form.remove()
    })

test('a delete right after a foreign write is an edit', async t => {
    const { el, form, inputs } = await foreignHost('foreign-delete', 'ab')
    el.insertBefore(document.createTextNode('c'), el.lastChild)
    el.focus()
    el.setSelectionRange(3, 3)
    await selectionSettled()
    userEdit('delete')
    t.equal(el.value, 'ab', 'the delete removed the written text')
    t.equal(inputs.count, 1, 'the delete fires input')
    await twoFrames()
    el.dispatchEvent(undoKey())
    t.equal(el.value, 'abc', 'undo restores the written value')
    form.remove()
})

test('a value nested past the cap sets up, reads back and renders',
    async t => {
        // Both overflowed the render's stack before the nesting cap.
        const initial = '>'.repeat(5000) + ' a'
        const value = '> - '.repeat(1173)
        const el = document.createElement('markdown-area') as MdArea
        el.id = 'nested-past-cap'
        el.textContent = initial
        document.body.appendChild(el)
        await waitFor('#nested-past-cap')
        try {
            t.equal(el.value, initial, 'the default from children reads back')
            el.value = value
            t.equal(el.value, value, 'a set value reads back')
            t.equal(serializeNodes(contentNodes(el)), renderPreview(value),
                'the host holds the render of the value')
        } finally {
            el.remove()
        }
    })

test('a fence in a quote or list item is highlighted in the host',
    async t => {
        const calls:string[] = []
        useHighlighter({
            highlight:(code, lang) => {
                calls.push(code)
                return lang === 'js' ?
                    '<i>' + code.replace(/&/g, '&amp;')
                        .replace(/</g, '&lt;') + '</i>' :
                    null
            }
        })
        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="hl-container-fence"></markdown-area>'
        )
        const el = await waitFor('#hl-container-fence') as MdArea
        try {
            const value = '> ```js\n> a < b\n>\n> c\n> ```\n\n' +
                '- ```js\n  x\n  ```'
            el.value = value
            await nextFrame()

            t.ok(calls.includes('a < b\n\nc'), 'the quoted code, unprefixed')
            t.ok(calls.includes('x'), 'the code in the list item')
            t.equal(el.querySelectorAll('.md-fenced-code i').length, 2,
                'both fences are highlighted')
            t.equal(el.value, value, 'the value is kept')
            t.equal(el.textContent, value, 'the host text is the value')

            el.value = value + '\n- ```js\n  y\n  ```'
            await nextFrame()
            t.equal(el.textContent, el.value, 'an edit keeps the text')
            t.equal(el.querySelectorAll('.md-fenced-code i').length, 3,
                'the new fence is highlighted')
        } finally {
            useHighlighter(null)
            el.remove()
        }
    })

test('a highlighter that changes its code leaves the value intact',
    async t => {
        const value = 'a *b*\n\n```js\nlet x = 1\nlet y = 2\n```\n\nc'
        useHighlighter({
            highlight:code => code.replace(/&/g, '&amp;')
                .replace(/</g, '&lt;').replace(/\n/g, '<br>') + '!'
        })
        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="hl-unfaithful"></markdown-area>'
        )
        const el = await waitFor('#hl-unfaithful') as MdArea
        el.value = value
        await nextFrame()

        t.equal(el.textContent, value, 'the host shows the value')
        t.equal(el.value, value, 'the value reads back')
        t.equal(
            serializeNodes(contentNodes(el)),
            renderPreview(value),
            'the host holds the render'
        )
        t.ok(el.querySelector('.md-em'), 'other blocks keep their styling')

        useHighlighter(null)
        el.remove()
    })

// -- format(): the shortcuts' commands as a method --

test('format() toggles the inline markers', async t => {
    const cases:[FormatCommand, string, number][] = [
        ['bold', 'a **b c** d', 4],
        ['italic', 'a *b c* d', 3],
        ['underline', 'a __b c__ d', 4],
        ['code', 'a `b c` d', 3],
    ]
    for (const [command, wrapped, start] of cases) {
        const el = await scriptEditHost('a b c d', 2, 5)
        t.equal(el.format(command), true, `${command} reports a change`)
        t.equal(el.value, wrapped, `${command} wraps`)
        selectionIs(t, el, start, start + 3, 'covers the wrapped text')

        t.equal(el.format(command), true, `${command} again reports a change`)
        t.equal(el.value, 'a b c d', `${command} again unwraps`)
        selectionIs(t, el, 2, 5, 'still covers the text')
        el.remove()
    }
})

test('format("code") with an empty selection is for the next text',
    async t => {
        const el = await scriptEditHost('one\ntwo', 4, 4)
        t.equal(el.format('code'), true, 'reports a change')
        t.equal(el.value, 'one\ntwo', 'the value is kept')
        document.execCommand('insertText', false, 'x')
        t.equal(el.value, 'one\n`x`two', 'the text is code')
        selectionIs(t, el, 6, 6, 'is a caret before the closing backtick')
        t.equal(el.format('code'), true, 'again reports a change')
        t.equal(el.value, 'one\n`x`two', 'again keeps the code')
        selectionIs(t, el, 7, 7, 'is a caret behind it')
        el.remove()
    })

test('format("code") across lines wraps them in a fenced block', async t => {
    // [value, start, end, result, start, end]
    const cases:[string, number, number, string, number, number][] = [
        // Part of each line: the whole lines are fenced.
        ['a\none\ntwo\nb', 3, 7, 'a\n```\none\ntwo\n```\nb', 6, 13],
        ['one\ntwo', 0, 7, '```\none\ntwo\n```', 4, 11],
        // The line after a selected newline is not selected.
        ['one\ntwo', 0, 4, '```\none\n```\ntwo', 4, 8],
        // The fence is longer than one in the code.
        ['x\n```\ny', 0, 7, '````\nx\n```\ny\n````', 5, 12],
    ]
    for (const [value, start, end, result, from, to] of cases) {
        const el = await scriptEditHost(value, start, end)
        t.equal(el.format('code'), true, 'reports a change')
        t.equal(el.value, result, `fences ${JSON.stringify(value)}`)
        selectionIs(t, el, from, to, 'covers the code')
        el.remove()
    }
})

test('format("code") on a fenced block removes its fences', async t => {
    // [value, start, end, result, start, end]
    const cases:[string, number, number, string, number, number][] = [
        ['a\n```\none\ntwo\n```\nb', 2, 17, 'a\none\ntwo\nb', 2, 9],
        // With the newline after the block.
        ['```js\none\n```\nb', 0, 14, 'one\nb', 0, 4],
        ['~~~\none\n~~~', 0, 11, 'one', 0, 3],
        ['```\n```', 0, 7, '', 0, 0],
        // All the code, which ends in a blank line.
        ['```\na\n\n```', 4, 6, 'a\n', 0, 2],
        ['```\na\n\n```\nb', 4, 6, 'a\n\nb', 0, 2],
        ['```\na\n\n\n```\nb', 4, 7, 'a\n\n\nb', 0, 3],
        // With the newline before the closing fence.
        ['```\na\n\n```\nb', 4, 7, 'a\n\nb', 0, 3],
        // Part of the code, which stays selected.
        ['```\na\nb\nc\n```', 4, 7, 'a\nb\nc', 0, 3],
        ['```\na\nb\nc\n```', 6, 9, 'a\nb\nc', 2, 5],
        // In a list item.
        ['- a\n  ```\n  x\n  ```', 4, 19, '- a\n  x', 4, 7],
    ]
    for (const [value, start, end, result, from, to] of cases) {
        const el = await scriptEditHost(value, start, end)
        t.equal(el.format('code'), true, 'reports a change')
        t.equal(el.value, result, `unfences ${JSON.stringify(value)}`)
        selectionIs(t, el, from, to, 'covers the code')
        el.remove()
    }
})

test('format("code") twice across lines restores the value', async t => {
    const cases:[string, number, number][] = [
        ['a\none\ntwo\nb', 2, 9],
        ['one\ntwo', 0, 4],
        ['one\n\ntwo\n', 0, 9],
        ['x\n```\ny', 0, 7],
    ]
    for (const [value, start, end] of cases) {
        const el = await scriptEditHost(value, start, end)
        el.format('code')
        el.format('code')
        t.equal(el.value, value, `restores ${JSON.stringify(value)}`)
        selectionIs(t, el, start, end, 'is restored')
        el.remove()
    }
})

test('format("code") fences the lines between two fenced blocks',
    async t => {
        const value = '```\na\n```\nx\ny\n```\nb\n```'
        const el = await scriptEditHost(value, 10, 13)
        el.format('code')
        t.equal(el.value,
            '```\na\n```\n```\nx\ny\n```\n```\nb\n```',
            'the fences around them belong to other blocks')
        el.remove()
    })

test('format("code") over an end of a fenced block, or in one it cannot ' +
    'unfence, does nothing', async t => {
    // [value, start, end]
    const cases:[string, number, number][] = [
        // With the opening or the closing fence.
        ['```\na\nb\n```', 0, 5],
        ['```\na\nb\n```', 6, 11],
        // From outside the block to inside it, and back out.
        ['x\n\n```\na\nb\n```', 0, 8],
        ['```\na\nb\n```\nx', 6, 13],
        // In a fence that is never closed.
        ['```\na\nb', 4, 7],
        ['```\na\n\n\n', 6, 8],
        // In containers.
        ['> ```\n> a\n> b\n> c\n> ```', 6, 13],
        ['- ```\n  a\n  b\n  ```', 6, 13],
    ]
    for (const [value, start, end] of cases) {
        const el = await scriptEditHost(value, start, end)
        t.equal(el.format('code'), false,
            `no change to ${JSON.stringify(value)} at ${start}`)
        t.equal(el.value, value, 'the block is kept')
        selectionIs(t, el, start, end, 'is kept')
        el.remove()
    }
})

test('format("code") at a caret in a fenced block is one edit', async t => {
    const value = 'x\n\n```js\none\ntwo\n```\n\ny'
    const el = await scriptEditHost(value, 14, 14)
    const seen:string[] = []
    el.addEventListener('input', () => seen.push(el.value))
    t.deepEqual(el.activeFormats(), ['code'], 'the caret is in the code')

    // Taking markers off applies over the limit.
    el.setAttribute('maxlength', '1')
    t.equal(el.format('code'), true, 'reports a change')
    t.equal(el.value, 'x\n\none\ntwo\n\ny', 'the fences are gone')
    selectionIs(t, el, 8, 8, 'is the same place in the code')
    t.deepEqual(el.activeFormats(), [], 'code is then off')
    t.deepEqual(seen, [el.value], 'one input event')

    el.dispatchEvent(undoKey())
    t.equal(el.value, value, 'one undo gives back the block')
    selectionIs(t, el, 14, 14, 'is the caret from before')
    el.remove()
})

test('format("code") fences a whole unclosed fenced block', async t => {
    const value = '```\na\nb\n'
    const el = await scriptEditHost(value, 0, value.length)
    t.equal(el.format('code'), true, 'reports a change')
    t.equal(el.value, '````\n```\na\nb\n````\n', 'is all code')
    el.remove()
})

test('format("code") across lines follows the rules of a user edit',
    async t => {
        const value = 'one\ntwo'
        const fenced = '```\none\ntwo\n```'
        const el = await scriptEditHost(value, 1, 6)
        const seen:string[] = []
        el.addEventListener('input', () => seen.push(el.value))

        for (const attr of ['disabled', 'readonly']) {
            el.setAttribute(attr, '')
            t.equal(el.format('code'), false, `false while ${attr}`)
            el.removeAttribute(attr)
        }
        el.setAttribute('maxlength', String(fenced.length - 1))
        t.equal(el.format('code'), false, 'fences past the limit are refused')
        t.equal(el.value, value, 'the value is kept')
        t.deepEqual(seen, [], 'no input event')

        el.setAttribute('maxlength', String(fenced.length))
        el.focus()
        el.setSelectionRange(1, 6)
        t.equal(el.format('code'), true, 'fences that fit apply')
        t.deepEqual(seen, [fenced], 'one input, after the change')
        el.dispatchEvent(undoKey())
        t.equal(el.value, value, 'one undo takes back both fences')
        selectionIs(t, el, 1, 6, 'before the command is back')
        el.dispatchEvent(redoKeyY())
        t.equal(el.value, fenced, 'one redo adds them again')

        el.setAttribute('maxlength', '1')
        t.equal(el.format('code'), true, 'unfencing applies over the limit')
        t.equal(el.value, value, 'the fences are gone')
        el.remove()
    })

test('format("link") selects the url placeholder', async t => {
    const el = await scriptEditHost('see docs now', 4, 8)
    t.equal(el.format('link'), true, 'reports a change')
    t.equal(el.value, 'see [docs](url) now', 'the selection is the text')
    selectionIs(t, el, 11, 14, 'is the url')
    el.remove()
})

test('format("link") on a link takes it off', async t => {
    // [value, start, end, result, start, end]
    const cases:[string, number, number, string, number, number][] = [
        ['see [docs](url) now', 6, 8, 'see docs now', 4, 8],
        ['see [docs](url) now', 7, 7, 'see docs now', 6, 6],
        ['see [docs](url) now', 12, 12, 'see docs now', 8, 8],
    ]
    for (const [value, start, end, result, from, to] of cases) {
        const el = await scriptEditHost(value, start, end)
        // Shorter than the result: an unwrap applies over the limit.
        el.setAttribute('maxlength', '1')
        t.deepEqual(el.activeFormats(), ['link'], 'link is listed')
        const seen:string[] = []
        el.addEventListener('input', () => seen.push(el.value))

        t.equal(el.format('link'), true, 'reports a change')
        t.equal(el.value, result, `unwraps at ${start}..${end}`)
        selectionIs(t, el, from, to, 'is in the text')
        t.deepEqual(el.activeFormats(), [], 'link is not listed after it')
        t.deepEqual(seen, [result], 'one input, after the change')

        el.dispatchEvent(undoKey())
        t.equal(el.value, value, 'one undo gives back the link')
        selectionIs(t, el, start, end, 'before the command is back')
        el.dispatchEvent(redoKeyY())
        t.equal(el.value, result, 'one redo takes it off again')
        el.remove()
    }
})

test('format() is one undo step and one input event', async t => {
    const commands:FormatCommand[] = [
        'bold', 'italic', 'underline', 'code', 'link',
    ]
    for (const command of commands) {
        const el = await scriptEditHost('abc', 1, 1)
        document.execCommand('insertText', false, 'X')
        el.setSelectionRange(1, 3)
        const seen:string[] = []
        el.addEventListener('input', () => seen.push(el.value))

        el.format(command)
        const formatted = el.value
        t.deepEqual(seen, [formatted],
            `${command} fires one input, after the change`)

        el.dispatchEvent(undoKey())
        t.equal(el.value, 'aXbc', `one undo takes back ${command} alone`)
        selectionIs(t, el, 1, 3, 'before the command is back')
        el.dispatchEvent(redoKeyY())
        t.equal(el.value, formatted, `one redo applies ${command} again`)
        el.remove()
    }
})

test('format() does nothing on a locked host', async t => {
    for (const attr of ['disabled', 'readonly']) {
        const el = await scriptEditHost('abc', 0, 3)
        let inputs = 0
        el.addEventListener('input', () => inputs++)
        el.setAttribute(attr, '')

        t.equal(el.format('bold'), false, `false while ${attr}`)
        t.equal(el.value, 'abc', 'the value is kept')
        t.equal(inputs, 0, 'no input event')

        el.removeAttribute(attr)
        el.focus()
        el.dispatchEvent(undoKey())
        t.equal(el.value, 'abc', 'no undo step was added')
        el.remove()
    }
})

test('format() throws a TypeError for an unknown command', async t => {
    const el = await scriptEditHost('abc', 0, 3)
    const format = el.format as (command?:unknown) => boolean
    const thrown = (command:unknown) => {
        try {
            format(command)
        } catch (error) {
            return error instanceof TypeError
        }
        return false
    }
    for (const command of ['blink', '', 'Bold', 'constructor', undefined]) {
        t.ok(thrown(command), `${JSON.stringify(command)} throws`)
    }
    el.setAttribute('readonly', '')
    t.ok(thrown('blink'), 'it throws on a locked host too')
    t.equal(el.value, 'abc', 'the value is kept')
    el.remove()
})

test('format() refuses a wrap over maxlength, not an unwrap', async t => {
    const el = await scriptEditHost('abc', 0, 3)
    let inputs = 0
    el.addEventListener('input', () => inputs++)
    el.setAttribute('maxlength', '6')

    t.equal(el.format('bold'), false, 'a wrap past the limit is refused')
    t.equal(el.value, 'abc', 'the value is kept')
    selectionIs(t, el, 0, 3, 'is kept')
    t.equal(inputs, 0, 'no input event')

    t.equal(el.format('italic'), true, 'a wrap that fits applies')
    t.equal(el.value, '*abc*', 'the wrapped value')

    el.setAttribute('maxlength', '1')
    t.equal(el.format('italic'), true, 'an unwrap over the limit applies')
    t.equal(el.value, 'abc', 'the unwrapped value')
    el.remove()
})

test('a shortcut and format() split a run the same way', async t => {
    const mod = isMac() ? { metaKey:true } : { ctrlKey:true }
    const cases:[string, FormatCommand, string][] = [
        ['b', 'bold', '**'],
        ['i', 'italic', '*'],
        ['u', 'underline', '__'],
    ]
    for (const [key, command, m] of cases) {
        const at = m.length + 5
        const presses = [
            (el:MdArea) => pressKey(el, key, mod),
            (el:MdArea) => el.format(command),
        ]
        for (const press of presses) {
            const el = await scriptEditHost(
                `${m}bold text here${m}`, at, at + 4)
            press(el)
            t.equal(el.value, `${m}bold${m} text ${m}here${m}`,
                `${command} takes the format off the selected text`)
            selectionIs(t, el, at + m.length, at + m.length + 4,
                'covers the same text')
            el.remove()
        }
    }
})

test('taking a format off part of a run is one edit', async t => {
    const value = '**bold text here**'
    const el = await scriptEditHost(value, 7, 11)
    const seen:string[] = []
    el.addEventListener('input', () => seen.push(el.value))
    t.equal(el.format('bold'), true, 'reports a change')
    t.deepEqual(seen, ['**bold** text **here**'], 'one input event')

    el.dispatchEvent(undoKey())
    t.equal(el.value, value, 'one undo gives back the value')
    selectionIs(t, el, 7, 11, 'is back')
    el.remove()
})

/** `format()` and the shortcut, as two ways to press Bold. */
const BOLD:[string, (el:MdArea) => void][] = [
    ['format()', el => { el.format('bold') }],
    ['shortcut', el => { el.dispatchEvent(formatKey('b')) }],
]

test('a step out of a run only moves the caret', async t => {
    for (const [name, bold] of BOLD) {
        const el = await scriptEditHost('one ', 4, 4)
        document.execCommand('insertText', false, '**two**')
        el.setSelectionRange(9, 9)
        await selectionSettled()
        const log = formatLog(el)

        bold(el)
        t.equal(el.value, 'one **two**', `${name}: the value is kept`)
        selectionIs(t, el, 11, 11, 'is a caret behind the run')
        t.deepEqual(log, ['[] one **two** @11'],
            `${name}: a formatchange and no input event`)

        el.dispatchEvent(undoKey())
        t.equal(el.value, 'one ', `${name}: undo takes back the typing`)
        el.remove()
    }
})

test('a step out reports a change and takes focus', async t => {
    const el = await scriptEditHost('**two**', 5, 5)
    const changes:string[] = []
    el.addEventListener('change', () => changes.push(el.value))
    await withoutFocus(async () => {
        t.equal(el.format('bold'), true, 'reports a change')
        t.ok(document.activeElement === el, 'the host has focus')
        selectionIs(t, el, 7, 7, 'is behind the run')
        await selectionSettled()
        selectionIs(t, el, 7, 7, 'stays there')
    })
    el.blur()
    t.deepEqual(changes, [], 'no change event, as the value is the same')
    el.remove()
})

test('text typed after a step out is outside the run', async t => {
    for (const [name, bold] of BOLD) {
        const el = await scriptEditHost('**two**', 5, 5)
        bold(el)
        await selectionSettled()
        userEdit('insertText', false, 'x')
        t.equal(el.value, '**two**x', name)
        t.deepEqual(el.activeFormats(), [], `${name}: it is plain`)
        el.dispatchEvent(undoKey())
        t.equal(el.value, '**two**', `${name}: undo takes back the text`)
        selectionIs(t, el, 7, 7, 'is behind the run')
        el.remove()
    }
})

test('a command at a caret in a run is one edit', async t => {
    const cases:[string, number, string, number][] = [
        // A step out that moves the space
        ['**world **', 8, '**world** ', 10],
        // The run loses its markers
        ['a **b c** d', 6, 'a b c d', 4],
    ]
    for (const [value, at, expected, caret] of cases) {
        for (const [name, bold] of BOLD) {
            const el = await scriptEditHost(value, at, at)
            // Neither makes the value longer.
            el.setAttribute('maxlength', '1')
            await selectionSettled()
            t.deepEqual(el.activeFormats(), ['bold'], 'it is bold')
            const seen:string[] = []
            el.addEventListener('input', () => seen.push(el.value))

            bold(el)
            t.deepEqual(seen, [expected], `${name}: one input event`)
            selectionIs(t, el, caret, caret, 'keeps its place')
            t.deepEqual(el.activeFormats(), [], `${name}: no longer bold`)

            el.dispatchEvent(undoKey())
            t.equal(el.value, value, `${name}: undo gives back the value`)
            selectionIs(t, el, at, at, 'is back')
            el.dispatchEvent(undoKey())
            t.equal(el.value, value, `${name}: it was one step`)
            el.remove()
        }
    }
})

test('maxlength refuses the markers of a split, not a removal', async t => {
    const value = '**bold text here**'
    const el = await scriptEditHost(value, 7, 11)
    el.setAttribute('maxlength', String(value.length))
    t.equal(el.format('bold'), false, 'a split past the limit is refused')
    t.equal(el.value, value, 'the value is kept')
    selectionIs(t, el, 7, 11, 'is kept')

    el.setAttribute('maxlength', '1')
    el.setSelectionRange(2, 16)
    t.equal(el.format('bold'), true, 'a removal applies over the limit')
    t.equal(el.value, 'bold text here', 'the markers are gone')
    el.remove()
})

test('format() from a button acts on the selection and takes focus',
    async t => {
        const el = await scriptEditHost('one two', 4, 7)
        const button = document.createElement('button')
        document.body.appendChild(button)
        const changes:string[] = []
        el.addEventListener('change', () => changes.push(el.value))

        button.focus()
        t.ok(document.activeElement === button, 'the button has focus')
        t.equal(el.format('bold'), true, 'reports a change')
        t.equal(el.value, 'one **two**', 'the selection is wrapped')
        t.ok(document.activeElement === el, 'the host has focus')
        selectionIs(t, el, 6, 9, 'covers the wrapped text')

        button.focus()
        t.deepEqual(changes, ['one **two**'],
            'leaving the host fires change, as after a shortcut')

        el.setAttribute('maxlength', '1')
        t.equal(el.format('underline'), false, 'a refused wrap')
        t.ok(document.activeElement === button, 'does not take focus')

        el.removeAttribute('maxlength')
        el.format('bold')
        el.dispatchEvent(undoKey())
        t.equal(el.value, 'one **two**', 'undo takes back one command')
        selectionIs(t, el, 6, 9, 'is back after undo')
        el.remove()
        button.remove()
    })

test('format() does nothing during a composition', async t => {
    const el = await composingHost('format-composing')
    compose(el, 'start')
    userEdit('insertText', false, 'x')
    t.equal(el.format('bold'), false, 'false while composing')
    t.equal(el.value, 'x', 'the composed text is kept')
    compose(el, 'end')
    t.equal(el.format('bold'), true, 'it works after the composition')
    el.remove()
})

test('format() takes a page write made just before it', async t => {
    const el = await scriptEditHost('abc', 0, 3)
    el.textContent = 'page'
    el.setSelectionRange(0, 4)
    el.textContent = 'write'
    el.format('heading')
    t.equal(el.value, '### write', 'the command acts on the write')
    el.dispatchEvent(undoKey())
    t.equal(el.value, 'write', 'undo takes back only the format')
    el.remove()
})

test('a shortcut and its command do the same', async t => {
    const shortcuts:[string, FormatCommand][] = [
        ['b', 'bold'],
        ['i', 'italic'],
        ['u', 'underline'],
        ['k', 'link'],
    ]
    const cases:[string, number, number][] = [
        ['one two', 4, 7],
        ['one two', 3, 3],
        ['', 0, 0],
        ['**one**', 2, 5],
        ['*one*', 1, 4],
        ['__one__', 2, 5],
        ['one\ntwo', 1, 5],
        ['[one](url)', 2, 3],
        ['[one](url)', 2, 2],
        ['[one](url)', 7, 7],
        // Inside a run
        ['**one two**', 6, 9],
        ['*one two*', 1, 4],
        ['__one two__', 6, 9],
        // A caret in a run, at its end and behind a space there
        ['**one two**', 5, 5],
        ['*one two*', 4, 4],
        ['__one two__', 5, 5],
        ['**one**', 5, 5],
        ['*one*', 4, 4],
        ['__one__', 5, 5],
        ['**one **', 6, 6],
        ['*one *', 5, 5],
        ['__one __', 6, 6],
        // A wrap passes the maxlength below.
        ['one two three', 0, 13],
    ]
    const mod = isMac() ? { metaKey:true } : { ctrlKey:true }

    for (const [key, command] of shortcuts) {
        for (const [value, start, end] of cases) {
            const run = async (apply:(el:MdArea) => void) => {
                const el = await scriptEditHost(value, start, end)
                el.setAttribute('maxlength', '14')
                let inputs = 0
                el.addEventListener('input', () => inputs++)
                const states:unknown[] = []
                const note = () => states.push(
                    [el.value, el.selectionStart, el.selectionEnd, inputs])
                apply(el)
                note()
                for (const press of [undoKey, undoKey, redoKeyY, redoKeyY]) {
                    el.dispatchEvent(press())
                    note()
                }
                el.remove()
                return states
            }
            t.deepEqual(
                await run(el => { el.format(command) }),
                await run(el => pressKey(el, key, mod)),
                `${command} on ${JSON.stringify(value)} ${start}..${end}`
            )
        }
    }
})

test('a host whose setup threw has no format()', async t => {
    const reports = catchReports()
    const faulty = setupFaultHighlighter()
    const el = document.createElement('markdown-area') as MdArea
    el.id = 'failed-setup-format'
    try {
        useHighlighter(faulty)
        document.body.appendChild(el)
        t.ok(reports.errors.length > 0, 'the setup threw')
        t.ok(!('format' in el), 'format is removed')

        faulty.armed = false
        useHighlighter(null)
        await nextFrame()
        t.equal(typeof el.format, 'function', 'a later setup defines it')
    } finally {
        reports.restore()
        useHighlighter(null)
        el.remove()
    }
})

test('format() keeps the result selected on a host without focus',
    async t => {
        const hidden = await scriptEditHost('one two', 4, 7)
        hidden.blur()
        hidden.style.display = 'none'
        const removed = await scriptEditHost('one two', 4, 7)
        removed.remove()
        await nextTask()

        for (const el of [hidden, removed]) {
            el.format('bold')
            t.equal(el.value, 'one **two**', 'wrapped')
            selectionIs(t, el, 6, 9, 'covers the wrapped text')
            el.format('bold')
            t.equal(el.value, 'one two', 'the same command unwraps')
        }
        hidden.remove()
    })

// -- Pending formats --

/** The plain text `ab` with the caret in the middle, all settled. */
async function pendingHost ():Promise<MdArea> {
    const el = await scriptEditHost('ab', 1, 1)
    await selectionSettled()
    return el
}

test('a command at a bare caret makes its format pending', async t => {
    const commands:FormatCommand[] = ['bold', 'italic', 'underline', 'code']
    for (const command of commands) {
        const el = await scriptEditHost('', 0, 0)
        document.execCommand('insertText', false, 'ab')
        el.setSelectionRange(1, 1)
        await selectionSettled()
        const inputs = countInputs(el)

        t.equal(el.format(command), true, `${command} reports a change`)
        t.equal(el.value, 'ab', 'the value is kept')
        t.equal(inputs(), 0, 'no input event')
        selectionIs(t, el, 1, 1, 'is kept')
        t.deepEqual(el.activeFormats(), [command], 'it is listed')

        el.dispatchEvent(undoKey())
        t.equal(el.value, '', 'it added no undo step')
        el.remove()
    }
})

test('a command that makes a format pending takes focus', async t => {
    const el = await pendingHost()
    await withoutFocus(async () => {
        t.equal(el.format('bold'), true, 'reports a change')
        t.ok(document.activeElement === el, 'the host has focus')
        await selectionSettled()
        t.deepEqual(el.activeFormats(), ['bold'], 'it is still listed')
    })
    el.remove()
})

test('the same command again drops the pending format', async t => {
    for (const [name, bold] of BOLD) {
        const el = await pendingHost()
        bold(el)
        t.deepEqual(el.activeFormats(), ['bold'], `${name}: pending`)
        bold(el)
        t.deepEqual(el.activeFormats(), [], `${name}: dropped`)
        t.equal(el.format('bold'), true, `${name}: pending again`)
        t.equal(el.format('bold'), true, 'dropping it reports a change')
        userEdit('insertText', false, 'x')
        t.equal(el.value, 'axb', `${name}: typed text is plain`)
        el.remove()
    }
})

test('inserted text takes a pending format up in one step', async t => {
    const ways:[string, () => void][] = [
        ['typing', () => { userEdit('insertText', false, 'x') }],
        ['script', () => { document.execCommand('insertText', false, 'x') }],
    ]
    for (const [name, insert] of ways) {
        const el = await scriptEditHost('', 0, 0)
        // Typed text right before must not join the step.
        typeChars('ab')
        el.setSelectionRange(1, 1)
        await selectionSettled()
        el.format('bold')
        await selectionSettled()
        const seen:string[] = []
        el.addEventListener('input', () => seen.push(el.value))

        insert()
        t.deepEqual(seen, ['a**x**b'], `${name}: one input event`)
        selectionIs(t, el, 4, 4, 'is after the text')
        t.deepEqual(el.activeFormats(), ['bold'], `${name}: still bold`)
        await selectionSettled()
        await nextFrame()
        selectionIs(t, el, 4, 4, 'stays there')

        el.dispatchEvent(undoKey())
        t.equal(el.value, 'ab', `${name}: undo gives back the value`)
        selectionIs(t, el, 1, 1, 'is back')
        t.deepEqual(el.activeFormats(), [], `${name}: nothing is pending`)
        await selectionSettled()
        userEdit('insertText', false, 'y')
        t.equal(el.value, 'ayb', `${name}: text after the undo is plain`)
        el.dispatchEvent(undoKey())
        el.dispatchEvent(undoKey())
        t.equal(el.value, '', `${name}: the typing before is its own step`)
        el.remove()
    }
})

test('text typed after a pending format stays in its run', async t => {
    for (const pause of [false, true]) {
        const el = await scriptEditHost('', 0, 0)
        await selectionSettled()
        el.format('bold')
        for (const char of 'a b') {
            userEdit('insertText', false, char)
            if (pause) await selectionSettled()
        }
        t.equal(el.value, '**a b**', 'one run')
        selectionIs(t, el, 5, 5, 'is before the closing marker')
        el.remove()
    }
})

test('after a pending format is typed, the command steps out', async t => {
    const el = await scriptEditHost('', 0, 0)
    await selectionSettled()
    el.format('bold')
    userEdit('insertText', false, 'a')
    await selectionSettled()
    el.format('bold')
    await selectionSettled()
    t.deepEqual(el.activeFormats(), [], 'bold is not listed')
    userEdit('insertText', false, 'b')
    t.equal(el.value, '**a**b', 'the next text is plain')
    el.remove()
})

test('two commands called without focus are both pending', async t => {
    const el = await pendingHost()
    const other = document.createElement('input')
    document.body.appendChild(other)
    for (const command of ['bold', 'italic'] as const) {
        other.focus()
        await selectionSettled()
        t.equal(el.format(command), true, `${command} reports a change`)
        await selectionSettled()
    }
    t.deepEqual(el.activeFormats(), ['bold', 'italic'], 'both are listed')
    userEdit('insertText', false, 'x')
    t.equal(el.value, 'a***x***b', 'the text has both')
    t.deepEqual(el.activeFormats(), ['bold', 'italic'], 'both are active')
    other.remove()
    el.remove()
})

test('a pending format stays while another control has focus', async t => {
    // At offset 0 too, where Chromium puts the caret on focus
    for (const at of [0, 1]) {
        const el = await scriptEditHost('ab', at, at)
        await selectionSettled()
        el.format('italic')
        await withoutFocus(async () => {
            await selectionSettled()
            t.deepEqual(el.activeFormats(), ['italic'], 'it is listed')
            el.focus()
            await selectionSettled()
            t.deepEqual(el.activeFormats(), ['italic'], 'and with focus')
            userEdit('insertText', false, 'x')
        })
        t.equal(el.value, 'ab'.slice(0, at) + '*x*' + 'ab'.slice(at),
            'typed text takes it up')
        el.remove()
    }
})

test('each other change drops the pending formats', async t => {
    const drops:[string, (el:MdArea) => void][] = [
        ['setSelectionRange()', el => el.setSelectionRange(2, 2)],
        ['a selection', el => el.setSelectionRange(1, 2)],
        ['select()', el => el.select()],
        ['a caret the user moves', el => userCaret(el, 2)],
        ['a deletion', () => { userEdit('delete') }],
        ['a script deletion', () => { document.execCommand('delete') }],
        ['a line break', () => { userEdit('insertLineBreak') }],
        ['undo', el => { el.dispatchEvent(undoKey()) }],
        ['redo', el => { el.dispatchEvent(redoKeyY()) }],
        ['a write to value', el => { el.value = 'cd' }],
        ['the same value', el => { el.value = 'ab' }],
        ['setRangeText()', el => el.setRangeText('x', 2, 2)],
        ['a page write', el => { el.textContent = 'cd' }],
        ['disabled', el => { el.toggleAttribute('disabled', true) }],
        ['readonly', el => { el.toggleAttribute('readonly', true) }],
        ['link', el => { el.format('link') }],
        ['a line command', el => { el.format('heading') }],
    ]
    for (const [name, drop] of drops) {
        const el = await scriptEditHost('', 0, 0)
        for (const text of ['a', 'b', 'c']) {
            document.execCommand('insertText', false, text)
        }
        // `ab`, with a step to undo and one to redo
        el.dispatchEvent(undoKey())
        el.setSelectionRange(1, 1)
        await selectionSettled()
        el.format('bold')
        el.format('code')
        await selectionSettled()
        t.deepEqual(el.activeFormats(), ['bold', 'code'],
            `${name}: pending before`)

        drop(el)
        const isLate = name === 'a caret the user moves'
        for (const settled of isLate ? [true] : [false, true]) {
            if (settled) await selectionSettled()
            const formats = el.activeFormats()
            t.ok(!formats.includes('bold') && !formats.includes('code'),
                `${name} drops both`)
        }

        // Back to the caret where they were pending
        el.removeAttribute('disabled')
        el.removeAttribute('readonly')
        el.focus()
        el.setSelectionRange(1, 1)
        await selectionSettled()
        t.deepEqual(el.activeFormats().filter(it => it !== 'heading'), [],
            `${name}: they do not come back`)
        userEdit('insertText', false, 'x')
        t.ok(el.value.includes('x') && !/[*`]/.test(el.value),
            `${name}: typed text is plain`)
        el.remove()
    }
})

test('an Enter that edits a list drops a pending format', async t => {
    const el = await scriptEditHost('- a', 3, 3)
    await selectionSettled()
    el.format('bold')
    el.dispatchEvent(enterKey())
    t.deepEqual(el.activeFormats(), ['unordered-list'], 'not listed')
    await selectionSettled()
    userEdit('insertText', false, 'x')
    t.equal(el.value, '- a\n- x', 'the new item is plain')
    el.remove()
})

test('a form reset drops a pending format', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<form id="pending-form">' +
            '<markdown-area id="pending-reset" name="r">ab</markdown-area>' +
        '</form>'
    )
    const el = await waitFor('#pending-reset') as MdArea
    el.focus()
    el.setSelectionRange(1, 1)
    await selectionSettled()
    el.format('bold')
    const form = document.getElementById('pending-form') as HTMLFormElement
    form.reset()
    t.deepEqual(el.activeFormats(), [], 'not listed')
    await selectionSettled()
    userEdit('insertText', false, 'x')
    t.equal(el.value.length, 3, 'typed text is plain')
    form.remove()
})

test('a change that leaves the caret alone drops a pending format',
    async t => {
        type Restorable = MdArea&{
            formStateRestoreCallback(state:string, mode:string):void;
        }
        const drops:[string, string, number, (el:MdArea) => void][] = [
            ['a line command', '# Title', 0, el => { el.format('heading') }],
            ['a restore of the form state', 'ab', 1, el => {
                (el as Restorable).formStateRestoreCallback('ab', 'restore')
            }],
            ['an Enter with no room', '- a', 3, el => {
                el.setAttribute('maxlength', '3')
                el.dispatchEvent(enterKey())
            }],
        ]
        for (const [name, value, at, drop] of drops) {
            const el = await scriptEditHost(value, at, at)
            await selectionSettled()
            el.format('bold')
            const log = formatLog(el)
            drop(el)
            selectionIs(t, el, at, at, 'is where it was')
            t.ok(!el.activeFormats().includes('bold'), `${name}: dropped`)
            t.equal(log.filter(it => it !== 'input').length, 1,
                `${name}: one formatchange`)
            el.remove()
        }

        const el = await pendingHost()
        el.format('bold')
        await withoutFocus(async () => {
            el.textContent = 'cd'
            await selectionSettled()
            t.deepEqual(el.activeFormats(), [],
                'a page write without focus: dropped')
        })
        el.remove()
    })

test('a refused command keeps a pending format', async t => {
    const el = await pendingHost()
    el.format('bold')
    el.setAttribute('maxlength', '2')
    t.equal(el.format('heading'), false, 'it does not fit')
    t.deepEqual(el.activeFormats(), ['bold'], 'the pending one is listed')
    el.remove()
})

test('each shortcut sets and drops a pending format', async t => {
    const cases:[string, FormatCommand, string][] = [
        ['b', 'bold', '**'],
        ['i', 'italic', '*'],
        ['u', 'underline', '__'],
    ]
    for (const [letter, command, m] of cases) {
        const el = await scriptEditHost('a ', 2, 2)
        await selectionSettled()
        el.dispatchEvent(formatKey(letter))
        t.equal(el.value, 'a ', 'the value is kept')
        t.deepEqual(el.activeFormats(), [command], `${command} is set`)
        el.dispatchEvent(formatKey(letter))
        t.deepEqual(el.activeFormats(), [], `${command} is dropped`)
        el.dispatchEvent(formatKey(letter))
        userEdit('insertText', false, 'x')
        t.equal(el.value, `a ${m}x${m}`, 'typed text takes it up')
        el.remove()
    }
})

test('no format gets pending where format() does nothing', async t => {
    for (const lock of ['disabled', 'readonly', 'composition']) {
        const el = await pendingHost()
        if (lock === 'composition') compose(el, 'start')
        else el.setAttribute(lock, '')
        const log = formatLog(el)
        t.equal(el.format('bold'), false, `${lock}: false`)
        t.deepEqual(el.activeFormats(), [], `${lock}: nothing is listed`)
        t.deepEqual(log, [], `${lock}: no event`)
        el.remove()
    }
})

test('formatchange fires when a pending format is set or dropped',
    async t => {
        const el = await pendingHost()
        const log = formatLog(el)
        el.format('bold')
        t.deepEqual(log, ['[bold] ab @1'], 'set')
        el.format('bold')
        t.deepEqual(log.slice(1), ['[] ab @1'], 'dropped by the command')

        el.format('bold')
        await selectionSettled()
        log.length = 0
        userEdit('insertText', false, 'x')
        await selectionSettled()
        await nextFrame()
        t.deepEqual(log, ['input'], 'none when typed text takes it up')

        el.setSelectionRange(0, 0)
        log.length = 0
        el.format('italic')
        el.setSelectionRange(1, 1)
        await selectionSettled()
        t.deepEqual(log, ['[italic] a**x**b @0', '[] a**x**b @1'],
            'dropped by a caret move')

        log.length = 0
        el.format('code')
        el.setAttribute('readonly', '')
        t.deepEqual(log, ['[code] a**x**b @1', '[] a**x**b @1'],
            'dropped by readonly')
        el.removeAttribute('readonly')
        el.focus()

        el.setSelectionRange(0, 0)
        el.format('code')
        log.length = 0
        userEdit('insertLineBreak')
        await selectionSettled()
        t.deepEqual(log, ['input', '[] \na**x**b @1'],
            'dropped by an edit, after its input')
        el.remove()
    })

test('formatchange fires for a pending format an edit cannot take up',
    async t => {
        const el = await pendingHost()
        el.setAttribute('maxlength', '2')
        el.format('bold')
        const log = formatLog(el)
        userEdit('insertText', false, 'x')
        t.equal(el.value, 'ab', 'the text does not fit')
        t.deepEqual(log, ['[] ab @1'], 'dropped, with no input')
        el.remove()
    })

/**
 * An edit as the browser makes it for a paste or a drop, with the events
 * it fires. A drop puts the caret at `at` first, and leaves its text
 * selected.
 */
function browserInsert (
    el:MdArea,
    inputType:'insertFromPaste'|'insertFromDrop',
    text:string,
    at?:number,
):void {
    if (at !== undefined) userCaret(el, at)
    el.dispatchEvent(new InputEvent('beforeinput',
        { inputType, bubbles:true, cancelable:true }))
    const range = document.getSelection()!.getRangeAt(0)
    range.deleteContents()
    range.insertNode(document.createTextNode(text))
    if (inputType === 'insertFromPaste') range.collapse(false)
    el.dispatchEvent(new InputEvent('input', { inputType, bubbles:true }))
}

test('a composition takes a pending format up when it ends', async t => {
    const ends:[string, (el:MdArea) => void][] = [
        ['its end', el => compose(el, 'end')],
        ['a blur', el => el.blur()],
        ['disabled', el => { el.toggleAttribute('disabled', true) }],
        ['readonly', el => { el.toggleAttribute('readonly', true) }],
    ]
    for (const [name, end] of ends) {
        const el = await pendingHost()
        el.format('bold')
        await selectionSettled()
        const log = formatLog(el)

        compose(el, 'start')
        userEdit('insertText', false, 'n')
        await selectionSettled()
        userEdit('insertText', false, 'i')
        await twoFrames()
        t.equal(el.value, 'anib', `${name}: no markers while it runs`)
        t.deepEqual(el.activeFormats(), ['bold'], 'bold is still listed')
        t.deepEqual(log, ['input', 'input'], 'and no formatchange')

        end(el)
        t.equal(el.value, 'a**ni**b', `${name}: the text has markers`)
        t.deepEqual(log.slice(2), ['input'], `${name}: one more input`)
        selectionIs(t, el, 5, 5, 'is before the closing marker')
        await selectionSettled()
        await twoFrames()
        t.equal(serializeNodes(contentNodes(el)), renderPreview(el.value),
            `${name}: rendered`)
        t.deepEqual(log.slice(3), [], `${name}: nothing more`)

        el.removeAttribute('disabled')
        el.removeAttribute('readonly')
        el.focus()
        selectionIs(t, el, 5, 5, 'is there with focus too')
        el.dispatchEvent(undoKey())
        t.equal(el.value, 'ab', `${name}: one undo step`)
        selectionIs(t, el, 1, 1, 'is back')
        t.deepEqual(el.activeFormats(), [], `${name}: nothing pending`)
        el.remove()
    }
})

test('a composition that takes no pending format up', async t => {
    const cases:[string, string, FormatCommand[], (el:MdArea) => void][] = [
        ['only whitespace', 'a\u3000b', ['bold'], () => {
            userEdit('insertText', false, '\u3000')
        }],
        ['cancelled', 'ab', ['bold'], () => {
            userEdit('insertText', false, 'n')
            userEdit('delete')
        }],
        ['no edit', 'ab', ['bold'], () => {}],
        ['a caret moved by script', 'axb', [], el => {
            el.setSelectionRange(0, 0)
            el.setSelectionRange(1, 1)
            userEdit('insertText', false, 'x')
        }],
        ['ended with the caret elsewhere', 'ab', [], el => {
            userCaret(el, 2)
        }],
        ['no room for the markers', 'axb', [], el => {
            el.setAttribute('maxlength', '4')
            userEdit('insertText', false, 'x')
        }],
        ['no room for the text', 'ab', [], el => {
            el.setAttribute('maxlength', '2')
            userEdit('insertText', false, 'x')
        }],
    ]
    for (const [name, value, formats, edit] of cases) {
        const el = await pendingHost()
        el.format('bold')
        await selectionSettled()
        compose(el, 'start')
        edit(el)
        await selectionSettled()
        compose(el, 'end')
        t.equal(el.value, value, `${name}: the text is plain`)
        t.deepEqual(el.activeFormats(), formats, `${name}: listed`)
        await selectionSettled()
        t.deepEqual(el.activeFormats(), formats, `${name}: and later`)
        el.remove()
    }
})

test('a paste and a drop take a pending format up', async t => {
    for (const [inputType, at, value, caret] of [
        ['insertFromPaste', undefined, 'a**x y**b', 6],
        ['insertFromDrop', 2, 'ab**x y**', 7],
        ['insertFromDrop', 1, 'a**x y**b', 6],
    ] as const) {
        const el = await pendingHost()
        el.format('bold')
        await selectionSettled()
        const inputs = countInputs(el)

        browserInsert(el, inputType, 'x y', at)
        t.equal(el.value, value, `${inputType}: the text has markers`)
        t.equal(inputs(), 1, 'one input event')
        selectionIs(t, el, caret, caret, 'is after the text')
        t.deepEqual(el.activeFormats(), ['bold'], 'it is bold')

        await selectionSettled()
        el.dispatchEvent(undoKey())
        t.equal(el.value, 'ab', `${inputType}: one undo step`)
        selectionIs(t, el, at ?? 1, at ?? 1, 'is where the text went in')
        el.remove()
    }
})

test('a drop that a page cancels ends a pending format', async t => {
    const el = await pendingHost()
    el.format('bold')
    userCaret(el, 2)
    el.dispatchEvent(new InputEvent('beforeinput',
        { inputType:'insertFromDrop', bubbles:true, cancelable:true }))
    await selectionSettled()
    t.deepEqual(el.activeFormats(), [], 'the caret has moved')
    userEdit('insertText', false, 'x')
    t.equal(el.value, 'abx', 'typed text is plain')
    el.remove()
})

test('pasted text of several lines ends a pending format', async t => {
    const el = await pendingHost()
    el.format('bold')
    const log = formatLog(el)
    browserInsert(el, 'insertFromPaste', 'x\ny')
    t.equal(el.value, 'ax\nyb', 'the text is plain')
    t.deepEqual(el.activeFormats(), [], 'bold is not listed')
    t.deepEqual(log, ['input', '[] ax\nyb @4'], 'one formatchange')
    el.remove()
})

test('typed whitespace leaves a format pending', async t => {
    for (const pause of [false, true]) {
        const el = await pendingHost()
        el.format('bold')
        await selectionSettled()
        const log = formatLog(el)
        for (const char of '  ') {
            userEdit('insertText', false, char)
            if (pause) await selectionSettled()
            t.deepEqual(el.activeFormats(), ['bold'], 'bold is listed')
        }
        await selectionSettled()
        await nextFrame()
        t.deepEqual(log, ['input', 'input'], 'no formatchange')
        userEdit('insertText', false, 'x')
        t.equal(el.value, 'a  **x**b', 'the word takes it up')

        await selectionSettled()
        el.dispatchEvent(undoKey())
        t.equal(el.value, 'a  b', 'in a step of its own')
        t.deepEqual(el.activeFormats(), [], 'which undo does not keep')
        el.remove()
    }
})

test('dropped whitespace leaves a format pending', async t => {
    const el = await pendingHost()
    el.format('bold')
    browserInsert(el, 'insertFromDrop', ' ', 2)
    t.equal(el.value, 'ab ', 'it is plain')
    selectionIs(t, el, 3, 3, 'is after it')
    t.deepEqual(el.activeFormats(), ['bold'], 'bold is listed')
    el.remove()
})

test('maxlength leaves out the markers of a pending format first',
    async t => {
        const cases:[string, string, string][] = [
            ['3', 'x', 'axb'],
            ['6', 'x', 'axb'],
            ['7', 'x', 'a**x**b'],
            ['2', 'x', 'ab'],
            ['2', ' ', 'ab'],
        ]
        for (const [max, text, value] of cases) {
            const el = await pendingHost()
            el.setAttribute('maxlength', max)
            el.format('bold')
            const inputs = countInputs(el)
            userEdit('insertText', false, text)
            t.equal(el.value, value, `maxlength ${max}`)
            t.equal(inputs(), value === 'ab' ? 0 : 1, 'input events')
            t.deepEqual(el.activeFormats(),
                value.includes('*') ? ['bold'] : [], 'listed')
            el.remove()
        }
    })

// -- activeFormats() --

test('activeFormats() answers for the selection of a focused host',
    async t => {
        const el = await scriptEditHost('> **bold** and *it*', 5, 5)
        t.deepEqual(el.activeFormats(), ['bold', 'quote'], 'in the bold')
        el.setSelectionRange(15, 19)
        t.deepEqual(el.activeFormats(), ['italic', 'quote'],
            'the italic selected')
        el.setSelectionRange(0, 19)
        t.deepEqual(el.activeFormats(), ['quote'], 'all of it')
        el.remove()
    })

test('activeFormats() answers for the selection an unfocused host keeps',
    async t => {
        const el = await scriptEditHost('plain **bold**', 9, 9)
        const other = document.createElement('input')
        document.body.appendChild(other)
        other.focus()
        t.equal(document.activeElement, other, 'another control has focus')
        t.deepEqual(el.activeFormats(), ['bold'], 'the kept caret')
        el.setSelectionRange(2, 2)
        t.deepEqual(el.activeFormats(), [], 'a caret set meanwhile')
        t.equal(document.activeElement, other, 'focus stays')
        other.remove()
        el.remove()
    })

test('activeFormats() answers on a disabled and a readonly host',
    async t => {
        for (const attribute of ['disabled', 'readonly']) {
            const el = await scriptEditHost('plain **bold**', 9, 9)
            el.setAttribute(attribute, '')
            t.deepEqual(el.activeFormats(), ['bold'], attribute)
            await nextTask()
            t.deepEqual(el.activeFormats(), ['bold'],
                `${attribute}, a task later`)
            el.remove()
        }
    })

test('activeFormats() lists a heading that is not level three', async t => {
    const el = await scriptEditHost('# Title', 4, 4)
    t.deepEqual(el.activeFormats(), ['heading'], 'on the title')
    el.format('heading')
    t.equal(el.value, 'Title', 'the command takes the marker off')
    t.deepEqual(el.activeFormats(), [], 'and is then inactive')
    el.remove()
})

test('activeFormats() returns a new array each time', async t => {
    const el = await scriptEditHost('**bold**', 4, 4)
    const first = el.activeFormats()
    first.push('link')
    t.deepEqual(el.activeFormats(), ['bold'], 'the next answer is its own')
    el.remove()
})

test('activeFormats() answers for a page write made just before it',
    async t => {
        const el = await scriptEditHost('plain', 0, 5)
        el.textContent = '- item'
        t.deepEqual(el.activeFormats(), ['unordered-list'], 'the new text')
        el.dispatchEvent(undoKey())
        t.equal(el.value, 'plain', 'the write is an undo step of its own')
        el.remove()
    })

test('a host whose setup threw has no activeFormats()', async t => {
    const reports = catchReports()
    const faulty = setupFaultHighlighter()
    const el = document.createElement('markdown-area') as MdArea
    el.id = 'failed-setup-active'
    try {
        useHighlighter(faulty)
        document.body.appendChild(el)
        t.ok(reports.errors.length > 0, 'the setup threw')
        t.ok(!('activeFormats' in el), 'activeFormats is removed')

        faulty.armed = false
        useHighlighter(null)
        await nextFrame()
        t.equal(typeof el.activeFormats, 'function',
            'a later setup defines it')
    } finally {
        reports.restore()
        useHighlighter(null)
        el.remove()
    }
})

// -- markdown-area:formatchange --

/** Put the caret at `offset` as a click does, not through the element. */
function userCaret (el:MdArea, offset:number):void {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
    let rest = offset
    while (walker.nextNode()) {
        const node = walker.currentNode as Text
        if (rest <= node.length) {
            document.getSelection()!.collapse(node, rest)
            return
        }
        rest -= node.length
    }
}

/**
 * The host's `input` and formatchange events from now on. The second kind
 * is logged as the formats, value and start that its listener reads.
 */
function formatLog (el:MdArea):string[] {
    const log:string[] = []
    el.addEventListener('input', () => log.push('input'))
    el.addEventListener('markdown-area:formatchange', () => {
        const formats = el.activeFormats().join(' ')
        log.push(`[${formats}] ${el.value} @${el.selectionStart}`)
    })
    return log
}

/** Focus another control while `run` runs. */
async function withoutFocus (run:() => void|Promise<void>):Promise<void> {
    const other = document.createElement('input')
    document.body.appendChild(other)
    other.focus()
    await run()
    other.remove()
}

test('formatchange fires when a caret move changes the formats', async t => {
    const el = await scriptEditHost('plain **bold**', 0, 0)
    await selectionSettled()
    const log = formatLog(el)

    userCaret(el, 3)
    await selectionSettled()
    t.deepEqual(log, [], 'none from plain text to plain text')

    userCaret(el, 10)
    await selectionSettled()
    t.deepEqual(log, ['[bold] plain **bold** @10'], 'one in the bold')

    userCaret(el, 11)
    await selectionSettled()
    t.equal(log.length, 1, 'none inside the same run')

    userCaret(el, 2)
    await selectionSettled()
    t.deepEqual(log.slice(1), ['[] plain **bold** @2'], 'one out of it')
    el.remove()
})

test('formatchange bubbles, and has no detail', async t => {
    const el = await scriptEditHost('plain **bold**', 0, 0)
    await selectionSettled()
    const seen:Event[] = []
    const listener = (e:Event) => {
        seen.push(e)
        t.equal(e.target, el, 'the host is the target')
    }
    document.body.addEventListener('markdown-area:formatchange', listener)
    userCaret(el, 10)
    await selectionSettled()
    document.body.removeEventListener('markdown-area:formatchange', listener)

    t.equal(seen.length, 1, 'an ancestor hears it')
    t.equal(seen[0]?.cancelable, false, 'it cannot be cancelled')
    t.ok(seen[0] && !('detail' in seen[0]), 'it carries no detail')
    el.remove()
})

test('formatchange fires once for each selection API call that changes ' +
    'the formats', async t => {
    const calls:{
        name:string;
        value:string;
        from:number;
        call:(el:MdArea) => void;
        logged:string;
    }[] = [{
        name:'setSelectionRange',
        value:'plain **bold**',
        from:3,
        call:el => el.setSelectionRange(10, 10),
        logged:'[bold] plain **bold** @10',
    }, {
        name:'selectionStart',
        value:'plain **bold**',
        from:3,
        call:el => { el.selectionStart = 10 },
        logged:'[bold] plain **bold** @10',
    }, {
        name:'selectionEnd',
        value:'**bold** plain',
        from:12,
        call:el => { el.selectionEnd = 4 },
        logged:'[bold] **bold** plain @4',
    }, {
        name:'select',
        value:'\n- item',
        from:0,
        call:el => el.select(),
        logged:'[unordered-list] \n- item @0',
    }]
    for (const { name, value, from, call, logged } of calls) {
        for (const focused of [true, false]) {
            const what = `${name}, ${focused ? 'focused' : 'no focus'}`
            const el = await scriptEditHost(value, from, from)
            await selectionSettled()
            const log = formatLog(el)
            const run = async () => {
                call(el)
                t.deepEqual(log, [logged], what)
                await selectionSettled()
                call(el)
                await selectionSettled()
                t.equal(log.length, 1, `${what}: once`)
            }
            await (focused ? run() : withoutFocus(run))
            el.remove()
        }
    }
})

test('formatchange follows the input of the edit that changes the formats',
    async t => {
        const el = await scriptEditHost('**a*', 4, 4)
        await selectionSettled()
        el.setSelectionRange(3, 3)
        await selectionSettled()
        const log = formatLog(el)

        userEdit('insertText', false, '*')
        t.deepEqual(log, ['input', '[bold] **a** @4'], 'the closing star')
        await selectionSettled()
        t.equal(log.length, 2, 'once')

        userEdit('insertText', false, 'b')
        await selectionSettled()
        t.deepEqual(log.slice(2), ['input', '[italic] **a*b* @5'],
            'a character that makes another run')

        userEdit('insertText', false, 'c')
        await selectionSettled()
        t.deepEqual(log.slice(4), ['input'], 'one that changes no format')
        el.remove()
    })

test('formatchange follows the input of a script edit', async t => {
    const el = await scriptEditHost('one', 0, 0)
    await selectionSettled()
    const log = formatLog(el)
    document.execCommand('insertText', false, '- x\n- ')
    t.deepEqual(log, ['input', '[unordered-list] - x\n- one @6'],
        'a multi-line insert is one change')
    await selectionSettled()
    document.execCommand('insertText', false, 'y')
    await selectionSettled()
    t.deepEqual(log.slice(2), ['input'], 'an insert that changes no format')
    el.remove()
})

test('formatchange follows the input of a format command', async t => {
    const ways:[string, (el:MdArea) => void][] = [
        ['format()', el => { el.format('bold') }],
        ['shortcut', el => { el.dispatchEvent(formatKey('b')) }],
    ]
    for (const [name, bold] of ways) {
        const el = await scriptEditHost('one two', 0, 3)
        await selectionSettled()
        const log = formatLog(el)
        bold(el)
        t.deepEqual(log, ['input', '[bold] **one** two @2'], `${name} adds`)
        await selectionSettled()
        t.equal(log.length, 2, `${name}: once`)
        bold(el)
        t.deepEqual(log.slice(2), ['input', '[] one two @0'],
            `${name} removes`)
        await selectionSettled()
        t.equal(log.length, 4, `${name}: once more`)
        el.remove()
    }
})

test('formatchange follows the input of format() without focus',
    async t => {
        const el = await scriptEditHost('one two', 0, 3)
        await selectionSettled()
        await withoutFocus(async () => {
            const log = formatLog(el)
            el.format('bold')
            await selectionSettled()
            t.deepEqual(log, ['input', '[bold] **one** two @2'])
        })
        el.remove()
    })

test('formatchange follows the input of undo and redo', async t => {
    const el = await scriptEditHost('one', 0, 3)
    el.format('bold')
    document.execCommand('insertText', false, 'two')
    await selectionSettled()
    const log = formatLog(el)

    el.dispatchEvent(undoKey())
    await selectionSettled()
    t.deepEqual(log, ['input'], 'an undo that changes no format')
    el.dispatchEvent(undoKey())
    t.deepEqual(log.slice(1), ['input', '[] one @0'], 'undo')
    await selectionSettled()
    el.dispatchEvent(redoKeyY())
    t.deepEqual(log.slice(3), ['input', '[bold] **one** @2'], 'redo')
    await selectionSettled()
    t.equal(log.length, 5, 'one event for each')
    el.remove()
})

test('formatchange follows the input of an Enter that ends a list',
    async t => {
        const el = await scriptEditHost('- a\n- ', 6, 6)
        await selectionSettled()
        const log = formatLog(el)
        el.dispatchEvent(enterKey())
        await selectionSettled()
        t.equal(log[0], 'input', 'the input is first')
        t.equal(log.length, 2, 'then one event')
        t.ok(log[1].startsWith('[] '), 'no list there')
        el.remove()
    })

test('formatchange waits for the input when a page listener moves the ' +
    'caret during an edit', async t => {
    for (const capture of [true, false]) {
        const parent = document.createElement('div')
        document.body.appendChild(parent)
        const el = await scriptEditHost('**bold** ', 9, 9)
        parent.appendChild(el)
        el.focus()
        el.setSelectionRange(9, 9)
        await selectionSettled()

        const log:string[] = []
        // In the capture phase it runs before the element has recorded
        // the edit, otherwise during the element's own `input`.
        parent.addEventListener('input', () => {
            el.setSelectionRange(4, 4)
        }, { capture })
        parent.addEventListener('input', () => log.push('input'))
        parent.addEventListener('markdown-area:formatchange', () => {
            log.push(el.activeFormats().join())
        })
        userEdit('insertText', false, 'x')
        await selectionSettled()
        t.deepEqual(log, ['input', 'bold'],
            capture ? 'in the capture phase' : 'in the bubble phase')
        parent.remove()
    }
})

test('formatchange fires for a script write, with no input', async t => {
    const writes:[string, (el:MdArea) => void, string][] = [
        ['value', el => { el.value = '- one' }, '- one'],
        ['setRangeText', el => el.setRangeText('- ', 0, 0), '- one'],
    ]
    for (const [name, write, after] of writes) {
        for (const focused of [true, false]) {
            const what = `${name}, ${focused ? 'focused' : 'no focus'}`
            const el = await scriptEditHost('one', 1, 1)
            await selectionSettled()
            const log = formatLog(el)
            const run = async () => {
                write(el)
                t.equal(log.length, 1, what)
                t.ok(log[0]?.startsWith(`[unordered-list] ${after} @`),
                    `${what}: the new state`)
                await selectionSettled()
                // Still an item
                if (name === 'value') el.value = '- two'
                else el.setRangeText('x', 3, 3)
                await selectionSettled()
                t.equal(log.length, 1, `${what}: no change, no event`)
            }
            await (focused ? run() : withoutFocus(run))
            el.remove()
        }
    }
})

test('formatchange fires for a form reset', async t => {
    const form = document.createElement('form')
    form.innerHTML = '<markdown-area id="format-reset">- a</markdown-area>'
    document.body.appendChild(form)
    const el = await waitFor('#format-reset') as MdArea
    el.value = 'plain'
    const log = formatLog(el)
    form.reset()
    t.equal(log.length, 1, 'the default is a list')
    t.ok(log[0]?.startsWith('[unordered-list] - a @'), 'the new state')
    form.reset()
    await selectionSettled()
    t.equal(log.length, 1, 'none for a reset that changes no format')
    form.remove()
})

test('formatchange fires for a page write to the children', async t => {
    const el = await scriptEditHost('one', 0, 0)
    await selectionSettled()
    const log = formatLog(el)
    el.textContent = '- one'
    await twoFrames()
    t.equal(log.length, 1, 'one event')
    t.ok(log[0]?.startsWith('[unordered-list] - one @'), 'the new state')

    // Adopted by a getter, which itself fires nothing.
    el.textContent = 'one'
    t.deepEqual(el.activeFormats(), [], 'the new formats')
    t.equal(log.length, 1, 'reading them fires no event')
    await twoFrames()
    t.equal(log.length, 2, 'the event comes in a later task')
    el.remove()
})

test('formatchange fires when the kept selection changes on blur or focus',
    async t => {
        const el = await scriptEditHost('plain **bold**', 0, 0)
        await selectionSettled()
        const log = formatLog(el)
        // The blur comes before the queued `selectionchange`.
        userCaret(el, 10)
        await withoutFocus(async () => {
            await selectionSettled()
            t.deepEqual(log, ['[bold] plain **bold** @10'], 'on blur')
            // A caret placed in the host, which then takes focus.
            userCaret(el, 2)
            await selectionSettled()
            el.focus()
            await selectionSettled()
            t.deepEqual(log.slice(1), ['[] plain **bold** @2'], 'on focus')
        })
        el.remove()
    })

test('formatchange fires for the edits of a composition', async t => {
    const el = await scriptEditHost('one', 0, 0)
    await selectionSettled()
    const log = formatLog(el)
    compose(el, 'start')
    userEdit('insertText', false, '- ')
    compose(el, 'end')
    await twoFrames()
    t.deepEqual(log, ['input', '[unordered-list] - one @2'],
        'after the input')
    el.remove()
})

test('formatchange does not fire at setup', async t => {
    let events = 0
    const count = () => { events++ }
    document.body.addEventListener('markdown-area:formatchange', count)
    document.body.insertAdjacentHTML(
        'beforeend',
        '<markdown-area id="format-setup">- one</markdown-area>'
    )
    const el = await waitFor('#format-setup') as MdArea
    await twoFrames()
    t.deepEqual(el.activeFormats(), ['unordered-list'],
        'the caret is in a list')
    t.equal(events, 0, 'no event')

    el.setSelectionRange(3, 3)
    el.value = '- one\n\nplain'
    t.equal(events, 1, 'the value moved the caret out of the list')
    // An event on a removed host does not reach the body.
    let whileRemoved = 0
    el.addEventListener('markdown-area:formatchange', () => {
        if (!el.isConnected) whileRemoved++
    })
    el.remove()
    await selectionSettled()
    el.value = '- two'
    el.setSelectionRange(1, 1)
    await selectionSettled()
    t.equal(whileRemoved, 0, 'none while removed')

    document.body.appendChild(el)
    await twoFrames()
    t.equal(events, 1, 'none at the new setup')
    const formats = el.activeFormats()
    el.value = formats.length ? 'plain' : '- item'
    t.equal(events, 2, 'the next change is compared with the new setup')
    el.remove()
    document.body.removeEventListener('markdown-area:formatchange', count)
})

// -- format(): the line commands --

test('format() adds a line marker to every touched line', async t => {
    const cases:[FormatCommand, string, string][] = [
        ['heading', 'one\n### two\n### three\nfour', 'one\n### two\nthree'],
        ['quote', 'one\n> two\n> three\nfour', 'one\n> two\nthree'],
        ['unordered-list', 'one\n- two\n- three\nfour', 'one\n- two\nthree'],
        ['ordered-list', 'one\n1. two\n2. three\nfour', 'one\n1. two\nthree'],
        ['task-list', 'one\n- [ ] two\n- [ ] three\nfour',
            'one\n- [ ] two\nthree'],
    ]
    for (const [command, lines, caretLine] of cases) {
        // From inside `two` to inside `three`
        const el = await scriptEditHost('one\ntwo\nthree\nfour', 5, 10)
        t.equal(el.format(command), true, `${command} reports a change`)
        t.equal(el.value, lines, `${command} marks both lines`)
        el.remove()

        const caret = await scriptEditHost('one\ntwo\nthree', 5, 5)
        caret.format(command)
        t.equal(caret.value, caretLine, `${command} marks the caret's line`)
        caret.remove()
    }
})

test('format("ordered-list") numbers the touched lines from 1', async t => {
    const lines = Array.from({ length:11 }, (_, i) => `item ${i}`)
    const el = await scriptEditHost(lines.join('\n'), 0, 80)
    el.format('ordered-list')
    const numbered = el.value.split('\n')
    t.equal(numbered[0], '1. item 0', 'the first is 1')
    t.equal(numbered[8], '9. item 8', 'counting up')
    t.equal(numbered[9], '10. item 9', 'past one digit')
    el.remove()

    const partial = await scriptEditHost('7. a\nb\n3) c', 0, 11)
    partial.format('ordered-list')
    t.equal(partial.value, '1. a\n2. b\n3. c', 'old numbers are replaced')
    partial.remove()
})

test('format() removes a marker that every touched line has', async t => {
    const cases:[FormatCommand, string, string][] = [
        ['heading', '### a\n### b', 'a\nb'],
        ['quote', '> a\n>\n>b', 'a\n\nb'],
        ['unordered-list', '- a\n  - b\n\n- c', 'a\n  b\n\nc'],
        ['ordered-list', '4. a\n5. b\n\n10. c', 'a\nb\n\nc'],
        ['task-list', '- [ ] a\n- [x] b', 'a\nb'],
    ]
    for (const [command, marked, plain] of cases) {
        const el = await scriptEditHost(marked, 0, marked.length)
        t.equal(el.format(command), true, `${command} reports a change`)
        t.equal(el.value, plain, `${command} takes the markers off`)
        el.remove()
    }

    const mixed:[FormatCommand, string, string][] = [
        ['heading', '### a\nb', '### a\n### b'],
        ['quote', '> a\nb', '> a\n> b'],
        ['unordered-list', '- a\nb', '- a\n- b'],
        ['task-list', '- [x] a\nb', '- [x] a\n- [ ] b'],
    ]
    for (const [command, some, all] of mixed) {
        const el = await scriptEditHost(some, 0, some.length)
        el.format(command)
        t.equal(el.value, all, `${command} marks only the lines without it`)
        el.remove()
    }
})

test('a list command replaces another list marker', async t => {
    const cases:[FormatCommand, string, string][] = [
        ['unordered-list', '1. a\n2) b\n- [x] c\n* d', '- a\n- b\n- c\n- d'],
        ['ordered-list', '- a\n  + b\n1. [ ] c', '1. a\n  2. b\n3. c'],
        ['task-list', '- a\n1. b\n* [ ] c', '- [ ] a\n- [ ] b\n- [ ] c'],
    ]
    for (const [command, before, after] of cases) {
        const el = await scriptEditHost(before, 0, before.length)
        t.equal(el.format(command), true, `${command} reports a change`)
        t.equal(el.value, after, `${command} replaces the markers`)
        el.remove()
    }
})

test('format() marks a blank line between two only as a quote', async t => {
    const cases:[FormatCommand, string][] = [
        ['heading', '### a\n\n### b'],
        ['quote', '> a\n>\n> b'],
        ['unordered-list', '- a\n\n- b'],
        ['ordered-list', '1. a\n\n2. b'],
        ['task-list', '- [ ] a\n\n- [ ] b'],
    ]
    for (const [command, marked] of cases) {
        const el = await scriptEditHost('a\n\nb', 0, 4)
        el.format(command)
        t.equal(el.value, marked, command)
        el.remove()
    }
})

test('format() on only blank lines selected marks a quote', async t => {
    const commands:FormatCommand[] = [
        'heading', 'quote', 'unordered-list', 'ordered-list', 'task-list',
    ]
    for (const command of commands) {
        const el = await scriptEditHost('a\n\n\nb', 2, 3)
        const button = document.createElement('button')
        document.body.appendChild(button)
        button.focus()
        let inputs = 0
        el.addEventListener('input', () => inputs++)
        const quotes = command === 'quote'
        t.equal(el.format(command), quotes, `${command} reports it`)
        t.equal(el.value, quotes ? 'a\n>\n\nb' : 'a\n\n\nb', 'the value')
        t.equal(inputs, quotes ? 1 : 0, 'input fires only for a change')
        t.equal(document.activeElement === el, quotes,
            'focus moves only for a change')
        el.remove()
        button.remove()
    }
})

test('format() marks the empty line of a bare caret', async t => {
    const cases:[FormatCommand, string][] = [
        ['heading', '### '],
        ['quote', '>'],
        ['unordered-list', '- '],
        ['ordered-list', '1. '],
        ['task-list', '- [ ] '],
    ]
    for (const [command, marker] of cases) {
        const el = await scriptEditHost('a\n\nb', 2, 2)
        const button = document.createElement('button')
        document.body.appendChild(button)
        button.focus()
        let inputs = 0
        el.addEventListener('input', () => inputs++)

        t.equal(el.format(command), true, `${command} reports a change`)
        t.equal(el.value, `a\n${marker}\nb`, 'the marker is written')
        const caret = 2 + marker.length
        selectionIs(t, el, caret, caret, 'is after the marker')
        t.equal(inputs, 1, 'one input')
        t.equal(document.activeElement, el, 'the host has focus')
        t.deepEqual(el.activeFormats(), [command], 'the command is active')

        el.dispatchEvent(undoKey())
        t.equal(el.value, 'a\n\nb', 'one undo gives the empty line back')
        selectionIs(t, el, 2, 2, 'is back')
        el.remove()
        button.remove()
    }
})

test('text typed after the marker of an empty line follows it', async t => {
    for (const [value, caret] of [['', 0], ['a\n', 2]] as const) {
        const el = await scriptEditHost(value, caret, caret)
        el.format('unordered-list')
        await selectionSettled()
        userEdit('insertText', false, 'item')
        t.equal(el.value, value + '- item', JSON.stringify(value))
        el.remove()
    }
})

test('a marker for an empty line stays within maxlength', async t => {
    const cases:[FormatCommand, string][] = [
        ['heading', '### '],
        ['unordered-list', '- '],
        ['ordered-list', '1. '],
        ['task-list', '- [ ] '],
    ]
    for (const [command, marker] of cases) {
        const el = await scriptEditHost('', 0, 0)
        el.setAttribute('maxlength', String(marker.length - 1))
        t.equal(el.format(command), false, `${command} over maxlength`)
        t.equal(el.value, '', 'nothing is written')
        el.setAttribute('maxlength', String(marker.length))
        t.equal(el.format(command), true, `${command} within maxlength`)
        t.equal(el.value, marker, 'the marker is written')
        el.remove()
    }
})

test('the selection covers the same text after a line command', async t => {
    // `[` and `]` stand for the ends of the selection, `|` for a caret
    const cases:[FormatCommand, string, string][] = [
        ['heading', '[one\ntwo]', '### [one\n### two]'],
        ['heading', 'o[ne\nt]wo', '### o[ne\n### t]wo'],
        ['heading', '### [one\n### two]', '[one\ntwo]'],
        ['heading', '[### one]', '[one]'],
        ['quote', 'a\n[b\n\nc]\nd', 'a\n> [b\n>\n> c]\nd'],
        ['quote', 'a\n> [b\n>\n> c]\nd', 'a\n[b\n\nc]\nd'],
        ['quote', '|', '>|'],
        ['quote', 'a\n|\nb', 'a\n>|\nb'],
        ['quote', '|\nb', '>|\nb'],
        ['quote', '[\nb]', '>[\n> b]'],
        ['unordered-list', '|one', '- |one'],
        ['unordered-list', 'o|ne', '- o|ne'],
        ['unordered-list', '-| one', '|one'],
        ['unordered-list', '  [one]', '  - [one]'],
        ['unordered-list', '12. o[n]e', '- o[n]e'],
        ['ordered-list', '- [a\n- b\nc]', '1. [a\n2. b\n3. c]'],
        ['ordered-list', '- [x] |a', '1. |a'],
        ['task-list', '- [x] [a\nb]', '- [x] [a\n- [ ] b]'],
        // A selection that ends at a line's start has none of its text
        ['heading', '[one\n]two', '### [one\n]two'],
        ['heading', '[### one\n]two', '[one\n]two'],
        ['quote', '[one\n]', '> [one\n]'],
    ]
    // The ends are the last brackets that are not part of a task box
    const parse = (text:string) => {
        const plain = text.replace(/\[[ x]\]/g, '...')
        const caret = plain.indexOf('|')
        if (caret !== -1) {
            return {
                value:text.slice(0, caret) + text.slice(caret + 1),
                start:caret,
                end:caret,
            }
        }
        const start = plain.indexOf('[')
        const end = plain.indexOf(']')
        return {
            value:text.slice(0, start) + text.slice(start + 1, end) +
                text.slice(end + 1),
            start,
            end:end - 1,
        }
    }
    for (const [command, before, after] of cases) {
        const from = parse(before)
        const to = parse(after)
        const el = await scriptEditHost(from.value, from.start, from.end)
        el.format(command)
        t.deepEqual(
            [el.value, el.selectionStart, el.selectionEnd],
            [to.value, to.start, to.end],
            `${command} on ${JSON.stringify(before)}`
        )
        el.dispatchEvent(undoKey())
        t.deepEqual(
            [el.value, el.selectionStart, el.selectionEnd],
            [from.value, from.start, from.end],
            'undo restores the value and selection'
        )
        el.remove()
    }
})

test('a line command follows the rules of every format', async t => {
    const cases:[FormatCommand, string][] = [
        ['heading', '### a\n### b'],
        ['quote', '> a\n> b'],
        ['unordered-list', '- a\n- b'],
        ['ordered-list', '1. a\n2. b'],
        ['task-list', '- [ ] a\n- [ ] b'],
    ]
    for (const [command, marked] of cases) {
        const el = await scriptEditHost('a\nb', 0, 3)
        const seen:string[] = []
        el.addEventListener('input', () => seen.push(el.value))

        for (const attr of ['disabled', 'readonly']) {
            el.setAttribute(attr, '')
            t.equal(el.format(command), false, `${command} while ${attr}`)
            el.removeAttribute(attr)
        }
        el.setAttribute('maxlength', String(marked.length - 1))
        t.equal(el.format(command), false, `${command} over maxlength`)
        t.equal(el.value, 'a\nb', 'a refused command keeps the value')
        t.deepEqual(seen, [], 'and fires no input')

        el.setAttribute('maxlength', String(marked.length))
        el.focus()
        el.setSelectionRange(0, 3)
        t.equal(el.format(command), true, `${command} within maxlength`)
        t.deepEqual(seen, [marked], 'one input, after the change')

        el.setAttribute('maxlength', '1')
        t.equal(el.format(command), true, 'removal applies over the limit')
        t.deepEqual(seen, [marked, 'a\nb'], 'one more input')
        el.removeAttribute('maxlength')

        el.dispatchEvent(undoKey())
        t.equal(el.value, marked, 'one undo takes back the removal')
        el.dispatchEvent(undoKey())
        t.equal(el.value, 'a\nb', 'and one more the markers')
        selectionIs(t, el, 0, 3, 'is back')
        el.dispatchEvent(redoKeyY())
        t.equal(el.value, marked, 'one redo applies the command again')
        el.remove()
    }
})
