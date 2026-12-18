# full-render-scales-on-hostile-large-input

Focus 5 (Resource Boundaries). Node. Scale probe.

## What led here

`renderPreview`/`renderSegments` run `marked` `Lexer.lex` plus the SUT's own
offset reconstruction (`indexOf(token.raw, offset)` per inline token, line maps
per container line). Each of these is potentially superlinear:

- Inline offset search by `indexOf(raw, cursor)` repeated for each token; with
  repeated text it can scan far (bug history: "repeated text drifts").
- `buildLineMap` / `mapStrippedOffset` per container.
- `marked` inline regexes on adversarial runs (`*`, `_`, `[`, `<`, backticks,
  unbalanced emphasis) can be quadratic or worse.
- Text growth: D1 shows `v -> text(renderPreview(v))` is not idempotent for
  the nested-quote class and grows 1, 3, 7, 15, exponentially under iteration
  (each restyle in the element takes `textContent` as the new value: in
  the element it feeds back into the value, "text that grows on each restyle").
- `renderPreview` output size: expected O(n) bytes; span markup per token
  with a fixed overhead per marker. Output/input ratio should be bounded
  (say < 50x).

## Properties

1. Doubling probe: for hostile families F_k(n) (n = 1k, 2k, 4k, 8k, 16k
   characters of repeated `*`, `[`, `![`, `<`, `` ` ``, `_`, `~`, `> `, `- `, `1. `,
   `\n`, mixed emphasis delimiters, long single line, many short lines, many
   tiny blocks), `renderPreview` completes with time ratio below threshold
   and output length <= C x input length.
2. Text growth: for line-structured generated values excluding documented
   limits (reference links, `> > a\n> > b`), `text(renderPreview(v)).length ===
   v.length` (growth defect) and iterating the map twice gives the same string
   (fixpoint). Overlaps Focus 1 (G-LP-1); here the resource angle is
   monotone growth under iteration.
3. Completes at all: 1 MB, 5 MB values do not throw `RangeError` (stack) or
   run out of memory; if a limit exists it is a documented size cap.

## Generator sketch

Families as above, parameterized by n; plus recursive nesting of containers
(depth d in 1..3000, mixing `>`, `- `, `1. `, indent) to find the exact
depth cliff (D4: about 1500-2000). Reserve a CPU watchdog (child process,
kill at T seconds) so a pathological regex does not wedge the suite.

## Open questions

- What size does the project consider supported? `(needs human input)` --
  "20-60 KB" is only the manual-test range in sut-analysis, not a
  documented limit.
- Is the quadratic `marked` behaviour on a single line of mixed emphasis
  delimiters (16 KB takes about 2.6 s per restyle) an accepted limit?
  `(needs human input)`

Resolved: `marked` is superlinear (quadratic) on mixed `*`/`_` emphasis
runs; the property is not merely exploratory (see Investigation Log).

## Instrumentation status

Missing. Only the manual 20-60 KB check exists (sut-analysis section 7).

## Evaluation refinements (2026-12-15)

Source: `evaluation/synthesis.md`. Applied to the catalog entry.

- Driver: Hegel-node. Run mode: CI-only.
- Wall-clock ratios replaced by deterministic work counters (count and scanned length of wrapped `RegExp.prototype.exec` and `String.prototype.indexOf` calls) plus the output-length bound; probes run in a child process or `vm` with a timeout. Not yet verified: that the exec/indexOf counter grows quadratically on the mixed-emphasis family (if the quadratic cost sits inside a single regex backtrack, the counter needs a different hook, for example counting `marked` inline tokenizer calls).
- Mixed emphasis gets its own threshold or a reported exemption pending the owner. Targets: "new (mixed-emphasis quadratic, in `marked`)".

### Investigation Log

#### Is `marked` superlinear on any family at all?

- Examined: Node probe of `renderPreview` over 14 families (`*`, `[`, `![`, `<`, backtick, `_`, `~`, `> `, `- `, `1. `, newline, `*a_`, `*a](`, `*_[`<`) at n = 2k, 4k, 8k, 16k, 32k characters; then `Lexer.lex`, `tokenize` and `renderPreview` side by side on emphasis variants (marked 18.3.0, Node 26.11.1).
- Found: the family `*a_` repeated is quadratic: render 86 ms at 2k, 242 at 4k, 764 at 8k, 2.9 s at 16k, 10.6 s at 32k (about 4x per doubling). It is `marked`'s lexer itself (`Lexer.lex` 177 / 705 / 2615 ms at 4k / 8k / 16k; `tokenize` and `renderPreview` within about 10% of it), so the SUT adds no measurable overhead. Same for `**a_` (401 / 1552 / 3061 ms) and `_a*` (274 / 774 / 2655 ms). Balanced `*a*` and `a*b_c` and `*a` are linear (127 ms at 16k). All other families are linear to 32k (`[`, `![`, `<`, backtick, `_`, `~`, `- `, newline, `*a](`, `*_[`<` at most 18 ms). Output size is at most 4x the input (`<` -> `&lt;`) and `*_[`<` 10x; no family exceeded 11x. `> ` and `1. ` runs throw RangeError from about 8 KB (that is `render-total-on-hostile-input`).
- Not found: a SUT-owned superlinear step (inline offset `indexOf` drift, `buildLineMap`) at these sizes; text growth under iteration (property 2) was not probed here.
- Conclusion: resolved: yes, superlinear exists (quadratic, in `marked`). The property needs a per-family threshold or an exemption for mixed emphasis; the owner question about whether it is accepted is new and tagged.

#### What size does the project consider supported?

- Examined: README, AGENTS.md, `docs/adr/` (grep `KB`, `size`, `large`), `.scratch/fix-batch-followups` (500 KB figures), sut-analysis section 7.
- Found: "20-60 KB documents" appears only as a manual-test target (sut-analysis line 858). Followup 03 measures `inFencedCode` at 88 ms per Enter at 500 KB but states no supported size.
- Not found: a documented maximum size or latency budget.
- Conclusion: `(needs human input)`.

#### Is the quadratic `marked` behaviour on mixed emphasis delimiters an accepted limit?

- Synthesis cross-reference (2026-12-15): the measurements are under "Is `marked` superlinear on any family at all?" above (`*a_`, `**a_`, `_a*` quadratic inside `marked`'s lexer; the SUT adds no measurable overhead). Examined for policy: README, AGENTS.md and `docs/adr/` (same search as the size question): no statement accepts or rejects upstream `marked` cost. Conclusion: `(needs human input)`.

#### Can a deterministic counter replace the wall-clock ratio? (evaluation refinement)

- Context (2026-12-15): antithesis-fit F7 and implementability F6 asked for work counters. The catalog now asserts on the count and scanned length of wrapped `RegExp.prototype.exec` and `String.prototype.indexOf` calls plus the output-length bound.
- Not verified: whether that counter shows the quadratic growth of the `*a_` family. If the cost sits inside one regex backtrack, the counter stays near-linear and a different hook is needed (for example counting `marked` inline tokenizer invocations or `emStrong` delimiter scans). The test author must check the counter against the measured family before relying on it.
