# Gap-fill: combined machine, long-run bounds, coverage anchors and SUT-side guards

Provenance: targeted discovery for Gaps 4, 5 and 6 of
`evaluation/synthesis.md`. Sources: the four lens files in `evaluation/`,
`sut-analysis.md`, `deployment-topology.md`, `property-catalog.md`,
`existing-assertions.md`; `src/` at HEAD 6303358 (no `src/` change since
1b71452; the working tree has no uncommitted `src/` edits). One throwaway
Chromium probe (Playwright, bundle of `src/` plus wrappers) in the
scratchpad measured history size, host DOM size and `watchEdits` backlog
over 3000 ops; no repo file outside `antithesis/` was changed.

Eight properties. The new category is "cross-cutting machine and coverage
guards"; per `property-evaluation.md` that warrants a second evaluation
pass (synthesis Open Questions).

| Slug | Gap | Type | Assertion | Priority | Driver | Run mode |
|---|---|---|---|---|---|---|
| combined-machine-consistent | 4 | Safety | Always | P0 | H-browser +Bombadil (model-free half) | Antithesis (short leg in CI) |
| long-run-history-retention-bounded | 5 | Safety | Always | P2 | H-browser | Antithesis |
| long-run-host-resources-bounded | 5 | Safety | Always | P2 | H-browser | Antithesis |
| workload-interleaving-anchors | 6 | Reachability | Sometimes | P1 | H-browser (run-level counts) | Antithesis (counts checked in CI) |
| sut-path-reachability-anchors | 6 | Reachability | Reachable | P2 | +SUT (Node SDK, page table) | Antithesis |
| sut-guard-assertions-node | 6 | Safety | Unreachable | P2 | H-node +SUT (Node SDK; page fallback) | CI-only |
| sut-applypreview-writeback-always | 6 | Safety | Always | P1 | +SUT (page list) +Bombadil | Antithesis |
| sut-page-unreachable-guards | 6 | Safety | Unreachable | P2 | +SUT (page list) +Bombadil | Antithesis |

## Shared: the page channel (implementability F1)

The Antithesis JS SDK is not assumed to emit from a Chromium page (it
needs a native library or an output file; F1, unverified against the SDK
docs). Every page-side assertion in this file therefore has one fallback:

- `Always`/`Unreachable` failures: push `{ message, details }` to
  `window.__violations` and call `console.error('[antithesis] ' +
  message)`.
- `Sometimes`/`Reachable` hits: increment `window.__reached[message]`.
- Readers: the browser Hegel test fails a case on any new violation and
  fails the run on a zero anchor count; Bombadil's `noConsoleErrors` (or an
  `always` extractor on `window.__violations.length === 0`) catches
  violations on the harness page; the Antithesis driver
  reads the console lines tapout forwards and relays each new
  violation and each counter to the Node SDK under the same message, so
  each message becomes a named Antithesis property.
- In Node (`tokenizer.ts`, `live-preview.ts`, `prism.ts` under the Node
  suites or SSR) the same helper calls the SDK directly.

SUT-side entries are suggestions: adding them changes `src/`, which is
the owner's decision.

## Category: Cross-cutting machine

### combined-machine-consistent -- One machine over 1-3 hosts keeps every host consistent after every op

