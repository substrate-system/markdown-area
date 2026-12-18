# restyle-never-changes-value

Merged at synthesis from `restyle-never-changes-value` (Focus 11 Wildcard)
and `highlighter-notify-during-pending-edits` (Focus 2). Provenance:
Focus 2, Focus 11.

## Merged property

A re-style (the rAF after an edit, or `restyleAll` from a highlighter
install, swap or notification) is presentation only: across it `el.value`
is unchanged, `FormData` equals `el.value`, no `input` event fires, history
depth is unchanged and validity equals a recomputation. This holds for
every value, including the renderer-gap classes, and for notifications
that land while an edit and its frame are pending.

## Synthesis notes

- Why merged: both files assert "a notification changes nothing but
  styling" on the same surface with the same counters. Focus 11 adds the
  confirmed violation (renderer-gap values grow on each re-style); Focus 2
  adds the timing dimension (notify between `input` and its frame, between
  `value=` and its frame, during removal).
- Convergence of the DOM after a notification is owned by
  `dom-matches-render-after-edits`; this property asserts only value and
  bookkeeping stability.
- Suggested SUT-side `Always` at the end of `applyPreview`
  (`host.textContent === value`) is missing today.

## Open questions (merged)

- Is a renderer gap meant to be a styling loss or a value change (should `applyPreview` fall back to escaped plain text)? `(needs human input)`
- If a re-style can change the value, should it fire `input` and resync form value, validity and history? `(needs human input)`

## From `restyle-never-changes-value` (Focus 11)

Provenance: Focus 11 Wildcard. Status: violated in Chromium (probe below).

### Why this property

The frame question. `value === textContent` is a definition (ADR-019), so a
check of `el.value === el.textContent` can never fail. The re-style is meant
to be presentation only: the code comment at `src/index.ts:1247-1249` says
of a highlighter notification "That changes no value: no history, events or
validity". The rAF re-style after an edit is the same claim in practice: the
form value, validity and history are computed in `commitInput` from
`textContent` before the frame, on the assumption that the frame changes
only markup.

Nothing checks that the re-style writes back the text it was given. When the
renderer does not preserve text (D1, D2, reference links), every re-style
rewrites the value. It happens with no user action, fires no `input` event,
updates neither `FormData` nor validity, pushes no history, and ignores
`maxlength`. The other foci treat renderer gaps as a renderer property
(`render-text-preserved`) and exclude the gap values from element tests
(`element-idempotent-value-and-reset`). This property is about the element
contract that breaks in exactly those excluded values.

### Code paths

- `src/index.ts:132-143` `applyPreview(value)`: renders, `patchHost`,
  `keepLineEnd`, stores `rendered = { value, segments }`. Nothing compares
  `host.textContent` with `value` afterwards. This is the place for the
  SUT-side assertion: after the write, `host.textContent === value`.
- `src/index.ts:212-221` `scheduleRestyle`: the rAF reads
  `host.textContent` and calls `applyPreview(val)`. No `syncFormValue`,
  `updateValidity`, history push, `lastHostText` update or event follows.
- `src/index.ts:1242-1245` `restyleAll`: `rendered = null;
  scheduleRestyle()`. Called by any highlighter notification
  (`useHighlighter`, `subscribe` listener, Prism grammar settling).
- `src/index.ts:694-712` `commitInput`: form value, validity and history
  are synced before `scheduleRestyle()`, so the frame's change is never
  seen by them.
- `src/index.ts:778-805` `applyListEdit` and `880-917` `executeFormat`:
  `applyPreview(newValue)` runs before `syncFormValue()` (which reads
  `textContent`), but `history.push` records `newValue`. So in those paths
  the form gets the grown text and history gets the requested text.
- `src/live-preview.ts:110` `renderPreview` JSDoc: "@returns HTML whose
  text content equals `value`".

### Probe (Chromium, Playwright headless, scratchpad `wild2/g.js`, `m.js`)

Named host in a form. `el.value = v`, then `useHighlighter({highlight:() =>
null})` (any notification), two frames, read back:

