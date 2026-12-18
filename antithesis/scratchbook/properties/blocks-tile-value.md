# Block ranges tile the value exactly

Code: `tokenizer.ts:tokenizeBlocks:62` (falls back to one empty-token block when nothing found), `lexBlocks:75` (silent skip near :82), `toBlocks`. Probes: held in 50k+ samples, so this is a regression guard and a precondition for the chained incremental property. Instrumentation: missing (tiling tested on 10 fixed values at `test/tokenizer.ts:1136`).

## Open questions

None.

## Instrumentation (corrected against existing-assertions.md)

No SDK assertions in `src/`; the only check is the fixed-value tiling test at `test/tokenizer.ts:1136`. Missing.

## Property changes

None. Invariant and assertion type unchanged (`Always`). Scope note: tiling holds even when `lexBlocks` silently drops a block (a skipped block's text joins the block before it; nothing found gives one empty-token block), so tiling cannot detect the skip; see `trailing-whitespace-keeps-block-tokens`.

## Evaluation refinements (2026-12-15)

Source: `evaluation/synthesis.md`. Applied to the catalog entry.

- Driver: Hegel-node. Run mode: CI-only.
- Both open questions resolved and dropped; Why It Matters records the end-of-value miss classes that tiling survives.

### Investigation Log

#### Do CR/CRLF values keep tiling in as-given offsets while tokens use normalized ones?

- Examined: `src/tokenizer.ts:62-122` (`tokenizeBlocks`, `toBlocks`), AGENTS.md "Blocks and segments"; probe `oq/p3.cjs`: 30,000 values built from fragments that include `\r\n`, `\r`, `\n`, `\r\n\r\n`, fences, lists, quotes, headings, `<a `, reference definitions and emoji. Checked: first block starts at 0, each block starts where the previous ends, last block ends at `value.length`, no block starts between a `\r` and its `\n`, empty value gives no block.
- Found: 0 failures in 30,000. Block ranges tile the as-given value for LF, CRLF, lone CR and mixed endings.
- Not found: any CRLF split or gap.
- Conclusion: resolved. The Hegel test should include CR and CRLF in the generator.

#### Can `indexOf(block.raw, offset)` miss for any marked output (C14)?

- Examined: `src/tokenizer.ts:75-94`, marked 18.3.0 lexer; probe `oq/b1.cjs` (80,000 values, `Lexer.lex` with `gfm:true`, each block's `raw` searched with the same `indexOf` walk as `lexBlocks`), `oq/b2.cjs`.
- Found: yes. 3,060 of 80,000 values hit a miss. 3,056 are a `list` as the last block of a value ending in one space or tab (`"- a "` lexes to raw `"- a\n"`); 4 are an `html` block as the last block whose input ends in a newline plus a whitespace-only line (`"<!--c-->\n\t"` lexes to raw `"<!--c-->\n\n"`, so a comment loses its token). No miss in the middle of a value, and none for paragraph, heading, blockquote, table, code, fenced code or hr in these samples. Tiling survives every miss.
- Not found: other block types that rewrite `raw`. The sample is bounded; marked minor versions may change this (see `dist-cjs-esm-render-equivalence`).
- Conclusion: resolved for marked 18.3.0 (the miss is real, classes listed). Handled in `trailing-whitespace-keeps-block-tokens`.
