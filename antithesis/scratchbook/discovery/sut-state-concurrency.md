# SUT discovery: state management (Focus 2) and concurrency (Focus 3)

Scope: `/Users/nick/code/markdown-area` only. All line numbers are against
commit 1b71452. "Confirmed" means I ran it in Node against `src/`; everything
else is read-from-code and needs a test to confirm. Docs (AGENTS.md, ADRs) were
treated as leads, not facts.

Overall: the component is single-threaded, but nearly all of its risk is
event-loop ordering between a hand-maintained cache (`rendered`), browser-driven
DOM edits, and several one-shot flags. Pure-module state (history, tokenizer,
live-preview) is the best target for Node property tests; per-host closure state
in `src/index.ts` needs a browser runner.

---

## Focus 2: State management and persistence

There is no persistence layer. "Persistence" here means: the host's DOM
(`textContent` is the value, ADR-019), form value via `ElementInternals`, form
state restore, and survival across remove/re-insert.

### 2.1 Inventory of state

Per-host closure state (all in `setup`, `src/index.ts`):

| State | Line | Writers | Readers | Invariant |
|---|---|---|---|---|
| `rendered` (value + Segment[]) | 125 | `applyPreview` 141; `restyleAll` sets null 1243 | `applyPreview` 133, 138 | Describes the DOM children iff every children write goes through `applyPreview` (AGENTS.md). Also: `rendered.value` is what `retokenizeBlocks` treats as the old text. |
| `lastHostText` | 117 | commitInput 671/694, applyListEdit 786, executeFormat 896, setRangeText 384, value setter 464, reset 1204, restore 1228, applyHistoryEntry 197, compositionend 557 | `commitInput` -> `limitEdit` prev text 659 | Equals `textContent` at the end of every handler. Used as "prev" for maxlength diff. |
| `valueAtFocus` | 116 | focus 1123, value setter 466, reset 1206 | blur 1127 | Drives `change`. NOT updated by `restore` (1221-1238), undo/redo, list/format edits (correct for those). |
| `lastSelection` | 178 | `rememberSelection` 181 (selectionchange on the whole document, beforeinput 568, after edits) | `input` listener 601 -> `before` for history | Selection before the next typed edit. Only refreshed when selection is inside the host (`saveCaret` returns null otherwise, `?? lastSelection` keeps the stale value). Not refreshed by value setter / reset / restore. |
| `dispatching` | 119 | set true/false around every re-dispatched `input` | input listener 592 | True only synchronously around `dispatchEvent`. Not in try/finally (see 3.7). |
| `scriptEditing`, `scriptChanged` | 585-586 | script-edit handler 616-624 | input listener 594 | `scriptEditing` is in try/finally; `scriptChanged` reset at start of each handler call only. |
| `composing` | 120 | compositionstart/end 551-559 | scheduleRestyle 213, commitInput 655, keydown 928, script handler 612 | True exactly between compositionstart and compositionend. NO other reset path (see 3.4). |
| `pendingRestyle`, `rafId` | 121-122 | scheduleRestyle 212-221, cleanup 1274 | scheduleRestyle | `pendingRestyle` true iff a rAF is queued. Cleared in callback and in cleanup. |
| `ownTabindex` | 57 | add/removeOwnTabindex, tabindexWrites observer, takePageWrites | updateEditable path | True iff the current `tabindex` attribute was written by this element. |
| `isDisabled` | 50 | form `disabled` callback 1218 | keydown guards, updateEditable | Mirrors form-disabled state. Resets to false on every setup (see 2.4). |
| `_customError` | 234 | `setCustomValidity` 543 | updateValidity | Lost on re-setup (2.4). |
| `_defaultValue` | 118 | defaultValue setter 483, setup | reset 1204, `wasSetUp` closure 1267 | Survives teardown only through the `wasSetUp` WeakMap closure. |
| `history` (UndoHistory) | 169 | commitInput, applyListEdit, executeFormat push; undo/redo/clear | applyHistoryEntry | See 2.2. |
| `edits` (watchEdits) | 126 | MutationObserver on host subtree | applyPreview `touched` 137/`forget` 140, commitInput `quietly` 655 | Between renders it holds every mutation the browser/page made, so patchHost can repair them. |

Module-global state:

| State | File:line | Notes |
|---|---|---|
| `currentHighlighter`, `watchers` | `src/live-preview.ts:25-26` | One highlighter per page/process. `useHighlighter` snapshots watchers (`[...watchers]` line 34). |
| `handlers` WeakMap, `wrapped` | `src/script-edit.ts:10-11` | `Document.prototype.execCommand` is replaced once and never restored. Handler selection is by `document.activeElement` only. |
| `earlyProps`, `wasSetUp` WeakMaps | `src/index.ts:28, 33` | Pre-setup props and "has been set up before" marker. |
| `UndoHistory.groupTimeout` | `src/history.ts:46` | Static, mutable, shared by all hosts. Time source is `Date.now()` (line 59) -- not monotonic. |
| Prism `status`, `loads`, `listeners` | `src/prism.ts:67-72` | Per `prism()` instance; `Prism.languages` and `globalThis.Prism` are process-global (lines 26-30). |

