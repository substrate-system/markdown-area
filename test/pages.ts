/**
 * The fixture-page suite. It opens the built element on a page of its
 * own (`test/_fixture-page.ts`) and drives it from the test. The first
 * tests are of the helper itself; those made with `onEveryPage` run the
 * element on each kind of page in `PAGES`, beside a twin on a plain one.
 *
 * Import `_fixture-page.js` first, as in `test/hydrate.ts`.
 */
import { test, GLOBAL_TEST_RUNNER, type Test } from '@substrate-system/tapzero'
import {
    openPage,
    nextFrame,
    nextTask,
    sameAsTwin,
    typeText,
    undo,
    type FixturePage,
    type MdArea,
    type PageOptions
} from './_fixture-page.js'
import { MarkdownArea } from '../src/index.js'
import type { FormatCommand } from '../src/format.js'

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

test('a plain page opens with a set-up host', async t => {
    const page = await openPage({
        body:'<markdown-area id="a">one</markdown-area>'
    }) as FixturePage

    try {
        const host = page.host('a')
        t.ok(page.win.customElements.get('markdown-area') !== undefined,
            'the element is defined in the page')
        t.equal(host.value, 'one', 'the host holds the parsed value')
    } finally {
        page.close()
    }
})

test('typing into a host fires one input and updates the value',
    async t => {
        const page = await openPage({
            body:'<markdown-area id="a">one</markdown-area>'
        }) as FixturePage

        try {
            const host = page.host('a')
            const events:Event[] = []
            host.addEventListener('input', e => events.push(e))

            host.focus()
            host.setSelectionRange(3, 3)
            await nextTask()
            typeText(page, ' two')

            t.equal(host.value, 'one two', 'the value is typed in')
            t.equal(host.selectionStart, 7, 'the caret is after the text')
            t.equal(events.length, 1, 'exactly one input event fired')
        } finally {
            page.close()
        }
    }
)

test('before runs before the element is defined', async t => {
    const page = await openPage({
        before:"window.definedEarly = !!customElements.get('markdown-area')"
    })

    try {
        const win = page.win as unknown as { definedEarly?:boolean }
        t.equal(win.definedEarly, false,
            'before ran before the element was defined')
        t.ok(page.win.customElements.get('markdown-area') !== undefined,
            'the element is defined after openPage resolves')
    } finally {
        page.close()
    }
})

test('an uncaught error is recorded and does not fail the run',
    async t => {
        const page = await openPage({
            before:"setTimeout(function () { throw new Error('boom'); }, 0)"
        })

        try {
            // The timer fires at a time the test cannot predict; poll
            // until it lands in errors. The run reaching this
            // assertion is the other half of the check: a cancelled
            // error must not fail the tapout run.
            for (let i = 0; i < 100 && page.errors.length === 0; i++) {
                await nextTask()
            }
            t.ok(page.errors.some(m => m.includes('boom')),
                'the error message is recorded in errors')
        } finally {
            page.close()
        }
    }
)

test('a plain page records no errors and no violations', async t => {
    const page = await openPage({
        body:'<markdown-area id="a">one</markdown-area>'
    })

    try {
        t.equal(page.errors.length, 0, 'no errors recorded')
        t.equal(page.violations.length, 0, 'no violations recorded')
    } finally {
        page.close()
    }
})

test('a Trusted Types page loads with no errors or violations',
    async t => {
        // No host in the body: no test here trips the policy. An
        // enforced violation fails the tapout run.
        const page = await openPage({
            csp:"require-trusted-types-for 'script'"
        })

        try {
            t.equal(page.errors.length, 0, 'no errors recorded')
            t.equal(page.violations.length, 0, 'no violations recorded')
            // TS's DOM lib has no Trusted Types types; the runtime has.
            const tt = (page.win as unknown as { trustedTypes?:unknown })
                .trustedTypes
            t.equal(typeof tt, 'object', 'trustedTypes is an object')
        } finally {
            page.close()
        }
    }
)

test('close removes the iframe', async t => {
    const page = await openPage({
        body:'<markdown-area id="a">one</markdown-area>'
    }) as FixturePage
    const iframe = page.doc.defaultView?.frameElement as HTMLElement

    t.ok(document.body.contains(iframe), 'the iframe is in the document')
    page.close()
    t.ok(!document.body.contains(iframe), 'close removes the iframe')
})

