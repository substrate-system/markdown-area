import { test, GLOBAL_TEST_RUNNER } from '@substrate-system/tapzero'
import { waitFor } from '@substrate-system/dom'
import {
    MarkdownArea,
    useHighlighter,
    type Highlighter,
} from '../src/index.js'
import { UndoHistory } from '../src/history.js'
import { prism } from '../src/prism.js'
import 'microtags/render-support'
import stylesheet from '../src/index.css'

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

type MdArea = HTMLElement & {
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
}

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
    t.equal(
        el.querySelector('br'),
        null,
        'no BR element inserted'
    )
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
        key: 'Tab',
        bubbles: true,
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
                bubbles: true,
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
                bubbles: true,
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

    const el = await waitFor('#fd-host') as MdArea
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

    const el = await waitFor('#fd-unnamed') as MdArea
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

    const el = await waitFor('#dis-fd') as MdArea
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

    const el = await waitFor('#ro-fd') as MdArea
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
            key: 'Enter',
            ctrlKey: true,
            bubbles: true,
            cancelable: true,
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
        key: 'Enter',
        ctrlKey: true,
        bubbles: true,
        cancelable: true,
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
        key: 'Enter',
        ctrlKey: true,
        bubbles: true,
        cancelable: true,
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
            key: 'Enter',
            ctrlKey: true,
            bubbles: true,
            cancelable: true,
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
        key: 'Enter',
        ctrlKey: true,
        bubbles: true,
        cancelable: true,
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
        key: 'Enter',
        ctrlKey: true,
        bubbles: true,
        cancelable: true,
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
        key: 'Enter',
        metaKey: true,
        bubbles: true,
        cancelable: true,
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

type MdAreaValidity = MdArea & {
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
        key: 'z',
        ctrlKey: !isMac(),
        metaKey: isMac(),
        bubbles: true,
        cancelable: true,
    })
}

function redoKeyShift ():KeyboardEvent {
    return new KeyboardEvent('keydown', {
        key: 'z',
        shiftKey: true,
        ctrlKey: !isMac(),
        metaKey: isMac(),
        bubbles: true,
        cancelable: true,
    })
}

function redoKeyY ():KeyboardEvent {
    return new KeyboardEvent('keydown', {
        key: 'y',
        ctrlKey: !isMac(),
        metaKey: isMac(),
        bubbles: true,
        cancelable: true,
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
            inputType: 'historyUndo',
            bubbles: true,
            cancelable: true,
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
            inputType: 'historyRedo',
            bubbles: true,
            cancelable: true,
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

test('continuous typing undoes as one group', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<markdown-area id="group-type"></markdown-area>'
    )

    const el = await waitFor('#group-type') as MdArea
    el.focus()
    document.execCommand('insertText', false, 'a')
    document.execCommand('insertText', false, 'b')
    document.execCommand('insertText', false, 'c')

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
        key: 'Enter',
        bubbles: true,
        cancelable: true,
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

test('Enter on empty task item removes marker',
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

        t.ok(
            !el.value.includes('[ ] '),
            'empty task marker removed'
        )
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
            const fullLen = el.textContent!.length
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

function formatKey (
    key:string,
):KeyboardEvent {
    return new KeyboardEvent('keydown', {
        key,
        ctrlKey: !isMac(),
        metaKey: isMac(),
        bubbles: true,
        cancelable: true,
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

test('Ctrl/Cmd+B on empty selection inserts markers',
    async t => {
        document.body.insertAdjacentHTML(
            'beforeend',
            '<markdown-area id="bold-empty">' +
            '</markdown-area>'
        )

        const el = await waitFor('#bold-empty') as MdArea
        el.focus()
        document.execCommand('insertText', false, 'ab')

        el.setSelectionRange(1, 1)
        el.dispatchEvent(formatKey('b'))

        t.equal(
            el.value,
            'a****b',
            'empty selection inserts **** markers'
        )
        t.equal(
            el.selectionStart,
            3,
            'caret between markers'
        )
        t.equal(
            el.selectionEnd,
            3,
            'caret collapsed between markers'
        )
        el.remove()
    }
)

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
        new MouseEvent('click', { bubbles: true })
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

    const el = await waitFor('#ph-fd') as MdArea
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

        el.dispatchEvent(formatKey('b'))
        t.equal(el.value, '- a\n- ****', 'bold applied')

        el.dispatchEvent(undoKey())
        t.equal(el.value, '- a\n- ', 'undo bold')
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
            key: 'Enter',
            isComposing: true,
            bubbles: true,
            cancelable: true,
        })
        el.dispatchEvent(ev)
        t.equal(ev.defaultPrevented, false, 'Enter not prevented')
        t.equal(el.value, '- a', 'no list continuation')

        let submitted = 0
        el.addEventListener('markdown-area:submit', () => {
            submitted++
        })
        const modEv = new KeyboardEvent('keydown', {
            key: 'Enter',
            ctrlKey: true,
            isComposing: true,
            bubbles: true,
            cancelable: true,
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
function useStylesheet ():()=>void {
    const style = document.createElement('style')
    style.textContent = stylesheet as unknown as string
    document.head.appendChild(style)
    return () => style.remove()
}

function lines (n:number):string {
    return Array.from({ length: n }, (_, i) => `line ${i}`).join('\n')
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
            { children: value },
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
        t.equal(
            el.querySelector('br'),
            null,
            'no BR elements in empty host'
        )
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
            frame.addEventListener('load', resolve, { once: true })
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
            attrs: { name: 'body', required: '' },
            children: value,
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
        const control = el as MdArea & { checkValidity():boolean }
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
        loader: async () => {
            calls++
            await gate
            await import('prismjs/components/prism-clike.js')
            await import('prismjs/components/prism-javascript.js')
        },
        release: () => open(),
        fail: () => reject(new Error('no grammar')),
        calls: () => calls,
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
    const hl = prism({ js: gate.loader })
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

test('value and textContent stay exact while a grammar arrives',
    async t => {
        const gate = gatedJsLoader()
        const hl = prism({ js: gate.loader })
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
        const hl = prism({ js: gate.loader })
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
        const hl = prism({ js: gate.loader })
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

test('unlisted and failed languages stay plain and throw nothing',
    async t => {
        let errors = 0
        const onError = () => { errors++ }
        window.addEventListener('error', onError)
        window.addEventListener('unhandledrejection', onError)

        const gate = gatedJsLoader()
        const hl = prism({ js: gate.loader })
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
        const hl = prism({ js: gate.loader })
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
        const hl = prism({ js: gate.loader })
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
            new CompositionEvent('compositionstart', { bubbles: true })
        )
        gate.release()
        await hl.load('js')
        await nextFrame()
        t.equal(codeElements(el), 0, 'no re-style during composition')

        el.dispatchEvent(
            new CompositionEvent('compositionend', { bubbles: true })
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
        const hl = prism({ js: gate.loader })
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
            highlight: () => null,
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