| | |
|---|---|
| **Type** | Safety |
| **Property** | Under any sequence from the union op alphabet (typing and deletes via `userEdit`, wrapped `execCommand` insert and delete, `setRangeText`, `value=`, `defaultValue=`, list Enter, B/I/U/K, undo and redo by keydown and `beforeinput`, caret moves with no, microtask or task waits, focus, blur, `form.reset()`, restore via `formStateRestoreCallback`, `setCustomValidity`, attribute churn on name, required, minlength, maxlength, readonly, disabled, placeholder, tabindex and a fieldset, remove and insert after 0, 1 or 2 microtasks or into another form, highlighter install of null, the test highlighter, the adversarial entity highlighter or a Prism adapter with controllable loaders, notify, load-settle, a throw toggle, composition start, edit, end and abandon, frame, task, microtask and clock tick) on 1-3 hosts, `consistent(el)` holds for every host after every op. |
| **Invariant** | `Always`, one message per check id of `consistent(el)`. Sync (after each op): (1) `el.value === M.value` and well-formed when the model is; (2) `FormData.getAll(name)` is `[el.value]` for a named enabled host in a form, else absent; (3) validity flags equal a recomputation from `M.value`, attributes and custom error, by priority, and `checkValidity()` is true when disabled or readonly; (4) `:state(empty)` iff the value is empty; (5) re-dispatched `input` count equals the model's (exactly one setup); (6) after undo or redo the value is the model's entry (strict mode: exact cursor and, after a task wait, selection); (7) after a user-path edit the length is at most `maxlength` unless already over, and no pair is split; (8) every other host's checks 1-4 are unchanged. Settled (microtask plus one frame, no open composition): (9) last child is the only `<br>`; (10) on a `preserved` value with no or the test highlighter, `serializeNodes(contentNodes(el)) === renderPreview(M.value)`, else the span allowlist; (11) `contenteditable` and own `tabindex` follow the editability model; (12) element `selectionchange` listeners and test highlighter subscribers equal the connected set-up hosts; (13) no element frame ran for a host while its model was composing. Run end: (14) the markup check ran on at least half of the settled checkpoints and every op kind ran. `M` is an independent per-host model driven by the op's own parameters (range, text, attributes), with a textarea-rule maxlength cut; no check reads a private field. `Always` because each check is a per-step invariant of a folded property. |
| **Antithesis Angle** | The crossings no per-property harness reaches: a notification during a pending edit during an undo on a re-inserted host; a maxlength cut and a composition start in one task; `value=` while a frame is queued with `touched` records pending; a Prism load settling across the teardown microtask; attribute writes against the observer microtask. Long sequences (500-5000 ops) under Antithesis instead of 20-50 local cases. Loose mode keeps the real clock so a clock step reaches the grouping code. |
| **Why It Matters** | The catalog's browser properties each own a slice of the op alphabet; the evaluation (AF-F4) found the interesting failures cross them and that no property is an Antithesis entry point. This machine folds the per-step invariants of 13 catalog properties (value chain, form, validity, line end, markup, history, maxlength, editability, isolation, setup counts, composition frames) into one checker. A known-defect mask, one narrow predicate per confirmed defect (D1/D2 gap values, D6, D7, D10, D16, C2, CRLF doubling), downgrades those to reported in the Antithesis leg so the search is not spent rediscovering them. |
| **Priority** | P0 |
| **Provenance** | Gap-fill: Gap 4 (combined stateful machine with a shared `consistent(el)`) |
| **Hegel test** | Browser; `stateful.runAsync` over 1-3 hosts in forms (one inside a fieldset), unique ids and names, `withHost` harness with `finally` restoring `Date.now`, `requestAnimationFrame`, `document.addEventListener`, `MutationObserver`, `attachInternals`, `groupTimeout` and `useHighlighter(null)`; line-structured gap-free values with the per-step `preserved` gate; strict mode (stubbed clock past `groupTimeout`) in CI at 20-50 cases of up to 60 ops; loose mode and 500-5000 ops in the Antithesis leg; violations pushed to `window.__violations` with the check id. |
| **Driver** | Hegel-browser. Bombadil formulation for the model-free checks (2, 3, 4, 9, 10 allowlist, 11) on the harness page; checks 1, 5, 6, 8 need the model and stay in Hegel. Violations relayed to the Node SDK by the driver (page channel above). |
| **Run mode** | Antithesis (entry point); a short strict leg in CI. |

**Open Questions:**

