/**
 * The markdown area rendered by Preact, as in a single-page app.
 *
 * This bundle does NOT import `microtags/render-support`. A Preact SPA
 * imports the component and nothing else, so these tests run the same
 * way.
 */
import { test, GLOBAL_TEST_RUNNER } from '@substrate-system/tapzero'
import { waitFor } from '@substrate-system/dom'
import { h, render, type ComponentChildren } from 'preact'
import { useState } from 'preact/hooks'
import htm from 'htm'
import { signal } from '@preact/signals'
import { define } from 'microtags/generic'
import './_app-engine.js'
import './_early-host.js'
import '../src/index.js'

const html = htm.bind(h)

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
    defaultValue:string;
    setSelectionRange(start:number, end:number):void;
}

/**
 * A fresh mount point. Every test renders into its own root and
 * removes it when done, because all tests share one document.
 */
function mountPoint ():HTMLElement {
    const root = document.createElement('div')
    document.body.appendChild(root)
    return root
}

function unmount (root:HTMLElement):void {
    render(null, root)
    root.remove()
}

/**
 * Let Preact flush a state update and the element re-style.
 */
function settle ():Promise<void> {
    return new Promise(resolve => {
        setTimeout(() => {
            requestAnimationFrame(() => resolve())
        }, 0)
    })
}

/**
 * Type at the end of the value, as a user would.
 */
function typeAtEnd (el:MdArea, text:string):void {
    el.focus()
    el.setSelectionRange(el.value.length, el.value.length)
    document.execCommand('insertText', false, text)
}

test('a host in the page before the import upgrades', async t => {
    const el = await waitFor('#pr-early') as MdArea
    t.equal(el.value, 'early', 'its text should be the value')
    t.equal(
        el.getAttribute('contenteditable'),
        'plaintext-only',
        'the host should be set up as an editor'
    )

    typeAtEnd(el, '!')
    t.equal(el.value, 'early!', 'typing should change the value')

    el.setAttribute('required', '')
    el.value = ''
    t.ok(
        (el as unknown as { validity:ValidityState }).validity.valueMissing,
        'a required attribute should apply'
    )

    el.remove()
})

test('an empty markdown area rendered by Preact is editable',
    async t => {
        const root = mountPoint()
        render(html`<markdown-area id="pr-empty" />`, root)

        const el = await waitFor('#pr-empty') as MdArea
        t.equal(
            el.getAttribute('contenteditable'),
            'plaintext-only',
            'the host should be set up as an editor'
        )
        t.equal(el.value, '', 'the value should be empty')

        typeAtEnd(el, 'hi')
        t.equal(el.value, 'hi', 'typing should change the value')

        unmount(root)
    })

test('a value prop is the value on the first render', async t => {
    const root = mountPoint()
    render(
        html`<markdown-area id="pr-value" value=${'hello **world**'} />`,
        root
    )

    const el = await waitFor('#pr-value') as MdArea
    t.equal(el.value, 'hello **world**', 'value should come from the prop')
    t.equal(
        el.getAttribute('value'),
        null,
        'the value should not be written as an attribute'
    )
    t.ok(
        el.children.length > 0,
        'the value should be rendered as a styled preview'
    )

    unmount(root)
})

test('a value prop keeps leading newlines across renders', async t => {
    const root = mountPoint()
    const first = '\nfirst'
    const second = '\n\nsecond'
    render(html`<markdown-area id="pr-leading-newlines" value=${first} />`,
        root)
    const el = await waitFor('#pr-leading-newlines') as MdArea
    t.equal(el.value, first, 'the value set before setup survives')

    render(html`<markdown-area id="pr-leading-newlines" value=${second} />`,
        root)
    t.equal(el.value, second, 'the connected host keeps both newlines')
    el.remove()
    unmount(root)
})

test('a defaultValue prop is the default and the initial value',
    async t => {
        const root = mountPoint()
        render(html`<form id="pr-default-form">
            <markdown-area
                id="pr-default"
                name="body"
                defaultValue=${'# Title'}
            />
        </form>`, root)

        const el = await waitFor('#pr-default') as MdArea
        const form = root.querySelector('form')!
        t.equal(el.defaultValue, '# Title', 'defaultValue from the prop')
        t.equal(el.value, '# Title', 'value starts at the default')

        typeAtEnd(el, '!')
        t.equal(el.value, '# Title!', 'typing changes the value')

        form.reset()
        t.equal(el.value, '# Title', 'reset restores the default')

        unmount(root)
    })

