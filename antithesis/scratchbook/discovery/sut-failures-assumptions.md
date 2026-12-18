# SUT discovery: Failure modes (Focus 8) and Unproven assumptions (Focus 11)

Probes were throwaway esbuild bundles of `src/tokenizer.ts` and
`src/live-preview.ts` run in Node with a seeded generator (30k random
values from a markdown-token alphabet, plus targeted cases). No source or
test file was changed.

## Focus 8: Failure and degradation modes

### F1. Render path has no error handling (CONFIRMED for two triggers)
`applyPreview()` (src/index.ts:132) calls `rerenderSegments` /
`renderSegments` with no try/catch. Only `inFencedCode()`
(src/tokenizer.ts:354-360) catches `marked` errors, returning `false`.
`lexBlocks` (tokenizer.ts:77) calls `Lexer.lex` bare, so any throw from
`marked` or from our code propagates out of `commitInput`, the `value`
setter, undo/redo, reset/restore, and `scheduleRestyle`'s rAF.
- Confirmed: `'>'.repeat(2000) + ' a'` (also `'> '.repeat(2000)+'a'`)
  throws `RangeError: Maximum call stack size exceeded` from
  `renderPreview`. `marked`'s `Lexer.lex` alone is fine on it, so the
  recursion is in our container processing / `renderRegionWithChildren`.
  1500 levels is fine. Pure-function probe: yes (depth as generated int).
- Confirmed: a highlighter whose `highlight()` throws makes
  `renderPreview` throw (live-preview.ts:257, no guard). Same for
  `Prism.highlight` throwing inside the adapter (prism.ts:~120); only the
  loader (prism.ts:97-99) is guarded. Probe: yes, install a stub
  highlighter (remember `useHighlighter(null)` afterwards).
- State consequence to check in a browser test: `applyPreview` throws
  before `rendered = next`, `lastHostText` not updated, history not pushed,
  `input` not dispatched; host DOM keeps the browser's raw edit.
- Not reproduced: `marked` throwing at all. 30k random inputs gave zero
  throws in the render path (AGENTS.md says a few exist; trigger unknown).

### F2. Malformed highlighter output breaks text-equality invariant (CONFIRMED)
`renderHighlightedFence` (live-preview.ts:239-275) splices the highlighter
string in verbatim. A highlighter returning `ZZZ` (text differing from
`code`) yields markup whose text is not `value`; `'<b>x</b'` (unterminated
tag) is also emitted raw. Nothing validates `textContent === code`. In the
browser this desyncs `host.textContent` from `value`/`lastHostText`.
ADR-019 says the highlighter must preserve text; it is a contract with no
enforcement. Probe: yes (stub highlighter; compare tag-stripped,
unescaped HTML to value).

### F3. Prism adapter paths (prism.ts)
- Loader reject -> `settle(loader,false)`; language stays unready,
  `highlight` returns null each call and `startLoad` returns the cached
  failed promise (`loads.get(loader)`), so a failed load is never retried.
  Check: `status.get(lang) !== 'ready'` -> `startLoad` every call: is the
  rejected promise memoized forever? (yes per `loads`). Probe: Node, yes.
- `restoreNbsp` (prism.ts:~35-60): `html.indexOf('>', i) + 1` yields 0 if
  no `>` exists, making `i = 0`: infinite loop on malformed highlighter
  HTML containing a bare `<` or `&` with no closing `>`/`;`. Prism escapes
  `<` as `&lt;`, so unreachable via Prism today, but reachable for any
  caller of the exported helper path with NBSP in code. Unverified by
  running; flagged as a hang candidate (needs NBSP in code plus malformed
  html). Probe: yes, with timeout guard.
- Prism `encode` rewrites other characters? Only U+00A0 noted; a generated
  test over all code points versus `restoreNbsp` text equality is cheap.

### F4. Token ranges outside the value / negative (CONFIRMED)
Generated check "every marker/text range satisfies 0<=start<=end<=len":
- `"    *"` (indented code): fenced-code token has `text {6,6}` and marker
  `{0,5}` on a 5-char value: `text.start` > value length.
- `"\t [x]- [x]> é</a>a</a>"`: text `{23,23}` beyond length.
- Bare reference link with a definition (`"``[x]: u\n \r\n[x]: u\n\n\n"`,
  `"===\n\n[x]: u\n\r[x]    "`): link token `text {3,1}` (start > end) and
  a marker starting before the block. These match the documented
  "reference link / indented code" oddities but the docs only say markup
  length differs; ranges can actually be invalid. `value.slice` with
  inverted ranges silently yields empty or wrong strings, so highlighter
  input and `markerSpan` slices degrade silently.
  Probe: yes, pure; this is a ready-made property (ranges well-formed).