- Which confirmed defects get a mask entry in the Antithesis leg, and how narrow must each predicate be? `(needs human input)`
- Does polling relay of `window.__violations` keep enough timing for Antithesis triage, or is an in-page SDK needed?
- Should a CDP-driven IME be a composition op (depends on Bias B2)? `(needs human input)`

## Category: Long-run accumulation

### long-run-history-retention-bounded -- Undo history retains only reachable entries and is cleared by every clear

| | |
|---|---|
| **Type** | Safety |
| **Property** | Over 500-5000 ops of the combined machine, each host's `UndoHistory` retains exactly the entries undo and redo can reach, holds one entry after every `value=`, reset or restore, grows by at most one entry per value-changing commit, and (once an owner sets a cap) stays within `N` entries and `B` retained characters. |
| **Invariant** | `Always` at checkpoints (every 100 ops and at the end): `stack.length === undoDepth + redoDepth + 1` with the depths walked by public undo and redo keystrokes (then restored) and `stack`/`cursor` read through a wrapper on `UndoHistory.prototype` in the test bundle; `stack.length === 1` right after each clear op; growth per op at most one (strict mode: exactly one per value-changing commit). The cap check is defined but disabled until C21 is answered. Reported: entries per op, retained characters, peak and slope, entries per composition. `Always` because a hidden entry or a missed clear is a leak and an undo onto pre-reset text. |
| **Antithesis Angle** | Length: the leak, if any, is only visible after thousands of ops. Interleavings of clears with undo jumps, composition commits (C3) and re-insert (new history per setup). |
| **Why It Matters** | The stack has no cap and each entry holds the full value (`src/history.ts`). Probe: 3000 ops gave 2969 and 2981 entries with grouping off, about 1 M retained characters at 680-character values; a 200-update synthetic composition added 200 entries (C3). The Node evidence of `history-model-agreement-stateful` (1000 edits on 50 KB retained about 50 MB) is the same mechanism at document scale. No retention beyond reachable entries was found in the code (`push` truncates, `clear` resets), so checks 1-3 are regression guards. |
| **Priority** | P2 |
| **Provenance** | Gap-fill: Gap 5 (long-run accumulation bounds, history) |
| **Hegel test** | Browser; long leg of `combined-machine-consistent` with a prototype wrapper recording `stack.length` and `cursor` per host; checkpoint walk with undo to the bottom and redo back; clear ops followed by an immediate length read. |
| **Driver** | Hegel-browser. |
| **Run mode** | Antithesis. |

**Open Questions:**

- Is an unbounded undo stack acceptable (C21); if not, what cap `N` and byte budget `B`? `(needs human input)`
- Should one composition be one history entry (C3, Gap 7)? `(needs human input)`

### long-run-host-resources-bounded -- Per-host resources depend on connected hosts and the value, never on run length

| | |
|---|---|
| **Type** | Safety |
| **Property** | Over 500-5000 ops on 1-3 hosts, element `selectionchange` listeners, host observers, highlighter subscriptions and queued element frames equal what the connected set-up hosts need, the `execCommand` wrapper is installed once, each host's DOM stays within a bound of a fresh render of its value, and the `watchEdits` backlog is drained whenever no composition is open. |
| **Invariant** | `Always` at checkpoints after a microtask and a frame: listeners equal connected set-up hosts; live host observers equal 3 per host; subscribers equal hosts; outstanding element frames are 0 when no host composes; `Document.prototype.execCommand` identity unchanged; per host, Text nodes `<= 2 * fresh + 2`, element nodes equal to a fresh host's, no empty Text node; records delivered to the host's `watchEdits` observer and not yet taken are 0 for every host with no open composition (an abandonment by blur or disable plus two frames counts as closed). `Always` because each is a resource that must not grow with the number of ops. |
| **Antithesis Angle** | Thousands of remove and re-insert cycles across the teardown microtask, highlighter swaps, long compositions and abandoned ones; drift too slow for short runs. |
| **Why It Matters** | Probe over 3000 ops: DOM excess over a fresh host 0-15 Text nodes and not growing, element counts equal, no empty Text node; the backlog is 0 at every frame outside a composition and reached 181 records after a 200-update composition, drained by the frame after `compositionend`. With C1 (end event dropped, then blur or disable) `composing` never resets and the backlog grows for the life of the setup, so the backlog check is the growth form of `composition-flag-never-stuck`. The `rendered` cache is replaced by a full-value segment list on every write, so it is bounded by construction and covered through DOM size. |
| **Priority** | P2 |
| **Provenance** | Gap-fill: Gap 5 (long-run accumulation bounds, observers and caches) |
| **Hegel test** | Browser; long leg of `combined-machine-consistent` with wrapped `document.addEventListener`/`removeEventListener`, `MutationObserver` (constructor callback, `observe`, `disconnect`, `takeRecords`), `requestAnimationFrame`/`cancelAnimationFrame`, the counting test highlighter, and a fresh-host DOM count per checkpoint. |
| **Driver** | Hegel-browser. |
| **Run mode** | Antithesis. |

