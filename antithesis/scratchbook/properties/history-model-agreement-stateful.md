# history-model-agreement-stateful

Merged at synthesis from `history-model-agreement-stateful` (Focus 9),
`history-undo-redo-roundtrip` (Focus 9) and `undo-history-growth-bounded`
(Focus 5). Provenance: Focus 5, Focus 9. Related pure-history properties
kept apart: `history-grouping-clock-window` (grouping under clock faults),
`history-push-purity-noop-and-aliasing` (D6). The element-level half lives
in `undo-redo-restores-value-and-selection`.

## Merged property

`UndoHistory` agrees with an independent array-and-cursor model after every
rule of a `hegel.stateful.run` machine: push truncates redo, `before` is
stored on the entry left and returned by undo, redo returns the post-edit
caret, `clear` resets, and `undo`/`redo` return null at the ends. Three
checks ride on the same machine:

1. Model agreement (from `history-model-agreement-stateful`).
2. Replay identity: `k` successful undos then `k` redos return to a deep
   copy of the pre-undo `current()`; a failed undo past the bottom leaves
   the cursor intact (from `history-undo-redo-roundtrip`).
3. Structural growth bounds: undo steps never exceed `1 + pushes`,
   `undo^n` terminates, and per-op cost stays flat with stack depth (from
   `undo-history-growth-bounded`). No retention cap is asserted: the code
   has none and the owner has not declared one.

## Synthesis notes

- Why merged: one Node surface, one op alphabet, one reference model. The
  round trip and the growth bound are post-conditions the model already
  predicts; three separate tests would rerun the same machine.
- Assertion type: all three sources chose `Always`; no conflict.
- The coarse timing check from `undo-history-growth-bounded` stays as an
  optional sub-check (flat per-op time over a 5000-step, 1 MB stack).
- Grouping is kept out of this model by advancing the stubbed clock past
  `groupTimeout` on every typing push; grouping has its own property.

## Open questions (merged)

- Is an unbounded undo stack acceptable (C21)? A cap would change the model
  (`entries.shift`) and the step-count bound. `(needs human input)`

Resolved (see log): first typing push after `clear()` or at cursor 0 starts a
new entry by construction; `redo()` returns the post-edit caret and `undo()`
the recorded `before`, pinned by tests and commit 7b10522; negative elapsed
time does not affect this property (the machine always advances the clock past
`groupTimeout`) and is owned by `history-grouping-clock-window`.

## From `history-model-agreement-stateful` (Focus 9)

Provenance: Focus 9. Test surface: Node, `UndoHistory`, `hegel.stateful.run` rule-based machine, stubbed `Date.now`.

### Code paths

- `src/history.ts:UndoHistory.push` (~:55), `commitNew` (~:124), `undo`, `redo`, `clear`, `isBulk`, `crossesBoundary`, `detectCaretMove`.
- Invariants G-H-1 .. G-H-5, G-H-7 of `sut-analysis.md` section 5.3.

### Property

A reference model (plain array `entries[]`, integer `cur`, per-entry `before`) and `UndoHistory` agree after every rule. The model is written from README/AGENTS.md semantics, not from `history.ts`:

- `push(e, 'other', before?)`: truncate to `cur+1`, set `entries[cur].before = before`, append `e`, `cur++`.
- `push(e, 'typing', before)` with a clock gap, no caret move, no boundary char, not bulk, `cur>0`, previous op typing: overwrite `entries[cur] = e` (keeping `entries[cur-1].before`); otherwise as `'other'`.
- `undo()`: null at `cur==0`; else `cur--` and return `{entries[cur].value, before ?? own selection}`.
- `redo()`: null at top; else `cur++` and return `entries[cur]` as recorded.
- `clear(e)`: reset to `[e]`.
- Invariants checked after each rule: `0 <= cur < entries.length` (observable as: `redo` count available equals model), `current().value === entries[cur].value`, `undo()` after `clear()` is null, a push after an undo makes `redo()` null.

### Failure scenario

Truncation bug (redo survives a push), `before` written over post-edit selection (or the reverse), grouped overwrite landing on the wrong index, `clear` leaving a stale cursor. All have fix commits in the history cluster (d799734, c700e86, 7b10522, 88e0d0f, 6583631, d75d9cc).

### Key observations

- To keep the model independent of the grouping rules, one machine uses only `'other'` pushes and a second variant uses typing pushes with the clock advanced by more than `groupTimeout` every op (never groups). The grouping rules get their own property (`history-grouping-clock-window`).
- Hegel `stateful.run` shrinks the rule sequence, so a failure reports a minimal op list.
- `selStart/selEnd` of pushed entries: generate valid (`0..len`) and, separately, out-of-range, since `history.ts` never validates them.