| v | after `value=` | after 1 notification | `FormData` | `input` events |
|---|---|---|---|---|
| `'[x]\n\n[x]: /u'` | `'[x]\n\n[x]: /]\n\n[x]: /u'` | 4 copies of `[x]: /]` | still the 2-copy text | 0 |
| `'> > a\n> > b'` | `'> > a\n> >> > b'` | `'> > a\n> >> >> >> > b'` | 2-copy text | 0 |
| `'1. *\n'` | `'1. *\n\n'` | `'1. *\n\n\n'` | `'1. *\n\n'` | 0 |
| `'plain'` | unchanged | unchanged | equal | 0 |

After one script-typed `Z` at the end, the post-frame value grows again
while `FormData` keeps the pre-frame text. Ctrl+Z then restores the
`value=` entry, discarding all the growth in one step.

`maxlength="30"` host with `'[x]\n\n[x]: /u'`: three notifications take the
value length 21 -> 39 -> 75 -> 147 while `validity.tooLong` stays false,
`checkValidity()` true and `FormData` length 21. Bombadil's
`maxlengthHolds` (`test/bombadil.ts:119`) would fail on this without any
typing.

A reference link with a definition is ordinary markdown. AGENTS.md
documents that `renderPreview` does not preserve its text. It does not say
that each notification and each keystroke duplicates it again in the value.

### Failure scenario (user-visible)

A writer has `[docs]: https://...` in a comment. The page installs the
Prism adapter, and a grammar finishes loading after the first paint. Every
host on the page re-styles, and the value of each host with a reference
definition grows. The page reads `el.value` (autosave) and gets text the
user never typed, while a form submit sends a different, shorter string.

### Instrumentation status

`existing-assertions.md`: no SDK assertions in `src`. Bombadil
`formValueInSync` and `maxlengthHolds` are related, run only against the
demo, and their action set never triggers a highlighter notification or a
value with reference definitions. Missing: the in-SUT check at the end of
`applyPreview` (`host.textContent === value`), and a workload check across
a notification.

### Open questions

_Superseded by the merged list above and the Investigation Log below (checked 2026-12-15)._
- Is a renderer gap meant to be a styling loss or a value change? If
  `applyPreview` fell back to escaped plain text when the rendered text
  differs from `value`, this property would hold for every value, and
  `render-text-preserved` would become a styling-quality property. If the
  owner accepts value changes for documented gaps, this property has to
  exclude those values and only the bookkeeping part remains (form value,
  validity and history must follow the change). Needs the owner.
- Should a value change caused by a re-style fire `input`? The restyle
  comment says no events. If the value can change, silence leaves
  framework state (Preact `onInput`) stale.
