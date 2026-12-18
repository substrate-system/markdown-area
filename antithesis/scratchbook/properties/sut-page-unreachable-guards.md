# sut-page-unreachable-guards

Gap-fill for Gap 6 of `evaluation/synthesis.md` (promote the SUT-side
suggestions of `teardown-reinsert-microtask-race` and
`programmatic-writes-fire-no-events-change-rule`). Three `Unreachable`
guards in `src/index.ts` that only run in a page.

## Sites

| # | Location | Message | Needs |
|---|---|---|---|
| U1 | `src/index.ts:212-215`, start of `scheduleRestyle` | `re-style scheduled on a torn-down host` | a setup-local `tornDown` flag set first thing in the cleanup at `:1263` |
| U2 | `src/index.ts:1126-1131`, inside the blur listener's `if`, before `dispatchEvent(change)` | `change fired with no user edit since focus` | a setup-local `userEdited` flag: set where a user path commits a changed value (`commitInput` `:694` and `:675`, `applyHistoryEntry` `:192`, `applyListEdit`, `executeFormat`), cleared in the focus listener (`:1122-1124`) |
| U3 | same blur listener, the `else` of that `if` | `change missed after a user edit changed the value since focus` | `userEdited` plus `textAtFocus`, a copy of the text at focus that, unlike `valueAtFocus`, script writes do not reset |

U1: C6. `restyleAll` (`:1242`) calls `scheduleRestyle`, which arms a frame
after teardown if a highlighter ignores its unsubscribe or a watcher is
called once after unsubscribing (D19). Teardown cancels only the frame it
knows (`:1274`), so a frame armed later is never cancelled and runs
`applyPreview` on a detached host whose observers are disconnected. The
probe in `teardown-reinsert-microtask-race` found it reachable only through
a custom highlighter and harmless there; the guard keeps it named.

U2: the textarea rule, which oq-undo-form confirmed for Chromium, is
"`change` on blur iff a user edit happened since focus and the value
differs from the value at focus". D9 (`setRangeText` while focused, then
blur, fires `change`) and C20 (restore while focused, then blur) both
violate it today, so U2 fires on them.

U3: the divergence found in the catalog: a user edit, then a script
`value = 'other'`, then blur fires `change` on a textarea but not on the
element, because the setter resets `valueAtFocus` (`:466`). U3 fires on
it.

## Channel (implementability F1)

All three run only in the page. The JS SDK is not assumed to emit from
Chromium; fallback: push `{ message, details }` to `window.__violations`
and `console.error('[antithesis] ' + message)`. Browser Hegel cases fail on
a new entry; Bombadil catches the `console.error` (`noConsoleErrors`) on
the harness page; the Antithesis driver relays entries to the Node SDK as
`Unreachable` hits with the same message.

## Why `Unreachable`

Each is a state the element must never enter: work scheduled for a host
that no longer has a setup, a `change` the textarea rule forbids, a
`change` it requires that never came. U3 is placed in the `else` branch
so it is a reached-state guard, not a check that something eventually
happens.

## Open questions with context

- Is textarea parity the intended `change` contract for script writes and
  restore (D9, C20, the new divergence)? If not, U2 and U3 are replaced by
  the owner's rule, or dropped. `(partial: README "Programmatic changes"
  says script changes behave like the same changes to a textarea and that
  `value`, `setRangeText()` and `form.reset()` fire no `change`; restore
  (C20) is not mentioned)`
- Should a frame armed after teardown be impossible (U1), or harmless and
  allowed? The probe found it harmless. If allowed, U1 becomes a
  `Reachable` anchor instead. `(needs human input)`

### Investigation Log

#### Is textarea parity the `change` contract for script writes and restore? (2026-12-15)

- Examined: README "Programmatic changes" ("Changes made by script behave
  like the same changes to a `<textarea>`: Setting `value`, calling
  `setRangeText()` and `form.reset()` fire no `input` or `change` event"),
  README "Events" (`change` row), `src/index.ts:1120-1131` (focus and blur
  listeners, `valueAtFocus`), `:466` (the setter resets `valueAtFocus`),
  `faults/script-write-after-user-edit-drops-change.md`, the oq-undo-form
  Chromium textarea probe cited in the catalog.
- Found: the README states textarea parity for script writes and names
  `change` among the events they must not fire, which covers D9
  (`setRangeText` then blur fires `change`) and, by "behave like the same
  changes to a textarea", the new divergence (a textarea still fires
  `change` after a user edit followed by a script write). Restore through
  `formStateRestoreCallback` is not a script change in the README's list,
  so C20 is not covered.
- Not found: a statement for restore.
- Conclusion: `(partial: ...)`; U2 and U3 test a documented claim except
  for the restore case.

#### Should a frame armed after teardown be impossible or allowed? (2026-12-15)

- Examined: `src/index.ts:1242-1259` (`restyleAll`, `watchHighlighter`),
  `:1263-1277` (cleanup cancels `rafId`), `src/live-preview.ts:34`
  (`useHighlighter` iterates a snapshot), `src/prism.ts:87` (`settle`
  iterates a copy), `faults/highlighter-watcher-called-after-unsubscribe.md`,
  `faults/prism-listener-called-after-unsubscribe.md`,
  `faults/failed-setup-leaks-listeners-and-observers.md`.
- Found: both notification loops can call a listener once after its
  unsubscribe returned, but only when another listener unsubscribes it
  mid-round. The element's own listeners never unsubscribe another host,
  and teardown runs a microtask after removal, outside any notification
  round, so the library alone does not arm a frame after teardown. A host
  whose setup threw is a different case: it never registered a cleanup, so
  U1's `tornDown` flag is never set and its frames are not "after
  teardown" (the leak is `failed-setup-leaves-no-document-listeners`).
- Not found: an owner statement on whether such a frame is a defect.
- Conclusion: `(needs human input)`; reachable only with page code (a
  highlighter or watcher that unsubscribes another, or ignores
  unsubscribe).
