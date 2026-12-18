# element-line-end-br-after-lifecycle

Provenance: Focus 8. Test surface: browser (tapout), stateful over lifecycle ops.

## Code paths

- `src/selection.ts:keepLineEnd` (:17), `contentEnd` (:23), `lineEnd`; `src/index.ts:applyPreview` (~:130-142) calls `keepLineEnd` after `patchHost`, `syncEmpty()` after.
- Lifecycle writers: initial `applyPreview(initial)` (~:156), `value` setter, `reset`, `restore`, `applyHistoryEntry`, re-setup after removal (`rendered=null`, full render over existing rendered children).
- ADR-026; AGENTS.md "Line end `<br>`".

## Property

After every op in {create, set `value`, `defaultValue`, insert, remove+settle, re-insert, move to another form, `form.reset()`, `restore` via `formStateRestoreCallback` (string state), toggle readonly/disabled, set `placeholder`, undo/redo, userEdit typing}, and after a rAF settle: the host's last child is exactly one `<br>`, `innerBreaks(el) === 0` (no other `<br>`), `el.value === textContent`, `serializeNodes(contentNodes(el)) === renderPreview(value)` (for values `renderPreview` preserves), and the custom state `empty` is set iff `value === ''`.

## Failure scenario

Re-setup renders `initial` with `rendered === null` over children from the previous setup: if `patchHost` with no cache does not replace the old `<br>`, there could be two line ends (or a duplicated render). `restore` and `reset` paths call `applyPreview` but not `edits.quietly`; an empty `value=''` host must not match `:empty` (`syncEmpty`). Placeholder CSS depends on the state.

## Key observations

- Bombadil `lineEndBreak` (test/bombadil.ts:127) covers "last child is `<br>`" for the demo's hosts only; it does not check the `<br>` count, the serialize oracle, the empty state, or any lifecycle step.
- `hostWithInternals` and `contentNodes`/`innerBreaks` already exist in `test/index.ts` and can be re-created in the Hegel file (not exported).
- Values: use the preservation-safe generator (flat atoms, no container prefixes, no reference links) to avoid D1/D2 noise; a separate case set covers `''` and trailing `\n`.
- Moving between forms: oracle also checks `FormData` of the old form has no entry and the new form has `[value]` when named.

## Oracle

`renderPreview(value)` serialized without the line end, and the structural facts above. Not `textContent === value` (tautological, F12).

## Open questions

- None.

## Instrumentation status

Partial: Bombadil `lineEndBreak` (last child is `<br>`, demo only). Missing: count of `<br>`, empty state, lifecycle ops.

## Evaluation refinements (2026-12-15)

Source: `evaluation/synthesis.md`. Applied to the catalog entry.

- Driver: Hegel-browser. Bombadil formulation: extend `lineEndBreak` with `:state(empty)` iff the value is empty. Run mode: CI + Bombadil.
- Oracle boundary added: the op alphabet does not write host children (same-task re-insert plus child write is not repaired; moved to the foreign-writes gap).

### Investigation Log

#### Does re-setup over previously rendered children leave exactly one br?

- Examined: `applyPreview` and `keepLineEnd`, the re-setup path (`wasSetUp`, `rendered = null`), ADR-026; probe `oq3/br2.js`: create, set, remove, re-insert, remove and insert in one task, move to another form, readonly and disabled toggles, `formStateRestoreCallback('restored *t*')`, `value = ''`, `form.reset()`, then remove, wait a task, write foreign children (`<span class="md-em">stale</span><br><br>`, `'plain *x*'`, `<br><br>`), re-insert.
- Found: after every step, exactly one `<br>`, last, `serialize(contentNodes) === renderPreview(value)`, and `:state(empty)` iff the value is empty, including re-setup over foreign children (the `{host, 0}`..`{host, contentEnd}` range replaces everything but the last `<br>`).
- Boundary found: `el.remove()` then writing foreign children then re-inserting in the same task keeps the old setup (teardown is one microtask later), so nothing repairs the page's write: 2 `<br>`, DOM not equal to the render, `:state(empty)` stale until the next `applyPreview`. This is a page child write bypassing `applyPreview` (ADR-023 consequence), not a lifecycle fault; the op alphabet must not write child nodes.
- Conclusion: resolved. Questions removed. Also resolved by code: `formStateRestoreCallback` with a non-string state does nothing by design (only the string branch applies), and the readonly toggle never touches the `<br>` (probe).

Probe scripts: `/private/tmp/claude-501/s/109694201414/scratchpad/oq3/` (Chromium via Playwright; harness `run.cjs` + `page.js`).
