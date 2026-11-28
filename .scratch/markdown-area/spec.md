# markdown-area: a Markdown textarea with a live preview

**Status:** ready-for-agent

## Problem Statement

People writing Markdown in a web form get a plain `<textarea>`: they
see raw syntax and have to imagine how it will render. The usual
alternatives are worse for a form field. A split editor with a
separate rendered pane doubles the space and splits attention. A rich
text editor hides the Markdown, so the user loses control of the
source and the stored value drifts from what they typed.

Page authors also need whatever replaces the textarea to behave like
one: submit with the form, validate, reset, fire `input` and `change`,
and work with labels, keyboards and screen readers.

## Solution

`<markdown-area>` is a drop-in replacement for `<textarea>` for
Markdown. As the user types, the value is shown as a live preview, as
in Discord's message box: headings are larger, emphasis is italic,
strong emphasis is bold, code is in a code font, and so on, while
every marker stays visible, dimmed. What the user sees is exactly the
text they are editing, formatted.

The element is a real form control. It submits its value under its
`name`, supports `required`, `minlength`, `maxlength`, `disabled` and
`readonly`, resets with its form, and fires native `input` and
`change` events. The value is always plain Markdown text; the element
never outputs HTML.

## User Stories

### Writing

1. As a user, I want headings, emphasis, strong emphasis,
   strikethrough, inline code, code blocks, blockquotes, lists, task
   lists, links and thematic breaks formatted as I type, so that I can
   see the structure of what I am writing.
