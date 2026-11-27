# ADR-013: GFM semantics, with `__text__` as underline-bold

**Date:** 2026-11-23

## Context

The value is stored and rendered elsewhere, by whatever Markdown
library the consumer uses. If the live preview interprets syntax
differently from that renderer, users see one thing while typing and
another after posting.

Discord's dialect is the obvious model for the editing experience, but
it is non-standard: `__text__` is underline (GFM: strong emphasis),
`||text||` is a spoiler, and `-# text` is subtext.

## Decision

Tokens follow GFM semantics, with one deliberate deviation:
`__text__` is underline-bold. The live preview shows it both bold and
underlined. `**text**` remains plain strong emphasis.

Other Discord-only syntax (spoilers, subtext) is not recognized and
shows as plain text.

## Consequences

A value written in the markdown area renders correctly in any GFM
renderer. The one difference degrades safely: a GFM renderer shows
underline-bold as bold, losing only the underline.

Consumers who want the underline after rendering must extend their
renderer to map `__text__` (as distinct from `**text**`) to underlined
strong emphasis. Most renderers do not distinguish the two delimiters
by default, so this is a documented caveat.
