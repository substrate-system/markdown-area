# two-hosts-state-isolation

Merged at synthesis from `two-hosts-state-isolation` (Focus 7) and
`multi-host-selection-and-focus-isolation` (Focus 2). Provenance: Focus 2,
Focus 7. Kept apart: `script-edit-routing-by-active-element` (routing of
the global execCommand wrapper, C8).

## Merged property

With two or three hosts in one page (same form), an operation on one host
(focus, selection setters, `setRangeText` with and without offsets,
typing, script edit, undo, redo, `value=`, reset, remove and re-insert)
never changes another host's value, selection, focus, undo result, DOM,
validity or `FormData` entry, matching a set of `<textarea>` twins.

## Synthesis notes

- Why merged: same surface, same op alphabet with a host index, same
  twin oracle. Focus 2 contributed selection and focus (confirmed D12);
  Focus 7 contributed DOM, validity and `FormData`.
- D12 makes the selection/focus half fail today; the test reports it
  rather than filtering it, because native textareas do not steal focus on
  `setSelectionRange`.

## Open questions (after investigation)

- Is focus theft from `setSelectionRange` (and the `selectionStart`/`select`/`setRangeText` calls) on an unfocused host intended? Probe: the element moves focus; a textarea does not; README is silent. `(needs human input)`
- Should `selectionStart` on a host that lost the document selection be remembered per host (textarea) rather than read as 0,0? `(needs human input)`

## From `two-hosts-state-isolation` (Focus 7)

Focus 7. Confidence: medium.

### Code paths
- src/index.ts:180-190 each host registers its own document `selectionchange` listener calling `rememberSelection`; :181 `saveCaret(host) ?? lastSelection` (src/selection.ts:32-45 returns null when the document selection is outside the host, so another host's caret move does not overwrite this host's `lastSelection`).
- Per-host closure: `rendered`, `history`, `lastHostText`, `valueAtFocus`, `_customError`; module globals only `UndoHistory.groupTimeout`, highlighter watchers and the execCommand wrapper.
- Form: `ctx.form`, `internals.setFormValue` per host (bombadil `formValueInSync` is the partial demo-only check).

### Failure scenario
Two hosts (same form, same or different `name`) edited in alternation: a keystroke, script edit, undo, setter or reset on A changes B's value, DOM, undo stack, validity or FormData entry; or the document-global selection (setSelectionRange on B steals focus from A, D12) makes A's next edit use a stale `lastSelection` so that maxlength or history cuts the wrong span.

### Key observations
- Oracle: a pure-model pair (two strings, two undo stacks via the `UndoHistory` model) and per-host `FormData.getAll(name)` equal to the model value; each host's `serializeNodes === renderPreview(value)`; `el.validity` agrees with a model of required/min/maxlength per host.
- Same-name hosts in one form produce two FormData entries in DOM order; if two hosts share a name the property must expect both.
- Operations: type (userEdit), execCommand insertText, undo, redo, value=, reset, setSelectionRange, focus switch, remove and re-insert.

### Open questions

See the top-level Open questions and the Investigation Log; the questions here were resolved or merged there.

### Instrumentation
Instrumentation status: no Antithesis SDK assertions exist in src/ (existing-assertions.md). test/bombadil.ts does not cover this property (missing). Partial: `formValueInSync` in test/bombadil.ts:123 covers named enabled hosts in a form (demo page, one workload), not isolation under interleaving.

## From `multi-host-selection-and-focus-isolation` (Focus 2)

Focus 2. Safety: an operation on host B (selection API, `setRangeText`,
`value=`, edits) never changes host A's selection, value, focus, or history,
matching `<textarea>` twins.

### Code paths

- Selection API shims (`src/index.ts:~300-460`): `setSelectionRange`, `select`,
  `selectionStart/End`, `setRangeText` use `saveCaret`/`restoreCaret`
  (`src/selection.ts`) on the single document selection.
- Per-host `doc.addEventListener('selectionchange', rememberSelection)` (:190):
  every host's `lastSelection` is overwritten by `saveCaret(host)` on every
  caret move anywhere (N listeners; for non-focused hosts `saveCaret` returns
  null so `?? lastSelection` keeps old value).
