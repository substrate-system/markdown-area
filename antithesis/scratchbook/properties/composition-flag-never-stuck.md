# composition-flag-never-stuck

Focus 3 (Failure Recovery). Browser (tapout).

## What led here

`composing` (`src/index.ts:120`) is set at `compositionstart` (`:552`) and
cleared only at `compositionend` (`:555-558`). No reset on blur, removal
(`ctx.onCleanup` `:1263-1277` does not touch it), `disabled`, `readonly`, or
`contenteditable` removal by `updateEditable()`. While true:

- `scheduleRestyle` returns immediately (`:213`): no re-style at all.
- `commitInput` skips `keepLineEnd` (`:655`), so the line-end `<br>` (ADR-026)
  is not restored.
- `execCommand` handler runs raw (`:612`), skipping the script-edit rebuild.
- Enter list continuation is skipped (`:928`).
- `watchEdits` accumulates MutationObserver records without bound (C21).

Engines can fail to deliver `compositionend` (blur mid-composition, element
disabled or removed, IME cancelled by script, tab switch). C1 in sut-analysis;
all by code reading, no probe.

## Failure scenario

Dispatch `compositionstart`, some `insertCompositionText`-like edits, then
blur / `disabled=true` / `el.remove()` + reinsert / `readonly` toggle, with no
`compositionend`. Later set `disabled=false`, focus, type. Property: within a
bounded number of frames after composition is no longer possible, the host
re-styles (DOM equals `renderPreview(value)`), the `<br>` line end is present,
and a script edit is committed as one history step.

Synthetic events model this (tests already do `dispatchEvent(new
CompositionEvent(...))`). No real IME needed to show the stuck state.

## Open questions

- Which exits should reset `composing`? `(needs human input)`
- Is `compositionend` delivered on cancel in Firefox and WebKit? `(partial: Chromium with a CDP-driven IME delivers it on blur, disable, readonly, hide and cancel, not on removal; Firefox and WebKit not probed)`

## Instrumentation status

Missing. `lineEndBreak` (bombadil.ts:127) is partial coverage of the symptom
(last child `<br>`); its action set has no composition events.

## Evaluation refinements (2026-12-15)

Source: `evaluation/synthesis.md`. Applied to the catalog entry.

- Type Liveness -> Safety; assertion `Sometimes` -> `Always` (antithesis-fit F5, implementability F9). The check runs after each blur or disable abandonment plus two frames; remove and re-insert is a negative control (fresh closure).
- Anchor `Sometimes(abandonment op executed with compositionend dropped)`: reported under Antithesis or Bombadil; in Hegel a run-level count that must be non-zero.
- Driver: Hegel-browser. Run mode: Antithesis.

### Investigation Log

#### Which exits should reset composing? Is remove + reinsert the only path that heals it?

- Examined: probe `oq3/comp.js` (synthetic `compositionstart`, a native insert, then no `compositionend`): blur, `disabled` toggle, `readonly` toggle, remove then re-insert; then a further typed edit and two frames. Code: `composing` has one reset, in the `compositionend` listener; `ctx.onCleanup` does not touch it. ADR-012 and ADR-026 say re-style waits for `compositionend`.
- Found: with the end event dropped, blur, disable and readonly each left the host unstyled (DOM not equal to the render after the later edit); remove then re-insert healed it (new setup closure, `composing = false`; restyled true, `<br>` present). So remove and re-insert is the only healing path. With a real composition in Chromium, blur, disable and readonly do deliver `compositionend` (see `composition-defers-restyle-and-recovers`), so those states need a dropped event; removal is the one real exit that skips it and it self-heals.
- Not found: any statement on which exits the owner wants to cover.
- Conclusion: `(needs human input)` on intent; the property is a robustness check against dropped events, and the workload that omits `compositionend` fabricates the loss rather than modelling a Chromium-real one.

#### Is compositionend delivered on cancel in Firefox and WebKit?

- Examined: Playwright browsers available locally (firefox, webkit installed) but no IME-driving API; code and ADRs.
- Found: Chromium results only (see above).
- Conclusion: `(partial: ...)`.

Probe scripts: `/private/tmp/claude-501/s/109694201414/scratchpad/oq3/` (Chromium via Playwright; harness `run.cjs` + `page.js`).
