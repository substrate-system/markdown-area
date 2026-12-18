# ADR-024: Re-tokenize from the edited block, not the whole value

**Date:** 2026-11-30

## Context

With [ADR-022](ADR-022-skip-unchanged-restyle.md) and
[ADR-023](ADR-023-patch-changed-blocks.md), the remaining work that
grows with the whole value on every input is tokenizing: `Lexer.lex`
over the full value ([ADR-014](ADR-014-marked-lexer.md)), then
rendering and highlighting every segment
([ADR-021](ADR-021-pluggable-code-highlighter.md)). CodeMirror 6's
parser, Lezer, avoids this by reusing the unchanged parts of the old
parse tree.

Markdown blocks are mostly independent, but not entirely. An edit can
change blocks other than the one it is in:

- a setext underline (`---`) turns the paragraph above into a heading;
- a line with no blank line before it can join the block above (lazy
  continuation, list items, paragraphs);
- an unclosed fence runs to the end of the value;
- a link reference definition changes links anywhere in the value;
- removing a blank line can join two blocks.

## Decision

The tokenizer gets an incremental entry point. Given the old value, its
segments (with their tokens) and the new value, it:

1. Finds the edit window from the common prefix and suffix of the old
   and new values.
2. Picks a start: the old segment containing the edit start, moved back
   at least one segment, and further back until it follows a blank-line
   segment or is at offset 0.
3. Lexes the new value from that start through the old segment
   containing the edit end, plus one lookahead segment (shifted by the
   change in length).
4. Checks that it has resynchronized: the last block it lexed must equal
   the corresponding old segment, shifted. If not, it extends by one
   more old segment and lexes again. At the end of the value the tail is
   lexed in full.
5. Splices: the old prefix segments, the new segments, and the old
   suffix segments shifted by the change in length.

Only the new segments are rendered and highlighted; the others keep
their markup.

It falls back to a full tokenize when the old or new value contains a
link reference definition, when there is no cached segment list, and
when the highlighter changes.

## Consequences

Tokenizing, rendering and highlighting per input are proportional to
the edited blocks, except when the edit legitimately reaches the end of
the value (opening a fence), which costs what a full tokenize costs
today.

Correctness depends on the boundary rules above, and full tokenizing is
the oracle. Node tests compare incremental and full tokenizing over
generated values and generated edits; a mismatch means a rule must
widen or a case must fall back. The tokenizer stays pure, so these
tests run in Node.

Offsets from a partial lex start at the chosen start, not at 0, so the
tokenizer's `indexOf`-based offset reconstruction takes that base
offset.

`src/tokenizer.ts` gains state it did not have: the previous segment
list, owned per host by `src/index.ts`. Server render keeps calling the
full path.
