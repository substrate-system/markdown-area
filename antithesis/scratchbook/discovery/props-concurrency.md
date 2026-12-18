# Properties: Focus 2 -- Concurrency

Provenance: Focus 2. Evidence files in `antithesis/scratchbook/properties/`.
No SDK assertions exist in `src/` (existing-assertions.md); every property
below lists the assertion type it maps to and the test surface. The three
Bombadil `always` properties are partial coverage for a slice of some
properties, noted in the evidence files.

### restyle-converges-after-interleaved-edits -- Re-style converges after interleaved edits

| | |
|---|---|
| **Type** | Safety (and liveness of the re-style) |
| **Property** | After any interleaving of edits and awaits followed by quiescence, the host DOM serializes to `renderPreview(value)` and the value equals an external string model. |
| **Invariant** | `Always` at quiescence: `serializeNodes(host children) === renderPreview(value)` and `value === model`. `Always` fits: it must hold at every quiet point, not eventually-once. |
| **Antithesis Angle** | Explores edits landing between a queued rAF and its run, sync `applyPreview` paths (`value=`, undo, `setRangeText`) racing the frame, and MutationObserver `touched` under-reporting (C4). |
| **Why It Matters** | A skipped patch leaves the DOM different from the value with no self-healing; the incremental cache then drifts and later edits corrupt text. |

**Open Questions:**

- Is `serializeNodes` guaranteed equal to `renderPreview` after a frame for all preserved values, or does the oracle need normalization?
- Does the maxlength branch's missing `scheduleRestyle` leave a partial patch unrepaired?

Confidence: medium. Test surface: browser element. Generator: ops {type via `userEdit`, script insert, `value=`, `setRangeText`, undo, redo, setSel} with awaits {none, microtask, setTimeout(0), rAF} between ops, 2-12 steps; values from line-structured markdown excluding D1/D2/reference-link classes; no highlighter. Oracle: string model for value; `serializeNodes(contentNodes(el))` vs `renderPreview(model)` after a double rAF.

### form-state-synchronous-before-restyle -- Derived state agrees with value before the re-style

| | |
|---|---|
| **Type** | Safety |
| **Property** | Immediately after every operation (no await), and after a frame, form value, validity, `input` event count and value match a `<textarea>` twin, on every write path. |
| **Invariant** | `Always` after each op: `FormData.getAll(name)`, `validity.valueMissing/tooShort/tooLong`, event counts equal the twin's. `Always` because it is a per-state safety invariant. |
| **Antithesis Angle** | State is synchronous while styling lags a frame; ops interleave `value=`, undo, `setAttribute('name'|'required'|'maxlength')` between edits and frames. |
| **Why It Matters** | Stale FormData or validity means wrong submission (D7 undo validity, D8-D10, C20). |

**Open Questions:**

- Is `setRangeText` meant to push or clear history? Decides whether it is in the alphabet.
- Is `name` meant to be reactive?

Confidence: high. Test surface: browser element plus a twin `<textarea>` in a form. Generator: ops {type, script insert, undo, redo, `value=`, `setRangeText`, set/remove `name`/`required`/`minlength`/`maxlength`, reset, setSel} with awaits none/microtask/rAF. Oracle: same-page textarea twin; filter documented divergences (6c).

### selection-lag-undo-caret-restore -- Undo restores the pre-edit selection despite queued selectionchange

| | |
|---|---|
| **Type** | Safety |
| **Property** | Undo restores the selection held before the edit and redo restores the post-edit caret, whether or not the queued `selectionchange` ran before the next edit. |
| **Invariant** | `Always` after each undo/redo: `(value, selectionStart, selectionEnd)` equals the model's recorded entry. `Always`: per-operation invariant. |
| **Antithesis Angle** | Varies the await between a caret move and the next edit (none, task, rAF) and the edit channel (real typing vs execCommand), exploring the `rememberSelection` race. |
| **Why It Matters** | Wrong undo caret is a recurring fix cluster (c9654be, d799734, c700e86, 7b10522); paths that place a caret without `rememberSelection` regress it. |

**Open Questions:**

- Should undo caret after `value=`, reset, restore be 0,0 or clamped previous? (C11)
- Is `before` kept for the first edit of a typing group only?

Confidence: medium. Test surface: `UndoHistory` in Node (model-based) then the element. Generator: ops {setSel(a,b), type, script, format B/I/U, undo, redo} with the await after setSel in {none, task, rAF}. Oracle: pure model of value, selection, undo and redo stacks; no-wait failures reported for the execCommand channel only as the documented limit.

