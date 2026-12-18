# Gap-fill: tokenizer fence rule, `inFencedCode` and container child mapping

Provenance: Gap-fill (evaluation/synthesis.md "Gaps for targeted discovery" 1 and 2). Source: `src/tokenizer.ts` at the current working tree (no `src/fence-window.ts` exists there; `git status` shows `src/` unmodified). Probes: `/private/tmp/claude-501/s/109694201414/scratchpad/gap1/`. All three properties are Node Hegel tests against `src/tokenizer.ts` and `marked`'s `Lexer.lex` as oracle.

### fence-close-rule-agrees-with-marked -- processCode reads a fence as closed exactly when marked does

| | |
|---|---|
| **Type** | Safety |
| **Property** | For every top-level fenced `code` token that `Lexer.lex(v, { gfm: true })` reports, `tokenize(v)` holds one `fenced-code` token with a close marker (two markers) exactly when `marked` closed the fence, and the value slice at its text range equals `marked`'s `code.text` after removing the opener's indent and trailing newlines. |
| **Invariant** | `Always`. The closed oracle is independent of the SUT: re-lex `raw` (trailing newlines cut) plus `\nZZ`; the fence is closed iff `ZZ` is not in the first token's text. The text check is a boundary variant (see Open Questions). |
| **Antithesis Angle** | None for the tokenizer itself (deterministic per input). The highlighter and `inFencedCode` consume the same rule, so run it in CI at high case counts. |
| **Why It Matters** | AGENTS.md says `processCode` "must keep matching" `marked`'s closing rule; a line of code read as a closer ends the highlighted span early, and a closer read as code swallows the next block. G-TOK-6 had no differential. Probe: 20,000 values from 27 line shapes (fences of both characters, lengths 2-5, trailing spaces and tabs, `> x` info, backtick info strings, 1-4 space and tab indents, container lines) gave 0 closed-state mismatches and 0 token-count mismatches, so this is a regression guard. |
| **Priority** | P2 |
| **Provenance** | Gap-fill: inFencedCode and fence-closing differential (G-TOK-6) |
| **Hegel test** | Node; 1-5 lines drawn from the line shapes above, optional trailing newline; skip values where `Lexer.lex` throws; compare closed state and token count for non-indented code tokens (indented ones are tokenized as `fenced-code` with no fence, so exclude by `codeBlockStyle`). |
| **Driver** | Hegel-node. |
| **Run mode** | CI-only. |

**Open Questions:**

- The text range is not exactly `marked`'s `code.text`: an opener indented 1-3 spaces leaves the code lines' indent in the slice (`"   ```\n  a\n  ```"` gives `"  a"`, marked `"a"`), and an unclosed fence followed by a final newline keeps it (`"```\na\n    ```\n"` gives `"a\n    ```\n"`, marked `"a\n    ```"`). Both reach the highlighter. Is that accepted? `(needs human input)`
- `"```a`b\nx\n```"` is a paragraph plus an unclosed one-line fence in `marked`; the tokenizer agrees. Pin as a fixed case.

- Confidence: high
- Evidence: properties/fence-close-rule-agrees-with-marked.md

### in-fenced-code-agrees-with-marked -- inFencedCode equals marked's fenced code ranges, in containers too

| | |
|---|---|
| **Type** | Safety |
| **Property** | For a value `v` and a position `pos` that is not on a fence line, `inFencedCode(v, pos)` is true exactly when a fenced (non-indented) `code` token of `Lexer.lex(v)` covers the line of `pos`: at the top level by character range (an unclosed fence runs to the end of the value), inside a blockquote or list item by line range. A value that already holds U+E000 and the following private-use characters gets a probe that is not in the value. |
| **Invariant** | `Always`. The oracle lexes the value without a probe, so a probe that changes parsing is a defect, not a convention. Boundary variant: positions at column 0 of a line inside a blockquote fence. |
| **Antithesis Angle** | None (pure and deterministic). The consumer is the list Enter handler, which calls it on every Enter; its element-level property is `list-enter-continuation-matches-marked`. |
| **Why It Matters** | G-TOK-5/C19: AGENTS.md tells maintainers not to go back to hand matching because `inFencedCode` follows `marked`. Probes: 21,028 top-level (value, position) pairs and 17,069 container line ends agree with the oracle; a value holding U+E000 gets a different probe (C19 is not reproduced in the working tree). One real gap: the probe replaces the line's first characters when `pos` is at column 0, which removes the `>` prefix of a quoted line, so `"> ```\n> a\n|> b"` and `"> > ```\n> > a\n> |> b"` return false while the same line is inside the fence. A caret at column 0 of a quoted fenced line is outside the claim the docs make. |
| **Priority** | P2 |
| **Provenance** | Gap-fill: inFencedCode and fence-closing differential (G-TOK-5, C19) |
| **Hegel test** | Node; lines from fence openers and closers of both characters and lengths 3-5, `    ` and `\t` indented fence-like lines, `- `, `1. `, `> `, `> > ` and two-space continuation prefixes, plain text, blank lines; positions at line ends and after the prefix are the positive variant, column 0 of a `>` line is the boundary variant (reported as a known gap, expected to fail on first run); one fixed case with U+E000 in the value. Exclude positions on lines that match a fence opener or closer (a probe there changes whether the line is a fence). |
| **Driver** | Hegel-node. |
| **Run mode** | CI-only. |