### 2.2 `UndoHistory` (pure, Node-testable) -- `src/history.ts`

State: `stack`, `cursor`, `lastPushTime`, `lastInputKind`. API: `push`,
`undo`, `redo`, `clear`, `current`.

Intended invariants (from comments and AGENTS.md):

1. `stack.length >= 1`, `0 <= cursor < stack.length` at all times.
2. After `push` of an entry, `current().value === entry.value`.
3. `undo()` moves cursor back one and returns that entry's value with the
   `before` selection of that entry (if any); `redo()` returns the entry as
   recorded. `undo` then `redo` returns to the same value.
4. A new `push` after `undo` truncates redo entries (`commitNew` 124-129,
   `stack.length = cursor + 1`).
5. Typing groups only when: last kind was typing, caret not moved, within
   `groupTimeout`, no boundary char inserted, and the edit is not "bulk".
6. `undo`/`redo` end the typing group.

Findings (all against the current code):

- CONFIRMED: `push` does not reject a no-op edit. Pushing an entry whose value
  equals the current value with kind `'other'` creates a new undo step. The
  `commitInput` limited path guards this (index.ts:675) but the normal path
  (699-704), `applyListEdit` (795), and `executeFormat` (906) do not. Property:
  "every undo step changes the value" fails. In a browser the trigger would be
  an `input` event that does not change text, or a format/list edit that
  returns the same value. I could only produce it by calling `push` directly.
- CONFIRMED: `UndoHistory` aliases caller objects. The constructor stores the
  caller's `initial` object; `commitNew` then mutates it (`this.stack[cursor].before = before`,
  line 125), so the object passed to the constructor gains a `before` field.
  `redo()` returns the internal stack entry itself (line 98), so a caller who
  mutates the result corrupts history (I set `.value = 'HACK'` and
  `current().value` changed). Today only `index.ts` calls these and it does not
  mutate results, so this is latent; but a property test comparing against an
  immutable model will see it.
- `redo()` returns a `StackEntry` that includes the `before` field while
  `undo()` returns a fresh object without it. Inconsistent return shape.
- Unbounded growth: no cap on `stack`. Long typing sessions with word
  boundaries or `groupTimeout` splits grow it without limit (memory, not
  correctness).
- `crossesBoundary` and `detectCaretMove` locate inserted text by
  `prev.selStart` (the post-edit caret of the previous entry). That is only
  right if the browser's insertion happened at the remembered caret; after
  `undo`, the real caret is `before` (restored) but `current().selStart` is the
  post-edit caret of the entry landed on. The next push is forced to a new
  step anyway (`lastInputKind = 'other'`), so no wrong grouping, but this is
  the shape of mismatch to test: grouping decisions made with `before`
  omitted (the no-`before` path, `detectCaretMove`) versus with `before`.
- Time dependence: grouping uses `Date.now()`. Property tests must inject a
  clock (stub `Date.now`) or set `groupTimeout` to 0 / Infinity. Wall-clock
  jumps backwards (`elapsed < 0`) group forever, because `elapsed <
  groupTimeout` is true for negative elapsed. This is a real, if rare, hole
  (NTP step, manual clock change).
- `shouldGroup && this.cursor > 0`: the first edit after construction/`clear`
  at cursor 0 always starts a new entry even when it should group; fine, but
  it means "N typed chars = 1 undo step" is really "first char is its own
  step only when cursor was 0".

Model-based property for Node: keep a reference `values[]` and `index` under a
stub clock; drive random ops `push(typing|other, with/without before)`, `undo`,
`redo`, `clear`; assert invariants 1-4 and that `undo^k` then `redo^k` is the
identity on values.

### 2.3 Render cache: `rendered`, `patchHost`, `watchEdits`

Contract: `rendered` (value + segments) describes the DOM as long as only
`applyPreview` writes children (AGENTS.md, patch.ts header). The browser
violates this on every keystroke, which is why `watchEdits` exists. The safety
net is `touchedSpan` in `src/patch.ts:84-133`.

Ordering hazards (each is a candidate property: after any interleaving,
`serializeNodes(host.childNodes) === renderPreview(host.value)` for values
`renderPreview` preserves):

