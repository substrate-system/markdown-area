# SUT discovery: Architecture and Data Flow (Focus 1), External Dependencies (Focus 9)

SUT: `<markdown-area>` (`/Users/nick/code/markdown-area`, commit 1b71452). Light-DOM contenteditable host; `textContent` is the value (ADR-019). ~4100 lines in `src/`.

## Focus 1: Architecture and data flow

### Module map

| File | Lines | DOM? | Role |
|---|---|---|---|
| `src/tokenizer.ts` | 1314 | no | `marked` Lexer -> flat non-overlapping `Token[]` per top-level `Block`; incremental `retokenizeBlocks`; `inFencedCode` |
| `src/live-preview.ts` | 497 | no | tokens -> span HTML; `Segment` = `Block` + `html`; highlighter seam (module-global); `rerenderSegments` incremental |
| `src/history.ts` | 183 | no (uses `Intl.Segmenter`, `Date.now`) | `UndoHistory` class |
| `src/patch.ts` | 254 | yes | `patchHost` diffs cached segments vs new, replaces dirty DOM range; `watchEdits` MutationObserver |
| `src/selection.ts` | 168 | yes | char-offset <-> DOM position: `saveCaret`, `restoreCaret`, `findBoundary`, `keepLineEnd`, `contentEnd` |
| `src/serialize.ts` | 31 | yes | `serializeNodes(nodes)` -> same format as `renderPreview` |
| `src/script-edit.ts` | 52 | yes | wraps `Document.prototype.execCommand` once (global side effect), per-host handler via WeakMap |
| `src/prism.ts` | 131 | no | opt-in adapter; `prism(languages)` -> `Highlighter` |
| `src/index.ts` | 1467 | yes | `define('markdown-area')...setup(ctx)` closure: everything stateful |

### Entry points into the setup closure (src/index.ts)

1. Typing / browser edits: `input` listener, capture phase, `index.ts:591`. If `dispatching` return; `stopImmediatePropagation`; if `scriptEditing` set `scriptChanged`; else `commitInput(itype==='insertText'?'typing':'other', lastSelection)`.
2. `beforeinput` (`:565`): `rememberSelection()`; `historyUndo`/`historyRedo` are `preventDefault`ed and routed to `history.undo()/redo()` -> `applyHistoryEntry`.
3. `document.execCommand('insertText'|'delete')` on focused host, via `onScriptEdit` (`:~610`): runs command, rebuilds value from pre-call text + selection + text arg, `applyPreview` if DOM differs, then `commitInput('other', sel)` once.
4. `value` setter (`:458`): `normalizeAndTrim` (CRLF/CR -> LF, drop ONE leading `\n`), `applyPreview`, `syncFormValue`, `updateValidity`, `history.clear`. Fires NO input event.
5. Form callbacks `ctx.form` (`:1202`): `reset` -> `_defaultValue`; `restore(string)` -> `normalizeNewlines` only (keeps leading `\n`); `disabled`.
6. `keydown` (`:919`): Enter list continuation, formatting (B/I/U/K), undo/redo shortcuts. Guard `defaultPrevented` first.
7. `compositionstart/end`, `focus/blur`, attribute MutationObserver (`:1171`: required/minlength/maxlength/readonly/placeholder/disabled), `selectionchange` on the document (`:190`).
8. Highlighter notification -> `restyleAll` -> `rendered=null; scheduleRestyle()` (`:1242`).
9. Selection API shims defined by `Object.defineProperty` (`selectionStart/End`, `setSelectionRange`, `setRangeText` at `~:308-460`).

### Data flow of one edit (typing)