- Does the same growth happen on the SSR then hydrate path for every
  reference link page? Code reading says yes (`extractDefault` reads the
  server markup's text, which already holds one duplicate). Not probed.

## From `highlighter-notify-during-pending-edits` (Focus 2)

Focus 2. Safety + liveness: a highlighter install or async notification
(Prism grammar arriving) racing with edits and a pending rAF changes no
value, no history, no validity, fires no events, and the DOM converges.

### Code paths

- `restyleAll` (`src/index.ts:1242`): `rendered = null; scheduleRestyle()`;
  `rendered = null` forces a full render at the next frame.
- `watchHighlighter` callback (:1252): unsubscribes the old, subscribes the
  new; skips `restyleAll` on first call.
- `src/prism.ts`: readiness per `prism()` instance, `settle` in a promise job,
  listeners = hosts subscribed at that moment; `load()` never rejects; a
  failed name stays failed.
- `applyPreview` with `rendered === null` goes through `renderSegments`; the
  `touched` records from edits made since the last render still widen the
  dirty range (`edits.touched`).
- D5: a throwing highlighter makes the rAF throw; `pendingRestyle` was
  cleared first so a later `scheduleRestyle` works, but that frame is lost.
- D16: `textLength()` miscounts numeric entities in highlighter output.

### Failure scenario

Notification fires between a typed edit's `input` and its frame, or while
composing, or between `value=` and its frame. Because `rendered` is nulled,
the frame renders the complete value; with stale `touched` records the
patch range could mis-snap and either skip a write or rewrite the wrong
range. A notify during `remove()` microtask window re-arms rAF (C6).

### Key observations

- Highlighter generator: a conforming adversarial highlighter (wraps the code
  in spans with attributes including `>`, uses named entities only, to avoid
  D16 which is separately a defect) with a controllable `notify()`; ops:
  type, `value=`, undo, `useHighlighter(h|null|h2)`, `notify()`, await
  {microtask, rAF}. Oracle: after quiescence, `serializeNodes` equals
  `renderPreview(value)` under the same highlighter AFTER normalizing for
  unescaped `>`/`"` (or compare textContent === model and block spans only);
  events/history counters unchanged by `use`/`notify`.
- Always `useHighlighter(null)` at case end (module-global).

### Open questions

_Superseded by the merged list above and the Investigation Log below (checked 2026-12-15)._
- Is highlighter-output comparison by serialization feasible at all (AGENTS.md
  says not string-matching)? If not, restrict to textContent === model plus
  history/event invariants.
- Does the ADR-021 stance "a throwing highlighter propagates" apply here?
  Excluding it from the generator is the safe choice.

### Instrumentation status

Missing; Bombadil's demo installs a Prism highlighter but has no property
about notifications (partial exposure only).

## Evaluation refinements (2026-12-15)

Source: `evaluation/synthesis.md`. Applied to the catalog entry.

- Driver: Hegel-browser. Bombadil formulation: value stable after a quiet period (temporal support unverified). SUT-assertion: `applyPreview` write-back, as a `window.__violations` entry. Run mode: Antithesis.
- Notifications use the shared test highlighter factory with `subscribe` and `notify()` (implementability F10). SSR-then-hydrate growth recorded in Why It Matters.

### Investigation Log

#### Is a renderer gap meant to be a styling loss or a value change?

- Examined: README (properties and highlighter sections), ADR-019 (`textContent` is the value), ADR-021/022/023, AGENTS.md ("`renderPreview()` does not preserve the text of every value"), `src/index.ts:1242-1250` comment ("That changes no value").
- Found: AGENTS.md records the gap as a known limitation, not a decision; the code comment states that a notification changes no value. No document says the gap is intended or says growth is accepted.
- Not found: an owner statement on the intended domain.
- Conclusion: `(needs human input)`. Also listed as a catalog-wide question.

#### Should a value change caused by a re-style fire input?

- Examined: the `restyleAll` comment, README ("re-colors in place, without moving the caret, firing input, or adding an undo step"), `commitInput`.
- Found: all documentation says a re-style fires nothing; none covers the case where the re-style changes the value. Code: the frame calls `applyPreview` only, no `syncFormValue`, `updateValidity`, history or event.
- Conclusion: `(needs human input)`; depends on the previous question.

#### Does SSR then hydrate on a reference-link page arrive already grown?

- Examined: `extractDefault` (`src/index.ts:1452`); probe `oq3/ssr.js`: `renderPreview(v)` written as the host's children, then the element created over it.
- Found: yes. For `'[x]\n\n[x]: /u'` the server markup text is already `'[x]\n\n[x]: /]\n\n[x]: /u'` (`defaultValue` equals it), and after hydration and one frame `el.value` holds four copies of the definition. For `'> > a\n> > b'` the server text is `'> > a\n> >> > b'` and the hydrated value `'> > a\n> >> >> >> > b'`.
- Conclusion: resolved. Question removed; the property's value-stability claim is violated on the SSR path as well, tied to the same gap class.

#### Is a throwing highlighter (D5) in scope here?

- Examined: ADR-021 (a throwing highlighter propagates), `host-recovers-after-failed-restyle` evidence.
- Conclusion: resolved: out of scope, owned by `host-recovers-after-failed-restyle`; generator excludes it. Question removed.

Probe scripts: `/private/tmp/claude-501/s/109694201414/scratchpad/oq3/` (Chromium via Playwright; harness `run.cjs` + `page.js`).