test('onInput is called once per edit, with the new value',
    async t => {
        const root = mountPoint()
        const seen:string[] = []
        render(html`<markdown-area
            id="pr-input"
            onInput=${(ev:Event) => {
                seen.push((ev.target as MdArea).value)
            }}
        />`, root)

        const el = await waitFor('#pr-input') as MdArea
        typeAtEnd(el, 'a')
        typeAtEnd(el, 'b')

        t.deepEqual(seen, ['a', 'ab'], 'one call per edit')

        unmount(root)
    })

test('onInput sees the value after maxlength trims it', async t => {
    const root = mountPoint()
    const seen:string[] = []
    render(html`<markdown-area
        id="pr-maxlength"
        maxlength="3"
        value=${'ab'}
        onInput=${(ev:Event) => {
            seen.push((ev.target as MdArea).value)
        }}
    />`, root)

    const el = await waitFor('#pr-maxlength') as MdArea
    typeAtEnd(el, 'cde')

    t.equal(el.value, 'abc', 'the value is trimmed to maxlength')
    t.deepEqual(seen, ['abc'], 'the handler only sees the trimmed value')

    unmount(root)
})

test('a controlled area keeps state and the element in sync',
    async t => {
        const root = mountPoint()
        let renders = 0
        let setText:(s:string) => void = () => {}

        function Editor () {
            const [text, _setText] = useState('start')
            setText = _setText
            renders++
            return html`<div>
                <markdown-area
                    id="pr-controlled"
                    value=${text}
                    onInput=${(ev:Event) => {
                        _setText((ev.target as MdArea).value)
                    }}
                />
                <output id="pr-controlled-out">${text}</output>
            </div>`
        }

        render(html`<${Editor} />`, root)
        const el = await waitFor('#pr-controlled') as MdArea
        const out = root.querySelector('output')!
        t.equal(el.value, 'start', 'initial value from state')

        const before = renders
        typeAtEnd(el, ' *more*')
        await settle()
        t.ok(renders > before, 'typing re-rendered the app')
        t.equal(out.textContent, 'start *more*', 'state follows typing')
        t.equal(el.value, 'start *more*', 'the re-render kept the value')

        typeAtEnd(el, '!')
        await settle()
        t.equal(
            el.value,
            'start *more*!',
            'the caret survived the re-render, so typing appends'
        )

        setText('replaced')
        await settle()
        t.equal(el.value, 'replaced', 'a state change sets the value')

        unmount(root)
    })

test('a bound value follows a script insert and its undo', async t => {
    const root = mountPoint()
    let inputs = 0

    function Editor () {
        const [text, setText] = useState('ab')
        return html`<div>
            <markdown-area
                id="pr-script-edit"
                value=${text}
                onInput=${(ev:Event) => {
                    inputs++
                    setText((ev.target as MdArea).value)
                }}
            />
            <output>${text}</output>
        </div>`
    }

    render(html`<${Editor} />`, root)
    const el = await waitFor('#pr-script-edit') as MdArea
    const out = root.querySelector('output')!

    el.focus()
    el.setSelectionRange(2, 2)
    document.execCommand('insertText', false, '\n![alt](a.png)\n')
    await settle()
    t.equal(el.value, 'ab\n![alt](a.png)\n', 'the insert landed')
    t.equal(out.textContent, el.value, 'state follows the insert')
    t.equal(inputs, 1, 'onInput ran once for the insert')

    const mac = navigator.platform.includes('Mac')
    el.dispatchEvent(new KeyboardEvent('keydown', {
        key:'z',
        ctrlKey:!mac,
        metaKey:mac,
        bubbles:true,
        cancelable:true,
    }))
    await settle()
    t.equal(el.value, 'ab', 'undo removed the insert')
    t.equal(out.textContent, 'ab', 'state follows the undo')

    unmount(root)
})

test('re-rendering a parent leaves an uncontrolled value alone',
    async t => {
        const root = mountPoint()
        let bump:() => void = () => {}

        function Page () {
            const [count, setCount] = useState(0)
            bump = () => setCount(count + 1)
            return html`<section>
                <p>renders: ${count}</p>
                <markdown-area id="pr-uncontrolled" />
            </section>`
        }

        render(html`<${Page} />`, root)
        const el = await waitFor('#pr-uncontrolled') as MdArea
        typeAtEnd(el, 'typed')

        bump()
        await settle()
        t.equal(el.value, 'typed', 'the value survives a parent render')

        unmount(root)
    })