1. Browser mutates host DOM (spans may be split, `<br>` removed).
2. `input` capture handler -> `commitInput(kind, lastSelection)` (`:648`).
3. `edits.quietly(() => keepLineEnd(host))` restores trailing `<br>` (ADR-026) unless composing.
4. `newText = host.textContent`. If `maxlength>=0 && len>max`: `limitEdit(lastHostText,newText,max,caret,prior)` (pure, NOT exported, `:1368`) -> `applyPreview(trimmed)` + `restoreCaret`, `syncFormValue`, `updateValidity`, `history.push`, re-dispatch `input` (only if `trimmed !== prevText`), `rememberSelection`, return (no `scheduleRestyle`; applyPreview already ran).
5. Otherwise: `lastHostText`, `syncFormValue`, `updateValidity`, `syncEmpty`, `history.push({value, selStart, selEnd}, kind, prior)`, `rememberSelection`, dispatch a fresh `Event('input')` guarded by `dispatching`, then `scheduleRestyle()` (rAF).
6. rAF: `applyPreview(host.textContent)` (`:132`): `rerenderSegments(rendered.value, rendered.segments, value)` (or `renderSegments` if no cache) -> `edits.touched(...)` -> `patchHost(host, rendered, next, touched)` -> `keepLineEnd` -> `edits.forget()` -> cache `rendered=next` -> `syncEmpty`.
7. `patchHost`: `diffSegments` (common prefix/suffix by range+html), DOM offsets from `textLength(html)` (not value ranges), widen by MutationObserver-touched span, `findBoundary` both ends, compare `serializeNodes(range.cloneContents())` vs parsed template, write only if different (ADR-022), `saveCaret`/`restoreCaret` around the write.

Observation: on the non-maxlength path the form value, validity and history are updated from `host.textContent` BEFORE the restyle; the DOM styling lags one rAF. Between those, `rendered` cache is stale relative to DOM (MutationObserver `watchEdits` exists to compensate). A second edit before the rAF fires is the main interleaving hazard (testable in a browser only).

### Invariants stated in docs / ADRs worth validating (leads, not facts)

- I1 (ADR-019): `textContent(renderPreview(v)) == v` for all `v` (markup adds spans only). AGENTS.md says reference links / some empty-list-item values break `renderPreview` text preservation ("does not preserve the text of every value"), and CRLF values misalign markup. **Contradiction in docs**: ADR-019 claims text round-trip universally; AGENTS.md "Live preview re-styling" says it is not universal. A property test is the arbiter.
- I2: `renderSegments(v)` joined == `renderPreview(v)`.
- I3 (ADR-024): `rerenderSegments(prev, renderSegments(prev), next)` deep-equals `renderSegments(next)` (html, start, end, tokenStart, tokens). Existing `test/live-preview.ts` has a seeded differential test; AGENTS.md says it's short and gaps likely.
- I4: `tokenizeBlocks(v)` block ranges tile `[0, v.length)`: `blocks[0].start==0`, `blocks[i].end==blocks[i+1].start`, last `end==v.length` (comment `tokenizer.ts:44`). Empty value -> zero blocks.
- I5: `retokenizeBlocks(prev, tokenizeBlocks(prev), next).blocks` equals `tokenizeBlocks(next)` and `head`/`tail` consistent.
- I6: `inFencedCode(value,pos)` consistent with the tokenizer's fenced-code tokens for top-level fences.
- I7: after any sequence of `applyPreview`-routed operations, `serializeNodes(host.childNodes minus line-end br) == renderPreview(host.value)` (AGENTS.md says browser tests check this; skipping the reference-link values).
- I8: `host.value === host.textContent` at all times; after setup the last child is `<br>` (ADR-026).
- I9: maxlength: `host.value.length <= maxlength` after any user edit; also `limitEdit` never splits a surrogate pair and never cuts text outside the edit.
- I10: history: undo after N pushes returns each prior value in reverse; redo restores; `undo` at cursor 0 -> null; typing group merge rules; `clear` resets.

### Pure-function seams (Node-testable) with exact signatures

