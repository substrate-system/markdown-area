# long-run-host-resources-bounded

Gap-fill for Gap 5 of `evaluation/synthesis.md` (sources: AF-F10, CB-C21).
The non-history half of the long-run accumulation bounds: per-host
resources must be a function of the number of connected hosts and of the
current value, never of the number of ops run.

`teardown-reinsert-microtask-race` checks exact counts after each op in
short sequences; this property is the same counters plus DOM size and the
edit-observer backlog, checked at checkpoints over 500-5000 ops, where
slow drift (one leaked listener per 100 cycles, Text-node fragmentation,
a backlog that is only drained by a frame that never comes) shows up.

## Growth sources examined

| Source | Code | Observable how | Bound |
|---|---|---|---|
| `document` `selectionchange` listeners | `src/index.ts:190`, removed `:1270` | wrapped `document.addEventListener`/`removeEventListener` | equals connected set-up hosts |
| Observers on a host (attribute observer, `watchEdits`, `tabindexWrites`) | `index.ts:126`, `patch.ts:30`, cleanup `:1265-1269` | wrapped `MutationObserver` (observe target, disconnect) | 3 per connected set-up host |
| Highlighter subscriptions | `index.ts:1252-1259`, cleanup `:1271-1273` | shared test highlighter's listener set | equals connected set-up hosts, read after a microtask |
| Queued host frames | `index.ts:215`, cancel `:1274` | wrapped `requestAnimationFrame`/`cancelAnimationFrame` (test waits use the saved original) | at most one per connected host; zero after a settle with no composition open |
| `execCommand` wrapper | `src/script-edit.ts` | identity of `Document.prototype.execCommand` | installed once |
| Host DOM size | `patch.ts:182-252` leaves neighbouring Text nodes unmerged | node counts vs a fresh host with the same value | see probe |
| `watchEdits` backlog | `patch.ts:29-44`, drained by `applyPreview` (`touched`, `forget`) | wrapped `MutationObserver` callback and `takeRecords` | zero after a settle with no composition open |
| `rendered` cache | `index.ts:125`, `:141` | not observable without a probe | not a counter (see below) |

`rendered` is replaced by `next` on every `applyPreview`, and `next` holds
the segments of the whole current value (`rerenderSegments` returns blocks
for all of it), so its size is a function of the value by construction.
The risk the evaluation named ("cached segment count vs block count") is
covered by the DOM-size check, which is what a stale or drifting cache
would change.

## Probe (2026-12-15, Chromium via Playwright, scratchpad)

A wrapped `MutationObserver` counted records delivered to each observer
since its last `takeRecords()`; 3000 random ops per host (typing, delete,
frames on a third of the ops), then a 200-update synthetic composition with
a frame every 20 updates.

- DOM size: after a frame, the live host had 0 to 15 more Text nodes than
  a fresh host with the same value (sampled every 500 ops; fresh hosts
  had 40 to 84 Text nodes) and never an empty Text node. The excess did not
  grow with the op count (it went 1, 1, 4, 4, 15, 0 on one host and 5, 1,
  1, 0, 3, 3 on the other) and the DOM serialized to `renderPreview`.
- Backlog outside a composition: always 0 at every frame. `commitInput`
  calls `edits.quietly()`, which takes the records synchronously, so they
  are never delivered to the callback; they live in `pending` until the
  next `applyPreview`.
- Backlog during a composition: 181 records after 200 updates, with frames
  in between doing nothing (`scheduleRestyle` returns while `composing`).
  `quietly()` is skipped while composing (`index.ts:655`), so every
  composition record is delivered and kept. After `compositionend` and a
  frame: 0.

So the backlog is linear in composition length and drained by the frame
after `compositionend`. With C1 (end event dropped, then blur or disable),
`composing` stays true and the backlog grows with every later edit for the
life of the setup.

## Property

At checkpoints (every 100 ops and at the end), after a microtask and one
frame:

1. listeners: element `selectionchange` listeners on `document` equal the
   connected set-up hosts;
2. observers: live observers on hosts equal 3 times that number;
3. subscriptions: test highlighter subscribers equal that number;
4. frames: outstanding element frames are 0 when no host is composing;
5. wrapper: `Document.prototype.execCommand` has the identity it had after
   the first setup;
6. DOM size: for each host, Text nodes `<= 2 * fresh + 2`, element nodes
   equal the fresh host's, and no empty Text node, where `fresh` is a host
   created with the same value (no highlighter, or the same deterministic
   one);
7. backlog: records delivered to the host's `watchEdits` observer and not
   yet taken are 0 for every host whose model has no open composition,
   counting an abandoned composition (end dropped, then blur or disable,
   then two frames) as closed.

