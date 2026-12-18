# combined-machine-consistent

Gap-fill for Gap 4 of `evaluation/synthesis.md` (sources: AF-F4, AF-F9,
the catalog question on `consistent(el)`, `sut-analysis.md` section 8
generator 4). This is the Antithesis entry point for the browser half of
the catalog: one `stateful.runAsync` machine over 1-3 hosts, the union of
the per-property op alphabets, and one shared checker, `consistent(el)`,
run on every host after every op.

## Why one machine

Every browser property in the catalog has its own small op alphabet. The
failures the evaluation expects cross them: a highlighter notification
during a pending edit during an undo on a re-inserted host; a maxlength cut
in the same task as a composition start; a `value=` while a frame is queued
for an edit whose `touched` records are pending. Per-property harnesses
split that space so no single run can reach the crossings, and none of them
runs long enough to reach accumulation failures (Gap 5,
`long-run-history-retention-bounded`, `long-run-host-resources-bounded`).

The per-property tests stay as focused CI tests with narrow oracles; this
machine carries their invariants into long, interleaving-heavy runs.

## Code involved

- `src/index.ts:132-143` `applyPreview` (only writer of host children),
  `:212-221` `scheduleRestyle` (one rAF, suppressed by `composing`),
  `:551-559` composition listeners, `:565-581` `beforeinput` undo/redo,
  `:591-603` capture `input` listener, `:610-641` script edit handler,
  `:648-720` `commitInput`, `:458-475` value setter (clears history),
  `:1203-1238` reset and restore (clear history), `:1242-1259`
  `restyleAll` and highlighter watch, `:1263-1277` teardown,
  `:1368-1415` `limitEdit`.
- `src/patch.ts:28-77` `watchEdits`, `:182-252` `patchHost`.
- `src/history.ts` `UndoHistory` (`groupTimeout`, `Date.now`).
- `src/prism.ts:61-131` adapter (loader promise, `settle`, notify).

## `consistent(el)` -- definition

Each host `h` has an independent model `M[h]`:

- `value`: a string updated per op from the op's own parameters (the
  machine chooses the range and text, so the model never reads the
  element to decide what an edit did).
- `defaultValue`, `attrs` (name, required, minlength, maxlength, readonly,
  disabled, placeholder, author tabindex), `fieldsetDisabled`, `form`
  (which form, if any), `customError`.
- `connected` and `setup` (`fresh` or `kept`: re-insert after 0 microtasks
  keeps the old setup, after 1 or more runs a fresh one; microtags 0.1.8
  tears down after one `queueMicrotask`).
- `history`: an array of values with a cursor (strict mode) or the list of
  committed values since the last clear (loose mode, see below).