Tokenizer (`src/tokenizer.ts`):
- `tokenizeBlocks(_value:string):Block[]` (:62)
- `tokenize(value:string):Token[]` (:337) (concatenation of block tokens)
- `retokenizeBlocks(previousValue:string, previous:Block[], _value:string):Retokenized` (:137); `Retokenized={blocks, head, tail}`
- `inFencedCode(value:string, pos:number):boolean` (:349)
- Types: `Range{start,end}`, `Token{kind,markers:Range[],text:Range,url?,depth?,lang?,ordered?,checked?,children?}`, `Block{start,end,tokenStart,tokens}`.
- Internals not exported: `normalize`, `buildLineMap`, `mapStrippedOffset`, `processCode`, `altEnd(raw)`, `delMarkerWidth`.

Live preview (`src/live-preview.ts`):
- `renderPreview(value:string):string` (:110)
- `renderSegments(value:string):Segment[]` (:120), `Segment = Block & {html}`
- `rerenderSegments(previousValue:string, previous:Segment[], value:string):Segment[]` (:138)
- `escapeHtml(text:string):string` (:487)
- `useHighlighter(h:Highlighter|null):void`, `watchHighlighter(cb)` (module-global state; tests must reset to `null`)
- `Highlighter { highlight(code,lang):string|null; subscribe?(l):()=>void }`; contract: returned HTML text content must equal `code` exactly (unverified at runtime -- a bad highlighter breaks I1).

History (`src/history.ts`): `new UndoHistory({value,selStart,selEnd})`; `push(entry, kind:'typing'|'other', before?:Selection):void`; `undo():HistoryEntry|null`; `redo()`; `current()`; `clear(entry)`; static `groupTimeout=500`. Depends on `Date.now()` (a test can stub it or sleep) and `Intl.Segmenter`. `push` mutates `stack[cursor].before` (commitNew). Model-based property test: compare against a trivial reference stack of values.

Not exported but pure and valuable (would need export or test-only re-implementation / bundling trick): `limitEdit(prev,next,max,caret,prior?)` (index.ts:1368), `parseLength(attr)` (:1439), `normalizeAndTrim`, `normalizeNewlines`, `getListContinuation(line,rest)` (inside setup closure, `:723`, not reachable without DOM), `isBulk`, `graphemes`.

Prism (`src/prism.ts`): `prism(languages:Record<string,LanguageLoader>):PrismHighlighter`; `restoreNbsp(html, code)` is internal. Property: for any `code` with NBSPs and a loaded grammar, `text(highlight(code,lang)) == code`.

DOM-bound (browser only): `patchHost`, `saveCaret/restoreCaret`, `findBoundary`, `serializeNodes`, `watchEdits`, whole element. `render` SSR path (`MarkdownArea.render({}, {children})`, `index.ts:38`) is Node-capable and covered by `test/ssr.ts`: `renderPreview(normalizeAndTrim(children))`.

### Probe done during discovery (not committed)

A scratch Node fuzz (20k random strings from a markdown-heavy 29-token alphabet, scratchpad `probe.ts`) checked: text round-trip of `renderPreview` (modulo CR normalisation), block tiling, no throws, and `rerenderSegments == renderSegments` after random splice. Result: zero violations. So I1/I3/I4 are NOT trivially broken for short random strings; faults, if any, need targeted generators (reference definitions `[x]: url`, setext, nested blockquote/list, CRLF, empty list items, tabs, highlighter on) or longer inputs. The AGENTS.md-documented known deviations (reference-link duplication, nested blockquote `> > a\n> > b`, CRLF) were not hit by this alphabet's short length, which suggests generators must construct those shapes deliberately.

## Focus 9: External dependencies and integration points

