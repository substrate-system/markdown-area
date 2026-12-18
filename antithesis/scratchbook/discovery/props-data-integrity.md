# Focus 1 -- Data Integrity: property entries

Provenance: Focus 1. Source: sut-analysis.md sections 5-6, src/ read at HEAD 70de78a (identical to 1b71452).

All entries use Hegel (Node for pure modules, tapout browser for the element). Hegel `test/hegel/` already exists in the worktree; entries describe the surface and oracle, not that code.

### render-text-preserved -- renderPreview text equals value

| | |
|---|---|
| **Type** | Safety |
| **Property** | The system claims the text content of `renderPreview(v)` (tags stripped, entities decoded) equals `v` for every value (ADR-019, JSDoc, README); the property verifies it outside the documented exclusions. |
| **Invariant** | `Always`: `decode(stripTags(renderPreview(v))) === v` (and also per segment: the concatenated segment html text equals `v`). Always, not Sometimes, because every violation is silent value corruption once `applyPreview` writes it back. |
| **Antithesis Angle** | Faults here are adversarial text. Interleavings matter only through the element: every re-style writes this markup, so a gap mutates the value on the next edit and grows (1, 3, 7, 15 for `> > ` runs). |
| **Why It Matters** | ADR-019 makes `textContent` the value, so a renderer gap becomes the form submission. Probes (D1, D2) found a class wider than the documented one, plus a lone surrogate in output. |

**Open Questions:**

- Which gaps are intended limits? AGENTS.md lists reference links, `> > a\n> > b` and some nested empty list items; probes show a wider class (any `> > ` run over lines, `1. *`). `(needs human input)`
- Should `applyPreview` fall back to escaped plain text when text differs? Changes whether this is a renderer defect or an accepted limit.
- CRLF values: documented as misaligned; should the property run on LF-only or assert normalized equality? `(partial: normalization to LF assumed; renderer cuts by LF offsets)`

- Confidence: high
- Provenance: Focus 1
- Test surface: `renderPreview(v)`, `renderSegments(v)` from `src/live-preview.ts` (Node).
- Generator: Line-structured markdown: a per-line stack of container prefixes (`> `, `> > `, `>` no space, `- `, `1. `, `2) `, `- [ ] `, 2-4 space indents, tab) followed by inline atoms (`*`, `**`, `_`, `` ` ``, `[x](u)`, `![i](p)`, `<!--`, `<a `, URLs, `]:` lines, setext `---`/`===`), plus NUL, NBSP, astral emoji, lone surrogates. Flat token alphabets miss D1 (40k clean vs 20 in 30k). Run twice: with all inputs (expected to fail, report) and with a filter that drops the documented 6c classes (`]:` definitions, `> >` multi-line, CRLF).
- Oracle: Independent: an HTML text extractor written in the test (strip `<...>` outside attribute quotes, decode `&amp; &lt; &gt; &quot; &#39;` and numeric), compared to the input string. Secondary: idempotence, `text(renderPreview(text(renderPreview(v)))) === text(renderPreview(v))` detects growth.
- Evidence: properties/render-text-preserved.md

### token-ranges-bounded-and-flat -- Token ranges are in bounds, ordered, non-overlapping

| | |
|---|---|
| **Type** | Safety |
| **Property** | The system claims tokens lie within the value, are well-formed (`start <= end`), ordered and non-overlapping (AGENTS.md "flat list non-overlapping", test names "ranges within value bounds"); the property verifies it. |
| **Invariant** | `Always`: for every token t of `tokenize(v)`: all of `t.markers` and `t.text` satisfy `0 <= start <= end <= v.length`; flattening markers, text and children by start gives a non-overlapping sequence. Always: consumers (highlighter slice, `inFencedCode`, patch offsets) trust the ranges. |
| **Antithesis Angle** | Adversarial text only; no interleaving. |
| **Why It Matters** | Out-of-range ranges (D3: `"*"` marker `{0,2}`, `"#"` text `{2,1}`) are the root cause of several render text gaps and feed highlighter code slices. |

**Open Questions:**

- Is a range past the end or inverted allowed by contract? `Token` states no bounds. `(needs human input)`
- Do ranges count CRLF as one char (documented) -- run on LF-only values or normalize first? `(partial: documented for CRLF; LF-only assumed)`

