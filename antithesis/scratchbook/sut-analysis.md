---
sut_path: /Users/nick/code/markdown-area
commit: 1b7145280df289b7b26187a1a52d00b72c340342
updated: 2026-12-15
external_references: []
---

# SUT analysis: `<markdown-area>`

## Summary

`<markdown-area>` is a drop-in "textarea for markdown": a light-DOM,
form-associated custom element whose host is a `contenteditable` textbox
(ADR-018) and whose `textContent` is the value (ADR-019). Each edit is
re-styled by re-tokenizing the markdown with `marked`, rendering span markup,
and patching only the changed blocks of the host's DOM (ADR-022/023/024). It
adds undo/redo, form association and validity, a textarea-like selection
API, list continuation, formatting shortcuts, an `execCommand` wrapper, server
render, and an optional Prism highlighter.

There is no network, persistence layer, thread or process. All concurrency is
browser event-loop ordering: `input`/`beforeinput`/`keydown`/composition
events, queued `selectionchange`, MutationObserver microtasks,
`requestAnimationFrame` re-styles, microtags' one-microtask teardown, and
Prism's async grammar loads. "Faults" therefore mean event orderings, frame
timing, clock jumps, rejected or slow loads, page scripts that edit the host,
and adversarial input text.

The most important structural fact (wildcard, [F12]): `value === textContent`
is a definition (the getter returns `host.textContent`), not a checked
invariant. Every renderer, tokenizer or patcher mistake that adds or drops a
character becomes a silent change of the value, which the form then submits.
An oracle that compares `el.value` to `el.textContent` can never fail. Real
oracles are external: `text(renderPreview(v)) === v` in Node, and a
`<textarea>` twin or pure string model in the browser.

Discovery ran as a six-agent ensemble covering foci 1-12. Several agents ran
throwaway probes (Node bundles of `src/`, and headless Chromium for the
wildcard agent). The probes confirmed defects in the full renderer (text not
preserved for a class of nested-container inputs that is wider than the
documented one), in tokenizer range validity, in render robustness (deep
nesting overflows the stack), in `UndoHistory` (no-op steps, aliasing), and in
element write paths (validity not recomputed after undo, `setRangeText`
outside history, the `name` attribute not synced to `FormData`, re-entrant
`execCommand`, document-global selection and focus theft). The incremental
render agreed with the full render in all 110k+ probed cases. The weak link is
the full render, the oracle, not the incremental optimization.

Provenance tags: [F1] architecture/data flow, [F2] state, [F3] concurrency,
[F4] safety, [F5] liveness, [F6] bug history, [F7] test strategy, [F8] failure
modes, [F9] external dependencies, [F10] product context, [F11] unproven
assumptions, [F12] wildcard. [S] marks a re-check made during synthesis
(Node probe of `src/` in the scratchpad, no repo file changed).

## Assumptions

- The SUT is `src/` at commit `1b71452`. HEAD has since moved to `70de78a`
  ("rm completed tickets"). `git diff 1b71452 HEAD -- src test package.json`
  is empty, so this analysis applies to HEAD unchanged. [S] During the
  run the working tree gained uncommitted owner edits to `src/history.ts`,
  `src/index.ts`, `src/tokenizer.ts` and a new `src/fence-window.ts`
  (incremental fence windowing, `endTypingGroup()`); this analysis
  predates them. Fault reports in `faults/` record the code state they
  were confirmed against.
  Self-review note (2026-12-15): HEAD is now `6303358` ("create
  microtickets"). `git diff 1b71452 HEAD -- src test package.json` is
  still empty, `git status` shows no `src/` edits, and
  `src/fence-window.ts` does not exist, so the working-tree edits above
  are no longer present.
- Scope is this directory only (`external_references: []`). Docs (README,
  AGENTS.md, ADRs, `.scratch/` tickets) and commit messages are leads; a
  claim is stated as behavior only where code or a probe exhibits it.
- Browser findings marked confirmed were exhibited in headless Chromium
  (Playwright 1.65) by the wildcard agent, assumed to match the tapout
  runner's Chromium. Firefox and WebKit were not probed by any agent.
- IME findings are all from code reading. No agent drove a real or CDP IME.
- The microtags lifecycle behaves as AGENTS.md states (setup on each
  connect, `ctx.onCleanup` one microtask after removal, a function returned
  from `setup` ignored). `node_modules/microtags` was not read.
- Probe generators were small and markdown-token-heavy. Absence of a
  counterexample (incremental render, `marked` throws) means "none in those
  inputs", not proof.
- Hegel (`@hegeldev/hegel` 0.6.6) runs in Node against an esbuild ESM bundle
  built with `--external:@hegeldev/hegel`, and in the tapout browser runner
  when its wasm is inlined as a data URL. This was verified by the
  orchestrator, not by the discovery agents (two of which listed it as open).
- Unexported pure helpers (`limitEdit`, `normalizeAndTrim`, `textLength`,
  `restoreNbsp`, `getListContinuation`, `parseLength`) cannot be imported
  without a source change. Source files may not be modified in this run.

## Open Questions

- [open] Which text-preservation failures are intended limits and which are
  defects? AGENTS.md lists reference links, `> > a\n> > b` and "some nested
  empty list items"; probes found a wider class (any `> > ` run across lines,
  nested empty bullets like `1. *`, and output with a lone high surrogate).
  ADR-019 and the `renderPreview` JSDoc claim text equality for every value.
- [open] Should `applyPreview()` fall back to plain escaped text when the
  rendered text differs from the value? This would turn renderer gaps from
  value corruption into styling loss. Owner decision. [F12]
- [open] Is `setRangeText` meant to clear history (like `value=`) or to push
  a step? README says only that it is "not added to the undo history". [F3,
  F12]
- [open] Is the `name` attribute meant to be reactive? The `name` property
  setter syncs `FormData`; the attribute observer does not watch `name`. [F3,
  F4, F12]
- [open] Should a throwing highlighter, or a `marked` throw, be contained so
  the host keeps working? Which inputs make `marked` throw? No agent found a
  trigger. [F1, F8, F12]
- [open] Are token ranges allowed past the value end or inverted (`*`, `#`)?
  `Token` has no stated bounds contract; the existing bounds test uses fixed
  inputs where it holds. [F4, F8]
- [open] Does the Highlighter contract allow numeric entities (`&#128512;`)?
  If yes, `patch.ts textLength()` miscounts them. [F3, F12]
- [open] Is the double leading-newline drop (fallback `<textarea>`, SSR then
  hydrate) known? Ticket 01 keeps markup trimming "unchanged" and does not
  mention hydration. [F12]
- [open] Should `composing` be reset on blur, removal, or `disabled`? Does a
  cancelled composition always deliver `compositionend` in each engine? [F3,
  F5]
- [open] Is a host inside a page-owned shadow root supported? Script-edit
  routing uses `document.activeElement`. [F3, F12]
- [open] Is a page writing `host.textContent` directly a supported use? If
  so, form value, validity and history stay stale until the next `input`.
  [F3]
- [open] Should `Date.now()` stepping backwards (grouping forever) and an
  unbounded undo stack be treated as faults? [F3]
- [open] State of mobile tickets 08-11 (files deleted in `9d0b0d5`; see `9d0b0d5^`),
  especially the `earlyProps` TDZ error (ticket 08). [F6]
- [open] Are `toggle twice = identity` for formatting and "Enter continues a
  list only where `marked` sees a list item" intended contracts? AGENTS.md
  calls formatting "symmetric". [F12]

## 1. Product context [F10]

