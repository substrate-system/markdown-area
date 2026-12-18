# highlighter-seam-multi-host

Focus 7 (Distributed Coordination, single page). Confidence: medium (D19 confirmed by Node probe in sut-analysis; browser effect unverified).

## Code paths
- src/live-preview.ts:25-26 module globals `currentHighlighter`, `watchers`; :32-36 `useHighlighter` iterates `[...watchers]`; :43-49 `watchHighlighter`.
- src/index.ts:1252-1259 each host subscribes to the current highlighter's `subscribe` with `restyleAll`; 1262-1275 cleanup: `unwatchHighlighter()`, `unsubscribeHighlighter`, cancel rAF, `pendingRestyle = false`.

## Failure scenario
- N hosts, then `useHighlighter(h2)` where h2 has `subscribe`: each live host must drop h1's subscription and take h2's. A host that is removed in the same task as the install (microtags cleans up one microtask later) is still in the snapshot, so its watcher runs after removal, calls `restyleAll`, and re-arms rAF on a detached host (sut-analysis D19; stuck rAF re-arm after teardown).
- `useHighlighter(null)` while a Prism load is pending: the old highlighter's listeners still fire later; hosts must not re-style from a notification of an uninstalled highlighter.
- A host appended after install must get highlighting on first render without waiting for a notification.

## Key observations
- Oracle (browser): with an instrumented highlighter (counts `subscribe`/unsubscribe, `highlight` calls), after any sequence of install, uninstall, add host, remove host, notify: subscriber count equals the number of connected hosts, exactly; after `useHighlighter(null)` it is zero; a removed host has no pending rAF effect and its DOM is unchanged by later notifications; every connected host's DOM equals `serializeNodes === renderPreview(value)` for the current highlighter.
- AGENTS.md warns that other tests leave hosts connected: count relative to the baseline.

## Open questions

- Is "called once after unsubscribe" within the `watchHighlighter` contract (D19)? `(needs human input)`

## Instrumentation
Instrumentation status: no Antithesis SDK assertions exist in src/ (existing-assertions.md). test/bombadil.ts does not cover this property (missing). Subscriber count is observable only through a test highlighter, not through SUT state.

## Evaluation refinements (2026-12-15)

Source: `evaluation/synthesis.md`. Applied to the catalog entry.

- Driver: Hegel-browser. Run mode: Antithesis.
- Antithesis-fit F9 proposed P2 -> P1; not applied. The investigation found the browser effect of D19 is a self-healing transient and C6 harmless in probe, so P2 stands. The Prism-loader-settle op goes to the combined machine gap instead.
- Subscriber count read after a microtask.

### Investigation Log

#### Is "called once after unsubscribe" within the watchHighlighter contract?

- Examined: see `highlighter-watcher-unsubscribe-during-notify`; browser probe `oq3/mh.js` (counting highlighter with `subscribe`, 3 hosts).
- Found: browser effect of D19: removing a host and calling `useHighlighter(h2)` in the same task leaves h2 with 3 subscribers (the removed host's watcher re-subscribed), and one microtask later the teardown unsubscribes it: 2 subscribers, equal to the connected hosts. The removed host's DOM was unchanged by a later h2 notification. `useHighlighter(null)` left no subscriber on either highlighter. So the leak self-heals; the transient is observable only before the microtask.
- Not found: owner statement on the contract.
- Conclusion: `(needs human input)`. Oracle change: assert the subscriber count after a microtask, and assert the same-task transient (connected + removed-but-not-torn-down) separately.

#### One notification per host per ready language, or per language?

- Examined: `src/prism.ts` `settle`; Node probe `oq3/n.ts` (two names sharing one loader, two listeners); `restyleAll`/`scheduleRestyle` in `src/index.ts`.
- Found: code notifies each listener once per ready name, with the comment "once per language that became available": shared loader of 2 names gave `[2, 2]` for two listeners. In the element each notification calls `restyleAll`; same-tick calls collapse into one frame through the `pendingRestyle` guard.
- Conclusion: resolved. The count oracle is per listener per ready name; frames are not counted. Question removed.

Probe scripts: `/private/tmp/claude-501/s/109694201414/scratchpad/oq3/` (Chromium via Playwright; harness `run.cjs` + `page.js`).
