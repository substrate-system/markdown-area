# set-range-text-textarea-parity

Provenance: Focus 4.

## What and why

README: "`setRangeText(replacement, start?, end?, selectMode?)`: replace part of
the value, like `<textarea>`... `selectMode` is `'select'`, `'start'`, `'end'`
or `'preserve'`". The HTML spec defines all four modes exactly and a
`<textarea>` twin in the same page is a perfect differential oracle for the
resulting value and selection.

## Code paths

- `src/index.ts` `setRangeText` (~:338-430). `start >>> 0` / `end >>> 0`
  (Web IDL wrap), `start > end` throws `IndexSizeError`, clamps both to the
  length. Without both start and end it uses `getSelection()` (document
  global, D12).
- Replacement normalized `\r\n?` -> `\n`, with the special case of a trailing
  CR before an LF after the range.
- `preserve` branch applies the spec adjustment manually; `select`, `start`,
  `end` via `restoreCaret`.
- Does not push history, does not reset `valueAtFocus`, does not call
  `rememberSelection()` (D8, D9, C11).
- A non-string replacement throws on `replacement.endsWith` (a textarea calls
  `String(...)`). `start` given without `end` silently uses the selection
  (textarea: TypeError for missing argument only when the overload mismatches;
  here half-specified ranges are accepted).

## Failure scenarios

- Mode `preserve` with selection inside the replaced range: textarea moves
  the edge to `s` (start) or `s + replacement.length` (end); the manual
  branch must match for every ordering of sel vs range.
- Replacement containing `\r`, lone surrogates, `\0` (NUL is dropped by the
  HTML parser when `patchHost` parses markup, D14), markup characters, a
  leading `\n` at offset 0 ("a leading newline stays: this is text").
- Replacement that makes the text start with markdown constructs that hit the
  known text-preservation gaps (D1/D2): the value read back differs from
  `before + replacement + after`. Generator must filter those or use a
  `renderPreview` text-preservation guard, otherwise this property
  duplicates Focus 1.
- Range args out of bounds or `start > end` -> `IndexSizeError` must match
  the textarea's.

## Open questions (after investigation)

None.

## Instrumentation status

Missing. No SDK assertions, not in Bombadil's action set (no `setRangeText`).

## Evaluation refinements (2026-12-15)

Source: `evaluation/synthesis.md`. Applied to the catalog entry.

- Driver: Hegel-browser. Run mode: CI-only.
- Typed overloads only; non-string replacement out of domain. A follow-up Ctrl+Z on host and twin is a reported sub-case (D8; the twin clears its undo stack).

### Investigation Log

#### Is a half-specified range (start without end) valid?

- Examined: `src/index.ts:338-362` (arity test is `start !== undefined && end !== undefined`), the public type `MarkdownAreaElement.setRangeText` (`src/index.ts:1338-1344`), `test/types.ts:12-23`, probe `oq5/p1.ts`.
- Found: the public type has exactly two overloads, `(replacement)` and `(replacement, start, end, selectionMode?)`. A half-specified call is a type error. At runtime a textarea decides by argument count (`('X', 2)` throws TypeError; `('X', undefined, 3)` treats `undefined` as 0 and replaces 0..3), the element ignores both and replaces the selection (`'hello worldX'`, `'hello worldX'`).
- Not found: no doc statement for untyped callers.
- Conclusion: resolved for the property: the generator draws only the two typed overloads, so the half-specified shape is out of the domain. The runtime divergence is recorded here as a low-grade observation, not a catalog question.

#### After `setRangeText`, may a following Ctrl+Z remove it (D8)?

- Examined: README "Programmatic changes" (:288-296), sut-analysis D8.
- Found: README says `setRangeText` is "not added to the undo history" and says nothing about whether a later undo removes it. This is not a claim of this property.
- Conclusion: resolved as a generator rule (no typing or undo in the same sequence). D8 belongs to the history properties. Question removed.

#### Is a non-string replacement in scope (it throws today)?

- Examined: type `replacement:string`, probe.
- Found: `setRangeText(null | undefined | 5 | {})` throws TypeError (`replacement.endsWith is not a function`) on the element; a textarea stringifies them. All are type errors for TS callers.
- Conclusion: resolved: out of the typed contract, so out of the generator's domain.

Checked against `existing-assertions.md`: no Antithesis SDK assertions exist in `src/`; the only related instrumentation is Bombadil's `maxlengthHolds`, `formValueInSync` and `lineEndBreak` in `test/bombadil.ts:119-127`, none of which covers this property. Status stays Missing. Probes for this log ran as throwaway Chromium (Playwright) bundles of `src/index.ts` in the scratchpad `oq5/` folder; none touched `src/` or `test/`.
