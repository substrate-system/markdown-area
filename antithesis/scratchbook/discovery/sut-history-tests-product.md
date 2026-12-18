# SUT discovery: bug history, test strategy, product context

Foci 6 (Bug History and Density), 7 (Existing Test Strategy), 10 (Product Context).
Repo: /Users/nick/code/markdown-area, branch `wip`, HEAD 1b71452. Scope: this directory only.
Sources: git log (210 commits, 45 with fix/bug wording), `.scratch/`, AGENTS.md, test files, package.json.

Validation note: ticket and commit text is a lead. Items marked "(code-confirmed)" were tied to a
fix diff stat or an AGENTS.md rule that describes the current code. Items marked "(lead)" rest on
commit/ticket text only.

## Focus 6: Bug history and density

### Timeline
- 2026-11-23..29: initial build, 0.0.1-0.0.3. No bug-fix commits by name.
- 2026-12-13: incremental-restyle spec (ADR-022/023/024): segments, skip-unchanged write, patchHost,
  incremental tokenize. Two same-day review fixes: 45ddb35 (full lex when value holds inline `<a>`),
  b7efec4 (do not start a lex after the tail of a non-blank line). These are the incremental
  boundary rules in AGENTS.md "Incremental tokenize and render". (code-confirmed: both rules are
  listed there.)
- 2026-12-14: long-form-editing spec (prevented keydowns, element type, execCommand exactness, own
  undo step per script insert, image/comment tokens in containers, nested list offsets).
  real-testing spec (real keyboard run): unclosed fence last char (9747364), undo caret
  (d799734, c700e86, c9654be), redo vs undo selection (7b10522), aria-required (0f80605, 8702ad7).
- 2026-12-14..15: property-test discovery pass on a separate branch `proptest-discovery` produced 16
  `fix/*` branches; coordinator crashed; `land-fix-batch` spec merged them into `wip`
  (`.scratch/land-fix-batch/spec.md`). Review of that merge range d4a092d..3a8397c: "no findings"
  (`.scratch/land-fix-batch/review.md`) -- weak evidence, it is an agent review, not a test result.
- Open follow-ups (`.scratch/fix-batch-followups/`, all ready-for-agent, NOT fixed in src):
  1. value/defaultValue setters drop a leading newline (src/index.ts `normalizeAndTrim()` call sites).
  2. Undo history lost on remove + re-insert (teardown `ctx.onCleanup`, `wasSetUp`).
  3. `inFencedCode` lexes the whole value on every list Enter (16 ms @10KB, 88 ms @500KB) -- a perf
     issue, relevant to timing/liveness properties.
  4. Property oracle for `setRangeText` passes the textarea clamped offsets (test-side only).

### Where bugs clustered (by touched files across all commits, excluding `_orig`)
test/index.ts 44, src/index.ts 39, src/tokenizer.ts 16, test/live-preview.ts 14, test/tokenizer.ts 13,
src/live-preview.ts 12, src/index.css 7, test/history.ts 6, src/selection.ts 6, src/history.ts 6.
src/index.ts (1467 lines) is by far the densest: every fix batch touches it.

Mechanism clusters, with fix commits (file stats from `git show --stat`):

1. Undo history grouping and caret
   - Typing group not ended by undo/redo: 259246f/0369abd/ (src/index.ts, history.ts). AGENTS.md: "`undo()` and `redo()` end the typing group".
   - Undo restores wrong caret: d799734 (index.ts +20), c700e86 (select-all delete, same-task edit), c9654be (keep tracked selection current after every commit, `rememberSelection()`), 7b10522 (history.ts: post-edit caret for redo must not overwrite pre-edit `before`).
   - Script edit is its own undo step: 88e0d0f; emoji from script kept out of typing step: 6583631 (grapheme rule).
   - History not cleared on form reset/restore: d75d9cc/3981798.
   - maxlength-truncated edit not pushed to history: f28b83f.
   - Regression targets: any new path that commits an edit and places the caret without calling
     `rememberSelection()`; any code that writes `entry.selStart` over the pre-edit selection;
     `UndoHistory.push` with and without `before`.
2. maxlength / minlength
   - Cut tail of value instead of the inserted text: 4d7f69b (index.ts +84, `limitEdit()`); can split surrogate pairs.
   - Invalid attribute values (`"-1"`, `" 3"`): 4895d1b (index.ts 86 lines).
   - Known fragile: `limitEdit()` reads `lastSelection`, stale in tests (AGENTS.md note bf24007). Real users get beforeinput first.
