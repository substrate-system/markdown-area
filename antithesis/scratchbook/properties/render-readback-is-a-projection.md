# render-readback-is-a-projection

Provenance: Focus 11 Wildcard. Status: violated in Node (probe below).

## Why this property

`render-text-preserved` (Focus 1) asks for `text(renderPreview(v)) === v`
and has to exclude the documented gaps (reference links, `> > a\n> > b`,
nested empty list items). Its exclusion list is a judgment call that needs
the owner. This property asks for less, with no exclusions: if the
renderer loses or adds text, the damage is bounded. Write
`f(v) = text(renderPreview(v))`. Then:

1. `f` is a projection: `f(f(v)) === f(v)`. A value read back once is
   stable. The element applies `f` on every re-style (see
   `restyle-never-changes-value`), so a non-idempotent `f` means unbounded
   growth on every keystroke near the affected block.
2. `f` keeps well-formed UTF-16 well-formed: if `v.isWellFormed()` then
   `f(v).isWellFormed()`. A lone surrogate in the value cannot be typed
   back and encodes as U+FFFD on submit.

Both must hold even for documented exceptions. A documented "does not
preserve text" limit is tolerable only if it is a one-time, stable,
well-formed change.

## Code paths

- `src/live-preview.ts:110` `renderPreview`, `:120` `renderSegments`,
  `:382` `renderRegionWithChildren` (markers and children interleaved;
  the duplicated runs come from child ranges re-emitting container
  prefixes).
- `src/tokenizer.ts:592` `processContainerInline`, `:809` `childStarts`,
  `:524` `buildLineMap`, `:557` `mapStrippedOffset`: child offsets mapped
  back to the value. A wrong map makes a child cover text already emitted.
- Reference links: tokenizer gives the bare `[x]` a marker one character
  before its block (AGENTS.md "Blocks and segments").

## Probe (Node, esbuild bundle of `src/`, scratchpad `wild2/p2.cjs`)

60,000 line-structured values (container prefixes, fences, HTML, inline
atoms, emoji, NBSP; reference definitions allowed):

- 892 values were not preserved (`f(v) !== v`). All 892 grew
  (`f(v).length > v.length`); none shrank.
- 879 of the 892 are not idempotent (`f(f(v)) !== f(v)`). So a lossy
  value is almost never stable.
- 4 well-formed inputs gave output with a lone high surrogate, e.g.
  `"> > [ ]\\*\n> > -->https://x.y😀-"` -> `"...https://x.y\ud83d> > -->https://x.y😀-"`.
  The renderer cuts the value inside a surrogate pair when it re-emits a
  child range.
- Documented cases grow too: `"[x]\n\n[x]: /u"` -> `"[x]\n\n[x]: /]\n\n[x]: /u"`
  -> 3 copies of `[x]: /]`; `"[x][y]\n\n[y]: /u"` the same;
  `"> > a\n> > b"` 1, 3, 7 copies; `"1. *\n"` gains a `\n` per pass;
  `"- - \n"` gains a space per pass.

## Failure scenario

Any value in the lossy class, on every re-style. The growth doubles the
duplicated run per pass (1, 3, 7, 15), so a few re-styles turn a short
note into kilobytes and raise the `marked` and render cost with it.

## Instrumentation status

None in `src`. Focus 1 lists idempotence as a secondary oracle inside
`render-text-preserved`. That oracle runs on the filtered generator, so it
never runs on the documented exceptions, which is where it matters most.
Nothing checks well-formedness.

## Open questions

- Does "does not preserve the text of every value" allow growth, or only a one-time change? Growth is measured and unbounded (see log), so this property is either the contract or a regression guard. `(needs human input)`
- Should well-formedness also be asserted on element write paths (formatting, `limitEdit`, undo caret)? `(partial: only limitEdit guards pairs, `src/index.ts:1403-1418`; every renderer output reaches the host through `applyPreview` unchecked; format and undo paths not probed in a browser)`

## Evaluation refinements (2026-12-15)

Source: `evaluation/synthesis.md`. Applied to the catalog entry.

- Driver: Hegel-node. Bombadil formulation: `el.value.isWellFormed()` after every action. Run mode: CI-only.
- Why It Matters carries the measured growth sequence (`> > a\n> > b`: 11, 14, 20, 32, 56, 104, 200).

### Investigation Log

#### Is "documented loss" meant to cover growth?

- Examined: AGENTS.md lines 387-389 and "Block tokens and container mapping", ADR-019, README; probe `oq/r1.cjs` (60,000 values; 6 repeated passes of known cases).
- Found: 105 of 60,000 values lost text, 0 shrank, 104 were not idempotent, 2 well-formed inputs produced a lone surrogate. Repeated read-back lengths: `"> > a\n> > b"` 11, 14, 20, 32, 56, 104, 200; `"[x]\n\n[x]: /u"` 12, 21, 39, 75, 147, 291, 579; `"1. *\n"` grows by one per pass (5, 6, 7, ...). The evidence repro `"> > [ ]\\*\n> > -->https://x.y😀-"` is re-confirmed: output holds a lone `\ud83d`.
- Not found: any text that says growth is acceptable or that read-back must be stable. AGENTS.md says only that the text is not preserved "for every value" and that a randomized DOM test must skip such values.
- Conclusion: the owner must say whether "documented loss" means "may change once". Tagged `(needs human input)`. The invariant stays `Always` for idempotence and well-formedness on all values (no exclusions).

#### Should well-formedness be checked on all element write paths?

- Examined: `grep splitsPair|isWellFormed|surrogate src/*.ts`, `src/index.ts:1360-1420`, `applyPreview`.
- Found: `splitsPair` is used only inside the maxlength cut (`limitEdit`). Nothing else checks. All value changes funnel through `applyPreview`, which writes whatever `renderSegments` returns, so a renderer lone surrogate reaches the DOM text (and so `value`) unchecked.
- Not found: a browser run showing `el.value` with a lone surrogate after a real edit; formatting and undo paths were not exercised.
- Conclusion: `(partial: ...)` as above. Node-level property is enough to cover the renderer source.

## Instrumentation (corrected against existing-assertions.md)

None in `src/`; Bombadil properties (`maxlengthHolds`, `formValueInSync`, `lineEndBreak`) do not check read-back stability or well-formedness. Missing.
