# ADR-021: A pluggable code highlighter, with Prism as an opt-in adapter

**Date:** 2026-11-27

Amends the original markdown-area spec, which listed fenced code blocks
as "language label shown, no syntax highlighting". With no highlighter
installed that still holds.

## Context

The token text of a fenced code block renders in one flat color, and
the language label after the opening fence changes nothing. Every part
of the value is inserted as escaped text, so a page author has no place
to plug in a highlighter, in the browser or in server render.

Any highlighter must keep the value exact: the host's `textContent` is
the value ([ADR-019](ADR-019-textcontent-is-the-value.md)), so output
that adds or drops a character corrupts what the form submits. A page
that never shows code should not download a highlighter, and a page
that does should not download grammars for languages nobody writes.

## Decision

The core defines a `Highlighter` type and a `useHighlighter()`
function, exported from the main entry:

```ts
interface Highlighter {
    highlight(code:string, lang:string):string|null;
    subscribe?(listener:() => void):() => void;
}
```

- There is one highlighter per page (per process in Node), shared by
  every markdown area and by server render. `useHighlighter(null)`
  uninstalls it.
- It applies only to the token text of a fenced code block whose
  opening fence has an info string: the lines between the fences, or up
  to the end of the value when the block is not closed. Fence lines
  render as markers as before. Inline code, indented code and fences
  without an info string never reach it.
- `lang` is the first whitespace-delimited word of the info string. The
  tokenizer passes the whole info string through unchanged and knows
  nothing about highlighting ([ADR-014](ADR-014-marked-lexer.md)); the
  live preview module takes the first word.
- `highlight()` returns HTML whose text content equals `code` exactly,
  or `null` to render the block as plain text. The core trusts this and
  does not verify it.
- Highlighting happens in `renderPreview`, so the client re-style and
  server render highlight the same way.
- `subscribe` lets a highlighter tell connected areas that a later
  `highlight()` call may return something new, so they re-style through
  the caret-preserving path without changing the value.

The library ships a Prism adapter as a separate entry,
`@substrate-system/markdown-area/prism`. `prismjs` is an optional peer
dependency, and the main entry contains no Prism. The page author maps
each fence name to a language loader that dynamically imports that
grammar, so a grammar is downloaded the first time a block in that
language appears. The library ships no token colors.

## Consequences

A highlighter's output is inserted as HTML, not escaped text. This is a
new trust boundary: a custom highlighter that fails to escape `<` or
`&` lets user-typed text become markup and breaks the value. Prism
encodes its input, so the shipped adapter is safe.

Every re-style calls `highlight()` again for every highlighted block,
at most once per animation frame. Caching output is a possible
follow-up if profiling shows a need.

Other highlighters (Shiki, highlight.js) can be plugged in through the
same contract without changes to the core.
