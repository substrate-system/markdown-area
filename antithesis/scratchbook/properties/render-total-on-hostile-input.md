# render-total-on-hostile-input

Merged at synthesis from `render-total-on-hostile-input` (Focus 3, Focus 5)
and `pure-api-totality-and-highlighter-seam` (Focus 4). Provenance:
Focus 3, Focus 4, Focus 5. The watcher-unsubscribe check (d) of the Focus 4
file is owned by `highlighter-watcher-unsubscribe-during-notify`.

## Merged property

`tokenize`, `tokenizeBlocks`, `retokenizeBlocks`, `renderSegments` and
`renderPreview` return normally for every input string (including nesting
depth up to 5000 and `marked`-hostile fragments), are deterministic, do not
mutate their inputs, and with `useHighlighter(null)` reproduce exactly the
no-highlighter output; an installed highlighter is called only for fenced
code with an info string, with its first word.

## Synthesis notes

- Why merged: Focus 4's totality, determinism and baseline checks run on
  the same Node surface and generator (with a depth knob) as Focus 3/5's
  no-throw check; D4 is the confirmed failure for both.
- Conflict on domain: Focus 4 proposed stating a documented depth bound
  (for example depth <= 100) as the domain and reporting violations past
  it separately; Focus 3/5 proposed an unconditional `Always`. Resolution:
  the catalog keeps the unconditional `Always`, since no depth limit is
  documented; a depth sweep reports the smallest throwing depth, and the
  owner's answer to the open question can narrow the domain later.
- A throwing highlighter (D5) is generated as a separate reported case;
  whether it must be contained is open.

## Open questions (merged)

After investigation (see Investigation Log):

- Is a thrown render an accepted limit (document a depth cap) or a
  defect? `(needs human input)`
- Should a throwing highlighter be contained? `(needs human input)`

Resolved: the overflowing stages are `marked`'s own blockquote/list
recursion and `renderRegionWithChildren` (not `buildLineMap`); `marked`
throws only as a stack overflow at depth (no other trigger in 40k hostile
samples), so the `inFencedCode` catch is not dead code. The cliff is
stack-size dependent, so the depth sweep must search for it rather than
hard-code 1500-2000.

## From `render-total-on-hostile-input` (Focus 3, Focus 5)

Focus 3 (Failure Recovery) and Focus 5 (Resource Boundaries). Scale probe.

### What led here

- D4 (sut-analysis 6a): `'>'.repeat(2000) + ' a'` and `'> '.repeat(2000) + 'a'`
  throw `RangeError: Maximum call stack size exceeded` from `renderPreview`;
  1500 is fine; `marked`'s lexer alone is fine, so the recursion is in container
  processing (`src/tokenizer.ts` `processContainerInline` / `buildLineMap`) or
  `src/live-preview.ts:renderRegionWithChildren` (~:382, recursive for nested
  containers, called from `renderBlockToken` ~:371).
- AGENTS.md: "`marked` throws on a few malformed inputs, in a full lex as well".
  `inFencedCode` catches it; `tokenizeBlocks` and `renderSegments` do not.
- No try/catch anywhere around `applyPreview()` (`src/index.ts:132`). The value
  setter, `commitInput`, undo/redo, reset/restore, list edits, `execCommand`
  handler and the rAF callback (`index.ts:215-219`) all call it.

### Failure scenario

A user pastes (or a page sets `value` to) a deeply nested blockquote or list.
`renderSegments` throws. In `value=` the exception propagates to the page
script after `lastHostText`/form value may or may not be updated (order depends
on the path). In `commitInput` the throw happens inside the capture `input`
listener, so `history.push`, `syncFormValue` and the re-dispatched `input` can
be skipped. In the rAF the frame is lost; `pendingRestyle` was cleared first
(`:216`) so later edits retry, but each retry rethrows.

### Key observations

- Depth threshold is around 1500-2000 `>` markers. A 2 KB paste crosses it.
- SSR (`MarkdownArea.render`) calls the same renderer, so a server render of
  user content can throw and fail the request.
- Whether `marked` can throw is open: no probe found a trigger in 30k+ samples.
  A generator that is hostile to `marked` (unbalanced brackets, HTML comment
  fragments, nested list/quote mixes at depth) is the way to try.

### Open questions

- Is a thrown render an accepted limit (document a depth cap) or a defect?
  If accepted, the property becomes "throws only above depth N and the element
  stays usable"; if a defect, the property is total (never throws).
  `(needs human input)` -- no cap is documented; see log.
- (resolved) Stage that overflows: both `marked` and `renderRegionWithChildren`.
- (resolved) `marked` throws only as a depth stack overflow.

### Instrumentation status vs existing-assertions.md

Missing. No SDK assertions exist. Bombadil `noUncaughtExceptions` (default
page property) would catch the uncaught rAF throw only if its generator
produced a 2 KB nested value, which its action set does not.

## From `pure-api-totality-and-highlighter-seam` (Focus 4)

Provenance: Focus 4.

### What and why

The exported pure API (`tokenize`, `tokenizeBlocks`, `renderPreview`,
`renderSegments`, `useHighlighter`, `watchHighlighter`, `prism`) has no stated
throw contract, yet every element write path calls it with arbitrary user
text and has no try/catch (`applyPreview`). Contract checks: (a) total on
all strings (no throw), (b) deterministic and non-mutating, (c)
`useHighlighter(null)` returns output to exactly the no-highlighter output,
(d) `watchHighlighter(cb)`'s returned function stops notifications (docstring:
"Returns a function that stops watching"), (e) the highlighter is called
only for fenced code with an info string and with its first word.

