# form-value-tracks-value-all-paths

Merged at synthesis from `form-value-tracks-value-all-paths` (Focus 1),
`formdata-tracks-value-name-disabled` (Focus 4) and
`form-state-synchronous-before-restyle` (Focus 2). Provenance: Focus 1,
Focus 2, Focus 4. Kept apart: `validity-recomputed-on-every-write-path`
(validity flags, D7) and `programmatic-writes-fire-no-events-change-rule`
(event log, D9), which Focus 2's file also touched.

## Merged property

After every operation in a mixed sequence (typing, `execCommand`,
`value=`, `setRangeText`, undo, redo, reset, list Enter, formatting,
`name` attribute and property writes, `disabled` and fieldset toggles),
read both immediately (no await) and after a frame, `FormData.getAll(name)`
is `[model]` for a named enabled host and `[]` for an unnamed or disabled
one, where `model` is an independent string model of the ops and agrees
with a `<textarea>` twin in the same form.

## Synthesis notes

- Why merged: all three assert the same equality (form value vs an
  independent value model) on the same surface. Focus 4 adds the `name` and
  `disabled` op dimension (D10); Focus 2 adds the read-before-the-frame
  timing dimension; Focus 1 adds the independent model and the
  re-entrant-listener case (D11, owned by
  `reentrant-page-input-listener-edits`).
- The oracle must not be `textContent`: the value is `textContent` by
  definition, so that comparison cannot fail.

## Open questions (merged)

- Is the `name` attribute meant to be reactive? `(needs human input)`
- Is `setRangeText` meant to push history or clear it?
  `(partial: Chromium textarea clears its undo stack on setRangeText, so a twin is a valid undo oracle and the element diverges (D8); README says only "not added to the undo history")`

Resolved (see log): per-path normalization is documented and enumerable;
compare against an independent model, never `textContent`.

## From `form-value-tracks-value-all-paths` (Focus 1)

Code: `index.ts:syncFormValue:223` (`name` attribute read at sync time; null when unnamed), `applyHistoryEntry:192` (calls `syncFormValue`, no `updateValidity`, D7), `commitInput:648`, `setRangeText` shim, attribute observer filter. Instrumentation: partial -- Bombadil `formValueInSync` (test/bombadil.ts:123) compares `FormData.getAll(name)` to `textContent` for named enabled hosts on the demo; cannot detect a divergence between model and value, and its action set lacks attribute writes and undo.

### Open questions (why they matter)

See the first Open questions list in this file (merged, current). Resolved items were removed from the Open questions lists; see the Investigation Log at the bottom of this file.

## From `formdata-tracks-value-name-disabled` (Focus 4)

Provenance: Focus 4.

### What and why

README: "`name`: without it the element contributes nothing to `FormData`";
"FormData and form submission include `value` under `name`"; `disabled`
"excluded from `FormData`". AGENTS.md: "set the form value with
`internals.setFormValue()` after every change". The oracle is a textarea twin
in the same form: `FormData.getAll(name)` must be `[value]` (named, enabled)
or `[]`, for both.

### Code paths

- `src/index.ts:syncFormValue` (~:223): value if `name` attribute truthy,
  else `setFormValue(null)`.
- `name` property setter (~:490) calls `syncFormValue`; the attribute
  observer (~:1193) lacks `name` (D10 confirmed: `setAttribute('name','x')`
  leaves FormData empty until the next edit).
- `disabled` handled by the browser through form-associated custom element
  semantics (`ctx.form.disabled`).
- Newline in FormData: a textarea submits `\n` as `\r\n` in form-encoded
  submission but `FormData` keeps `\n`; element should match in `FormData`.

### Failure scenarios

- Rename: `name` attribute set/changed/removed after setup, then FormData.
- `removeAttribute('name')` leaves a stale value? (observer missing; browser
  uses the last `setFormValue`.)
- `disabled` fieldset ancestor toggling.
- Value changed via undo/redo, list Enter, formatting, `setRangeText`.
- Empty name `name=""` -> nothing (matches a textarea).

### Open questions

See the first Open questions list in this file (merged, current). Resolved items were removed from the Open questions lists; see the Investigation Log at the bottom of this file.

### Instrumentation status

Partial: Bombadil `formValueInSync` checks `FormData.getAll(name) ===
[textContent]` for named, enabled hosts, but only through its demo action
set (no attribute writes, no undo, no setRangeText, no unnamed or disabled
case).

## From `form-state-synchronous-before-restyle` (Focus 2)

Focus 2. Safety: at every observation point, including the one-frame window
before the re-style, the derived state (FormData, validity, `:state(empty)`,
`change`/`input` events, value) agrees with the value, on every write path.

### Code paths

- `commitInput` (`src/index.ts:~648-713`): `syncFormValue`, `updateValidity`,
  `syncEmpty`, `history.push`, re-dispatched `input`, THEN `scheduleRestyle`.
- `applyHistoryEntry` (`:192-210`): `applyPreview`, `restoreCaret`,
  `syncFormValue`, dispatches `input`. No `updateValidity()` (confirmed D7).
- `setRangeText` (D8, D9), `restore` (C20), `name` attribute (D10): each path
  updates a different subset (sut-analysis 5.5 table).
- `syncFormValue` (`:223`): reads `host.getAttribute('name')` at call time.

### Failure scenario

