# 01: Highlighter contract in the core, highlighting synchronously

**What to build:** A page author can install one **highlighter** for
every markdown area on the page and for server render, by calling
`useHighlighter(highlighter)` from the main entry (`null` uninstalls
it). Once a highlighter is installed, the token text of each fenced code
block whose opening fence names a language is rendered from the
highlighter's HTML in place of plain escaped text. The fence lines
(markers) render exactly as today, and the value, `textContent`, form
value and selection API are unchanged. When `highlight()` returns
`null`, or no highlighter is installed, or the fence has no info string,
the block renders exactly as today.

This ticket makes the contract work end to end for a synchronous
highlighter. Re-styling when a language becomes available later is
ticket 03, but the `subscribe` member belongs to the type defined here.

Key decisions (from the spec):

- `Highlighter` has `highlight(code, lang):string|null` and an optional
  `subscribe(listener):() => void`. The highlighter must return HTML
  whose text content equals `code` exactly (ADR-019). The core trusts
  this and does not verify it.
- `lang` is the **first whitespace-delimited word** of the info string.
  Note: `marked` records the *whole* info string on the token
  (`` ```js title=x `` gives `lang: "js title=x"`), and the tokenizer
  passes it through. The render path must take the first word itself.
  The tokenizer stays unchanged and knows nothing of the highlighter.
- The highlighter sees only the fenced code block's token text: the
  lines between the fences, or up to the end of the value when the
  block is not closed.
- Both the client re-style path and server render go through
  `renderPreview`, so both highlight the same way.

Docs that land with this decision:

- A new ADR (next number after ADR-020, add it to `docs/adr/INDEX.md`):
  a pluggable highlighter in the core, with Prism as an opt-in adapter
  entry and grammars loaded on first use.
- `docs/GLOSSARY.md` gains **Code highlighting**, **Highlighter** and
  **Language loader**. "Code highlighting" applies only to the token
  text of a fenced code block, distinct from the live preview, whose
  entry keeps avoiding "syntax highlighting".

**Blocked by:** None (can start immediately)

**Touches:** `src/live-preview.ts` (`renderPreview`, fenced-code
rendering), `src/index.ts` (export `useHighlighter`, type
`Highlighter`), `test/ssr.ts`, `docs/adr/`, `docs/adr/INDEX.md`,
`docs/GLOSSARY.md`

**Status:** done

Tests go in `test/ssr.ts` through the public API only
(`useHighlighter` + `MarkdownArea.render()`), using a small
hand-written fake highlighter that wraps code in an element. Each test
uninstalls with `useHighlighter(null)` before ending. Do not assert
specific HTML text or class names.

- [x] With a fake highlighter installed, rendering a value with a
      `` ```js `` block produces element structure inside the code
      block's token text, and the markup's text equals the value
- [x] The fake highlighter receives exactly the lines between the fences
      as `code`, and `js` as `lang` for a `` ```js title=x `` fence
- [x] An unclosed `` ```js `` block passes the text up to the end of the
      value to the highlighter
- [x] A fence with no info string never calls the highlighter
- [x] A highlighter returning `null` leaves the output identical to the
      output with no highlighter installed
- [x] With no highlighter installed (or after `useHighlighter(null)`),
      the output is unchanged from today
- [x] ADR and glossary entries written as described above
