# script-edit-routing-by-active-element

Focus 7. Confidence: medium (code reading; browser behavior for shadow roots not exhibited).

## Code paths
- src/script-edit.ts:35-51 `wrapExecCommand`: patches `Document.prototype.execCommand` once, never removed; looks up `handlers.get(this.activeElement)`.
- src/index.ts:610-640 per-host handler: rebuilds the value from `before` + selection + text; `commitInput('other', sel)` once.

## Failure scenario
- Host inside a shadow root: `document.activeElement` is the shadow host, not the markdown-area, so `handlers.get` misses and the command runs unwrapped: multi-line insert becomes one edit and `input` event per line, a trailing newline appears, and history gets several steps (ADR-025 behavior lost). Value differs from the `<textarea>` twin.
- Two hosts A and B: `execCommand` while A is active must never touch B's state (value, history, form value). If a handler lingers in the WeakMap after A is removed and re-inserted (setup runs again; `offScriptEdit` removes only if the handler is the same one), a stale handler could route to dead state.
- Re-entrant `execCommand` inside the host's own re-dispatched `input` (D11: `scriptEditing` guard returns `run()`).
- `execCommand` with `document` of an iframe: wrapper patches the prototype of one realm only.

## Key observations
- Oracle: model string (apply insertText at selection) and a `<textarea>` twin for the same script; B unchanged (value, undo depth observable through undo effect, FormData entry).
- The line-count of `input` events from one script insert must be exactly one.
- Documented limit question: README does not state shadow DOM support.

## Open questions (after investigation)

- Is a host in a page-owned shadow root supported? ADR-003 covers the host's own content only; ADR-025 and README do not mention page shadow roots. Probe: a shadow-hosted host bypasses the wrapper. `(needs human input)`

## Instrumentation
Instrumentation status: no Antithesis SDK assertions exist in src/ (existing-assertions.md). test/bombadil.ts does not cover this property (missing).

## Evaluation refinements (2026-12-15)

Source: `evaluation/synthesis.md`. Applied to the catalog entry.

- Driver: Hegel-browser. Run mode: CI-only.
- Priority P2 -> P1 (wildcard W6 plus the C8 probe: two confirmed wrapper bypasses; extensions are the common real caller). Light DOM only; shadow root is a negative control. The `getRootNode().activeElement` question dropped (a fix detail).

### Investigation Log

#### Is a host in a page-owned shadow root supported?

- Examined: `src/script-edit.ts` (the wrapper uses `this.activeElement`), ADR-003, ADR-025, README, AGENTS.md "Script edits through execCommand", probe `oq5/p2.ts` and `oq5/p3.ts`.
- Found: ADR-003 is about the host rendering into its own light DOM, not about where the host lives. In a probe, a host inside an open shadow root has `document.activeElement` equal to the shadow's host element, so `handlers.get(active)` misses and the command runs natively: a multi-line `insertText` produced 3 `input` events for the shadow-hosted element and 1 for the light-DOM one (same final text in that case).
- Not found: any statement that shadow roots are unsupported.
- Conclusion: the property is confirmed to fail for shadow-hosted elements. Whether they are in scope is `(needs human input)`; until then the generator stays in light DOM and shadow is a negative control.

#### Does `getRootNode().activeElement` resolve the issue?

- Examined: probe `oq5/p2.ts`.
- Found: in Chromium `root.activeElement === host` is true for the shadow-hosted host, so resolving the active element through the focused element's root would find the handler. Iframes use a separate `Document.prototype` and are not probed.
- Conclusion: resolved as a fix detail, not a property question; removed from the list and left to the fault report.

Checked against `existing-assertions.md`: no Antithesis SDK assertions exist in `src/`; the only related instrumentation is Bombadil's `maxlengthHolds`, `formValueInSync` and `lineEndBreak` in `test/bombadil.ts:119-127`, none of which covers this property. Status stays Missing. Probes for this log ran as throwaway Chromium (Playwright) bundles of `src/index.ts` in the scratchpad `oq5/` folder; none touched `src/` or `test/`.
