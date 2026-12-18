# undo-redo-restores-value-and-selection

Merged at synthesis from `undo-redo-restores-value-and-selection`
(Focus 1), `element-undo-redo-replay-roundtrip` (Focus 9) and
`selection-lag-undo-caret-restore` (Focus 2). Provenance: Focus 1, Focus 2,
Focus 9. This is the element-level (browser) property; the pure
`UndoHistory` half of the Focus 1 entry is tested by
`history-model-agreement-stateful`.

## Merged property

In the element, after random edits (typing via `userEdit`, script
`execCommand('insertText')`, list Enter, Ctrl+B/I/U) with snapshots
`S0..Sn` of `(value, selectionStart, selectionEnd)`: each undo restores the
previous value and the selection held before the undone edit; each redo
restores the value and the post-edit caret; `undo^k redo^k` returns to
`Sn`; a new edit after undo truncates redo; each step fires one `input`
event and leaves `serializeNodes(contentNodes(el)) === renderPreview(value)`.
The await between a caret move and the next edit varies over none,
microtask, task and rAF.

## Synthesis notes

- Why merged: all three check the same invariant on the same surface. The
  Focus 2 contribution is the timing axis (the queued `selectionchange`),
  which becomes a generator dimension here, not a separate property.
- Conflict on the no-wait case: Focus 2 expected the property to hold with
  no wait on the real-keystroke path (which fires `beforeinput`). In the
  tapout runner `userEdit` is the original `execCommand`, which fires no
  `beforeinput`, so no channel in a Hegel browser test exercises that
  path. Resolution: assert with a task wait after every caret move; run the
  no-wait variant as a separate reported sub-case, documented in AGENTS.md
  as a known limit for script edits.
- `UndoHistory.groupTimeout = 0` (Focus 9) keeps every edit its own step
  so snapshots align with undo steps; restore it in `finally`.
- Validity after undo is excluded (D7, owned by
  `validity-recomputed-on-every-write-path`).

## Open questions (merged)

- Is pushing a value equal to current a no-op or a step (D6)?
  `(partial: reproduced at element level -- typing identical text over a selection leaves a dead Ctrl+Z step; no doc says it is intended)`
- Is Ctrl+Shift+Z on Windows/Linux covered only by `beforeinput historyRedo` (C18)?
  `(partial: real Ctrl+Shift+Z and Cmd+Shift+Z keystrokes (key 'Z') do not redo in Playwright Chromium on macOS and no beforeinput historyRedo arrives; headed Windows/Linux Chrome was not checked)`

Resolved (see log): undo caret after `value=`/reset is the caret held before
the edit, not 0,0; `before` is kept for the first edit of a group only; redo
returns the post-edit caret.

## From `undo-redo-restores-value-and-selection` (Focus 1)

Code: `history.ts:UndoHistory:42` (push/undo/redo), `index.ts:applyHistoryEntry:192` (restoreCaret then `rememberSelection`), `commitInput:648`, `rememberSelection`. History: 259246f, d799734, c700e86, 7b10522 (redo overwrote `before`). Instrumentation: missing in src; `test/history.ts` has ~11 example tests, no model-based test.

### Open questions (why they matter)

See the first Open questions list in this file (merged, current). Resolved items were removed from the Open questions lists; see the Investigation Log at the bottom of this file.

## From `element-undo-redo-replay-roundtrip` (Focus 9)

Provenance: Focus 9. Test surface: browser (tapout), element keyboard undo/redo via `keydown` and `beforeinput`.

### Code paths

- `src/index.ts` keydown undo/redo (~:1018-1033), `beforeinput` historyUndo/historyRedo (~:565), `applyHistoryEntry` (~:192), `executeFormat` (~:880), `applyListEdit`, `commitInput`.
- `src/history.ts`.

### Property

With `UndoHistory.groupTimeout = 0` (every edit is its own step), a random list of edits (`userEdit` typing, script `execCommand('insertText')`, Enter list continuation, Ctrl+B/I/U, `setRangeText` is excluded) yields snapshots `S0..Sn` of `(value, caret)` taken after each edit. Then: `undo^k` brings the value to `S(n-k)`'s value, and `redo^k` returns to `Sn` with its caret. `undo^n` then a new edit truncates the redo path (a following Ctrl+Y leaves value unchanged). Each undo/redo fires exactly one `input` event and `serializeNodes(...) === renderPreview(value)` still holds.

