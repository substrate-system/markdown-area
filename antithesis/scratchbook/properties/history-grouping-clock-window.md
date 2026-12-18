# history-grouping-clock-window

Merged at synthesis from `history-grouping-clock-window` (Focus 9) and
`history-clock-grouping-model` (Focus 2). Provenance: Focus 2, Focus 9.

## Merged property

Typing pushes group into one undo step iff the grouping model says so:
previous op was a typing push, the caret did not move, no whitespace or
newline was inserted, the insert is one grapheme, and the elapsed time is
inside the idle window. The number of undos to reach the bottom equals the
model count under an adversarial stubbed `Date.now()` (equal timestamps,
exact `groupTimeout` boundary, large forward jumps, backward steps).

## Synthesis notes

- Focus 2 framed one machine that checked grouping, model agreement,
  replay, no-op pushes and aliasing together. Synthesis split it by
  invariant: grouping and clocks stay here; model agreement and replay
  went to `history-model-agreement-stateful`; no-op pushes and aliasing
  went to `history-push-purity-noop-and-aliasing`. The Focus 2 generator
  notes (below) still apply to all three.
- Assertion type: both sources chose `Always`. The negative-clock
  expectation is a product decision, so the backward-clock case is a
  distinct sub-check whose expected value is pinned by the open question.

## Open questions (merged)

- Is "clock stepped backwards groups forever" (C12) a defect or accepted?
  `(needs human input)`

Resolved (see log): `groupTimeout = 0` is an internal test seam that disables
grouping only while the clock does not run backwards; a push equal to the
current value is owned by `history-push-purity-noop-and-aliasing`.

## From `history-grouping-clock-window` (Focus 9)

Provenance: Focus 9. Test surface: Node, `UndoHistory`, stubbed `Date.now`, `UndoHistory.groupTimeout` (static, restore after each case).

### Code paths

- `src/history.ts:UndoHistory.push` (~:55-92): `elapsed = now - this.lastPushTime`; `shouldGroup = lastInputKind==='typing' && !caretMoved && elapsed < groupTimeout && !crossesBoundary`.
- `lastPushTime` is set only on push (also by `commitNew` branches); initial 0 and `clear` resets to 0.
- `isBulk`, `graphemes` (`Intl.Segmenter`, fallback `[...text].length`).

### Property

Grouping model: two consecutive single-grapheme typing pushes at a stable caret group into one undo step iff `0 <= elapsed < groupTimeout`, no whitespace/newline is inserted, the selection did not move, and the previous op was a typing push (not undo/redo/other). Number of `undo()` calls needed to reach the bottom equals the model count. In particular a clock that steps BACKWARDS (`elapsed < 0`) should not keep grouping forever.

### Failure scenario

Candidate C12: negative `elapsed` satisfies `elapsed < groupTimeout`, so after an NTP step or manual clock change every later keystroke merges into the open group until a boundary char. Result: one huge undo step. Also `Date.now` is not monotonic; `performance.now()` would be.

### Key observations

- Generator: ops `typeChar(c)`, `typeSpace`, `typeEmoji`, `replaceSelection`, `moveCaret`, `other`, `undo`, `redo`, with `advance(dt)` where `dt` is drawn from negative, 0, `< T`, `>= T`, huge. Choose `T` per case via `integers(1, 600)`; stub clock as a variable and set `UndoHistory.groupTimeout = T`.
- Grapheme cases: single emoji (grouped), ZWJ family (grouped when `Intl.Segmenter` present, split into code points otherwise), two-letter paste (bulk, separate step).
- The `elapsed === groupTimeout` boundary is exclusive (`<`). The property fixes it as a stated boundary case.

### Oracle

Independent grouping model from README/AGENTS.md rules (idle timeout, word boundary, newline, caret move, bulk edits). The negative-clock case is a distinct sub-check whose expectation (no grouping) is the open question below.

### Open questions

See the first Open questions list in this file (merged, current). Resolved items were removed from the Open questions lists; see the Investigation Log at the bottom of this file.

### Instrumentation status

Missing. Date source is read inside `push`; a SUT-side `Sometimes(grouped)` would need a source change (out of scope).

## From `history-clock-grouping-model` (Focus 2)

Focus 2. Safety (pure, Node): `UndoHistory` matches a reference model under
arbitrary push/undo/redo/clear sequences with an adversarial, stubbed
`Date.now()` (including backward steps and equal timestamps).

### Code paths