- `src/script-edit.ts:48`: routing by `document.activeElement`; module-global
  `handlers` WeakMap and one-time wrapper.

### Failure scenario

Confirmed D12 (Chromium): hosts A (selection 1..3) and B; `B.setSelectionRange
(2,2)` makes A read `0,0`, moves focus to B, and the next keystroke lands in
B. `setRangeText(r)` without offsets while the document selection is elsewhere
replaces at offset 0. Concurrency angle: the document selection is a shared
mutable global, and two hosts' queued `selectionchange` handlers interleave
with each other's edits.

### Key observations

- Textarea twins: a `<textarea>` pair gives the oracle (setSelectionRange on
  one does not disturb the other's selectionStart/End; focus: Chrome does not
  steal focus for a textarea's setSelectionRange, to be verified in-run).
- Op alphabet: choose host in {A,B,C}, then focus, setSel, type (userEdit),
  script insert, setRangeText (with and without offsets), undo, value set,
  remove/insert, await {none, task, rAF}. Property: after each op, for every
  non-target host H, (value, selectionStart/End, history result of undo) equal
  the twin's, and `document.activeElement` equals the twin pair's.
- `userEdit` (original execCommand) targets the focused element only.

### Open questions

See the top-level Open questions and the Investigation Log; the questions here were resolved or merged there.

### Instrumentation status

Missing. No SUT assertions; Bombadil uses a single page with the demo hosts
and no selection-API actions (partial at best).

## Evaluation refinements (2026-12-15)

Source: `evaluation/synthesis.md`. Applied to the catalog entry.

- Driver: Hegel-browser. Run mode: Antithesis.
- Selection calls on an unfocused host are a reported sub-case until decided; `groupTimeout` coupling question dropped (internal seam).

### Investigation Log

#### Is focus theft from `setSelectionRange` on an unfocused host intended?

- Examined: `src/index.ts:435-444` and the other selection members via `restoreCaret` (`src/selection.ts:50-62`), README Selection section, test `routine edit does not steal focus from another element` (`test/index.ts:5858`), `git log --grep=focus` (a19a4b9, 17725c1), probe `oq5/p5.ts`.
- Found: with host A focused, `B.setSelectionRange(2, 3)`, `B.selectionStart = 1` and `B.select()` make B the active element; `B.setRangeText('Z', 0, 0, 'end')` also moves the selection into B and focus goes with it. The textarea twins keep focus. The existing no-steal test covers routine edits, not the selection API.
- Not found: any README or ADR statement.
- Conclusion: `(needs human input)`. The property's oracle excludes these calls on an unfocused host, or treats the theft as the modelled coupling, until the owner says.

#### Should `selectionStart` on an unfocused host be remembered per host?

- Examined: `getSelection()` (`src/index.ts:158-166`), probe `oq5/p5.ts`.
- Found: A selected (1,2), B then focused and selected: A reads (0,0); the textarea reads its retained (1,2). Selection is document-global.
- Conclusion: `(needs human input)`; shared with the never-focused question in `selection-range-clamping-parity`.

#### Is the static `UndoHistory.groupTimeout` an accepted coupling?

- Examined: `src/history.ts:43` and `:92`, `src/index.ts:21` (exports), README (no mention), AGENTS.md "Undo history module".
- Found: it is a static on the internal `UndoHistory`, not re-exported from `src/index.ts` and not in README; AGENTS.md describes it as a test knob.
- Conclusion: resolved: not a supported public coupling. Tests that set it restore it, and the property must not depend on grouping across hosts. Question removed.

Checked against `existing-assertions.md`: no Antithesis SDK assertions exist in `src/`; the only related instrumentation is Bombadil's `maxlengthHolds`, `formValueInSync` and `lineEndBreak` in `test/bombadil.ts:119-127`, none of which covers this property. Status stays Missing. Probes for this log ran as throwaway Chromium (Playwright) bundles of `src/index.ts` in the scratchpad `oq5/` folder; none touched `src/` or `test/`.
