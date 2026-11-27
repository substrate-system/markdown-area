# ADR-019: The host's `textContent` is always the value

**Date:** 2026-11-24

## Context

The live preview wraps parts of the value in styled spans. The host
must still turn its own markup back into the value: to read the value
after the user types, to read a default value from server-rendered
markup ([ADR-017](ADR-017-default-value-from-children.md)), and to
place the caret by its character offset.

## Decision

At every point where the element reads its DOM, the host's
`textContent` is exactly the value:

- Markers are real text inside the spans, never generated content.
- Line breaks are literal `\n` text, shown with
  `white-space: pre-wrap`; no `<br>` and no block elements that imply a
  break.
- Nothing is inserted as text that is not in the value. Decoration
  that is not text (the placeholder, list bullets if any) comes from
  CSS.

Server render ([ADR-011](ADR-011-server-rendering.md)) runs the same
tokenizer in Node and outputs the same spans, so the first paint shows
the live preview.

## Consequences

Reading the value, reading a server-rendered default value, and
mapping the caret to and from a character offset all reduce to walking
text nodes.

Block styling (a code block's background, a blockquote's bar) must
come from CSS that adds no characters and no implicit line breaks, for
example backgrounds on inline spans or pseudo-elements. This
constrains the CSS.

The invariant is easy to test: for any value, the rendered markup's
text equals the value.
