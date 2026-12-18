# dom-matches-render-after-edits

Merged at synthesis from `dom-matches-render-after-edits` (Focus 1),
`restyle-converges-after-interleaved-edits` (Focus 2) and
`malformed-highlighter-output-preserves-value` (Focus 3). Provenance:
Focus 1, Focus 2, Focus 3. Kept apart: `restyle-never-changes-value`
(value stability on renderer-gap values), `host-dom-only-spans-after-edits`
(element allowlist).

## Merged property

After any interleaving of edits (`value=`, `userEdit`, `execCommand`,
`setRangeText`, undo, redo, multi-line paste, Enter at span ends) and awaits
(none, microtask, task, rAF), once the host is quiet (double rAF):
`el.value` equals an independent string model, and with no highlighter
`serializeNodes(contentNodes(el)) === renderPreview(model)`. With a
contract-conforming adversarial highlighter (output text equals the code,
using named, decimal or hex entities and attributes containing `>`), the
weaker check `el.value === model` must still hold after every edit.

## Synthesis notes

- Why merged: Focus 1 and Focus 2 state the same quiescence invariant on
  the same surface; Focus 2 contributes the await dimension and the
  `touchedSpan` / maxlength-branch angles. Focus 3's
  malformed-highlighter file is the highlighter dimension of the same
  patch-accounting invariant, and Focus 1's entry already planned the same
  adversarial highlighter (D16).
- Oracle split: the markup oracle applies only to values `renderPreview`
  preserves and to non-highlighted output (Prism leaves `>` and `"`
  unescaped). The text oracle (`el.value === model`) applies everywhere
  except NUL (D14), which is reported as its own case.
- Non-conforming highlighter output (text differs from code) is the
  ADR-021 trust boundary and is not asserted; it is generated only as a
  reported boundary.
- Assertion type: Focus 2 labelled it "safety and liveness"; synthesis
  keeps `Always` at quiescence, since convergence within a fixed settle is
  checked every case.

## Open questions (merged)

- Does the Highlighter contract allow numeric entities? `(partial: README says "text content is exactly code, with every character escaped as needed" with no restriction on entity form, and probe shows an astral numeric entity corrupts the following newline; owner ruling not recorded)`
- Is the `touchedSpan` stale-sibling under-report (C4) reachable by user input? `(partial: not reproduced in 1650 random edit sequences, several per frame, half with maxlength; the mechanism needs both captured neighbours to leave the host and no such sequence was constructed)`

## From `dom-matches-render-after-edits` (Focus 1)

Code: `patch.ts:patchHost:182`, `textLength:167` (strips `<[^>]*>`, counts every `&...;` as 1, counts NUL), `touchedSpan:78`, `watchEdits:28`; `selection.ts:findBoundary:145`, `keepLineEnd:17`; `index.ts:applyPreview:132`. Note: `rendered = next` is stored even if the write was skipped, no self-heal. Instrumentation: partial -- Bombadil `lineEndBreak` (test/bombadil.ts:127) checks the last child is `<br>`; nothing compares DOM to render. `test/index.ts` checks `serializeNodes(...) === renderPreview(value)` after fixed edits.

### Open questions (why they matter)

- Does the Highlighter contract allow numeric entities? If yes, `textLength` miscounts `&#128512;` (D16). `(needs human input)`
- Is `touchedSpan` stale-sibling under-report (C4) reachable by user input rather than only page scripts?
- NUL and highlighter output not string-matching the serializer (Prism leaves `>` and `"`): which values must the test exclude?

## From `restyle-converges-after-interleaved-edits` (Focus 2)

Focus 2 (concurrency). Liveness plus safety: after any interleaving of edits
and awaits, once the host is quiet the DOM equals `renderPreview(value)` and
the value equals an external string model.

### Code paths

- `src/index.ts:scheduleRestyle` (~:212): `pendingRestyle` guard, one rAF;
  callback clears `pendingRestyle`/`rafId` and calls `applyPreview(host.textContent)`.
  It reads the text at frame time, so it renders the latest text, not the text
  that scheduled it.
- `src/index.ts:applyPreview` (~:132): `rerenderSegments(rendered...)` ->
  `edits.touched(host.textContent === value)` -> `patchHost` -> `keepLineEnd`
  -> `edits.forget()` -> `rendered = next`.
- `src/index.ts:commitInput` (~:648): updates form value, validity, history
  before the frame; the maxlength branch calls `applyPreview` synchronously
  and does NOT call `scheduleRestyle`.
- `src/patch.ts:watchEdits` (:28): pending records + `takeRecords()`;
  `quietly()` swaps `pending` back after a write.
