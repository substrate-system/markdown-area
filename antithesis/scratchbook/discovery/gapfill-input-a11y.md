# Gap-fill: input events, undo coalescing, gating, aria, adoption

Gaps 7, 8, 11, 12 and 13 from evaluation/synthesis.md. Evidence files are
under properties/. Probes ran in headless Chromium against the working
tree of src/.

### composition-one-undo-step-per-commit -- One composition is one undo step

| | |
|---|---|
| **Type** | Safety |
| **Property** | After a composition (start, any number of `insertCompositionText` updates, end), the number of undo presses needed to return to the pre-composition value is one, no history entry holds a partial composition string, and each `input` the browser sent is re-dispatched exactly once. |
| **Invariant** | `Always` after `compositionend` plus two frames: `history` has gained exactly one entry for the composition and the intermediate strings are not reachable by undo. `Always` because every composed word is affected. Needs the owner's answer on C3 before it is asserted as a failure. |
| **Antithesis Angle** | Composition length and update count; typing before and after a composition (grouping across it); committed candidate differing from the composed text (`teh` committed as `the`); `maxlength` overshoot mid-composition; cancel by blur. |
| **Why It Matters** | Android keyboards compose every word (ticket 10), so undo goes one letter at a time. Probe: five updates gave 5 `input` events and 5 undo steps (`brown`, `brow`, `bro`, `br`, `b`, empty). Textarea parity holds for the `input` count, not for undo. |
| **Priority** | P1 |
| **Provenance** | Gap-fill: gap 7 (C3, ticket 10) |
| **Hegel test** | Browser; synthetic `compositionstart`, text set plus `input` with `inputType: 'insertCompositionText'`, `compositionend`; ops: type, compose(word, updates), commit candidate, blur, frames; undo through `beforeinput historyUndo`; model: one step per composition. Where a driver exists, repeat with CDP `Input.imeSetComposition`. |
| **Driver** | Hegel-browser; CDP IME form is a Playwright Chromium script. |
| **Run mode** | CI (synthetic) + Antithesis. |

**Open Questions:**

- Is one undo step per committed composition intended, and should typing before it merge with it? `(needs human input)`
- Is one `input` per update intended (a textarea fires one per update)? `(partial: yes by ticket 10, no owner confirmation)`

### native-undo-events-coalesce-per-task -- N historyUndo events in one task undo one step