### F5. Text preservation fails for reference links (CONFIRMED, documented)
`renderPreview(v)` text != `v` when a `[x]` reference-style link has a
definition (`"[x]: u\n*<!-- c -->[x]: u\n--- éb"` gives `...>[[>[x]...`).
The doc says so; CRLF variants also grow extra characters
(`"``[x]: u\n \r\n[x]..."`). Violates the `renderPreview` JSDoc "text
content equals `value`". Index.ts is protected only by the DOM-path test
skipping these values. Probe: yes; the property must be stated with the
documented exclusion, and the exclusion itself is a testable boundary.
No other text-equality violation found in 30k inputs excluding `]:`.

### F6. Incremental vs full render (NO violation found)
`rerenderSegments(prev, segs, next)` equal to `renderSegments(next)` over
30k random edits (replace/insert at random point, values heavy in `]:`,
`<a `, setext, fences, lists, CR/CRLF, NBSP). No counterexample, but the
generator produced small values (<=14 fragments); full-lex fallbacks hid
many cases. A property with larger values and edit locations biased to
block boundaries is still worth Hegel time.

### F7. Caret / selection degradation (browser only)
- `findPosition` (selection.ts:105-130): offset greater than the text
  length silently returns `{root, contentEnd}`; no clamp or error.
  `restoreCaret` after maxlength trimming (index.ts:~660) relies on
  `limited.caret` being valid.
- Selection on element node (`(host,1)` after deleting after final `\n`):
  documented; saveCaret converts. Browser-only (needs Chromium).
- `getSelection()` inside the script-edit handler (index.ts:~612) is read
  before the command; if the selection is outside the host, `sel.start`
  /`end` meaning is undefined. Unverified.
- `watchEdits()` / MutationObserver foreign edits: browser only.

### F8. maxlength vs surrogates / graphemes
`limitEdit` (index.ts:1368-1415, not exported, pure) counts UTF-16 code
units, as textarea does, and avoids splitting surrogate pairs via
`splitsPair`. Combining marks, ZWJ sequences, and regional-indicator
pairs can be cut mid-grapheme (matches textarea behavior, so not a bug
unless the contract is graphemes). `head--`/`tail--` adjustments widen
`inserted`, which can make `room` computed against a bigger `inserted`
than the surroundings count: result may exceed `max` by 1 only if
surrounding text already splits a pair (untested). Not exported: a Node
probe needs a bundle trick (esbuild export of the function via a temp
entry that re-exports from source text) or moving it; flag for the
property author. Candidate properties: `result.length <= max` when
`prev.length - removed <= max`; no lone surrogate introduced; unchanged
text outside the edit preserved.

### F9. Intl.Segmenter absence
history.ts:21 falls back to `[...text].length` (code points, not
graphemes) when `Intl.Segmenter` is missing; ZWJ emoji then count as many
graphemes and group differently from the documented rule. Probe: pure
(`graphemes` is private; test via `UndoHistory.push` kinds).

## Focus 11: Unproven assumptions