- `composing`: true from `compositionstart` to `compositionend` (the
  element's only reset, `index.ts:555`); the model does not reset it on
  blur or disable, so the C1 window stays visible.
- `inputs`: expected re-dispatched `input` events for the op.

The model of each op:

| Op | Model update |
|---|---|
| type (grapheme, `\n` via `insertLineBreak`) via `userEdit` at caret `[s,e)` | `v[0,s) + t + v[e,)`, then the maxlength cut below; 1 `input` if the value changed |
| delete / forward delete via `userEdit` | remove the chosen range (collapsed: one grapheme before or after) |
| script `execCommand('insertText'|'delete')` (wrapped) | the handler rule (ADR-025): `v[0,s) + text + v[e,)` with `text` as given (no CRLF normalization: the known CRLF doubling is masked, see below); 1 `input` |
| `setRangeText(s, i, j, mode)` | textarea rule with `\r\n?` -> `\n`; 0 events |
| `value = x`, `defaultValue = x` | `normalizeAndTrim(x)` (leading `\n` drop is documented); history cleared to one entry; 0 events |
| Enter (synthetic keydown, `cancelable:true`) | list continuation or exit by the `marked` reading of the line, else no change (keydown has no default action) |
| B, I, U, K (synthetic keydown) | wrap or unwrap per the involution rule on wrap-first domains; reported elsewhere on the D17 shapes |
| undo / redo (Ctrl+Z, Ctrl+Y, Ctrl+Shift+Z, `beforeinput historyUndo/historyRedo`) | move the history cursor; value = entry; 1 `input` if an entry moved |
| caret move (`setSelectionRange`) with await none, microtask, task | caret only |
| focus, blur | none to value |
| `form.reset()` | `defaultValue`, history cleared |
| restore (`el.formStateRestoreCallback(state, 'restore')`) | `state`, history cleared |
| `setCustomValidity(m)` | `customError = m` |
| attribute set/remove: name, required, minlength, maxlength, readonly, disabled, placeholder, tabindex; fieldset disabled toggle | attrs |
| remove; insert into the same or another form after 0, 1 or 2 microtasks; `appendChild` move | connected, setup |
| highlighter install: null, the shared test highlighter (`subscribe` plus `notify()`), the adversarial entity highlighter, a Prism adapter whose loader is a controllable promise | highlighter model |
| notify (test highlighter), load-settle (resolve or reject the Prism loader) | none to value |
| highlighter throw toggle | none to value; host-recovers rules apply |
| compositionstart, edit while composing (`userEdit`), compositionend, abandon (drop the end, then blur or disable) | composing |
| frame (await one rAF, original `requestAnimationFrame`), task, microtask, clock tick (stubbed `Date.now` advance) | none |
| foreign write (second pass): insert an element or Text node, set an inner Text node's `data`, remove a span, set `textContent` | the host's new text (adoption, ADR-019); form, validity and history stay at the last commit until the next user edit (masked as `foreign-dom-write-not-reconciled.md` in the Antithesis leg) |
| setup fault (second pass): insert with a throwing `subscribe`, or with a default text nested past the D4 depth | the host is half set up; removal must release what setup registered (masked as `failed-setup-leaks-listeners-and-observers.md`) |

Maxlength cut (user paths only: typing, wrapped `execCommand`, list Enter,
format): the model knows the replaced range `[s,e)` and the inserted text
`t`. With `room = max - (len(v) - (e - s))`, the kept text is
`t.slice(0, max(0, room))`, shortened by one if that splits a surrogate
pair. A script write (`value=`, `setRangeText`, reset, restore) is never
cut (documented: over-long script values report `tooLong`). This is
written from the textarea rule, not from `limitEdit`, which has to infer
the range.

`consistent(el)` returns a list of violations, each with a fixed check id.
Sync checks run immediately after the op's promise settles; settled checks
run after a microtask plus one frame when no host has `M.composing`.

Sync checks:

1. `value`: `el.value === M.value`, and `el.value.isWellFormed()` when
   `M.value` is (folds `dom-matches-render-after-edits` value half,
   `restyle-never-changes-value`, `undo-redo-restores-value-and-selection`
   value half, `render-readback-is-a-projection` element half).
2. `form`: when named, enabled (no `disabled`, no disabled fieldset
   ancestor) and in a form, `new FormData(form).getAll(name)` deep-equals
   `[el.value]`; otherwise the name has no entry (names are unique per
   host). Folds `form-value-tracks-value-all-paths`.
3. `validity`: `el.validity` flags equal `expected(M.value, attrs,
   customError)` with priority customError, valueMissing, tooShort,
   tooLong; `checkValidity()` is true when disabled or readonly. Folds
   `validity-recomputed-on-every-write-path`.
4. `empty`: `el.matches(':state(empty)') === (el.value === '')`. Folds
   the state half of `element-line-end-br-after-lifecycle`.
5. `inputs`: re-dispatched `input` events seen by a bubble listener on
   the form or document during the op equal `M.inputs` (exactly one
   setup: a doubled listener double-commits). Folds the event half of
   `teardown-reinsert-microtask-race` and the `input` half of
   `programmatic-writes-fire-no-events-change-rule` (`change` is not
   checked here; D9 and C20 own it).
6. `history`: after an undo or redo op, the value is the model's entry at
   the new cursor (strict) or an earlier or later committed value (loose);
   in strict mode with a task wait after the last caret move, the
   selection equals the model's `before` (undo) or post-edit caret (redo).
7. `maxlength`: after a user-path op, `el.value.length <= max` unless the
   value before the op was already over (script-set), and no surrogate
   pair is split at the cut. Folds `maxlength-never-exceeded-no-split`.
8. `isolation`: checks 1-4 on every other host hold unchanged (their
   models did not move). Folds `two-hosts-state-isolation` minus the
   selection and focus half (D12 focus theft is an owner question).

Settled checks:

9. `lineEnd`: `el.lastChild` is a `<br>` and
   `el.querySelectorAll('br').length === 1`. Folds
   `element-line-end-br-after-lifecycle`.
10. `markup`: with no highlighter or the test highlighter, and
    `preserved(M.value)`, `serializeNodes(contentNodes(el)) ===
    renderPreview(M.value)`; with Prism or the adversarial highlighter,
    only the allowlist: every element under the host is a `span` whose
    classes are `md-*` (or Prism `token` spans, `title` allowed), plus the
    one `<br>`. Folds `dom-matches-render-after-edits` and
    `host-dom-only-spans-after-edits`.
11. `editable`: `contenteditable="plaintext-only"` iff connected, not
    disabled and not readonly; an own `tabindex="0"` iff readonly, not
    disabled and no author tabindex; an author tabindex is never changed.
    Folds the current-state half of
    `element-readonly-disabled-toggle-state-model`.
12. `setup`: the element's `document` `selectionchange` listeners (wrapped
    add/remove) equal the number of connected set-up hosts, and the test
    highlighter's subscriber count equals it after a microtask. Folds the
    counters of `teardown-reinsert-microtask-race` and
    `highlighter-seam-multi-host`.
