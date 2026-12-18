# Chained incremental render equals full render

Code: `tokenizer.ts:retokenizeBlocks:137`, `isNonLocal:~238`, `live-preview.ts:rerenderSegments:138`. Existing: seeded mulberry32 differential in `test/live-preview.ts:641-780` (250 values x 12 edits, seeds 1,2, single edit from fresh render). Observation: since the full render is also the weak link (render-text-preserved), restrict the compared values to those where both agree is not required -- equality of the two renders is still checkable on corrupt output. Instrumentation: partial (seeded unit differential; none for chains).

## Open questions

- Can an edit be found whose incremental render differs from the full render only when the `EMPTY_ITEM` rule of `isNonLocal` is disabled? `(partial: not found in about 7.3M single edits over small alphabets plus about 0.44M chained steps; the repo case "an empty list item reaches a block far above" and the whole seeded suite still pass with the rule removed, so the rule is either redundant or needs a rare shape)`

## Instrumentation (corrected against existing-assertions.md)

Corrects the earlier note: `test/live-preview.ts:641-780` is already a chained differential (`value = next; segments = actual` in a loop of 12 edits per value, seeds 1 and 2, 250 values each, no highlighter on seed 1). It is partial coverage, not "single edit from fresh render". No SDK assertions in `src/`. Missing: scale, hostile generators, a mutation check per trigger rule.

## Property changes

- Scope: `isNonLocal` has three triggers (`]:`, `EMPTY_ITEM`, `<a `). AGENTS.md also lists a `#word` line with setext underline, but the code has no such trigger: commit 4fb7a13 replaced it with the `upToBlock` cut in `lexBlocks`. AGENTS.md is stale there.
- Assertion type and invariant unchanged (`Always`: `rerenderSegments(prev, segs, next)` equals `renderSegments(next)` in html, ranges, tokenStart and tokens).

## Evaluation refinements (2026-12-15)

Source: `evaluation/synthesis.md`. Applied to the catalog entry.

- Driver: Hegel-node. Run mode: CI-only, nightly at 1M+ steps.
- C13 closed for marked 18.3.0; Targets column now `--`. Antithesis Angle drops the `#word` plus setext trigger (removed in 4fb7a13). Generator: trigger strings at fragment level.
- Only the `EMPTY_ITEM` question remains, tagged partial; its log entry is under "How common must a trigger be" and is cross-referenced below.

### Investigation Log

#### Does drift appear only when chained?

- Examined: `src/tokenizer.ts:137-215` (`retokenizeBlocks`), `src/live-preview.ts:138` (`rerenderSegments`), `test/live-preview.ts:641-780`; chain probe `oq/c2.cjs` (fragment generator with the trigger strings, each step feeds the incremental result into the next, compared to the full render on html, start, end, tokenStart and tokens). Runs: seeds 1 and 2 x 3,000 values x 15 edits (90,000 steps), list-heavy (60,000), setext-heavy (60,000), trailing-whitespace list-heavy (192,000), NBSP-heavy (96,000), and three more list-heavy seeds (290,000).
- Found: 0 mismatches on the unmutated source across about 500,000 chained steps. With the `]:` rule disabled, 35 mismatches in 45,000 steps, only 2 of them at the first edit, so the per-step rate is the same chained or not (0.07% first step, 0.08% later). Same for the `<a ` rule (7 of 45,000, none at the first step).
- Not found: any mismatch that needs a chain. The existing differential is already chained.
- Conclusion: resolved. No chain-only drift class found. The question of what the generator must contain is below.

#### Is `OPEN_A_TAG = /<a /i` complete (`<a\t`, `<a\n`)?

- Examined: marked 18.3.0 `node_modules/marked/lib/marked.esm.js` (`startATag:/^<a /i`, `endATag:/^<\/a>/i`), `src/tokenizer.ts:226-242`, probe `oq/c1.cjs`.
- Found: marked sets `inLink` only for `<a ` followed by a literal space, case-insensitive: the same pattern as `OPEN_A_TAG`. `<a\thref=x>`, `<a\nhref=x>`, `<a>` and `<abbr>` do not set it: a bare URL after them is still an autolink (probe: `<a href=x>` suppresses the bare-URL autolink, `<a\thref=x>` does not). `OPEN_A_TAG` is unanchored, so it is a superset and only costs a full lex.
- Not found: any form that sets `inLink` and escapes `OPEN_A_TAG`.
- Conclusion: resolved for marked 18.3.0 (C13 closed). It depends on the installed marked version, which is a separate open question under `dist-cjs-esm-render-equivalence`.

#### How common must a trigger be in the generator for the test to bite?

- Examined: mutation probes: scratch copies of `src/tokenizer.ts` with each `isNonLocal` condition replaced by `false`, bundled to `oq/lib_noref.cjs`, `lib_noempty.cjs`, `lib_noa.cjs`, run against the chain probe and against the repo's own `test/live-preview.ts` (esbuild, node). The repo source was not modified.
- Found: repo suite: `]:` removed -> 2 failures; `<a ` removed -> 5 failures (3 named cases and both seeded differentials); `EMPTY_ITEM` removed -> 0 failures (153 of 153 pass). Chain probe, fragment generator with `]:`/`[x]` and `<a href=x>`/URL fragments, 1 to 12 fragments per value: `]:` rule killed at 35 of 45,000 steps, `<a ` at 7 of 45,000 (about 0.08% and 0.016%). `EMPTY_ITEM` removed: 0 mismatches in about 440,000 list-heavy and NBSP-heavy chained steps and in 6,819,939 exhaustive single insertions over a 9-fragment alphabet up to 6 fragments (`oq/c5.cjs`). The repo's own regression value `- \n\u00a0\n\nq` -> `- \n\u00a0\n\n\tq` gives the same markup with the rule removed (`oq/c4.cjs`).
- Not found: a value pair where the `EMPTY_ITEM` rule is needed.
- Conclusion: for `]:` and `<a ` the generator needs those strings at fragment level and tens of thousands of steps; at 1M+ steps the property bites. The `EMPTY_ITEM` rule is not killed by the repo suite or by about 7M edits, which breaks the AGENTS.md rule that each rule must fail when disabled. Left as `(partial: ...)`. A human or a targeted construction of the marked empty-item case is needed to confirm the rule's necessity.

#### Side findings

- marked throws on a few malformed inputs (2 of 60,000 list-heavy values) in the full lex as well; the generator must treat a throw as a skip on both sides.
- Reuse rate matters: with the default fragments only 14% of steps reuse any block (the rest take the full-lex path via a trigger), so a generator rich in `]:` or `<a ` mostly tests the full path against itself. Use a trigger-free fragment set for most cases.

#### Can an edit be found that needs the `EMPTY_ITEM` rule?

- Synthesis cross-reference (2026-12-15): this question was investigated under "How common must a trigger be in the generator for the test to bite?" above (mutation probe with the rule disabled: 0 mismatches in about 6.8M exhaustive single insertions and about 440,000 chained steps; the repo suite passes with the rule removed). No new investigation. Tag stays `(partial: ...)`.