### Oracle

Independent array model described above.

### Open questions

See the first Open questions list in this file (merged, current). Resolved items were removed from the Open questions lists; see the Investigation Log at the bottom of this file.

### Instrumentation status

Missing (no SDK assertions; no Bombadil coverage of history).

## From `history-undo-redo-roundtrip` (Focus 9)

Provenance: Focus 9 (idempotency and replay). Test surface: Node, `UndoHistory` (`src/history.ts`), Hegel `hegel.stateful.run`.

### Code paths

- `src/history.ts:UndoHistory.undo` (~:96): decrements `cursor`, sets `lastInputKind='other'`, returns a COPY `{value, selStart: before?.start ?? selStart, selEnd: ...}`.
- `src/history.ts:UndoHistory.redo` (~:108): increments `cursor`, returns the INTERNAL stack object (post-edit caret `selStart/selEnd`).
- `src/history.ts:UndoHistory.commitNew` (~:124): writes `before` onto the entry being left (even `undefined`), truncates redo.
- Element consumer: `src/index.ts:applyHistoryEntry` (~:192).

### Property

For any op sequence (push typing/other with or without `before`, undo, redo, clear), let `s0 = deepCopy(current())`. Apply `k` successful `undo()` calls (stop at `null`), recording each returned value. Then apply the same number of `redo()` calls. Each redo returns the value that the matching undo came from (reverse order), and the final `current()` deep-equals `s0` (value, selStart, selEnd). Also `undo^n` past the bottom returns `null` and a later `redo^n` still reaches `s0` (a failed undo must not corrupt `cursor`).

### Failure scenario

An undo/redo pair that changes the caret or value of the entry it lands on: for example redo returning a `before` selection, or a grouped push that overwrote `stack[cursor]` leaving `cursor` pointing past the stack end after a redo. History: 7b10522 (redo caret overwrote `before`), 259246f/0369abd (typing group not ended by undo/redo).

### Key observations

- Undo and redo return different shapes (copy vs internal object). A round-trip comparison must deep-copy `current()` first, or aliasing hides or fakes failures.
- After `undo()` the entry landed on is not an open typing group; the property should add a typing push right after an undo and assert it creates a NEW entry (value path grows by one, and the entry undone to is untouched).
- Hegel generator: ops weighted `pushTyping`, `pushOther`, `undo`, `redo`, `clear`, `tick(ms)` with stubbed `Date.now`. Restore `Date.now` and `UndoHistory.groupTimeout` in a `finally`.

### Oracle

Metamorphic (snapshot before, compare after). No model needed for this property; the independent model lives in `history-model-agreement-stateful`.

### Open questions

See the first Open questions list in this file (merged, current). Resolved items were removed from the Open questions lists; see the Investigation Log at the bottom of this file.

### Instrumentation status

Missing. No SDK assertion in `history.ts`; no Bombadil property covers undo/redo (its action set has no undo).

## From `undo-history-growth-bounded` (Focus 5)

Focus 5 (Resource Boundaries). Node.

### What led here

`UndoHistory` (`src/history.ts`): `stack` is an array of full-value
`HistoryEntry` snapshots; there is no cap. `push` appends via `commitNew` for
every `'other'` kind and for every non-grouped typing step; grouped typing
overwrites the top. `commitNew` (`:~135-138`) truncates redo only. C21 and D6:

- Each step stores the entire value string (no diff), so memory is
  O(steps x document size). A 1 MB document with 10k word-boundary edits holds
  ~10 GB of string references only if values differ; in V8 distinct string
  values of that size are separate allocations.
- No-op pushes (value equal to current) still create a step (D6), so any
  caller that pushes without a change check (`applyListEdit`, `executeFormat`)
  grows the stack without user-visible change.
- `Date.now()` stepping backwards makes `elapsed` negative, so grouping never
  times out: typing then never creates new steps (inverse problem, fewer
  steps, but undo jumps the whole backwards period).
- `before` aliasing: `commitNew` stores `before` on the entry it leaves;
  `current()`/`redo()` return internal objects.

### Properties to test

1. `stack.length` after `n` pushes is at most `1 + n` (no hidden duplication) and
   undoing `n` times then returning null terminates; `undo^k` then `redo^k`
   round-trips (structural, safe).