**Open Questions:**

- Is a `watchEdits` backlog linear in composition length acceptable, and should it have a cap (C21)? `(needs human input)`
- Is `2 * fresh + 2` Text nodes the right DOM bound? `(partial: excess bounded and non-growing over 3000 ops on two value shapes; not measured with highlighters, list Enter or several hosts)`

## Category: Coverage guards

### workload-interleaving-anchors -- The workload reaches each interleaving the Always checks depend on

| | |
|---|---|
| **Type** | Reachability |
| **Property** | A run of `combined-machine-consistent` reaches each named interleaving at least once: a sync write while a re-style frame is queued; a notification while an edit's re-style is pending; re-insert keeping the old setup and re-insert running a fresh one; undo in the same task as a caret move; a composition started with a markup-changing frame queued; a grammar load settling after its host was removed; a load settle leading to a highlighted re-style; teardown cancelling a queued re-style; re-styles across each full-lex trigger (`]:`, `<a `, empty item); a maxlength cut inside a surrogate pair; a script edit split into several native `input` events; a markup-neutral re-style writing no children; the model entering a renderer-gap value. |
| **Invariant** | `Sometimes(cond)`, one per anchor with its own message (A1-A16 in the evidence file), each condition computed from the machine's model plus wrappers of `requestAnimationFrame`/`cancelAnimationFrame`, `document` `selectionchange` add/remove, a window capture `input` counter, a test-owned `MutationObserver` and test-held Prism loader promises. `Sometimes` because each is a rare semantic state that must occur in a run for the surrounding `Always` checks to be non-vacuous, and none must hold on every op. |
| **Antithesis Angle** | Exploration targets: each anchor is a cell of the interleaving space (frame vs sync write, notify vs pending edit, teardown microtask vs re-insert, `selectionchange` lag vs undo). Under Antithesis they are reported per message through the page counters; whether they also steer exploration depends on the SDK running in the page. |
| **Why It Matters** | The catalog has 49 `Always` and one `Sometimes` anchor (AF-F3, CB-4); several `Always` checks are skipped on filtered steps (`preserved`, maxlength preconditions) and can pass without ever reaching their scenario. These anchors make vacuity a failure. |
| **Priority** | P1 |
| **Provenance** | Gap-fill: Gap 6 (coverage guards, workload side) |
| **Hegel test** | Browser; inside `combined-machine-consistent`; Hegel has no `Sometimes`, so each anchor is a run-level counter that must be non-zero at the end of the CI run, with all counts printed; the full-lex patterns are copies of `isNonLocal`'s. |
| **Driver** | Hegel-browser (run-level counts); page counters `window.__reached` relayed to the Node SDK as `Sometimes` by the driver. |
| **Run mode** | Antithesis (counts also checked in CI). |

**Open Questions:**

- Do relayed counters give Antithesis exploration guidance, or only coverage reporting, when the SDK cannot run in the page?
- What minimum count per anchor should fail a CI run (non-zero is the working rule)?