Consumers are page authors (API parity with `<textarea>` is the stated bar)
and writers typing long-form markdown. User-visible failure classes, by
severity (data loss/duplication > wrong form value > broken undo > caret >
cosmetic):

1. Lost or duplicated text: renderer text gaps, maxlength cutting the wrong
   span, setters dropping a leading newline, patch writes in the wrong range,
   Enter doubling at a block span end, re-entrant script edits.
2. Wrong form submission: `setFormValue` stale on some path, validity flags
   disagreeing with the value, unnamed/renamed hosts.
3. Broken undo/redo: lost, merged or skipped steps; steps crossing reset,
   restore, reinsert or `setRangeText`.
4. Caret jumps: offset mapping after re-style, selection on element nodes,
   undo caret, document-global selection.
5. Display mismatch: stale highlighter output, SSR vs client divergence.
6. Hangs/slowness: whole-document lex per Enter (followup 03, 88 ms at
   500 KB), stack overflow on deep nesting.
7. Accessibility and leaks: aria sync, tabindex ownership, listeners after
   teardown.

## 2. Architecture and data flow [F1]

### Module map

| File | Lines | DOM? | Role |
|---|---|---|---|
| `src/tokenizer.ts` | 1314 | no | `marked` lexer -> flat, non-overlapping `Token[]` per top-level `Block`; incremental `retokenizeBlocks`; `inFencedCode` |
| `src/live-preview.ts` | 497 | no | tokens -> span HTML; `Segment = Block & {html}`; module-global highlighter seam; `rerenderSegments` |
| `src/history.ts` | 183 | no (`Intl.Segmenter`, `Date.now`) | `UndoHistory` |
| `src/patch.ts` | 254 | yes | `patchHost` diffs cached vs new segments and rewrites a dirty DOM range; `watchEdits` MutationObserver |
| `src/selection.ts` | 168 | yes | char offset <-> DOM position: `saveCaret`, `restoreCaret`, `findBoundary`, `keepLineEnd`, `contentEnd` |
| `src/serialize.ts` | 31 | yes | `serializeNodes` in `renderPreview`'s format |
| `src/script-edit.ts` | 52 | yes | wraps `Document.prototype.execCommand` once, per-host handler WeakMap |
| `src/prism.ts` | 131 | no | opt-in adapter `prism(languages)` |
| `src/index.ts` | 1467 | yes | `define('markdown-area')...setup(ctx)` closure holding all per-host state |

### Entry points into the setup closure (`src/index.ts`)

1. `input` listener, capture phase (~:591): returns if `dispatching`;
   `stopImmediatePropagation()`; while `scriptEditing` only sets
   `scriptChanged`; otherwise `commitInput('typing'|'other', lastSelection)`.
2. `beforeinput` (~:565): `rememberSelection()`; `historyUndo`/`historyRedo`
   are prevented and routed to `history.undo()/redo()` ->
   `applyHistoryEntry`.
3. `execCommand('insertText'|'delete')` on the focused host via
   `onScriptEdit` (~:610): runs the command, rebuilds the value from the
   pre-call text, selection and text argument, `applyPreview()` if the DOM
   differs, then one `commitInput('other', sel)`.
4. `value` setter (~:458): `normalizeAndTrim` (CRLF/CR -> LF, drop one
   leading `\n`), `applyPreview`, `syncFormValue`, `updateValidity`,
   `history.clear`. No event.
5. Form callbacks (`ctx.form`, ~:1202): `reset` -> `_defaultValue`;
   `restore(string)` -> `normalizeNewlines` only (keeps a leading `\n`);
   `disabled`.
6. `keydown` (~:919): `defaultPrevented` guard first; Enter list
   continuation; B/I/U/K formatting; undo/redo shortcuts.
7. Composition, focus/blur, attribute MutationObserver (~:1171; `readonly`,
   `required`, `minlength`, `maxlength`, `placeholder`), document
   `selectionchange` (~:190).
8. Highlighter notification -> `restyleAll` (`rendered = null;
   scheduleRestyle()`, ~:1242).
9. Selection API shims via `Object.defineProperty` (`selectionStart/End`,
   `setSelectionRange`, `select`, `setRangeText`, ~:300-460).

### One typed edit

1. The browser mutates the host DOM (spans may split, the line-end `<br>`
   may be removed).
2. Capture `input` -> `commitInput(kind, lastSelection)` (~:648).
3. `edits.quietly(() => keepLineEnd(host))` restores the `<br>` unless
   composing (ADR-026).
4. If `maxlength` is exceeded: `limitEdit(lastHostText, newText, max,
   caret, prior)` -> `applyPreview(trimmed)` + `restoreCaret`, form sync,
   validity, history push, re-dispatch `input` only if the value changed,
   return. Note this path writes the DOM synchronously, even while composing.
5. Otherwise: `lastHostText`, `syncFormValue`, `updateValidity`,
   `syncEmpty`, `history.push(entry, kind, prior)`, `rememberSelection`,
   re-dispatch `Event('input')` under `dispatching`, `scheduleRestyle()`.
6. Next frame: `applyPreview(host.textContent)` ->
   `rerenderSegments(rendered.value, rendered.segments, value)` (or
   `renderSegments` without a cache) -> `patchHost(host, rendered, next,
   edits.touched())` -> `keepLineEnd` -> `edits.forget()` -> `rendered =
   next` -> `syncEmpty`.
7. `patchHost`: common prefix/suffix by range and html; DOM offsets from
   `textLength(html)` (not value ranges); widen by MutationObserver-touched
   nodes; snap both ends with `findBoundary`; compare
   `serializeNodes(range.cloneContents())` with the parsed markup and write
   only if different (ADR-022); `saveCaret`/`restoreCaret` around the write.

Form value, validity and history update from `host.textContent` before the
re-style; styling lags one frame, and between those points the `rendered`
cache is stale relative to the DOM (`watchEdits` compensates). A second edit
before the frame is the main interleaving hazard. [F1, F3]

## 3. State [F2]

No persistence. "Persistence" means the host DOM, the form value through
`ElementInternals`, form state restore, and survival across remove and
re-insert.

### Per-host closure state (`src/index.ts`)

| State | Invariant claimed or implied | Risk notes |
|---|---|---|
| `rendered` (value + segments) | Describes the DOM iff every child write goes through `applyPreview` (AGENTS.md, ADR-023) | No self-healing: if `touched` under-reports, `rendered` claims a match until a full render. Page writes to `textContent` break it. [F3] |
| `lastHostText` | Equals `textContent` at the end of every handler; "prev" for `limitEdit` | `compositionend` sets it without form/validity/history sync. [F3] |
| `valueAtFocus` | Drives `change` on blur | Not updated by `setRangeText` or `restore` -> spurious `change` (confirmed for `setRangeText`). [F3, F12] |
| `lastSelection` | Selection before the next edit | Lags (`selectionchange` is queued). Not refreshed by selection setters, `setRangeText`, `value=`, reset, restore. [F3, F6] |
| `dispatching` | True only around re-dispatched `input` | Not in try/finally (safe in browsers); makes the capture listener ignore nested edits -> re-entrancy gap (section 9, D11). [F3, F12] |
| `scriptEditing`, `scriptChanged` | Fold Chromium's per-line `input` events into one commit | `scriptChanged` not reset if `run()` throws. [F3] |
| `composing` | True exactly between compositionstart and compositionend | No other reset path (blur, removal, disable). [F3, F5] |
| `pendingRestyle`, `rafId` | `pendingRestyle` iff a frame is queued | Cleared before `applyPreview` runs, so a throw does not wedge it. Re-armed by a late `restyleAll` after teardown. [F3, F5] |
| `ownTabindex` | True iff this element wrote the current `tabindex` | Reset to false on re-setup -> leftover `tabindex="0"` treated as the author's. [F3] |
| `isDisabled`, `_customError` | Mirror form-disabled state / custom message | Reset on re-setup; a custom error set before a DOM move is lost. [F3] |
| `_defaultValue` | Survives teardown only through `wasSetUp` | [F3, F6] |
| `history` (`UndoHistory`) | Section 5.3 | New instance on re-setup: undo lost on remove + reinsert (followup 02, open). [F3, F6] |
| `edits` (`watchEdits`) | Holds every browser/page mutation since the last render | Grows during composition; stopped at teardown but setters still callable on a detached host. [F3] |