- `src/patch.ts:touchedSpan` (~:78): locates removed ranges by
  `previousSibling`/`nextSibling` captured at mutation time (candidate C4).

### Failure scenario

An edit happens between a queued rAF and its execution: a second typed edit,
`value=` (sync `applyPreview`), `setRangeText`, undo (sync `applyPreview`), or
a page write to child nodes. `rendered` describes the DOM only while every
write goes through `applyPreview`. If `touched` under-reports (C4) or a
`quietly` window swallows a record, `patchHost` believes the DOM already
matches and skips the write; `rendered = next` is then stored with no
self-healing, so the DOM stays different from `renderPreview(value)` forever
and the next incremental render builds on a wrong baseline.

### Key observations

- A pending rAF with the value setter in between: the setter's `applyPreview`
  sets `rendered`; the later rAF re-renders the same text (idempotent).
- Chained edits through the cache were NOT probed by the analysis (G-LP-3
  note); only single edits were. This property is the chained version at the
  element level.
- Exclude values `renderPreview` does not preserve (D1, D2, reference links);
  otherwise the oracle is wrong, not the SUT. Also exclude highlighted blocks
  (Prism leaves `>`, `"` unescaped) by not installing a highlighter here.

### Open questions

_Superseded by the merged list above and the Investigation Log below (checked 2026-12-15)._
- Is `serializeNodes(contentNodes(el))` guaranteed equal to
  `renderPreview(v)` after a frame for all preserved values? If not, the
  oracle needs normalization, which changes how strict the property can be.
- Does the maxlength branch's missing `scheduleRestyle` matter? If a pending
  rAF is absent and the sync `applyPreview` is partial (patch skipped), nothing
  repairs later.

### Instrumentation status (existing-assertions.md)

No SDK assertions exist (missing). `test/bombadil.ts` has no DOM-equals-render
property: `lineEndBreak` is partial coverage of one slice (last child is
`<br>`); `formValueInSync` and `maxlengthHolds` do not touch the DOM markup.
Suggested SUT-side: `Always` at the end of the rAF callback that
`serializeNodes(host.childNodes) === renderPreview(host.textContent)` (missing).

## From `malformed-highlighter-output-preserves-value` (Focus 3)

Focus 3 (Failure Recovery). Node for the renderer half, browser for the patch half.

### What led here

- `renderHighlightedFence` splices the highlighter's returned HTML into the
  segment verbatim (`src/live-preview.ts:~257-275`). ADR-021 says the core
  "trusts this and does not verify it": returned text must equal `code`.
- `src/patch.ts` `textLength()` strips `<[^>]*>`, counts each entity as one
  character, and counts U+0000 that the HTML parser drops. D16: a conforming
  highlighter emitting `&#128512;` per emoji corrupts the following blank line
  after one keystroke (lost `\n\n`). D14: NUL dropped.
- `value === textContent` is by definition, so any malformed output that
  changes text silently changes the form value.

### Failure scenario

A page installs a highlighter that is conforming or nearly so: numeric/hex
entities for astral characters, `>` inside attribute values, unclosed or
overlapping tags, `<script>`-like fragments, unescaped `&`, returned text
that is shorter/longer than code (non-conforming), `null`, empty string,
non-string (`undefined`, number). The renderer or patcher must either keep
`text(output) === value` or degrade to escaped plain text for that block.
Recovery oracle: after any single edit, `textContent` equals the
model value, and the DOM contains no unexpected elements (no `<script>`,
no stray tags outside the span vocabulary for the non-conforming cases).

### Key observations

- Split into contract-conforming (must hold: D16 is a defect) and
  non-conforming (policy question: should the core verify and fall back?).
- Node can check `text(renderPreview(v)) === v` with a stub highlighter.
  `textLength` consistency needs the browser (patch offsets), or the
  differential `textLength(html)` vs `parse(html).textContent.length` is
  available only through the element since `textLength` is not exported.

### Open questions

_Superseded by the merged list above and the Investigation Log below (checked 2026-12-15)._
- Is numeric-entity output in scope of the contract (entities allowed)? If yes,
  D16 is a defect; if no, the generator must use only named entities and
  characters. Changes the generator alphabet and the severity.
- Should non-conforming output fall back to plain text? If yes the property is
  strong (value always preserved); if no it is a trusted boundary and the
  property covers conforming output only.
- Is non-string return (undefined/number) in the type contract
  (`string|null`)? Probably excluded by TypeScript; matters for fuzz scope.

### Instrumentation status

Missing. No existing assertion covers highlighter output.

