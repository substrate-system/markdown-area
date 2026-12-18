# programmatic-writes-fire-no-events-change-rule

Provenance: Focus 4.

## What and why

README "Programmatic changes": "Setting `value`, calling `setRangeText()` and
`form.reset()` fire no `input` or `change` event." Events table: `change`
"when the element loses focus, if the value differs from the value when it
gained focus"; `input` after each user edit. A textarea in the same page,
driven by the same op sequence, gives the expected event log.

## Code paths

- Focus: `valueAtFocus = host.textContent` (`index.ts:1122`); blur compares
  and dispatches `change` (:1126-1131).
- `value` setter sets `valueAtFocus = normalized` (:466); `reset` sets it
  (:1206); `setRangeText` does not (D9); `restore` does not (C20).
- No `input` dispatch in the setter, `setRangeText`, `reset`, `restore`.
- A textarea's change rule is about user edits (dirty-since-focus), so a
  script `value=` then blur never fires `change`; with `setRangeText` between
  focus and blur the element fires one.

## Failure scenarios

- `focus(); setRangeText('X'); blur()` -> 1 `change` on element, 0 on
  textarea (confirmed D9, probe).
- `focus(); restore(state); blur()` -> spurious `change` (C20).
- `focus(); userEdit; undo; blur()` -> value equals `valueAtFocus`, no
  `change` expected on both sides. Undo/redo path dispatches `input`.

## Key observations

- Script writes are `value=`, `setRangeText`, `form.reset()`, plus
  restore through navigation (unreachable from script in a test).
- Events to count: `input`, `change`, on host and on the textarea twin.

## Open questions

- Should `restore` count as a script write for `valueAtFocus`?
  `(partial: restore while focused fires a spurious change on blur today (C20 confirmed by probe); README is silent and a textarea has no restore twin)`

## Instrumentation status

Missing. Bombadil does not drive focus/blur or script writes.

## Evaluation refinements (2026-12-15)

Source: `evaluation/synthesis.md`. Applied to the catalog entry.

- Driver: Hegel-browser; the script-only `change` check is a page violation list entry. Run mode: CI-only.
- Prose refined: `change` fires iff a user edit happened since focus and the value differs. New divergence recorded (user edit, script `value=`, blur). Restore is a reported sub-case.

### Investigation Log

#### Should `restore` count as a script write for `valueAtFocus`?

- Examined: `src/index.ts` (`valueAtFocus` assigned in the value setter ~466, `reset` ~1206, focus listener; not assigned in `restore` ~1222-1233, `applyHistoryEntry`, `setRangeText`), README "Programmatic changes" (lines 289-296) and Forms section ("The browser can restore the value on back/forward navigation"). Probe `oq4/p3.ts`: focus the host with value `s`, call `formStateRestoreCallback('zzz','restore')`, blur.
- Found: the blur fires `change` (C20 confirmed). `value=` and `reset()` re-baseline `valueAtFocus`; restore does not. In real use restore runs at page load before the user focuses, so the case is rare (an `autofocus` host is the plausible exception).
- Not found: a README statement about restore and `change`; a native textarea twin cannot be restored from script, so there is no oracle beyond "restore is not a user edit, so no `change`".
- Conclusion: `(partial: ...)`. Recommended: include `restore` as a separate sub-check with expected "no change event"; today it fails.

#### Does the runner's Chromium follow "dirty since focus" for textarea?

- Examined: Playwright Chromium probe `oq4/p3.ts` (event logs for element and textarea twin over eight op sequences, blur by focusing an `<input>`).
- Found: textarea `change` fires on blur only if the user edited since focus AND the value differs from the value at focus. Rows: type -> change (both); type then Backspace -> none (both); script `value=` only -> none (both); script `setRangeText` only -> textarea none, element `change` (D9 confirmed); type then `value='start'` -> none (both); type then `value='other'` -> textarea `change`, element none (new divergence: the element's value setter resets `valueAtFocus`, losing the pending user edit); script `value=` then type -> `change` (both); `form.reset()` while focused -> none (both).
- Not found: the same run on the tapout Chromium (same engine family; not compared).
- Conclusion: resolved. The oracle "event log equals twin" is valid on this Chromium. The property's prose rule "change fires iff the value differs from the value at focus" is incomplete: the twin rule is "iff a user edit happened since focus and the value differs from the value at that point". The new divergence (user edit, then script `value=` different text, blur) should be listed with D9 and C20.

#### Instrumentation cross-check

- `existing-assertions.md`: Bombadil does not drive focus, blur or script writes; "Missing" is accurate.