### Module-global state

| State | Notes |
|---|---|
| `currentHighlighter`, `watchers` (`live-preview.ts:25-26`) | One highlighter per page/process. `useHighlighter` iterates a snapshot `[...watchers]`. [F2, F3] |
| `handlers`, `wrapped` (`script-edit.ts`) | `execCommand` wrapper installed once, never removed; routing by `document.activeElement`. [F1, F3] |
| `earlyProps`, `wasSetUp` WeakMaps (`index.ts:28, 33`) | Pre-setup props; default reader for re-insertion. |
| `UndoHistory.groupTimeout` (static, default 500) | Shared by all hosts and tests; tests set 20 ms and must restore it. [F3] |
| Prism `status`, `loads`, `listeners` per `prism()` instance; `globalThis.Prism`, `Prism.languages` process-global | [F3, F9] |

## 4. Concurrency model [F3]

Single-threaded. Interleaving sources: user/browser events, queued
`selectionchange`, MutationObserver microtasks, microtags cleanup microtask,
rAF frames, Prism loader promises, form callbacks. There are no Workers,
timers other than rAF, locks or network. Antithesis-style fault injection
maps to: event ordering, frame timing, clock jumps in `Date.now()`, rejected
or slow grammar loads, and page scripts acting between events.

Ordering facts from the code:

- `selectionchange` runs after the edit that moved the selection and may run
  after the next `keydown`/`input`. The code compensates in `beforeinput`
  and after its own edits. `execCommand('insertText')` does not fire
  `beforeinput` in the tapout/Chromium runner, so a test must wait a task
  after moving the caret (AGENTS.md).
- MutationObserver records are also taken synchronously
  (`observer.takeRecords()`), so `applyPreview` in the same task as an edit
  loses none.
- The rAF callback reads `textContent` at frame time (renders the latest
  text) but does not check `composing`: a frame queued just before
  `compositionstart` rewrites the DOM under the IME. (candidate)
- Teardown runs one microtask after removal; a same-tick re-insert keeps the
  old setup. rAF cannot run before that microtask.
- `useHighlighter` snapshots `watchers`; a watcher unsubscribed by an earlier
  watcher in the same call is still called once ([S] confirmed, see D19).
  The guarantees agent read the snapshot as "unwatch during callback is
  safe" (true for iteration, no entry is skipped); the state agent read it as
  "called after unsubscribe" (also true). Both hold; the second contradicts
  the "stops watching" docstring.
- Prism `settle` runs in a promise job; listeners are the hosts subscribed at
  that moment. Order relative to a removed host's cleanup microtask is FIFO
  and either order is tolerated, except the rAF re-arm after teardown.
- N hosts add N document `selectionchange` listeners; each caret move costs
  N `saveCaret` passes (scalability, not correctness).

## 5. Components, guarantees and layered context

Each guarantee below is phrased as a claim. None is stated to hold; a
property should check it.

### 5.1 Tokenizer (`src/tokenizer.ts`) -- pure, Node

Mechanism: `Lexer.lex(source, {gfm:true})`; blocks located with
`value.indexOf(block.raw, offset)` and silently skipped when not found
(`:82`); inline offsets reconstructed by searching `raw`; container blocks
strip prefixes and map child offsets back through `buildLineMap` /
`mapStrippedOffset` (ADR-014); `processCode` mirrors `marked`'s fence-closing
rule; `inFencedCode` inserts a private-use probe character and asks `marked`.

Claims (a property should check each):

- G-TOK-1: the system claims block ranges tile the value: first `start` 0,
  each `end` is the next `start`, last `end` is `value.length`, empty value
  gives no blocks (`tokenizer.ts:36-44`). Probes: held in every sample (50k+).
  [F1, F4, F8]
- G-TOK-2: the system claims tokens are within bounds and non-overlapping
  (test names "ranges within value bounds", "tokens + gaps cover value
  exactly"; AGENTS.md "flat list non-overlapping"). Probes: violated
  (D3). [F4, F8, S]
- G-TOK-3: the system claims `tokenize(v)` is the concatenation of
  `tokenizeBlocks(v)` tokens and is deterministic.
- G-TOK-4: the system claims `retokenizeBlocks(prev, tokenizeBlocks(prev),
  next).blocks` equals `tokenizeBlocks(next)`, with the first `head` and last
  `tail` blocks being the old ones (tail shifted) (AGENTS.md, ADR-024).
  Probes: no mismatch found. [F1, F4, F8, F12]
- G-TOK-5: the system claims `inFencedCode(value, pos)` agrees with
  `marked`'s fenced `code` tokens, including fences inside lists and
  blockquotes, and excluding 4-space indented fence-like lines (AGENTS.md).
  Ambiguous if the value already holds the probe character. [F3, F4]
- G-TOK-6: the system claims `processCode` decides fence closing by
  `marked`'s rule (same character, at least as long, then only spaces or
  tabs). [F1, F8]
- G-TOK-7: the system claims container child offsets map back by line map,
  never by substring search, and every child passes its own start
  (`childStarts()`), so repeated text does not map onto the first copy.

Bug history [F6]: 16 fix-touching commits. Unclosed fence dropped its last
character (9747364); nested list item offsets (351490b); repeated multi-line
comment in a container (89bae94); image alt with `](` (8bb819d); container
prefix inside inline tokens over lines (06231ac); Enter fence detection moved
to `marked` (a6adca7). Pattern: offset reconstruction by `indexOf(raw)` and
line maps drifts when text repeats, spans lines, or holds CRLF.

Unproven assumptions [F8, F11]: A1 `indexOf(block.raw)` always finds the
block (a miss silently drops it, breaking tiling and text); A2 inline `raw`
located by `indexOf` from a cursor; A3 first `](` ends link text (documented
false for linked images); A4 `altEnd` pairing equals `marked`'s (escapes,
code spans, `<` autolinks, `]` in HTML attributes); A7 the full-lex trigger
list is complete, and `OPEN_A_TAG = /<a /i` misses `<a\t`, `<a\n` (which may
also set `marked`'s `inLink`); A12 `processCode` matches `marked` for
tildes, longer closers, trailing tabs, backticks in info strings; A13 line
maps under lazy continuation (`> a\nb`), `>\ta`, `>` without space, short
list continuation indent.

Tests [F7]: `test/tokenizer.ts` (~69 tests). One unseeded no-crash fuzz
(`:1101`); bounds/coverage "properties" on fixed inputs (`:570-612`); tiling
on 10 fixed values (`:1136`). No generated invariant tests.

### 5.2 Live preview (`src/live-preview.ts`) -- pure, Node

Mechanism: `renderSegments` slices the value between token spans with
`escapeHtml`; `renderBlockToken` interleaves markers and children through
`renderRegionWithChildren` (recursive for nested containers); highlighted
fences splice the highlighter's HTML in verbatim (`renderHighlightedFence`,
~:239-275), with no try/catch and no text check.

