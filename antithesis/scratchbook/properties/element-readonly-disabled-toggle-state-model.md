# element-readonly-disabled-toggle-state-model

Provenance: Focus 8. Test surface: browser (tapout), state-machine over attribute and fieldset ops.

## Code paths

- `src/index.ts:updateEditable` (~:1141): disabled -> remove `contenteditable`, `removeOwnTabindex`; readonly -> remove `contenteditable`, `addOwnTabindex`; else `removeOwnTabindex` + set `contenteditable=plaintext-only`.
- `ctx.form({ disabled })` (~:1217): `isDisabled = dis; updateEditable()`; fires on initial connection when host or an ancestor fieldset is disabled.
- Attribute `MutationObserver` for `readonly` (~:1171); `tabindexWrites` observer + `takePageWrites` (:~60-72).
- Validity bar for disabled/readonly (README): `checkValidity()` true.

## Property

An op sequence over {set/remove `readonly`, set/remove `disabled` attribute, toggle ancestor `<fieldset disabled>`, page writes/removes `tabindex`, remove+insert} keeps the state equal to a pure model after every op and microtask settle:

- `contenteditable` attribute present iff `!disabled && !readonly`.
- Own `tabindex="0"` present iff `readonly && !disabled` and no page `tabindex` was ever written; a page-authored `tabindex` is never removed or changed by the element; a disabled host never gets a tabindex it added.
- `internals.ariaReadOnly` reflects `readonly`; `checkValidity()` is true when disabled or readonly even if `required` and empty.
- The initially disabled host (disabled before connect) never has `contenteditable` after the first settle.

## Failure scenario

`ownTabindex` bookkeeping drifts when the page writes `tabindex` between element writes (fixed once in 22d5772), or when readonly toggles in the same task as a page write (MutationObserver ordering). Disabled-callback ordering on first connect: setup sets `contenteditable` first, then the callback removes it (a flash, and a window where `contenteditable` is present on a disabled host).

## Key observations

- Model state: `{readonly, disabled(attr), fieldset, authorTabindex: 'none'|'written'|'removed'}`; `isDisabled = attr || fieldset`.
- Each op is followed by `await Promise.resolve()` twice (MutationObserver microtask), but also include a variant that reads state with NO wait, which should disagree only in the documented async window; keep that variant out of the pass/fail oracle.
- Hegel browser: unique host id per case, remove at the end.

## Oracle

Pure transition model above; a `<textarea>` twin for `checkValidity()` and editability (`readOnly`/`disabled`).

## Open questions (after investigation)

None.

## Instrumentation status

Partial: nothing in `src`; `test/index.ts` has example tests for each toggle, none randomized or combined.

## Evaluation refinements (2026-12-15)

Source: `evaluation/synthesis.md`. Applied to the catalog entry.

- Driver: Hegel-browser. Bombadil formulation: current-state half after every action. Run mode: CI + Bombadil.
- Oracle samples after the form callbacks; the pre-settle question dropped.

### Investigation Log

#### Is the pre-settle window (contenteditable on an initially disabled host until the form callback runs) acceptable?

- Examined: `src/index.ts:85-100`, `:1141-1156`, microtags `formDisabledCallback` (`this._fh?.disabled?.(d)`, handler registered by `ctx.form()` during setup), probe `oq5/p3.ts` (E).
- Found: `connectedCallback` (setup, `ctx.form` registered) runs before `formDisabledCallback` in the same custom-element reaction pass, so the disabled state is applied. The transient exists only as mutation records: a `MutationObserver` on a host added to a disabled fieldset saw `contenteditable` set and removed (two records) and, for readonly+disabled, `tabindex` set and removed. Final state is correct and nothing can render or focus in between.
- Conclusion: resolved: observable only through mutation records. The model oracle must sample after the callbacks, not through a mutation observer.

#### With both `readonly` and `disabled`, which tabindex state is correct?

- Examined: `updateEditable` (disabled wins: no contenteditable, own tabindex removed), probe `oq5/p3.ts` (E), a `<textarea readonly>` in a disabled fieldset.
- Found: readonly+disabled host: no `contenteditable`, no `tabindex`; the textarea twin is not focusable either. Matches.
- Conclusion: resolved: the code matches textarea parity. Question removed.

Checked against `existing-assertions.md`: no Antithesis SDK assertions exist in `src/`; the only related instrumentation is Bombadil's `maxlengthHolds`, `formValueInSync` and `lineEndBreak` in `test/bombadil.ts:119-127`, none of which covers this property. Status stays Missing. Probes for this log ran as throwaway Chromium (Playwright) bundles of `src/index.ts` in the scratchpad `oq5/` folder; none touched `src/` or `test/`.