| # | Assumption | Location | Breaks when | Node probe |
|---|---|---|---|---|
| A1 | `source.indexOf(block.raw, offset)` finds the block where marked produced it | tokenizer.ts:81 (`if at===-1 continue` silently skips) | marked normalizes text in raw (tabs, `\r`, trailing space, entity-ish); block dropped silently, then range tiling is off | yes; check tiling `blocks[i].end===blocks[i+1].start` and first start 0, last end = len. 30k runs: tiling held |
| A2 | Inline `raw` can be located by `indexOf(child.raw, cursor)` | tokenizer.ts:603, 817, 867, 1003, 1083 | repeated identical child text (documented as nested blockquote duplication `> > a\n> > b`); first-copy mapping | yes |
| A3 | First `](` in raw ends link text | tokenizer.ts:732, 1176 (images use `altEnd`) | linked image `[![alt](a.png)](b)` (documented splits early) | yes |
| A4 | `altEnd` bracket pairing equals marked's | tokenizer.ts:1290 | escapes inside code spans, `<`-autolinks, `]` in HTML attributes | yes; compare with marked's image token `text` |
| A5 | CRLF counts as one char in token offsets | tokenizer.ts:62 (normalize), toBlocks | lone `\r` becomes `\n` (1:1) fine; `\r\n` maps 2->1; markup cut by token offsets so markup is misaligned for CRLF (documented). Highlighter slice uses token offsets against the raw value | yes; property: text preserved for CRLF values |
| A6 | `retokenizeBlocks` rules complete | tokenizer.ts:137-300, 239 | untested triggers: link reference via other syntax, HTML block `<div>` with blank-line behavior, footnotes, tables with trailing blank, front matter, `[x]:` with leading spaces handled by `]:` | yes; differential vs full; no counterexample in 30k small cases |
| A7 | Full-lex triggers list (`]:`, empty list item, `#word` + setext, `<a `) is the full set of non-local marked state | tokenizer.ts:226-245 | any other cross-block marked state: `inLink` for `<a ` also case-insensitive `<A\t`/`<a\n`; `OPEN_A_TAG = /<a /i` misses `<a\t` and `<a\n` and `<a>` | yes; generate `<a\t href>` before a bare URL |
| A8 | Token ranges are valid (0<=start<=end<=len) | all of tokenizer.ts | CONFIRMED VIOLATED (F4) | yes |
| A9 | `renderPreview` text equals value | live-preview.ts:104-111 | CONFIRMED VIOLATED for reference links (F5) | yes |
| A10 | Highlighter returns HTML whose text equals its input | live-preview.ts:257 | CONFIRMED unenforced (F2) | yes |
| A11 | Renders never throw / recursion depth bounded | live-preview.ts, tokenizer.ts | CONFIRMED: 2000-deep `>` throws RangeError (F1) | yes |
| A12 | `processCode` closing-fence rule matches marked | tokenizer.ts:453-520 | fence in container, longer closing fence, tildes, closing fence with trailing text/tabs, info strings containing backticks (``` ```a`b ``` is not a fence in marked) | yes; compare fenced-code token close marker presence with marked's `code` token raw |
| A13 | `buildLineMap`/`mapStrippedOffset` | tokenizer.ts:524-590 | lazy continuation lines (`> a\nb`), tab-indented prefixes (`>\ta`), `>` without space, list continuation with fewer spaces, CRLF; mapping must be monotonic and land on the same character | yes; property: for every child token, `value.slice(text)` (after un-stripping) equals child text |
| A14 | Segment markup length equals range length | live-preview.ts (limitOf, patch.ts DOM offsets) | documented NOT true; patch.ts uses text-length of markup instead. Property: sum of segment text lengths == value length (holds except F5) | yes |
| A15 | Intl.Segmenter exists | history.ts:21 | old runtimes (F9) | partial |
| A16 | UTF-16 code units for all offsets | index.ts limitEdit, selection.ts | astral chars: offsets are units; a caret between surrogate halves | yes for pure parts |
| A17 | Stale `previous` blocks match `previousValue` | retokenizeBlocks contract | caller passes cache from before a direct DOM write; probe with mismatched args returned a single-block result with head=tail=0 without error (silently wrong, not detected). Browser invariant, not Node | partial |
| A18 | Lone `\r` handling | normalize at tokenizer.ts:50 vs index.ts `normalizeNewlines` | value setter normalizes? textContent from DOM never has CR | yes |

## Areas examined
src/tokenizer.ts (lexBlocks, toBlocks, inFencedCode, altEnd, token range
properties), src/live-preview.ts (renderSegments, renderHighlightedFence),
src/prism.ts (startLoad, highlight, restoreNbsp), src/history.ts
(Segmenter fallback), src/index.ts (applyPreview, commitInput, limitEdit,
script-edit handler), src/selection.ts (findPosition). Empirical: 30k
seeded random values for text preservation, range validity, tiling and
incremental-vs-full; targeted depth, highlighter throw/malformed cases.
Not examined deeply: patch.ts, history.ts grouping, form lifecycle, and
all browser-only behavior (MutationObserver, IME).

## Assumptions
- My generator draws 1-14 fragments from ~40 tokens; absence of
  counterexamples for F6 means "none in small inputs", not proof.
- Text-equality checks use a regex un-escape of `<tag>` and four entities;
  Prism-style highlighted output is not covered.
- The 2000-deep recursion limit depends on Node stack size; browsers
  differ (Chromium default stack is similar order of magnitude).

## Open questions
- Which inputs actually make `marked` throw (AGENTS.md claims some)?
- Is a thrown render in the browser recoverable (does the next edit
  work), and what does the host DOM look like afterwards?
- Is the reference-link invalid range (`text {3,1}`) reachable through the
  browser, and does `patchHost` handle it, or is it masked by the
  full-render fallback?
- `OPEN_A_TAG = /<a /i`: confirm whether `<a\t`, `<a\n` and `<a>` also
  set marked's `inLink`, so full-lex needs widening (not run).
- Should `limitEdit` be exported (or moved) so a Node property can reach
  it?
