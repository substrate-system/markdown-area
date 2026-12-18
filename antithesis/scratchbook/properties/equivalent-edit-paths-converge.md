# equivalent-edit-paths-converge

Provenance: Focus 11 Wildcard. Status: violated in Chromium for CR input
through `execCommand` (probe below). Held in 596 filtered cases otherwise.

## Why this property

The element has four public ways to reach the same value from the same
starting value: a page's `document.execCommand('insertText')` with a
selection, `setRangeText(s, i, j)`, `el.value = result`, and typing. Each
updates its own subset of derived state (sut-analysis 5.5). Other foci
compare one path against a `<textarea>` twin, or check that one path keeps
form state in sync. This is a metamorphic property across paths: same
start, same requested edit, so the observable state must match, apart from
the documented differences (history and events). It also checks hidden
state, which a snapshot comparison misses: after converging, each host
gets the same next edit, and the results must still match. Stale
`lastHostText`, `lastSelection`, `rendered` or `valueAtFocus` would show up
there.

## Code paths

- `src/index.ts:610-640` script-edit handler: rebuilds `value =
  before.slice(0, sel.start) + inserted + before.slice(sel.end)` from the
  raw `text` argument. No newline normalization. If the DOM differs it
  calls `applyPreview(value)` with the CR still in it.
- `src/index.ts:338-400` `setRangeText`: normalizes `\r\n?` to `\n` (and the
  trailing-CR-before-LF case) before `applyPreview`.
- `src/index.ts:462` value setter: `normalizeAndTrim` (CRLF/CR to LF, drops
  one leading `\n`).
- `src/patch.ts:167` `textLength`, `:182` `patchHost`: DOM offsets from the
  markup's text length. A CR in the markup counts as a character, but the
  `<template>` HTML parser turns CRLF into LF, so the offsets after it are
  off by one and part of the browser's own edit is left in place.
- `docs/adr/ADR-025-wrap-exec-command.md:61`: "`execCommand` edits match
  a textarea: exact text, newlines included".

## Probes (Chromium, `wild2/d.js`, `d2.js`, `d3.js`, `d4.js`)

Three hosts per case: A = `value=v; focus; setSelectionRange(i,j); wait a
task; execCommand('insertText', s)`, B = `value=v; setRangeText(s,i,j)`,
C = `value = model result`. Two frames later, compare value, `innerHTML`,
`FormData`, `validity` flags and `:state(empty)`. Then the same follow-up
edit (`Q` at a random offset by `execCommand`) on all three, and compare
again.

- `'# a- '`, insert `'\r\n'` at 3: textarea `'# a\n- '`, A `'# a\n\n- '`,
  B and C `'# a\n- '`. The follow-up keeps the difference.
- Same doubling, every time the value has styled content:
  `'# a'` + `'\r\nb'`, `'**a** b'` + `'\r\n**c**'`, `'- a'` + `'\r\n- b'`
  (`'- a\n\n- b'` makes the list loose), `'x'` + `'\r\n# h\r\n'`
  (`'x\n\n# h\n'`, so a soft break becomes a paragraph break).
- On plain `'ab'` the CR is normalized correctly (the HTML parser fixes
  it by chance, because no offset follows the CR).
- With CR removed from the insert alphabet, and values filtered to those
  `renderPreview` preserves, 596 cases (including the follow-up edit)
  showed no difference. Without the filter, differences came from the
  renderer gaps (`'> \t> word'`, `'1. - <b>'`), where `FormData` lags
  `value` after a frame (`restyle-never-changes-value`).

## Failure scenario

A page inserts a template or a server snippet with Windows line endings
through `execCommand` (as ADR-025 advises, to keep undo). Every line break
becomes a blank line, which changes the markdown's meaning (paragraphs,
loose lists, a setext underline no longer under its text).

## Instrumentation status

None. `set-range-text-textarea-parity` (Focus 4) covers CR in
`setRangeText`, which normalizes. No property covers CR through the
execCommand handler.

## Open questions

- Should the execCommand handler normalize `\r\n?` like `setRangeText` and the value setter? `(partial: ADR-025 states textarea parity and the textarea normalizes, the other two paths normalize, the handler does not; no document records the owner's intent for the handler)`
- Should undo be part of the follow-up comparison for `setRangeText` and `value=`? `(needs human input)`
- Is typing (`userEdit`) a fourth path that must converge on everything but history? `(partial: native typing gave the same value as the other three in 7 CR-free cases; markup, FormData and hidden state not compared)`

## Evaluation refinements (2026-12-15)

Source: `evaluation/synthesis.md`. Applied to the catalog entry.

- Driver: Hegel-browser. Run mode: CI-only (antithesis-fit F11); its snapshot-equality check feeds the combined machine gap.
- Fourth path added: the unwrapped native `execCommand` (wildcard W6 probe: 5 `input` events, a dead undo step), asserted on value and `FormData`, event count and undo steps reported. `tc.assume` replaced by generation from a gap-free grammar plus the per-step `preserved(v)` predicate.

### Investigation Log

#### Should the execCommand handler normalize CR like setRangeText and the value setter?

- Examined: ADR-025 ("`execCommand` edits match a textarea: exact text, newlines included"), `src/index.ts` script-edit handler, `setRangeText`, value setter; probe `oq3/cr.js` (element vs a `<textarea>`, `'# a- '`, insert `'\r\n'` at 3).
- Found: textarea `'# a\n- '`; element `'# a\n\n- '` (doubled). The ADR's promise is parity; the handler rebuilds from the raw `text` argument with no normalization.
- Not found: any document that says CR may stay raw in the handler.
- Conclusion: `(partial: ...)`. The property asserts the ADR's parity and stays violated for CR inserts.

#### Should undo be part of the follow-up comparison?

- Examined: README line 266 and the Properties/Methods notes ("not added to the undo history"), `sut-analysis.md` open question on `setRangeText` history.
- Found: README says only that `setRangeText` adds no step; whether it should clear or push is open in the SUT analysis too.
- Conclusion: `(needs human input)`. Until answered, the follow-up excludes undo.

#### Is typing a fourth path?

- Examined: probe `oq3/typ.js`: four hosts per case, typing through the original `execCommand` (as `userEdit`), the wrapped `execCommand`, `setRangeText(s, i, j, 'end')` and `value=`; 7 cases (`'# a\n\nb'` + `x` / `\n`, `'**a** b'` + `*`, `'- a'` + `\nb` / `\n- b`, `'abc'` replace, fence `\n\n`).
- Found: all four values equal in all 7 cases. Real typing cannot produce a CR, so CR is not a typing case.
- Not found: a comparison of markup, FormData, validity and hidden state after the follow-up for typing.
- Conclusion: `(partial: ...)`.

Probe scripts: `/private/tmp/claude-501/s/109694201414/scratchpad/oq3/` (Chromium via Playwright; harness `run.cjs` + `page.js`).