### marked (^18.3.0), `src/tokenizer.ts`
- Only `Lexer.lex(source, {gfm:true})` is used (`:75-82`). Blocks located by `value.indexOf(block.raw, offset)` (`:79`); on `-1` the block is silently `continue`d (`:80`) -- a dropped block would break tiling/text preservation. Inline offsets reconstructed by searching `raw`, relying on marked's `raw` being a verbatim substring (not true when marked normalises, e.g. tabs/CRLF/entities; `normalize()` strips CR first).
- Documented: marked throws on a few malformed inputs, in a full lex as well (AGENTS.md) -- `tokenizeBlocks` has no try/catch visible at `:62-73`; a throw inside `commitInput`/rAF restyle would leave the cache stale and break later renders. Unverified: which inputs throw. Worth a targeted property "tokenizeBlocks never throws" with adversarial generators.
- Incremental lex correctness depends on undocumented marked behaviours (link refs `]:`, `<a `, setext, empty list items, trailing-blank-line splitting). Version bumps can invalidate `isNonLocal` (`:238`) rules. The differential property (I3/I5) is exactly the guard.
- `processCode` must mirror marked's fence-closing rule.

### microtags (^0.1.8), `src/index.ts:35`
- `define('markdown-area')` builder, `.formAssociated()`, `ctx.internals`, `ctx.form(...)`, `ctx.onCleanup`, `ctx.render`/`ctx.children` for SSR; `microtags/render-support` import required (ADR-010).
- Setup is re-run on reconnect; `wasSetUp` WeakMap preserves default; teardown runs one microtask after removal; `listeners` AbortController and several observers must all be released (`:1263`). Leak candidates: module-global `watchers` Set in live-preview (entry removed via `unwatchHighlighter`), `handlers` WeakMap in script-edit (cleared via `offScriptEdit`), `doc` `selectionchange` listener (removed). A same-tick re-insert keeps setup (no teardown), so remove/insert churn is a state-machine to test.
- Returned function from setup is ignored (documented trap).

### Prism (`prismjs` core only), `src/prism.ts`
- Sets `globalThis.Prism` and `Prism.manual=true` at import. Global `Prism.languages` shared across `prism()` instances; readiness tracked per instance (`status` map). Failed loader stays failed for the life of the instance (`:~95`).
- Async: `highlight` returns null first call and starts a load, then notifies listeners once per ready language (`settle`, `:~83`). Property: eventual `highlight` non-null for loaded language; notifications fire exactly after readiness; unknown lang -> null; `Object.hasOwn` guards prototype names (`constructor`, `__proto__` as lang -> null).
- Contract hazard: highlighter output is inserted as markup unverified (ADR-019/021). A third-party highlighter with wrong text breaks value/caret mapping. Prism's `encode` converts NBSP to space; adapter re-inserts (`restoreNbsp`). `restoreNbsp` treats `&` as an entity of one char terminated at next `;` -- but a literal `&` in code is encoded by Prism as `&amp;` so OK; if an entity-less `&` ever appears `indexOf(';')` could skip over text (low risk).
- Highlighter is fed `tk.lang` first word; unclosed fence runs to end of value.

### Browser APIs
- `contenteditable` host with `plaintext-only`-style behaviour (ADR-012): browser decides DOM edits; `<br>` line end handling is Chromium-specific (ADR-026). Firefox/WebKit behaviour differs (tapout supports `-b firefox`).
- `Selection`/`Range`/`selectionchange`: queued event means `lastSelection` can be stale; `beforeinput` refreshes it. `execCommand('insertText')` doesn't fire `beforeinput` in the test runner.
- `document.execCommand` global monkeypatch (`script-edit.ts:37`), installed once and never uninstalled; affects any other editor on the page.
- `ElementInternals`: `setFormValue`, `setValidity`, `states` (CustomStateSet, missing before Safari 17.4, guarded), `aria*` reflection. `attachInternals` is wrapped by tests for access.
- `MutationObserver` x3: attributes (`:1171`), `watchEdits` (patch.ts:28), `tabindexWrites`.
- `requestAnimationFrame`: `scheduleRestyle` coalesces via `pendingRestyle`; cancelled on teardown. A stuck `pendingRestyle` silently stops re-styling (AGENTS.md warns).
- `Intl.Segmenter`: fallback `[...text].length` when absent (history.ts:12-24) -- this differs on emoji ZWJ sequences, so grouping behaviour is environment-dependent; testable by property in Node against both paths only if the segmenter is stubbed.
- `Date.now()` in `UndoHistory.push`: wall-clock; clock going backwards gives negative `elapsed` (< groupTimeout -> groups); nondeterministic for Antithesis fault injection of clock skew (a real-browser workload could use this).