- Confidence: high
- Provenance: Focus 1
- Test surface: `tokenize(v)`, `tokenizeBlocks(v)` from `src/tokenizer.ts` (Node).
- Generator: Same line-structured generator as render-text-preserved, short values weighted heavily (1-6 chars of marker punctuation: `*`, `#`, `-`, `1.`, `>`, `[`, tabs, leading spaces) because D3 triggers are 1-5 characters. Include tabs after indentation and `[x]` link shapes.
- Oracle: Self-contained arithmetic oracle over the token tree (no second implementation needed): bounds, `start<=end`, and sibling non-overlap on the sorted flattened ranges.
- Evidence: properties/token-ranges-bounded-and-flat.md

### blocks-tile-value -- Block ranges tile the value exactly

| | |
|---|---|
| **Type** | Safety |
| **Property** | The system claims `tokenizeBlocks(v)` block ranges tile the value (first start 0, each end is the next start, last end is `v.length`, empty value gives no blocks) and `tokenize(v)` is their concatenation. |
| **Invariant** | `Always`: for all v: `blocks[0].start===0`, `blocks[i].end===blocks[i+1].start`, `blocks.at(-1).end===v.length`, `blocks.length===0` iff `v===""`, and `tokenize(v)` deep-equals the concatenation of block tokens (with `tokenStart` offsets). Also per segment: `renderSegments(v)` ranges tile. |
| **Antithesis Angle** | Adversarial text; value includes CRLF and CR where `end` offsets are in the value as given. |
| **Why It Matters** | A silently skipped block (`indexOf(block.raw)` miss, `tokenizer.ts:82`, C14) would break tiling and drop text; `patchHost` diffs by block range, so tiling is its precondition. |

**Open Questions:**

- Does CRLF/CR keep tiling in as-given offsets while tokens use normalized offsets? Needs generated CRLF cases. `(partial: documented; not probed)`
- Can `indexOf(block.raw, offset)` miss for any marked output (C14)? No probe found one in 50k+ samples.

- Confidence: high
- Provenance: Focus 1
- Test surface: `tokenizeBlocks`, `tokenize`, `renderSegments` (Node).
- Generator: Line-structured generator plus CR/CRLF mixes, trailing whitespace-only lines, NBSP-only lines, blank-line runs, tabs, setext underlines, HTML blocks, lists with lazy continuation.
- Oracle: Arithmetic tiling check; `tokenize` vs concatenation differential.
- Evidence: properties/blocks-tile-value.md

### incremental-chain-equals-full -- Chained incremental render equals full render

| | |
|---|---|
| **Type** | Safety |
| **Property** | The system claims `rerenderSegments` and `retokenizeBlocks` give exactly what a full render gives ("the full render is the oracle", ADR-024); the property verifies it over chains of edits through the cache, not one edit from a fresh render. |
| **Invariant** | `Always`: carrying `segs_k` forward, `segs_{k+1} = rerenderSegments(v_k, segs_k, v_{k+1})` deep-equals `renderSegments(v_{k+1})` for every step of a 50-300 edit chain; and `retokenizeBlocks(v_k, blocks_k, v_{k+1}).blocks` deep-equals `tokenizeBlocks(v_{k+1})` with `head`/`tail` blocks being the old ones. Run plain and with a deterministic highlighter installed. |
| **Antithesis Angle** | The element chains cached segments across frames and across history steps (undo jumps arbitrarily); stale cache after skipped frames is an interleaving. Pure-module chaining models it. |
| **Why It Matters** | A mismatch means the DOM styling diverges silently from a full render; and a wrong `head`/`tail` reuse can duplicate or drop text. Every incremental rule was added after a failure. |

**Open Questions:**

- Does drift appear only when chained (a stale shifted `tail` block feeding the next edit)? Unprobed: 110k single edits found 0. `(partial: single-edit 0 mismatches)`
- Is `OPEN_A_TAG = /<a /i` complete (misses `<a\t`, `<a\n`) if those set `marked` `inLink`? (C13)
- Edits are generated near rule triggers (`]:`, empty list item, `#word`+setext, `<a `); how common must a trigger be for the test to bite? AGENTS.md: rule must fail when disabled.

- Confidence: medium
- Provenance: Focus 1
- Test surface: `retokenizeBlocks`, `rerenderSegments`, `renderSegments`, `useHighlighter` (Node).
- Generator: Edit-script generator: start from the line-structured generator, then each step inserts, deletes or replaces a random slice, biased to line starts/ends, blank lines, fences, `]:`, `<a `, setext underlines, empty `- `, `\r`. Also undo-style jumps: next value drawn from an earlier chain value. Include CR values (lexed incrementally, rendered in full).
- Oracle: Differential against the full path (`renderSegments`/`tokenizeBlocks`) on the same final value; deep equality on start, end, tokenStart, tokens and html.
- Evidence: properties/incremental-chain-equals-full.md

