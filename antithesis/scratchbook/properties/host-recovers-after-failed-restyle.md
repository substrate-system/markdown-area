# host-recovers-after-failed-restyle

Focus 3 (Failure Recovery). Browser (tapout).

## What led here

- D5: a highlighter whose `highlight()` throws makes `renderPreview` throw.
  `renderHighlightedFence` (`src/live-preview.ts:~244-275`) calls
  `currentHighlighter.highlight(code, lang)` at `:257` with no try/catch.
  `Prism.highlight` inside `src/prism.ts:117` is also unguarded (only loaders
  are).
- `applyPreview` (`src/index.ts:132-143`) renders first, then writes: a throw in
  `rerenderSegments`/`renderSegments` happens before `patchHost`, so DOM is
  untouched, but `rendered` and `lastHostText` stay at the old state and
  `edits.forget()` is skipped, so MutationObserver records accumulate.
- rAF callback (`:215-219`) clears `pendingRestyle` and `rafId` before calling
  `applyPreview`, so a throw does not wedge scheduling. That is the only
  recovery design visible. Nothing re-attempts the lost frame.
- `restyleAll` (`:1242`) sets `rendered = null` then `scheduleRestyle()`: after
  a highlighter swap, a throwing new highlighter loses the full re-style.

## Failure scenario

1. A fenced block ```` ```js ```` exists. Page installs a highlighter that throws
   for some inputs (or Prism throws on a pathological grammar/input).
2. User types. `commitInput` already updated form value, history and fired
   `input`. rAF throws; styling for this edit is lost, console shows an
   uncaught exception.
3. Page then calls `useHighlighter(null)` or swaps in a working highlighter.
   `restyleAll` should now repair the DOM. The property: after the fault is
   removed, one more frame converges `serializeNodes(host)` to
   `renderPreview(value)` and the element keeps accepting edits.

Variants for the partial-failure state: throw on the Nth `highlight` call (so
the render fails midway through several fences), throw only for some langs,
throw once then succeed (transient).

## Key observations

- Value integrity is not at risk from this path alone (value is `textContent`).
  Risk is: styling stuck stale, undo/redo path (`applyHistoryEntry`) throwing
  after it popped the stack (so cursor moved but DOM not), `value=` throwing
  after `history.clear`?, and `scriptChanged` not reset (C9).
- `applyHistoryEntry` ordering (`index.ts:~192-210`) determines whether a throw
  strands history cursor vs DOM; not read in detail by this agent.

## Open questions

- Is a throwing highlighter a contract violation (ADR-021: "trusts, does not
  verify") so that failure is the caller's? `(needs human input)` -- ADR-021
  covers the output text only, not exceptions.

Resolved: ordering per write path, and recovery (see Investigation Log).
Finding to carry into the catalog: undo or redo during a throwing re-style
leaves the history cursor one step ahead of the DOM, value and form value, so
the next undo is swallowed. The property's invariant should add: "after a
throwing `applyPreview` the history cursor, value, form value and DOM agree".

## Instrumentation status

Missing. `formValueInSync` (bombadil.ts:123) is partial coverage of the
consistency half (form value vs textContent), demo-only, no throwing
highlighter in its action set. `noUncaughtExceptions` default would flag the
throw itself but not non-recovery.

## Evaluation refinements (2026-12-15)

Source: `evaluation/synthesis.md`. Applied to the catalog entry.

- Driver: Hegel-browser. Run mode: Antithesis.
- Invariant strengthened per the log: after a throwing `applyPreview`, the history cursor, value, form value and DOM agree. Expected to fail for undo and redo (cursor moves before the throw). Targets gain "new (undo cursor)". Uses the shared notifying test highlighter factory.

### Investigation Log

#### Is a throwing highlighter a contract violation?

- Examined: ADR-021 Decision and Consequences, README highlighter section, `src/prism.ts`.
- Found: ADR-021 says `highlight()` returns HTML whose text equals `code` or `null`, that the core "trusts this and does not verify it", and that output is a trust boundary. Nothing says a throw is allowed, forbidden or caught.
- Not found: any exception contract.
- Conclusion: `(needs human input)`.

#### Which state is updated before the throwing `applyPreview` and which after?

- Examined: `src/index.ts` `applyPreview` (132), value setter (456-470), `commitInput` (648-715), `scheduleRestyle` (212), `applyHistoryEntry` (192), `restyleAll` (1242). Chromium probe (Playwright, bundled `src/index.ts`, form-associated host, highlighter that throws on demand): setter, typing inside a fence, a structural edit, undo/redo, all while the highlighter throws.
- Found:
  - `value=`: `lastHostText` is assigned first, then `applyPreview` throws before `valueAtFocus`, `syncFormValue`, `updateValidity` and `history.clear`. Probe: the setter throws; `el.value`, FormData and DOM keep the old text, and a later edit and undo behave normally. Only `lastHostText` (the baseline for `limitEdit`) is stale.
  - `commitInput` without `maxlength`: form value, validity, history and the `input` event all happen first; the restyle is the rAF (`scheduleRestyle` last), so the throw is an uncaught error in the frame and state stays consistent. Probe: form value equals `textContent` after each faulty edit. With a `maxlength` trim `applyPreview(trimmed)` runs synchronously before `lastHostText`, form, history and event updates (code read only, not probed).
  - Undo/redo (`applyHistoryEntry`): `history.undo()` has already moved the cursor when `applyPreview` throws, so `restoreCaret`, `syncFormValue` and the `input` event are skipped. Probe: after a faulty Ctrl+Z, value, FormData and DOM still show the edited text, the error surfaces as an uncaught page error, and after the fault clears a second Ctrl+Z does nothing (value unchanged) while Ctrl+Shift+Z returns to the same text: the undo step is lost and history disagrees with the DOM.
- Not found: a probe of the `maxlength` synchronous path.
- Conclusion: resolved except the maxlength path (stated as code-read). The undo/redo mismatch is a real, new violation candidate.

#### Does the lost frame recover on the next edit without a highlighter swap?

- Examined: same Chromium probe; `watchEdits` (`src/patch.ts`).
- Found: a structural edit (appending a new fenced block) while the highlighter throws leaves the DOM different from `renderPreview(value)`; it is still stale after the fault clears with no further edit (no self-heal); the next edit anywhere (typing at the end) converges it; a highlighter swap (`restyleAll`, `rendered = null`) also converges it with no edit. Edits that land inside an existing styled span look fine because the browser keeps the span. `edits.forget()` is skipped on a throw, so the MutationObserver records accumulate and the next patch covers them.
- Not found: recovery with no trigger at all.
- Conclusion: resolved: yes, on the next edit or on `restyleAll`; not before.

#### Instrumentation note

`test/bombadil.ts` `formValueInSync` is the only partial coverage (demo only, no throwing highlighter in the action set); `noUncaughtExceptions` would flag the throw but not non-recovery (existing-assertions.md). A Hegel test for this property already exists in `test/hegel/restyle.ts`; it checks value and form value but not the history cursor.
