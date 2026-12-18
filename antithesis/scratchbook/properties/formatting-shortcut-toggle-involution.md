# formatting-shortcut-toggle-involution

Merged at synthesis from `formatting-shortcut-toggle-involution` (Focus 4)
and `element-format-toggle-involution` (Focus 9). Provenance: Focus 4,
Focus 9.

## Merged property

When a Ctrl/Cmd+B, I or U press wraps the selection (the value grows by two
markers), a second press of the same shortcut restores the exact original
value and selection, and one Ctrl+Z after the first press does the same.
Each press is one history step and one `input` event.

## Synthesis notes

- Conflict on scope: Focus 4 claimed an involution for any text with no
  markers adjacent to the selection and added "never refused when the
  result is shorter than maxlength"; Focus 9 restricted the claim to
  wrap-first inputs. Resolution: the main assertion uses Focus 9's
  wrap-first domain (decided after the fact by "the value grew"), which
  contains Focus 4's no-adjacent-marker domain. The D17 shapes
  (unwrap-first `***abc***`, `****`, and unwrap refused over `maxlength`)
  are generated as boundary sub-cases and reported, not asserted in the
  main property, until the owner says whether "symmetric" means an
  involution on every input.
- K (link) is not a toggle and is out of scope.

## Open questions (after investigation)

- Does "symmetric" mean an involution on all inputs? README and the code agree on a toggle off whenever the same marker characters sit outside the selection; no document claims an involution. `(needs human input)`
- Should unwrap be allowed when the value is over `maxlength`? Code refuses any result longer than the limit, shrinking or not; README is silent on shortcuts under `maxlength`. `(needs human input)`

## From `formatting-shortcut-toggle-involution` (Focus 4)

Provenance: Focus 4.

### What and why

AGENTS.md: "`applyFormatting` is symmetric: it checks if the marker already
wraps the selection and removes it, or adds it." README lists B/I/U/K
shortcuts. Contract: applying the same shortcut twice restores the value and
the selection (an involution) whenever the result fits `maxlength` and
the starting text has no markers adjacent to the selection.

### Code paths

- `src/index.ts` keydown handler: `applyFormatting`, `executeFormat`,
  `applyLinkFormat` (K wraps `[text](url)` and selects `url`).
- D17 confirmed in Chromium: `***abc***` with `abc` selected, Ctrl+I twice ->
  `**abc**` then `*abc*`; `****` caret at 2, Ctrl+I twice -> `**` then `''`;
  `**abcdef**` with `maxlength=3` and Ctrl+B stays unchanged even though the
  unwrap is shorter.
- `executeFormat` pushes history with `before` and dispatches `input`.

### Failure scenarios

- Marker detection by adjacent characters: `*` is also the italic marker
  inside `**`. Selection adjacent to a doubled marker toggles the wrong one.
- Unwrap refused over maxlength.
- Undo after one toggle returns to the pre-format value and selection
  (needs `before`).
- Non-empty vs collapsed selection.

### Open questions

See the top-level Open questions and the Investigation Log; the questions here were resolved or merged there.

### Instrumentation status

Missing; example tests only. Bombadil does not send shortcuts.

## From `element-format-toggle-involution` (Focus 9)

Provenance: Focus 9. Test surface: browser (tapout) via keydown Ctrl/Meta+B, I, U; `applyFormatting` is closure-private (no Node access).

### Code paths

- `src/index.ts:applyFormatting` (~:807): wrapped iff the `marker.length` chars immediately before the selection start and after its end equal the marker; then it unwraps, else wraps. `executeFormat` (~:880): skips when `result.value.length > max` (maxlength), pushes `'other'` with `prior`.
- Keydown handlers for `**` (B), `*` (I), `__` (U) (~:1050-1100). K (link) is not a toggle.

### Property

Only what code supports: if the first press WRAPS (value grows by `2*markerLen`), the second press, with the selection the first press left, unwraps and restores the exact original value and selection, and one Ctrl+Z after the first press restores the original value and selection. Also: format pushes exactly one history step and fires exactly one `input` event; no `maxlength` (or `maxlength` >= both lengths).