### reentrant-page-input-listener-edits -- Page `input` listeners that edit leave state consistent

| | |
|---|---|
| **Type** | Safety |
| **Property** | An edit made by a page `input` listener (execCommand, `value=`, `setRangeText`) leaves value, FormData, history and DOM consistent, matching a `<textarea>` with the same listener. |
| **Invariant** | `Always` after each outer op: `FormData.get(name) === value`, value equals the twin, one undo step per user edit. `Always`: per-state invariant. |
| **Antithesis Angle** | Interleaves a listener edit inside the re-dispatched `input` while `dispatching` is true, exercising the early return that skips folding and committing (D11). |
| **Why It Matters** | Confirmed: value `'a—'` with FormData `'a--'` and undo to `'a-'`. Pages that autocorrect text hit it. |

**Open Questions:**

- Is a page listener that edits the host a supported use?
- Which re-dispatch paths (undo, list Enter, format) must be re-entrancy safe?

Confidence: high. Test surface: browser element. Generator: idempotent listener choices {none, replace `--` with em dash via execCommand, `value=` transform, `setRangeText`, throw once}; outer ops {type, script insert, undo, redo, Enter in list, Ctrl+B}; awaits none/rAF. Oracle: textarea twin with the same listener and `FormData` vs `value` equality.

### composition-defers-restyle-and-recovers -- No DOM rewrite under composition, and recovery after it

| | |
|---|---|
| **Type** | Safety and liveness |
| **Property** | While composing, no render rewrites host children other than the browser's own composition node, and after composition ends (or is aborted) the DOM converges and Enter/shortcuts work. |
| **Invariant** | `Always(not composing)` at the rAF body entry and `Always` on a children-write recorder between compStart/compEnd; `Sometimes(composing false and DOM equals render)` after abort ops for recovery. |
| **Antithesis Angle** | Queues a frame before `compositionstart`, adds maxlength overshoot during composition, and aborts via blur/disable/remove without `compositionend`. |
| **Why It Matters** | A rewrite under an IME breaks input for CJK users; a stuck `composing` disables restyle, line-end restore and list Enter (C1, C2). |

**Open Questions:**

- Does each engine always deliver `compositionend` on cancel, blur, or disable?
- Is one undo step per composition update (C3) intended?

Confidence: low-medium. Test surface: browser element with synthetic composition events (not a real IME). Generator: ops {type, compStart, compUpdate, compEnd, blur, disable, remove/insert} with rAF awaits between. Oracle: MutationObserver recorder over host children during composition; final `serializeNodes === renderPreview` and a list-Enter probe after the sequence.

### multi-host-selection-and-focus-isolation -- Ops on one host do not disturb another

| | |
|---|---|
| **Type** | Safety |
| **Property** | An operation on host B never changes host A's value, selection or focus, matching two `<textarea>` twins. |
| **Invariant** | `Always` after each op: for every non-target host, `(value, selectionStart, selectionEnd)` and `document.activeElement` equal the twins'. |
| **Antithesis Angle** | The document selection and `activeElement` are shared mutable globals; N `selectionchange` listeners and one global execCommand wrapper interleave. |
| **Why It Matters** | Confirmed D12: `B.setSelectionRange` zeroes A's selection and steals focus, so the next keystroke goes to B. |

**Open Questions:**

- Is focus theft from `setSelectionRange` intended?
- Should `selectionStart` on an unfocused host be remembered per host?

Confidence: high. Test surface: browser, 2-3 hosts plus twin textareas. Generator: pick host, then {focus, setSel, type, script, `setRangeText` with/without offsets, undo, `value=`, remove/insert} with awaits none/task/rAF. Oracle: textarea twin set.

### teardown-reinsert-microtask-race -- One live setup across remove and re-insert

| | |
|---|---|
| **Type** | Safety |
| **Property** | Across remove, re-insert and awaits, a host has exactly one live setup (one `input` event and one history step per edit), no host-owned rAF or document listener outlives final removal, and value and default survive. |
| **Invariant** | `Always` on counters after each op; `Unreachable` for a host rAF scheduled after teardown. Counters are exact, so `Always`. |
| **Antithesis Angle** | Varies microtask count between remove and insert and puts rAFs, highlighter notifications and Prism loads in flight across the teardown microtask. |
| **Why It Matters** | Doubled listeners duplicate undo steps and events; a re-armed rAF rewrites a detached host (C6); tabindex or custom error can leak (C5). |