2. As a user, I want the markers (`**`, `# `, `` ` ``, `> `, and so on)
   to stay visible but dimmed, so that I always know exactly what text
   I am editing.
3. As a user, I want `__text__` shown bold and underlined, so that I
   can underline text as I can in Discord.
4. As a user, I want a link's URL dimmed like a marker, so that the
   link text stands out.
5. As a user, I want links in the editor to not navigate when clicked,
   so that clicking to place the caret never leaves the page.
6. As a user, I want a fenced code block's language label shown, so
   that I can see which language I declared.
7. As a user, I want syntax the live preview does not support (tables,
   raw HTML, images, footnotes) to stay as plain text, so that it is
   still kept in my value.
8. As a user, I want angle brackets and ampersands shown literally, so
   that `<x />` in my text is never interpreted as HTML.
9. As a user, I want the caret to stay where I put it as the
   formatting updates, so that typing is never interrupted.
10. As a user, I want Enter to insert a newline, so that the element
    behaves like a textarea.
11. As a user, I want Enter in a list item to start the next item, so
    that writing lists is quick.
12. As a user, I want Enter on an empty list item to end the list, so
    that I can leave a list without deleting a marker by hand.
13. As a user, I want Ctrl/Cmd+B, I and U to wrap the selection as
    strong emphasis, emphasis and underline-bold, so that I can format
    without typing markers.
14. As a user, I want those shortcuts to unwrap a selection that is
    already wrapped, so that they toggle.
15. As a user, I want Ctrl/Cmd+K to turn the selection into a link, so
    that adding links is quick.
16. As a user, I want Tab to move focus out of the element, so that
    keyboard navigation never traps me.
17. As a user, I want pasted content inserted as plain text, so that
    pasting never brings in foreign formatting.
18. As a user, I want the element to grow as I type, so that I can see
    all of my text without an inner scrollbar until the page author's
    maximum height is reached.
19. As a user, I want a placeholder shown when the element is empty,
    so that I know what to write.

### Undo

20. As a user, I want Ctrl/Cmd+Z to undo and Shift+Ctrl/Cmd+Z or
    Ctrl+Y to redo, so that I can recover from mistakes.
21. As a user, I want a run of typing to undo as one step, so that
    undo does not remove one character at a time.
22. As a user, I want a new undo step after a pause, at a word
    boundary or newline, or when I move the caret, so that undo steps
    match how I think about my edits.
23. As a user, I want undo to restore my selection as well as the
    text, so that I am back exactly where I was.
24. As a user, I want the browser's Edit menu and mobile undo gestures
    to undo, so that undo works however I ask for it.
25. As a user, I want a shortcut's wrap or unwrap to undo as one step,
    so that undoing formatting is a single action.

### Submitting

26. As a user, I want Ctrl/Cmd+Enter to submit, so that I can send a
    message without reaching for the mouse.
27. As a page author, I want Ctrl/Cmd+Enter to emit a cancelable
    `markdown-area:submit` event, so that a chat-style app can handle
    sending itself.
28. As a page author, I want an uncanceled Ctrl/Cmd+Enter inside a
    form to call `requestSubmit()` on the form, so that forms submit
    with no extra code.

### Form control

29. As a page author, I want the value submitted under the element's
    `name`, so that it arrives with the rest of the form.
30. As a page author, I want `required`, `minlength` and `maxlength`
    to take part in constraint validation, so that the form validates
    as it would with a textarea.
31. As a page author, I want `maxlength` to stop input beyond the
    limit, so that it behaves as on a textarea.
32. As a page author, I want `validity`, `checkValidity()`,
    `reportValidity()` and `setCustomValidity()`, so that I can drive
    validation from script.
33. As a page author, I want `disabled` on the element or on an
    ancestor `<fieldset>` to make it non-editable and excluded from
    submission, so that it behaves like a built-in control.
34. As a page author, I want `readonly` to make it non-editable but
    still submitted and focusable, so that it behaves like a textarea.
35. As a page author, I want `form.reset()` to restore the default
    value, so that reset works.
36. As a page author, I want the value restored after back/forward
    navigation, so that users do not lose what they typed.
37. As a page author, I want `:invalid`, `:disabled` and `:focus` to
    apply to the element, so that I can style it like other controls.
38. As a page author, I want `form` and `labels` properties, so that
    the element exposes the same associations as a textarea.

### Value and events

39. As a page author, I want to write the default value as the
    element's text content, so that markup written for a textarea
    ports over by renaming the tag.
40. As a page author, I want to put a `<textarea>` inside the element
    and have its contents used as the default value, so that I can
    write `<` and `&` without HTML escaping.
41. As a page author, I want that fallback textarea to keep working if
    the script never loads, so that the form still works without
    JavaScript.
42. As a page author, I want one leading newline in the default value
    dropped, so that I can start the content on its own line, as with
    a textarea.
43. As a developer, I want a `value` property to read and write the
    current value, so that I can control it from script.
44. As a developer, I want a `defaultValue` property, so that I can
    read and change what reset restores.
45. As a developer, I want setting `value` to clear the undo history,
    so that undo never resurrects text from before a programmatic
    change.
46. As a developer, I want `\r\n` and `\r` in a value normalized to
    `\n`, so that values are consistent, as with a textarea.
47. As a developer, I want native `input` events with the element as
    the target after each user change, so that existing textarea
    listeners and framework bindings work unchanged.
48. As a developer, I want a native `change` event when the element
    loses focus with a changed value, so that it matches a textarea.
49. As a developer, I want no event when I set `value` from script, so
    that it matches a textarea.
50. As a developer, I want `selectionStart`, `selectionEnd`,
    `setSelectionRange()`, `select()` and `setRangeText()`, measured
    in characters of the value, so that I can manage the selection as
    I would on a textarea.
51. As a developer, I want `placeholder`, `autofocus` and `spellcheck`
    to work as on a textarea, so that I do not need workarounds.

### Accessibility

52. As a screen reader user, I want the element announced as a
    multi-line text box with its label, so that I know what it is and
    what it is for.
53. As a screen reader user, I want the placeholder exposed, so that I
    get the same hint as sighted users.
54. As a keyboard user, I want a visible focus indicator, so that I
    can see where focus is.
55. As a page author, I want `<label for>` and `aria-*` attributes I
    write on the element to apply to the text box directly, so that I
    do not need extra wiring.

### Styling

56. As a page author, I want documented class names on the live
    preview spans, so that I can restyle tokens and markers with
    ordinary CSS.
57. As a page author, I want custom properties for the marker color,
    code background and link color, so that I can theme the element
    quickly.
58. As a page author, I want to cap the height with `max-height`, so
    that long values scroll inside the element.

### Server render

59. As a server author, I want `MarkdownArea.render()` to output the
    live preview for a default value, so that the first paint already
    looks formatted.
60. As a page author, I want a server-rendered element to read its
    default value back from that markup, so that hydration needs no
    extra data.

### International input

61. As a user typing with an IME (Chinese, Japanese, Korean, and
    others), I want composition to work without interruption, so that
    I can type in my language.

## Implementation Decisions

The ADRs in `docs/adr/` are the authority for each decision below.

- **Editing surface.** The host element itself is a
  `contenteditable="plaintext-only"` element and the text box: its
  role and multi-line state come from `ElementInternals`
  (ADR-012, ADR-018). Nothing other than the live preview is rendered
  inside the host.
- **The text is the value.** At every point the element reads its
  DOM, the host's `textContent` equals the value. Markers are real
  text, line breaks are literal `\n` under `white-space: pre-wrap`,
  and decoration that is not text (placeholder) comes from CSS
  (ADR-019).
- **Dialect.** GFM semantics, with `__text__` as underline-bold
  (ADR-013). Tokens that get a live preview: ATX headings, emphasis,
  strong emphasis, underline-bold, strikethrough, inline code, fenced
  code blocks (language label shown, no syntax highlighting),
  blockquotes, ordered and unordered lists, task lists (markers
  styled, not clickable), links, GFM autolinks, and thematic breaks.
  Tables, raw HTML, images, footnotes, setext headings and link
  reference definitions stay plain text.
- **Tokenizer module.** A pure module that takes a value and returns
  tokens, each with a kind and the character ranges of its markers
  and token text. It is built on the `marked` lexer, with offsets
  reconstructed from each token's `raw`. Container blocks (blockquotes,
  list items) are mapped line by line, because `marked` strips their
  prefixes from child tokens (ADR-014). This module has no DOM
  dependency, so it runs in Node for server render.
- **Live preview module.** Turns tokens into span markup. Every part
  of the value goes in as text, never as HTML. Span class names are a
  documented, semver-covered styling API, used with nested selectors
  under `markdown-area`. Custom properties cover only the marker
  color, code background and link color.
- **Re-styling.** On each user change the whole value is re-tokenized
  and the spans rebuilt, at most once per animation frame, and the
  caret is restored by its character offset. No re-styling happens
  during IME composition; it runs on `compositionend`. Typing must
  stay smooth for values up to about 20KB.
- **Undo history.** The element keeps its own history, because
  rebuilding spans destroys the browser's (ADR-012). Each entry holds
  the value and the selection. Typing is grouped; a new entry starts
  after about 500ms idle, at a word boundary or newline, or when the
  caret jumps. Keyboard shortcuts and `historyUndo`/`historyRedo`
  input events both drive it. Setting `value` clears it.
- **Keyboard.** Enter inserts a newline, with list continuation.
  Ctrl/Cmd+B, I, U and K toggle formatting on the selection. Tab is
  not intercepted. Ctrl/Cmd+Enter emits a cancelable
  `markdown-area:submit` event; if not canceled and the element has a
  form, it calls `form.requestSubmit()`.
- **Paste.** Plain text only, as `plaintext-only` already enforces. No
  HTML-to-Markdown conversion.
- **Form control.** The element is a form-associated custom element.
  It sets its form value and validity through `ElementInternals`, and
  handles reset, disabled and state restore through the form
  lifecycle (ADR-016). This depends on the microtags feature specified
  in `../microtags/.scratch/form-associated/spec.md`, and on moving the
  microtags dependency off `^0.1.4` once that is released.
- **Public API, modeled on `<textarea>`.**
  - Properties: `value`, `defaultValue`, `name`, `form`, `labels`,
    `selectionStart`, `selectionEnd`, `validity`.
  - Methods: `setSelectionRange()`, `select()`, `setRangeText()`,
    `checkValidity()`, `reportValidity()`, `setCustomValidity()`,
    `focus()`.
  - Attributes: `name`, `placeholder`, `disabled`, `readonly`,
    `required`, `minlength`, `maxlength`, `autofocus`, `spellcheck`.
  - Not supported: `rows`, `cols` (the element auto-grows), `wrap`
    (always soft wrap), `dirname`, `autocomplete`, and a `value`
    attribute.
- **Default value.** Read once when setup runs: from a child
  `<textarea>` (the fallback textarea, then removed) if present,
  otherwise from the host's `textContent`. One leading newline is
  dropped (ADR-017).
- **Events.** Native `input` and `change` are dispatched with the host
  as target, with textarea timing; the browser's own `input` events
  from editing are not allowed to reach listeners as-is. Setting
  `value` fires nothing. Events with no native equivalent are
  tag-prefixed (ADR-015, amending ADR-005).
- **Sizing.** The element grows with its content. Page authors bound
  it with `min-height` and `max-height`; past the max it scrolls.
- **Server render.** `MarkdownArea.render()` runs the tokenizer and
  live preview modules in Node and outputs the same spans as the
  browser would (ADR-011, ADR-019).
- **Naming.** The exported class is `MarkdownArea`; the template's
  `Example` name and its placeholder `example` prop and
  `markdown-area:click` event are removed.
- **Browser support.** Current Chrome, Edge and Safari, and Firefox
  136 or later, on desktop and on iOS Safari and Android Chrome.

## Testing Decisions

- Tests check external behavior only: the tokenizer's output, the
  element's public API and the events it fires, and the text of
  server-rendered markup. No test inspects private state, specific
  class names, markup strings or CSS.
- **Tokenizer seam (Node).** Property-based tests that, for any
  string, the token ranges are in order, do not overlap, and together
  with the unformatted gaps cover the value exactly. Example tests
  for each supported token kind, for underline-bold versus strong
  emphasis, for markers in multi-line blockquotes and nested lists,
  and for `\r\n` normalization.
- **Element seam (browser).** The existing tapzero suite run by
  tapout (ADR-008), using only the public API. Typing is simulated
  with `document.execCommand('insertText')`, which fires real
  `beforeinput` and `input` events in a contenteditable. Shortcuts
  and Enter are simulated by dispatching `keydown`. Covers:
  `value`/`defaultValue` from text content and from a fallback
  textarea; `FormData`; `form.reset()`; validity for `required`,
  `minlength` and `maxlength`; `disabled` on the element and through
  a `<fieldset>`; `readonly`; `input` and `change` timing and target;
  no event on programmatic `value`; undo and redo grouping and
  selection restore; formatting shortcut toggling; list continuation
  and exit; Ctrl/Cmd+Enter with and without cancel; selection
  properties and methods; and that the host's text always equals
  `value` after edits.
- **Server render seam (Node).** The existing `test:ssr` suite: the
  text of the markup from `MarkdownArea.render()` equals the default
  value, and in the browser suite a server-rendered element reads the
  same value back.
- **Prior art.** The template's existing browser tests and SSR tests
  (ADR-008), which wait for element upgrade before querying.
- **Manual checklist** (not automated): IME composition in at least
  one CJK input method; iOS Safari and Android Chrome typing,
  selection and undo; screen reader announcement of role, label and
  placeholder; the visual look of each token kind.

## Out of Scope

- Rendering the value to HTML, or any HTML output from the element.
- HTML-to-Markdown conversion on paste.
- Image, file or drag-and-drop upload.
- A toolbar, character counter, or any UI inside the host.
- Clickable links and clickable task list checkboxes.
- Syntax highlighting inside code blocks.
- Live preview for tables, raw HTML, images, footnotes, setext
  headings and link reference definitions.
- Discord-only syntax other than underline-bold (spoilers, subtext).
- Incremental parsing or tuning for values much larger than 20KB.
- Tab to indent.
- Shadow DOM.

## Further Notes

- Blocked on microtags form-associated support
  (`../microtags/.scratch/form-associated/spec.md`). Everything except
  form participation (submission, validation, reset, restore,
  fieldset disabling) can be built before it lands.
- A GFM renderer shows underline-bold as bold only. The README must
  say how to extend a renderer to add the underline (ADR-013).
- The README still describes the template (`Example`, the `example`
  prop, the click event) and needs a rewrite with the implementation.
- `package.json` still has the template-mode guard on `test:browser`
  that ADR-008 describes; it is harmless but can go.
- Glossary: `docs/GLOSSARY.md`.
