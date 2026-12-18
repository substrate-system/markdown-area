# highlighter-watcher-unsubscribe-during-notify

Focus 2. Safety (pure, Node): a watcher that has been unsubscribed is never
called again; `useHighlighter` notifies exactly the watchers registered at
the end of each callback.

## Code paths

- `src/live-preview.ts:32-49`: `useHighlighter` iterates a snapshot
  `[...watchers]`; `watchHighlighter` calls the watcher immediately and
  returns `() => watchers.delete(watcher)`.
- Docstring (:37-42): "Returns a function that stops watching".
- In the element (`src/index.ts:1252-1259`), the watcher unsubscribes the old
  highlighter subscription and subscribes the new one; teardown calls
  `unwatchHighlighter()`.

## Failure scenario

Confirmed D19 (Node probe): watcher A unsubscribes B in its callback;
`useHighlighter(null)` still calls B once, because the snapshot was taken
first. In the element, a torn-down host could be notified, re-subscribe to the
highlighter, and re-arm a rAF (needs a nested microtask checkpoint).

## Key observations

- Stateful Hegel rule set over a model `Set` of live watchers: rules
  `watch(id)` (watcher body = one of: noop, unsubscribe a random other id,
  re-subscribe, throw?), `unwatch(id)`, `use(h)`, `useNull`. Invariant after
  each `use`: the call log contains only ids that were live when the call
  ENDED OR were live at start and not yet unsubscribed at the time of their
  invocation. The failing predicate: a watcher invoked after its own
  unsubscribe returned.
- Also: each live watcher called exactly once per `use`; initial call on
  `watch` receives the current highlighter; a watcher added during a `use` is
  not called in that `use` (snapshot semantic) but is correct at next use.
- Always `useHighlighter(null)` and unsubscribe everything at end of case.

## Open questions

- Is "called once after unsubscribe" acceptable snapshot semantics or a defect? `(needs human input)`
- Should a throwing watcher stop later notifications? `(needs human input)`

## Instrumentation status

Missing. No SDK assertions; no Bombadil coverage (Node-only logic).

## Synthesis note

Focus 4's `pure-api-totality-and-highlighter-seam` (merged into
`render-total-on-hostile-input`) listed the same contract as its check (d):
"`watchHighlighter(cb)`'s returned function stops notifications"
(docstring: "Returns a function that stops watching"), with D19 as the
confirmed failure. That check is owned here; the totality, determinism,
`useHighlighter(null)` baseline and first-word call checks stay in
`render-total-on-hostile-input`. Provenance for this property: Focus 2,
Focus 4. The browser-side consequence (a torn-down host re-subscribing and
re-arming a frame) is asserted by `teardown-reinsert-microtask-race` and
`highlighter-seam-multi-host`.

## Evaluation refinements (2026-12-15)

Source: `evaluation/synthesis.md`. Applied to the catalog entry.

- Driver: Hegel-node. Run mode: CI-only.
- Throwing watcher added as a reported rule; observed behavior in Why It Matters.

### Investigation Log

#### Is "called once after unsubscribe" acceptable snapshot semantics or a defect?

- Examined: `src/live-preview.ts:32-49` (docstring "Returns a function that stops watching"), README and ADR-021 (no statement on watchers), `grep -rn "snapshot\|stops watching"` over README and docs; Node probe `oq3/n.ts`.
- Found: D19 reproduced: watcher A unsubscribes B on `useHighlighter(null)`, and B is still called once (`["A:null","B:null"]`). A watcher registered inside a callback is called immediately by `watchHighlighter` (the initial call) and is not in that `useHighlighter` snapshot.
- Not found: any text that documents the snapshot as intended.
- Conclusion: `(needs human input)`. The docstring reads as "no call after unsubscribe"; the oracle stays that until the owner says otherwise.

#### Should a throwing watcher stop later notifications?

- Examined: same code, probe `oq3/n.ts`.
- Found: the throw propagates out of `useHighlighter`, later watchers in the snapshot are not called, and `currentHighlighter` is already set. The element's watcher does not throw by itself; a page highlighter whose `subscribe` throws would.
- Not found: specified behaviour.
- Conclusion: `(needs human input)`. The generator may keep throwing watcher bodies out, or assert only that the state stays set.

Probe scripts: `/private/tmp/claude-501/s/109694201414/scratchpad/oq3/` (Chromium via Playwright; harness `run.cjs` + `page.js`).