### Failure scenario

Undo restoring the wrong caret (the history cluster: d799734, c700e86, c9654be `rememberSelection()` after every commit); a commit path that places the caret without `rememberSelection()` followed by undo (lists, formats); a typing group not ended by undo (the next typed char overwrites the landed-on entry).

### Key observations

- AGENTS.md: wait a task after moving the caret and before `userEdit` (`selectionchange` is queued); `execCommand` in a test is a page edit (one `'other'` step), `userEdit` is the typing path.
- `UndoHistory.groupTimeout` is static and shared: set and restore in `finally`, keep wait times above 20 ms where grouping is wanted, here 0 so no waits are needed.
- Validity after undo is NOT recomputed (D7); a separate property owned by another focus. This one deliberately does not assert validity.
- Selection comparison via `selectionStart/selectionEnd` of the element after the undo, clamped to `value.length`.

### Oracle

Snapshot list of values and carets recorded around each edit; textarea twin for the value path where applicable (`textarea` native undo is not comparable, so only the recorded-snapshot oracle).

### Open questions

See the first Open questions list in this file (merged, current). Resolved items were removed from the Open questions lists; see the Investigation Log at the bottom of this file.

### Instrumentation status

Missing; Bombadil actions have no undo.

## From `selection-lag-undo-caret-restore` (Focus 2)

Focus 2. Safety: undo restores the selection the user had before the edit and
redo restores the post-edit caret, regardless of whether the queued
`selectionchange` ran before the next edit.

### Code paths

- `rememberSelection` (`src/index.ts:180`): `lastSelection = saveCaret(host)
  ?? lastSelection`; registered on document `selectionchange` (:190), called
  in `beforeinput` (:565), after `commitInput` (:705, :690), `applyHistoryEntry`
  (:203).
- Input listener (:591) passes `lastSelection` as `prior` into `commitInput`
  -> `history.push(entry, kind, prior)`.
- `src/history.ts:push` stores `before` on the entry it leaves; "never write
  one over the other" (AGENTS.md).
- `execCommand('insertText')` fires no `beforeinput` in the tapout runner, so
  only `selectionchange` and post-commit `rememberSelection` keep it current
  (AGENTS.md).

### Failure scenario

Move caret (`setSelectionRange`), then edit in the same task. `selectionchange`
is queued, so `lastSelection` is the old caret when the `input` listener runs.
The history entry stores a stale `before`; undo puts the caret at the old
location. Paths that place a caret without `rememberSelection()` (value set,
reset, restore, list/format edits, selection setters; C11) are the variants.
Bug history: c9654be, d799734, c700e86, 7b10522.

### Key observations

- Hegel op alphabet: `setSel(a,b)`, `type(str)` via `userEdit`, `script(str)`
  via execCommand, `undo`, `redo`, `format(B/I/U)`, `enterList`; await choices
  after `setSel`: none / microtask / setTimeout(0) / rAF. The "wait a task"
  rule is AGENTS.md's own acknowledgement of the race, so the property is
  expected to hold ONLY with the wait for execCommand-driven tests; for real
  keystrokes (beforeinput) it should hold with none. That split is the test:
  assert holds with wait, report no-wait failures for the typing path only.
- Oracle: pure model of (value, selection, undo stack, redo stack) built from
  the documented semantics: undo -> previous value with `before` selection of
  the edit; redo -> post-edit selection. Clamp selection to value length.
- Compare against `UndoHistory` alone in Node first (cheap), then element.

### Open questions

See the first Open questions list in this file (merged, current). Resolved items were removed from the Open questions lists; see the Investigation Log at the bottom of this file.

### Instrumentation status

None in SUT (missing). Bombadil has no undo or selection property (missing).

## Evaluation refinements (2026-12-15)

Source: `evaluation/synthesis.md`. Applied to the catalog entry.

