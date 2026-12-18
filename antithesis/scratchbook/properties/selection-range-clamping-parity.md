# selection-range-clamping-parity

Provenance: Focus 4.

## What and why

README Methods: `setSelectionRange(start, end)` "offsets are clamped to the
value length and swapped if reversed"; Properties: selection offsets are
"exactly as in a `<textarea>`: UTF-16 code units". `selectionStart` /
`selectionEnd` setters and `select()` are the same family. The oracle is a
real `<textarea>` with the same text in the same page, filtered through the
documented divergences (negative offsets clamp to 0 instead of wrapping to
length; reversed ranges swapped).

## Code paths

- `src/index.ts:clamp` (~:298): NaN -> 0, negative -> 0, > len -> len, and
  otherwise the number is returned unchanged. A fraction (`2.7`) or
  non-number is passed through to `restoreCaret`.
- `src/index.ts` `selectionStart` setter (~:308), `selectionEnd` setter
  (~:322), `setSelectionRange` (~:435), `select` (~:450).
- `getSelection()` (~:158) reads the document selection through `saveCaret`
  and returns `{0,0}` when `rangeCount === 0`: a host that was never focused
  or whose selection moved elsewhere reports 0,0 (textarea keeps its own).
- Web IDL for textarea: `unsigned long` conversion truncates fractions and
  maps `Infinity` and `NaN` to 0 (then wraps negatives modulo 2^32, then
  clamps to length). The element clamps `Infinity` to the length, so
  `setSelectionRange(Infinity, Infinity)` differs from a textarea.

## Failure scenarios

- `setSelectionRange(1.5, 2.5)`: textarea selects 1..2; the element hands
  `1.5` to `restoreCaret` (fractional character offset; likely floors
  inside `findPosition` or lands off by one). Unverified.
- `setSelectionRange(Infinity, Infinity)`: textarea 0,0 (IDL); element len,len.
- Setters on an unfocused host read the document-global selection (D12).
- Offsets that land inside a surrogate pair or after a final `\n` (line-end
  `<br>`, ADR-026) read back changed.

## Key observations

- Round trip `setSelectionRange(a,b); [selectionStart,selectionEnd]` must give
  `[min(a',b'), max(a',b')]` for clamped integers a', b'. After `value=`
  (which does not move the caret) and `select()` the readback must be
  `[0,len]`.
- Not focused: the test must `focus()` first (document selection), and use one
  host at a time (D12).

## Open questions (after investigation)

- What does a never-focused host, or one whose selection another element took, report? Element: 0,0; textarea: (len,len) after `value=` and its own retained selection after blur. README is silent. `(needs human input)`

## Instrumentation status

Missing. No SDK or Bombadil coverage of selection (Bombadil has 3 `always`
properties: maxlength, formValueInSync, lineEndBreak). Candidate
instrumentation: `Always(selectionEnd <= value.length && selectionStart <= selectionEnd)` in
`restoreCaret` callers.

## Evaluation refinements (2026-12-15)

Source: `evaluation/synthesis.md`. Applied to the catalog entry.

- Driver: Hegel-browser. Run mode: CI-only.
- Oracle split per the log: textarea twin for in-range, NaN and fractions; clamp model for negative, infinite and >= 2^32 offsets; focused host only. Two resolved questions dropped.

### Investigation Log

#### Is `Infinity` clamped to the end (code) or to 0 (textarea IDL)?

- Examined: `src/index.ts:299-306` (`clamp`), `src/index.ts:435-444`, README:264, `git show 3aa90fd` (commit message), the test `NaN and fractional offsets convert like a textarea` (`test/index.ts` near :5043), a Chromium probe (`oq5/p1.ts`).
- Found: the clamp is intentional and documented. Commit 3aa90fd: "Other out-of-range offsets stay clamped as the README documents, where a textarea wraps a negative one around to the length and makes an infinite one 0." README:264: "Offsets are clamped to the value length and swapped if reversed." Probe: `setSelectionRange(0, Infinity)` -> textarea (0,0), element (0,len); `(-1, 5)` -> textarea (5,5), element (0,5); `(2**32+3, 2**32+5)` -> textarea (3,5), element (len,len).
- Not found: nothing; the author's intent is explicit.
- Conclusion: resolved. Out-of-range offsets (negative, infinite, >= 2^32) are a documented divergence. The property oracle is the textarea for in-range, NaN and fractional offsets, and a clamp model for the rest. Question removed.

#### Should fractional offsets truncate?

- Examined: same test and commit, probe.
- Found: fractions already truncate like a textarea. Probe `setSelectionRange(1.5, 3.7)` -> (1,3) on both. The existing test pins `selectionStart = 1.9` and `setSelectionRange(1.9, 2.9)` against a textarea. The offset reaches `Range.setStart`, which truncates.
- Not found: no divergence in fractions.
- Conclusion: resolved; the generator may use floats and compare to the textarea. Question removed.

#### Must a never-focused host report 0,0 or the previous selection?

- Examined: `src/index.ts:158-166` (`getSelection` returns 0,0 when the document selection is not in the host), README Selection section, tests (no test of an unfocused read), probe `oq5/p1.ts` and `oq5/p5.ts`.
- Found: after `value = 'abc'` on a never-focused host the element reads (0,0); a textarea reads (3,3). An empty fresh host and textarea both read (0,0). A host whose selection another element took (a second host focused after it) reads (0,0); a textarea keeps (1,2).
- Not found: no README sentence, ADR or test that states the unfocused read. README says offsets count "exactly as in a textarea", but that sentence is about units.
- Conclusion: tagged `(needs human input)`. The baseline readback oracle has to be limited to a focused host until the owner decides.

Checked against `existing-assertions.md`: no Antithesis SDK assertions exist in `src/`; the only related instrumentation is Bombadil's `maxlengthHolds`, `formValueInSync` and `lineEndBreak` in `test/bombadil.ts:119-127`, none of which covers this property. Status stays Missing. Probes for this log ran as throwaway Chromium (Playwright) bundles of `src/index.ts` in the scratchpad `oq5/` folder; none touched `src/` or `test/`.