test('readonly, disabled and placeholder props follow state',
    async t => {
        const root = mountPoint()
        const view = (props:{
            readonly?:boolean;
            disabled?:boolean;
            placeholder?:string;
        }) => html`<form>
            <markdown-area
                id="pr-attrs"
                readonly=${props.readonly}
                disabled=${props.disabled}
                placeholder=${props.placeholder}
            />
        </form>`

        render(view({ placeholder:'Write here' }), root)
        const el = await waitFor('#pr-attrs') as MdArea
        t.equal(
            el.getAttribute('contenteditable'),
            'plaintext-only',
            'editable by default'
        )
        t.equal(
            el.getAttribute('placeholder'),
            'Write here',
            'the placeholder reaches the host'
        )

        render(view({ readonly:true }), root)
        await settle()
        t.equal(
            el.getAttribute('contenteditable'),
            null,
            'readonly turns editing off'
        )

        render(view({ readonly:false, disabled:true }), root)
        await settle()
        t.equal(
            el.getAttribute('contenteditable'),
            null,
            'disabled turns editing off'
        )

        render(view({}), root)
        await settle()
        t.equal(
            el.getAttribute('contenteditable'),
            'plaintext-only',
            'editable again with neither prop'
        )

        unmount(root)
    })

test('a named area submits its value with a Preact form', async t => {
    const root = mountPoint()
    render(html`<form>
        <markdown-area id="pr-form" name="body" value=${'**hi**'} />
    </form>`, root)

    const el = await waitFor('#pr-form') as MdArea
    const form = root.querySelector('form')!
    t.equal(
        new FormData(form).get('body'),
        '**hi**',
        'FormData has the value'
    )

    typeAtEnd(el, '!')
    t.equal(
        new FormData(form).get('body'),
        '**hi**!',
        'FormData follows typing'
    )

    unmount(root)
})

test('conditionally rendering an area mounts and unmounts it',
    async t => {
        const root = mountPoint()
        const errors:string[] = []
        const onError = (ev:ErrorEvent) => { errors.push(ev.message) }
        window.addEventListener('error', onError)

        const view = (show:boolean, children?:ComponentChildren) =>
            html`<main>
                ${show ?
                    html`<markdown-area id="pr-toggle" value=${'x'} />` :
                    null}
                ${children}
            </main>`

        render(view(true), root)
        const el = await waitFor('#pr-toggle') as MdArea
        t.equal(el.value, 'x', 'mounted with its value')

        render(view(false, html`<p>gone</p>`), root)
        await settle()
        t.equal(
            root.querySelector('markdown-area'),
            null,
            'unmounted'
        )

        render(view(true), root)
        const again = await waitFor('#pr-toggle') as MdArea
        t.equal(again.value, 'x', 'mounted again with its value')

        window.removeEventListener('error', onError)
        t.deepEqual(errors, [], 'no errors were thrown')

        unmount(root)
    })

test('an app component and the area share the app\'s engine',
    async t => {
        // The app's own signal, from `@preact/signals`, drives an effect
        // in the app's component, which writes an attribute that the
        // area follows with an effect of its own.
        const locked = signal(false)
        define('pr-lock-switch').setup(ctx => {
            ctx.effect(() => {
                const target = document.getElementById(
                    ctx.host.getAttribute('for') ?? ''
                )
                target?.toggleAttribute('readonly', locked.value)
            })
        })

        const el = document.createElement('markdown-area') as MdArea
        el.id = 'pr-shared-engine'
        document.body.appendChild(el)
        await waitFor('#pr-shared-engine')

        const lock = document.createElement('pr-lock-switch')
        lock.id = 'pr-lock-switch'
        lock.setAttribute('for', el.id)
        document.body.appendChild(lock)
        await waitFor('#pr-lock-switch')

        t.equal(
            el.getAttribute('contenteditable'),
            'plaintext-only',
            'the area should start editable'
        )

        locked.value = true
        t.ok(el.hasAttribute('readonly'),
            'the app signal should reach the component effect')
        t.equal(el.getAttribute('contenteditable'), null,
            'the area should stop being editable in the same task')

        locked.value = false
        t.equal(el.getAttribute('contenteditable'), 'plaintext-only',
            'the area should be editable again')

        lock.remove()
        el.remove()
    })
