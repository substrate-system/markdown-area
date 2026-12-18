# ADR-027: The render never throws and never loses text

**Date:** 2026-12-16

Builds on [ADR-019](ADR-019-textcontent-is-the-value.md).

## Context

The preview is rendered from whatever the user types or a page sets,
including hostile input. The render can fail in two ways. It can throw:
deeply nested containers or emphasis overflow the stack, and `marked`
throws on some malformed inputs. Or it can run and produce markup whose
text differs from the value, because a token offset is mapped wrongly
or a highlighter changes its input. A throw leaves the host without a
preview. Wrong text is worse: the host's `textContent` is the value
(ADR-019), so the next read submits something the user did not write.

## Decision

The render never throws and never loses text. Where it cannot style a
part of the value faithfully, it drops the styling and keeps the text.
Two mechanisms enforce this:

- **A nesting cap.** Past a fixed depth of container or emphasis
  nesting, the rest of the block renders as plain text. A block on
  which `marked` throws renders as plain text too.
- **A plain-text safety net.** A segment whose markup text does not
  equal its value range renders as that range, escaped, with no
  styling. Differences that are intended (a CRLF counts as one
  character in token offsets, and indented code takes the newline
  after its block) do not trigger it.

## Consequences

- A bug in offset mapping or in a highlighter costs styling in one
  block, never the text.
- The net hides mapping bugs from tests that compare rendered text with
  the value. Tests of the token ranges themselves remain the oracle for
  those.
- The net compares text, not markup. It is not a sanitizer: a
  highlighter must still escape its output.
- Input past the nesting cap is not styled.
- Full and incremental renders must apply both rules alike
  ([ADR-024](ADR-024-incremental-tokenize.md)).