13. `composingWrite`: no host frame callback (wrapped
    `requestAnimationFrame`, callbacks scheduled from inside the element)
    ran while `M.composing` for that host. Folds the frame half of
    `composition-defers-restyle-and-recovers` (C2).

Run-level check (end of run, once):

14. `vacuity`: the markup check (10) ran on at least half of the settled
    checkpoints, and every op kind ran at least once. Without it a
    generator drifting into renderer-gap values passes check 10 by
    skipping it.

### Known-defect mask

The catalog's confirmed defects would make the machine fail and shrink to
the same counterexample on every run (D1/D2 on gap values, D7 validity
after undo, D10 `name` reactivity, D16 astral entities, C2 frame during
composition, D6 no-op steps, CRLF doubling in the handler). Each check id
has an optional mask: a named predicate that matches exactly one known
defect's shape (for example `D10: the op was a name attribute change and
FormData still holds the old name`). A masked violation is counted and
reported, not failed. The mask is off by default in CI (the focused
properties own those defects) and on by default in the Antithesis leg, so
the search spends its time on new crossings. Each mask entry links the
property that owns the defect.

### Strict and loose modes

Strict mode stubs `Date.now` to advance past `groupTimeout` on every op,
so every value-changing commit is its own step and the history model is a
plain array and cursor. Loose mode keeps the real clock (the "unstubbed
clock" of Gap 4 and the real clock fault of `history-grouping-clock-window`
R-6): check 6 only asserts that undo returns a committed value from before
the cursor and that undo to the bottom returns the value after the last
clear.

## Op generation notes

- Values come from the line-structured gap-free generator; entering a gap
  value is counted (`workload-interleaving-anchors`).
- Typing never places the caret after a final `\n` (AGENTS.md: a native
  keystroke there lands before the newline); script inserts may.
- Waits: microtask or task by default; frames only as the `frame` op and
  before settled checks. `UndoHistory.groupTimeout` is restored in the
  `withHost` `finally`.
- All global patches (`Date.now`, `requestAnimationFrame`,
  `document.addEventListener`, `MutationObserver`, `attachInternals`,
  `useHighlighter(null)`) are restored in `finally`.

## Antithesis mapping

The machine runs in the Hegel browser bundle under
`singleton_driver_hegel_browser.sh`. Browser Hegel reports only a driver
exit code (implementability F1), so each violation is also pushed to
`window.__violations` with its check id as the message; the driver
reads the console lines tapout forwards and relays each new
entry to the Node SDK as an `Always` failure with that message, so each
check id is a named Antithesis property. Without the relay the machine
still fails the run as one bit. The model-free checks (2, 3, 4, 9, 10
allowlist, 11) also have a Bombadil formulation on the harness page.
Second pass (2026-12-15): Bombadil can relate a state to the next one
(`docs/bombadil.md:610-638`, the "State machine: counter" example:
`now(() => { const c = x.current; return next(() => ...) })`), so a
one-step form of check 1 ("the value changes only when an `input` counter
on `window` advances, or a script write op ran") and of check 5 is
expressible there. Checks that need the whole model (6 history, 8
isolation against per-host models) stay in Hegel.

The relay (second pass): Antithesis's fallback API takes one JSON line per
assertion in `$ANTITHESIS_OUTPUT_DIR/sdk.jsonl` and ingests it "as if SDK
functions had been invoked inline"
(`https://antithesis.com/docs/reference/sdk/fallback.md`). The Node driver
can write those lines; it must also write one `hit: false` declaration per
check id at start, or a check that never runs is not listed.

The ops "foreign write" and "setup fault" (second pass) are in the spec
above but not yet in `test/hegel/machine.ts`; without them
`foreign-dom-write-converges-or-resyncs` (run mode Antithesis) has no
Antithesis entry point.

## Open questions with context

- Which confirmed defects get a mask entry in the Antithesis leg? If none
  are masked, every run rediscovers D1, D7 and D10 in a few dozen ops and
  the long-sequence search is wasted; if too many are masked, a new
  defect with the same shape is hidden. The working answer is one mask
  per confirmed defect with the narrowest predicate that matches its
  probe reproducer. `(needs human input)`