### Preact as host framework
- Props set before element upgrade: prototype accessors for `value`/`defaultValue` + `earlyProps` WeakMap (`:1311`, `:~1290`). Capture-phase `input` + `stopImmediatePropagation` stops frameworks' own `onInput` (they receive only the re-dispatched event). `test/preact.ts` exists. Interaction hazard: controlled-component loops (`value` set in `onInput`) call the value setter, which clears undo history (`history.clear`) every keystroke -- undo is effectively disabled for controlled usage (design consequence worth a fault-report candidate if documented otherwise; check README).

### Build/export integration
- Dual ESM/CJS outputs; `exports` has `./*` wildcard; `files: ["./dist/*"]`. Not property-test material.

## Candidate property seeds handed to later stages

1. P-tile: block ranges tile the value (I4) over structured markdown generator.
2. P-text: `text(renderPreview(v)) == v` (I1), LF-only values; separately CRLF values to document the known misalignment.
3. P-incr-render / P-incr-tok: incremental equals full (I3, I5), generator = base doc + edit script (insert/delete/replace at random offsets), biased toward `]:`, `<a `, setext underlines, empty list items, blank-line edits, code fences, nested lists/quotes.
4. P-nothrow: `tokenizeBlocks`/`renderPreview` never throw on arbitrary strings (marked throws noted).
5. P-fence: `inFencedCode` vs tokens.
6. P-history: model-based `UndoHistory` vs reference (values reversible, redo after undo, push after undo truncates redo, `undo` never returns a `before` for entries without one, group merge rules with stubbed `Date.now`).
7. P-limit: `limitEdit` result length <= max whenever outside-edit text fits, never splits surrogates, keeps outside text (requires export or bundling alias).
8. P-parseLength: matches HTML non-negative integer parsing.
9. P-prism: NBSP/text preservation of `prism()` output, per-instance readiness, `hasOwn` guard, notification counts.
10. P-escape: `escapeHtml` round-trip with the test `textOf`.
11. Browser-only (Antithesis/Bombadil territory): rAF-lag interleavings, selection-queue staleness, execCommand wrapper, teardown/reinsertion churn.

## Areas examined
`src/` all files signatures; `index.ts` setup closure edit paths (`:100-300`, `:455-722`, `:723-810`, `:1195-1467`); `history.ts` full; `tokenizer.ts` top 140 lines + export list; `live-preview.ts` seam sections; `patch.ts` `patchHost`/`diffSegments`; `prism.ts` full; `script-edit.ts` full; `package.json` scripts/deps; `antithesis/scratchbook/existing-assertions.md`; `node_modules/@hegeldev` exists (hegel installed). Scratch Node fuzz probe (see above).

## Assumptions
- Commit 1b71452 is the SUT; docs treated as leads.
- Hegel runs in Node via `@hegeldev/hegel` (not verified; the skill pack should say).
- Tapout/Chromium browser behaviour not exercised by me.

## Open questions
- Does `tokenizeBlocks` throw on any input (which, and is it caught upstream)? Not reached by my fuzz.
- Does `retokenizeBlocks`/`rerenderSegments` diverge from full render with deliberate generator shapes (reference defs, setext, CRLF)? Existing differential test says gaps are likely.
- Is `limitEdit` reachable for testing without modifying source (it is unexported)? Likely requires a copy or a bundler trick; a fault-report note rather than a source change.
- README stance on controlled Preact usage vs history clearing on `value` set.
- ADR-019 vs AGENTS.md on text preservation: which is authoritative for the property?
