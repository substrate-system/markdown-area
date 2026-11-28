# 02: Inline live preview and server render

**What to build:** Inline Markdown is formatted in place while every
character remains editable. Server-rendered defaults show the same live
preview and hydrate without a separate value payload.

**Blocked by:** 01 (Plain-text editing and value lifecycle).
**Touches:** `src/index.ts` (`MarkdownArea.render` and setup),
`src/tokenizer.ts` and `src/live-preview.ts` (new pure modules),
`src/selection.ts` (new character-offset helpers), `src/index.css`,
`test/index.ts`, `test/ssr.ts`, tokenizer Node tests, `package.json`.

**Status:** done

Follow ADR-011 through ADR-015 and ADR-019. Use the marked lexer with
GFM enabled, reconstructing offsets from raw text. The tokenizer and
live preview modules run without a DOM. Use spans and escaped text,
never marked's HTML renderer. Keep the render function in the client
bundle. These module paths are planned seams, not existing files.

Introduce baseline inline styles now; 10 completes the theming surface.
Keep unsupported block syntax literal until 03 adds its supported kinds.

- [x] Tokenizer output identifies emphasis, strong emphasis,
  underline-bold, strikethrough and inline code with their exact
  marker and token-text ranges. `__text__` differs from `**text**`.
- [x] Links and GFM autolinks expose the appropriate text and marker
  ranges, including the URL of a bracketed link. Clicking their text
  does not navigate or prevent placing the caret.
- [x] Formatting preserves the complete value, including markers,
  whitespace, literal angle brackets, ampersands and unsupported
  syntax. HTML-like value text never becomes executable markup.
- [x] Typing and deletion at token boundaries and across nested
  inline tokens preserve the caret or selected range after re-styling,
  including offsets around supplementary Unicode characters.
- [x] Multiple edits before the next animation frame all appear in
  the next preview with no lost input or duplicate input events.
- [x] A composition session preserves its composing text and selection
  without rebuilding the live preview; composition end updates the
  preview and value without an extra user-change notification.
- [x] `MarkdownArea.render()` in Node produces markup whose decoded
  text equals the normalized default value, including HTML-sensitive
  text. Rendering needs no browser DOM.
- [x] Hydrating that markup recovers the same `value` and
  `defaultValue`, accepts subsequent edits, and requires no separate
  attribute or data payload containing the value.
- [x] Property-based tokenizer tests show that ranges remain within
  the normalized value, are ordered and non-overlapping at each
  token level, and cover the value exactly with unformatted gaps.

Use tokenizer output, browser public APIs and decoded SSR text as the
test seams. Do not assert class names, markup strings, CSS or private
state. Record manual review of inline appearance, CJK composition and
smooth typing around 20KB; do not substitute synthetic composition
events for the real IME check.
