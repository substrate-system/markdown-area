# workload-interleaving-anchors

Gap-fill for Gap 6 of `evaluation/synthesis.md` (sources: AF-F3, CB-4).
The catalog had 49 `Always` and one `Sometimes` anchor. An `Always` over a
stateful op alphabet passes vacuously when the interleaving it is about
never happened. These are the workload-side `Sometimes(cond)` anchors for
`combined-machine-consistent`: each names a scenario a run must reach, and
each condition is computed by the machine from its model and from wrappers
of platform functions, with no change to `src/`.

The SUT-side counterparts (branches only visible inside `src/`) are
`sut-path-reachability-anchors`.

## Instrumentation the conditions need

- Wrapped `requestAnimationFrame` and `cancelAnimationFrame`: a frame is an
  "element frame" when it was requested while no test code was on the
  stack (the machine's own waits use the saved original). This gives
  "a host frame is queued" and "a queued frame was cancelled".
- Wrapped `document.addEventListener`/`removeEventListener` for
  `selectionchange`: a setup adds one, a teardown removes one.
- A window capture-phase `input` listener registered before any setup:
  capture runs window first, so it counts native `input` events before the
  host's capture listener stops them.
- A test-owned `MutationObserver` on each host for "wrote no children".
- The Prism adapter built with loaders that return test-held promises.
- The machine's model (`M.value`, `M.composing`, connected hosts).

## Anchors

Each row is one `Sometimes` with its own message. Under Hegel each is a
run-level counter that must be non-zero at the end of the run (Hegel has
no `Sometimes`). Under Antithesis the page pushes each hit to
`window.__reached[message]`, and the driver relays the counters to the
Node SDK as `Sometimes(count > 0, message)`.

| # | Message | Condition | Why it matters |
|---|---|---|---|
| A1 | sync write while a re-style frame is queued | `value=`, undo, redo, `setRangeText`, reset or restore ran while an element frame for that host was queued | the sync `applyPreview` paths race the frame (`dom-matches-render-after-edits`) |
| A2 | highlighter notification while an edit's re-style is pending | `notify()` or a load settle ran after a value-changing edit and before that host's frame ran | the strongest interleaving in the catalog (`restyle-never-changes-value`, D16 cache cell) |
| A3 | re-insert kept the old setup | remove then insert with 0 microtasks, and the `selectionchange` add count did not change | the same-setup branch of microtags' one-microtask teardown |
| A4 | re-insert ran a fresh setup | remove, 1 microtask, insert, and the add and remove counts both rose by one | the torn-down-then-fresh branch |
| A5 | undo in the same task as a caret move | an undo op ran with no `selectionchange` delivered since the last caret move | the stale `lastSelection` window (C11; `undo-redo-restores-value-and-selection` asserts only with a task wait) |
| A6 | composition started with a markup-changing frame queued | `compositionstart` ran while an element frame was queued and `renderPreview(M.value)` differs from the host's serialized DOM | the C2 window (`composition-defers-restyle-and-recovers`) |
| A7 | grammar load settled after its host was removed | a Prism loader promise settled while the host whose highlight call started it was disconnected | G-L-4 under lifecycle; the D19 and C6 cells |
| A8 | grammar load settle led to a highlighted re-style | after a resolve settle and a frame, a connected host with a fence in that language holds a Prism `token` span inside it | G-L-4: the adapter's notify actually re-styles |
| A9 | teardown cancelled a queued re-style | `cancelAnimationFrame` was called on an outstanding element frame inside the cleanup microtask of a removed host | G-L-5 |
| A10 | re-style across a link reference definition | an element frame ran where the previous or the new value contains `]:` | full-lex trigger 1 (`isNonLocal`, `tokenizer.ts:238`) |
| A11 | re-style across an open a tag | same, with `/<a /i` | full-lex trigger 2 |
| A12 | re-style across an empty list item | same, with the `EMPTY_ITEM` pattern copied from `tokenizer.ts:223` | full-lex trigger 3 |
| A13 | maxlength cut landed inside a surrogate pair | a user-path edit where the model's cut point falls between a high and a low surrogate | C16 and the `limitEdit` pair rounding (`index.ts:1403-1408`) |
| A14 | script edit split into several native input events | a wrapped `execCommand` call during which the window capture listener counted 2 or more `input` events | the `scriptChanged` fold (ADR-025) |
| A15 | markup-neutral re-style wrote no children | a frame after an op whose markup is unchanged recorded no childList or characterData records on the host | ADR-022 skip, the counterpart of `element-idempotent-value-and-reset` under interleaving |
| A16 | model entered a renderer-gap value | `preserved(M.value)` became false after an op | gap values must be reached and counted, not silently filtered |

A10-A12 use copies of the trigger patterns, so a change to
`isNonLocal` needs the same change here; the SUT-side anchor reads the
real branch.

The `composition-flag-never-stuck` anchor ("abandonment op executed with
compositionend dropped") stays with that property and is not repeated.

## Why `Sometimes`

Each is a semantic state that must occur at least once in a run for the
`Always` checks around it to mean anything. None is an invariant: most
ops do not reach any of them. `Reachable` would fit A9 and A14 as path
facts, but here they are computed from conditions on the workload side,
and the SUT-side `Reachable` versions are in
`sut-path-reachability-anchors`.

## Relay requirement (second pass, 2026-12-15)

The driver relays counters through Antithesis's fallback API (one JSON
line per assertion in `$ANTITHESIS_OUTPUT_DIR/sdk.jsonl`). The docs say
declarations (`hit: false`) are written at startup "so it can mark them
as failing if they are never encountered". The driver must therefore write
one `Sometimes` declaration per anchor message (A1-A16) before the run;
relaying only counters that became non-zero would make a never-reached
anchor invisible, which defeats the point of the property.

## Open questions with context

- Can the page channel feed `Sometimes` to Antithesis with exploration
  value? Relaying counters from the driver at poll time reports them, but
  Antithesis uses `Sometimes` as exploration guidance and replay anchors,
  which needs the call at the moment of the event. If the JS SDK cannot
  run in the page (implementability F1), these anchors report coverage but
  may not steer the search. `(partial: the docs say browser JavaScript
  instrumentation is unsupported and the fallback API ingests
  driver-written lines as if invoked inline; whether a `Sometimes` steers
  exploration is not documented)`
- What minimum hit count should fail a CI run? One hit proves reachability
  but a rate near zero means the generator rarely explores the cell. The
  working rule is non-zero for each anchor at the CI case count, with the
  counts printed. `(partial: no anchor is implemented in
  test/hegel/machine.ts, so there are no rates to set a threshold from)`

### Investigation Log

#### Can the page channel feed `Sometimes` with exploration value? (2026-12-15)

- Examined: Antithesis docs fetched 2026-12-15: `reference/sdk.md`,
  `reference/sdk/javascript_sdk.md` ("We do not support instrumenting
  JavaScript code that runs in a browser"; "Contact us about the
  availability of the JavaScript SDK"), `reference/sdk/fallback.md`
  (lines in `$ANTITHESIS_OUTPUT_DIR/sdk.jsonl` are ingested "as if SDK
  functions had been invoked inline"), `reference/sdk/fallback/assert.md`
  (`Sometimes` passes if true at least once; declarations at startup);
  `docs/bombadil.md` (the repo's Bombadil manual: Bombadil instruments the
  page's JavaScript for coverage, `--instrument-javascript`, default
  `files,inline`).
- Found: the relay path is supported for reporting. In-page SDK calls are
  not available (no JS SDK in `node_modules`, browser instrumentation
  unsupported). Under Bombadil the page's branches get Bombadil's own
  coverage instrumentation, which is a different channel from named
  `Sometimes` assertions.
- Not found: whether Antithesis uses a relayed `Sometimes` (or any
  `Sometimes`) to steer exploration; the fallback page does not say.
- Conclusion: `(partial: ...)`.

#### What minimum hit count should fail a CI run? (2026-12-15)

- Examined: `test/hegel/machine.ts` (no `Sometimes`, `__reached` or anchor
  counter; its only coverage guard is check 14, vacuity), the run log
  `scratchpad/machine/final.log` (check 14: markup ran on 761 of 942
  settled checkpoints; every op kind ran).
- Found: none of A1-A16 is implemented, so there are no observed rates.
  Check 14 shows the machine's op mix reaches the markup check on 81% of
  checkpoints.
- Not found: per-anchor rates.
- Conclusion: `(partial: ...)`; the non-zero rule stands until rates
  exist.