- Driver: Hegel-browser. Run mode: Antithesis.
- Op alphabet gains `value=` and `form.reset()` with the resolved C11 model (coverage balance gap 5). Redo uses `Control+y`. Reported sub-cases: no-wait, Ctrl/Cmd+Shift+Z with key `'Z'` (C18), `setRangeText` before undo (D8), no-op edits (D6). Targets gain D6.

### Investigation Log

#### After `value=`, reset or restore, should a later undo caret be 0,0 or the previous selection clamped (C11)?

- Examined: `src/index.ts` (`lastSelection`, `rememberSelection`, `commitInput`, `applyHistoryEntry`, value setter, reset, restore), AGENTS.md ("wait a task after moving the caret and before `userEdit`"). Browser probe `oq4/p1.ts`: `value=` on a long text with the caret at 19 then typing (with no wait, a microtask, and a task) then Ctrl+Z; same for `form.reset()`.
- Found: undo restored the caret the browser held at edit time in every variant: 19,19 in a 36-character value (so not clamped to a short text and not 0,0), 2,2 when the value became `hi` (clamped by length), 15,15 after reset. 0,0 appears only when no selection existed (fresh host, no wait). The no-wait variant matched the waited one, so a stale `lastSelection` was not observable in these runs.
- Not found: a case where `lastSelection` differed from the live caret by more than the clamp; not proven impossible.
- Conclusion: resolved for the oracle: expected undo caret is the pre-edit browser selection, clamped to the restored value length.

#### With grouped typing, is `before` kept for the first edit of the group only?

- Examined: `src/history.ts` `push` group branch (`this.stack[this.cursor] = entry`, no `before` write) and `commitNew`. Probe `oq4/h2.ts`.
- Found: yes. Three typing pushes grouped into one entry leave `before` only on the entry that was left when the group opened (`[{0,0}, null]`); undo returns the selection from before the first edit of the group.
- Conclusion: resolved; the model stores `before` at group open only.

#### Redo caret after a script edit

- Examined: script-edit handler in `src/index.ts` (restoreCaret to `sel.start + inserted.length`, then `commitInput('other', sel)` which pushes `getSelection()` as the entry's own caret), `test/history.ts:162-200`, commit 7b10522, README 359-360.
- Found: redo returns the post-edit caret by design; undo returns the pre-edit selection; both are pinned by tests. The README sentence is general but consistent.
- Conclusion: resolved; the oracle is post-edit caret.

#### Is Ctrl+Shift+Z on Windows/Linux covered only through `beforeinput historyRedo` (C18)?

- Examined: keydown handler (`src/index.ts` ~1013-1039: `e.key === 'z' && e.shiftKey` or `'y'`), `beforeinput` handler (historyUndo/historyRedo), `test/index.ts:7622` (the only shift redo test, a synthetic `key:'z'` with `shiftKey`). Playwright probe `oq4/p2.ts` pressing real keys with a keydown/beforeinput log.
- Found: real keystrokes report `key === 'Z'` when Shift is held (log: `kd:Control kd:Shift kd:Z`), so the shift branch never matches. In this runner (Chromium, macOS) `Control+Shift+Z` and `Meta+Shift+Z` did not redo, and no `beforeinput` of type `historyRedo` was logged (Chromium fires it only when its own, here emptied, undo stack has something to redo). `Control+Y` redid correctly. The existing test uses lowercase `z`, which real keyboards do not send with Shift.
- Not found: behavior of headed Chrome on Windows/Linux, where a native redo binding might still fire `beforeinput historyRedo`.
- Conclusion: `(partial: ...)`. Strong evidence that Ctrl/Cmd+Shift+Z redo is broken for real keystrokes; a fault report is warranted for the headless runner, with the platform caveat. The generator should send `Control+y` for redo and a separate op for `Shift+Z`.

#### Is pushing a value equal to current a no-op or a step (D6)?

- Conclusion: same findings as `history-push-purity-noop-and-aliasing`: reproduced (typing identical text over a selection leaves a dead undo step), intent unknown. `(partial: ...)`.

#### Element-level wait before `userEdit`

- Not an open question (a generator requirement from AGENTS.md); kept as a note: probes confirm waiting a task is harmless and a no-wait run did not diverge.

#### Instrumentation cross-check

- `existing-assertions.md`: Bombadil has no undo or selection property; none in `src/`. "Missing" is correct.