test('an XHTML page serves as application/xhtml+xml', async t => {
    const page = await openPage({
        type:'xhtml',
        body:'<markdown-area id="a">one</markdown-area>'
    }) as FixturePage

    try {
        t.equal(page.doc.contentType, 'application/xhtml+xml',
            'the document type is XHTML')
        t.ok(page.win.customElements.get('markdown-area') !== undefined,
            'the element is defined in the page')
    } finally {
        page.close()
    }
})

test('an XHTML host matches its HTML twin', async t => {
    const body =
        '<markdown-area id="a">hello **bold**\n- item</markdown-area>'
    const xhtml = await openPage({ type:'xhtml', body }) as FixturePage
    const html = await openPage({ body }) as FixturePage

    try {
        sameAsTwin(t, xhtml.host('a'), html.host('a'), 'xhtml twin')
    } finally {
        xhtml.close()
        html.close()
    }
})

test('entity text holds the same value on both page kinds', async t => {
    const body =
        '<markdown-area id="a">a &amp; b &lt; c</markdown-area>'
    const xhtml = await openPage({ type:'xhtml', body }) as FixturePage
    const html = await openPage({ body }) as FixturePage

    try {
        t.equal(xhtml.host('a').value, 'a & b < c',
            'the XHTML host decodes entities')
        t.equal(html.host('a').value, 'a & b < c',
            'the HTML host decodes entities')
        t.equal(xhtml.host('a').value, html.host('a').value,
            'both pages hold the same value')
    } finally {
        xhtml.close()
        html.close()
    }
})

test('sameAsTwin reports a mismatched value', async t => {
    const a = await openPage({
        body:'<markdown-area id="a">one</markdown-area>'
    }) as FixturePage
    const b = await openPage({
        body:'<markdown-area id="a">two</markdown-area>'
    }) as FixturePage

    try {
        const calls:Array<{ v:boolean, msg:string }> = []
        const standin = {
            ok (v:boolean, msg:string) { calls.push({ v, msg }) }
        }
        sameAsTwin(standin, a.host('a'), b.host('a'), 'mismatch')

        const valueCall = calls.find(c => c.msg.endsWith('same value'))
        t.ok(valueCall !== undefined, 'sameAsTwin checked the value')
        t.ok(valueCall?.v === false, 'it reported the mismatch')
    } finally {
        a.close()
        b.close()
    }
})

test('undo takes back a typed edit', async t => {
    const page = await openPage({
        body:'<markdown-area id="a">one</markdown-area>'
    })

    try {
        const host = page.host('a')
        host.focus()
        host.setSelectionRange(3, 3)
        await nextTask()
        typeText(page, ' two')
        t.equal(host.value, 'one two', 'the edit is in the value')

        undo(host)
        t.equal(host.value, 'one', 'undo brings the value back')
    } finally {
        page.close()
    }
})

test('parsed holds the one text node of a plain default', async t => {
    const page = await openPage({
        body:'<markdown-area id="a">one</markdown-area>'
    })

    try {
        const nodes = page.parsed('a')
        t.equal(nodes.length, 1, 'the parser made one node')
        t.equal(nodes[0].nodeType, 3, 'it is a text node')
        t.equal(nodes[0].textContent, 'one', 'it holds the default text')
    } finally {
        page.close()
    }
})

test('server-rendered nodes stay in the host after setup', async t => {
    const value = '# Hello\n\n**bold** & <b>\n\n- one\n- two\n'
    const page = await openPage({
        body:MarkdownArea.render(
            {},
            { attrs:{ id:'server', name:'body' }, children:value }
        )
    })

    try {
        await nextFrame()
        const host = page.host('server')
        const nodes = page.parsed('server')
        t.ok(nodes.length > 0, 'the parser made nodes in the host')
        t.ok(nodes.every(node => host.contains(node)),
            'every parsed node is still in the host')
        t.equal(host.value, value, 'the host has the rendered value')
    } finally {
        page.close()
    }
})

const ENFORCE = "require-trusted-types-for 'script'"

