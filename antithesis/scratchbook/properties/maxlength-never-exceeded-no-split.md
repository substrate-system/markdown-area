# User input never exceeds maxlength and never splits a surrogate pair

Code: `index.ts:limitEdit:1368`, `splitsPair`, `commitInput:648` (maxlength branch writes DOM synchronously, even while composing, C2), `parseLength:~1425`. History: 4d7f69b (cut wrong tail), f28b83f (truncated edit not pushed). Instrumentation: partial -- Bombadil `maxlengthHolds` (test/bombadil.ts:119) asserts `textContent.length <= maxlength` on the demo only; no surrogate check, no twin; `test/index.ts` has example tests.

## Open questions (why they matter)

- Is a twin comparison valid for every edit shape?
  `(partial: twin matched in 10 hand-picked insert-over-selection and straddling-pair cases; paste, drop and composition not exercised; documented divergence for script-set over-long values)`

## Evaluation refinements (2026-12-15)

Source: `evaluation/synthesis.md`. Applied to the catalog entry.

- Driver: Hegel-browser. Bombadil formulation: `maxlengthHolds` plus `isWellFormed()`. Run mode: CI + Bombadil.
- Quantifier narrowed to the enforced paths (typing, `execCommand`, list Enter, format); `value=`, reset, restore, `setRangeText`, undo/redo excluded as documented. Why It Matters softened: C16 not reproduced. Composition owned by `composition-defers-restyle-and-recovers`.

### Investigation Log

#### Does `limitEdit` exceed `max` by one when surrounding text already splits a pair (C16)?

- Examined: `src/index.ts` `limitEdit`, `splitsPair` (the `head--`/`tail--` widening), commit history 4d7f69b/f28b83f. Node probe `oq4/le.mjs`: verbatim copy of the function (extracted from the source text) against 450 000+ random cases (alphabet `a`, `b`, U+1F600, newline, plus lone surrogates for the previous value; max 0-8; previous length <= max; collapsed caret and selection-replace with `prior`; edits whose caret falls inside a valid pair excluded).
- Found: no case exceeded `max` and no case introduced a lone surrogate absent from the previous value. Hand cases with a lone high or low surrogate beside the edit also stayed within `max`.
- Not found: any counterexample, so C16 is not reproduced at the pure-function level. The element layer (caret inside a pair, composition) was not probed with this input class.
- Conclusion: resolved (not reproduced). C16 is a hypothesis, not a known defect; the catalog's "Why It Matters" text that cites C16 as fact should be softened. The property's claim itself is unchanged.

#### Do list Enter, formatting and undo paths enforce maxlength?

- Examined: `src/index.ts` list Enter handler (~990-1010: marker insert, else bare newline if it fits, else the Enter is swallowed; the empty-item exit only shortens), `executeFormat` (refuses when `result.value.length > max`, including when the host is already over max and the format would shorten it, D17), `applyHistoryEntry`/reset/restore/value setter (no limit check), README `maxlength` row (script-set longer values are kept and report `tooLong`).
- Found: enforced for user typing, script `execCommand` edits (via `commitInput`), list Enter and formatting; not applied to undo/redo (entries were within the limit when recorded unless `maxlength` was lowered afterwards or a long value was script-set), `value=`, reset, restore or `setRangeText` (documented: script writes may exceed).
- Not found: anything contradicting this table.
- Conclusion: resolved. The property's quantifier should read "user or `execCommand` edit, list Enter or format shortcut that did not start over the limit"; undo/redo are exempt unless `maxlength` is lowered, in which case restored text may exceed (expected by the README rule).

#### Is a twin comparison valid for all edit shapes?

- Examined: Playwright probe `oq4/p6.ts`: element and textarea each given `userEdit` insertText over ten shapes (selection replace, at-limit, exactly-over, straddling emoji, trailing emoji, newline runs, value already over max).
- Found: all ten matched exactly (for example `abcdefg` with `maxlength=5`, selection 2..4, insert `Q` -> both `abefg`).
- Not found: paste, drop, composition and multi-step sequences were not compared.
- Conclusion: `(partial: ...)`; the twin is valid for the tested shapes.

#### Instrumentation cross-check

- `existing-assertions.md`: `maxlengthHolds` (`test/bombadil.ts:119`) asserts `textContent.length <= maxlength` on the demo only; no surrogate check and no twin. The note at the top of this file is accurate.