Claims:

- G-LP-1: the system claims the rendered markup's text equals the value for
  every value (ADR-019; `renderPreview` JSDoc "@returns HTML whose text
  content equals `value`"; README `value` row). AGENTS.md lists exceptions.
  Probes: violated beyond the documented list (D1, D2). [F1, F4, F8, F12, S]
- G-LP-2: the system claims `renderPreview(v)` is the concatenation of
  `renderSegments(v)` html (ADR-023).
- G-LP-3: the system claims `rerenderSegments(prev, renderSegments(prev),
  next)` deep-equals `renderSegments(next)` ("the full render is the
  oracle", AGENTS.md, ADR-024), with and without a highlighter. Probes: 0
  mismatches in 20k + 30k + 60k single-edit cases. Chained edits through the
  cache (value_k -> value_k+1 over hundreds of edits) were not probed; the
  real cache chains. [F1, F3, F4, F8, F12]
- G-LP-4: the system claims a highlighter is called only for fenced code with
  an info string, with the first word of the info string, on the fence
  token's `text` range (to the value end for an unclosed fence) (AGENTS.md,
  ADR-021).
- G-LP-5: the system claims the highlighter contract: returned HTML text
  equals `code`, or `null`; "The core trusts this and does not verify it"
  (ADR-021). A stated trust boundary.
- G-LP-6: the system claims `watchHighlighter` returns "a function that stops
  watching" and `useHighlighter(null)` uninstalls. Probe: a watcher
  unsubscribed during an earlier watcher's callback is still called once (D19).
- G-LP-7: `escapeHtml` output, decoded, equals its input (implied by G-LP-1).

Bug history [F6]: 12 commits touch this file; container prefix inside inline
tokens over lines (06231ac); unclosed fence (9747364).

Tests [F7]: `test/live-preview.ts` (~42 tests) holds the only randomized
test in the repo: a seeded (mulberry32) differential, 250 values x 12 edits,
seeds 1 and 2, plain and highlighted (`:641-780`). AGENTS.md: "seeded and
short; raise its case count and seeds in a scratch copy to hunt for gaps",
and its values "must mostly stay clear of the full-lex cases". No generated
test of text preservation.

### 5.3 Undo history (`src/history.ts`) -- pure, Node

State: `stack`, `cursor`, `lastPushTime`, `lastInputKind`. `push(entry,
kind, before?)`; `undo()`; `redo()`; `current()`; `clear(entry)`; static
`groupTimeout`. Grouping uses `Date.now()` and `Intl.Segmenter` (fallback
`[...text].length`, code points).

Claims (README "Undo and redo restore the selection as well as the value";
ADR-025; AGENTS.md "Undo history module"):

- G-H-1: the system claims `stack.length >= 1` and `0 <= cursor <
  stack.length`.
- G-H-2: the system claims that after `push`, `current().value` is the pushed
  value; grouped entries overwrite the top.
- G-H-3: the system claims `undo()` returns the previous entry's value with
  the `before` selection stored on the entry it leaves (else the entry's own
  selection), and `redo()` returns the entry as recorded (post-edit caret);
  "never write one over the other".
- G-H-4: the system claims a push after undo truncates redo.
- G-H-5: the system claims `undo^k` then `redo^k` returns to the same entry.
- G-H-6: the system claims typing groups only when the last kind was typing,
  the caret did not move, within `groupTimeout`, no boundary character
  (space, newline) was inserted, and the edit is not bulk (replaces a
  selection or inserts more than one grapheme); `'other'` never merges;
  `undo()`/`redo()` end the group.
- G-H-7: the system claims `clear()` makes `undo()` return null.

Probe results [F3, S]: a push whose value equals the current value creates an
undo step (D6); the constructor's `initial` object is mutated (gains
`before`) and `redo()` returns the internal entry, so a caller mutating it
corrupts history (D6). Known quirks: at cursor 0 the first typed character
always starts a new entry; `undo()` and `redo()` return different shapes;
negative elapsed time (clock stepped back) groups forever; the stack is
unbounded. [F3, F4, F8, F9]

Bug history [F6]: the densest mechanism cluster after `index.ts`. Typing
group not ended by undo/redo (259246f, 0369abd); wrong undo caret (d799734,
c700e86, c9654be `rememberSelection()` after every commit); redo caret
overwriting `before` (7b10522); script edit as its own step (88e0d0f); emoji
grapheme rule (6583631); history not cleared on reset/restore (d75d9cc,
3981798); maxlength-truncated edit not pushed (f28b83f). Regression targets:
any new commit path that places the caret without `rememberSelection()`, any
write of `selStart` over `before`, `push` with and without `before`.

Tests [F7]: `test/history.ts` (~11 example tests). No model-based test.

### 5.4 Patch, selection, serialize (`src/patch.ts`, `selection.ts`, `serialize.ts`) -- browser

Claims:

- G-P-1: the system claims after any sequence of edits the host's DOM,
  serialized (excluding the line-end `<br>`), equals `renderPreview(value)`
  (ADR-023; AGENTS.md), for values `renderPreview` preserves and blocks
  without highlighter output (Prism leaves `>` and `"` unescaped).
- G-P-2: the system claims the patch never leaves an emptied span at a block
  boundary (`findBoundary`), and writes only when the range differs
  (ADR-022).
- G-P-3: the system claims DOM offsets come from the text length of segment
  markup, measured from the back for the end, so they hold for old or new
  DOM.
- G-P-4: the system claims selection offsets are UTF-16 code units, newline
  is 1, spans never affect them; a selection on an element node is converted
  to characters (`saveCaret`).

Weak points [F3, F12]: `textLength()` strips `<[^>]*>` (miscounts a `>` in an
attribute value) and counts every entity as one character (an astral
numeric entity is two code units; confirmed corrupting with a
contract-conforming highlighter, D16) and counts U+0000 that the HTML parser
drops (D14). `touchedSpan` locates removed ranges by `previousSibling`/
`nextSibling` captured at mutation time; a sibling removed by a later record
contributes nothing, so the repair range can be too small (candidate). If
`touched` under-reports, the write is skipped and `rendered = next` is stored
anyway with no self-healing. `findPosition` silently clamps an offset past
the end. [F3, F8]

Bug history [F6]: caret on an element counted child nodes (b21ce1c);
teardown leaks (aa30810).

### 5.5 Element write paths and form (`src/index.ts`) -- browser

Each value-changing path updates its own subset of derived state [F12]:

| Path | form value | validity | history | `valueAtFocus` | `input` |
|---|---|---|---|---|---|
| `value` setter | yes | yes | clear | yes | no |
| `setRangeText` | yes | yes | none | no | no |
| `reset` | yes | yes | clear | yes | no |
| `restore` | yes | yes | clear | no | no |
| undo/redo `applyHistoryEntry` | yes | no | move | no | yes |
| list Enter `applyListEdit` | yes | yes | push | no | yes |
| format `executeFormat` | yes | yes | push | no | yes |
| typed input `commitInput` | yes | yes | push | no | yes |

([S] confirmed from code: `applyHistoryEntry` at `index.ts:192-210` has no
`updateValidity()` call.)

Claims:

- G-E-1: the system claims form value tracks the value after every change
  ("Set the form value with `internals.setFormValue()` after every change",
  AGENTS.md); named enabled hosts contribute `[value]` to `FormData`,
  unnamed contribute nothing (README). [F4, F12]
- G-E-2: the system claims validity priority customError, valueMissing,
  tooShort, tooLong, recomputed after every value change and constraint
  attribute change; disabled/readonly hosts are barred (`checkValidity()`
  true). [F4]