/** The kinds of page on which the element must work as on a plain one. */
const PAGES:Array<PageOptions&{ name:string }> = [
    { name:'Trusted Types', csp:ENFORCE },
    {
        name:'Trusted Types, names listed',
        csp:ENFORCE + '; trusted-types markdown-area'
    },
    { name:'XHTML', type:'xhtml' },
    { name:'XHTML with Trusted Types', type:'xhtml', csp:ENFORCE }
]

/**
 * Register a test for each entry of `PAGES`. It runs beside a twin: the
 * same body on a plain page. The page must report no error and no
 * violation.
 */
function onEveryPage (
    what:string,
    body:string,
    run:(
        t:Test,
        page:FixturePage,
        twin:FixturePage
    ) => void|Promise<void>
):void {
    for (const { name, ...options } of PAGES) {
        test(`${name}: ${what}`, async t => {
            const page = await openPage({ ...options, body })
            try {
                const twin = await openPage({ body })
                try {
                    t.equal(
                        page.doc.contentType,
                        options.type === 'xhtml' ?
                            'application/xhtml+xml' :
                            'text/html',
                        'the page has its content type'
                    )
                    await run(t, page, twin)
                    t.deepEqual(page.errors, [], 'no errors')
                    t.deepEqual(page.violations, [], 'no violations')
                } finally {
                    twin.close()
                }
            } finally {
                page.close()
            }
        })
    }
}

onEveryPage(
    'default text renders',
    '<markdown-area id="a">hello **bold**\n- item</markdown-area>',
    (t, page, twin) => {
        t.equal(page.host('a').value, 'hello **bold**\n- item',
            'the host has the default text')
        sameAsTwin(t, page.host('a'), twin.host('a'), 'default text')
    }
)

onEveryPage(
    'a value written by script renders',
    '<markdown-area id="a">one</markdown-area>',
    async (t, page, twin) => {
        const value = 'a **b**\n'
        page.host('a').value = value
        twin.host('a').value = value
        t.equal(page.host('a').value, value, 'the value reads back')

        await nextFrame()
        sameAsTwin(t, page.host('a'), twin.host('a'), 'written value')
    }
)

onEveryPage(
    'a value with U+0000 is kept',
    '<markdown-area id="a">one</markdown-area>',
    async (t, page, twin) => {
        const value = 'a\0b **c**'
        const host = page.host('a')
        host.value = value
        twin.host('a').value = value

        await nextFrame()
        t.equal(host.value, value, 'the value reads back')
        t.equal(host.textContent, value, 'the host shows the value')
        sameAsTwin(t, host, twin.host('a'), 'U+0000')
    }
)

onEveryPage(
    'a value with a control character is kept',
    '<markdown-area id="a">one</markdown-area>',
    async (t, page, twin) => {
        const value = 'a\u0001b **c**'
        const host = page.host('a')
        host.value = value
        twin.host('a').value = value
        t.equal(host.value, value, 'the value reads back')

        await nextFrame()
        t.equal(host.textContent, value, 'the host shows the value')
        sameAsTwin(t, host, twin.host('a'), 'control character')
    }
)

onEveryPage(
    'three hosts each render and take a value',
    '<markdown-area id="a">*one*</markdown-area>' +
        '<markdown-area id="b"># two</markdown-area>' +
        '<markdown-area id="c">- three</markdown-area>',
    async (t, page, twin) => {
        const defaults = { a:'*one*', b:'# two', c:'- three' }
        for (const [id, value] of Object.entries(defaults)) {
            t.equal(page.host(id).value, value, `${id} has its default`)
            sameAsTwin(t, page.host(id), twin.host(id), `${id} default`)
        }

        for (const id of Object.keys(defaults)) {
            page.host(id).value = `**new** ${id}`
            twin.host(id).value = `**new** ${id}`
        }
        await nextFrame()
        for (const id of Object.keys(defaults)) {
            t.equal(page.host(id).value, `**new** ${id}`,
                `${id} has its new value`)
            sameAsTwin(t, page.host(id), twin.host(id), `${id} written`)
        }
    }
)

onEveryPage(
    'an empty host takes typing',
    '<markdown-area id="a"></markdown-area>',
    async (t, page, twin) => {
        t.equal(page.host('a').value, '', 'the value is empty')

        for (const each of [page, twin]) {
            each.host('a').focus()
            await nextTask()
            typeText(each, 'x **y**')
            await nextFrame()
        }
        t.equal(page.host('a').value, 'x **y**', 'the text is typed in')
        sameAsTwin(t, page.host('a'), twin.host('a'), 'typed')
    }
)