**Open Questions:**

- How many microtasks does microtags need before cleanup runs?
- Is `restyleAll` after teardown reachable in practice (C6)?

Confidence: medium. Test surface: browser element with wrapped `requestAnimationFrame` and document `addEventListener` counters. Generator: ops {type, remove, insert same/other parent, await 0/1/2 microtasks, rAF, setTimeout, `useHighlighter`, readonly}. Oracle: counters plus string model for value; undo-after-reinsert excluded (followup 02).

### highlighter-watcher-unsubscribe-during-notify -- Unsubscribed watchers are not called

| | |
|---|---|
| **Type** | Safety |
| **Property** | A watcher whose unsubscribe function has returned is never called afterward, including by a `useHighlighter` call already in flight. |
| **Invariant** | `Always` per watcher call: the watcher is in the live set at invocation. `Always`: per-call safety. |
| **Antithesis Angle** | Watchers that unsubscribe or re-subscribe others from inside their own callback, against the `[...watchers]` snapshot. |
| **Why It Matters** | Confirmed D19: watcher B still called once after A unsubscribes it; in the element a torn-down host could re-subscribe and re-arm a rAF. |

**Open Questions:**

- Is "called once after unsubscribe" acceptable snapshot semantics or a defect?
- Should a throwing watcher stop later notifications?

Confidence: high. Test surface: Node, pure (`live-preview.ts`). Generator: `hegel.stateful.run` rules watch(body), unwatch, use(h), useNull, with watcher bodies {noop, unsubscribe another, subscribe another}. Oracle: model `Set` of live watchers; `useHighlighter(null)` cleanup.

### highlighter-notify-during-pending-edits -- Highlighter notifications racing edits change nothing but styling

| | |
|---|---|
| **Type** | Safety and liveness |
| **Property** | Installing or notifying a highlighter while edits and a frame are pending changes no value, history, validity or events, and the DOM converges to the render under the installed highlighter. |
| **Invariant** | `Always`: history length, `input` count and value unchanged across `use`/`notify`; `Always` at quiescence `textContent === model`. |
| **Antithesis Angle** | Notify between `input` and its frame, between `value=` and its frame, and during removal; `rendered = null` forces a full render over stale `touched` records. |
| **Why It Matters** | A stale cache or mis-snapped patch range after a grammar loads would corrupt a document silently; async Prism loads make this ordering real. |

**Open Questions:**

- Is string comparison of highlighted blocks feasible given unescaped `>` and `"`? If not, the oracle weakens to textContent plus counters.
- Should a throwing highlighter be in scope (D5)?

Confidence: medium. Test surface: browser element with a controllable conforming highlighter. Generator: ops {type, `value=`, undo, `useHighlighter(h|h2|null)`, `notify()`} with awaits microtask/rAF. Oracle: string model, history/event counters, and `serializeNodes` equality for non-highlighted blocks.

### history-clock-grouping-model -- UndoHistory matches a model under adversarial clocks

| | |
|---|---|
| **Type** | Safety |
| **Property** | `UndoHistory` equals a reference model under arbitrary push/undo/redo/clear with a stubbed `Date.now()` that may step back or stay equal, and returned entries are not aliases of internal state. |
| **Invariant** | `Always` after each op: cursor bounds, `current().value`, undo^k/redo^k identity, redo truncation on push, `clear` then `undo() === null`, non-aliasing. |
| **Antithesis Angle** | Clock jumps (backward, large forward) and equal timestamps against the idle-break grouping rule. |
| **Why It Matters** | D6 no-op steps and aliasing are confirmed; a backward clock groups typing forever (C12); history is a dense bug cluster. |

**Open Questions:**

- Should a push equal to the current value create a step?
- Should a backward clock break the group?

Confidence: high. Test surface: Node, pure (`history.ts`). Generator: `hegel.stateful.run` rules push(kind, value, before?), undo, redo, clear, advanceClock(delta in {0, small, > timeout, negative}). Oracle: reference model with the G-H-6 grouping rule; save and restore `UndoHistory.groupTimeout` and `Date.now`.

## Cross-property assumptions

- Browser properties run under tapout and must use unique host ids, `el.remove()`, restore `groupTimeout` and `useHighlighter(null)`, and stay inside the roughly 4 second budget.
- The oracle values exclude known text-preservation classes (D1, D2, reference links).
