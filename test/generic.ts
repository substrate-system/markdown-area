/**
 * The generic entry on a page that runs alien-signals.
 *
 * The signal engine is page-global, so this suite has its own bundle.
 * It checks behavior that goes through the setup's prop effects.
 */
import { test, GLOBAL_TEST_RUNNER } from '@substrate-system/tapzero'
import { waitFor } from '@substrate-system/dom'
import './_alien-engine.js'
import '../src/generic.js'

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

type MdArea = HTMLElement&{
    value:string;
    validity:ValidityState;
    setSelectionRange(start:number, end:number):void;
}

// Taken before the first host wraps `execCommand`, so a command run with
// it is a plain browser edit, as a keystroke is.
const userEdit = Document.prototype.execCommand.bind(document)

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

async function host (id:string, attrs = '', text = ''):Promise<MdArea> {
    document.body.insertAdjacentHTML(
        'beforeend',
        `<markdown-area id="${id}" ${attrs}>${text}</markdown-area>`
    )
    return await waitFor('#' + id) as MdArea
}

function editable (el:HTMLElement):boolean {
    return el.getAttribute('contenteditable') === 'plaintext-only'
}

test('a readonly host becomes editable when readonly is removed',
    async t => {
        const el = await host('gen-ro', 'readonly', 'abc')
        t.ok(!editable(el), 'a readonly host is not editable')
        el.removeAttribute('readonly')
        t.ok(editable(el), 'editable once readonly is removed')
        el.setAttribute('readonly', '')
        t.ok(!editable(el), 'not editable once readonly is set again')
        el.remove()
    })

test('a disabled host becomes editable when disabled is removed',
    async t => {
        const el = await host('gen-dis', 'disabled', 'abc')
        t.ok(!editable(el), 'a disabled host is not editable')
        el.removeAttribute('disabled')
        await new Promise(resolve => setTimeout(resolve, 0))
        t.ok(editable(el), 'editable once disabled is removed')
        el.remove()
    })

test('required changes validity as it is written', async t => {
    const el = await host('gen-req')
    t.ok(!el.validity.valueMissing, 'an empty host is not missing')
    el.setAttribute('required', '')
    t.ok(el.validity.valueMissing, 'missing once required is set')
    el.removeAttribute('required')
    t.ok(!el.validity.valueMissing, 'not missing once it is removed')
    el.remove()
})

test('maxlength changes validity as it is written', async t => {
    const el = await host('gen-max', '', 'abcd')
    t.ok(!el.validity.tooLong, 'no maxlength, not too long')
    el.setAttribute('maxlength', '2')
    t.ok(el.validity.tooLong, 'too long over maxlength')
    el.setAttribute('maxlength', '4')
    t.ok(!el.validity.tooLong, 'not too long at maxlength')
    el.remove()
})

test('a name change reaches FormData', async t => {
    document.body.insertAdjacentHTML(
        'beforeend',
        '<form id="gen-form">' +
            '<markdown-area id="gen-name" name="a">hello</markdown-area>' +
        '</form>'
    )
    const el = await waitFor('#gen-name') as MdArea
    const form = document.getElementById('gen-form') as HTMLFormElement
    t.equal(new FormData(form).get('a'), 'hello', 'the value is under a')
    el.setAttribute('name', 'b')
    const fd = new FormData(form)
    t.equal(fd.get('b'), 'hello', 'the value is under the new name')
    t.ok(!fd.has('a'), 'the old name is gone')
    el.remove()
    form.remove()
})

test('an edit and an undo restore the previous value', async t => {
    const el = await host('gen-undo', '', 'abc')
    el.focus()
    el.setSelectionRange(3, 3)
    await new Promise(resolve => setTimeout(resolve, 0))
    userEdit('insertText', false, 'd')
    t.equal(el.value, 'abcd', 'the edit lands')
    el.dispatchEvent(undoKey())
    t.equal(el.value, 'abc', 'undo restores the previous value')
    el.remove()
})
