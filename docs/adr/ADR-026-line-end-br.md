# ADR-026: End the host's text with a `<br>`

**Date:** 2026-12-14

Builds on [ADR-018](ADR-018-host-is-the-textbox.md) and
[ADR-023](ADR-023-patch-changed-blocks.md).

## Context

In a `plaintext-only` contenteditable with `white-space: pre-wrap`, a
newline at the very end of the text does not start a line that can be
drawn. Chromium works around this on its own:

- Enter at the end of `abc` gives `abc\n\n`. The second newline is only
  there so the empty line shows.
- Typing on that empty line removes a final newline again.
- A caret after the final newline is drawn on the line above.

The value is the host's `textContent`, so each of these reached the
value. `abc`, Enter reads as `abc\n\n` until the next key (an `input`
listener, `FormData` or a submit sees it). Enter then Backspace in an
empty field leaves `\n`, which hides the placeholder and makes a
`required` field `tooShort`. With the value `\n`, typing `1` gives `1`.

Two ways to give the last line something to draw were considered:

- **A sentinel newline**, in the DOM but not in the value. `value`
  would no longer equal `textContent`, so the value getter, the
  selection offsets, the form value, `maxlength` and history would all
  have to subtract it. Chromium also removes a final newline it thinks
  is extra, so it would remove the sentinel too.
- **A `<br>` after the text.** It is the placeholder Chromium itself
  writes after some deletes. It has no text, so `textContent` is still
  the value. With it present, Chromium inserts one newline on Enter at
  the end, keeps the newline when the empty line is typed on, and
  removes the `<br>` instead.

## Decision

The host's last child is a `<br>`, the line end, whenever setup has run,
whatever the value, the empty value included. It is not part of any
rendered segment or of `renderPreview()`'s markup.

- `applyPreview()` adds it after patching if it is missing.
  `patchHost()` ends its range before it, so the skip-unchanged check
  (ADR-022) compares segments only.
- Typing on the last line removes it. `commitInput()` puts it back at
  once, without recording the change as an edit to repair, so the next
  key, which can come before the next frame, still finds it. During IME
  composition it waits for `compositionend`, which re-styles.
- A caret at the end of a value that ends in a newline goes before the
  line end (`findPosition()` in `src/selection.ts`).
- An empty host holds the `<br>`, so it no longer matches `:empty`.
  Setup sets the custom state `empty` (`:state(empty)`) while the value
  is empty, and the stylesheet shows the placeholder for
  `:is(:empty, :state(empty))`. `:empty` still covers a server-rendered
  host before setup.

## Consequences

- Enter, typing, Backspace, Delete and the arrow keys at a final newline
  give the same value and caret as a `<textarea>`, and `value` stays
  equal to `textContent`.
- Code that walks the host's children must allow for one `<br>` at the
  end. `serializeNodes(host.childNodes)` no longer equals the full
  render; tests leave the line end out.
- The fix works per block. An author style that makes a span a block
  (as the demo does with `.md-fenced-code`) puts the end of that span
  at the end of a block. Chromium then doubles an Enter there, inside
  the span, and the `<br>` after it cannot prevent that. The library
  stylesheet makes no span a block.
- `:state()` needs Chromium 125, Firefox 126 or Safari 17.4. In an older
  browser the state is not set and an emptied field shows no placeholder.