- `src/history.ts`: `push(entry, kind, before?)`, `undo`, `redo`, `current`,
  `clear`; static `groupTimeout` (shared by all hosts; tests set 20 ms).
- Grouping uses `Date.now()` elapsed since `lastPushTime`; negative elapsed
  groups forever (C12); `Intl.Segmenter` for grapheme rule.
- D6: pushing the current value creates a no-op step; the constructor's
  `initial` is mutated; `redo()` returns the internal entry (aliasing).
- `undo()`/`redo()` end the typing group.

### Failure scenario

Wall clock steps backward (NTP, suspend) mid-typing: all later typing groups
into one undo step forever. Or a no-op push (list Enter producing identical
text) creates an undo step that undoes nothing. Or a caller mutating the
object returned by `redo()` corrupts history.

### Key observations

- Operations: `push` with kinds typing/other, value from small alphabet
  including multi-grapheme and emoji and spaces/newlines, `before` present or
  absent, clock advance in {0, small, > groupTimeout, negative}; `undo`,
  `redo`, `clear`.
- Reference model: list of entries with grouping rule from G-H-6; invariants
  G-H-1..G-H-5, G-H-7 plus "undo^k then redo^k returns same entry",
  "push after undo truncates redo", and idempotence-of-aliasing: mutating a
  returned entry does not change `current()`.
- Expected-failing: no-op push and aliasing (D6); negative clock is open.
- Must save and restore `UndoHistory.groupTimeout` and stub `Date.now`.

### Open questions

See the first Open questions list in this file (merged, current). Resolved items were removed from the Open questions lists; see the Investigation Log at the bottom of this file.

### Instrumentation status

Missing; no SUT assertions and no Bombadil undo coverage.

## Evaluation refinements (2026-12-15)

Source: `evaluation/synthesis.md`. Applied to the catalog entry.

- Driver: Hegel-node. Run mode: CI-only.
- Antithesis Angle rewritten (antithesis-fit F6): the clock is a stubbed table, so this is deterministic; a real clock fault belongs in the combined machine if Antithesis can step JS-visible time. `T` range now includes 0.

### Investigation Log

#### Is "clock stepped backwards groups forever" (C12) a defect or accepted?

- Examined: `src/history.ts` `push` (`elapsed = now - lastPushTime`, `elapsed < groupTimeout`), README lines 352-360 ("Typing groups into one undo step until a pause of half a second, a word boundary, a newline or a caret move"), AGENTS.md, git log (no commit touches clock handling). Node probe `oq4/h2.ts` with stubbed `Date.now`.
- Found: confirmed. Seven typing pushes at a stable caret with a per-push step `dt` give: dt=-1 -> 1 undo step, dt=-100000 -> 1, dt=0 -> 1, dt=499 -> 1, dt=500 -> 7, dt=501 -> 7. A backward step groups regardless of its size. Impact is bounded by the boundary rules (a space or newline still ends the group), so the effect is one undo step per word rather than for the whole session.
- Not found: any statement that a backward clock should or should not group; the README promise is "until a pause of half a second", which a backward step is not.
- Conclusion: `(needs human input)` on whether it is a defect. The probe shows the failing expectation is real for the "no group at negative elapsed" sub-check.

#### Is `groupTimeout = 0` the supported way to disable grouping?

- Examined: README (no mention of `groupTimeout`), `src/index.ts` exports (`UndoHistory` is not re-exported; `useHighlighter` and `MarkdownArea` only), `package.json` exports (`"./*"` makes `markdown-area/history` a deep import), AGENTS.md ("`UndoHistory.groupTimeout` is a static property ... Tests set it to 20ms"), probes in `oq4/h.ts`.
- Found: it is an internal test seam, not public API. With `T = 0` and a non-decreasing clock no push groups (7 pushes -> 7 steps at dt=0 and dt=10), but with `T = 0` and a backward step it still groups (7 pushes at dt=-10 -> 1 step), so "never group" depends on a monotonic clock.
- Not found: documentation of `0` as a supported value.
- Conclusion: resolved. Properties may use `T = 0` as "no grouping" provided the clock is the real, monotonic one in practice; the clock-window property's `T`-range should keep its own negative-dt sub-check separate.

#### Should a push equal to the current value create a step?

- Conclusion: owned by `history-push-purity-noop-and-aliasing`; removed from this list.

#### Instrumentation cross-check

- `existing-assertions.md`: no SDK assertions, no Bombadil undo coverage. "Missing" notes are correct.