### ssr-markup-matches-client -- Server-rendered markup equals client markup and hydrates losslessly

| | |
|---|---|
| **Type** | Safety |
| **Property** | The system claims `MarkdownArea.render` produces the same spans the browser would (ADR-011, ADR-019); the property verifies SSR markup equals `renderPreview(normalizeAndTrim(children))` and that text(SSR output) equals the client value after hydrate. |
| **Invariant** | `Always`: `render({}, {children:v})` markup equals `renderPreview` of the normalized value (CRLF -> LF, one leading newline dropped), and `hydrate(text(ssr(v))) === normalizeAndTrim(v)` (no second leading-newline drop). |
| **Antithesis Angle** | Boundary between server and first client paint; no faults, text classes only. |
| **Why It Matters** | First paint inherits every renderer gap and the double leading-newline drop (D15): `children:"\n\n# T"` renders `"\n# T"` then hydrates to `"# T"`. |

**Open Questions:**

- Is the double leading-newline drop known? Ticket 01 keeps markup trimming "unchanged" and does not mention hydration. `(needs human input)`
- Does `render` wrap the value in the host element or return spans only? Determines how the oracle strips the host. `(partial: test/ssr.ts shows the shape)`

- Confidence: medium
- Provenance: Focus 1
- Test surface: `MarkdownArea.render({}, {children})` from `src/index.ts` (Node, bundled like `test/ssr.ts`); for hydration, the element in browser (`extractDefault`).
- Generator: Values with leading `\n` runs (0-3), CRLF/CR, plus the line-structured generator; include `<`, `&`, quotes, NBSP, emoji.
- Oracle: Differential: SSR vs `renderPreview(normalizeAndTrim(v))`; round-trip through a text extractor. For hydration, a browser case creating the host with the SSR text as its child.
- Evidence: properties/ssr-markup-matches-client.md

### prism-adapter-preserves-text -- Prism adapter output text equals code, including NBSP and entities

| | |
|---|---|
| **Type** | Safety |
| **Property** | The system claims highlighter HTML text equals the code (ADR-019, ADR-021) and the adapter re-inserts NBSP that Prism encodes to spaces; the property verifies it for the shipped adapter. |
| **Invariant** | `Always`: for every `code` and loaded language `l`, `text(prism(loaders).highlight(code, l)) === code` or the result is `null`; and `restoreNbsp` terminates. Always: a mismatch corrupts the value through `renderHighlightedFence`, which splices the HTML verbatim. |
| **Antithesis Angle** | Async grammar load: highlight before load returns null, after settle returns HTML; an interleaving is "load settles between two renders". |
| **Why It Matters** | NBSP rewritten to a space changes the submitted value silently; an infinite loop in `restoreNbsp` hangs the page. |

**Open Questions:**

- Can `restoreNbsp` loop forever on `&` with no `;` or `<` with no `>` (indexOf returns -1, +1 = 0)? Unreachable via Prism output today; unverified. `(partial: code-read, not probed)`
- Do Prism grammars ever emit numeric entities, making the adapter diverge from textLength (see dom-matches-render-after-edits)?

- Confidence: medium
- Provenance: Focus 1
- Test surface: `prism(languages)` from `src/prism.ts` (Node; grammar loaders via package specifiers `prismjs/components/...`, clike before javascript); `.highlight(code, lang)` after `await load(lang)`.
- Generator: Code strings over alphabet: ASCII, `<`, `>`, `&`, `"`, `\u00a0`, `\u00a0` runs, tabs, newlines, emoji, JS/markup/CSS snippets; languages `javascript`, `css`, `markup`, `unknownlang`.
- Oracle: Independent HTML-to-text extractor (strip tags, decode entities) compared to input code. Also differential `restoreNbsp` behavior: text with NBSP equals text without NBSP except NBSP positions.
- Evidence: properties/prism-adapter-preserves-text.md

### maxlength-never-exceeded-no-split -- User input never exceeds maxlength and never splits a surrogate pair

