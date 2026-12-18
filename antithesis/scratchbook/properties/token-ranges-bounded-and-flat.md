# Token ranges are in bounds, ordered, non-overlapping

Code: `tokenizer.ts:tokenize:337`, `tokenizeBlocks:62`, `processContainerInline:592`, `buildLineMap`/`mapStrippedOffset`, marker/text range construction in per-kind processors. Failure scenarios from probes: `"    *"` text `{6,6}` on 5 chars; `"\t !["` text `{5,5}` on 4; reference link text `{3,1}`. Observation: `renderPreview` clamps via `slice`, masking the defect in text for flat values, but highlighter code slice and `patch.ts` offsets do not clamp. Open question detail: if bounds are not a contract, relax to "renderPreview text preserved" only (render-text-preserved) and keep this as a lower-priority property. Instrumentation: missing; existing token-bound unit tests use fixed inputs where the property holds.

## Open questions

- Is a range past the end, before the start, or inverted allowed by contract? `Token` states no bounds, but AGENTS.md and `src/live-preview.ts` document two reach-over cases (a bare reference link's marker one character before its block; an indented code token taking the newline after its block), and probes find more. `(needs human input)`

## Instrumentation (corrected against existing-assertions.md)

No SDK assertions in `src/`. `test/tokenizer.ts` checks fixed values; none generated. Missing.

## Property changes

- Oracle: bounds are against the normalized length (`value.replace(/\r\n?/g, '\n').length`), see the log. The property splits in two: a positive `Always` variant (generator excludes values with a reference definition, indented code, and a tab after a nested `>`) and a boundary variant that reports the three violation classes found. Invariant and assertion type are otherwise unchanged.

## Evaluation refinements (2026-12-15)

Source: `evaluation/synthesis.md`. Applied to the catalog entry.

- Driver: Hegel-node. Run mode: CI-only.
- Split into a positive `Always` variant (excluding the three classes: reference links, indented code and tab-indented lines past the end, a tab after a nested `>`) and a reported boundary variant. Bounds are against the length with CRLF counted as one; the CRLF question is dropped (token lists identical).

### Investigation Log

#### Is a range past the end or inverted allowed by contract?

- Examined: `src/tokenizer.ts:1-50` (`Token`, `Block` docs), `src/live-preview.ts` (`tokenSpanRange`, `cutBefore`, `endOf`, `renderBlock`), AGENTS.md "Blocks and segments" and "Block tokens and container mapping", README; probes `oq/t1.cjs`, `oq/t2.cjs` (40,000 and 60,000 generated values; every marker and text range, plus each top-level token's span checked against the previous one).
- Found: of 40,000 values, 2,277 range-out-of-bounds hits, 62 inverted ranges, 11 overlaps, 0 unordered; 37,675 values clean. In the 60,000-value run every violating value falls in one of three classes: (1) a reference link, e.g. `"[x]\n\n[x]: /u"` -> link markers `{-1,1}`, text `{1,-1}`; (2) indented code or a tab-indented line, e.g. `"    *"` -> text `{6,6}` on 5 characters, `"\t !["` -> `{5,5}` on 4 characters (3,082 values, plus 611 that also hold a reference definition); (3) a tab after a nested `>` prefix (89 values), e.g. `"> > \t"`. Class 1 and part of class 2 match what AGENTS.md says the renderer must allow for. `renderPreview` and `patch.ts` read these ranges, and `renderPreview` clamps through `slice`.
- Not found: any doc stating that ranges are in bounds, or that they are allowed out of bounds.
- Conclusion: `(needs human input)` on the contract. The "reaches past by one newline" case is documented; "past the end with no newline", negative ranges and the tab class are not.

#### Do ranges count CRLF as one char: run on LF-only values?

- Examined: `src/tokenizer.ts:51-55`, `toBlocks`, ADR-014, AGENTS.md; probe `oq/t1.cjs` (`tokenize(v)` against `tokenize(v with every \n replaced by \r\n)`, 40,000 pairs).
- Found: the token lists are identical for the LF and CRLF forms (0 differences), so token offsets always count a CRLF as one character, consistent with the docs. Block `start`/`end` use the as-given value.
- Not found: any CRLF-specific range violation.
- Conclusion: resolved. Generators may include CR and CRLF; bounds are checked against the normalized length.
