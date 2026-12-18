# value-setter-coercion-and-normalization

Provenance: Focus 4.

## What and why

README: setting `value` "normalizes line endings, drops one leading newline,
re-renders the preview and clears the undo history". Parity with
`<textarea>`: the setter must accept any JS value by `String()` coercion,
with `null` -> `''` (`[LegacyNullToEmptyString]`), and never throw.

## Code paths

- `src/index.ts` value setter (~:462): `normalizeAndTrim(v)` calls
  `v.replace`, so a number/object/`undefined` throws `TypeError` (D13), after
  setup. The prototype accessor (~:1285) uses `String(v)` before setup, so the
  same assignment succeeds on a not-yet-upgraded element and throws after.
- `defaultValue` setter (~:484) shares the problem.
- `normalizeNewlines`: `\r\n` -> `\n`, `\r` -> `\n`; `normalizeAndTrim`
  drops one leading `\n`.
- Value NUL is dropped by `patchHost`'s HTML parse (D14).
- Drops a leading `\n` for any assignment, so `el.value = el.value` is not
  idempotent for values starting with `\n` (documented, followup 01).

## Failure scenarios

- `el.value = 5`, `null`, `undefined`, `{}`, `[1]`: textarea -> `'5'`, `''`,
  `'undefined'`, `'[object Object]'`, `'1'`; element throws.
- `el.value = 'a\0b'` -> `'ab'` while textarea keeps `'a\0b'`... (textarea
  value API keeps NUL in the JS string).
- Round trip: `el.value = s; el.value` must equal `normalizeAndTrim(s)`
  (documented model) for strings the renderer preserves; filter text
  preservation gaps (D1/D2) out or use them as a separate property.
- Order of operations: pre-upgrade accessor vs post-upgrade must agree.

## Open questions

- Is throwing on non-string values for `value` and `defaultValue` accepted behavior? `(needs human input)`
- Should NUL be kept, stripped or rejected (D14)? `(needs human input)`

## Instrumentation status

Missing; no existing coverage (Bombadil never sets `value`).

## Evaluation refinements (2026-12-15)

Source: `evaluation/synthesis.md`. Applied to the catalog entry.

- Driver: Hegel-browser. Run mode: CI-only.
- Why It Matters adds pre-setup `null` -> `'null'`; leading-newline model keyed off one constant (ticket 01).

### Investigation Log

#### Is throwing for non-strings acceptable?

- Examined: README Properties (`value` and `defaultValue` rows say nothing about types), README "Programmatic changes" ("Changes made by script behave like the same changes to a `<textarea>`"), `src/index.ts` value/defaultValue setters (`normalizeAndTrim(v)` calls `.replace`) and the pre-setup accessor at ~1303 (`normalizeAndTrim(String(v))`), `.scratch/fix-batch-followups/issues/01` (touches both setters, no type handling). Browser probe `oq4/p4.ts` with a textarea twin.
- Found: after setup `el.value = v` throws TypeError for `5`, `null`, `undefined`, an object, an array and `true`; `defaultValue` throws for `5`, `null`, `undefined`. The textarea gives `'5'`, `''` (null), `'undefined'`, `'[object Object]'`, `'a,b'`, `'true'`. The pre-setup accessor coerces with `String()`: `null` -> `'null'`, `undefined` -> `'undefined'`, which differs from the textarea for `null` too. So there are three behaviors: throw (post-setup), `String()` (pre-setup), textarea (`null` -> empty).
- Not found: any doc or test that says throwing is intended; ticket 01 does not address it.
- Conclusion: `(needs human input)` on the intended contract. Evidence favors the textarea contract (README parity claim, the pre-setup path already coerces); the oracle should be the textarea twin and the assertion "never throws".

#### NUL: reject, keep or strip?

- Examined: sut-analysis D14, `src/index.ts` `applyPreview`/`patchHost` (markup parsed in a `<template>`), probe `oq4/p4.ts`.
- Found: `el.value = 'a\0b'` reads back `'ab'`; the textarea keeps `'a\0b'`. The drop is a side effect of the HTML parser handling NUL in the rendered markup, not a deliberate rule, and `textLength()` still counts it (D14), so later offsets drift. Keeping NUL would need a text-node write path rather than markup parsing.
- Not found: any README or ADR statement about NUL.
- Conclusion: `(needs human input)`: whether to support NUL (a larger change) or define it as stripped everywhere (value, length, offsets).

#### Leading newline (not in the original list, noted for the model)

- Probe: `el.value = '\nx'` gives `'x'`, textarea `'\nx'`. Documented in README line 251 and scheduled to change by `.scratch/fix-batch-followups/issues/01` (ready-for-agent, unmerged). The model should key off one constant.

#### Instrumentation cross-check

- `existing-assertions.md`: Bombadil never sets `value`; "Missing" is accurate.
