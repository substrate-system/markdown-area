# incremental-lex-cost-proportional-to-edit

Focus 5 (Resource Boundaries; quadratic behaviour). Node. Scale probe.

## What led here

`retokenizeBlocks` (`src/tokenizer.ts:~160-205`) lexes a window around the edit
and extends it a block at a time, doubling the step after three misses
(`if (++misses > 3) step *= 2`, `:200`), and falls back to a full lex
when no match is found. AGENTS.md: "After three misses the step doubles, so
an edit that reaches the end stays linear." Full-lex triggers (AGENTS.md
"Incremental tokenize and render"): no previous blocks; either value contains
`]:`; an empty list item; a `#word` line with a setext underline; `<a `. So a
document with one `]:` anywhere is re-lexed fully on every keystroke
(followup 03: 88 ms per Enter at 500 KB for `inFencedCode`).

The `lexBlocks(value, from, to)` retry loop re-lexes the growing slice
`[from, to)` each time, so with step doubling after 3 misses the work is
O(n) overall, but with misses each lex covers a longer slice: total work
sums slices of length ~ 4 + 8 + 16 ..., fine; with step 1 for the first 3
misses and each miss re-lexing from `from`, repeated misses at constant
size is cheap. The risk is documents where every attempt misses (setext
underline following, `value[to-1]` not at a newline, `isSameBlock` false), e.g.
one giant list or one giant HTML block where blocks are huge.

## Scale-probe properties

1. Single-character edit in a document of B blocks (B in 10..20000), no
   full-lex trigger: the number of lexed blocks (`blocks.length - head - tail`)
   is bounded by a small constant plus the size of the structural unit being
   edited, independent of B. Oracle uses only the exported return shape.
2. Time(2n) / Time(n) for retokenize+rerender of a single edit stays below a
   threshold (say 6x) for doubling n; compare against the full lex to confirm
   incremental is not slower than full (`time(incremental) <= c *
   time(full)`).
3. Hostile structure: one 10k-line list, one 10k-line blockquote, one 5k-line
   HTML block, one fenced block with 50k lines, 20k setext candidates, 20k
   `#word` lines followed by underline, 20k trailing blank lines, edits at the
   start, middle, end. Equality with the full lex remains the correctness
   oracle (G-TOK-4), time is the resource oracle.

## Key observations

- Wall time is noisy under Antithesis or CI; prefer counting lexed blocks
  and, for time, only a coarse ratio with a generous bound and a repeated
  median.
- `marked` itself may be superlinear on inputs like many `[`/`*`; that is
  a different property (see `full-render-scales-on-hostile-large-input`).

## Open questions

None. Resolved: "stays linear" is per edit, linear in document size, and
the full-lex triggers are documented (AGENTS.md); but the proposed
"`head === 0 && tail === 0` implies a trigger" assertion is false for
documents that are one block (see Investigation Log), so the property is
stated as "lexed blocks <= constant + the structural unit holding the edit".

## Instrumentation status

Missing. test/live-preview.ts has a seeded differential (correctness), no cost
assertions.

## Evaluation refinements (2026-12-15)

Source: `evaluation/synthesis.md`. Applied to the catalog entry.

- Driver: Hegel-node. Run mode: CI-only.
- Invariant restated as `blocks.length - head - tail <= K + unitBlocks(edit)`; the "`head === 0 && tail === 0` implies a trigger" check is removed (false for single-block documents). Coarse timing removed; the lexed-block count is the exact counter.

### Investigation Log

#### Exact meaning of "stays linear" for an edit that reaches the end

- Examined: `retokenizeBlocks` (`src/tokenizer.ts:~135-195`), AGENTS.md "Incremental tokenize and render", ADR-024, Node probes.
- Found: the sentence "After three misses the step doubles, so an edit that reaches the end stays linear" is about one edit: the slices re-lexed on misses grow geometrically, so the total work per edit is O(document). Nothing in AGENTS.md or ADR-024 claims amortization over a typing session. Measured: 20,000 paragraphs, inserting an opening fence at the start (the lex must reach the end): lexed 1 of 1 blocks; incremental 2.4 / 3.3 / 3.3 / 6.6 ms for 2.5k / 5k / 10k / 20k paragraphs against full 0.2 / 0.4 / 0.8 / 1.5 ms, so incremental is 4x to 12x slower than a full lex there (the failed attempts), still near-linear. Same for an opening `<!--`.
- Not found: a stated constant for incremental vs full.
- Conclusion: resolved. Threshold: per-edit, linear; "time(incremental) <= c * time(full)" needs c of at least 12 in this probe.

#### Are the full-lex triggers an accepted cost, and are they the only reason for a full lex?

- Examined: AGENTS.md trigger list; probes over flat and hostile documents.
- Found: documented (AGENTS.md lists no previous blocks, `]:`, empty list item, `#word` + setext underline, `<a `). One `]:` in a 20,000-paragraph document gives lexed 40,001 of 40,001 (full, 25 ms vs 3.7 ms without). The count of lexed blocks for a one-character edit with no trigger is bounded: 3 at the start or end and 3-5 in the middle for 100 to 20,000 paragraphs (199 to 39,999 blocks); 5,000 setext paragraphs: 3; 20,000 blank lines: 5. But `head === 0 && tail === 0` also holds without a trigger when the document is a single block: a 10,000-line list, a 10,000-line blockquote, a 5,000-line HTML block and a 50,000-line fence each give lexed 1 of 1 with head = tail = 0 (incremental about equal to full for the list, 2x for the quote and fence). So that implication is false.
- Not found: any failure of the correctness oracle in these probes (not the focus; the differential test covers it).
- Conclusion: resolved. Property changed: assert `lexed <= K + size of the unit holding the edit` (K about 5), with the trigger set excluded; do not assert head/tail > 0.