| | |
|---|---|
| **Type** | Safety |
| **Property** | `historyUndo` (and `historyRedo`) `beforeinput` events delivered in the same task undo (redo) exactly one step; the same number of events in separate tasks undo that many steps; a single event undoes one step and is cancelled. |
| **Invariant** | `Always`: after k events dispatched in one task the history cursor moved by min(1, steps available); after k events in k tasks it moved by min(k, steps). `Always` because WebKit's native undo delivers the repeats on every use. |
| **Antithesis Angle** | Number of events per task (1 to 9), task boundaries (microtask only versus a timer), interleaved typing, `value` resets (WebKit's own stack keeps overwritten edits), redo after a coalesced undo. |
| **Why It Matters** | Ticket 09: in Playwright WebKit one native undo (iOS shake and three-finger undo) fired 2 to 9 events and emptied the field. Probe in Chromium: three synthetic events in one task took `aa bb cc ` to an empty value (`index.ts:570-580` undoes once per event). A microtask is too short to coalesce (native dispatch checkpoints after each listener). |
| **Priority** | P1 |
| **Provenance** | Gap-fill: gap 8 (ticket 09) |
| **Hegel test** | Browser; ops: type group (wait above `groupTimeout`), dispatch k `historyUndo` events synchronously or across timers, `historyRedo`; pure model of the cursor with coalescing by task. A WebKit run of the same case is the native form. |
| **Driver** | Hegel-browser (synthetic); Playwright WebKit script for the native form. |
| **Run mode** | CI. |

**Open Questions:**

- What is the coalescing rule (same task, same frame, a time window)? `(needs human input)`

### readonly-disabled-block-history-commands -- User command paths do nothing on a readonly or disabled host

| | |
|---|---|
| **Type** | Safety |
| **Property** | On a readonly or disabled host, keydown commands, `beforeinput` of history and edit types, and `execCommand` do not change the value, history or form value and fire no `input`; script writes (`value`, `setRangeText`, reset) still work as on a readonly textarea twin. |
| **Invariant** | `Always` after any user-command op while the host is readonly or disabled. `Always` because a state change under a locked field is a data-integrity issue. |
| **Antithesis Angle** | Toggle readonly or disabled between edits, with history already holding steps; fieldset disable; the delay between the attribute write and the observer (readonly is applied from a MutationObserver microtask); undo, redo, formatting keys, list Enter, synthetic `beforeinput`. |
| **Why It Matters** | The keydown paths are gated, the `beforeinput` history path is not: with two steps typed, setting `readonly` and dispatching `historyUndo` changed `one two` to `one `, fired `input` and updated FormData; `historyRedo` reversed it. Real browsers rarely fire `beforeinput` on a non-editable host, so it is page-script or untested-native reachable; speculative reach, hence P3. |
| **Priority** | P3 |
| **Provenance** | Gap-fill: gap 11 |
| **Hegel test** | Browser; ops: type, set or remove readonly or disabled, keydown (Z, Y, B, I, K, Enter), synthetic `beforeinput` of `historyUndo`, `historyRedo`, `insertText`, `execCommand`, `setRangeText`, `value=`; a textarea twin for script paths; assert state tuple (value, form value, history position, input count) unchanged for user paths. |
| **Driver** | Hegel-browser. |
| **Run mode** | CI. |

**Open Questions:**

- Should the `beforeinput` history handler honor readonly and disabled? `(needs human input)`

### aria-mirrors-and-empty-state-track-attributes -- Accessibility mirrors and :state(empty) follow the attributes and value

| | |
|---|---|
| **Type** | Safety |
| **Property** | After the observer settles, `internals.ariaPlaceholder` equals the `placeholder` attribute or null for empty, `ariaRequired` is `'true'` iff `required`, `ariaReadOnly` is `'true'` iff `readonly`, and `:state(empty)` matches iff the value is empty, under any attribute churn, write path, undo, redo, reset, restore, remove and re-insert and form move. |
| **Invariant** | `Always` after settle (one task). `Always` because assistive technology reads these continuously. |
| **Antithesis Angle** | Attribute writes in the same task, writes while detached, re-insert in the same task, undo or redo to and from empty, reset and restore, list Enter, `maxlength` truncation to empty, `setRangeText`. |
| **Why It Matters** | The placeholder shows by `:state(empty)` and screen readers by the mirrors (G-E-9). Probe found no counterexample over one pass of attribute churn and five write paths, so this is the model check that would catch a regression; `:state(empty)` is missing before Safari 17.4 (the code guards for it). |
| **Priority** | P3 |
| **Provenance** | Gap-fill: gap 12 |
| **Hegel test** | Browser; `hostWithInternals` to read internals; ops: set or remove placeholder, required, readonly (also while detached), value writes, undo, redo, reset, reinsert, form move; pure model, `el.matches(':state(empty)')`. |
| **Driver** | Hegel-browser. |
| **Run mode** | CI. |

**Open Questions:**

- None.

### adopted-host-keeps-working-across-documents -- A host moved to another document stays functional

| | |
|---|---|
| **Type** | Safety |
| **Property** | After a host is moved into a same-origin iframe document, `value` writes round-trip, the selection API round-trips, an edit fires one `input` and one history step, undo restores value and selection, and removal tears down. |
| **Invariant** | `Always` after the move and a settle. `Always` once adoption is supported; until the owner decides, the failing observations are reported, not asserted. |
| **Antithesis Angle** | Move into an iframe and back, Document Picture-in-Picture, move with pending frame and composition state, edits before and after the move. |
| **Why It Matters** | Probe counterexamples: `el.value = 'abcdef'` after adoption is dropped (value reads empty); `setSelectionRange(6, 6)` reads `[0, 0]`; the iframe's `execCommand` is unwrapped (3 to 5 `input` events for a multi-line insert); `selectionchange` is listened on the old document. A cross-realm `instanceof Element` or `Text` in `src/selection.ts` is the suspected cause (unverified). Rare use, so P3. |
| **Priority** | P3 |
| **Provenance** | Gap-fill: gap 13 |
| **Hegel test** | Browser; ops: adopt into iframe or back, value write, selection set, `execCommand` in the owning document, undo, attribute churn, frames; assert round-trips against a model. |
| **Driver** | Hegel-browser. |
| **Run mode** | Antithesis (low). |

**Open Questions:**

- Is moving a host between documents supported? `(needs human input)`
- Is the cause cross-realm `instanceof`? `(partial: the value write fails after adoption; the line-level cause is unconfirmed)`