onEveryPage(
    'a fallback textarea gives its text',
    '<form id="form"><markdown-area id="fb" name="note">' +
        '<textarea>fall *back*</textarea>' +
        '</markdown-area></form>',
    (t, page) => {
        const host = page.host('fb')
        const form = page.doc.getElementById('form') as HTMLFormElement
        t.equal(host.value, 'fall *back*', 'the value is its text')
        t.equal(host.textContent, 'fall *back*', 'the host shows it')
        t.equal(new page.win.FormData(form).get('note'), 'fall *back*',
            'the form has it')
    }
)

const RENDERED = '# Hello\n\n**bold** & <b>\n\n- one\n- two\n'

onEveryPage(
    'server-rendered markup hydrates',
    '<form id="form">' +
        MarkdownArea.render(
            {},
            { attrs:{ id:'server', name:'body' }, children:RENDERED }
        ) +
        '</form>',
    async (t, page) => {
        await nextFrame()
        const host = page.host('server')
        const form = page.doc.getElementById('form') as HTMLFormElement
        const nodes = page.parsed('server')
        t.equal(host.value, RENDERED, 'the host has the rendered value')
        t.ok(nodes.length > 0, 'the parser made nodes in the host')
        t.ok(nodes.every(node => host.contains(node)),
            'every parsed node is still in the host')
        t.equal(new page.win.FormData(form).get('body'), RENDERED,
            'the form has the value')
    }
)

/** Focus the host with this value and selection, as a user left it. */
async function select (
    host:MdArea,
    value:string,
    start:number,
    end:number
):Promise<void> {
    host.value = value
    host.focus()
    host.setSelectionRange(start, end)
    await nextTask()
}

/** The `input` events that reach a listener on the host from now on. */
function inputs (host:MdArea):Event[] {
    const events:Event[] = []
    host.addEventListener('input', event => events.push(event))
    return events
}

onEveryPage(
    'typing is one input and one undo step',
    '<markdown-area id="a"></markdown-area>',
    async (t, page, twin) => {
        const host = page.host('a')
        await select(twin.host('a'), 'one', 3, 3)
        typeText(twin, ' two')

        await select(host, 'one', 3, 3)
        const events = inputs(host)
        typeText(page, ' two')
        t.equal(host.value, 'one two', 'the text is typed in')
        t.equal(host.selectionStart, 7, 'the caret is after it')
        t.equal(events.length, 1, 'exactly one input event fired')

        await nextFrame()
        sameAsTwin(t, host, twin.host('a'), 'typed')
        undo(host)
        t.equal(host.value, 'one', 'undo brings the value back')
    }
)

onEveryPage(
    'a script edit of two lines is one input',
    '<markdown-area id="a"></markdown-area>',
    async (t, page, twin) => {
        const host = page.host('a')
        await select(twin.host('a'), 'XY', 1, 1)
        twin.doc.execCommand('insertText', false, 'aa\naa')

        await select(host, 'XY', 1, 1)
        const events = inputs(host)
        page.doc.execCommand('insertText', false, 'aa\naa')
        t.equal(host.value, 'Xaa\naaY', 'the lines are inserted')
        t.equal(events.length, 1, 'exactly one input event fired')

        await nextFrame()
        sameAsTwin(t, host, twin.host('a'), 'script edit')
    }
)

onEveryPage(
    'a line break typed at the end',
    '<markdown-area id="a"></markdown-area>',
    async (t, page, twin) => {
        for (const each of [page, twin]) {
            await select(each.host('a'), 'a', 1, 1)
            typeText(each, '\n')
        }
        t.ok(page.host('a').value !== 'a', 'the break is in the value')
        t.equal(page.host('a').value, twin.host('a').value,
            'the value is the same as on a plain page')
    }
)

const COMMANDS:FormatCommand[] = [
    'bold',
    'italic',
    'underline',
    'code',
    'link',
    'heading',
    'quote',
    'unordered-list',
    'ordered-list',
    'task-list'
]

