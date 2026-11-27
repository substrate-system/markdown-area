# ADR-014: Tokenize with the `marked` lexer

**Date:** 2026-11-23

## Context

The live preview needs, for every token, the exact position of its
markers and its token text in the value. The tokenizer must agree with
GFM ([ADR-013](ADR-013-gfm-with-underline-bold.md)); every place it
disagrees with the consumer's renderer is a place where the preview
lies.

Candidates were a hand-written tokenizer (small, but GFM's emphasis
rules are easy to get subtly wrong), `@lezer/markdown` (reports a
position for every marker node), micromark, and `marked`.

## Decision

Use `marked` (`marked.lexer` with `gfm: true`) as the tokenizer. Its
renderer is not used: the live preview builds its own spans from the
token stream, and every piece of the value is inserted as text, never
as HTML.

## Consequences

`marked` is a runtime dependency, about 16KB minified and gzipped
(measured on 18.3.0). It runs in Node, so server render can share it.

`marked` reports each token's `raw` source, not its offsets. Offsets
are reconstructed:

- Concatenating the block tokens' `raw` reproduces the value once
  `\r\n` and `\r` are normalized to `\n`, so the value is normalized
  the same way on input.
- Within a token, markers are the parts of `raw` not covered by the
  child tokens' `raw`.
- Container blocks (blockquotes, list items) strip their `> ` or
  indentation prefix from every line before tokenizing children, so
  for multi-line containers child offsets are mapped line by line,
  not found by substring search. This is the riskiest part of the
  mapping and gets dedicated tests.

`__text__` and `**text**` are both `strong` tokens; underline-bold is
detected from the token's `raw`.

`marked` is not a full CommonMark implementation. Where it and the
consumer's renderer disagree on an edge case, the preview follows
`marked`.
