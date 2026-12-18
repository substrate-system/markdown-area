# validity-recomputed-on-every-write-path

Provenance: Focus 4.

## What and why

README and AGENTS.md ("Constraint validation"): `updateValidity()` "runs after
every value change (input, value setter, reset, restore) and after
constraint attribute mutations", priority customError, valueMissing,
tooShort, tooLong; `checkValidity()` is always `true` while `disabled` or
`readonly`. The oracle is a pure function `expected(value, attrs, custom,
disabled, readonly)` recomputed after every operation, and a textarea twin
for the non-documented-divergence subset (a textarea reports multiple flags;
the element one by priority).

## Code paths

- `src/index.ts:updateValidity` (~:235-296). Callers: value setter,
  `setRangeText`, `reset`, `restore`, `commitInput`, `applyListEdit`,
  `executeFormat`, attribute observer.
- `applyHistoryEntry` (~:192-210): no `updateValidity()` call (D7 confirmed
  by code read and Chromium probe: `required`, type `x`, Ctrl+Z -> value
  `''`, `valueMissing === false`).
- `parseLength` (~:1433) attribute parsing as a textarea does.
- Disabled/readonly "barred": `setValidity` may still hold a flag, but the
  browser's `willValidate` is false so `checkValidity()` is true.

## Failure scenarios

- Undo or redo to an empty or short value leaves stale flags (confirmed).
- `setCustomValidity('x')` then value change: customError must persist until
  cleared and outrank others.
- `minlength` ignores the empty value (`value.length > 0` guard), as a
  textarea does for non-dirty/empty; but a textarea only applies tooShort
  after *user* edits, never for script-set values (spec: "dirty value flag
  and last edited by user"). The element flags script-set short values too:
  likely documented divergence ("script-set over-long values report
  `tooLong`") but tooShort is not listed.
- Attribute churn: add/remove/change `required`, `minlength`, `maxlength`
  (including invalid strings like `-1`, `" 5"`, `5x`, `+3`) while the value
  is fixed.

## Open questions

- None

## Instrumentation status

Partial: Bombadil's `maxlengthHolds` checks maxlength on the DOM text only,
not validity flags. Missing otherwise. An SUT-side `Always(validity matches
recompute)` after `applyHistoryEntry` is the natural place.

## Evaluation refinements (2026-12-15)

Source: `evaluation/synthesis.md`. Applied to the catalog entry.

- Driver: Hegel-browser. Bombadil formulation: `validity` equals `expected(...)` after every action. Run mode: Antithesis.
- Twin excluded for `tooShort` after script writes; read `checkValidity()`, never `reportValidity()`.

### Investigation Log

#### Is `tooShort` on a script-set value intended? Spec says no for textarea.

- Examined: README Attributes table (line 219: `minlength` -> "`tooShort` when the value is non-empty and shorter"; line 220 `maxlength` explicitly says a longer script-set value "is kept and reports `tooLong`"), `src/index.ts` `updateValidity` (no dirty/user-edit condition), AGENTS.md "Constraint validation". Browser probe `oq4/p3.ts` (Chromium, textarea twin).
- Found: with `minlength=5`, `el.value = 'ab'` gives `validity.tooShort === true`; a textarea given `ta.value = 'ab'` gives `false` (its dirty-value rule). After a user edit to `abc` both report `tooShort`. The element matches its README wording; the textarea divergence is by the HTML spec's user-edit rule.
- Not found: an explicit statement that script-set short values are exempt (they are not, per README).
- Conclusion: resolved. The pure `expected(...)` oracle applies `tooShort` regardless of how the value was set. The textarea twin must be excluded (or filtered) for `tooShort` after script writes, as a documented divergence. Property otherwise unchanged.

#### Does `reportValidity()` side effects matter for the runner's auto-finish?

- Examined: AGENTS.md "Browser test completion", the former Playwright runner (completion via `window.testsFinished`; `console.error` lines go to stderr; only `not ok` lines, page errors or timeout fail the run).
- Found: the console-silence heuristic is a tapout concern; the Hegel runner does not use it. `checkValidity()` and `validity.*` need no UI and are the intended oracle surface anyway.
- Conclusion: resolved; use `checkValidity()` and `validity.*`; `reportValidity()` is not needed.

#### Instrumentation cross-check

- `existing-assertions.md`: `maxlengthHolds` checks `textContent.length` only and nothing checks validity flags; "Partial ... Missing otherwise" is accurate. Code check supporting D7: `applyHistoryEntry` calls `syncFormValue()` but not `updateValidity()` (`src/index.ts:192-210`).