for (const command of COMMANDS) {
    onEveryPage(
        `format ${command}`,
        '<markdown-area id="a"></markdown-area>',
        async (t, page, twin) => {
            const host = page.host('a')
            const other = twin.host('a')
            await select(other, 'word', 0, 4)
            other.format(command)
            const selection = [other.selectionStart, other.selectionEnd]

            await select(host, 'word', 0, 4)
            t.equal(host.format(command), true, 'the command ran')
            t.ok(host.value !== 'word', 'it changed the value')
            t.equal(host.value, other.value, 'the value is the same')
            t.deepEqual([host.selectionStart, host.selectionEnd],
                selection, 'the selection is the same')

            await nextFrame()
            sameAsTwin(t, host, other, command)
            undo(host)
            t.equal(host.value, 'word', 'undo brings the value back')
        }
    )
}

/** Put the host in an XML document that is not XHTML. */
function intoXml (page:FixturePage, host:MdArea):void {
    const xml = page.doc.implementation.createDocument(null, 'root')
    xml.documentElement.appendChild(host)
}

/** Register a test on two plain pages, a host's and its twin's. */
function onTwoPages (
    what:string,
    body:string,
    run:(
        t:Test,
        page:FixturePage,
        twin:FixturePage
    ) => Promise<void>
):void {
    test(`XML document: ${what}`, async t => {
        const page = await openPage({ body })
        try {
            const twin = await openPage({ body })
            try {
                await run(t, page, twin)
                t.deepEqual(page.errors, [], 'no errors')
                t.deepEqual(twin.errors, [], 'no errors on the twin')
            } finally {
                twin.close()
            }
        } finally {
            page.close()
        }
    })
}

/** Each a value, and what is typed at its end. */
const FIRST_IN_XML = [
    { name:'on an empty last line', value:'a\n', typed:'b' },
    { name:'a line break', value:'a', typed:'\n' }
]

for (const { name, value, typed } of FIRST_IN_XML) {
    onTwoPages(
        `a host first connected there, then typed in: ${name}`,
        '',
        async (t, page, twin) => {
            const host = page.doc.createElement('markdown-area') as MdArea
            host.value = value
            intoXml(page, host)
            await nextFrame()
            t.equal(host.value, value, 'it keeps its value there')
            t.equal(host.textContent, value, 'it shows it')
            t.ok(host.hasAttribute('contenteditable'), 'it is editable')
            page.doc.body.appendChild(host)

            const other = twin.doc.createElement('markdown-area') as MdArea
            other.value = value
            twin.doc.body.appendChild(other)
            await nextFrame()

            const pairs:Array<[FixturePage, MdArea]> = [
                [twin, other],
                [page, host]
            ]
            for (const [each, area] of pairs) {
                area.focus()
                area.setSelectionRange(value.length, value.length)
                await nextTask()
                typeText(each, typed)
            }
            if (typed === 'b') {
                t.equal(host.value, 'a\nb', 'the text is on that line')
            }
            t.equal(host.value, other.value, 'the same value as the twin')

            await nextFrame()
            sameAsTwin(t, host, other, 'typed')
        }
    )
}

onTwoPages(
    'a value written there is kept',
    '<markdown-area id="a">one **two**</markdown-area>',
    async (t, page, twin) => {
        const value = 'set in xml *x*'
        const host = page.host('a')
        intoXml(page, host)
        host.value = value
        t.equal(host.value, value, 'the value reads back')
        await nextFrame()
        t.equal(host.textContent, value, 'the host shows it')

        page.doc.body.appendChild(host)
        twin.host('a').value = value
        await nextFrame()
        t.equal(host.value, value, 'it keeps the value on the page')
        sameAsTwin(t, host, twin.host('a'), 'moved back')
    }
)