## Evaluation refinements (2026-12-15)

Source: `evaluation/synthesis.md`. Applied to the catalog entry.

- Driver: Hegel-browser. Run mode: Antithesis.
- The adversarial-highlighter arm is mandatory and emits astral numeric entities (coverage balance gap 13, D16). Markup oracle: no highlighter installed, children serialized without the line-end `<br>`, gated per step by the shared `preserved(v)` predicate (wildcard W7). Three resolved questions dropped.

### Investigation Log

#### Does the Highlighter contract allow numeric entities? (D16)

- Examined: README "Write your own highlighter" (`highlight()` must return HTML whose text content is exactly `code`, "with every character escaped as needed"), ADR-021 (contract and trust boundary), `src/patch.ts:textLength`. Probe `oq3/a.js`: a highlighter that escapes every non-ASCII character as `&#NNN;`.
- Found: contract text states only text equality; it names no allowed or forbidden escape form. BMP numeric and named entities (`&#233;`, `&quot;`) are counted correctly. An astral character as `&#128512;` makes `textLength` count 1 where the DOM holds 2 UTF-16 units: on one `execCommand` insert after a fence the value changed from `"```js\n\u{1F600}\n```\n\nafter"` to `"```js\n\u{1F600}\n```\nafterZ"` (the blank line `\n` was lost).
- Not found: any owner statement restricting numeric entities.
- Conclusion: tagged `(partial: ...)`. Property change: the generator may use named entities and BMP numeric entities freely; astral numeric entities are the confirmed D16 class and stay a separate reported case.

#### Is the touchedSpan under-report (C4) reachable by user input?

- Examined: `src/patch.ts:touchedSpan` and `patchHost`; fuzz `oq3/fz.js` (seeds 12345, 1, 777, 4242; 1650 cases in total). Ops: native typing (original `execCommand`, as `userEdit`), page `execCommand` insert and delete, Ctrl+Z, `value=`, `setRangeText`, with 0-2 awaits between ops (so several edits per frame), selections over line-structured atoms (markers, fences, links, lists), half the hosts with `maxlength` 10-49. Oracle: after two frames, `serializeNodes(children without the line-end br) === renderPreview(value)` whenever `renderPreview` preserves the text, plus exactly one trailing `<br>`.
- Found: zero mismatches and zero line-end faults in 1650 cases. Reading the code: a removed node is located by `previousSibling` / `nextSibling` captured at mutation time. If both neighbours are later removed too, they drop out of the `host.childNodes` walk and that record under-reports; any surviving neighbour still widens the range.
- Not found: a sequence that removes both neighbours of a removed span before a frame; the fuzz did not target it.
- Conclusion: tagged `(partial: ...)`. Keep the property as is; the fuzz result is evidence that the common paths hold, not a proof for C4.

#### Does the maxlength branch's missing scheduleRestyle leave a partial patch?

- Examined: `commitInput` (`src/index.ts` maxlength branch), `applyPreview`, `scheduleRestyle`; the `maxlength` half of the fuzz above.
- Found: the rAF callback calls the very same `applyPreview(host.textContent)`, so a scheduled frame would not repair what the synchronous call misses: `rendered = next` is stored by both. The sync call computes `touched` and patches the same way. All maxlength cases converged.
- Not found: any divergence.
- Conclusion: resolved, no scheduling gap. Question removed. The maxlength branch does rewrite during composition: see `composition-defers-restyle-and-recovers`.

#### Which values must the markup oracle exclude?

- Examined: AGENTS.md ("`renderPreview()` does not preserve the text of every value"), `src/serialize.ts`, the fuzz oracle.
- Found: the working exclusion is computed, not enumerated: parse `renderPreview(v)` in a `<template>` and skip `v` when its `textContent !== v` (reference links, nested blockquote, some empty list items, NUL). No highlighter installed for the markup oracle. `serializeNodes(el.childNodes)` includes the line-end `<br></br>`, so serialize `contentNodes` (children minus the last `<br>`).
- Not found: further classes in 1650 cases.
- Conclusion: resolved. Question removed.

#### Should non-conforming highlighter output fall back to plain text?

- Examined: README ("The element does not check this"), ADR-021 ("The core trusts this and does not verify it", Consequences "new trust boundary").
- Found: the owner documents verification as deliberately absent.
- Conclusion: resolved as out of scope. Generator emits only conforming output; non-conforming output is a reported boundary, not asserted. Question removed.

Probe scripts: `/private/tmp/claude-501/s/109694201414/scratchpad/oq3/` (Chromium via Playwright; harness `run.cjs` + `page.js`).