`required` host: type `x`, Ctrl+Z -> value `''`, `validity.valueMissing`
still false, `checkValidity()` true (D7). The interleaving form of the same
bug: a `value=` between a typed edit and its frame, or `setAttribute('name')`
between edits, leaves FormData stale or validity wrong until another edit.
Because styling lags one frame while state is synchronous, any test that waits
only a frame hides gaps that an immediate read exposes, and vice versa.

### Key observations

- The oracle is a same-page `<textarea>` twin (required, minlength,
  maxlength, name, in a form) driven with the same operations; compare
  `value`, `validity.valueMissing/tooShort/tooLong`, `FormData.getAll(name)`,
  and event counts. Documented divergences (6c) must be filtered:
  single validity flag by priority, `input` is a plain Event, script-set
  over-long values report tooLong.
- Read state both immediately after the op (no await) and after a rAF.
- Known-failing ops (undo validity, `setRangeText` history/change, `name`
  attribute) will be found quickly; they are confirmed defects D7-D10, so the
  test should report them as faults rather than being tuned to pass.

### Open questions

See the first Open questions list in this file (merged, current). Resolved items were removed from the Open questions lists; see the Investigation Log at the bottom of this file.

### Instrumentation status

`formValueInSync` in `test/bombadil.ts:123` is partial coverage (demo page,
Bombadil only, no undo/validity/events). `maxlengthHolds` (:119) is partial
for the length slice. Validity-vs-value and event-count checks: missing. A
SUT-side `Always` in `updateValidity` callers and in `applyHistoryEntry` is
missing.

## Evaluation refinements (2026-12-15)

Source: `evaluation/synthesis.md`. Applied to the catalog entry.

- Driver: Hegel-browser. Bombadil formulation: `FormData.getAll(name)` vs `[el.value]` for named, unnamed, disabled and renamed hosts on the harness page. Run mode: Antithesis.
- Model normalization is per path, keyed off one leading-newline constant (ticket 01 pending).

### Investigation Log

#### Is the `name` attribute meant to be reactive?

- Examined: README Attributes table (line 217: `name` "Form field name. Without it the element contributes nothing to `FormData`"; "Changes to `readonly`, `required`, `minlength`, `maxlength` and `placeholder` apply immediately" omits `name`), README Properties (`name` setter "writes the `name` attribute"), ADR-004 (attributes flow one way into props; `name` is not a microtags prop), `src/index.ts` (`syncFormValue` reads the attribute; `name` property setter calls it; the attribute observer filter at ~1193 lists readonly, required, minlength, maxlength, placeholder). Browser probe `oq4/p4.ts` with a textarea twin.
- Found: confirmed D10. A host with no `name` at setup holds `setFormValue(null)`; `setAttribute('name','a')` leaves it out of `FormData` (textarea twin contributes immediately); `el.name = 'a2'` works because the setter syncs; the next edit also repairs it (`a3="!hello"`). Removing the attribute and re-adding it later works because the earlier `setFormValue` string is retained; only "unnamed since the last sync, then named by attribute" is broken. Markup-time `name` works.
- Not found: any statement that attribute changes to `name` are or are not reactive; no ticket.
- Conclusion: `(needs human input)`. The generator can include `setAttribute('name')` as an op; its expected result follows the answer. The failing case is precisely: unnamed at last sync, then attribute set, no edit.

#### Does the model need per-path normalization?

- Examined: `normalizeAndTrim`/`normalizeNewlines` call sites in `src/index.ts` (value and defaultValue setters: CRLF/CR -> LF and one leading newline dropped; `setRangeText`: newlines normalized, leading newline kept; restore with a string: `normalizeNewlines` only; reset: `_defaultValue`; typing: browser), README line 251, `.scratch/fix-batch-followups/issues/01-setters-keep-leading-newline.md` (status ready-for-agent, unmerged).
- Found: the per-path rule is fully enumerable from code and README. Note ticket 01 will make the value and defaultValue setters keep a leading newline, changing the table (and README line 251); markup (children, fallback textarea, SSR `children`) keeps dropping one.
- Conclusion: resolved. Model: one named constant `SETTER_DROPS_LEADING_NEWLINE` so the oracle follows ticket 01 when it lands.

#### Is `setRangeText` meant to push history or clear it?

- Examined: README lines 289-296 ("They are not added to the undo history. Setting `value` clears the history, so undo cannot go back past it" -- clearing stated for `value` only), `src/index.ts` `setRangeText` (no `history` call), sut-analysis D8. Playwright probe `oq4/p2.ts` scenario s2 on a native textarea (Meta+Z in Chromium).
- Found: native textarea in Chromium: type `abc`, `setRangeText('X',0,0)`, type `d`; undo 1 -> `Xabc`, undo 2 -> unchanged (the typing before the script write is no longer undoable): the script write clears the native undo stack, as `value=` also does. The element neither pushes nor clears, so its next undo removes the `setRangeText` text and earlier typing (D8: `abc` after undo from `Xabcd`).
- Not found: a README sentence on `setRangeText` clearing history.
- Conclusion: `(partial: ...)`. A twin is a valid undo oracle after `setRangeText` and the element diverges; whether the maintainers consider that a bug rather than "not added" is not documented.

#### Instrumentation cross-check

- `existing-assertions.md`: `formValueInSync` (`test/bombadil.ts:123`) compares `FormData.getAll(name)` with `textContent` for named, enabled hosts only on the demo page; it cannot see attribute-write or undo paths (Bombadil action set). The "partial" note in this file is accurate. `maxlengthHolds` and `lineEndBreak` are not relevant to form value.