### sut-path-reachability-anchors -- Internal branches the workload cannot see are reached

| | |
|---|---|
| **Type** | Reachability |
| **Property** | Over a run, each of these `src/` branches executes at least once: `patchHost` skipping an equal write (`src/patch.ts:241-244`); the `retokenizeBlocks` full lex for each `isNonLocal` trigger (`src/tokenizer.ts:149-150`, split three ways); `limitEdit` widening the edit (`src/index.ts:1403-1404`) or shortening the cut (`:1408`) for a surrogate pair; the maxlength rewrite in `commitInput` (`:663`); a script edit folding two or more `input` events (`:624-639`, with a counter next to `scriptChanged` at `:595`); `scheduleRestyle` suppressed by `composing` (`:213`); `restyleAll` entered while a re-style is queued (`:1242-1244`); teardown cancelling a queued frame (`:1274`). |
| **Invariant** | `Reachable`, one per site with its own message: `patchHost skipped a write: range already matched`; `retokenizeBlocks full lex: link reference definition`, `...: open a tag`, `...: empty list item`; `limitEdit widened the edit to keep a surrogate pair`; `limitEdit shortened the kept text to keep a surrogate pair`; `maxlength cut rewrote a user edit`; `script edit folded several input events into one commit`; `re-style suppressed by an open composition`; `highlighter notification coalesced into a queued re-style`; `teardown cancelled a queued re-style`. `Reachable` because each marks only that a branch ran; a condition would be `Sometimes(true)`. |
| **Antithesis Angle** | Exact branch anchors for the cells the workload anchors approximate (A2, A9, A13, A14) and for three with no workload view (the ADR-022 skip, the composition suppression, the maxlength rewrite). |
| **Why It Matters** | Every catalog SUT-side suggestion was an `Always`/`Unreachable`; the reachability set was missing (AF-F3). Each branch was added after a defect (ADR-022, ADR-024 boundary rules, C16, ADR-025, ADR-012). An optional companion metric, the `watchEdits` `pending.length` high-water mark (`src/patch.ts:30-32`), makes `long-run-host-resources-bounded`'s backlog check exact outside compositions. |
| **Priority** | P2 |
| **Provenance** | Gap-fill: Gap 6 (coverage guards, SUT side) |
| **Hegel test** | None of its own; the anchors are read by `combined-machine-consistent` runs (page table) and by the Node suites (tokenizer sites). |
| **Driver** | +SUT-assertion: Node SDK for the tokenizer sites in Node; in the page, the JS SDK is not assumed to emit (F1), so a build-flagged `window.__reached[message]` table read by the Hegel driver and relayed to the Node SDK. Bombadil cannot express `Reachable`. |
| **Run mode** | Antithesis. |

**Open Questions:**

- Will the owner accept build-flagged test instrumentation in `src/`? Without it these anchors do not exist. `(needs human input)`
- Does the Antithesis JS SDK run in a Chromium page (which would make the page table unnecessary)?

## Category: SUT-side guards

### sut-guard-assertions-node -- No lexed block is dropped and the Prism adapter never works on a name it does not own

