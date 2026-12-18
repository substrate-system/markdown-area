# Open-question investigation: Undo history and Form/write paths

Probes (throwaway, not in the repo): `/private/tmp/claude-501/s/109694201414/scratchpad/oq4/` (Node: `h.ts`, `h2.ts`, `le.mjs`; Chromium via Playwright request interception, no port: `run.mjs` with `p1`-`p6`). Full evidence is in each property's `### Investigation Log`.

## history-model-agreement-stateful

Resolved:
- First typing push after `clear()` or at cursor 0 always commits a new entry: `lastInputKind` is `'other'` after construction, `clear`, `undo`, `redo`, so the `cursor > 0` guard is unreachable.
- `redo()` returns the post-edit caret, `undo()` the recorded `before`: pinned by `test/history.ts:162-200`, commit 7b10522, AGENTS.md.
- Negative elapsed time does not touch this property (clock always advanced); owned by `history-grouping-clock-window`.

Remaining (catalog text):
- Is an unbounded undo stack acceptable (C21)? `(needs human input)`

Property: unchanged. Note: 1000 edits on a 50k document retained about 50 MB (full value per entry).

## history-grouping-clock-window

Resolved:
- `groupTimeout = 0` is an internal test seam (undocumented, `UndoHistory` not exported from the main entry). It means "never group" only while the clock is non-decreasing (T=0 with dt=-10 still groups).
- Equal-value push: owned by `history-push-purity-noop-and-aliasing`.

Remaining:
- Is "clock stepped backwards groups forever" a defect? `(needs human input)` (probe: dt=-1 and dt=-100000 at T=500 give 1 undo step for 7 chars; dt=500 gives 7. Bounded by word boundaries.)

Property: unchanged.

## history-push-purity-noop-and-aliasing

Resolved:
- Copies vs aliasing: `UndoHistory` is internal (deep import only, undocumented); `index.ts` never calls `current()` or mutates returned entries, so aliasing is not observable through the element. D6 aliasing confirmed at module level.

Remaining:
- Are no-op steps intentional? `(partial: reproduced at element level -- typing identical text over a selection leaves a dead Ctrl+Z step and fires input; no doc says it is intended; native textarea undo for the same edit not compared)`

Property: scope note only -- the aliasing half is an internal-contract check; its "Why It Matters" should not claim user impact.

## undo-redo-restores-value-and-selection

Resolved:
- C11: after `value=`/reset, undo restores the caret the browser held before the edit (19,19 in a long text; clamped when shorter), not 0,0; no-wait variant same.
- `before` is kept for the first edit of a group only (stack `[{0,0}, null]`).
- Redo caret after a script edit is the post-edit caret by design.

Remaining:
- Is pushing a value equal to current a no-op or a step (D6)? `(partial: reproduced at element level -- typing identical text over a selection leaves a dead Ctrl+Z step; no doc says it is intended)`
- Is Ctrl+Shift+Z on Windows/Linux covered only by `beforeinput historyRedo` (C18)? `(partial: real Ctrl+Shift+Z and Cmd+Shift+Z keystrokes (key 'Z') do not redo in Playwright Chromium on macOS and no beforeinput historyRedo arrives; headed Windows/Linux Chrome not checked)`

Property: oracle precision only. Generator should use `Control+y` for redo; the only shift-redo test uses synthetic lowercase `z`. Fault candidate: shift-redo.

## form-value-tracks-value-all-paths

Resolved:
- Per-path normalization is enumerable (setters: newlines + drop one leading newline; setRangeText and restore keep it; reset uses `_defaultValue`). Ticket `.scratch/fix-batch-followups/issues/01` (ready-for-agent, unmerged) will make setters keep the leading newline; key the model off one constant.

Remaining:
- Is the `name` attribute meant to be reactive? `(needs human input)` (D10 reproduced: only "unnamed at last sync, then attribute set" is broken; the `name` property works.)
- Is `setRangeText` meant to push history or clear it? `(partial: Chromium textarea clears its undo stack on setRangeText, so a twin is a valid undo oracle and the element diverges (D8); README says only "not added to the undo history")`

Property: unchanged.

## validity-recomputed-on-every-write-path