onTwoPages(
    'an edited host goes there and back',
    '<markdown-area id="a">moved **bold**</markdown-area>',
    async (t, page, twin) => {
        const host = page.host('a')
        const other = twin.host('a')
        const value = 'moved! **bold**'
        const type = async (each:FixturePage, at:number, text:string) => {
            const area = each.host('a')
            area.focus()
            area.setSelectionRange(at, at)
            await nextTask()
            typeText(each, text)
            await nextFrame()
        }

        await type(twin, 5, '!')
        await type(page, 5, '!')
        intoXml(page, host)
        await nextFrame()
        t.equal(host.value, value, 'it keeps the edit there')
        page.doc.body.appendChild(host)
        await nextFrame()
        t.equal(host.value, value, 'and back on the page')
        sameAsTwin(t, host, other, 'moved back')

        await type(twin, value.length, '?')
        const events = inputs(host)
        await type(page, value.length, '?')
        t.equal(host.value, value + '?', 'the text is typed in')
        t.equal(events.length, 1, 'exactly one input event fired')
        sameAsTwin(t, host, other, 'typed')

        undo(other)
        undo(host)
        await nextFrame()
        t.equal(host.value, value, 'undo takes the typing back')
        sameAsTwin(t, host, other, 'undone')

        for (const area of [other, host]) {
            area.focus()
            area.setSelectionRange(0, 5)
            await nextTask()
            t.equal(area.format('bold'), true, 'the command ran')
            await nextFrame()
        }
        t.ok(host.value !== value, 'it changed the value')
        sameAsTwin(t, host, other, 'formatted')
    }
)

// The browser logs a console error of its own for a real refusal, which
// fails a tapout run, so the page's `createPolicy` is replaced.
const REFUSE = `trustedTypes.createPolicy = function () {
    throw new TypeError('refused by the page')
};`

/**
 * Register a test on a page that enforces Trusted Types and refuses the
 * policy, beside a twin on a plain page. However the hosts are used, the
 * page must report the refusal once and see no violation, which any use
 * of an HTML sink would be.
 */
function onRefusingPage (
    what:string,
    body:string,
    run:(
        t:Test,
        page:FixturePage,
        twin:FixturePage
    ) => void|Promise<void>,
    type:PageOptions['type'] = 'html'
):void {
    test(`Trusted Types, policy refused: ${what}`, async t => {
        const page = await openPage({
            type,
            csp:ENFORCE,
            before:REFUSE,
            body
        })
        try {
            const twin = await openPage({ body })
            try {
                await run(t, page, twin)
                t.equal(page.errors.length, 1, 'one error is reported')
                t.ok(page.errors[0]?.includes('markdown-area'),
                    'the error names the policy')
                t.ok(page.errors[0]?.includes('trusted-types'),
                    'the error names the directive')
                t.deepEqual(page.violations, [], 'no violations')
            } finally {
                twin.close()
            }
        } finally {
            page.close()
        }
    })
}

const FOUR_IDS = ['empty', 'text', 'fb', 'server']
const FOUR_HOSTS = '<markdown-area id="empty"></markdown-area>' +
    '<markdown-area id="text">hello **bold**</markdown-area>' +
    '<form id="form"><markdown-area id="fb" name="note">' +
    '<textarea>fall *back*</textarea></markdown-area>' +
    MarkdownArea.render(
        {},
        { attrs:{ id:'server', name:'body' }, children:RENDERED }
    ) +
    '</form>'

onRefusingPage(
    'every host keeps its text',
    FOUR_HOSTS,
    (t, page, twin) => {
        for (const id of FOUR_IDS) {
            const host = page.host(id)
            t.equal(host.value, twin.host(id).value, `${id}: same value`)
            t.equal(host.textContent, twin.host(id).value,
                `${id}: the host shows it`)
        }

        const form = page.doc.getElementById('form') as HTMLFormElement
        const data = new page.win.FormData(form)
        t.equal(data.get('note'), 'fall *back*', 'the form has one value')
        t.equal(data.get('body'), RENDERED, 'and the other')
    }
)

onRefusingPage(
    'default text takes typing',
    FOUR_HOSTS,
    async (t, page) => {
        const host = page.host('text')
        host.focus()
        host.setSelectionRange(host.value.length, host.value.length)
        await nextTask()
        typeText(page, '!')
        t.equal(host.value, 'hello **bold**!', 'the text is typed in')

        await nextFrame()
        t.equal(host.textContent, 'hello **bold**!', 'the host shows it')
    }
)

