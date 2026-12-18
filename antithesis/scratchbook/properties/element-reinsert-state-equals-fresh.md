# element-reinsert-state-equals-fresh

Provenance: Focus 8. Test surface: browser (tapout). Remove -> await microtasks -> mutate detached -> re-insert.

## Code paths

- Teardown `ctx.onCleanup` (`src/index.ts` ~:1263-1280): aborts `listeners`, disconnects observers, `wasSetUp.set(host, () => _defaultValue)`, `offScriptEdit()`, cancels rAF.
- Re-setup (~:44-117): `ownTabindex=false`, `isDisabled=false`, `_customError=''`, new `UndoHistory`; if `isReadonly()` only `addOwnTabindex()` (does NOT remove `contenteditable`) else sets `contenteditable`; `initial = host.textContent` when `oldDefault` exists.
- `updateEditable` (~:1141), `ctx.form disabled` (~:1217).

## Property

Observable state of a re-inserted element equals that of a fresh element created with the same final attributes, value and default:

- `value`, `defaultValue`, `textContent`, FormData entry, `validity.valueMissing`/`tooShort`/`tooLong` (custom error excepted, see below), `contenteditable` present iff not readonly and not disabled, `tabindex` present iff (readonly and not disabled) or author-supplied, line-end `<br>` is the single last child, `:state(empty)` iff empty.
- The remove step may toggle `readonly`, `disabled`, `required`, `tabindex` attributes while detached, then re-insert (later task) or re-insert same tick.

## Failure scenario

Candidate C5, confirmed by code reading: (a) host with `readonly` gets own `tabindex="0"`; `readonly` removed while detached; re-setup finds `tabindex` present, treats it as the author's, leaves it. (b) host gains `readonly` while detached; re-setup skips `removeAttribute('contenteditable')`, so a readonly host stays editable. (c) `setCustomValidity('x')` then remove and re-insert: `_customError` is reset, internals keep the flag until the next `updateValidity` clears it (state flips without a user action). (d) `defaultValue` set after removal still reaches the old closure (documented).

## Key observations

- Undo history loss across reinsert is a documented limit (followup 02): the property only asserts the new history is rooted at the re-inserted value (an undo after one new edit returns exactly that value, not `''` or a pre-removal value).
- Await at least two microtasks after `remove()` before re-inserting for the "later" case (AGENTS.md). Same-tick case lives in `teardown-reinsert-microtask-race` (merged from `element-reinsert-cycles-no-duplicate-listeners`).
- The tapout wait budget is small: keep each case to a few microtasks, no rAF waits.

## Oracle

A fresh element with the same attributes and `value`/`defaultValue`, inserted at the same point. Differences in `contenteditable`/`tabindex` are the expected failures (a, b).

## Open questions (after investigation)

- Should a custom validity message survive re-insert, as in a `<textarea>`? Probe: element drops it, textarea keeps it; the oracle (fresh element or textarea twin) decides whether this is a defect. `(needs human input)`

## Instrumentation status

Missing. Bombadil action set has no remove/re-insert.

## Evaluation refinements (2026-12-15)

Source: `evaluation/synthesis.md`. Applied to the catalog entry.

- Driver: Hegel-browser. Run mode: Antithesis.
- "Derived, not sticky" is now part of the property; the probe-confirmed C5 defects are in Why It Matters. Custom validity is a reported sub-case.

### Investigation Log

#### Should `contenteditable`/`tabindex` be derived on every setup or sticky?

- Examined: `src/index.ts:61-100` (setup writes `contenteditable` only when not readonly and never removes it; `ownTabindex` starts false), `updateEditable`, AGENTS.md "Accessibility", probes `oq5/p3.ts` and `oq5/p7.ts`.
- Found: (a) editable host, `readonly` set while detached, re-inserted: `contenteditable="plaintext-only"` stays and `execCommand('insertText')` changes the value (`abcZ`) although the host is readonly; a fresh readonly host has no `contenteditable`. (b) readonly host re-inserted, then `readonly` removed: `tabindex="0"` stays (the new setup does not own it); a fresh host removes it. Both differ from a fresh element.
- Not found: any statement that the state may be sticky; README says a readonly host is not editable.
- Conclusion: resolved in favor of derived state: attributes the element sets must be recomputed on each setup. Both shapes are real defects of this property, not open questions. Question removed.

#### Should the custom validity message survive re-insert, as it does on `<textarea>`?

- Examined: `src/index.ts:545-552` (`_customError` is per-setup), probe `oq5/p3.ts`.
- Found: element: `setCustomValidity('bad')`, remove, insert -> `validity.customError` false and `checkValidity()` true; textarea: stays true. AGENTS.md says a re-inserted host keeps `value` and `defaultValue` (`wasSetUp`), and does not list the custom error. A fresh element has no custom error, so it equals the element but not the textarea twin.
- Not found: any intent statement.
- Conclusion: `(needs human input)`; the property needs to pick its oracle for this field.

Checked against `existing-assertions.md`: no Antithesis SDK assertions exist in `src/`; the only related instrumentation is Bombadil's `maxlengthHolds`, `formValueInSync` and `lineEndBreak` in `test/bombadil.ts:119-127`, none of which covers this property. Status stays Missing. Probes for this log ran as throwaway Chromium (Playwright) bundles of `src/index.ts` in the scratchpad `oq5/` folder; none touched `src/` or `test/`.