Check 7 fails on C1 by design: that is the growth form of
`composition-flag-never-stuck`. The machine's known-defect mask can
downgrade it in the Antithesis leg.

Reported: the maximum backlog inside a composition and its length, the
maximum DOM excess, and per-checkpoint counts.

## Why `Always`

Each check is a resource that must not depend on run length. A failure at
any checkpoint is a leak or drift, and a long run only makes it larger.

## Open questions with context

- Is a backlog linear in composition length acceptable (C21)? Real IMEs
  compose per word, so the backlog is small in practice; the risk is a
  stuck `composing` (C1) or a page that keeps a composition open. If a cap
  is wanted it would be a SUT-side guard in the `watchEdits` callback.
  `(needs human input)`
- Is the DOM-size bound tight enough? The `2 * fresh + 2` constant is
  empirical (max observed excess 15 over 40 to 84 Text nodes). A tighter
  bound (excess at most one per segment boundary touched since the last
  full write) would need the segment count per frame, which is not
  public. `(partial: held over 3000 ops on two value shapes, and in 150
  Hegel cases of up to 120 ops on 1-3 hosts with highlighters and list
  Enter; not measured over 500-5000 ops with those ops)`

## Hegel results (second pass, 2026-12-15)

`test/hegel/robust.ts:976-1260` implements the property on 1-3 hosts with
two counting highlighters, `notify`, list Enter, script edits, compositions
and abandonment, up to 120 ops per case. Three variants:

- full: fails on check 7 when a composition is abandoned (C1): `edit
  records left untaken ... expected 0, got 3`
  (`faults/composing-flag-stuck-without-compositionend.md`), as designed;
- excluding abandoned compositions: fails on the "no empty Text node"
  clause of check 6: a page's `execCommand('insertText', false, '')` over
  the whole text leaves an empty Text node that the ADR-022 skip never
  replaces, and repeated empty-and-type cycles add more
  (`faults/empty-text-nodes-survive-restyle.md`); this is a new target;
- excluding both: passes 150 cases (`scratchpad/robust/final2.txt`), so
  listeners, observers, frames, subscriptions, the wrapper and the
  `2 * fresh + 2` bound held.

### Investigation Log

#### Is the `watchEdits` pending list observable from a test?

- Examined: `src/patch.ts:28-77` (`take`, `touched`, `forget`, `quietly`,
  `stop`), `commitInput` (`src/index.ts:655`), the probe above.
- Found: `pending` is a closure array. Records reach it either through the
  observer callback (delivered) or through `quietly()`, which takes them
  synchronously and puts them back. A wrapped callback sees only the
  delivered ones. Outside a composition every input goes through
  `quietly()`, so the wrapped count is 0 while `pending` can hold that
  input's records until the frame; inside a composition `quietly()` is
  skipped and the wrapped count equals `pending`.
- Not found: a public way to read `pending` outside a composition.
- Conclusion: check 7 is exact inside a composition (where the growth is)
  and a lower bound outside it (where a frame drains it each time). A
  SUT-side counter would make it exact; it is listed under
  `sut-path-reachability-anchors` as an optional companion.

#### Is a `watchEdits` backlog linear in composition length acceptable?

- Examined: `src/patch.ts:28-77`, `src/index.ts:212-221` (`scheduleRestyle`
  returns while `composing`), `:655` (`quietly()` skipped while composing),
  ADR-012 (re-style deferred during composition), AGENTS.md "Live preview
  re-styling" ("suppressed during IME composition"), the probe above
  (181 records after 200 updates, 0 after the frame that follows
  `compositionend`).
- Found: the deferral is documented and intended; the growth it causes is
  bounded by the composition's length when `compositionend` arrives, and
  unbounded only with C1. No document sets a cap or discusses the
  backlog.
- Not found: an owner statement on a cap, or on C1 (which exits reset
  `composing`; the catalog's IME file-level question).
- Conclusion: `(needs human input)`.

#### Is the DOM-size bound tight enough? (second pass, 2026-12-15)

- Examined: `test/hegel/robust.ts:1100-1128` (fresh host per checkpoint,
  `got.texts <= 2 * want.texts + 2`, element counts equal, empty Text
  nodes zero), its runs in `scratchpad/robust/final.txt` and `final2.txt`.
- Found: with highlighters, `notify`, list Enter and 1-3 hosts the bound
  held for 150 cases of up to 120 ops once abandoned compositions and the
  empty-Text-node defect were excluded. The empty-Text-node clause, not the
  count bound, is what failed.
- Not found: a run of 500-5000 ops with those ops (the Antithesis leg).
- Conclusion: `(partial: ...)`, updated in Open Questions.