onRefusingPage(
    'a value written to each host is shown',
    FOUR_HOSTS,
    async (t, page) => {
        for (const id of FOUR_IDS) {
            page.host(id).value = `**new** ${id}\n`
            t.equal(page.host(id).value, `**new** ${id}\n`,
                `${id}: the value reads back`)
        }
        await nextFrame()
        for (const id of FOUR_IDS) {
            t.equal(page.host(id).textContent, `**new** ${id}\n`,
                `${id}: the host shows it`)
        }
    }
)

onRefusingPage(
    'typing is one input',
    '<markdown-area id="a"></markdown-area>',
    async (t, page) => {
        const host = page.host('a')
        await select(host, 'one', 3, 3)
        const events = inputs(host)
        typeText(page, ' two')
        t.equal(host.value, 'one two', 'the text is typed in')
        t.equal(events.length, 1, 'exactly one input event fired')

        await nextFrame()
        t.equal(host.textContent, 'one two', 'the host shows it')
        t.equal(host.selectionStart, 7, 'the caret is after it')
    }
)

onRefusingPage(
    'a format command and undo',
    '<markdown-area id="a"></markdown-area>',
    async (t, page, twin) => {
        const host = page.host('a')
        const other = twin.host('a')
        await select(other, 'one', 0, 3)
        other.format('bold')
        const formatted = other.value
        await nextFrame()
        undo(other)

        await select(host, 'one', 0, 3)
        t.equal(host.format('bold'), true, 'the command ran')
        t.ok(host.value !== 'one', 'it changed the value')
        t.equal(host.value, formatted, 'the value is the same')

        await nextFrame()
        t.equal(host.textContent, formatted, 'the host shows it')
        undo(host)
        t.equal(host.value, other.value, 'undo gives the same value')
        t.equal(host.value, 'one', 'which is the one before the command')
    }
)

onRefusingPage(
    'a script edit of two lines is one input',
    '<markdown-area id="a"></markdown-area>',
    async (t, page) => {
        const host = page.host('a')
        await select(host, 'XY', 1, 1)
        const events = inputs(host)
        page.doc.execCommand('insertText', false, 'aa\naa')
        t.equal(host.value, 'Xaa\naaY', 'the lines are inserted')
        t.equal(events.length, 1, 'exactly one input event fired')

        await nextFrame()
        t.equal(host.textContent, 'Xaa\naaY', 'the host shows them')
    }
)

onRefusingPage(
    'typing on the last line',
    '<markdown-area id="a"></markdown-area>',
    async (t, page, twin) => {
        for (const each of [twin, page]) {
            await select(each.host('a'), 'a\n', 2, 2)
            typeText(each, 'b')
        }
        t.equal(page.host('a').value, 'a\nb', 'the text is on that line')
        t.equal(page.host('a').value, twin.host('a').value,
            'as on a plain page')

        await nextFrame()
        t.equal(page.host('a').textContent, 'a\nb', 'the host shows it')
    }
)

onRefusingPage(
    'elements the page adds become text, and the caret stays',
    '<markdown-area id="a"></markdown-area>',
    async (t, page) => {
        const host = page.host('a')
        await select(host, 'one', 2, 2)
        const added = page.doc.createElement('b')
        added.textContent = 'two'
        host.prepend(added)

        await nextFrame()
        t.equal(host.value, 'twoone', 'the text is in the value')
        t.equal(host.textContent, 'twoone', 'the host shows it')
        t.ok(!host.contains(added), 'the element is gone')
        t.equal(host.selectionStart, 5, 'the caret is at its character')
    }
)

// Only an XML document can hold a CDATA section. It is no Text node, and
// the host's offsets count Text nodes.
onRefusingPage(
    'a default in a CDATA section takes a selection and typing',
    '',
    async (t, page) => {
        const host = page.doc.createElement('markdown-area') as MdArea
        host.append(page.doc.createCDATASection('a **b**'))
        page.doc.body.append(host)
        t.equal(host.value, 'a **b**', 'the host has the default text')

        host.focus()
        host.setSelectionRange(3, 3)
        t.equal(host.selectionStart, 3, 'the caret is where it was put')
        await nextTask()
        typeText(page, 'X')
        t.equal(host.value, 'a *X*b**', 'the text is typed at the caret')

        await nextFrame()
        t.equal(host.textContent, 'a *X*b**', 'the host shows it')
        t.equal(host.selectionStart, 4, 'the caret is after it')
    },
    'xhtml'
)