**Open Questions:**

- Is `pos` at column 0 of a quoted fenced line in scope? The Enter handler's list-marker regex needs text before the caret, so the live effect is small. `(needs human input)`
- Positions on fence lines are excluded here because the probe decides (`"```|"` is a fence with an info string, `"``|`"` breaks it). Is the opener-counts-once-complete rule in the JSDoc meant to cover a caret inside the closing fence? `(needs human input)`

- Confidence: medium
- Evidence: properties/in-fenced-code-agrees-with-marked.md

### container-child-token-on-its-own-line -- Child tokens in blockquotes and list items sit on their source line

| | |
|---|---|
| **Type** | Safety |
| **Property** | For a value of two to four lines, each a container prefix (`> `, `>`, `>\t`, none for lazy continuation, `- `, `- [ ] `, `1. `, short and long continuation indents) plus a body drawn from a few formats that repeat the same text (`*a*`, `**a**`, `` `a` ``, `~~a~~`, `_a_`, `*a* *a*`, `a`), the tokenizer's inline child tokens (a) have pairwise distinct ranges, (b) number as many on each source line as `marked` reports for it, and (c) for single-line children have a marker-to-marker slice equal to `marked`'s inline `raw`. |
| **Invariant** | `Always` in the positive variant (single-level quotes, no list inside a quote). Boundary variant: nested quotes over two lines, which fails (D1 class). |
| **Antithesis Angle** | None for the mapping itself. The wrong range shows up in the element as D1 text growth, so the element-level properties (`dom-matches-render-after-edits`, `restyle-never-changes-value`) are where Antithesis time goes. |
| **Why It Matters** | G-TOK-7, commits 06231ac and 89bae94: a child mapped onto the first copy of repeated text keeps the text but styles the wrong line, which the text-preservation properties cannot see. Probes: 19,408 positive-variant values (3 line-prefix kinds, repeated bodies, tabs, lazy lines) gave 0 slice, duplicate or per-line count mismatches, so the `childStarts()` fix holds. Boundary: `"> > a\n> > *b*"` gives an emphasis whose range is `"> *"` (text `" "`) on the nested blockquote, the outer blockquote marker is `"> > a\n> "`, and `">> a\n>**a**"` gives `">**a*"`. 256 of 30,000 values with nested quotes fail. Lists inside quotes get no child tokens (documented), so `"> - a\n> _a_"` yields none. |
| **Priority** | P1 |
| **Provenance** | Gap-fill: container child-offset mapping (G-TOK-7) |
| **Hegel test** | Node; line-structured generator as above, `Lexer.lex` oracle walking `paragraph`, `text`, `blockquote`, `list`, `list_item` tokens and collecting `em`, `strong`, `del`, `codespan`; positive variant filters out nested `>` prefixes, quote-list prefixes and a first line indented four spaces or a tab (indented code, not a container); boundary variant keeps nested `>` and is reported, not asserted. |
| **Driver** | Hegel-node. |
| **Run mode** | CI-only. |

**Open Questions:**

- The nested quote case is the documented `> > a\n> > b` class; is the child range part of the same accepted limit? `(needs human input)`
- Multi-line children (an emphasis over a line break) are not covered; only single-line children have a checkable slice.

- Confidence: high
- Evidence: properties/container-child-token-on-its-own-line.md