| | |
|---|---|
| **Type** | Safety |
| **Property** | `lexBlocks` never skips a block whose `raw` it cannot find, the Prism adapter never starts a loader for a name that is not an own key of its `languages` map, and it never marks a name ready without an own Prism grammar. |
| **Invariant** | `Unreachable`, three messages: `lexBlocks: lexed block raw not found in value` at `src/tokenizer.ts:82` (details `from`, `to`, block type, raw length and head); `prism adapter: loader started for a non-own language name` at `src/prism.ts:91`, the top of `startLoad`, guarded by `!Object.hasOwn(languages, lang)`; `prism adapter: name marked ready without an own Prism grammar` at `src/prism.ts:81` in `settle`, guarded by an inherited, not own, `Prism.languages[name]`. `Unreachable` because each is a state that must never occur, with no rate to track. |
| **Antithesis Angle** | None beyond input variety; the value is that the guards fire at the cause on any input any workload produces (Node suites, SSR, and the page through the fallback). |
| **Why It Matters** | C14: a skipped block breaks tiling and text preservation silently, and `trailing-whitespace-keeps-block-tokens` has a probe-confirmed shape. The non-own loader guard is a regression guard (both callers check `Object.hasOwn` at `:112` and `:127`). The ready-without-own-grammar guard names the inherited-name defect `prism-load-failure-recovery` found (`constructor`, `__proto__`) and is expected to fire on its inputs. |
| **Priority** | P2 |
| **Provenance** | Gap-fill: Gap 6 (SUT-side suggestions: `tokenizer.ts:82` block not found, non-own loader call) |
| **Hegel test** | Exercised by the existing Node properties `blocks-tile-value`, `trailing-whitespace-keeps-block-tokens` and `prism-load-failure-recovery` with the reporting helper in throw mode (env flag), so a hit fails the case. |
| **Driver** | Hegel-node +SUT-assertion: the Antithesis JS SDK directly in Node (a no-op outside Antithesis, hence the throw mode in CI); in the page, the F1 fallback (`window.__violations` plus `console.error`). |
| **Run mode** | CI-only. |

**Open Questions:**

- Should the tokenizer guard also fire when a block is found at a later copy of its `raw` (the mis-mapping half of C14)?
- Will the owner accept a reporting helper in `src/` with a build flag that keeps the SDK out of the published bundle? `(needs human input)`

### sut-applypreview-writeback-always -- Every write of the host leaves its text equal to the value rendered

| | |
|---|---|
| **Type** | Safety |
| **Property** | Each call to `applyPreview(value)`, on every one of its eleven call sites (setup, history, frame, `setRangeText`, value setter, script edit, maxlength, list Enter, format, reset, restore), leaves `host.textContent === value`. |
| **Invariant** | `Always(host.textContent === value, "applyPreview: host text equals the value it rendered")` at `src/index.ts:142`, after `keepLineEnd` and `rendered = next`, with details value length, text length, first differing index and the calling path. `Always` because it must hold on every write and the path runs for every host at setup, so `AlwaysOrUnreachable` would be wrong. |
| **Antithesis Angle** | Every workload reaches it, including Bombadil on the demo page; repetition matters because each frame and notification re-applies the renderer, so a gap value fires again on every re-style. |
| **Why It Matters** | ADR-019 makes `textContent` the value, so a write that reads back differently changes the value with no event, form sync, validity or history: D1 (`> > a\n> > b` grows), D2 (`1. *\n`), the wider loss classes of `render-text-preserved`, D16 (astral entity under a highlighter), D14 (NUL). It is the suggested SUT-side companion of `restyle-never-changes-value`, and it sees the cause with the caller named and no model. |
| **Priority** | P1 |
| **Provenance** | Gap-fill: Gap 6 (SUT-side suggestion: `applyPreview` write-back) |
| **Hegel test** | Read by every browser Hegel property and `combined-machine-consistent`: a new `window.__violations` entry fails the case. |
| **Driver** | +SUT-assertion: page only. The JS SDK is not assumed to emit from Chromium (F1); fallback `window.__violations` plus `console.error`, read by Hegel cases, by Bombadil (`noConsoleErrors` or an `always` extractor) and relayed to the Node SDK by the driver. Workload-only approximation: a Bombadil `always` comparing the `renderPreview` text of `el.value` with `el.value` (harness page). |
| **Run mode** | Antithesis. |

**Open Questions:**

- Is a renderer gap a styling loss (then `applyPreview` should fall back to escaped text) or an accepted value change (then the guard needs an exclusion predicate)? `(needs human input)`
- Is a `textContent` read per write acceptable in production, or only behind the instrumentation flag? `(needs human input)`

### sut-page-unreachable-guards -- No frame after teardown and change follows the textarea rule