3. Form lifecycle and values
   - Leading newline lost on restore: 862a66f/33b2208; still lost on setters (followup 01, open).
   - Reinserted host loses default/value: 43ac799; loses undo (followup 02, open).
   - Teardown leaked listeners/observers: aa30810 (index.ts, patch.ts) -- relies on `ctx.onCleanup`, signal abort, observer disconnect.
   - `readonly` aria (ac0e232), required aria (0f80605/8702ad7), author tabindex clobbered (22d5772).
4. Selection API
   - NaN offsets treated as 0: 3aa90fd. setRangeText range validation: 10090a2; selection-mode preserve per HTML spec: 1c63282; newline normalization in inserted text: 7dee6db.
   - Caret reported in child-node offset rather than characters when sitting on an element: b21ce1c (`saveCaret()`); AGENTS.md: never read a selection offset as a character offset without checking Text node.
5. Tokenizer / container mapping (src/tokenizer.ts)
   - Unclosed fence dropped last char: 9747364 (tokenizer +21, live-preview).
   - Nested list item offsets: 351490b (tokenizer 88 lines). Repeated multi-line comment in container: 89bae94. Image alt with `](`: 8bb819d. Container prefix inside inline tokens over lines: 06231ac (live-preview +52).
   - Enter fence detection replaced hand matching with `marked`: a6adca7.
   - Pattern: offset reconstruction by `indexOf(raw)` / line maps drifts when text repeats, spans lines, or CRLF.
6. Incremental tokenize/render/patch boundaries (ADR-022/023/024)
   - Each new block-boundary rule was added after a differential test failure or review: `]:`, empty list item, `#word` + setext, `<a `, trailing-blank-line split. 45ddb35, b7efec4.
   - AGENTS.md says the differential test "is seeded and short; raise its case count and seeds in a scratch copy to hunt for gaps" -- the author expects more undiscovered boundary rules.
   - patchHost depends on the cache being accurate: "The cache describes the DOM only while every write goes through `applyPreview()`".
7. Line-end `<br>` (ADR-026), execCommand wrapper (ADR-025), editable/readonly state
   - Chromium-specific behavior: multi-line insertText -> per-line input events, trailing newline. Handler rebuilds value from pre-call selection.
   - `<br>` must be restored via `edits.quietly()` after typing on the last line; bombadil property `lineEndBreak` exists for this.

### Documented, still-open issues (AGENTS.md; code-confirmed by being listed as present behavior)
- Nested blockquote over two lines duplicates text: `> > a\n> > b` (AGENTS.md ~line 313).
- List inside blockquote gets no inline child tokens (`> - **a**`).
- Linked image `[![alt](a.png)](b)` splits early (link branches take first `](`) (~line 285).
- CRLF values: `renderPreview` cuts by token offsets, markup misaligned; "A value with a CR is lexed incrementally but rendered in full".
- Reference links (`[x]` with definition): `renderPreview` does not preserve text; segment markup text length != range length.
- A value ending in empty `- ` / `2. ` renders as plain text.
- `document.execCommand` wrapper is Chromium-shaped; other engines untested (manual-testing.md: Edge, Safari, Firefox pending).
- Enter at end of a span made `display:block` by author CSS still doubles (ticket 05, referenced from ADR-026 text in AGENTS.md).
- Mobile emulation findings 08-11 (manual-testing.md ~143-165): `earlyProps` TDZ error (ticket 08), autocorrect removal, undo stepping one letter at a time (10), and ticket 09/11. Ticket files deleted ("rm completed tickets"), state unknown. (lead)

### Nearby variants a fix may have missed (hypotheses, not confirmed)
- maxlength fix cuts inserted text; check other write paths: paste, drop, list edit, formatting shortcuts (`executeFormat`), `setRangeText`, undo/redo restoring a value, `value=` setter, form restore. Do all enforce maxlength and surrogate-safe cuts?
- `rememberSelection()` fix covers `commitInput`; list edits, formatting, setRangeText, `value=` and undo may each need the same.
- History-clear on reset/restore: does `value=` on a disconnected host clear (followup 02 says it differs)? Does `defaultValue=` while untouched clear?
- Leading-newline fix applied to restore but not setters or early props (open). Round trip `el.value = el.value` is a natural property.
- NaN offsets fixed for selection API; check `setSelectionRange` with Infinity, negatives, floats, huge values; `selectionStart=` setter with strings.
- Teardown fix: re-insert same tick (microtask delay), double teardown, removal during composition, detach while restyle rAF is pending, observer callbacks after teardown.
- Container offsets fix: other block types in containers (task lists in blockquote, code in list item, tables, html blocks, nested 3+ levels, tabs).
- Incremental render rules: any marked construct whose block extent depends on later text (lazy continuation, setext underline, link reference defs, footnote-like, html blocks ending on blank line, tables requiring delimiter row).

## Focus 7: Existing test strategy

