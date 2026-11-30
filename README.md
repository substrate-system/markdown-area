# Markdown Area
[![tests](https://img.shields.io/github/actions/workflow/status/substrate-system/markdown-area/nodejs.yml?style=flat-square)](https://github.com/substrate-system/markdown-area/actions/workflows/nodejs.yml)
[![types](https://img.shields.io/npm/types/@substrate-system/markdown-area?style=flat-square)](README.md)
[![module](https://img.shields.io/badge/module-ESM%2FCJS-blue?style=flat-square)](README.md)
[![install size](https://flat.badgen.net/packagephobia/install/@substrate-system/markdown-area?cache-control=no-cache)](https://packagephobia.com/result?p=@substrate-system/markdown-area)
[![GZip size](https://flat.badgen.net/bundlephobia/minzip/@substrate-system/markdown-area)](https://bundlephobia.com/package/@substrate-system/markdown-area)
[![semantic versioning](https://img.shields.io/badge/semver-2.0.0-blue?logo=semver&style=flat-square)](https://semver.org/)
[![Common Changelog](https://nichoth.github.io/badge/common-changelog.svg)](./CHANGELOG.md)
[![license](https://img.shields.io/badge/license-Big_Time-blue?style=flat-square)](LICENSE)


Web component for Markdown input, `markdown-area`. Like the `textarea` HTML
element, but redesigned for Markdown as input.

As you type, the value is shown as a live preview: headings are
larger, emphasis is italic, strong emphasis is bold, code is in a code
font, and so on, while every marker stays visible, dimmed. What you
see is exactly the text you are editing, formatted.

The element is a real form control: it submits its value under its
`name`, supports `required`, `minlength`, `maxlength`, `disabled` and
`readonly`, resets with its form, and fires native `input` and
`change` events. The value is always plain Markdown text; the element
never outputs HTML.

[See a live demo](https://substrate-system.github.io/markdown-area/)

<details><summary><h2>Contents</h2></summary>

<!-- toc -->

- [Install](#install)
- [Browser support](#browser-support)
- [Getting started](#getting-started)
  * [ESM and Common JS](#esm-and-common-js)
- [Default value](#default-value)
  * [The fallback textarea](#the-fallback-textarea)
- [Attributes](#attributes)
  * [Not supported](#not-supported)
- [Properties](#properties)
- [Methods](#methods)
  * [Selection](#selection)
  * [Programmatic changes](#programmatic-changes)
- [Keyboard](#keyboard)
- [Events](#events)
- [Forms](#forms)
  * [The submit shortcut](#the-submit-shortcut)
- [Markdown dialect](#markdown-dialect)
  * [Underline-bold](#underline-bold)
- [Server rendering](#server-rendering)
- [Preact](#preact)
- [Code highlighting](#code-highlighting)
  * [The Prism adapter](#the-prism-adapter)
  * [Load ahead of time](#load-ahead-of-time)
  * [Token colors](#token-colors)
  * [Write your own highlighter](#write-your-own-highlighter)
- [CSS](#css)
  * [Import CSS](#import-css)
  * [Span classes](#span-classes)
  * [Colors](#colors)
  * [Height](#height)
  * [Avoid a flash of undefined content](#avoid-a-flash-of-undefined-content)
- [Pre-built files](#pre-built-files)
- [Develop](#develop)

<!-- tocstop -->

</details>

## Install

This package installs as an npm module and works in any module
loader or bundler:

```sh
npm i -S @substrate-system/markdown-area
```

## Browser support

Desktop Chrome, Edge and Safari, and Firefox 136 or later. Firefox 136
is the first version with `contenteditable="plaintext-only"`, which
the editing surface depends on.

Mobile browsers (iOS Safari, Android Chrome) are expected to work but
have not been verified yet. See
[docs/manual-testing.md](docs/manual-testing.md).

## Getting started

Import the module once. It calls `customElements.define`, so the tag
works anywhere in the page after that. Import the stylesheet too; the
live preview has no styling without it.

```js
import '@substrate-system/markdown-area'
import '@substrate-system/markdown-area/css'
```

```html
<label for="message">Message</label>
<markdown-area id="message" placeholder="Write some Markdown"></markdown-area>
```

Read the value and listen for changes as you would with a
`<textarea>`:

```js
const area = document.getElementById('message')

area.addEventListener('input', () => {
    console.log(area.value)  // plain Markdown text
})

area.addEventListener('change', () => {
    console.log('committed', area.value)
})
```

The module also exports the element class:

```ts
import { MarkdownArea } from '@substrate-system/markdown-area'

MarkdownArea.TAG  // 'markdown-area'
```

TypeScript users get `document.querySelector('markdown-area')` typed
through `HTMLElementTagNameMap`. The instance properties described
below are added at runtime, so declare the ones you use:

```ts
type MarkdownAreaElement = HTMLElement & {
    value:string;
    defaultValue:string;
    selectionStart:number;
    selectionEnd:number;
    setSelectionRange(start:number, end:number):void;
}

const area = document.querySelector('markdown-area') as MarkdownAreaElement
```

### ESM and Common JS

This exposes ESM and common JS via the
[package.json `exports` field](https://nodejs.org/api/packages.html#exports).

```js
import '@substrate-system/markdown-area'
```

```js
require('@substrate-system/markdown-area')
```

## Default value

As with `<textarea>`, the default value is the element's text
content. There is no `value` attribute.

```html
<markdown-area name="body">
# Hello

Some *emphasis*.
</markdown-area>
```

The default value is read once, when the element upgrades. These rules
apply:

* **One leading newline is dropped**, so the content can start on the
  line after the opening tag. Only the first newline is dropped;
  indentation from the surrounding HTML is kept, as in a `<textarea>`.
* **Text content is parsed as HTML.** A custom element is not a raw
  text element, so `<` and `&` must be escaped as `&lt;` and `&amp;`.
  Unescaped, `<b>hi</b>` becomes a `<b>` element and the default value
  is just `hi`.
* `\r\n` and `\r` line endings become `\n`.

### The fallback textarea

To avoid escaping, and to keep a working form field when the script
never loads, put a `<textarea>` inside the element:

```html
<markdown-area name="body">
    <textarea name="body">
# Hello

Raw <b>tags</b> & ampersands need no escaping here.
    </textarea>
</markdown-area>
```

If a child `<textarea>` exists when the element upgrades, its
`defaultValue` becomes the default value (with one leading newline
dropped), and the textarea is removed. The form submits one value
under `body`, from the markdown area.

If the script never loads, the page keeps an ordinary, named, visible
`<textarea>` that submits with its form. Give the textarea the same
`name` as the host for that reason.

Inside a `<textarea>` the only sequence that needs escaping is the
closing tag itself. Write `</textarea>` in the value as
`&lt;/textarea>`.

If the host has both text and a textarea, the textarea wins.

## Attributes

| Attribute | Behavior |
| --- | --- |
| `name` | Form field name. Without it the element contributes nothing to `FormData`. |
| `required` | `valueMissing` when the value is empty. |
| `minlength` | `tooShort` when the value is non-empty and shorter. |
| `maxlength` | User input beyond the limit is cut off. A longer value set by script is kept and reports `tooLong`. |
| `disabled` | Not editable, not focusable, excluded from `FormData` and from validation. A disabled ancestor `<fieldset>` has the same effect. |
| `readonly` | Not editable but focusable (the element adds `tabindex="0"` if you did not set one), still submitted, excluded from validation. |
| `placeholder` | Shown while empty, and exposed to assistive technology. Never part of the value. |

Changes to `readonly`, `required`, `minlength`, `maxlength` and
`placeholder` apply immediately.

Global attributes stay on the host and survive editing, because the
host is the textbox: `aria-label`, `aria-describedby` and other
`aria-*` attributes, `spellcheck`, `autofocus`, `tabindex`, `lang` and
`dir`. A `<label for>` pointing at the host labels it and focuses it
on click.

### Not supported

These `<textarea>` features have no equivalent:

* The `rows`, `cols`, `wrap`, `dirname` and `autocomplete` attributes.
  Size the element with CSS (see [Height](#height)).
* A `value` attribute. Use text content or a fallback textarea.
* The reflecting properties `disabled`, `readOnly`, `required`,
  `minLength`, `maxLength` and `placeholder`. Use the attributes.
* The properties `rows`, `cols`, `wrap`, `type`, `textLength`,
  `selectionDirection`, `willValidate` and `validationMessage`.
* The `direction` argument to `setSelectionRange()`.

## Properties

| Property | Type | Description |
| --- | --- | --- |
| `value` | `string` | The current value: plain Markdown text, always equal to the host's `textContent`. Setting it normalizes line endings, drops one leading newline, re-renders the preview and clears the undo history. It fires no events. |
| `defaultValue` | `string` | The value restored by `form.reset()`. Set from the element's children on upgrade. Setting it does not change `value`. |
| `name` | `string` | The form field name. Setting it writes the `name` attribute. |
| `form` | `HTMLFormElement\|null` | The associated form. |
| `labels` | `NodeList` | The associated `<label>` elements. |
| `selectionStart` | `number` | The selection start, as a character offset into `value`. |
| `selectionEnd` | `number` | The selection end, as a character offset into `value`. |
| `validity` | `ValidityState` | The current validity state. |

## Methods

| Method | Description |
| --- | --- |
| `setSelectionRange(start, end)` | Select from `start` to `end`. Offsets are clamped to the value length and swapped if reversed. |
| `select()` | Select the whole value. |
| `setRangeText(replacement, start?, end?, selectMode?)` | Replace part of the value, like `<textarea>`. Without `start` and `end` it replaces the selection. `selectMode` is `'select'`, `'start'`, `'end'` or `'preserve'` (default). |
| `checkValidity()` | Returns `true` if the value meets its constraints. Always `true` while `disabled` or `readonly`, as with native controls. |
| `reportValidity()` | Like `checkValidity()`, and shows the browser's validation message when invalid. |
| `setCustomValidity(message)` | Sets a custom error. An empty string clears it. |
| `focus()` | Focuses the element. |

### Selection

Selection offsets count characters in `value`, exactly as in a
`<textarea>`: UTF-16 code units, with each newline counting as one.
The preview's spans never affect offsets.

```js
area.value = 'hello world'
area.focus()
area.setSelectionRange(6, 11)  // selects "world"

area.setRangeText('there', area.selectionStart, area.selectionEnd, 'end')
area.value  // 'hello there'
area.selectionStart  // 11
```

### Programmatic changes

Changes made by script behave like the same changes to a `<textarea>`:

* Setting `value`, calling `setRangeText()` and `form.reset()` fire no
  `input` or `change` event.
* They are not added to the undo history. Setting `value` clears the
  history, so undo cannot go back past it.

## Keyboard

| Keys | Action |
| --- | --- |
| Enter | Insert a newline. Inside a list item, continue the list; on an empty item, end the list. |
| Ctrl/Cmd+B | Toggle `**strong**` around the selection. |
| Ctrl/Cmd+I | Toggle `*emphasis*` around the selection. |
| Ctrl/Cmd+U | Toggle `__underline-bold__` around the selection. |
| Ctrl/Cmd+K | Wrap the selection as `[text](url)` and select `url`. |
| Ctrl/Cmd+Z | Undo. |
| Ctrl/Cmd+Shift+Z, Ctrl/Cmd+Y | Redo. |
| Ctrl/Cmd+Enter | Fire `markdown-area:submit`, then submit the form. |

Formatting toggles off when the same markers already surround the
selection. With an empty selection it inserts a pair of markers with
the caret between them.

List continuation recognizes `-`, `*` and `+` bullets, `1.` and `1)`
numbers (incremented), and task items (a new item starts unchecked).
It keeps the current indentation and does nothing inside a fenced code
block. When the new marker would exceed `maxlength`, Enter inserts a
bare newline if that fits.

The element keeps its own undo history, because rebuilding the preview
discards the browser's. The browser's Edit menu undo and redo use the
same history. Typing groups into one undo step until a pause of half a
second, a word boundary, a newline or a caret move. Paste, deletion,
formatting and list edits are each one step. Undo and redo restore the
selection as well as the value.

```js
area.value = 'hello world'
area.focus()
area.setSelectionRange(6, 11)
// press Ctrl/Cmd+B
area.value  // 'hello **world**'
area.selectionStart  // 8
area.selectionEnd  // 13
// press Ctrl/Cmd+Z
area.value  // 'hello world'
area.selectionStart  // 6
area.selectionEnd  // 11
```

## Events

| Event | When |
| --- | --- |
| `input` | After every change the user makes: typing, deleting, pasting, a formatting shortcut, list continuation, undo or redo. It is a plain bubbling `Event` with the host as target, dispatched after `value` has been updated. It is not an `InputEvent`, so it has no `inputType` or `data`. |
| `change` | When the element loses focus, if the value differs from the value when it gained focus. |
| `markdown-area:submit` | On Ctrl/Cmd+Enter, while the element is editable. Bubbling and cancelable. |

Changes made by script fire no events (see
[Programmatic changes](#programmatic-changes)).

## Forms

The element is a form-associated custom element. Inside a `<form>`, or
linked with the `form` attribute, it behaves like a `<textarea>`:

* `FormData` and form submission include `value` under `name`.
* `form.reset()` restores `defaultValue`.
* Constraint validation blocks submission while the value is invalid,
  and `:invalid` and `:valid` match.
* The browser can restore the value on back/forward navigation.

```html
<form id="post">
    <label for="body">Post</label>
    <markdown-area id="body" name="body" required minlength="10"
        maxlength="2000"></markdown-area>
    <button type="reset">Reset</button>
    <button type="submit">Post</button>
</form>
```

```js
const form = document.getElementById('post')
form.addEventListener('submit', ev => {
    ev.preventDefault()
    const data = new FormData(form)
    data.get('body')  // the Markdown text
})
```

Validation messages come from the element in English.

### The submit shortcut

Ctrl/Cmd+Enter dispatches `markdown-area:submit` on the host. If no
listener cancels it and the element has a form, the element calls
`form.requestSubmit()`, which validates the form and fires `submit` as
a submit button would.

To handle the shortcut yourself, cancel the event:

```js
area.addEventListener('markdown-area:submit', ev => {
    ev.preventDefault()  // the form is not submitted
    sendMessage(area.value)
})
```

To let the form submit natively, do nothing; listen for `submit` on
the form as usual.

## Markdown dialect

The live preview follows
[GitHub Flavored Markdown](https://github.github.com/gfm/), so a value
written here renders the same way in any GFM renderer. It recognizes:

* emphasis (`*a*`, `_a_`), strong (`**a**`), strikethrough (`~~a~~`)
* inline code
* links (`[text](url)`, reference links) and autolinks (`<https://x>`
  and bare URLs)
* ATX headings (`#` to `######`)
* thematic breaks
* fenced code blocks, with the language label shown, and the code
  colored when you install a
  [highlighter](#code-highlighting); indented code blocks are styled
  the same way, never highlighted
* blockquotes, bullet and ordered lists, and task list items, nested
  in any combination

These are shown as plain, unstyled text: setext headings
(`Title` over `===`), tables, raw HTML, images, hard line breaks,
footnotes, and non-GFM syntax such as spoilers (`||a||`) or subtext
(`-# a`). Inline formatting nested inside other inline formatting, as
in `**a *b* c**`, is styled by its outer token only.

### Underline-bold

One deliberate deviation from GFM: `__text__` is shown bold and
underlined, while `**text**` is plain bold. Ctrl/Cmd+U writes it.

A GFM renderer treats both delimiters as strong emphasis, so the
underline is lost after submission but the text is still bold. To keep
it, extend your renderer to tell the delimiters apart. With
[marked](https://marked.js.org/):

```js
import { marked } from 'marked'

marked.use({
    renderer: {
        strong (token) {
            const inner = this.parser.parseInline(token.tokens)
            return token.raw.startsWith('__') ?
                `<strong><u>${inner}</u></strong>` :
                `<strong>${inner}</strong>`
        }
    }
})

marked.parse('__under__ and **bold**')
// '<p><strong><u>under</u></strong> and <strong>bold</strong></p>\n'
```

## Server rendering

`MarkdownArea.render()` returns the same markup the browser builds, so
the styled preview is visible before any JS runs. Import
`microtags/render-support` once, before the component, then pass the
default value as `children` and host attributes as `attrs`:

```ts
import 'microtags/render-support'
import { MarkdownArea } from '@substrate-system/markdown-area'

const html = MarkdownArea.render({}, {
    attrs: { name: 'body', required: '' },
    children: 'Hello **world** & <friends>'
})
// '<markdown-area name="body" required>Hello <span class="md-strong">...'
```

The first argument is the element's props; it has none, so pass `{}`.
The default value is escaped and split into preview spans. Its decoded
text content is exactly the value, with one leading newline dropped.

When the browser loads the module, the element upgrades in place
without re-rendering: `value` and `defaultValue` are the server-rendered
text, and the element becomes editable and joins its form.

Server-rendered markup is not a form field until the script runs. If
the form must work without JavaScript, write a
[fallback textarea](#the-fallback-textarea) instead of calling
`render()`.

## Preact

The element works in a Preact app as a plain tag. Bind it the way you
would bind a `<textarea>`: pass `value` (or `defaultValue`) as a prop
and read `event.target.value` in `onInput`.

```ts
import { html } from 'htm/preact'
import { useState } from 'preact/hooks'
import '@substrate-system/markdown-area'

function Editor () {
    const [text, setText] = useState('Hello **world**')

    return html`<markdown-area
        name="body"
        placeholder="Write some Markdown"
        value=${text}
        onInput=${ev => setText(ev.target.value)}
    />`
}
```

Pass the starting text as `value` or `defaultValue`, not as children.
The element replaces its own children with the styled preview, so
Preact loses track of them: a later change to the children is ignored
or adds stray nodes to the editor.

`readonly`, `disabled`, `required`, `placeholder`, `maxlength` and the
other [attributes](#attributes) can be passed as props.

## Code highlighting

By default a fenced code block shows its code in a code font, in one
color. Install a **highlighter** to color the code of every fenced
block whose opening fence names a language, such as ` ```js `. The
fences and language label look the same as before, and the value is
unchanged. Inline code, indented code and fences with no language are
never highlighted.

There is one highlighter per page, shared by every `markdown-area`
and by server rendering. `useHighlighter(null)` removes it.

### The Prism adapter

The package ships an adapter for [Prism](https://prismjs.com/) v1 as a
separate entry, `@substrate-system/markdown-area/prism`. `prismjs` is
an optional peer dependency, so install it yourself:

```sh
npm i -S prismjs
```

Pages that never import the adapter never download Prism. The adapter
entry contains Prism core and no grammars.

Pass `prism()` one **language loader** per fence name. A loader is a
function that imports a Prism grammar:

```js
import { useHighlighter } from '@substrate-system/markdown-area'
import { prism } from '@substrate-system/markdown-area/prism'

async function loadJs () {
    await import('prismjs/components/prism-clike.js')
    await import('prismjs/components/prism-javascript.js')
}

async function loadTs () {
    await loadJs()
    await import('prismjs/components/prism-typescript.js')
}

async function loadCss () {
    await import('prismjs/components/prism-css.js')
}

async function loadHtml () {
    await import('prismjs/components/prism-markup.js')
}

async function loadJson () {
    await import('prismjs/components/prism-json.js')
}

useHighlighter(prism({
    js: loadJs,
    javascript: loadJs,
    ts: loadTs,
    typescript: loadTs,
    css: loadCss,
    html: loadHtml,
    json: loadJson,
}))
```

A grammar downloads the first time a block in its language appears.
Until it arrives the block is plain; then it re-colors in place,
without moving the caret, firing `input`, or adding an undo step.

The fence name is the first word after the opening fence, so
` ```js title=x ` uses the `js` loader. A name with no loader stays
plain, and so does a name whose loader rejects. A failed load is not
retried.

#### Dependency order

Prism grammars write into a global `Prism` and do not load the
grammars they build on, so each loader must import them first, in
order. TypeScript extends JavaScript, which extends `clike`, so
`loadTs` above imports `clike`, then `javascript`, then `typescript`.
Prism's
[components.json](https://github.com/PrismJS/prism/blob/master/components.json)
lists each grammar's `require` entries. The adapter sets the global
`Prism` when it is imported, so import the adapter before any grammar.

#### Aliases

After a loader resolves, the adapter looks the fence name up in
`Prism.languages`. To accept several names for one language, map them
all to the same loader function, as `js` and `javascript` share
`loadJs` above. Names that share a loader share one download. Each name
must also exist in `Prism.languages`; the stock grammars register
common aliases such as `js`, `ts` and `html`.

### Load ahead of time

`load(lang)` starts loading a language now and resolves once it is
available or has failed. It never rejects. Use it before server
rendering, so the first paint is already highlighted:

```ts
import 'microtags/render-support'
import {
    MarkdownArea,
    useHighlighter
} from '@substrate-system/markdown-area'
import { prism } from '@substrate-system/markdown-area/prism'

const highlighter = prism({ js: loadJs, javascript: loadJs })
useHighlighter(highlighter)
await Promise.all([
    highlighter.load('js'),
    highlighter.load('javascript')
])

const html = MarkdownArea.render({}, {
    children: '```js\nconst x = 1\n```'
})
```

The same call works in the browser, to fetch a grammar before the user
types a block in that language.

### Token colors

The library ships no token colors. Add a Prism theme:

```js
import 'prismjs/themes/prism.css'
```

Or write your own rules for Prism's token classes, scoped to the
element:

```css
markdown-area .md-fenced-code {
    & .token.keyword { color: rebeccapurple; }
    & .token.string { color: seagreen; }
    & .token.comment { color: gray; }
}
```

As with the [span classes](#span-classes), do not change the size of
characters or add generated content.

### Write your own highlighter

Any object with a `highlight` method works:

```ts
import {
    useHighlighter,
    type Highlighter
} from '@substrate-system/markdown-area'

const highlighter:Highlighter = {
    highlight (code, lang) {
        // return HTML, or null to render the block plain
        return null
    },
    // optional: call the listener when a later highlight() call may
    // return something new, so every markdown-area re-colors
    subscribe (listener) {
        return () => {}  // unsubscribe
    }
}

useHighlighter(highlighter)
```

`highlight()` must return HTML whose text content is exactly `code`,
with every character escaped as needed. Its output is inserted as
HTML, so a highlighter that does not escape `<` and `&` turns text the
user typed into markup and corrupts the value the form submits. The
element does not check this. Prism escapes its input, so the Prism
adapter is safe.

## CSS

### Import CSS

```js
import '@substrate-system/markdown-area/css'
```

Or minified:

```js
import '@substrate-system/markdown-area/min/css'
```

All rules are scoped under `markdown-area`.

### Span classes

The preview wraps tokens in spans with these classes. They are part of
the public API and change only in a major version.

| Class | Token |
| --- | --- |
| `md-marker` | Markdown syntax: `**`, `#`, `>`, `- `, `[ ] `, the `[`, `](` and `)` of a link, code fences with their language label |
| `md-em` | Emphasis |
| `md-strong` | Strong emphasis |
| `md-underline-bold` | `__underline-bold__` |
| `md-del` | Strikethrough |
| `md-code` | Inline code |
| `md-link`, `md-autolink` | Links |
| `md-heading` plus `md-h1` to `md-h6` | Headings |
| `md-hr` | Thematic break |
| `md-fenced-code` | Code block, including fences and language label |
| `md-blockquote` | Blockquote |
| `md-list-item`, `md-task-list-item` | List items |

Blocks contain their inline tokens, and container blocks nest, so
`.md-blockquote .md-strong` matches bold text in a quote.

Headings are bold at the same size as the rest of the text. To size
them, target the level classes, for example
`markdown-area .md-h1 { font-size: 1.5em; }`.

Style them with ordinary CSS. Do not change the size of characters
with `display`, `content` or generated text: the value is the text you
see, and anything that adds or hides characters breaks caret
placement. Place toolbars and counters outside the element, never
inside it.

### Colors

Three custom properties set the preview's colors:

| Property | Default | Used for |
| --- | --- | --- |
| `--md-marker-color` | `currentColor` at 40% | Markers, blockquote border |
| `--md-code-bg` | `currentColor` at 8% | Inline code and code block background |
| `--md-link-color` | `LinkText` | Links |

The defaults derive from the text color and system colors, so they
work in light and dark themes. To match your site, set them from your
global color variables:

```css
markdown-area {
    --md-marker-color: var(--gray-500);
    --md-code-bg: var(--gray-100);
    --md-link-color: var(--accent);

    & .md-heading {
        font-family: Georgia, serif;
    }
}
```

### Height

The element grows with its content. Set `max-height` to cap it; past
that it scrolls. `min-height` sets the empty size, as `rows` would on a
`<textarea>`:

```css
markdown-area {
    min-height: 6rem;
    max-height: 20rem;
}
```

### Avoid a flash of undefined content

The stylesheet does **not** hide `markdown-area` before it is defined.
This is an exception to the usual approach (see
[ADR-020](docs/adr/ADR-020-keep-undefined-host-visible.md)): hiding an
undefined element would also hide its fallback textarea, leaving no
way to edit if the script fails. Before upgrade you see the fallback
textarea, the plain default text, or the server-rendered preview,
which is already styled by the stylesheet.

If your page uses several custom elements and you want them to appear
together, hide the page until they are defined:

```html
<html class="reduce-fouce">
```

```css
html.reduce-fouce { opacity: 0; }
```

```js
await Promise.race([
    Promise.allSettled([
        customElements.whenDefined('markdown-area')
    ]),
    // reveal anyway after two seconds
    new Promise(resolve => { setTimeout(resolve, 2000) })
])

document.documentElement.classList.remove('reduce-fouce')
```

Keep the timeout, and add a `<noscript>` override. Without both, a
component that fails to define leaves the page blank:

```html
<noscript>
    <style>html.reduce-fouce { opacity: 1 !important; }</style>
</noscript>
```

## Pre-built files

This package exposes minified JS and CSS files too. Copy them to a
location your web server can serve, then link to them in HTML.

```sh
cp ./node_modules/@substrate-system/markdown-area/dist/index.min.js ./public/markdown-area.min.js
cp ./node_modules/@substrate-system/markdown-area/dist/index.min.css ./public/markdown-area.css
```

```html
<head>
    <link rel="stylesheet" href="./markdown-area.css">
</head>
<body>
    <!-- ... -->
    <script type="module" src="./markdown-area.min.js"></script>
</body>
```

## Develop

```sh
npm start  # the demo page, with every example from this README
npm test
```
