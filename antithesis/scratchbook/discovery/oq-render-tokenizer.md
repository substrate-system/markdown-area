# Open-question investigation: Renderer text fidelity and Tokenizer offsets

Scope: the 8 properties of catalog categories 1 and 2 (list confirmed against the catalog). Evidence files in `properties/` carry the full `### Investigation Log`. Probes live in `/private/tmp/claude-501/s/109694201414/scratchpad/oq/` (esbuild bundles of `src/`, mutation copies of `tokenizer.ts`; `src/` and `test/` untouched).

## render-text-preserved

Resolved:
- CRLF values: preservation does not depend on line ending (40,000 values in LF, CRLF and mixed forms, 0 differences). Compare the concatenated text against `v` as given; run CR/CRLF in the generator.

Remaining (catalog text):
- Which loss classes are accepted limits beyond AGENTS.md's three (reference links, nested blockquote over lines, nested empty list items)? A tab after a nested `>` also loses text on one line (`> > \ta`). `(needs human input)`
- Should `applyPreview` and SSR `render` fall back to escaped plain text when the text differs? No guard exists today. `(needs human input)`

Changed: no change to invariant or type. D1 and D2 are inside the documented classes; the "wider than documented" claim holds via the tab class (and a lone surrogate). Why It Matters can say so.

## render-readback-is-a-projection

Resolved: none fully.

Remaining:
- Does "does not preserve the text of every value" allow growth, or only a one-time change? Growth measured: `> > a\n> > b` 11,14,20,32,56,104,200; `[x]\n\n[x]: /u` roughly doubles per pass. `(needs human input)`
- Should well-formedness also be asserted on element write paths? `(partial: only limitEdit guards surrogate pairs (src/index.ts:1403-1418); every renderer output reaches the host through applyPreview unchecked; format and undo paths not probed in a browser)`

Changed: no.

## incremental-chain-equals-full

Resolved:
- Chain-only drift: none found (about 500,000 unmutated chained steps; the existing `test/live-preview.ts` differential is already chained, not single-edit).
- `OPEN_A_TAG`: marked 18.3.0 `startATag` is `/^<a /i`, identical; `<a\t`, `<a\n` do not set `inLink` (C13 closed for this version).
- Trigger frequency: `]:` and `<a ` rules are killed by the repo suite and by a chain probe at about 0.08% and 0.016% of steps; fragment-level trigger strings and tens of thousands of steps needed.

Remaining:
- Can an edit be found that needs the `EMPTY_ITEM` rule? `(partial: not found in about 7.3M single edits and about 0.44M chained steps; the repo suite, including its empty-item regression case, passes with the rule removed, so the rule is redundant or needs a rare shape)`

Changed: scope note only. AGENTS.md lists a `#word` + setext full-lex trigger that no longer exists (replaced by the `upToBlock` cut, commit 4fb7a13); `isNonLocal` has three conditions. Existing-assertions note corrected (differential already chained).

## ssr-markup-matches-client

Resolved:
- `render` returns the whole `<markdown-area ...attrs>inner</markdown-area>`; attributes come only from the `attrs` option (props arg ignored), values are entity-escaped, bad attribute names dropped. Strip the tags with the regex used in `test/ssr.ts`.

Remaining:
- Should SSR fall back to escaped plain text when the text differs? `(needs human input)`
- Is the double leading-newline drop known and intended? Code confirms two drops (`src/index.ts:39` and `:1466`); README, ADR-017 and ticket 01 never describe the combination; no hydration test with a leading newline. `(needs human input)`

Changed: oracle shape (strip host tag); no change to invariant or type. Candidate fault: `render({}, {children:'\n\n# T'})` hydrates to `'# T'` (code-read, not run in a browser).

## dist-cjs-esm-render-equivalence

Resolved:
- `dist/` freshness: gitignored (ADR-007), CI runs `npm run build` before tests, and the working-tree `dist/` is stale (826 of 20,000 `renderPreview` outputs differ from `src`). The test must run after a build or build to scratch.

Remaining:
- Is the `marked` range (`^18.3.0`, lockfile tracked) deliberate? No policy text. `(needs human input)`

Changed (premises corrected): the builds are unbundled (`marked` and `microtags` external; only `.min.js` is bundled); `dist/*.cjs` `require` the ESM `.js` siblings (needs Node 22.12+, no `engines` field), so ESM vs CJS differ only in the entry files (0 differences in 20,000 values). New check: every `exports` target must exist. `./min/*` with `require` maps to `dist/*.min.cjs`, which is never built, so `require('<pkg>/min/index')` throws MODULE_NOT_FOUND (verified). Candidate fault. Invariant and type (`Always`) unchanged.

## token-ranges-bounded-and-flat

Resolved:
- CRLF: token lists are identical for LF and CRLF forms (0 of 40,000 differ); bounds are against the normalized length.

Remaining:
- Is a range past the end, before the start or inverted allowed by contract? Violations come in three classes (reference links with negative ranges, indented code and tab-indented lines past the end, a tab after a nested `>`); only the newline reach-over and the reference-link marker are documented. `(needs human input)`

Changed: split into a positive `Always` variant (excluding those three classes) and a boundary variant that reports them. Type unchanged.

## blocks-tile-value

Resolved:
- CR/CRLF tiling: holds in as-given offsets (30,000 mixed-ending values, 0 failures, no CRLF split).
- `indexOf(raw)` miss: yes, real, but only at the end of the value: a `list` ending in one space or tab (3,056 of 80,000 values) and an `html` block followed by a whitespace-only final line (`<!--c-->\n\t`, 4 values). Tiling survives; no other type in the sample.

Remaining: none.

Changed: no. It cannot detect the skip; that is `trailing-whitespace-keeps-block-tokens`.

## trailing-whitespace-keeps-block-tokens

Resolved:
- Block types that rewrite `raw` at end of input: `list` and `html` only (bounded sample, marked 18.3.0).
- Mid-document skip in `retokenizeBlocks`: no. `isSameBlock` rejects a dropped last block; the fallback lexes to the value end as the full lex does. 0 mismatches in 192,000 chained steps.

Remaining:
- Is the documented empty `- ` limit meant to cover any final trailing space? `(needs human input)` (AGENTS.md says "currently", in a test-oracle note; README lists lists as recognized; no test pins it.)

Changed: scope widened to include a final whitespace-only line after an HTML comment (`<!--c-->\n ` loses its comment token); the generator needs both "one trailing space or tab on the last line" and "append a whitespace-only final line". Invariant and `Always` unchanged. No property was invalidated.
