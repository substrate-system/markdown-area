# Container child tokens sit on their source line

Code: `src/tokenizer.ts:processContainerInline:592`, `childStarts:809`, `buildLineMap:524`, `mapStrippedOffset:557`. Fix commits 06231ac, 89bae94. Instrumentation: none; `test/tokenizer.ts` checks fixed shapes. Missing.

## Open questions

- Nested quote over two lines gives wrong child and parent ranges (D1 class). Accepted limit or defect? `(needs human input)`

## Property changes

Gap-fill property, P1 because the boundary variant fails. Second pass
(2026-12-15): clause (c) is extended to multi-line children. For a child
that spans a line break, the slice from its first marker to its last
marker, with the container prefix of each continuation line removed,
equals `marked`'s inline `raw` (probe below, 0 mismatches). The Hegel suite
reports the nested-quote boundary as
`faults/nested-blockquote-child-ranges-duplicate-text.md`.

### Investigation Log

#### Do container child tokens map to the line they came from when the text repeats?

- Examined: `src/tokenizer.ts:524-830`. Probes `gap1/h.ts` (30,000 values of 2-4 lines, prefixes `> `, `>`, `>\t`, none, `> > `, `>> `, `  `, ` `, `- [ ] `, `- [x] `, `1. `, `   `, `>  `, `\t`; bodies `*a*`, `**a**`, `` `a` ``, `~~a~~`, `a`, `*a* *a*`, `_a_`; oracle `Lexer.lex` inline tokens), `gap1/i.ts` and `gap1/j.ts` (dumps).
- Found: with nested `>` prefixes removed (19,408 values) there are 0 slice mismatches, 0 duplicate ranges and 0 per-line count mismatches once values whose first line is indented four spaces or a tab (indented code) are excluded. With nested quotes, 256 of 30,000 mismatches, for example `"> > a\n> > *b*"`: the inner blockquote marker is `"> a\n> "`, the emphasis range slices to `"> *"` with text `" "`; `">> a\n>**a**"` slices to `">**a*"`; `"> > a\nb *c*"` (lazy) gives a text range `"> a\nb *c*"` for the inner quote. With a list in a quote (prefix `> - `), the value `"> - a\n> _a_"` yields no child token (documented).
- Not found: a child on the wrong line for single-level quotes, lazy continuation, `>\t`, short continuation indent or task items.

#### Is the nested-quote child range part of the documented `> > a\n> > b` limit?

- Examined: AGENTS.md "Blocks and segments" and "Block tokens and container mapping" ("A nested blockquote over two lines still duplicates text today (`> > a\n> > b`)"), `sut-analysis.md` 6c, the fault report above, the Hegel run `adv1run/r3-fences-big.txt` (`"> > *a*\n> *a*"` gives slices `["*a*","> *"]`).
- Found: AGENTS.md documents the text duplication for this shape as a known state ("still ... today"), which reads as a limitation awaiting a fix, not an accepted contract. The child-range error is the same mapping failure (`mapStrippedOffset` with a two-level prefix map) seen at the token level.
- Not found: a decision that nested quotes are out of scope, or a ticket to fix them.
- Conclusion: `(needs human input)`; the positive variant excludes nested quotes until the owner decides.

#### Can multi-line children be checked? (second pass, 2026-12-15)

- Examined: probes `oq6/ml.ts` (seven fixed shapes) and `oq6/ml2.ts` (20,000 seeded two- and three-line values whose child opens on one line and closes on the next; prefixes `> `, `>`, `- `, `1. `, `- [ ] `, `* `, and a lazy second line; bodies `*`, `**`, `` ` ``, `~~`, `_` around repeated text `a`, `a a`, `b`, `x`; an optional earlier same-format child on the first line). Oracle: `Lexer.lex` inline `raw` of `em`, `strong`, `del`, `codespan`.
- Found: 0 mismatches and 0 duplicate ranges. The tokenizer's markers sit at both ends of the multi-line child, and its text range includes the continuation line's prefix (for `"> *a\n> b*"` the text is `"a\n> b"`), so the check strips the prefix (`>` plus one optional space, or the indent) from each continuation line before comparing with `raw`.
- Not found: a multi-line child on the wrong line.
- Conclusion: resolved. Clause (c) now covers multi-line children with the prefix-stripped comparison; removed from Open Questions.