### Code paths

- `live-preview.ts:25-26` `currentHighlighter`, `watchers`;
  `useHighlighter` iterates a snapshot `[...watchers]` so a watcher
  unsubscribed by an earlier watcher is still called once (D19).
- `renderHighlightedFence` (~:239-275): no try/catch; a throwing highlighter
  throws out of `renderPreview` (D5).
- Deep blockquote nesting `'>'.repeat(2000) + ' a'` -> `RangeError: Maximum
  call stack size exceeded` (D4).
- `tokenizer.ts` `marked` can throw "on a few malformed inputs" (AGENTS.md).
- `prism.ts`: `Prism.highlight` throwing unguarded; loaders guarded.

### Failure scenarios

- Generator with depth knob: `'> '.repeat(n)`, nested lists, `<a `, `]:`.
- Highlighter returning `null`, throwing, returning different HTML each
  call, calling `subscribe` listener synchronously.
- Same input twice yields equal output with and without a stateless
  highlighter; with `useHighlighter(null)` afterwards, output equals the
  initial one.

### Open questions

- Which inputs are in the supported domain? No documented bound exists
  (README, ADRs, AGENTS.md checked), so the catalog keeps the unconditional
  `Always`; the depth sweep reports the smallest throwing depth.
  `(needs human input)`
- Should a throwing highlighter be contained? `(needs human input)` -- see
  Investigation Log of this file and `host-recovers-after-failed-restyle`.

### Instrumentation status

Missing; one unseeded no-crash fuzz exists in `test/tokenizer.ts:1101`.

## Evaluation refinements (2026-12-15)

Source: `evaluation/synthesis.md`. Applied to the catalog entry.

- Driver: Hegel-node. Run mode: CI-only.
- The depth sweep searches for the cliff per shape instead of a fixed depth. Two resolved questions (overflowing stage, does `marked` throw) dropped and folded into Why It Matters.

### Investigation Log

#### Is a thrown render an accepted limit (document a depth cap) or a defect?

- Examined: README (grep `depth|nest|limit|throw`), `docs/adr/` ADR-014, ADR-021, ADR-024, AGENTS.md, `.scratch/`, git log for "throw".
- Found: no documented depth or size cap anywhere. AGENTS.md only says "`marked` throws on a few malformed inputs, in a full lex as well". The only handling is the `try/catch` in `inFencedCode` (`src/tokenizer.ts:353-362`); `tokenizeBlocks`, `renderSegments` and `applyPreview` have none.
- Not found: any statement that a thrown render is accepted or a defect.
- Conclusion: `(needs human input)`; owner decides cap vs. total.

#### Which stage overflows: `buildLineMap` or `renderRegionWithChildren`?

- Examined: Node probe (bundled `src/tokenizer.ts`, `src/live-preview.ts`, Node 26.11.1, marked 18.3.0) calling `marked` `Lexer.lex`, `tokenize` and `renderPreview` over `'>'.repeat(n)+' a'` and `'> '.repeat(n)+'a'`; stack frames of the RangeError.
- Found: for `>` runs, `Lexer.lex` and `tokenize` succeed up to about n=2400-2800 while `renderPreview` overflows from about n=1600-2000 inside `renderRegionWithChildren` / `renderBlockToken` / `renderToken` (frames: `tokenSpanRange`, `renderBlockToken`, `renderToken`, `renderRegionWithChildren`; for `> ` runs at n=2200 also `within` via `Array.filter`). `marked`'s own `blockquote`/`blockTokens` recursion overflows at about 1700 (`> ` runs) to 2900 (`>` runs). `buildLineMap` is not in any overflow stack. Also `'> '.repeat(4000)` and `'1. '.repeat(2700)` (about 8 KB of input) throw. Nested indented lists of depth 2000 and `'- '`-nested lists to 2000 did not throw.
- Not found: a fixed cliff. The depth where it throws depends on the shape (`>` vs `> `) and the stack size, so D4's "1500 fine, 2000 throws" was one sample, not a constant. In this environment `'>'.repeat(2000)+' a'` rendered without throwing at the tokenizer stage and threw at the render stage only above about 1600-2000.
- Conclusion: resolved. Both `marked` and `renderRegionWithChildren` are overflow sources; the depth sweep must search for the cliff per shape.

#### Does `marked` throw for any string at all?

- Examined: 40,000 random strings of 1-40 fragments drawn from a hostile alphabet (`*`, `_`, `[`, `](`, `![`, `<a `, `<!--`, backticks, fences, `~~`, list/quote/heading markers, 4-space indents, tabs, `]:` definitions, NBSP, U+2028, lone surrogate, CRLF) through `renderPreview` and `tokenizeBlocks`; the nesting probe above.
- Found: 0 throws in 40,000 samples. The only throws are RangeError stack overflows at nesting depth (including from `marked`'s own recursion). So the `inFencedCode` catch is not dead code.
- Not found: any non-depth trigger.
- Conclusion: resolved. The throw class reduces to depth (stack overflow) within what the generator reaches.

#### Should a throwing highlighter be contained?

- Examined: ADR-021 (Decision and Consequences), `src/live-preview.ts` `renderHighlightedFence`, `src/prism.ts`, README highlighter section.
- Found: ADR-021 says the core trusts the output text and does not verify it, and names a trust boundary for markup; it says nothing about a highlighter that throws. No try/catch exists. A throwing highlighter was shown to leave the host recoverable (see `host-recovers-after-failed-restyle`).
- Not found: an intended contract for highlighter exceptions.
- Conclusion: `(needs human input)`.
