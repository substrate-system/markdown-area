# long-run-history-retention-bounded

Gap-fill for Gap 5 of `evaluation/synthesis.md` (sources: AF-F10, CB-C21).
The history half of the long-run accumulation bounds. The pure stack is
checked against a model by `history-model-agreement-stateful` (Node, with
a step-count bound); this property is the element integration over a long
browser run: what the host retains, not what it returns.

## What the code does

- `src/history.ts:42-140`: `UndoHistory` keeps `stack` (every entry holds
  the full value plus two selections and an optional `before`) and
  `cursor`. `push` truncates the redo tail (`this.stack.length =
  this.cursor + 1`, `:97`, `:137`), and `clear` (`:127`) resets to one
  entry. There is no cap.
- `src/index.ts` pushes from `commitInput` (`:677`, `:700`),
  `applyListEdit` (`:795`) and `executeFormat` (`:906`), and clears from
  the value setter (`:469`), reset (`:1211`) and restore (`:1232`). A
  removed and re-inserted host gets a new `UndoHistory` (documented loss,
  followup 02), so the old one is garbage once the setup closure is.
- C3: during a composition each `insertCompositionText` input is its own
  `'other'` commit, so one composition retains one entry per update.

## Probe (2026-12-15, Chromium via Playwright, scratchpad)

Bundle of `src/index.ts` plus a wrapper on `UndoHistory.prototype.push`
reading `this.stack.length`; `UndoHistory.groupTimeout = 0` so nothing
groups by time; 3000 random ops per host (typing one character from
`abc *_\`#\n`, `delete`, frames on a third of the ops), then a 200-step
synthetic composition.

- After 3000 ops: 2969 and 2981 entries (one per value-changing commit),
  values 685 and 674 characters. Retained characters are roughly the sum
  of all intermediate values, about 1 M for this run.
- The 200-step composition added 200 entries (C3).
- No entry was retained that undo or redo could not reach (not measured
  directly in the probe; it read only `stack.length`).

The catalog's Node evidence (1000 edits on a 50 KB document retained about
50 MB) is the same mechanism at document scale.

## Property

Over a long run (500-5000 ops) of the combined machine on 1-3 hosts:

1. Every retained entry is reachable: `stack.length === undoDepth +
   redoDepth + 1`, where the depths are counted with public keystrokes at
   checkpoints (undo until the value stops changing, then redo back) and
   compared with the internal `stack.length` and `cursor` read through a
   wrapper on `UndoHistory.prototype` in the test bundle.
2. A clear drops everything: after `value=`, `form.reset()` or restore,
   `stack.length === 1`.
3. Entries are added only by commits: `stack.length` grows by at most one
   per value-changing commit since the last clear (strict mode: by
   exactly one).
4. Owner cap (disabled until C21 is answered): `stack.length <= N` and
   retained characters `<= B`.

Reported, not asserted: entries per op, retained characters (sum of
`entry.value.length`), the peak, the slope over the run, and entries
added per composition.

## Why `Always`

Checks 1-3 must hold at every checkpoint: a hidden entry or a missed clear
is a leak that grows without bound and an undo that lands on pre-reset
text. Check 4 is a bound with no meaning until an owner picks `N`; it is
listed so that the property does not need rewriting when C21 is answered.

## Open questions with context

- Is an unbounded undo stack acceptable (C21)? If yes, check 4 stays
  disabled and the property is a leak detector only (checks 1-3). If a cap
  is wanted, the model in `combined-machine-consistent` and
  `history-model-agreement-stateful` gains eviction of the oldest entry,
  and undo to the bottom no longer returns the value after the last clear.
  `(needs human input)`
- Should one composition be one entry (C3)? The answer changes the
  "entries per composition" report into an assertion. Owned by Gap 7.
  `(partial: owner ticket 10 asks for one step per composed word; it was
  deleted unimplemented)`

## Implementation note (second pass, 2026-12-15)

Only the pure half is built: `test/hegel/fences.ts:434-520` runs 500-1500
pushes, undos, redos and clears against `UndoHistory` in Node with a
stubbed clock and checks checks 1-3 through a cast to the private `stack`
and `cursor`; it passes 400 cases (`adv1run/r3-fences-big.txt`). The
element half (clears from `value=`, reset and restore, pushes from every
commit path, the long leg of the combined machine) is not built, so the
Driver row's Hegel-browser leg is still a plan.

### Investigation Log

#### Does the element retain entries beyond what undo and redo can reach?

- Examined: `src/history.ts` `push`, `clear`, the private `stack` and
  `cursor`; every `history.push` and `history.clear` call in
  `src/index.ts`.
- Found: `push` always truncates to `cursor + 1` before appending; `clear`
  resets to one entry; no other writer of `stack`. The probe showed linear
  growth matching commits.
- Not found: a measurement of reachable depth against `stack.length` in a
  browser run (the probe read only the length).
- Conclusion: the code suggests check 1 holds; the property keeps it as a
  regression guard for future caps or grouping changes. C21 itself stays
  `(needs human input)`.
- Second pass (2026-12-15): the Node property above measures check 1
  directly (`walkDepths` against `stack.length`) and passes 400 cases, so
  the "not found" item is closed for the pure stack.

#### Is an unbounded undo stack acceptable (C21)?

- Examined: `src/history.ts:42-140` (no cap, no byte budget), README undo
  section, AGENTS.md "Undo history module", ADR index (`docs/adr/INDEX.md`),
  the tickets in `9d0b0d5^:.scratch/long-form-editing/` (ticket 07 tested a
  60 KB document by hand), `.scratch/fix-batch-followups/` at HEAD.
- Found: no document mentions a history size, a memory budget or an
  eviction rule. Each entry stores the full value, so retained memory is
  the sum of the values pushed since the last clear (about 1 M characters
  after 3000 short edits; about 50 MB after 1000 edits on 50 KB in the
  Node evidence of `history-model-agreement-stateful`).
- Not found: an owner statement in either direction.
- Conclusion: `(needs human input)`; check 4 stays disabled.

#### Should one composition be one history entry (C3)?

- Examined: ticket 10 (see `composition-one-undo-step-per-commit.md`).
- Found: the owner's ticket asks for one step per composed word; it was
  deleted in 9d0b0d5 with no entry in `progress.md`.
- Conclusion: `(partial: ...)`; the answer is owned by
  `composition-one-undo-step-per-commit`.