- G-E-3: the system claims "Setting `value`, calling `setRangeText()` and
  `form.reset()` fire no `input` or `change` event" and "They are not added
  to the undo history" (README:292-294); one `input` event per user or
  script edit, dispatched after `value` updates. [F4, F12]
- G-E-4: the system claims the value setter "normalizes line endings, drops
  one leading newline, re-renders the preview and clears the undo history"
  (README:251); `restore` keeps a leading newline; a re-inserted host keeps
  its value as is. [F4, F6, F12]
- G-E-5: the system claims maxlength: "User input beyond the limit is cut
  off. A longer value set by script is kept and reports `tooLong`"
  (README:221); `limitEdit` cuts only inserted text, keeps surrounding text
  even when over the limit, never splits a surrogate pair. [F4, F6, F8]
- G-E-6: the system claims `execCommand` edits "match a textarea: exact text,
  newlines included, one `input` event, one undo step, all synchronous"
  (ADR-025). [F4]
- G-E-7: the system claims the selection API behaves like `<textarea>`, with
  documented divergences: out-of-range offsets clamped, reversed ranges
  swapped, `setRangeText` select modes per the HTML spec. [F4, F12]
- G-E-8: the system claims every host's last child is exactly one line-end
  `<br>` after setup, for every value including empty (ADR-026), restored at
  once after typing on the last line, deferred during composition. [F4, F6]
- G-E-9: the system claims `:state(empty)` is set exactly when the value is
  empty; `placeholder`, `required`, `readonly` sync to `internals.aria*`.
- G-E-10: the system claims tabindex ownership: add only when none, remove
  only its own, never touch an author's, never on disabled hosts. [F4, F3]
- G-E-11: the system claims formatting is "symmetric" (AGENTS.md) and Enter
  continues lists (task, ordered, unordered), exits on an empty item, ignores
  thematic breaks, does nothing in fenced code or during composition, and
  leaves a prevented keydown alone. [F4, F12]
- G-E-12: the system claims early props (`value`, `defaultValue` set before
  setup) are taken by setup (`takeEarlyProps`), with documented precedence.

Bug history [F6]: `src/index.ts` is touched by every fix batch (39
commits). maxlength cut the value tail (4d7f69b, `limitEdit`); invalid
attribute values (4895d1b); leading newline on restore (862a66f, 33b2208),
still lost on setters (followup 01, open); reinsert lost value (43ac799), still
loses undo (followup 02, open); NaN selection offsets (3aa90fd);
`setRangeText` range validation and preserve mode (10090a2, 1c63282) and
newline normalization (7dee6db); aria-required (0f80605, 8702ad7); readonly
aria (ac0e232); author tabindex clobbered (22d5772). Nearby variants the fixes
may have missed: maxlength on paste/drop/list/format/undo paths;
`rememberSelection()` on list/format/`setRangeText`/`value=`/undo;
selection offsets with Infinity, negatives, floats, strings.

Tests [F7]: `test/index.ts` (~278 example tests, no randomness);
`test/preact.ts` (~11); `test/bombadil.ts` (Bombadil `always` properties
`maxlengthHolds`, `formValueInSync`, `lineEndBreak` against the demo, with
an action set that does not include attribute writes, undo, or page
listeners). A sibling worktree `markdown-area.proptest` holds a
textarea-oracle browser property suite (outside scope, not examined).

### 5.6 Liveness claims [F5]

No timing SLAs; all claims are "eventually" on the browser event loop.

