# teardown-reinsert-microtask-race

Merged at synthesis from `teardown-reinsert-microtask-race` (Focus 2),
`element-reinsert-cycles-no-duplicate-listeners` (Focus 8) and
`teardown-leaves-no-live-resources` (Focus 5). Provenance: Focus 2,
Focus 5, Focus 8. Kept apart: `element-reinsert-state-equals-fresh`
(compares re-inserted state with a fresh element, C5).

## Merged property

Across any schedule of remove, await k microtasks (0, 1, 2), rAF,
re-insert (same parent or another form), edits, highlighter swaps and
notifications: while connected, a host has exactly one live setup (one
re-dispatched `input` event, one history step and one form-value sync per
edit; net document `selectionchange` listeners at most one per live host;
`Document.prototype.execCommand` wrapped once); after final removal and a
settle, its document listeners, MutationObservers, highlighter
subscriptions and frames return to baseline, and no frame is scheduled for
it after teardown.

## Synthesis notes

- Why merged: the three files count the same resources with the same
  wrappers (`addEventListener`/`removeEventListener`,
  `MutationObserver.prototype.observe/disconnect`,
  `requestAnimationFrame`/`cancelAnimationFrame`, a counting highlighter)
  over the same op schedule. "One while connected" and "zero after
  removal" are two ends of one counter invariant.
- Assertion type: `Always` on the counters. The "rAF scheduled after
  teardown" check is a natural SUT-side `Unreachable`, recorded here as an
  instrumentation suggestion (missing today).
- Undo after re-insert is lost by design (followup 02) and excluded.

## Open questions (after investigation)

None.

## From `teardown-reinsert-microtask-race` (Focus 2)

Focus 2. Safety: for any sequence of remove / re-insert / edit / await, a host
has exactly one live setup: one `input` event per edit, one history step, no
timers or listeners after final removal, value and defaultValue preserved.

### Code paths

- `ctx.onCleanup` (`src/index.ts:1263-1277`): aborts listeners, disconnects
  observers, `wasSetUp.set`, removes script handler, `selectionchange`
  listener, highlighter watch/subscription, cancels rAF, clears
  `pendingRestyle`. Runs one microtask after removal (AGENTS.md); same-tick
  re-insert keeps old setup (assumption: microtags, not read).
- `restyleAll` (:1242) after teardown re-arms a rAF nothing cancels (C6); a
  late highlighter notify after `unsubscribeHighlighter` snapshot (D19) can
  call a torn-down host's watcher.
- Re-setup resets `ownTabindex`, `_customError`, history (C5, followup 02).
- A throw between ~:190 and :1263 skips cleanup registration (C7).
- `edits.stop()`/setters still callable on a detached host.

### Failure scenario

`remove(); await microtask; insert()` runs a second setup while a rAF from the
first setup, a Prism load, or a highlighter notification is in flight. Doubled
listeners (if abort misses one) give two `input` events or two history
pushes; a rAF re-armed after teardown rewrites a detached host's DOM; value or
default lost; tabindex leaked.

### Key observations

- Op alphabet: type, remove, insert (same parent), insert elsewhere, await
  {0, 1, 2 microtasks; rAF; setTimeout}, `useHighlighter(h)` /
  notify, set readonly. Counter oracle: count `input` events on host and
  `rAF` calls (wrap `requestAnimationFrame`/`cancelAnimationFrame` per test and
  restore) and active `selectionchange` listeners (wrap `addEventListener`
  on document, filter by identity). Final assertion: after `remove()` and two
  microtasks and a rAF, outstanding rAFs started by the host are zero and no
  document listener added by it remains.
- Value oracle: the string model; after reinsert, `value` equals pre-removal
  value (not trimmed of a leading newline, G-E-4).
- Undo after reinsert is lost today (followup 02, documented); exclude from
  the oracle and test only "no duplicated steps".

### Open questions

See the top-level Open questions and the Investigation Log; the questions here were resolved or merged there.

### Instrumentation status

Missing. No `Unreachable` guards exist for post-teardown restyle.

## From `element-reinsert-cycles-no-duplicate-listeners` (Focus 8)

Provenance: Focus 8. Test surface: browser (tapout).

### Code paths