- Stale sibling references in `touchedSpan`. For a `childList` record whose
  `target === host` with removed nodes, the removed range is located by
  `record.previousSibling`/`nextSibling` (patch.ts:96-100). Those siblings are
  captured at mutation time; if a later record in the same batch removed or
  replaced them, they are no longer children of the host. The final loop
  (patch.ts:119-127) iterates the current `host.childNodes` and only widens the
  span for nodes still present, so a vanished sibling contributes nothing
  and the repair range can be too small. This is a plausible source of "DOM
  differs from `renderPreview` after a multi-step edit" (for example a page
  doing several `insertNode`/`remove` calls in one task, or a browser edit that
  splits then merges nodes). Needs a browser test with scripted DOM
  mutations; unverified.
- `textLength` (patch.ts:158-163) counts every HTML entity as one character,
  `&(#\w+|\w+);` -> one space. That is right for `&amp; &lt; &gt; &quot;`
  (what `escapeHtml` emits). For highlighter output it is only right if the
  highlighter emits entities for BMP characters. A numeric entity for an
  astral code point (`&#128512;`, 2 UTF-16 units) would be counted as 1, which
  skews DOM offsets in `patchHost` and either rewrites a wrong range or
  skips one. Prism's `encode` does not produce such entities, so this is a
  highlighter-contract gap (ADR-019 says text must equal `code`, nothing
  about entity form). Low probability, high blast radius; testable in Node by
  feeding `textLength` a crafted segment (it is not exported -- `patchHost`
  needs a DOM, so test it in the browser suite).
- `patchHost` skips the write when the cloned DOM range serializes the same as
  the parsed markup (patch.ts:232-238) and `applyPreview` then sets
  `rendered = next` regardless. If `touched` under-reports, `rendered` claims
  the DOM matches while it does not. `rendered` is then wrong until the next
  full render (`restyleAll` or a first render). No self-healing path exists.
- `edits.stop()` (cleanup 1268, patch.ts:73-76) disconnects the observer.
  After teardown, the host still has the old `value`/`defaultValue`/
  `setRangeText`/... own properties (2.5), and those still call `applyPreview`,
  which now computes `touched` from an empty record list. Browser edits made
  to a detached/torn-down host are invisible to patching. Re-setup resets
  `rendered` (new closure), so the exposure window is "after removal, before
  re-insertion".
- `quietly` (patch.ts:62-68) discards the mutation records of its own write by
  `observer.takeRecords()`, then restores `pending = records`. Safe because it
  is synchronous; but `commitInput` only wraps `keepLineEnd`. Any other
  synchronous DOM write made by the browser before `commitInput` runs is a
  normal edit and is recorded. Fine.
- `pending` grows without bound during IME composition: `scheduleRestyle` does
  nothing while `composing`, so `applyPreview` (the only consumer via
  `touched`/`forget`) is not called until compositionend. For long
  compositions memory grows linearly (small).

Pure-module oracle (already partly tested): `rerenderSegments(prevValue,
prevSegments, value)` must equal `renderSegments(value)`; `retokenizeBlocks`
must equal `tokenizeBlocks`. The existing differential in
`test/live-preview.ts:641+` is seeded and short (AGENTS.md says so). A
Hegel/property version with shrinking and sequences of edits chained through
the cache (value_k -> value_{k+1} -> ...) is the biggest new coverage here:
the existing test appears to do one edit from a fresh render; the real cache
chains `rerenderSegments` on its own previous output for hundreds of edits,
so a drift of one block compounds.

### 2.4 Lifecycle: setup, teardown, re-insertion

Teardown (`ctx.onCleanup`, index.ts:1263-1277) aborts listeners, disconnects
observers, saves `wasSetUp`, removes the script handler, unsubscribes from the
highlighter, cancels rAF. Re-insertion runs `setup` again on the same element.

State lost or mishandled on re-setup:

- History is dropped (new `UndoHistory`, line 169) -- a move of a host in the
  DOM that crosses a microtask boundary loses undo. Probably acceptable, but
  it is a state-loss path.
- `_customError` (234) and `isDisabled` (50) reset. `disabled` is re-sent by
  the form callback on connect, but `setCustomValidity` messages are silently
  dropped, and `internals` validity persists from the old setup until the next
  `updateValidity` runs (setup calls it at 297, which clears the custom
  error). So a custom error set before a DOM move disappears.
- Tabindex leak: the first setup for a readonly host adds `tabindex="0"` and
  marks `ownTabindex = true`. After teardown + re-setup, `ownTabindex` is
  false and `host.hasAttribute('tabindex')` is true, so `addOwnTabindex`
  (line 77) treats the leftover as the author's. If `readonly` is later
  removed, `removeOwnTabindex` does nothing and the host keeps `tabindex="0"`
  forever. Only reachable via remove, wait a microtask, re-insert, then toggle
  readonly. Browser test.