- G-L-1: the system claims a re-style runs after an edit, at most once per
  frame ("batched to `requestAnimationFrame` and suppressed during IME
  composition"). After a quiet period the DOM should converge to
  `renderPreview(value)` with `textContent === value`. A throwing render
  loses that frame's re-style until the next edit.
- G-L-2: the system claims the deferred re-style runs at `compositionend`
  (ADR-012), which also restores the line-end `<br>`. If `compositionend`
  never arrives, `composing` stays true forever (candidate).
- G-L-3: the system claims a highlighter notification re-styles through
  `scheduleRestyle`, pushes no history, fires no events, changes no value.
- G-L-4: the system claims a Prism grammar loads on first highlight or
  `load(lang)`; `load` "never rejects"; names sharing a loader share one
  download; unknown names return null without calling a loader
  (`Object.hasOwn`). A failed name stays failed (documented).
- G-L-5: the system claims teardown cancels the pending frame and leaves no
  listeners, observers, script handler or highlighter subscription; a
  re-inserted host keeps value and `defaultValue`.
- G-L-6: the system claims the undo grouping window closes after a pause of
  `groupTimeout`, a word boundary, a newline or a caret move.

### 5.7 Script edits (`src/script-edit.ts`, handler in `index.ts`) -- browser

Global, permanent `Document.prototype.execCommand` wrapper (ADR-025);
handler chosen by `document.activeElement`. Chromium turns a multi-line
`insertText` into one edit per line and adds a trailing newline; the handler
rebuilds the value from the pre-call selection and the text argument.
Collapsed `delete` keeps "whatever the browser removed". Risks: re-entrant
`execCommand` inside the element's own re-dispatched `input` (D11);
shadow-root hosts not routed (candidate); `scriptChanged` not reset after a
throw (candidate); a local `edits` shadows the outer `watchEdits` handle
(~:611, trap, not a bug). [F1, F3, F12]

### 5.8 Prism adapter (`src/prism.ts`) -- Node

Sets `globalThis.Prism` and `Prism.manual = true` at import; readiness per
`prism()` instance; `restoreNbsp` re-inserts U+00A0 that Prism's
`util.encode` turns into spaces, walking the HTML (tags skipped, an entity
counts as one character). Claims: G-L-4 above, and the system claims adapter
output text equals the code including NBSPs (AGENTS.md). Risks:
`restoreNbsp` assumes every `&` starts an entity terminated by `;`, and
`indexOf('>') + 1` gives 0 when no `>` follows a `<`, which could loop
forever on malformed HTML with NBSP in the code (unreachable through Prism
today; unverified). `Prism.highlight` throwing is not guarded (only loaders
are). Alias names (`js`) not registered by Prism fail permanently even when
`javascript` loaded. Loader shared by N names notifies N times. [F1, F4, F5,
F8, F9]

### 5.9 Server render (`MarkdownArea.render`) -- Node

`MarkdownArea.render({}, {children})` -> `renderPreview(normalizeAndTrim(
children))`. The system claims "the same spans" as the browser so the first
paint shows the preview, escaped (ADR-011, ADR-019). Risks: inherits every
renderer text gap (`> > a\n> > b` hydrates corrupted); a leading newline is
dropped once on the server and again by `extractDefault` on hydrate (D15).
Tests [F7]: `test/ssr.ts` (~40 example tests, pins the server-side trim at
`:364-377`). [F4, F12]

### 5.10 External dependencies [F9]

- `marked` ^18.3.0: only `Lexer.lex(source, {gfm:true})`. Incremental
  correctness depends on undocumented cross-block state (`]:` reference
  definitions, empty list items, `#word` + setext, `inLink` from `<a `,
  trailing blank-line splitting). AGENTS.md: `marked` "throws on a few
  malformed inputs, in a full lex as well"; only `inFencedCode` catches it.
  A version bump can invalidate `isNonLocal` (`tokenizer.ts:238`).
- `microtags` ^0.1.8: builder, `.formAssociated()`, `ctx.internals`,
  `ctx.form`, `ctx.onCleanup`, SSR `render`; `microtags/render-support`
  required (ADR-010). Teardown registered at the very end of setup (~:1263):
  a throw between `:190` and `:1263` would skip registration and leak the
  document listener, observers, script handler and subscription (candidate).
- Prism (`prismjs/components/prism-core.js`): process-global grammars.
- Browser APIs: `contenteditable="plaintext-only"` (ADR-012), Selection/Range,
  `ElementInternals` (`states` guarded for Safari < 17.4), three
  MutationObservers, rAF (does not fire in background tabs),
  `Intl.Segmenter` (fallback differs on ZWJ emoji), `Date.now()` (not
  monotonic).
- Preact: props before upgrade through prototype accessors and `earlyProps`;
  capture `input` + `stopImmediatePropagation` hides the native event from
  framework `onInput`. A controlled component that sets `value` in `onInput`
  clears undo history on every keystroke (design consequence; README stance
  unchecked). [F1]

## 6. Defects and limitations

### 6a. Confirmed by a probe

Each entry names the probe input. "Node" = esbuild bundle of `src/`;
"Chromium" = wildcard agent's headless Chromium run.

- D1. Full render does not preserve text for nested containers across lines,
  a class wider than documented. [F4, F8, F12, S] Node:
  `"> > a\n> > b"` -> text `"> > a\n> >> > b"` (re-confirmed [S]); also
  `"> b*\n> > <!--\n> > "`, `"2) a\n   *a\n  *a*\n> > \n> > "`,
  `"> > http://x.y **b**\n> > \n* "`, `"> > \t<a "`. One input
  (`"2) ```\n>\n> > --> [x]: /u\n>![i](p) 😀"`) yields output containing a
  lone high surrogate `\ud83d`. Element (Chromium): `el.value = '> > a\n> >
  b'` reads back `'> > a\n> >> > b'`; one typed character later
  `'> > a\n> >> > > >> > bc'`. Iterating `v -> text(renderPreview(v))` grows
  the run 1, 3, 7, 15. SSR writes the same duplicated markup. A flat-atom
  generator found none in 40k; a line-structured generator with container
  prefixes found 20 in 30k. The specific `> > a\n> > b` is documented
  (6c); non-idempotent growth, the wider class and the lone surrogate are
  not.
- D2. Nested empty list items gain characters. [F4, S] Node: `"1. *\n"` ->
  `"1. *\n\n"` (re-confirmed [S]); `"- - \n"` -> `"- -  \n"`; `"- *    "`
  gains a space. AGENTS.md says "some nested empty list items"; the probe
  shows any item whose content is itself an empty bullet or number.
- D3. Token ranges out of bounds or inverted. [F4, F8, S] Node: `"*"`
  list-item marker `{0,2}` on a 1-character value; `"#"` marker `{0,2}` and
  text `{2,1}`; `"    *"` text `{6,6}` on 5 characters; `"\t !["` text
  `{5,5}` on 4; `"\t [x]- [x]> é</a>a</a>"` text `{23,23}` beyond length;
  reference link with definition text `{3,1}` and a marker before its
  block. (The guarantees agent also listed `"1."`; [S] re-probe shows its
  ranges are in bounds, so that one is withdrawn.) `renderPreview` clamps via
  `slice`, but the highlighter code slice, `inFencedCode` and patch offsets
  consume ranges.
- D4. Deep blockquote nesting overflows the stack. [F8, S] Node:
  `'>'.repeat(2000) + ' a'` (and `'> '.repeat(2000) + 'a'`) throws
  `RangeError: Maximum call stack size exceeded` from `renderPreview`
  (re-confirmed [S]); 1500 is fine; `marked`'s lexer alone is fine, so the
  recursion is in container processing / `renderRegionWithChildren`. No
  try/catch in `applyPreview`, so in the element it propagates out of
  `value=`, `commitInput`, undo/redo, reset/restore and the rAF.
- D5. A throwing highlighter makes `renderPreview` throw. [F8] Node: stub
  highlighter whose `highlight()` throws. Same for `Prism.highlight` throwing
  inside the adapter. State after a throw in the element (code reading):
  `rendered` and `lastHostText` not updated, `pendingRestyle` already
  cleared, the re-style lost until the next edit.
- D6. `UndoHistory` creates no-op steps and aliases caller objects. [F3, S]
  Node: `push({value:'a',...}, 'other')` on current value `'a'` creates a
  step (undo returns the same value); the constructor's `initial` object
  gains a `before` field (re-confirmed [S]); mutating the object `redo()`
  returns changes `current()`. `commitInput`'s maxlength path guards no-ops;
  the normal path, `applyListEdit` and `executeFormat` do not.
- D7. Undo/redo does not recompute validity. [F12] Chromium: `required`
  host, type `x`, Ctrl+Z -> value `''`, `validity.valueMissing === false`,
  `checkValidity() === true`. Same exposure for minlength/maxlength.
- D8. `setRangeText` is outside history and the next undo removes it. [F3,
  F12] Chromium: `'abc'`, `setRangeText('X',0,0)`, type `d` -> `'Xabcd'`,
  Ctrl+Z -> `'abc'`.
- D9. `setRangeText` while focused, then blur, fires `change`. [F12]
  Chromium: 1 `change` event (textarea: 0); contradicts README:292.
- D10. Setting the `name` attribute after setup leaves the field out of
  `FormData`. [F3, F4, F12] Chromium: `el.setAttribute('name','body')` ->
  `new FormData(form)` has no entry until the next edit. Attribute filter
  (`index.ts:1193`) lacks `name` ([S] confirmed in code).
- D11. Re-entrant `execCommand` inside a page `input` listener is not
  committed. [F12] Chromium: listener turns `--` into U+2014 (em dash); value
  `'a\u2014'`, `FormData.get('re')` is `'a--'`, undo goes to `'a-'`. The inner
  edit's native `input` events reach page listeners unfiltered; Chromium's
  multi-line split is not repaired. Applies to listeners on undo, list Enter
  and formatting `input` events too.
- D12. Selection is document-global; a selection setter steals focus. [F12]
  Chromium: with hosts A (selection 1..3) and B, `B.setSelectionRange(2,2)`
  makes A read `0,0`, moves focus to B, and the user's next keystroke lands
  in B. `setRangeText(r)` without offsets while the document selection is
  elsewhere replaces at offset 0.
- D13. Non-string values throw after setup. [F12] Chromium: `el.value = 5`
  and `el.value = null` throw `TypeError: value.replace is not a function`
  (textarea gives `'5'` / `''`); the pre-setup prototype accessor calls
  `String(v)`. `setRangeText` with a non-string replacement throws too.
- D14. U+0000 is dropped from the value. [F12] Chromium: `el.value = 'a\0b'`
  -> `'ab'` (the HTML parser drops NUL when `patchHost` parses markup);
  `textLength()` still counts it, so later DOM offsets are one off.
- D15. A leading newline is dropped twice. [F12] Chromium: fallback
  `<textarea>\n\nfoo</textarea>` (parser already dropped one) gives value
  `'foo'` with JS and submits `'\nfoo'` without; SSR `children:'\n\n# T'`
  renders `'\n# T'` and hydrates to `'# T'`.
- D16. `textLength()` miscounts astral numeric entities. [F3, F12] Chromium:
  a contract-conforming highlighter emitting `&#128512;` for each emoji;
  ``'```js\n😀😀\n```\n\nhello world'`` plus one keystroke at the end becomes
  ``'```js\n😀😀\n```hello world!'`` (the `\n\n` after the fence deleted);
  later edits corrupt further. Prism never emits numeric entities, so the
  shipped adapter is not affected.
- D17. Formatting toggles are not involutions; unwrap is refused over
  maxlength. [F12] Chromium: `***abc***` with `abc` selected, Ctrl+I twice ->
  `**abc**` then `*abc*`; `****` caret at 2, Ctrl+I twice -> `**` then `''`;
  `'**abcdef**'` with `maxlength=3` and Ctrl+B stays unchanged though the
  unwrap is shorter.
- D18. Enter's list rules disagree with the tokenizer. [F12] Chromium:
  `'para\n\n    - code'` + Enter adds `'    - '` inside indented code;
  `'1234567890. x'` + Enter -> `'1234567891. '` (not a list item in
  CommonMark/`marked`; `parseInt` loses precision past 2^53); no
  continuation inside `> - a`.
- D19. A watcher unsubscribed during `useHighlighter` is still called. [F3,
  S] Node: watcher A unsubscribes B in its callback; `useHighlighter(null)`
  still calls B once (snapshot `[...watchers]`). Contradicts "Returns a
  function that stops watching". In the element this can re-subscribe a
  torn-down host and re-arm a rAF (requires a nested microtask checkpoint).

Probed and not found: incremental vs full render mismatch (0 in 110k+
single edits, [F1, F8, F12]); `marked` throwing (0 in 30k+, [F8, F12]);
text-preservation failures outside `]:` with flat generators ([F1, F8]).

### 6b. Candidates from code reading only

- C1. `composing` stuck if `compositionend` never arrives (blur, removal,
  `contenteditable` removed by `updateEditable`, disable): no re-style, no
  line-end restore, no list Enter, script edits unwrapped. [F3, F5]
- C2. maxlength branch of `commitInput` calls `applyPreview` and
  `restoreCaret` during composition; the rAF callback does not check
  `composing`. [F3, F12]
- C3. Each `insertCompositionText` input is its own `'other'` commit: one
  undo step and one `input` event per intermediate composition string. [F12]
- C4. `touchedSpan` stale-sibling under-report -> DOM differs from
  `renderPreview` with no self-healing. [F3]
- C5. Re-setup tabindex leak (`ownTabindex` reset; leftover `tabindex="0"`
  kept after `readonly` removal); stale `contenteditable` on a host that
  gains `readonly` while detached; `_customError` lost on re-setup. [F3]
- C6. `restyleAll` after teardown re-arms a rAF that nothing cancels. [F3]
- C7. A throw between setup line ~190 and cleanup registration (~1263)
  leaks the document listener, observers, script handler and subscription.
  [F3]
- C8. Script-edit routing by `document.activeElement` misses a host inside a
  page shadow root (one probe got the right value; events and history not
  checked). [F3, F12]
- C9. `scriptChanged` not reset when `run()` throws: DOM changed, nothing
  committed. [F3]
- C10. Page writes to `host.textContent` leave form value, validity, history
  and `lastHostText` stale until the next `input`. [F3]
- C11. `lastSelection` stale after `value=`, reset, restore and selection
  setters; a later undo restores a caret beyond the new text (clamped). [F3,
  F6]
- C12. `Date.now()` stepping back groups forever; `Intl.Segmenter` absence
  changes grouping for ZWJ emoji. [F3, F8, F9]
- C13. `OPEN_A_TAG = /<a /i` misses `<a\t`, `<a\n`; if those set `marked`'s
  `inLink`, the incremental lex diverges. [F8]
- C14. `lexBlocks` silently skips a block whose `raw` is not found; tiling
  and text would break. [F1, F8, F12]
- C15. `restoreNbsp` infinite loop on HTML with a bare `<` and no `>` when the
  code holds NBSP (unreachable via Prism). [F8]
- C16. `limitEdit` can exceed `max` by one when surrounding text already
  splits a pair (`head--`/`tail--` widening). [F8]
- C17. Prism alias names not registered by Prism fail permanently. [F5]
- C18. Ctrl+Shift+Z reports `key === 'Z'` on Windows/Linux and misses the
  keydown redo check (native `beforeinput historyRedo` probably covers it).
  [F12]
- C19. `inFencedCode` probe character ambiguous when the value contains it.
  [F3]
- C20. `restore` does not update `valueAtFocus` (spurious `change` after a
  restore while focused). [F3]
- C21. Unbounded undo stack; unbounded `watchEdits` pending records during
  long compositions. [F3]
- C22. Controlled Preact usage clears undo on every keystroke through the
  value setter. [F1]

### 6c. Documented known limitations (AGENTS.md, README, ADRs, tickets)

These are stated limits. A property should exclude them explicitly (and
can test the exclusion boundary), not report them as new faults.

- Reference links (`[x]` with a definition): `renderPreview` does not
  preserve text; marker one character before its block; duplicates text.
- Nested blockquote over two lines duplicates text (`> > a\n> > b`).
- A list inside a blockquote gets no inline child tokens (`> - **a**`).
- A linked image (`[![alt](a.png)](b)`) splits early.
- CRLF values: token offsets count CRLF as one; markup misaligned; a value
  with a CR is lexed incrementally but rendered in full.
- Segment markup text length != range length (CRLF, indented code takes the
  following newline, bare reference link).
- A value ending in an empty `- ` or `2. ` item renders as plain text.
- `marked` throws on a few malformed inputs, in a full lex as well.
- Highlighter output is trusted, not verified (ADR-021); Prism leaves `>`
  and `"` unescaped so highlighted blocks do not string-match the serializer.
- A highlighter whose output changes without `subscribe` leaves the cache
  stale (ADR-021).
- Enter at the end of a span made `display:block` by author CSS still
  doubles (ticket 05).
- `execCommand` wrapper is global, never uninstalled, Chromium-shaped.
- Value/defaultValue setters drop a leading newline; `el.value = el.value`
  is not idempotent for values starting with `\n` (README:251; followup 01
  will change it).
- Undo history lost on remove + re-insert (followup 02).
- `inFencedCode` lexes the whole value on every list Enter (followup 03).
- A failed Prism language stays failed for the life of the page.
- Documented textarea divergences: reversed `setSelectionRange` swapped;
  negative offsets clamped; script-set over-long values report `tooLong`;
  single validity flag by priority; `input` is a plain `Event`.
- In tests, `execCommand('insertText')` fires no `beforeinput`; a test must
  wait a task after moving the caret.

## 7. Existing test strategy [F7]

All suites use `@substrate-system/tapzero`. `npm test` = `test:types &&
test:tokenizer && test:live-preview && test:history && test:ssr &&
test:browser && test:preact`. Node suites: `npx esbuild ./test/X.ts --bundle
--format=cjs --platform=node --loader:.css=empty | node -` (no
`import.meta.url` in CJS bundles; derive paths from `process.cwd()`).
Browser suites: `esbuild ./test/index.ts --bundle --loader:.css=text |
tapout -t 60000`, port 8123, explicit `GLOBAL_TEST_RUNNER.onFinish(() =>
window.testsFinished = true)`, unique host ids, `el.remove()` at the end.
`@hegeldev/hegel` ^0.6.6 is installed and unused. No Antithesis SDK
assertions in `src` (`existing-assertions.md`); three Bombadil `always`
properties in `test/bombadil.ts`.

Gaps: no model-based test of the element or `UndoHistory`; no generated test
of text preservation, token bounds, tiling, `restoreNbsp`, `limitEdit`, SSR
round trip; the only differential is short and single-edit; browser tests have
no randomness, no multi-host, no page-listener re-entrancy, no attribute
churn, no timing interleavings. Manual only: CJK IME, mobile, screen readers,
Edge/Safari/Firefox, 20-60 KB documents.

## 8. Testing seams

### Pure, Node-testable (exported)

From `src/tokenizer.ts`:

```ts
tokenizeBlocks(value:string):Block[]
tokenize(value:string):Token[]
retokenizeBlocks(previousValue:string, previous:Block[],
    value:string):{blocks:Block[]; head:number; tail:number}
inFencedCode(value:string, pos:number):boolean
// Range{start,end}; Block{start,end,tokenStart,tokens};
// Token{kind,markers:Range[],text:Range,url?,depth?,lang?,ordered?,
//     checked?,children?}
```

From `src/live-preview.ts`:

```ts
renderPreview(value:string):string
renderSegments(value:string):Segment[]          // Segment = Block & {html}
rerenderSegments(previousValue:string, previous:Segment[],
    value:string):Segment[]
escapeHtml(text:string):string
useHighlighter(h:Highlighter|null):void         // module-global; reset to null
watchHighlighter(cb:(h:Highlighter|null) => void):() => void
// Highlighter{highlight(code,lang):string|null; subscribe?(l):() => void}
```

From `src/history.ts`:

```ts
new UndoHistory(initial:{value:string; selStart:number; selEnd:number})
push(entry, kind:'typing'|'other', before?:{start:number; end:number}):void
undo():HistoryEntry|null
redo():HistoryEntry|null
current():HistoryEntry
clear(entry):void
UndoHistory.groupTimeout:number                 // static; save and restore
// depends on Date.now() (stub it) and Intl.Segmenter
```

From `src/prism.ts`: `prism(languages:Record<string, LanguageLoader>)`
returning a `Highlighter` with `load(lang)`. Importing it sets
`globalThis.Prism`; `Prism.languages` is process-global.

Server render: `MarkdownArea.render({}, {children})` from `src/index.ts`
runs in Node (with `microtags/render-support`), as `test/ssr.ts` does.

Unexported pure helpers (need the element, a test-side copy, or a source
change, which is out of scope): `limitEdit(prev, next, max, caret, prior?)`
(`index.ts:~1368`), `parseLength`, `normalizeAndTrim`, `normalizeNewlines`,
`getListContinuation` (inside setup), `textLength` (`patch.ts`),
`restoreNbsp` (`prism.ts`), `graphemes`/`isBulk` (`history.ts`).

### Browser-only surfaces

The element (`define('markdown-area')`): typing via `userEdit` (the original
`execCommand` captured before the wrapper), `document.execCommand` (script
edits), `value`/`defaultValue`, selection API, `setRangeText`, form
lifecycle (`FormData`, reset, restore via history navigation, validity,
`disabled`/`readonly`/`required`/`minlength`/`maxlength`/`name`), keyboard
(Enter lists, B/I/U/K, undo/redo), composition events, remove/re-insert,
multi-host pages, highlighter swaps. Internals via `hostWithInternals`
(wrapped `attachInternals`); DOM checks via `serializeNodes`,
`contentNodes(el)`, `innerBreaks(el)` in `test/index.ts`. `patchHost`,
`saveCaret`/`restoreCaret`, `findBoundary`, `watchEdits` need a real DOM.

### Hegel

Hegel (`@hegeldev/hegel` 0.6.6) runs in Node against an esbuild ESM bundle
built with `--external:@hegeldev/hegel`, and in the tapout browser runner
when its wasm is inlined as a data URL (verified by the orchestrator). Node
is the fast path for sections 5.1-5.3, 5.8, 5.9. Browser Hegel tests must
follow the shared-document rules (unique ids, `el.remove()`, restore
`groupTimeout` and `useHighlighter(null)`), keep inside tapout's time budget,
and kill port 8123 before running.

### Productive generators and oracles [F8, F12, F3]

1. Line-structured markdown: per-line container prefix stack (`> `, `> > `,
   `- `, `1. `, `2) `, `- [ ] `, indents, tabs) plus inline atoms, with NUL,
   NBSP, astral characters, CR/CRLF. Flat token alphabets miss D1.
2. Edit scripts (insert/delete/replace), biased to block boundaries and to
   `]:`, `<a `, setext underlines, empty list items, fences; chained through
   the cache for hundreds of steps.
3. A pure string model or a `<textarea>` twin for value, selection, focus,
   events and validity, filtered for 6c divergences.
4. `consistent(el)` after every operation: validity equals a recomputation
   from value and attributes; `FormData.getAll(name)` is `[value]` when named
   and enabled; `:state(empty)` iff empty; last child is one `<br>`; value
   equals the model.
5. A contract-conforming adversarial highlighter (named/decimal/hex
   entities, random spans and attributes containing `>`).
6. Page-listener behaviors (`value=`, `setRangeText`, `execCommand`) in the
   op alphabet; multi-host sequences.
7. `UndoHistory` reference model with a stubbed clock.

## 9. Failure-prone areas ranked by risk

Risk weighs user-visible severity (data loss first), likelihood under real
use, evidence (confirmed beats candidate), and coverage gaps.

1. Full-render text preservation and the value it writes back (`renderPreview`
   -> `applyPreview` -> `value`, SSR). Silent value corruption, growth on
   each edit, lone surrogates; wider than documented. D1, D2, D15. [F4, F8,
   F12]
2. Write-path bookkeeping divergence (validity after undo, `setRangeText`
   history and `change`, `name` attribute and `FormData`, `restore`
   `valueAtFocus`). Wrong form submission and lost edits. D7-D10, C20.
   [F3, F4, F12]
3. Undo history (pure stack and element integration): no-op steps,
   aliasing, grouping by time and graphemes, caret `before` vs post-edit;
   historically the densest fix cluster. D6, D8, C3, C12. [F3, F4, F6]
4. Re-entrancy and script edits (`dispatching`/`scriptChanged`, page `input`
   listeners that edit, shadow roots, Chromium multi-line splitting). D11,
   C8, C9. [F3, F12]
5. Render robustness: no error containment in `applyPreview` (stack overflow
   on deep nesting, throwing highlighter, `marked` throws). D4, D5. [F1,
   F8, F12]
6. Tokenizer offset reconstruction (`indexOf(raw)`, container line maps,
   fence closing, silent block skip): out-of-bounds and inverted ranges.
   D3, C14. [F1, F4, F6, F8]
7. Patch and DOM offset accounting (`textLength` entities, NUL, attribute
   `>`, `touchedSpan` stale siblings, no cache self-heal). D14, D16, C4.
   [F3, F12]
8. Selection and focus (document-global selection, focus theft, offset
   mapping on element nodes, stale `lastSelection`). D12, C11. [F6, F8,
   F12]
9. IME composition (`composing` flag lifetime, maxlength rewrite during
   composition, rAF not checking `composing`, per-step undo). C1-C3. [F3,
   F5, F12]
10. Incremental tokenize/render boundary rules. No counterexample found,
    but every rule so far was added after a failure, chained-cache drift is
    untested, and `OPEN_A_TAG` may be incomplete. C13. [F1, F3, F4, F6, F8,
    F12]
11. Lifecycle (remove/re-insert, teardown completeness, tabindex ownership,
    custom error, rAF re-arm, watcher snapshot). D19, C5-C7. [F3, F5, F6]
12. Input normalization asymmetry across equivalent APIs (non-string values,
    leading newline per path, NUL). D13, D14, D15. [F5, F6, F12]
13. maxlength `limitEdit` and other write paths' limit checks (surrogates,
    over-limit unwrap). D17, C16. [F4, F6, F8]
14. Keyboard semantics vs tokenizer (formatting involution, Enter list rules
    in indented code, huge ordered markers). D17, D18. [F12]
15. Prism adapter (NBSP restoration, load lifecycle, aliases, unguarded
    `highlight`). C15, C17. [F5, F8, F9]
