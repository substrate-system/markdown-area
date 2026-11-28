# 03: Re-style when a grammar arrives

**What to build:** A user types or loads a `` ```js `` block into a
markdown area on a page with the Prism adapter installed. The block
shows plain until the grammar downloads, then re-colors in place. The
caret and selection don't move, no `input` event fires, and undo does
not see the change. Typing inside the block keeps it highlighted,
including while the closing fence is not written yet.

Key decisions (from the spec):

- Each markdown area subscribes to the installed highlighter (if it
  has `subscribe`) when it connects, and unsubscribes in the setup
  cleanup. Installing or uninstalling a highlighter with
  `useHighlighter` while areas are connected must leave them subscribed
  to the current one only.
- On notification, each connected area re-styles through the existing
  caret-preserving path (`applyPreview`), never by setting
  `textContent` (AGENTS.md, live preview re-styling).
- The re-style changes no value: it pushes no undo history entry,
  dispatches no `input` or `change` event, and leaves validity and the
  form value untouched.
- The re-style is deferred while IME composition is in progress, like
  every other re-style, and must not leave a stuck flag that blocks
  later re-styles (AGENTS.md, list continuation note).

**Blocked by:** 01, 02

**Touches:** `src/index.ts` (setup: subscribe/unsubscribe, re-style on
notify; `useHighlighter` re-subscription), `test/index.ts`

**Status:** done

Tests go in `test/index.ts` using `useHighlighter`, the `prism()`
adapter with real Prism grammars, and `<markdown-area>`. Each test
controls load timing with a loader that wraps the real Prism import
behind a promise the test resolves, uninstalls with
`useHighlighter(null)` before ending, and follows the unique-`id`,
`waitFor('#id')` and `el.remove()` rules. Keep waits short (tapout
budget). Never assert specific HTML text, Prism class names or CSS.

- [x] With the adapter installed and a `` ```js `` block in the value,
      the code block's token text contains no highlight elements before
      the grammar loads, and does contain them after
- [x] Throughout, `value` and `textContent` equal the original value
- [x] When the grammar arrives while the area is focused,
      `selectionStart` / `selectionEnd` are unchanged
- [x] The grammar arriving fires no `input` event, and a following undo
      does not undo anything the user did not do
- [x] An unlisted language and a rejecting loader both leave the block
      plain and throw nothing
- [x] Typing into a highlighted block keeps it highlighted and keeps the
      value exact, including in a block with no closing fence
- [x] A grammar arriving during IME composition re-styles after the
      composition ends, and later re-styles still happen
- [x] A removed markdown area is not re-styled when a grammar arrives
      (it unsubscribed in cleanup)