- Stale `contenteditable`: setup sets `contenteditable="plaintext-only"` only in
  the not-readonly branch (92-99); the readonly branch does not remove a
  `contenteditable` left by a previous setup (e.g. a host that was editable,
  was removed, gained `readonly`, then was re-inserted before any observer
  could run). The host would be both readonly and editable until the next
  `readonly` mutation. Needs a browser test.
- `initial` after re-insertion is `host.textContent` (line 114) and
  `extractDefault` (105) runs against rendered markup. If the old setup left a
  `<br>` or the page appended elements while detached, text is read verbatim;
  a `<textarea>` the page added while detached is extracted and removed. Edge.
- `value` getter chain: setup defines own `value` property; after teardown that
  own property remains and keeps closing over the old setup. The prototype
  accessor and `earlyProps` are not consulted again. Writes to `host.value`
  while detached use old `rendered`, `edits` (stopped), `history` and
  `internals` -- all still functional but unobserved.

Form state:

- `syncFormValue` (223) reads the `name` attribute at call time, and the
  attribute observer (1171-1200) does NOT observe `name` (the attributeFilter
  has `readonly`, `required`, `minlength`, `maxlength`, `placeholder`). So
  `host.setAttribute('name', 'x')` (or a framework adding `name` after connect)
  leaves `internals.setFormValue(null)` in place until the next edit or the
  `name` property setter (494-497) runs. Likewise removing `name`. Property:
  "after any attribute change, `FormData` for the host equals `[textContent]`
  iff named". Bombadil's `formValueInSync` (test/bombadil.ts:123) would catch
  it only if the page changes `name` dynamically, which the demo may not.
- `restore` (1221-1238) does not update `valueAtFocus` or fire anything; a
  focused host restored mid-session fires `change` on blur. `reset` and the
  value setter set `valueAtFocus`; inconsistency. Low value.
- `restore` ignores non-string state (FormData). That is intentional per
  comment, but also means `restore(null)` never clears.
- `value` setter normalizes with `normalizeAndTrim` (drops one leading `\n`,
  lines 1448-1450) while `restore` and `setRangeText` do not (documented).
  Property: `host.value = host.value` is idempotent EXCEPT when the value
  starts with `\n` (set via `setRangeText` or `restore`): round-trip changes
  the value. Likely intended (documented as text vs markup), but it is a
  state-roundtrip asymmetry worth a pinned test.
- `lastSelection` is not reset by `value`, `reset`, `restore`. After a
  programmatic replace the next typed edit's `before` may be beyond the new
  text length. `limitEdit` takes `prior.start <= caret` etc. so it is
  defended, but `history.push(before)` stores that offset; undo then
  `restoreCaret`s to it. `findPosition` clamps to the end, so no throw. Wrong
  caret after undo is the visible symptom. Candidate property (browser).

### 2.5 Early props / prototype accessors (index.ts:1289-1315)

- `earlyProps` is keyed by element and consumed by `takeEarlyProps` at setup
  (deleted line 1313). Setting `value` on a never-connected element and then
  connecting it works. Setting it, removing the element before connection, and
  never connecting leaves a WeakMap entry (no leak).
- The prototype `value` getter falls back to `normalizeAndTrim(textContent)`
  (1294), the setup value getter returns raw `textContent`. Differ for a value
  starting with `\n` between "before setup" and "after setup" reads. Minor.
- Early `defaultValue` precedence: `early.defaultValue ?? oldDefault?.() ??
  fromChildren` (108-110). Early `value` wins independently. Property: for
  all early-prop combinations the post-setup `value` equals documented
  precedence. Browser.

### 2.6 Highlighter state (`src/live-preview.ts:25-48`, `src/prism.ts`)

- `rerenderSegments` documents "the render of previousValue with the same
  highlighter" (live-preview.ts:134-137). A highlighter whose `highlight()`
  output depends on mutable state and has no `subscribe` makes the cache
  stale silently. Prism supplies `subscribe`. A third-party highlighter
  without it is a documented limitation (ADR-021) but a property test
  "cache + changing highlighter without notification still equals full render"
  would fail by design -- do not write that as a must-pass.
- `useHighlighter` is process-global. Every connected host and every test
  shares it. Tests that leave hosts connected keep subscriptions alive (AGENTS.md
  warns). Node test property: after `useHighlighter(null)`, `watchers` size
  returns to the pre-test value.
- Prism `settle` (prism.ts:72-86) calls each listener once per newly-ready name.
  A loader shared by N names notifies N times; each notification is
  `restyleAll` -> rAF-coalesced, so harmless but amplified.
- Prism `highlight` can throw (a bad grammar). `renderHighlightedFence` has no
  try/catch (live-preview.ts:257). Inside `applyPreview` the exception
  propagates out of the rAF callback (or out of `value=`), leaves `rendered`
  stale (assignment at 141 never runs) while `patchHost` has not run either,
  so DOM and cache stay consistent (good). But `pendingRestyle` is cleared
  first (216) so there is no stuck flag; the edit's restyle is simply lost
  until the next edit. Consider as a fault if a highlighter throw should be
  contained.

