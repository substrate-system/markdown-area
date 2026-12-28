# Markdown Area
[![tests](https://img.shields.io/github/actions/workflow/status/substrate-system/markdown-area/nodejs.yml?style=flat-square)](https://github.com/substrate-system/markdown-area/actions/workflows/nodejs.yml)
[![types](https://img.shields.io/npm/types/@substrate-system/markdown-area?style=flat-square)](README.md)
[![module](https://img.shields.io/badge/module-ESM%2FCJS-blue?style=flat-square)](README.md)
[![install size](https://flat.badgen.net/packagephobia/install/@substrate-system/markdown-area?cache-control=no-cache)](https://packagephobia.com/result?p=@substrate-system/markdown-area)
[![GZip size](https://flat.badgen.net/bundlephobia/minzip/@substrate-system/markdown-area)](https://bundlephobia.com/package/@substrate-system/markdown-area)
[![semantic versioning](https://img.shields.io/badge/semver-2.0.0-blue?logo=semver&style=flat-square)](https://semver.org/)
[![Common Changelog](https://nichoth.github.io/badge/common-changelog.svg)](./CHANGELOG.md)
[![license](https://img.shields.io/badge/license-Big_Time-blue?style=flat-square)](LICENSE)


Web component for Markdown input. Like the `textarea` HTML element,
but redesigned for Markdown.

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
  * [Format commands](#format-commands)
  * [Programmatic changes](#programmatic-changes)
- [Keyboard](#keyboard)
- [Events](#events)
- [Forms](#forms)
  * [The submit shortcut](#the-submit-shortcut)
- [Markdown dialect](#markdown-dialect)
  * [Underline-bold](#underline-bold)
- [Server rendering](#server-rendering)
- [Builds](#builds)
  * [The hydrate build](#the-hydrate-build)
- [Preact](#preact)
- [Signals](#signals)
  * [Another signal engine](#another-signal-engine)
- [Code highlighting](#code-highlighting)
  * [The Prism adapter](#the-prism-adapter)
  * [Load ahead of time](#load-ahead-of-time)
  * [Token colors](#token-colors)
  * [Write your own highlighter](#write-your-own-highlighter)
- [Content Security Policy](#content-security-policy)
- [CSS](#css)
  * [Import CSS](#import-css)
  * [Span classes](#span-classes)
  * [Colors](#colors)
  * [Height](#height)
  * [Avoid a flash of undefined content](#avoid-a-flash-of-undefined-content)
- [Pre-built files](#pre-built-files)
- [Develop](#develop)
- [Test](#test)
  * [Bombadil](#bombadil)
  * [Hegel](#hegel)

<!-- tocstop -->

</details>

## Install

```sh
npm i -S @substrate-system/markdown-area
```

## Browser support

Desktop Chrome, Edge and Safari, and Firefox 136 or later. Firefox 136
is the first version with `contenteditable="plaintext-only"`, which
the editing surface depends on.

Mobile browsers (iOS Safari, Android Chrome) are expected to work but
have not been verified yet.

The element also works inside a shadow root, in another document such
as an iframe's, and after it is adopted from one document into another.
That includes a page served as `application/xhtml+xml`, and a move into
an XML document and back. Typing needs a document with a window: in one
made with `document.implementation.createDocument()` you can read and
write `value`, but nobody can type until the element is back on a page.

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

TypeScript users get the element typed as `MarkdownAreaElement`:
`HTMLElement` plus the [properties](#properties) and
[methods](#methods) below. `document.querySelector('markdown-area')`
and `document.createElement('markdown-area')` return it, through
`HTMLElementTagNameMap`. Import the type to annotate your own
variables:

```ts
import type { MarkdownAreaElement } from '@substrate-system/markdown-area'

const area = document.querySelector('markdown-area')  // MarkdownAreaElement|null

function wordCount (el:MarkdownAreaElement):number {
    return el.value.split(/\s+/).filter(Boolean).length
}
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

The element reads the default value from markup once, when it upgrades:

* **One leading newline is dropped**, so the content can start on the
  line after the opening tag. Only the first newline is dropped;
  indentation from the surrounding HTML is kept, as in a `<textarea>`.
* **Text content is parsed as HTML.** A custom element is not a raw
  text element, so `<` and `&` must be escaped as `&lt;` and `&amp;`.
  Unescaped, `<b>hi</b>` becomes a `<b>` element and the default value
  is just `hi`.
* `\r\n` and `\r` line endings become `\n`.
* Content made only of whitespace is kept, as in a `<textarea>`. An
  element with a line break and indentation between its tags has that
  indentation as its value. For an empty field, put nothing between the
  tags.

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
`defaultValue` becomes the default value, and the textarea is removed.
The HTML parser has already dropped one leading newline, and no second
one is dropped. The form submits one value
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
| `maxlength` | User input beyond the limit is cut off. A longer value set by script is kept and reports `tooLong`. A format command whose added markers would exceed the limit does nothing. One that removes markers always applies, even over the limit. Where typed text fits but the markers of a pending format do not, the text goes in without them. |
| `disabled` | Not editable, not focusable, excluded from `FormData` and from validation. A disabled ancestor `<fieldset>` has the same effect. |
| `readonly` | Not editable but focusable (the element adds `tabindex="0"` if you did not set one), still submitted, excluded from validation. |
| `placeholder` | Shown while empty, and exposed to assistive technology. Never part of the value. |

Changes to `name`, `readonly`, `required`, `minlength`, `maxlength`
and `placeholder` apply immediately.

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
| `value` | `string` | The current Markdown text. |
| `defaultValue` | `string` | The value restored by `form.reset()`. |
| `name` | `string` | The form field name. Setting it writes the `name` attribute. |
| `form` | `HTMLFormElement\|null` | The associated form. |
| `labels` | `NodeList` | The associated `<label>` elements. |
| `selectionStart` | `number` | The selection start, as a character offset into `value`. |
| `selectionEnd` | `number` | The selection end, as a character offset into `value`. |
| `validity` | `ValidityState` | The current validity state. |

The `value` and `defaultValue` setters normalize line endings and keep
leading newlines. `value` equals the host's `textContent`. Setting it
re-renders the preview, clears the undo history and fires no `input` or
`change` event.
Setting `defaultValue` takes effect on the next form reset. Both
setters convert values that are not strings as the same `<textarea>`
properties do; for example, `area.value = null` empties the element.

## Methods

| Method | Description |
| --- | --- |
| `setSelectionRange(start, end)` | Select from `start` to `end`. Offsets are clamped to the value length and swapped if reversed. |
| `select()` | Select the whole value. |
| `setRangeText(replacement, start?, end?, selectMode?)` | Replace part of the value, like `<textarea>`. Without `start` and `end` it replaces the selection. `selectMode` is `'select'`, `'start'`, `'end'` or `'preserve'` (default). It throws where a `<textarea>` does, including for a `start` without an `end` and an unknown `selectMode`. |
| `format(command)` | Apply a formatting command to the selection, as a keyboard shortcut does. Returns `true` if the value, the selection or the pending formats changed, and the element then has focus. See [Format commands](#format-commands). |
| `activeFormats()` | Returns a new array of the formatting commands whose format all of the selection has, such as `['bold', 'quote']`. With nothing selected, the caret has the formats of the text it is in, and the pending ones. Works without focus and while `disabled` or `readonly`, for the selection the element keeps. |
| `checkValidity()` | Returns `true` if the value meets its constraints. Always `true` while `disabled` or `readonly`, as with native controls. |
| `reportValidity()` | Like `checkValidity()`, and shows the browser's validation message when invalid. |
| `setCustomValidity(message)` | Sets a custom error. An empty string clears it. As on a `<textarea>`, `null`, `undefined` and `0` are converted to strings, so they set a custom error. The message survives removing the element and inserting it again. |
| `focus()` | Focuses the element. |

### Selection

Selection offsets count characters in `value`, exactly as in a
`<textarea>`: UTF-16 code units, with each newline counting as one.
The preview's spans never affect offsets. When the preview is
re-styled, the selection keeps its direction as well as its offsets.

If the `setRangeText()` replacement holds a `\r`, the resulting
selection is the one a `<textarea>` makes: its end is computed from the
replacement as given, before line endings are normalized.

```js
area.value = 'hello world'
area.focus()
area.setSelectionRange(6, 11)  // selects "world"

area.setRangeText('there', area.selectionStart, area.selectionEnd, 'end')
area.value  // 'hello there'
area.selectionStart  // 11
```

### Format commands

`format(command)` is for toolbar buttons. Where a command has a
[keyboard shortcut](#keyboard), both run the same code, so a button and
its shortcut always do the same thing.

| Command | Shortcut | Result |
| --- | --- | --- |
| `'bold'` | Ctrl/Cmd+B | Toggle `**strong**` on the selected text. At a caret, on an empty line too, leave the run it is in, or format what you type next. |
| `'italic'` | Ctrl/Cmd+I | Toggle `*emphasis*`, as `'bold'` does. |
| `'underline'` | Ctrl/Cmd+U | Toggle `__underline-bold__`, as `'bold'` does. |
| `'code'` | | Within one line or at a caret, toggle `` `code` `` as `'bold'` does. Across lines, put the selected lines in a fenced block. With the caret or all of the selection in the code of a fenced block, or the whole block selected, remove its fences. This needs a closed block outside of quotes and list items. Does nothing when the selection crosses an end of a fenced block, as fences there would break it. |
| `'link'` | Ctrl/Cmd+K | Wrap the selection as `[text](url)` and select `url`. At a caret, on an empty line too, insert `[](url)` with `url` selected. With the caret or all of the selection in a link, take the link off and leave its text. |
| `'heading'` | | Toggle a heading on each selected line, or on the caret's line. Adds `### `, and takes off a heading marker of any level, `#` to `######`. On an empty line, write `### `. |
| `'quote'` | | Toggle `> ` on each selected line, or on the caret's line. An empty line gets `>`, in a selection too, so the quote stays one block. |
| `'unordered-list'` | | Toggle `- ` on each selected line, or on the caret's line. On an empty line, write `- `. |
| `'ordered-list'` | | Toggle `1. `, `2. ` and so on, counting from 1, on each selected line, or `1. ` on the caret's line. On an empty line, write `1. `. |
| `'task-list'` | | Toggle `- [ ] ` on each selected line, or on the caret's line. Removes a checked box too. On an empty line, write `- [ ] `. |

The first four are toggles of what the user sees. If all of the selected
text has the format, the command takes it off that text only: with `text`
selected, `**bold text here**` becomes `**bold** text **here**`.
Otherwise it puts one run over the selection, or one in each block of a
selection over several paragraphs or list items. The markers of list
items, quotes and headings do not count as selected text. Runs of the same kind in
the selection are merged into it, and one that the selection cuts into is
extended. Whitespace at the edges stays outside the markers, so a
selection of only whitespace outside a run is left as it is. The same
text stays selected. Inside code, bold, italic and underline markers are
plain text, and so is `__` inside a word. The commands add them there as
such, and take them off again when pressed a second time.

With nothing selected and the caret in a run, the same four act on that
run. At its end, just before the closing marker, the caret steps out past
the marker, so that what you type next is plain. Spaces typed before the
marker do not end the run: `**world |**`, with `|` for the caret, becomes
`**world** |`. Anywhere else in the run, the whole run loses its markers
and the caret keeps its place in the text.

Where the caret does not have the format, the format becomes pending. The
value does not change, but `activeFormats()` lists the command, and the
text you type next arrives with the markers around it: Bold and then `a`
gives `**a**`, with the caret before the closing marker. The text and its
markers are one undo step. The same command again drops the pending
format. Several formats can be pending together. Moving the caret drops
them, and so does any other change: a deletion, Enter, undo or redo, a
`link` or line command that edits, a write to `value`, `setRangeText()`, a
form reset, and `disabled` or `readonly` being turned on. They stay while
another control has focus, so two toolbar buttons can be pressed one after
the other.

All inserted text takes a pending format up: typed, pasted or dropped text,
the text of an IME composition once it ends, and
`document.execCommand('insertText')`. What the text is decides the rest:

- Only whitespace goes in plain, and the format stays pending for the text
  after it.
- Whitespace at either end of other text stays outside the markers: ` a b `
  becomes ` **a b** `.
- Text with a line break goes in plain, and the format is dropped.
- Text right next to a run of the same kind joins that run: `b` after
  `**a**` gives `**ab**`.
- Where `maxlength` has room for the text but not for the markers, the text
  goes in plain and the format is dropped. Text that does not fit either is
  cut off as usual.

The last five are line commands. They act on every line the selection
touches, or on the caret's line when nothing is selected. If every one
of those lines has the marker already, the command removes it.
Otherwise it adds the marker to the lines without it. A list command
replaces a different list marker.

With nothing selected and the caret on an empty line, a line command
writes its marker and puts the caret after it, ready for the line's
text. In a selection, all but `'quote'` skip blank lines.

```js
boldButton.addEventListener('click', () => {
    area.format('bold')
})
```

The element keeps its selection while the button has focus.
`format()` returns `true` when it changed the value, the selection or the
pending formats. The element has then taken focus back, with the result
selected.

A new value counts as a user edit, unlike one from `setRangeText()`: it is
one undo step and fires one `input` event. A command that only moves the
caret out of a run, or sets or drops a pending format, is no edit: no undo
step and no `input` event.

`format()` returns `false`, and leaves the value, the selection and the
focus alone, while the element is `disabled` or `readonly`, during an IME
composition, when the added markers would exceed `maxlength`, or when
the command has nothing to change. An unknown command throws a
`TypeError`.

TypeScript users can import the `FormatCommand` type.

### Programmatic changes

Changes made by script behave like the same changes to a `<textarea>`:

* Setting `value`, calling `setRangeText()` and `form.reset()` fire no
  `input` or `change` event.
* They are not added to the undo history. Setting `value` clears the
  history, so undo cannot go back past it.

To make a change the user can undo, edit the value the way a page edits
a textarea: focus the element, select a range, then call
`document.execCommand`. The text lands exactly as given, newlines
included, and the caret ends after it. The element fires one `input`
event, and undo restores the old value and selection. Every
`execCommand('insertText')` or `execCommand('delete')` from a page is
its own undo step, even for one character. As in Chromium's textarea,
text that starts with `\r\n` does nothing over a selection when `maxlength`
has no room for it; any other text still deletes the selection.

```js
area.focus()
area.setSelectionRange(area.value.length, area.value.length)
document.execCommand('insertText', false, '\n![A photo](photo.jpg)\n')

area.setSelectionRange(0, 5)
document.execCommand('delete')
```

For an element in another document, such as an iframe, call that
document's `execCommand`.

A page script can also write to the host's children directly, for
example by setting `textContent`. The element adopts the write at the
next animation frame: `value`, the form value, validity and the preview
then agree with it. The adopted write is an undo step of its own and
fires no `input` event.

## Keyboard

| Keys | Action |
| --- | --- |
| Enter | Insert a newline. Inside a list item, continue the list; on an empty item, end the list. |
| Ctrl/Cmd+B | Toggle `**strong**` on the selected text. |
| Ctrl/Cmd+I | Toggle `*emphasis*` on the selected text. |
| Ctrl/Cmd+U | Toggle `__underline-bold__` on the selected text. |
| Ctrl/Cmd+K | Wrap the selection as `[text](url)` and select `url`. In a link, take the link off and leave its text. |
| Ctrl/Cmd+Z | Undo. |
| Ctrl/Cmd+Shift+Z, Ctrl/Cmd+Y | Redo. |
| Ctrl/Cmd+Enter | Fire `markdown-area:submit`, then submit the form. |

A keydown whose default action was already prevented is left alone. A
widget that listens on the element in the capture phase and calls
`preventDefault()`, such as an autocomplete committing a suggestion on
Enter, owns that key: no list edit, shortcut, submit, undo or redo
happens.

```js
area.addEventListener('keydown', ev => {
    if (ev.key === 'Enter' && suggestionsOpen) {
        ev.preventDefault()
        commitSuggestion()
    }
}, { capture: true })
```

Formatting toggles off when all of the selected text has the format
already, and comes off that text only. See
[Format commands](#format-commands). With an empty selection in a run it
steps out of the run or takes the run's markers off. Elsewhere it changes
no text: the format is pending, and the text you type next gets it.

List continuation recognizes `-`, `*` and `+` bullets, `1.` and `1)`
numbers (incremented), and task items (a new item starts unchecked).
A list item is what the preview renders as one: a line that is a
thematic break, indented code or a paragraph's continuation is not
continued. A tab after the marker counts like a space. A task box with
no text after it (`- [ ] `) is a plain item whose text is `[ ]`, so
Enter continues it with `- `; the next Enter, on the empty item, ends
the list. It keeps the current indentation and does nothing inside a
fenced code block. When the new marker would exceed `maxlength`,
Enter inserts a bare newline if that fits. The fenced code check is exported as
`inFencedCode(value, position)` from
`@substrate-system/markdown-area/tokenizer`; it returns `false` for a
position outside the value.

The element keeps its own undo history, because rebuilding the preview
discards the browser's. The browser's Edit menu undo and redo use the
same history. Typing groups into one undo step until a pause of half a
second, a word boundary, a newline or a caret move. Paste, deletion,
formatting and list edits are each one step, and so is an insert that
replaces a selection or adds more than one character at once, such as
an emoji. A page's `execCommand('insertText')` or `execCommand('delete')`
is always one step of its own, even for a single character. Undo and
redo restore the selection as well as the value. Undo history survives
removal and reinsertion while the history still matches the editor's
text. Reinserting the editor starts a new typing group.

Several `historyUndo` or `historyRedo` events (the Edit menu commands)
in one task move the history one step.

A committed IME composition is one undo step, and the history never
holds a partly composed string. Undo, redo and the formatting shortcuts
do nothing while a composition is active. The element stops treating a
composition as active when it can no longer continue: on blur, on
removal from the document, or when the element stops being editable.

The history is also available on its own, as `UndoHistory` from
`@substrate-system/markdown-area/history`:

* Pushing a value equal to the current one adds no step.
* Entries are copied on the way in and on the way out, so changing an
  object you passed or received does not change the history.
* A clock that steps backwards ends the typing group.
* A typing deletion away from the caret, pushed without the `before`
  selection, starts a new step.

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
| `input` | After every change the user makes: typing, deleting, pasting, a formatting shortcut or `format()`, list continuation, undo or redo. Text put over a selection of the same text counts. Also once for each `document.execCommand` edit a page makes. It is a plain bubbling `Event` with the host as target, dispatched after `value` has been updated. It is not an `InputEvent`, so it has no `inputType` or `data`. |
| `change` | When the element loses focus after the user changed the value, as on a `<textarea>`: the value differs from what it was before the user's first edit since focus. A script write does not count as a change and does not cancel one the user made. |
| `markdown-area:formatchange` | When the list that `activeFormats()` returns changes: the caret or the selection moves, the value changes, or a pending format is set or dropped, by the user or by script. Bubbling, not cancelable, and with no detail: call `activeFormats()` in the listener. After a user edit it comes after `input`. It does not fire when the element starts, so read `activeFormats()` once for the first state. |
| `markdown-area:submit` | On Ctrl/Cmd+Enter, while the element is editable. Bubbling and cancelable. |

Changes made by script fire no `input` or `change` event, not even a
direct write to the host's children, which the element adopts. The
exceptions are an `execCommand` edit (see
[Programmatic changes](#programmatic-changes)) and
[`format()`](#format-commands). `markdown-area:formatchange` fires for
changes made by script too.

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
* images (`![alt](url)`), shown as styled text: the picture is never
  loaded
* HTML comments (`<!--more-->`, `<!-- \toc -->`), dimmed as markers
* ATX headings (`#` to `######`)
* thematic breaks
* fenced code blocks, with the language label shown, and the code
  colored when you install a
  [highlighter](#code-highlighting); indented code blocks are styled
  the same way, never highlighted
* blockquotes, bullet and ordered lists, and task list items, nested
  in any combination

These are shown as plain, unstyled text: setext headings
(`Title` over `===`), tables, raw HTML other than comments, reference
images (`![alt][ref]`), images and comments that span lines inside a
blockquote or list item, hard line breaks, footnotes, and non-GFM
syntax such as spoilers (`||a||`) or subtext (`-# a`). Inline formatting
nested inside other inline formatting, as in `**a *b* c**`, is styled by
its outer token only. `activeFormats()` lists both formats there.

The preview never throws and never changes the text. Past a fixed
nesting depth, the rest of a block is shown as plain text, and so is the
whole of a block that cannot be parsed.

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
the styled preview is visible before any JS runs. Pass the default value
as `children` and host attributes as `attrs`:

```ts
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
If the text still starts with a newline after that, the markup begins
with an `<!--md-trimmed-->` comment, which tells the browser to keep it.
Do not strip that comment from the output.

The one exception is U+0000, which no HTML text can carry. The server
writes it as `&#0;`, so it hydrates to U+FFFD, the same character a
`<textarea>` holding that text gives.

Node and Workers get a [build](#builds) with the server render in it, so
there is nothing else to import or configure.

When the browser loads the module, the element upgrades in place
without re-rendering: `value` and `defaultValue` are the server-rendered
text, and the element becomes editable and joins its form.

Server-rendered markup is not a form field until the script runs. If
the form must work without JavaScript, write a
[fallback textarea](#the-fallback-textarea) instead of calling
`render()`.

## Builds

The package has three builds behind the same import path. Export
conditions choose between them, for the default entry and for
[`/generic`](#another-signal-engine).

| Build | Who gets it | `MarkdownArea.render()` | Format |
| --- | --- | --- | --- |
| Server | Node, Workers, and anything that sets no condition below | yes | ESM, CommonJS |
| Client | bundlers that target the browser (`browser`) | yes | ESM |
| Hydrate | bundlers told to use it (`hydrate`) | no | ESM |

The server and client builds need no configuration.

### The hydrate build

If the browser never calls `MarkdownArea.render()`, for example because
every page is rendered on the server, leave the server render code out
of the browser bundle: add the `hydrate` condition to the bundler
config. Imports stay as they are. Server-rendered elements upgrade in
place, and an empty `<markdown-area>` still works.

With Vite 6 or later:

```js
// vite.config.js
import { defineConfig, defaultClientConditions } from 'vite'

export default defineConfig({
    resolve: {
        conditions: ['hydrate', ...defaultClientConditions]
    }
})
```

The setting replaces Vite's default conditions, so list those too.

With esbuild:

```sh
esbuild ./src/app.js --bundle --conditions=hydrate --outfile=./public/app.js
```

Set the condition for the browser bundle only. Server code that is
bundled with it has no `render()`.

For TypeScript, add `"customConditions": ["hydrate"]` to the
`compilerOptions` of the browser code. A call to `render()` or
`renderParts()` is then a type error.

A tool that cannot set a condition can import the build by its own path,
`@substrate-system/markdown-area/hydrate` or
`@substrate-system/markdown-area/generic-hydrate`.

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

## Signals

The element is built on [microtags](https://github.com/nichoth/microtags),
which runs a page on one **signal engine**. The default entry registers
Preact signals (`@preact/signals-core`) as that engine before it
defines the element, so a page needs nothing more:

```js
import '@substrate-system/markdown-area'
```

A Preact app that registers `@preact/signals` with microtags itself can
import the default entry too. With one copy of `@preact/signals-core`
installed, which npm's dedupe gives, microtags sees the same engine and
nothing changes.

### Another signal engine

A page on alien-signals, or one that runs other components from the
default `microtags` entry (it has alien-signals built in), cannot use
the default entry: importing it throws
`microtags: two signal engines`. Import `/generic` instead. It defines
the same element, exports the same names, and registers no engine.

Register the engine in a module of its own:

```js
// signals.js
import * as alien from 'alien-signals'
import { signals } from 'microtags/signals/alien'

signals(alien)
```

Then import that module before the markdown area:

```js
// app.js
import './signals.js'
import '@substrate-system/markdown-area/generic'
```

Imports are hoisted, so the `signals()` call must be in a module that
is imported first, not below the import in the same module. With no
engine registered, `/generic` still imports, but each
`<markdown-area>` fails to set up when it upgrades, with microtags'
`no signal engine` error.

In CommonJS, `require('@substrate-system/markdown-area/generic')` works
the same way, after the engine is registered.

The [pre-built files](#pre-built-files) have a generic entry too,
`generic.min.js`. It shares chunks with `index.min.js`, so a page loads
one of them, not both.

## Code highlighting

By default a fenced code block shows its code in a code font, in one
color. Install a **highlighter** to color the code of every fenced
block whose opening fence names a language, such as ` ```js `. The
fences and language label look the same as before, and the value is
unchanged. Inline code, indented code and fences with no language are
never highlighted.

There is one highlighter per page, shared by every `markdown-area`
and by server rendering. `useHighlighter(null)` removes it.

A highlighter that throws is treated as if it had returned `null`: the
block renders as plain text. When `useHighlighter()` installs a
highlighter, one `markdown-area` that fails to switch to it does not
stop the others. The error is reported with `reportError`.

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

The adapter's `subscribe()` calls its listeners when a grammar becomes
available. A listener that throws does not stop the listeners after it,
and does not make `load()` reject.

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
user typed into markup. The element compares the parsed text of the
output with the value, and shows a block that differs as plain text.
That protects the text, not the page: it does not sanitize HTML. Prism
escapes its input, so the Prism adapter is safe.

When the element patches the preview, it measures highlighter output by
its parsed text, never by the length of the HTML string.

If `highlight()` throws, the block renders as plain text, the same as
when it returns `null`.

## Content Security Policy

The element works on a page that enforces
[Trusted Types](https://developer.mozilla.org/en-US/docs/Web/API/Trusted_Types_API).
If your policy has only `require-trusted-types-for 'script'`, there is
nothing to do. If it also restricts policy names with `trusted-types`,
add `markdown-area`:

```http
Content-Security-Policy: require-trusted-types-for 'script'; trusted-types markdown-area
```

The `markdown-area` policy passes the element's own markup through
unchanged. That markup is the escaped render of the value. The HTML from
an installed [highlighter](#write-your-own-highlighter) goes through the
same policy, and is not sanitized.

If the name is not allowed, the element shows its text without the live
preview. Editing, forms, format commands and undo still work, and an
error in the console names the policy.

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
| `md-marker` | Markdown syntax: `**`, `#`, `>`, `- `, `[ ] `, the `[`, `](` and `)` of a link, the `![`, `](`, destination and `)` of an image, an HTML comment, code fences with their language label |
| `md-em` | Emphasis |
| `md-strong` | Strong emphasis |
| `md-underline-bold` | `__underline-bold__` |
| `md-del` | Strikethrough |
| `md-code` | Inline code |
| `md-link`, `md-autolink` | Links |
| `md-image` | Image, with the alt text as its token text |
| `md-comment` | HTML comment; all of it is one `md-marker` |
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

The placeholder is the host's `::before` while the value is empty. The
element keeps a `<br>` after its text, so once its script has run it
never matches `:empty`: select it with the `empty` custom state, as the
stylesheet does with `markdown-area:is(:empty, :state(empty))::before`.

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
location your web server can serve, then link to them in HTML. The JS
files are ES modules, for `<script type="module">` and import maps.

Copy every `.min.js` file into one directory and keep the names.
`index.min.js` imports the others, which the `min/` entries share. For
the [hydrate build](#the-hydrate-build), load `hydrate.min.js` instead.

```sh
mkdir -p ./public
cp ./node_modules/@substrate-system/markdown-area/dist/*.min.js ./public/
cp ./node_modules/@substrate-system/markdown-area/dist/index.min.css ./public/markdown-area.css
```

```html
<head>
    <link rel="stylesheet" href="./markdown-area.css">
</head>
<body>
    <!-- ... -->
    <script type="module" src="./index.min.js"></script>
</body>
```

## Develop

```sh
npm start  # the demo page, with every example from this README
```

## Test

```sh
npm test
```

### Bombadil

```sh
bombadil browser test --headless --time-limit 5m --exit-on-violation http://localhost:6789/ test/bombadil.ts
```

### Hegel

```sh
npm run test:hegel:node
```

```sh
npm run test:hegel:browser
```