| | |
|---|---|
| **Type** | Safety |
| **Property** | The system claims typed and script edits beyond `maxlength` are cut (textarea-like), keeping surrounding text and never splitting a surrogate pair; the property verifies the cut result length and pair integrity across edit shapes. |
| **Invariant** | `Always`: after any user or script edit that did not start over the limit, `value.length <= max` (UTF-16 units), the value contains no lone surrogate that the pre-edit value lacked, and the value equals a `<textarea>` twin for the same edit. Always, because Bombadil `maxlengthHolds` is the only existing check. |
| **Antithesis Angle** | Edit ordering: `selectionchange` queued after the edit; typing over a selection when nothing fits; paste/drop/list/format/undo paths that may bypass the limit check; composition. |
| **Why It Matters** | Over-limit text breaks form constraints and splitting a pair submits a lone surrogate (invalid Unicode in the form body). |

**Open Questions:**

- Does `limitEdit` exceed `max` by one when surrounding text already splits a pair (`head--`/`tail--`, C16)? `(partial: code-read)`
- Do list Enter, formatting and undo paths enforce maxlength? D17 shows unwrap refused over maxlength, so a path is checked, but others are not enumerated.
- Textarea twin for typing over a selection requires waiting a task after caret moves (AGENTS.md); is a twin comparison valid for all edit shapes? `(partial: documented divergence for script-set over-long values)`

- Confidence: medium
- Provenance: Focus 1
- Test surface: Element in browser: `value`, `maxlength`, `setSelectionRange`, `userEdit` (original `execCommand` captured before wrapper), `document.execCommand` for script edits; Enter/format key paths. `limitEdit` is unexported, so it is exercised through `commitInput`.
- Generator: Random value (ASCII + emoji + CJK, up to 12 chars), `maxlength` 0-10, selection range over it, inserted text (1-6 chars incl. astral, newline), edit kind (typing via `userEdit`, `execCommand` insertText). Seed values at exactly max, max-1 with a pair straddling the limit.
- Oracle: Textarea twin (same maxlength, same selection, same insert) plus pure model: `cut(insert, room)` with pair rounding. Invariants `length<=max` and `no new lone surrogate`.
- Evidence: properties/maxlength-never-exceeded-no-split.md

### form-value-tracks-value-all-paths -- FormData equals the value after every write path

| | |
|---|---|
| **Type** | Safety |
| **Property** | The system claims the form value tracks the value after every change and named enabled hosts contribute `[value]` to `FormData`; the property verifies it across every write path, with an independent model of the expected value. |
| **Invariant** | `Always`: after each op in a mixed sequence (typing, execCommand, `value=`, `setRangeText`, undo, redo, reset, restore, Enter list, format, `setAttribute("name")`), `FormData.getAll(name)` is `[model]` for a named enabled host, or `[]` unnamed/disabled, where `model` is a pure string model of the op, not `textContent`. Always. |
| **Antithesis Angle** | Reordered events (frame timing, queued selectionchange), attribute churn (`name` after setup, D10), and page `input` listeners that re-edit (D11). |
| **Why It Matters** | The form submits this value; D10 shows a field left out of `FormData` after `setAttribute("name")`, D11 shows FormData `a--` against value `a\u2014`. |

**Open Questions:**

- Is `name` meant to be reactive? Attribute observer lacks `name` (`index.ts:~1193`). `(needs human input)`
- Does the model need to account for normalization (CRLF -> LF, leading newline drop on setter but not restore)? Document per path in the model. `(partial: README:251)`
- Compare against `textContent` can never fail (value is textContent); the model must be independent.

- Confidence: high
- Provenance: Focus 1
- Test surface: Element in browser: `new FormData(form)`, `value`, `setRangeText`, `form.reset()`, `userEdit`, key events, history restore not simulable (call `formStateRestoreCallback` via a test seam is not available -- skip restore or use `internals`).
- Generator: Op alphabet with weights; text pool with NBSP, emoji, `\r\n`, leading `\n`; name set before and after setup; disabled toggling; 1-2 hosts.
- Oracle: Pure model: apply op semantics to a string; the textarea twin gives value, FormData gives submission. Compare `FormData.getAll(name)`, `el.value` and twin value.
- Evidence: properties/form-value-tracks-value-all-paths.md

### undo-redo-restores-value-and-selection -- Undo/redo restore exact value and selection