---

## Focus 3: Concurrency model

Single-threaded: all concurrency is event-loop ordering. Sources of
interleaving: user/browser events (`input`, `beforeinput`, `keydown`,
composition events, `selectionchange`, focus/blur), microtasks (MutationObserver
callbacks, microtags cleanup, Prism load promises), tasks/frames
(`requestAnimationFrame`, loader promises), and form callbacks.

### 3.1 Ordering model (what runs before what)

- `selectionchange` fires on the document, is queued as a task by the browser
  and is coalesced; it runs AFTER the edit that moved the selection and
  possibly after the next `keydown`/`input`. `rememberSelection` is therefore
  a lagging view. The code compensates in `beforeinput` (568) and after each
  own edit (`rememberSelection()` calls 203, 705, 792, 902). Paths that
  change the caret and do not call it: `selectionStart/End` setters (308-336),
  `setSelectionRange` (435), `select` (449), `setRangeText` (all modes), the
  value setter. Each leaves `lastSelection` stale until the next
  `selectionchange`. AGENTS.md says "any new path that commits an edit and
  places the caret must call rememberSelection()" -- the selection setters
  place the caret but do not commit, so they are not strictly in scope; but
  `setRangeText` (338-433) commits an edit (value changes) and places the
  caret and does NOT call `rememberSelection()` or push history. Since it also
  does not push to history, the change is not undoable (history keeps the
  previous value; `undo` then replaces text with the previous entry and
  silently drops the `setRangeText` change plus anything after it). Compare
  with `value =`, which calls `history.clear`. So `setRangeText` is the one
  value-changing public API that neither clears nor pushes history. Candidate
  fault; verify in a browser: `ta.setRangeText('X')`, `Ctrl+Z`.
- MutationObserver callbacks run as microtasks after the script that mutated.
  `watchEdits.pending` is filled in a microtask, but `take()` also calls
  `observer.takeRecords()` synchronously, so no record is lost when
  `applyPreview` runs in the same task as the edit. OK.
- Two observers on the same host (`tabindexWrites` created at 61, `observer`
  at 1171, plus `watchEdits`): per spec, callbacks are invoked in creation
  order, so `tabindexWrites` (clears `ownTabindex`) runs before the readonly
  observer. The code also calls `takeRecords()` before decisions, so it does not
  depend on that order. Good, but a property test with interleaved page
  `tabindex`/`readonly` writes is cheap.
- Teardown is one microtask after removal (AGENTS.md). Between removal and
  teardown the host still receives `selectionchange` via the document listener
  and rAF callbacks queued before removal. rAF cannot run before a microtask,
  so safe. The reverse is the interesting direction: see 3.6.

### 3.2 `scheduleRestyle` / rAF batching (index.ts:212-221)

- `pendingRestyle` is the only guard. It is cleared when the callback starts
  (216), BEFORE `applyPreview`. If `applyPreview` throws (highlighter
  exception), the flag is already cleared, so no stuck state. Good.
- The callback reads `host.textContent` at frame time, not at schedule time,
  so it renders the latest text. Good. But it does not consult `composing`. A
  rAF queued by a `commitInput` just before `compositionstart` runs during
  composition and rewrites the DOM under the IME. `scheduleRestyle` checks
  `composing` only when scheduling (213). Fix would be a check in the callback;
  as is it is a candidate fault. Reproducing needs real IME or synthetic
  composition events dispatched between a keystroke and the next frame.
- `composing` also blocks `scheduleRestyle` while true: the render owed for
  those edits is deferred to `compositionend` (558). If `compositionend` never
  arrives (3.4) the host never restyles again.
- The rAF callback does not update `lastHostText`, history, validity or form
  value. It must not (text unchanged). But if the browser mutated text between
  the last `commitInput` and the frame without an `input` event (page script
  setting `host.textContent = ...` directly, or an extension), form value,
  validity and history are stale forever, and `lastHostText` is wrong for the
  next `limitEdit`. AGENTS.md forbids setting `textContent` elsewhere, but
  nothing enforces it for page code. A property: "after any sequence of
  page-level `textContent` writes + frames, `value` and `FormData` agree" would
  fail. Whether this is a bug or user error is a judgement; ADR-019 treats
  `textContent` as the value, so I would call the stale form value a fault.

### 3.3 Re-entrant `input` dispatch and the `dispatching` flag

- Every internal commit sets `dispatching = true`, dispatches a synthetic
  `input`, then sets false (lines 205-209, 682-688, 707-711, 800-804, 912-916).
  Not in try/finally. `dispatchEvent` does not throw to the caller even if
  listeners throw (errors are reported), so the flag is safe against listener
  exceptions. It would not be safe against a listener that synchronously calls
  something that throws out of `dispatchEvent` itself -- not possible in
  browsers. OK.
