# form-reset-restore-default-semantics

Provenance: Focus 4.

## What and why

README: "`defaultValue`: the value restored by `form.reset()`. Set from the
element's children on upgrade. Setting it does not change `value`";
`form.reset()` "restores `defaultValue`". A `<textarea>` twin resets to its
`defaultValue` (children text; setting `defaultValue` changes `value` while
the dirty flag is false). Form state restore (history navigation) must put
back exactly the saved string.

## Code paths

- `reset` callback (`index.ts:~1201`): `applyPreview(_defaultValue)`,
  `valueAtFocus`, `syncFormValue`, `updateValidity`, `history.clear`.
- `restore` (~:1222): `normalizeNewlines` only, keeps a leading `\n`
  (ticket 862a66f), history cleared; `valueAtFocus` not set (C20).
- `defaultValue` setter (~:484): `normalizeAndTrim`; non-string throws (D13).
- Prototype `value` getter (pre-upgrade): "the value follows the default
  until the value itself is set".
- Re-insert keeps value and `defaultValue` via `wasSetUp`.

## Failure scenarios

- `defaultValue = 'a\nb'` then `form.reset()` -> `value === normalizeAndTrim`.
- Undo after reset must not return to a pre-reset value.
- After reset: validity recomputed, FormData in sync, `:state(empty)` true iff
  default is empty, `<br>` line end present.
- Restore with `'\nfoo'` keeps `'\nfoo'`; a subsequent `value = value`
  drops it (documented followup 01), so a model must say so explicitly.
- Textarea semantics: `defaultValue` change while pristine changes `value`;
  the element does not (README says so). Documented divergence; oracle must
  not compare there.

## Open questions

- Is `reset()` while the host is detached expected to update it?
  `(needs human input)`

## Instrumentation status

Missing. `restore` is not reachable from test script (needs history
navigation); invoke through the registered `formStateRestoreCallback` if
microtags exposes it, else via `internals` wrapper `hostWithInternals`.

## Evaluation refinements (2026-12-15)

Source: `evaluation/synthesis.md`. Applied to the catalog entry.

- Driver: Hegel-browser. Run mode: CI-only.
- Restore is driven by calling `el.formStateRestoreCallback(s, 'restore')` directly; `hostWithInternals` dropped from the Hegel notes. Detached reset is a reported sub-case.

### Investigation Log

#### Restore from a FormData state is ignored; is that intended?

- Examined: `src/index.ts` `syncFormValue` (only `setFormValue(string)` or `setFormValue(null)`), `restore` handler (`typeof state === 'string'` only), microtags `formStateRestoreCallback` (passes `(state, mode)` to the registered handler). 
- Found: the browser hands `formStateRestoreCallback` the state the control submitted with `setFormValue`; with the single-argument form the state is the value string, and `null` (unnamed host) stores nothing to restore. This element never calls `setFormValue` with a `FormData` or `File`, so a non-string state is unreachable in normal use. The probe confirmed the handler ignores a `FormData` argument (value stayed empty) and keeps a leading newline for a string (`"\nabc"`).
- Conclusion: resolved: unreachable by the element's own saved state; not an open question. The test needs only the string branch (plus a defensive no-op check for a `FormData`).

#### Is `reset()` while the host is detached expected to update it?

- Examined: microtags (`disconnectedCallback` queues teardown that clears `_fh`, so `formResetCallback` becomes `this._fh?.reset?.()` = no-op), `src/index.ts` `ctx.form({reset...})`, `.scratch/fix-batch-followups/spec.md` (re-insertion keeps value and history), probe `oq4/p3.ts` and `oq4/p4.ts`: edit both a host and a textarea in a form, remove the form from the document, wait for teardown, `form.reset()`.
- Found: the textarea resets to its default text; the host stays at its edited value (`XYdflt`). After the form is inserted again the host keeps that value and `form.reset()` works again. A host moved out of any form has `form === null` and is not reset.
- Not found: any README, ADR or ticket sentence on resetting a detached host; the re-insertion spec covers only value and history.
- Conclusion: `(needs human input)` on intent. Observed behavior: a detached host ignores `reset()`; it diverges from a textarea. The property's "while detached" angle should say the expected result is undecided.

#### Should `defaultValue` follow a pristine value like a textarea?

- Examined: README Properties row (line 252: "Setting it does not change `value`").
- Found: explicit; a documented divergence from the textarea.
- Conclusion: resolved; the textarea twin is filtered there.

#### Instrumentation cross-check

- `existing-assertions.md`: nothing covers reset or restore; "Missing" is accurate. `test/index.ts` has `formStateRestoreCallback` tests (lines ~1269, ~1389), so the callback is reachable directly (the property's `hostWithInternals` route is unnecessary): `el.formStateRestoreCallback('x', 'restore')` works.