| | |
|---|---|
| **Type** | Safety |
| **Property** | The system claims undo and redo restore the value and the selection (README, ADR-025, AGENTS.md "Undo history"); the property verifies it with a reference model of the stack across mixed edits, including no spurious no-op steps and that undo^k then redo^k returns to the same state. |
| **Invariant** | `Always`: pure level -- for a pushed entry `e_i` (value, selStart, selEnd) with `before_i`: after `undo()` the returned value equals `e_{i-1}.value` and selection equals `before_i` (else `e_i` selection), after `redo()` equals `e_i` with post-edit caret; `undo^k redo^k` is identity; push after undo truncates redo; `clear()` makes `undo()` return null. Element level -- after undo of a typed edit the host value and `selectionStart/End` equal those captured before the edit. |
| **Antithesis Angle** | Clock: stubbed `Date.now()` including backward steps (C12) and 500 ms boundaries; selectionchange lag; IME as separate commit per intermediate string (C3). |
| **Why It Matters** | Lost, merged or skipped steps and wrong carets are the densest historical fix cluster; D6 shows a no-op step and aliasing. |

**Open Questions:**

- Is pushing a value equal to current a no-op or a step? D6 shows a step; commitInput guards maxlength no-ops only. `(needs human input)`
- Should `redo()`/`undo()` return copies? Aliasing lets a caller mutate internal history (D6).
- Element-level oracle needs a wait of one task after caret moves before `userEdit` (AGENTS.md); generator must insert those waits.

- Confidence: high
- Provenance: Focus 1
- Test surface: Pure: `new UndoHistory`, `push`, `undo`, `redo`, `current`, `clear`, static `groupTimeout` (save/restore; stub `Date.now`). Element: `userEdit`, `setSelectionRange`, keydown Ctrl+Z, `beforeinput historyUndo`.
- Generator: Pure: op sequence of push(kind typing/other, with/without `before`), undo, redo, clear, tick(ms in {0,1,groupTimeout-1,groupTimeout+1,-100}); entries with random selections; typed single chars, spaces/newlines, emoji, multi-grapheme inserts. Element: typed chars at random caret positions, undo/redo interleaved.
- Oracle: Reference model: an explicit array of states with grouping rules written from the README/AGENTS description (typing group iff last kind typing, caret not moved, within timeout, no boundary char, not bulk); compare `current()` and returned entries after every op. Element: snapshot (value, selection) before each edit; after undo compare.
- Evidence: properties/undo-redo-restores-value-and-selection.md

### dom-matches-render-after-edits -- Host DOM equals renderPreview(value) after any edit sequence

| | |
|---|---|
| **Type** | Safety |
| **Property** | The system claims after any sequence of edits the host DOM, serialized without the line-end `<br>`, equals `renderPreview(value)` and `textContent === value` (ADR-023, AGENTS.md); the property verifies patch accounting, including with a contract-conforming adversarial highlighter. |
| **Invariant** | `Always`: after each op and a double-rAF wait, `serializeNodes(contentNodes(el)) === renderPreview(model)` and `el.value === model`, for model values that renderPreview preserves (filter out render-text-preserved failures), with no highlighter, or with a highlighter whose output text equals the code but uses named/decimal/hex entities and attributes containing `>`. |
| **Antithesis Angle** | Frame timing: a second edit before the rAF fires; edits that leave markup equal (paste same text); page `textContent` writes; MutationObserver under-report (C4). |
| **Why It Matters** | `patchHost` writes only a dirty range; an offset miscount deletes or duplicates text outside it (D16: the `\n\n` after a fence deleted; D14 NUL). |

**Open Questions:**

- Does the Highlighter contract allow numeric entities? If yes, `textLength` miscounts `&#128512;` (D16). `(needs human input)`
- Is `touchedSpan` stale-sibling under-report (C4) reachable by user input rather than only page scripts?
- NUL and highlighter output not string-matching the serializer (Prism leaves `>` and `"`): which values must the test exclude?

- Confidence: medium
- Provenance: Focus 1
- Test surface: Element in browser: `value=`, `userEdit`, `execCommand`, `serializeNodes`, `contentNodes(el)`, `useHighlighter(h)` with an adversarial stub (reset with `useHighlighter(null)`).
- Generator: Edit scripts over line-structured values (block-aligned inserts/deletes, fence edits, Enter at span ends, multi-line paste) with 0-2 rAF waits between ops; adversarial highlighter returning entity-encoded text for fenced blocks.
- Oracle: Independent: pure model string for the value; `renderPreview(model)` as the markup oracle (valid only where render-text-preserved holds); text(serialize) vs model for the weaker invariant that always applies.
- Evidence: properties/dom-matches-render-after-edits.md