Resolved:
- `tooShort` on script-set values: README says "`tooShort` when the value is non-empty and shorter" with no user-edit qualifier, so the element matches its docs; textarea differs (probe: el true, ta false). Pure `expected()` stays as written; exclude the twin for `tooShort` after script writes.
- `reportValidity()` side effects are a tapout concern, not the Hegel runner's; use `checkValidity()` and `validity.*`.

Remaining: None.

Property: twin-filter note only.

## programmatic-writes-fire-no-events-change-rule

Resolved:
- Chromium textarea rule is "user edit since focus AND value differs", and the event-log twin oracle is valid. New divergence found: user edit, then script `value='other'`, then blur -> textarea `change`, element none (the setter resets `valueAtFocus`). D9 (setRangeText) reproduced.

Remaining:
- Should `restore` count as a script write for `valueAtFocus`? `(partial: restore while focused fires a spurious change on blur today (C20 confirmed by probe); README is silent and a textarea has no restore twin)`

Property: refine prose. "change fires iff the value differs from the value at focus" should read "iff a user edit happened since focus and the value differs from the value at focus"; list the new divergence with D9 and C20.

## form-reset-restore-default-semantics

Resolved:
- Restore from a FormData state: unreachable (the element only calls `setFormValue(string|null)`, so the saved state is a string).
- `defaultValue` following a pristine value: README line 252 says it does not (documented divergence).

Remaining:
- Is `reset()` while the host is detached expected to update it? `(needs human input)` (probe: textarea resets, detached host stays `XYdflt`; microtags clears form handlers on teardown; value is kept on re-insert.)

Property: drop the `hostWithInternals` route from the Hegel notes; `formStateRestoreCallback` is directly callable.

## maxlength-never-exceeded-no-split

Resolved:
- C16 not reproduced: 450k+ random cases against a verbatim copy of `limitEdit` gave no over-max and no new lone surrogate. Soften "Why It Matters".
- Enforcement map: user typing and `execCommand` (`commitInput`), list Enter (marker -> bare newline -> swallowed), format shortcuts (refuse if result over max). Not enforced and documented as such: `value=`, reset, restore, `setRangeText`, undo/redo.

Remaining:
- Is a twin comparison valid for every edit shape? `(partial: twin matched in 10 hand-picked insert-over-selection and straddling-pair cases; paste, drop and composition not exercised; documented divergence for script-set over-long values)`

Property: narrow the quantifier to user/execCommand edits, list Enter and format; undo/redo exempt if `maxlength` was lowered.

## value-setter-coercion-and-normalization

Resolved: none fully.

Remaining:
- Is throwing for non-strings accepted behavior? `(needs human input)` (post-setup `value`/`defaultValue` throw for 5, null, undefined, objects; pre-setup accessor `String()`s, giving `'null'` for null where a textarea gives `''`; README claims textarea parity.)
- Should NUL be kept, stripped or rejected (D14)? `(needs human input)` (element drops it via HTML parsing of the markup; textarea keeps it; README silent.)

Property: note that the pre-setup accessor also disagrees with the textarea for `null`; leading-newline drop is documented but ticket 01 will remove it from setters.

## reentrant-page-input-listener-edits

Resolved:
- All re-dispatch paths reproduce D11: real typing, wrapped `execCommand`, Ctrl+Z, list Enter, Ctrl+B each leave `FormData` at the pre-listener text (`ZZ`) while the value is `Y`, and the listener edit is not in history. Generator note: an outer `userEdit` (original `execCommand`) makes Chromium refuse the nested call, so use real typing or the wrapped `document.execCommand`.

Remaining:
- Is a page `input` listener that edits the host a supported use? `(partial: README and ADR-025 document page edits via execCommand as supported but say nothing about calling it inside an input listener; the failure reproduces on every re-dispatch path)`

Property: unchanged; "any outer op" is valid.

## Fault candidates surfaced (for the fault reports)

Ctrl/Cmd+Shift+Z redo (key 'Z'); `setAttribute('name')` leaves FormData empty (D10); reentrant listener edits (D11); non-string `value=` throws (D13) and pre-setup `null` -> `'null'`; NUL dropped (D14); `setRangeText` fires `change` on blur (D9); user edit then script `value=` loses `change`; restore while focused fires `change` (C20); detached-form `reset()` ignored; backward clock groups forever (C12); undo skips validity (D7, code-confirmed in `applyHistoryEntry`); setRangeText not clearing history (D8); no-op steps (D6).