2. Policy-dependent (low confidence): retained steps bounded by a cap. The code
   has no cap, so this either fails (finding) or is not a contract.

### Generator

Sequence of `push` ops with kind in {typing, other}, values from a growing
document (append-heavy), random `before`, a stubbed `Date.now` sequence
(monotonic, constant, backwards jumps), interleaved undo/redo. Large-value
variant: 1 MB base string with tiny edits, 5000 steps; assert wall time of
`undo()`/`redo()`/`push` per op stays flat (no O(stack) work per op) -- `push`
uses `this.stack.length = this.cursor + 1` which is O(1) amortized.

### Open questions

See the first Open questions list in this file (merged, current). Resolved items were removed from the Open questions lists; see the Investigation Log at the bottom of this file.

### Instrumentation status

Missing. `test/history.ts` has ~11 example tests, none large or clock-faulted.

## Evaluation refinements (2026-12-15)

Source: `evaluation/synthesis.md`. Applied to the catalog entry.

- Driver: Hegel-node. Run mode: CI-only.
- "Optional flat per-op timing over 5000 steps" removed (wall-clock). Two resolved questions dropped; the first-typing-push rule is now part of the property text.

### Investigation Log

#### Is an unbounded undo stack acceptable (C21)?

- Examined: `src/history.ts` (`commitNew`, `push`; no length cap anywhere), README undo section (lines 292-302, 352-360), `docs/adr/` (ADR-012, ADR-025 mention history but no bound), `.scratch/fix-batch-followups/` tickets, git log of `src/history.ts`. Node probe `oq4/h2.ts`.
- Found: no cap and no doc or ticket mentions one. Each entry stores the full value string: 1000 edits on a 50 000 character document retained about 50 MB (heap delta, 1002 entries). A 200 000-push growing-string probe ran out of memory (about 4 GB) in `oq4/h.ts`, which shows the O(pushes x length) growth rather than a realistic workload.
- Not found: any statement of the owner's stance (a textarea's native undo is bounded and browser managed).
- Conclusion: `(needs human input)` -- whether to cap, and at what depth, is a product decision. The model oracle stays unbounded until decided.

#### Does the first typing push after `clear()` or at cursor 0 always start a new entry by design?

- Examined: `src/history.ts` `push`, `clear`, constructor, `undo`, `redo`; AGENTS.md "Undo history module"; probe `oq4/h.ts`.
- Found: yes, and it cannot be otherwise. `lastInputKind` is `'other'` after the constructor, `clear()`, `undo()` and `redo()`, and grouping requires `lastInputKind === 'typing'`. A typing push leaves `cursor >= 1` (either `commitNew` increments it, or the group branch required `cursor > 0`). So `cursor === 0 && lastInputKind === 'typing'` is unreachable and the `this.cursor > 0` guard is defensive only. Probe: fresh history, push `a` then `ab` as typing -> 1 undo step (the first char is its own entry, the second overwrites it); `clear(x)` then typing -> new entry.
- Not found: a doc line stating it; AGENTS.md says only that undo/redo end the typing group.
- Conclusion: resolved. The model may assert "first typing push after clear/undo/redo/construction always commits a new entry".

#### Should `redo()` return the post-edit caret or the recorded `before`?

- Examined: `src/history.ts` header comment and `redo()`, `test/history.ts:162-200` (`redo after typing over a selection restores the caret`, `redo after a caret move restores the caret of each edit`), commit `7b10522` ("Keep the post-edit caret for redo apart from the undo selection"), README line 359-360 ("Undo and redo restore the selection as well as the value"), AGENTS.md ("An entry keeps that apart from its own post-edit caret, which redo restores; never write one over the other"). Probe: `push(abXcd@3, typing, before {2,2})`, undo -> caret 2, redo -> caret 3.
- Found: the contract is explicit in AGENTS.md and pinned by two tests: undo returns `before ?? own selection`, redo returns the entry as recorded (post-edit caret).
- Not found: nothing missing; only README wording is loose.
- Conclusion: resolved. The model is as written in the property.

#### What should a negative elapsed time do? (shared with `history-grouping-clock-window`)

- Examined: the property's generator (clock always advanced past `groupTimeout` between pushes so nothing groups).
- Found: the question does not change this property's oracle.
- Conclusion: removed here; tracked under `history-grouping-clock-window`.

#### Instrumentation cross-check

- `existing-assertions.md` lists no SDK assertion and no Bombadil property touching history (`maxlengthHolds`, `formValueInSync`, `lineEndBreak` only). The "Missing" notes in this file are correct.
