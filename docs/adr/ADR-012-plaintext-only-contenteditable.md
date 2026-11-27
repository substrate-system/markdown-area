# ADR-012: Edit in a `plaintext-only` contenteditable

**Date:** 2026-11-23

## Context

The markdown area shows a live preview: tokens are formatted in place
(bold, italic, larger headings, a code font) while their markers stay
visible, as in Discord's message box.

Four ways to build that editing surface were considered:

1. **Overlay.** A transparent native `<textarea>` over a styled mirror
   of the same text. Undo, IME, spellcheck, mobile and accessibility
   come free. But every glyph must occupy the same box in both layers,
   so headings cannot change size, bold cannot change glyph width, and
   code cannot change font. The live preview shrinks to colors and
   backgrounds -- syntax highlighting, not a preview.
2. **`contenteditable="plaintext-only"`.** The browser only ever
   inserts plain text. On each input the element re-tokenizes the
   value, rebuilds the styled spans, and restores the caret by its
   character offset in the value.
3. **CodeMirror 6** with markdown decorations. Robust, but a
   dependency of roughly 100KB or more with its own DOM and styling
   model.
4. **EditContext API.** Chromium only.

## Decision

The editing surface is a `contenteditable="plaintext-only"` element
inside the host. The value is always the element's plain text; the
styled spans are derived from it and are never the source of truth.

## Consequences

The live preview can use any typography: sizes, weights, fonts.

Rebuilding the spans on input destroys the browser's native undo
stack, so the element keeps its own undo history.

Rebuilding the spans during IME composition breaks composition, so
re-styling waits until `compositionend`.

Accessibility semantics that a `<textarea>` provides for free must be
supplied by hand: `role="textbox"`, `aria-multiline="true"`, and label
association.

`plaintext-only` is supported in Firefox only from version 136
(March 2025), which sets the floor for supported browsers.
