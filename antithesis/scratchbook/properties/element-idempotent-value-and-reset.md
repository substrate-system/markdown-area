# element-idempotent-value-and-reset

Provenance: Focus 9. Test surface: browser (tapout); optionally Node for the render half.

## Code paths

- `src/index.ts` `value` setter (~:458-475): `normalizeAndTrim`, `applyPreview`, `syncFormValue`, `updateValidity`, `history.clear`.
- `applyPreview` (~:130) -> `patchHost` (`src/patch.ts`): ADR-022 "write only if the range differs"; `watchEdits` records.
- `reset` form callback (~:1203), `restore` (~:1223).
- `rerenderSegments` / `renderSegments`.

## Property

1. Value idempotence: for a preservation-safe markdown value `v` not starting with `\n` and without CR/NUL, `el.value = v; el.value = v` leaves the same child node objects (identity-compared before and after) and produces no childList or characterData mutation records on the second set; history depth is 0 after each set; the selection is unchanged when it was inside the host.
2. Round trip: `el.value = el.value` is the identity on the value (documented exceptions: leading newline, README:251).
3. Re-style idempotence: a pending restyle after no change (`applyPreview(host.textContent)` triggered by `highlighter` notification with the same output) causes no DOM mutation.
4. Reset idempotence: `form.reset()` twice equals once (value equals `defaultValue`, validity equals a fresh element, history cleared, `<br>` present, no `input`/`change` events); `reset` after a changed `defaultValue` goes to the new default; `reset` on a re-inserted host uses the `wasSetUp` default.

## Failure scenario

`rendered` cache out of step with the DOM (page wrote `textContent`, then `value=` the same text: `touched` must widen the range); a skipped write that leaves broken nodes; value setters changing a value they should not (D1/D15 growth with `> > a\n> > b` makes `el.value = el.value` non-idempotent: excluded from the generator but recorded as the boundary).

## Key observations

- Node identity check works because ADR-022 skips writes when the range matches; any restyle that replaces nodes breaks caret or IME and is the thing being guarded.
- Use a `MutationObserver` created by the test with `takeRecords()` after the second set (no wait needed).
- A second leading-newline case `'\n\nx'` shows `el.value = el.value` NOT idempotent; assert it as the documented-exception boundary (value changes once, then stable), not as a failure.

## Oracle

Fresh element given the same value (DOM and value must be identical); node-identity and mutation-record counts for the "no-op" half; `<textarea>` twin for reset behaviour (reset events, value after reset).

## Open questions

- None. (A `reset` does not clear `_customError`, like a textarea: matches, not a failure.)

## Instrumentation status

Missing.

## Evaluation refinements (2026-12-15)

Source: `evaluation/synthesis.md`. Applied to the catalog entry.

- Driver: Hegel-browser. Run mode: CI-only. No other change.

### Investigation Log

#### Is a characterData record acceptable when an equal range is rewritten?

- Examined: ADR-022 (compare, write nothing when equal), `patchHost` (returns before `deleteContents` when the serialized range equals the parsed markup); probe `oq3/idem2.js` with a collecting `MutationObserver` (records delivered in the callback, since `takeRecords()` after an `await` sees nothing).
- Found: on a markdown/fence/emphasis value, `el.value = sameValue` the second time: same child node objects, 0 records. A highlighter notification with `highlight: () => null` over the same value: 0 records, same nodes. `form.reset()` twice: identical state (value, serialized children, `:state(empty)`), 0 records on the second. After a page `textContent = sameText` then `el.value = el.value`: the DOM was repaired to the render with one line-end `<br>` (the `touched` widening works); and a page write of identical text into a text node leaves the node (1 record, from the page itself).
- Not found: any write for an equal range.
- Conclusion: resolved. The expectation is zero element-made records; the property holds in Chromium. Question removed.

Probe scripts: `/private/tmp/claude-501/s/109694201414/scratchpad/oq3/` (Chromium via Playwright; harness `run.cjs` + `page.js`).