- Does the relay from `window.__violations` to the Node SDK keep enough
  timing information for triage? Polling at 250 ms puts the assertion
  near, not at, the moment of the op. `(partial: the fallback API ingests
  driver-written lines as if invoked inline; the docs say nothing on
  timing or attribution)`
- Is a CDP-driven IME worth adding as a composition op? Synthetic events
  run the element's code but not the browser's own composition edits.
  Depends on Bias B2. `(needs human input)`

### Investigation Log

#### Can every check be made from public observations and an independent model?

- Examined: `src/index.ts` (value getter returns `textContent`, `:458`),
  `syncFormValue` (`:223`), `updateValidity` (`:236-295`), `syncEmpty`
  (`:148`), `updateEditable` (`:1141`), `onCleanup` (`:1263-1277`),
  `src/patch.ts`, `src/history.ts`.
- Found: checks 1-11 and 13-14 read only public state (`value`,
  `FormData`, `validity`, `:state(empty)`, child nodes, attributes) or
  test-side wrappers of platform functions the element calls
  (`requestAnimationFrame`, `document.addEventListener`). Check 12 needs a
  wrapper on `document.addEventListener` and the test highlighter's
  subscriber set. No check reads a private field; history agreement is
  observed through undo and redo results, not `stack`.
- Conclusion: resolved. The only internal read in the gap-fill set is the
  history retention counter in `long-run-history-retention-bounded`.

#### Which confirmed defects get a mask entry, and how narrow? (second pass, 2026-12-15)

- Examined: `test/hegel/machine.ts:409-432` (`KNOWN`, 17 mask ids, each
  naming its fault report), `:1688-1720` (mask application), the run log
  `scratchpad/machine/final.log` (mask on: 300 cases, 942 settled
  checkpoints, markup on 761; masked counts `gap=71 C1=56 D6=2 crlf=87
  scriptComposing=11 disabledFresh=74 customLost=75 ownTab=1 D10=7
  readonlyDetached=4`; mask off: fails at once on
  `script-insert-crlf-misplaces-caret.md`).
- Found: the implementation follows the working answer: one id per
  confirmed defect, each a predicate on the op and the violation, plus the
  `gap` id that resets a renderer-gap value. With the mask on, the
  machine ran its 300 cases with every op kind and no unmasked violation;
  with it off it fails on the first known defect. Several masks fire
  often (`crlf` 87, `customLost` 75, `disabledFresh` 74), so a new defect
  of the same shape would be hidden in those cells.
- Not found: an owner decision on which defects may be masked in the
  Antithesis leg, or on how to keep a masked cell searched.
- Conclusion: `(needs human input)` stands; the implemented list is the
  candidate answer.

#### Does the relay keep enough timing for triage? (second pass, 2026-12-15)

- Examined: the former Playwright runner (polls the page every 250 ms);
  Antithesis docs fetched 2026-12-15: `reference/sdk.md` (SDKs exist for
  JavaScript among others; outside Antithesis they become no-ops),
  `reference/sdk/javascript_sdk.md` ("We do not support instrumenting
  JavaScript code that runs in a browser"; "Contact us about the
  availability of the JavaScript SDK"), `reference/sdk/fallback.md` and
  `fallback/assert.md` (JSON lines in `$ANTITHESIS_OUTPUT_DIR/sdk.jsonl`,
  ingested "as if SDK functions had been invoked inline"; declarations with
  `hit: false` at startup so never-reached assertions are marked failing;
  one test property per unique `id`).
- Found: a Node driver can emit every check as a named assertion through
  the fallback file without the SDK package. The docs do not describe
  timestamps or how an evaluation is tied to a moment of the run.
- Not found: whether a line written up to 250 ms after the op is
  attributed to the op's moment for triage or replay.
- Conclusion: `(partial: ...)`; the relay mechanism is documented, its
  timing is not.

#### Should a CDP-driven IME be a composition op? (second pass, 2026-12-15)

- Examined: the former Playwright runner (launches Chromium with
  Playwright), ticket 10 (`git show 9d0b0d5^:.scratch/long-form-editing/
  issues/10-composition-undo-steps.md`: CDP `Input.imeSetComposition` plus
  `Input.insertText` under Playwright Chromium reproduced C3), synthesis
  Bias B2.
- Found: feasible. The driver can open a CDP session
  (`page.context().newCDPSession(page)`) and the in-page machine can call
  it through `page.exposeFunction`, so a CDP composition op is a driver
  round-trip per update. It would exercise the browser's own composition
  edits, which synthetic events skip.
- Not found: a decision on engine and input-modality scope (B2).
- Conclusion: `(needs human input)` stands; the cost is now known.