| | |
|---|---|
| **Type** | Safety |
| **Property** | No re-style is scheduled on a host whose setup was torn down, `change` never fires on blur without a user edit since focus, and it is never missing after a user edit that changed the value since focus. |
| **Invariant** | `Unreachable`, three messages: `re-style scheduled on a torn-down host` at the start of `scheduleRestyle` (`src/index.ts:212-215`), with a `tornDown` flag set first in the cleanup (`:1263`); `change fired with no user edit since focus` inside the blur listener's `if` (`:1126-1131`), with a `userEdited` flag set where a user path commits a changed value (`commitInput`, `applyHistoryEntry`, `applyListEdit`, `executeFormat`) and cleared on focus (`:1122-1124`); `change missed after a user edit changed the value since focus` in the `else` branch of that `if`, using a `textAtFocus` copy that script writes do not reset. `Unreachable` because each is a state that must never be entered. |
| **Antithesis Angle** | Teardown microtask against highlighter notifications and watchers called after unsubscribe (C6, D19); focus, blur, script writes, restore and undo interleaved. |
| **Why It Matters** | C6: a frame armed after teardown is never cancelled and runs `applyPreview` on a detached host (reachable through a highlighter that ignores unsubscribe; harmless in the probe). D9 (`setRangeText` then blur fires `change`) and C20 (restore then blur) violate the textarea rule oq-undo-form confirmed for Chromium; the new divergence (user edit, then script `value='other'`, then blur fires no `change` because the setter resets `valueAtFocus` at `:466`) is the missed case. These are the suggested companions of `teardown-reinsert-microtask-race` and `programmatic-writes-fire-no-events-change-rule`. |
| **Priority** | P2 |
| **Provenance** | Gap-fill: Gap 6 (SUT-side suggestions: rAF on a torn-down host, `change` after a script-only write) |
| **Hegel test** | Read by `teardown-reinsert-microtask-race`, `programmatic-writes-fire-no-events-change-rule` and `combined-machine-consistent` (new `window.__violations` entry fails the case). |
| **Driver** | +SUT-assertion: page only; F1 fallback (`window.__violations` plus `console.error`), read by Hegel cases and Bombadil and relayed to the Node SDK by the driver. |
| **Run mode** | Antithesis. |

**Open Questions:**

- Is textarea parity the intended `change` contract for script writes and restore (D9, C20, the new divergence)? `(needs human input)`
- Should a frame armed after teardown be impossible, or harmless and allowed (then a `Reachable` anchor instead)? `(needs human input)`

## Relationships

- `combined-machine-consistent` folds the per-step invariants of
  `dom-matches-render-after-edits`, `restyle-never-changes-value`,
  `host-dom-only-spans-after-edits`, `form-value-tracks-value-all-paths`,
  `validity-recomputed-on-every-write-path`,
  `element-line-end-br-after-lifecycle`,
  `undo-redo-restores-value-and-selection`,
  `maxlength-never-exceeded-no-split`,
  `element-readonly-disabled-toggle-state-model` (current state),
  `two-hosts-state-isolation` (minus selection),
  `teardown-reinsert-microtask-race` (counts),
  `highlighter-seam-multi-host` (subscribers) and
  `composition-defers-restyle-and-recovers` (frames). Those stay as
  focused CI properties.
- The two long-run properties are legs of the machine.
  `long-run-host-resources-bounded`'s backlog check fails on the same C1
  mechanism as `composition-flag-never-stuck`.
- `workload-interleaving-anchors` guards the machine; A2, A9, A13 and A14
  have exact SUT-side twins in `sut-path-reachability-anchors`.
- The three guard entries are the SUT-side companions of
  `trailing-whitespace-keeps-block-tokens`, `blocks-tile-value`,
  `prism-load-failure-recovery`, `restyle-never-changes-value`,
  `teardown-reinsert-microtask-race` and
  `programmatic-writes-fire-no-events-change-rule`.