All suites use `@substrate-system/tapzero`. `@hegeldev/hegel` ^0.6.6 is installed (package.json:64) and
NOT used anywhere in `test/` or `src/` (grep: no matches). `test/bombadil.ts` uses
`@antithesishq/bombadil`. No Antithesis SDK assertions in src (antithesis/scratchbook/existing-assertions.md).

Wiring (package.json:35-42): `npm test` = test:types && test:tokenizer && test:live-preview &&
test:history && test:ssr && test:browser && test:preact.
Node suite pattern (`test:tokenizer`, `:live-preview`, `:ssr`, `:history`):
`npx esbuild ./test/X.ts --bundle --format=cjs --platform=node --loader:.css=empty | node -`.
Do not use `import.meta.url` (empty in cjs bundle; derive from `process.cwd()`). A new Node suite
(e.g. hegel) copies this script and is appended to the `test` chain.
Browser suites: `esbuild ./test/index.ts --bundle --loader:.css=text | tapout -t 60000` (also
preact). tapout hardcodes port 8123 (conflicts; `lsof -ti:8123 | xargs kill -9`); needs explicit
`GLOBAL_TEST_RUNNER.onFinish(() => window.testsFinished = true)`; ~4 s effective wall budget in
auto-finish mode.

| File | Lines | Env | Covers | Randomized? | Not covered |
|---|---|---|---|---|---|
| test/tokenizer.ts | 1208, ~69 tests | Node | tokenize/tokenizeBlocks/retokenizeBlocks, inline and block tokens, container offset mapping, `inFencedCode` | One test: "random strings do not crash tokenizer" (line 1101) using unseeded `Math.random`, 100-char strings, asserts only no throw | No property on token invariants (non-overlap, ranges within value, tiling of blocks), no retokenize vs full oracle here |
| test/live-preview.ts | 780, ~42 tests | Node | renderPreview text fidelity, escaping, segments, highlighter, incremental `rerenderSegments` cases | Seeded differential (mulberry32, lines 641-770): generated block/fragment values, random edits, asserts incremental == full render, with and without highlighter. `CASES` small by design | Values mostly avoid the full-lex triggers by design (AGENTS.md); CRLF; large documents; no assertion that text is preserved under random values (only fixed examples) |
| test/history.ts | 236, ~11 tests | Node | UndoHistory push/undo/redo, grouping, crossesBoundary, caret `before`/selStart | None | No stateful model (random push/undo/redo sequences vs reference), no invariants like undo-then-redo identity |
| test/ssr.ts | 691, ~40 tests | Node (imports microtags/render-support, prism adapter) | `MarkdownArea.render`, leading-newline rule, escaping, highlighter in SSR, Prism NBSP | None | SSR == browser first-paint equivalence; SSR of random values |
| test/index.ts | 8567, ~278 tests | Browser (Chromium via tapout) | Whole element: typing via `userEdit`, execCommand, undo/redo, selection API, maxlength/minlength, form lifecycle, a11y/internals, readonly/disabled, line-end br, Enter list continuation, formatting shortcuts, teardown, highlighter, patch/serialize vs renderPreview | Few or none: grep for `random`/`seed` returns nothing. Randomness is absent; "randomized test comparing DOM with renderPreview" is mentioned in AGENTS.md but not found in this file | Real keystrokes/IME, other engines, multi-host interaction, long documents, timing (rAF restyle racing edits), arbitrary operation interleavings |
| test/preact.ts | 412, ~11 tests | Browser | Preact props before setup, controlled value, onInput capture ordering | None | Same leading-newline setter gap |
| test/bombadil.ts | 233 | Bombadil against `npm start` demo (workload-side) | `always` props: `maxlengthHolds`, `formValueInSync`, `lineEndBreak`; actions: click host, typing keys, shortcuts, selections | Yes: Bombadil explores randomly (can run in Antithesis) | Only 3 invariants; no undo/redo, no value==renderPreview(value) or DOM fidelity, no caret |
| test/types.ts | 45 | tsc only | Public element type, ts-expect-error restrictions | n/a | Runtime |
| test/_cmp.ts, test/_min.ts | 19, 183 | scratch | Ad hoc comparison against `test/_orig/live-preview` (an older implementation, ignored) and minimization script for a differential failure | n/a | Not wired into npm scripts |

Property tests elsewhere: a `proptest-discovery` branch in a sibling worktree `markdown-area.proptest`
(`test/prop/*.browser.ts`, e.g. `selection-api`, `host-repros`, `zz-fm`, commit 51bae28) holds a
browser property suite with a textarea oracle and "known filters". It is outside this directory,
so not examined; the content of its generators is unknown. Its existence means a textarea-as-oracle
approach is already proven here: `<textarea>` is the reference for selection API, maxlength, form
value, setRangeText.