Not claimed: "toggle twice is the identity from any state". AGENTS.md says the function is "symmetric", but unwrap-first inputs break it.

### Failure scenario

D17 counterexamples: `***abc***` with `abc` selected, Ctrl+I: first press unwraps (`**abc**`), second unwraps again (`*abc*`) -- the toggle is a function of the surrounding text, not of its own history; `****` caret at 2 Ctrl+I twice gives `**` then `''`. Wrap-then-unwrap case may still fail if the wrap's resulting selection collides with a surrounding marker (for example selecting text already adjacent to one `*` and pressing Ctrl+B: markers `**` vs `*` partial match).

### Key observations

- Property restricted to inputs whose first press wraps, determined by the generator through the same predicate (surrounding text not equal to the marker pair) or checked after the fact (assert only when `value.length` grew).
- Selection-aware generator: random value from a small alphabet including `*`, `_`, letters, newline; random `(start,end)`; set via `setSelectionRange` and wait a task (AGENTS.md).
- `executeFormat` over `maxlength`: unwrap is refused when the wrapped value exceeds `max` even if shrinking (D17); separate sub-case with the expectation of success when the result length <= max. That sub-case is expected to fail today (not a documented limit).

### Oracle

Pure string model of `applyFormatting` written in the test from README/AGENTS.md wording ("toggles markers by checking whether the characters immediately surrounding the selection are the marker string"), compared with the element's resulting `value` and selection.

### Open questions

See the top-level Open questions and the Investigation Log; the questions here were resolved or merged there.

### Instrumentation status

Missing; no tests of formatting idempotence exist (`test/index.ts` has example tests only).

## Evaluation refinements (2026-12-15)

Source: `evaluation/synthesis.md`. Applied to the catalog entry.

- Driver: Hegel-browser. Run mode: CI-only. Open questions synced; no invariant change.

### Investigation Log

#### Does "symmetric" mean an involution on all inputs (then D17 is a defect) or only that wrap and unwrap are inverses?

- Examined: `src/index.ts:807-855` (`applyFormatting`), README:343-344 ("Formatting toggles off when the same markers already surround the selection"), AGENTS.md "applyFormatting is symmetric: it checks if the marker already wraps the selection and removes it, or adds it", `git log` for formatting commits, `docs/`.
- Found: the code does exactly what README and AGENTS.md literally say: marker characters immediately outside the selection mean unwrap. Because `*` is a prefix of `**`, a selection inside `**a**` plus the italic shortcut unwraps one `*` of the bold, and a second press unwraps again (D17 in the evidence). Wrap followed by unwrap is always the identity (the wrap puts the markers right outside the selection); the failure is only for inputs that already have the marker outside. No text states "pressing twice restores the value".
- Not found: any statement of intent for marker runs or for nested emphasis.
- Conclusion: partially settled in the property's favor: the main assertion keeps the wrap-first domain (decided after the fact by "the value grew"). Whether the unwrap-first shapes are defects needs the owner, so the tag stays `(needs human input)`.

#### Should a shrinking edit (unwrap) be allowed when the value is over `maxlength`?

- Examined: `src/index.ts:880-893` (`executeFormat` returns when `result.value.length > max`), README:220 ("User input beyond the limit is cut off. A longer value set by script is kept and reports `tooLong`").
- Found: the guard compares the result's length to the limit, not its growth, so an unwrap that still leaves the value over the limit is refused (evidence: `**abcdef**`, `maxlength=3`, Ctrl+B unchanged). A textarea has no analog.
- Not found: any statement about shortcuts under `maxlength`.
- Conclusion: `(needs human input)`. The generator treats over-limit values as a boundary sub-case.

Checked against `existing-assertions.md`: no Antithesis SDK assertions exist in `src/`; the only related instrumentation is Bombadil's `maxlengthHolds`, `formValueInSync` and `lineEndBreak` in `test/bombadil.ts:119-127`, none of which covers this property. Status stays Missing. Probes for this log ran as throwaway Chromium (Playwright) bundles of `src/index.ts` in the scratchpad `oq5/` folder; none touched `src/` or `test/`.
