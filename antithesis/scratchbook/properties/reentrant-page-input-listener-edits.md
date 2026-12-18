# reentrant-page-input-listener-edits

Focus 2. Safety: an edit made by a page's `input` listener (execCommand,
`value=`, `setRangeText`) leaves value, FormData, validity, history and DOM
consistent, exactly as for a `<textarea>`.

## Code paths

- `commitInput` re-dispatch under `dispatching = true` (`src/index.ts:707-711`,
  `:682-688`, `:205-209`, `:800-804`, `:912-916`).
- Capture `input` listener (:591): `if (dispatching) return` BEFORE
  `stopImmediatePropagation()` and before the scriptEditing fold.
- `onScriptEdit` handler (:610): `scriptEditing` is already false when
  `commitInput` re-dispatches, so a nested `execCommand` from a page listener
  enters the handler as a new script edit, but its native `input` events hit
  the listener while `dispatching` is true: they return early, nothing folds
  or commits, and Chromium's per-line split is not repaired (D11).
- `src/script-edit.ts:41-51`: wrapper routes by `document.activeElement`.
- `scriptChanged` not reset if `run()` throws (C9).

## Failure scenario

Page listener rewrites `--` to an em dash via `execCommand('insertText')`
inside the re-dispatched `input`. Result (confirmed Chromium D11): value
`'a\u2014'`, `FormData.get` still `'a--'`, undo goes to `'a-'`. Multi-line
inner inserts also reach page listeners unfiltered.

## Key observations

- Listener alphabet (installed before ops, on host, bubble phase): none,
  `value = f(value)`, `setRangeText`, `execCommand('insertText', f)`,
  `execCommand('delete')`, throw. Outer ops: type, script insert, undo, redo,
  Enter in a list, Ctrl+B.
- Oracle: `<textarea>` twin with the same listener; after each outer op
  compare value, FormData, `input` count, and undo result. Textarea runs
  nested execCommand-less edits synchronously, so equality is expected except
  documented divergences. Also assert the value after the op equals
  `FormData.get(name)` (an external oracle that needs no twin).
- Hazard: a listener that always edits recurses; the generator must make the
  listener idempotent (e.g. replace once, then no-op).

## Open questions

- Is a page `input` listener that edits the host a supported use?
  `(partial: README and ADR-025 document page edits via execCommand as supported but say nothing about calling it inside an input listener; the failure reproduces on every re-dispatch path)`

## Instrumentation status

Missing. `formValueInSync` (bombadil.ts:123) would catch the FormData
divergence but Bombadil's action set has no page listeners (partial, in
principle).

## Evaluation refinements (2026-12-15)

Source: `evaluation/synthesis.md`. Applied to the catalog entry.

- Driver: Hegel-browser. Run mode: Antithesis.
- Outer typing uses real typing or the wrapped `document.execCommand` (not `userEdit`). Listener choices gain a controlled echo (`el.value = el.value`, wildcard W4).

### Investigation Log

#### Is a page `input` listener that edits the host a supported use?

- Examined: README (Events table line 380: `input` "dispatched after `value` has been updated"; the listener examples only read the value), README "Programmatic changes" and ADR-025 (page edits via `document.execCommand` are the supported way to edit as a textarea would), `src/index.ts` (`dispatching` flag around every re-dispatch; the capture `input` listener returns early when it is set), AGENTS.md "Input event re-dispatch pattern".
- Found: nothing documents listeners that edit the host, and nothing prohibits it. It is the same API (`execCommand`) the docs bless, called from an event the element fires itself, and a textarea handles it natively.
- Not found: a README limitation note or ticket.
- Conclusion: `(partial: ...)`; intent undecided, defect reproduced (below).

#### Which re-dispatch paths (undo, list Enter, format) must be re-entrancy safe?

- Examined: re-dispatch sites in `src/index.ts` (`applyHistoryEntry`, `commitInput`, `applyListEdit`, `executeFormat`; all set `dispatching = true` around the dispatch without try/finally). Browser probe `oq4/p4.ts`: a page listener replaces `ZZ` with `Y` via `execCommand('insertText')`, outer ops via real keyboard typing, wrapped `document.execCommand`, Ctrl+Z, list Enter, Ctrl+B; then reads `value`, `FormData` and undo.
- Found: every path reproduces D11. Typing: value `Y`, FormData `ZZ`, undo -> `Z`. Wrapped script insert: value `Y`, FormData `ZZ`, undo -> `''`. Undo restoring `aZZ`: value `aY`, FormData `aZZ`. List Enter on `- ZZ`: value `- Y\n- `, FormData `- ZZ\n- `. Ctrl+B on `ZZ`: value `**Y**`, FormData `**ZZ**`. In each case the listener's edit is not committed (no form value, validity or history for it). Test-design note: the generator must start from real keyboard typing or the wrapped `document.execCommand`; a `userEdit` (original `execCommand`) outer edit makes Chromium refuse the nested call ("called recursively") and shows nothing.
- Not found: a path that is safe.
- Conclusion: resolved: all re-dispatch paths are affected by the same `dispatching` early return, so the property can use any outer op. The intent question above remains.

#### Instrumentation cross-check

- `existing-assertions.md`: `formValueInSync` (`test/bombadil.ts:123`) would flag FormData `ZZ` against `textContent` `Y`, but Bombadil's action set installs no page listeners and drives no `execCommand`, so the note "partial in principle" is accurate.