- Re-entrancy by page listeners: a page `input` listener (bubble phase,
  runs after the component's capture listener) that sets `host.value = x` or
  calls `execCommand`, while `dispatching` is true. The input listener returns
  early on `dispatching` (592) so the nested synthetic events from a
  page-side `value=` are not recursive (value setter does not dispatch). A
  page-side `execCommand('insertText')` inside the listener enters the script
  handler (610) which sees `scriptEditing` false and runs a full edit, which
  triggers `commitInput` -> sets `dispatching = true` ... `= false` on exit,
  so the OUTER `dispatching = false` assignment at 711 is correct only
  because the inner one also ends false. But the nested call clears
  `dispatching` before the outer `dispatchEvent` finishes dispatching to the
  remaining page listeners: later listeners of the outer event run with
  `dispatching === false`, though they only observe the flag via the
  component's own capture listener, which has already run for this event. A
  nested NATIVE `input` (real input event dispatched by browser during the
  listener) is impossible. So low risk. Worth a property that a page `input`
  listener which edits the host (value set, execCommand, setRangeText) leaves
  `FormData`, `history.current().value` and `textContent` mutually
  consistent. The history case is the exposure: the nested edit pushes history
  from inside the outer edit's dispatch, in the order outer push -> nested
  push, which is correct; but `lastHostText` after the outer function
  continues is the nested value, and the outer function does not use it
  again after dispatch (scheduleRestyle only). Fine.
- Script-edit folding: `scriptEditing` true folds all `input` events into
  `scriptChanged` and stops them with `stopImmediatePropagation()` (593). A
  page `beforeinput` listener is unaffected. If `run()` throws, `finally`
  resets `scriptEditing` but NOT `scriptChanged`, and the handler does not
  rebuild or commit; the browser may have already changed text for the first
  lines. Result: DOM changed, no history push, no form sync, no validity update,
  no `input` event. Candidate fault (needs `execCommand` that throws mid-way,
  hard to provoke; mention as low-probability). More realistic: `run()` returns
  `false` (command not applied) with `scriptChanged` false -> returns; fine.
- Shadow-DOM hosts: `wrapExecCommand` selects the handler through
  `this.activeElement` (script-edit.ts:44-46). For a host inside a shadow
  root, `document.activeElement` is the shadow host, not the markdown-area, so
  no handler is found and script edits take the unwrapped path (multi-line
  `insertText` splits into several edits and adds a trailing newline). ADR-003
  says light DOM, so the component itself never has a shadow root, but a
  markdown-area placed inside a page's own shadow root hits this. Verify with a
  browser test; if confirmed it is a fault.
- The local `const edits = command === ...` at index.ts:611 shadows the
  watchEdits `edits` (126) inside the handler. No bug today (the handler does
  not call `edits.*` directly; `applyPreview`/`commitInput` use the outer one),
  but it is a trap for edits to that block.

### 3.4 IME composition (`composing`)

- Set at compositionstart (551), cleared only at compositionend (555). No reset
  on `blur`, host removal, `disabled`/`readonly` toggle, or `value =`. If a
  browser cancels composition without compositionend (host loses focus, element
  removed, `contenteditable` removed by `updateEditable` mid-composition, or
  `disabled` flips), `composing` stays true. Consequences: `scheduleRestyle`
  returns early forever (no live preview), `commitInput` skips `keepLineEnd`
  (ADR-026 line-end invariant), Enter list continuation returns (928),
  script edits are not wrapped (612). AGENTS.md warns about stuck flags in
  general. Candidate fault; needs real-browser confirmation per engine.
  The cleanup (1263-1277) does not reset it either, but setup creates a new
  closure on re-insertion.
- `commitInput` during composition: the maxlength branch (658-692) calls
  `applyPreview(trimmed)` and `restoreCaret` unconditionally, i.e. it rewrites
  the host's children while the IME composition is active, which is the very
  thing `composing` is meant to prevent (`scheduleRestyle` defers; this path
  does not). Candidate fault: `maxlength` + IME at the limit.
- `compositionend` sets `lastHostText = host.textContent` without syncing form
  value / validity / history (555-559). The preceding per-keystroke `input`
  events during composition already did through `commitInput`, so only the final
  state matters; but if an engine fires `compositionend` AFTER the last
  `input` (Safari/Firefox order differs from Chromium) the committed text's
  `input` is processed with `composing === false` and works. If it fires
  BEFORE the last input, same. OK either way. The `lastHostText` assignment
  can hide a maxlength overflow: it makes the next `limitEdit` diff against the
  uncommitted text. Low.
- `keydown` Enter IME guard uses three signals (`isComposing`, `composing`,
  `keyCode === 229`); fine.

### 3.5 `selectionchange` fan-out

- Every host adds a document-level `selectionchange` listener
  (`doc.addEventListener` 190). N hosts means N `saveCaret` calls (each a
  TreeWalker pass for an in-host selection) per selection change. Linear in
  hosts times text length per caret move. Not a correctness issue; a
  scalability one (many areas on a page).
- The listener is added with the same function reference and not tied to
  `signal`, so removal depends on cleanup running (1270). If setup throws after
  line 190 (for example in `applyPreview`'s highlighter, which runs at 156,
  BEFORE the listener at 190, so fine; but `ctx.form`/`watchHighlighter` at
  1202+ run after) and microtags does not call cleanups registered after a
  throw, the listener and observers leak. Not verified: depends on microtags'
  `onCleanup` registration timing (registered at the very end, 1263). Anything
  that throws between line 190 and 1263 skips registration entirely, leaking
  the document listener, three MutationObservers, the script handler and the
  highlighter subscription. Candidate: wrap setup tail in try/finally or
  register cleanup early. A test that makes `internals.setValidity` throw is
  contrived; calling out as a robustness note.

### 3.6 Teardown vs. late callbacks

- `useHighlighter` snapshots `watchers` (live-preview.ts:34), so a watcher
  removed by teardown during the loop is still called. If a host is removed
  synchronously by an earlier watcher or by a highlighter `subscribe` listener
  and its microtask cleanup has already run in a nested flush, the stale
  watcher runs: it calls `unsubscribeHighlighter?.()`, then
  `highlighter.subscribe(restyleAll)` (1254-1255), re-subscribing a torn-down
  host, and `restyleAll` schedules a rAF (rafId set) that nothing cancels. The
  subscription leaks and `applyPreview` later runs on a removed host. Requires
  a nested microtask checkpoint inside `useHighlighter`, so not reachable from
  plain synchronous test code; reachable if a watcher callback awaits nothing but
  a user `subscribe` implementation calls `queueMicrotask`/removes elements.
  Low probability; the pure-module piece (`watchHighlighter` returns an
  unsubscribe that does not stop an already-snapshotted call) can be tested in
  Node: unsubscribe a watcher from inside an earlier watcher and assert it is
  not called. Expected by the type's contract ("stops watching"), actual: still
  called once. CANDIDATE, Node-testable and cheap.
- `restyleAll` (1242-1245) after teardown sets `rendered = null` and schedules
  rAF; `scheduleRestyle` has no "torn down" guard. After cleanup, `rafId` is 0
  and `pendingRestyle` false, so a late call re-arms the rAF. A `disposed` flag
  would close this.
- Prism load promises settle asynchronously (prism.ts:88-103): `settle` runs in
  a promise job and calls listeners; listeners are the live hosts at that
  moment (set snapshot, 83). A host removed in the same turn is unsubscribed
  by its cleanup microtask, ordering between the promise job and the cleanup
  microtask is FIFO by enqueue time; either order is safe because
  `restyleAll` itself is tolerant (see above) except for the re-arm issue.
- `cancelAnimationFrame(rafId)` guarded by `if (rafId)` (1274). `rafId` 0 is
  never a valid id, OK.

### 3.7 Multiple hosts sharing module globals

- `Document.prototype.execCommand` wrapper installed once (script-edit.ts:38-52)
  and never removed; it applies page-wide, including for non-markdown-area
  elements (falls through to `run()`). `handlers` keyed by element so two hosts
  do not interfere. OK. With `wrapped` module-level, two copies of the library
  on one page (two bundles) would each wrap: the second wrapper calls the
  first. Each sees `handlers` of its own copy only; a host from bundle A is
  handled by A's wrapper, and bundle B's wrapper falls through to A's. Works.
- `UndoHistory.groupTimeout` static, shared. Tests mutate it (AGENTS.md:
  20ms) and must restore it; a leaked value changes grouping for all later
  tests. Property tests should save/restore.
- `inFencedCode` (tokenizer.ts:349) uses a private-use character as a probe;
  if the user text itself contains that character, the probe is ambiguous.
  Pure function, easy Node property: `inFencedCode(value, pos)` equals a
  reference computed by lexing with the caret inserted (but with a probe char
  not in `value`). Marginal.
- Highlighter global: with two Prism adapters (`prism()` called twice), only the
  last `useHighlighter` is active. Property: installing B then notifying
  from A's listeners does not restyle (A unsubscribed). Covered by the
  unsubscribe/resubscribe logic at 1252-1259.

### 3.8 Concurrency that does not exist

No Workers, no timers other than rAF, no locks, no network (Prism loaders use
dynamic `import()`). The only async I/O is the Prism grammar import. There is
nothing to partition, delay, or crash; "fault injection" in the Antithesis
sense maps to: event ordering, timing of frames, clock jumps (Date.now in
history), and rejected/slow grammar loads.

---

## Candidate properties (for the catalog, ordered by test cost)

Node, pure modules (cheap, shrinkable):

1. UndoHistory model check: random push/undo/redo/clear sequences with stubbed
   `Date.now`; invariants 2.2 (1-4). Expected to expose: no-op steps, aliasing
   of caller objects, backward clock grouping.
2. `rerenderSegments` chained over 100s of edits equals `renderSegments` at every
   step (cache never drifts). `renderPreview(v)` text content (strip tags,
   unescape) equals `v` for values `renderPreview` preserves (skip reference
   links per AGENTS.md).
3. `retokenizeBlocks(prev, blocksOf(prev), next)` equals `tokenizeBlocks(next)`
   including `head`/`tail` splice consistency, with edit-oriented generators
   (insert/delete/replace at block boundaries and near `]:`, `<a `, setext
   underlines, CR).
4. `useHighlighter` / `watchHighlighter` registry: unsubscribed watchers are
   never called after unsubscribe, even from inside an earlier watcher
   (expected to fail).
5. `renderPreview` with an installed highlighter obeys ADR-019 (text of output
   equals input) for a highlighter that escapes correctly; a highlighter that
   throws does not leave module state set.
6. `tokenize*`/`render*` do not throw (marked throws on a few malformed inputs,
   AGENTS.md) -- property "no uncaught exception for arbitrary strings" will
   likely fail and should be reported as a fault if reproducible.

Browser (need the tapout/Bombadil runner; port 8123):

7. After any interleaving of {typing via `userEdit`, page DOM mutations,
   `value=`, rAF flush, highlighter swap}, `serializeNodes(host) ===
   renderPreview(value)` and last child is `<br>`.
8. `FormData` value is in sync after attribute changes to `name` (expected to
   fail), `required`/`disabled` toggles, and `restore`.
9. `setRangeText` followed by undo (expected to fail per 3.1).
10. IME: maxlength-at-limit composition does not rewrite DOM mid-composition;
    stuck `composing` after blur (both expected to fail in at least one engine).
11. Remove/re-insert round trips: value, defaultValue preserved; no tabindex
    leak; `ownTabindex` semantics.

## Areas examined

`src/history.ts` (all), `src/script-edit.ts` (all), `src/index.ts` (all, with
focus on setup closure, input/composition/keydown/form callbacks, cleanup),
`src/patch.ts` (all), `src/selection.ts` (all), `src/serialize.ts` (all),
`src/prism.ts` (all), `src/live-preview.ts` (highlighter registry,
`rerenderSegments`, `renderBlock`, `renderHighlightedFence`, `escapeHtml`),
`src/tokenizer.ts` (`retokenizeBlocks` and its exports), `test/history.ts` test
names, `test/live-preview.ts` seeded differential (lines 641-724, skimmed),
`antithesis/scratchbook/existing-assertions.md`, AGENTS.md. A Node scratch run
confirmed the two `UndoHistory` findings (no-op steps, aliasing/mutation of the
initial entry).

## Assumptions

- The microtags version behaves as AGENTS.md states: setup runs on each connect,
  `ctx.onCleanup` runs one microtask after disconnect, a function returned from
  `setup` is ignored. I did not read `node_modules/microtags`.
- Chromium is the primary engine (AGENTS.md mentions Chromium behaviours and
  Firefox via `-b firefox`); IME event ordering claims for Safari/Firefox come
  from general knowledge, not from this repo, and are unverified.
- Browser-only hypotheses (3.1 `setRangeText` undo, 3.3 shadow DOM, 3.4 IME,
  2.4 tabindex leak, 2.4 `name` attribute) were NOT run; they are read-from-code.
- `renderPreview` text-preservation exceptions are as AGENTS.md lists (reference
  links, some nested empty list items, CRLF).

## Open questions

1. Is `setRangeText` intended to be non-undoable (and not clear history)? If it
   is a "script edit" like `execCommand`, it should push `'other'`.
2. Is the `name` attribute expected to be reactive? The `name` property setter
   syncs, the attribute path does not.
3. Should `composing` be reset on `blur`/removal/`disabled`? Which engines are
   supported for IME?
4. Is a page writing `host.textContent` directly a supported use? If yes, the
   form value / history / validity are stale until the next input event.
5. Is a host inside a page-owned shadow root a supported configuration (affects
   the `activeElement` lookup in `script-edit.ts`)?
6. Should a highlighter that throws be contained (fall back to plain text)?
7. Is unbounded undo history acceptable, or should a cap be a property?
8. Should the `Date.now()` backward-jump case be treated as a fault or ignored?
