# renderPreview text equals value

Code: `live-preview.ts:renderPreview:110`, `renderSegments:120`, `renderBlockToken:360`, `renderRegionWithChildren:382`, `escapeHtml:487`; `tokenizer.ts:processContainerInline:592`, `childStarts`. Sink: `index.ts:applyPreview:132`. Failure: `"> > a\n> > b"` -> text `"> > a\n> >> > b"`; `"1. *\n"` -> `"1. *\n\n"`; the element value setter reads back the duplicated text. Key observations: `renderPreview` slices the value between token spans, so out-of-bounds or overlapping child ranges (see token-ranges-bounded-and-flat) duplicate text. Output may contain a lone high surrogate from a `slice` through a pair. Open question detail: if the owner treats these as accepted limits, the property must carry an explicit exclusion filter; if not, they are defects, so report under `faults/`. Instrumentation: none in `src/`; Bombadil `formValueInSync` compares FormData to `textContent` and cannot see this (value is textContent by definition) -- missing.

## Open questions

- Which loss classes are accepted limits? AGENTS.md names three (reference links, `> > a\n> > b`, some nested empty list items), and the repro cases D1 and D2 fall inside them. The class is wider: a tab after a nested `>` prefix also loses text on one line (`"> > \ta"` reads back `"> > \ta> \ta"`), and a clipped child range can leave a lone surrogate. The owner must say which are accepted. `(needs human input)`
- Should `applyPreview` (and SSR `render`) fall back to escaped plain text when the rendered text differs from the value? No such guard exists today (`src/index.ts:132` writes `renderSegments` output as is). Whether to add one is a design decision. `(needs human input)`

## Instrumentation (corrected against existing-assertions.md)

No Antithesis SDK assertions in `src/`. `test/bombadil.ts` `formValueInSync` compares FormData to `textContent`, so it cannot see renderer loss (the value is `textContent` by definition). Existing Node tests: `test/live-preview.ts` and `test/tokenizer.ts` pin fixed values only. Missing.

## Evaluation refinements (2026-12-15)

Source: `evaluation/synthesis.md`. Applied to the catalog entry.

- Driver: Hegel-node. Bombadil formulation of the live half on the harness page: `text(renderPreview(el.value)) === el.value` or the value is a known gap (needs `renderPreview` on `window`). Run mode: CI-only.
- CRLF resolved (see log): compare against the value as given and generate LF, CR and CRLF forms; the CRLF open question is dropped from the catalog.
- Why It Matters now says D1 and D2 sit inside the documented classes, and the wider class is the `> > \ta` tab case and the lone surrogate.

### Investigation Log

#### Which gaps are intended limits?

- Examined: AGENTS.md ("Blocks and segments", "Block tokens and container mapping", "Live preview re-styling"), README "Markdown dialect", ADR-019, ADR-014, `.scratch/` tickets; Node probes (esbuild bundle of `src/tokenizer.ts` and `src/live-preview.ts`, `oq/p1.cjs`, `oq/r2.cjs`, `oq/r3.cjs`): 150,000 line-structured values, lossy values bucketed by documented class.
- Found: AGENTS.md documents three losses: reference links, a nested blockquote over two lines (`> > a\n> > b`), "some nested empty list items". D1 is the second and D2 (`1. *\n`, `- - \n`) the third, so they are inside the documented set. Of 150,000 values, 825 lost text: 466 fall outside the three buckets by a crude classifier. A minimal undocumented case: a tab after the second `>` of a nested blockquote, one line: `"> > \t"` -> `"> > \t> \t"`, `"> > \ta"` -> `"> > \ta> \ta"`, `">\t>\t"` -> `">\t>\t>\t"`. `"> \t"` is fine. A lone surrogate comes from the same duplication (see render-readback-is-a-projection).
- Not found: any statement of which losses are intended to stay, or that the documented list is complete. README does not mention renderer loss.
- Conclusion: the tab case is a loss class AGENTS.md does not list. Whether the three documented classes are accepted limits or backlog is an owner decision. Tagged `(needs human input)`. The Hegel test should run an unfiltered boundary variant and a filtered positive variant that excludes only the documented three.

#### Should `applyPreview` fall back to escaped plain text when the text differs?

- Examined: `src/index.ts:132-155` (`applyPreview`), `src/index.ts:37-42` (SSR render), ADR-019, ADR-011, `git log` for fallback or guard commits.
- Found: no comparison of rendered text with the value anywhere in `applyPreview`, SSR `render`, or the value setter. ADR-019 states the invariant ("for any value, the rendered markup's text equals the value") as easy to test, with no fallback.
- Not found: any ADR, ticket or comment discussing a fallback.
- Conclusion: factual part resolved (no guard exists). The design question stays `(needs human input)`.

#### CRLF values: run on LF-only or assert normalized equality?

- Examined: `src/tokenizer.ts:51` (`normalize`), `renderSegments`, AGENTS.md "Blocks and segments"; probes `oq/p2.cjs`, `oq/p4.cjs`: 20,000 LF values and their CRLF twins, then 40,000 values in LF, CRLF and mixed CR/CRLF forms.
- Found: whole-value text preservation does not depend on the line ending. In 40,000 trials a CRLF or mixed value was preserved exactly when its LF form was (0 values preserved in LF and lost in CRLF, 0 the reverse). The markup is misaligned per segment (AGENTS.md), but the concatenated text equals the CRLF value as given, so the oracle is `decode(stripTags(renderPreview(v))) === v` on the unnormalized string.
- Not found: any CRLF-only text loss.
- Conclusion: resolved. Generators should include CR and CRLF; compare against `v` as given, only on the concatenated text, not per segment.