- `src/index.ts` setup registers: document `selectionchange` (~:190), host listeners on `signal`, three MutationObservers, `onScriptEdit` handler, highlighter watcher; all torn down in `ctx.onCleanup` (~:1263).
- `src/script-edit.ts:onScriptEdit` / `wrapExecCommand` (:~20-52): `wrapped` flag, wraps `Document.prototype.execCommand` once; per-host handler WeakMap entry deleted by the returned off-function.
- microtags: cleanup one microtask after removal; same-tick re-insert keeps the old setup (AGENTS.md; microtags source not read, assumed).

### Property

After N random cycles of {remove, await k microtasks (k in 0,1,2), re-insert (same parent or another form), optional move}, one user edit produces exactly: one re-dispatched `input` event on the host, one history step, one `setFormValue` result equal to the value, and `Document.prototype.execCommand` is the same function object as after the first setup (installed once, never re-wrapped). With the host removed and its cleanup microtask settled, an `execCommand` on another focused element runs natively and no handler of the removed host fires; `document` has no leftover `selectionchange` listener (observable through a spy on `addEventListener`/`removeEventListener` counting net listeners per cycle).

### Failure scenario

Teardown skipped for a cycle (cleanup throws part-way, C7: throw between setup ~:190 and cleanup registration ~:1263 leaks the document listener), re-setup running while the old setup's listeners still live (double `input` dispatch, double history push), or `watchHighlighter` re-subscribing a torn-down host (D19/C6, re-arms a rAF after teardown).

### Key observations

- Net-listener accounting: wrap `document.addEventListener`/`removeEventListener` for `'selectionchange'` in the test and assert `adds - removes <= 1` per live host.
- Same-tick re-insert (k = 0) is the interesting boundary: cleanup must NOT run, listeners must NOT be added again (otherwise the event count is 2).
- Highlighter notification after teardown (install/uninstall `useHighlighter` while detached) must not schedule a frame: count `requestAnimationFrame` calls via a stub. Always `useHighlighter(null)` in `finally`.
- Moving a host between forms is `remove + insert` at DOM level and exercises the same path.

### Oracle

Counters (events, history depth via repeated undo, listener balance, rAF calls); fresh element for the expected "one of each".

### Open questions

See the top-level Open questions and the Investigation Log; the questions here were resolved or merged there.

### Instrumentation status

Missing. Bombadil only drives the demo page.

## From `teardown-leaves-no-live-resources` (Focus 5)

Focus 5 (Resource Boundaries; leaks). Browser (tapout).

### What led here

`ctx.onCleanup` (`src/index.ts:1263-1277`) aborts `listeners`, disconnects
`observer`, `edits.stop()`, `offScriptEdit()`, `tabindexWrites.disconnect()`,
removes the document `selectionchange` listener, unwatches and unsubscribes the
highlighter, cancels rAF. It is registered at the very end of `setup`, so a throw
earlier (between ~:190 and :1263) skips it and leaks everything (C7).

Leak candidates:

- C6: `restyleAll` after teardown re-arms a rAF nothing cancels. The D19
  watcher-snapshot behaviour (`useHighlighter` iterates `[...watchers]`, so an
  unwatched watcher is still called once) can re-subscribe a torn-down host
  (`unsubscribeHighlighter = highlighter.subscribe(restyleAll)` at `:1254`
  after `:1272` nulled it) -> a permanent subscription from a detached host.
- A highlighter `subscribe` that returns a no-op or throws.
- Prism listeners `Set` in `src/prism.ts:68` holds each host's `restyleAll`
  closure (and so the host) until unsubscribed.
- N hosts add N document `selectionchange` listeners; each caret move costs N
  `saveCaret` passes (scalability).
- `wasSetUp` and `earlyProps` are WeakMaps (no leak). `handlers` in
  `script-edit.ts` is a WeakMap but `wrapped` is permanent (documented).
- The same-tick re-insert keeps setup (cleanup is one microtask after removal):
  remove + insert in one task must NOT tear down; remove, await microtasks,
  insert must set up again exactly once.

### Failure scenario / oracle

Wrap `document.addEventListener/removeEventListener`,
`MutationObserver.prototype.observe/disconnect`, `requestAnimationFrame` /
`cancelAnimationFrame`, and use a counting highlighter whose `subscribe`
tracks live subscribers. Generate a schedule of: create host, connect,
remove, await k microtasks, reinsert, highlighter swap (`useHighlighter`),
highlighter notification, edit, value set, `compositionstart`. After the final
removal plus two microtasks:

- live document `selectionchange` listeners attributable to markdown-area == 0
  (relative to the baseline count, since other hosts may be connected),
- live subscribers on every installed highlighter == baseline,
- live MutationObservers from this host == 0,
- no rAF pending that was queued after teardown.

Because `useHighlighter` snapshot semantics are only observable with an
unsubscribing watcher, include a generator step that calls
`useHighlighter` from inside a highlighter `subscribe` callback.

### Open questions

See the top-level Open questions and the Investigation Log; the questions here were resolved or merged there.

### Instrumentation status

Missing. No SDK assertions; no browser test counts listeners (AGENTS.md notes
subscriber counts must be taken relative to hosts left connected by other tests).

## Evaluation refinements (2026-12-15)

Source: `evaluation/synthesis.md`. Applied to the catalog entry.

- Driver: Hegel-browser; the torn-down rAF check is a page violation list entry. Run mode: Antithesis.
- Invariant reworded (implementability F5): per-host listeners are removed by aborting a signal, so they are checked by exactly-one behavior; only `document` `selectionchange`, observers, rAF and subscriptions are counted by wrappers. All three open questions resolved and dropped. C7 moved to the setup-failure gap.

### Investigation Log

#### How many microtasks does microtags need before cleanup runs, and are both callbacks delivered on a move?

- Examined: `node_modules/microtags/dist/index.js` (0.1.8) `connectedCallback` (:186-262), `disconnectedCallback` (:266-275), `connectedMoveCallback`; probe `oq5/p2.ts` (B and B2).
- Found: `disconnectedCallback` does one `queueMicrotask` whose body returns when `this.isConnected || !this._live`, else sets `_live = false` and runs the cleanups. `connectedCallback` returns at once when `_live` is true. So a re-insert in the same task (zero microtask checkpoints) keeps the old setup; after any microtask (one is enough, the cleanup is queued first and runs FIFO) setup is torn down and a new connect runs a fresh setup. Probe: remove, await k = 0, 1, 2, 3 microtasks, re-insert, one `execCommand('insertText')` edit -> exactly 1 `input` event each time and the expected value length, so never two live setups. `appendChild` of an already connected node into another parent fires both callbacks per the DOM spec; the probe showed one `input` event and one `<br>` afterwards. `moveBefore` fires only `connectedMoveCallback`, a no-op.
- Not found: nothing open for the generator; it can draw 0..3 awaited microtasks.
- Conclusion: resolved.

#### Is `restyleAll` after teardown (C6) reachable, and is a pending rAF after teardown harmful?

- Examined: `src/index.ts:1242-1276` (`restyleAll`, cleanup), `src/prism.ts:87` (`for (const listener of [...listeners])`), probe `oq5/p2.ts` (C) and `oq5/p6.ts`.
- Found: teardown runs in a microtask, so it cannot interleave with a synchronous notify loop; the Prism adapter's snapshot loop is synchronous, so the adapter cannot deliver a callback after unsubscribe. A custom highlighter that stores the callback and calls it later can. The probe called a stale callback after teardown: one `requestAnimationFrame` was scheduled, nothing threw. Calling it and re-inserting before the frame, then editing, left the DOM equal to `renderPreview(value)`.
- Conclusion: resolved: reachable only with a highlighter that ignores unsubscribe; harmless in the probe (one stray frame, host kept alive for it). Not a property question.

#### Do the three MutationObservers each get disconnected?

- Examined: `src/index.ts:1263-1275`, `src/patch.ts:28-75`.
- Found: three observers exist (`tabindexWrites` at :61, the attribute `observer` at :1171, and the one inside `watchEdits`), and the cleanup disconnects all three (`tabindexWrites.disconnect()`, `observer.disconnect()`, `edits.stop()` -> `observer.disconnect()`), aborts the listener signal, removes the `selectionchange` listener, unwatches and unsubscribes the highlighter and cancels the pending rAF.
- Conclusion: resolved. A test can count them by wrapping `MutationObserver` before the host is created.

Checked against `existing-assertions.md`: no Antithesis SDK assertions exist in `src/`; the only related instrumentation is Bombadil's `maxlengthHolds`, `formValueInSync` and `lineEndBreak` in `test/bombadil.ts:119-127`, none of which covers this property. Status stays Missing. Probes for this log ran as throwaway Chromium (Playwright) bundles of `src/index.ts` in the scratchpad `oq5/` folder; none touched `src/` or `test/`.
