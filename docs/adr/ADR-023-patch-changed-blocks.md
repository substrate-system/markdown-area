# ADR-023: Patch the changed blocks instead of replacing all markup

**Date:** 2026-11-30

## Context

When a re-style does have to write
([ADR-022](ADR-022-skip-unchanged-restyle.md)), the change is almost
always inside one top-level block: the paragraph, heading, list or
fence being edited. Replacing all of the host's `innerHTML` still
rebuilds every other block, costs DOM work in proportion to the whole
value, and drops the spellcheck and assistive technology state of
blocks the user never touched. Editors that avoid this, such as
ProseMirror and CodeMirror 6, patch only what differs.

`renderPreview` returns a flat run of top-level spans and escaped plain
text. Plain text from neighboring blocks (a paragraph, the blank line
after it, the next paragraph) parses into a single text node, so the
host's child nodes do not line up one-to-one with blocks.

## Decision

The render is split into **segments**: one per top-level block of the
`marked` lexer's output, blank-line runs included, each carrying its
range in the value and its markup. `renderPreview(value)` is the
concatenation of the segments' markup, so its output, and server render
([ADR-011](ADR-011-server-rendering.md)), do not change.

Each host keeps the value and segment list it last rendered. On
re-style:

1. Diff the old and new segment lists. Segments equal at the front
   (same range, same markup) form the unchanged prefix; segments equal
   at the back (same markup, range shifted by the change in value
   length) form the unchanged suffix. What lies between is the dirty
   range, in offsets of the new value.
2. Map the dirty range's ends to DOM positions by walking text nodes.
   [ADR-019](ADR-019-textcontent-is-the-value.md) makes this exact.
3. Apply [ADR-022](ADR-022-skip-unchanged-restyle.md) to the dirty
   range; if the DOM there already matches, stop.
4. Otherwise replace the range with a DOM `Range`: delete its contents
   and insert a fragment parsed from the dirty segments' markup. A
   `Range` is used rather than child indices because it splits a text
   node that straddles a segment boundary.

The whole host is still replaced on first render, when a highlighter is
installed or notifies
([ADR-021](ADR-021-pluggable-code-highlighter.md)), and whenever the
host has no cached render.

No wrapper elements are added: the host's children have the same shape
as today, and the span class names stay the semver-covered styling
API.

## Consequences

DOM work per input is proportional to the edited block, not the value.
Blocks outside the dirty range keep their nodes.

The invariant gains a testable form: after any sequence of edits, the
host's DOM, serialized as in ADR-022, equals `renderPreview(value)`.
Tests check it after edits at block boundaries, where a `Range`
deletion can leave an emptied span behind; the implementation must not
leave one.

The cached render is a new way to go stale. Any code that writes the
host's DOM without going through `applyPreview` leaves the cache
describing markup that is no longer there. Every write goes through
`applyPreview`, including undo/redo and list edits, which today set
`innerHTML` directly.