Manual-only (docs/manual-testing.md): CJK IME (pending), real iOS/Android, Edit-menu undo, screen reader,
Edge/Safari/Firefox, visual token appearance, felt smoothness at 20-60KB.

### Gaps relevant to PBT / Antithesis
- No stateful/model-based test of the element: operation sequences (type, delete, Enter, undo, redo, paste, setRangeText, value=, reset, remove/insert) are only hand-written.
- Invariants that hold everywhere but are only tested at examples: `host.textContent === value` (ADR-019), `serializeNodes(childNodes) === renderPreview(value)`, last child is `<br>` (ADR-026), form value == value, caret in range, undo returns to prior value, `incremental == full`.
- Differential incremental-vs-full is pure (Node) and has small CASES; elements-level incremental path (patchHost + MutationObserver dirty range) has no differential beyond fixed examples.
- Tokenizer invariants (block tiling, token containment, segment text length vs range) lack random tests; only a no-throw fuzz.
- Browser tests need unique ids and share one document: a model-based browser test must clean up hosts.
- Pure modules (tokenizer, live-preview, history, retokenizeBlocks) are Node-runnable and fastest for Hegel; element-level needs a browser (Hegel under tapout/esbuild browser bundle is unknown).

## Focus 10: Product context

Product: `<markdown-area>`, a drop-in "textarea for markdown" built on a contenteditable host (host IS
the textbox, ADR-018; `textContent` IS the value, ADR-019). Features: live preview styling by
re-writing spans, undo/redo history, form association (FormData, reset, restore, validity,
disabled/readonly/required/maxlength/minlength), list continuation, formatting shortcuts (B/I/U/K),
`execCommand` wrapper, server render (microtags), optional Prism highlighter, Preact use.
Consumers: page authors (API parity with `<textarea>` is the stated bar) and writers typing
long-form markdown.

User-visible failure modes (what a user would notice), mapped to mechanisms:
1. Lost text: maxlength cutting the wrong span, value setters dropping a leading newline, restyle write replacing nodes mid-edit, tokenizer range gaps, `Enter` dropping a newline, undo restoring stale value, reinsert losing value.
2. Duplicated text: container inline token marker duplication (`> > a\n> > b` still), repeated comment/image tokens in containers, patching leaving old nodes, `execCommand` multi-line insert doubling lines, Enter doubling at end of a block span.
3. Caret jump or wrong caret: caret restore by character offset after restyle, selection offset counting nodes, undo/redo caret, `setRangeText` selection mode, list Enter newPos.
4. Broken undo/redo: lost steps, merged steps, steps crossing reset/restore/reinsert, redo overwritten by pre-edit selection.
5. Wrong form submission: `setFormValue` stale after any value change path, FormData of unnamed host, reset/restore, disabled/readonly participation, validity states (valueMissing, tooShort, tooLong) disagreeing with value.
6. Display not matching content: markup text != value (preview fidelity), markers swallowed, stale highlighter output, SSR vs client divergence.
7. Hangs/slowness: whole-document lex per Enter (followup 03), full re-render on edge cases, exceptions from `marked` on malformed input (AGENTS.md: "`marked` throws on a few malformed inputs").
8. Accessibility: aria-required/readonly/placeholder not synced; tabindex clobbered.
9. Leaks after removal: listeners and observers (aa30810 fixed), rAF restyle after teardown.

Severity order for the product: data loss/duplication > wrong form value > broken undo > caret > cosmetic.

## Areas examined
git log (210 commits; fix commits and --stat of ~13 key fixes), `.scratch/fix-batch-followups/` spec and 4 issues, `.scratch/land-fix-batch/` spec, learnings (head), review, `package.json` scripts, all test file headers and line counts, live-preview.ts differential structure, bombadil.ts properties and actions, AGENTS.md known-issue notes, docs/manual-testing.md results table, existing-assertions.md.

## Assumptions
- `wip` HEAD is the SUT; follow-ups listed as ready-for-agent are not yet implemented (no commit found for them).
- Test counts are from grep of `test(` and may be approximate (index.ts 278).
- Commit message claims of what each fix does match the touched files; I did not read every diff.

## Open questions
- Does tapzero/tapout browser bundling work with `@hegeldev/hegel` (it may need Node or a native/WASM server)? Not checked; Node-only Hegel on pure modules is the safe path.
- Real state of mobile tickets 08-11 (deleted ticket files): fixed or still open? In particular `earlyProps` TDZ (08).
- Content of the `proptest-discovery` suites and what its "known filters" still hide.
- Whether test/index.ts contains any randomized DOM-vs-renderPreview test (AGENTS.md implies one; grep for random/seed found none).
- Whether followups 01-03 will land before property tests are authored (affects which failures are "known").
