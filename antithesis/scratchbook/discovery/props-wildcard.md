# Focus 11 -- Wildcard: property entries

Provenance: Focus 11 Wildcard. Source: sut-analysis.md, AGENTS.md, ADR-019/
023/025, README, `src/` at HEAD 70de78a (identical to 1b71452 for `src`).
All probes were throwaway Node bundles of `src/` and headless Chromium
(Playwright) pages in the scratchpad (`/private/tmp/claude-501/s/109694201414/scratchpad/wild2/`).
No repo file outside `antithesis/` was changed.

These entries are the cross-cuts the other foci do not build alone. Each
uses an oracle that needs no reference implementation: a metamorphic
relation (paths that must agree, an edit that must not change meaning) or
a weaker invariant that must hold even inside a documented limitation.
Three of them question the frame:

- `value === textContent` is a definition, so the real check is that a
  re-style writes back the text it was given.
- "The full render is the oracle", but that oracle changes text, so the
  question is whether its loss is bounded.
- A documented limit ("an empty `- ` item renders plain") is a symptom of
  a wider silent skip in block discovery.

Shared test plumbing: `test/hegel/_property.ts` (`property`,
`propertyAsync`), `test/hegel/_generators.ts` (`markdown`, `markdownLF`,
`line`, `inlineText`). Node suites: `npm run test:hegel:node`. Browser
suites: `npm run test:hegel:browser` (tapout, unique host ids,
`el.remove()`, `useHighlighter(null)` before a test ends, kill port 8123
first).

### restyle-never-changes-value -- A re-style never changes the value

| | |
|---|---|
| **Type** | Safety |
| **Property** | The system claims a re-style is presentation only: "That changes no value: no history, events or validity" (`src/index.ts:1247-1249`, about highlighter notifications), and every rAF re-style is assumed to be the same, because form value, validity and history are synced before it. The property verifies that `applyPreview` leaves `host.textContent` equal to the text it was asked to render, for every value, including the documented renderer gaps. |
| **Invariant** | `Always`, SUT-side at the end of `applyPreview` (`src/index.ts:142`): message "applyPreview wrote back the value it rendered" with condition `host.textContent === value`. Workload-side `Always` across a notification or a frame: `el.value` unchanged, `FormData.get(name) === el.value`, no `input` event, validity equal to a recomputation. `Always` because each violation silently changes what the form submits. |
| **Antithesis Angle** | Interleavings of highlighter notifications (Prism grammar settling, `useHighlighter` swaps) with typing frames, list Enter and formatting. Each notification re-renders every host in full (`restyleAll`), so the growth needs no user action. Timing decides how many re-styles happen between a value read and a form submit. |
| **Why It Matters** | Confirmed in Chromium: `'[x]\n\n[x]: /u'` (a reference definition, ordinary markdown) grows by a copy of `[x]: /]` on `value=`, then doubles per notification; `FormData` stays at the old text; 0 `input` events; with `maxlength=30` the value reaches 147 characters while `validity.tooLong` is false. Autosave reads text the user never typed while the form submits another string. |

**Open Questions:**

- Is a renderer gap meant to change the value, or should `applyPreview` fall back to plain escaped text? `(needs human input)`
- If the value can change on re-style, should that fire `input` and resync form value, validity and history?
- Does SSR then hydrate on a reference-link page reach the element already grown? (code reading says yes; not probed)

- Confidence: high (violated; mechanism read in code)
- Provenance: Focus 11 Wildcard
- Test surface: the element in tapout (Hegel browser suite); `useHighlighter` from `src/live-preview.ts` to trigger `restyleAll`; `FormData`, `validity`, an `input` counter.
- Generator: `markdown` from `_generators.ts`, plus forced members of the known gap class (`[id]` with `[id]: url` definitions, `> > ` runs over lines, `1. *`, `- - `). Op sequence: `value=`, k notifications (`useHighlighter({highlight:() => null})` then `null`), script edits at random offsets. Optional `maxlength` and `required`.
- Oracle: after every op and two frames: `el.value` equals the value after the previous op (or the model result for an edit); `new FormData(form).get(name) === el.value`; `input` count unchanged across notifications; `el.validity.tooLong === (el.value.length > max)`.
- Evidence: properties/restyle-never-changes-value.md

### render-readback-is-a-projection -- Renderer loss is stable and well-formed

| | |
|---|---|
| **Type** | Safety |
| **Property** | With `f(v)` the text of `renderPreview(v)`, the property checks that `f(f(v)) === f(v)` and that `f(v)` is well-formed UTF-16 whenever `v` is, for every value with no exclusions. This is the weakest promise that makes a documented "does not preserve text" limit tolerable: the change happens once and is stable. |
| **Invariant** | Two workload `Always` assertions in Node: "render read-back is idempotent" (`f(f(v)) === f(v)`) and "render read-back keeps UTF-16 well-formed" (`!v.isWellFormed() \|\| f(v).isWellFormed()`). `Always` because the element applies `f` on every re-style, so one non-idempotent value is unbounded growth. |
| **Antithesis Angle** | Adversarial text only. The danger is repetition: each frame or notification applies `f` again (see `restyle-never-changes-value`). |
| **Why It Matters** | Probe of 60,000 line-structured values: 892 lossy, all of them longer than the input, 879 of those not idempotent. Documented cases grow too (`[x]\n\n[x]: /u`, `> > a\n> > b` at 1, 3, 7 copies, `1. *\n`). 4 well-formed inputs produced a lone high surrogate. |

**Open Questions:**

- Does "the renderer does not preserve the text of every value" allow growth, or only a one-time change? `(needs human input)`
- Should well-formedness also be asserted on the element write paths (formatting, `limitEdit`, undo caret)?

- Confidence: high (violated)
- Provenance: Focus 11 Wildcard
- Test surface: `renderPreview` from `src/live-preview.ts` (Node Hegel suite).
- Generator: `markdown` (structured, mixed line endings, arbitrary text) with no filter, plus a branch that appends a reference definition for a bracketed label in the value. Assume `v.isWellFormed()` for the second assertion.
- Oracle: an HTML text extractor in the test (strip tags, decode `&amp; &lt; &gt; &quot;` and numeric entities); compare `f(f(v))` with `f(v)`; `String.prototype.isWellFormed`.
- Evidence: properties/render-readback-is-a-projection.md

### trailing-whitespace-keeps-block-tokens -- One trailing space does not unstyle a block

| | |
|---|---|
| **Type** | Safety |
| **Property** | CommonMark gives one trailing space or tab no meaning, so the property checks that appending a single space or tab to the last non-blank line of a value leaves the multiset of `tokenize` kinds (children included) unchanged. Underneath it, every block `marked` emits must be located in the value. |
| **Invariant** | Workload `Always` in Node: "trailing space keeps token kinds", `kinds(tokenize(v)) === kinds(tokenize(v + ws))` when the last line of `v` is non-blank and does not end in whitespace. SUT-side companion, a distinct message: `Unreachable` at `src/tokenizer.ts:82`, "tokenizer: lexed block not found in value". `Always` for the relation; `Unreachable` for the skip, which must never run. |
| **Antithesis Angle** | Adversarial text, and typing order in the element: every space typed in the last list item of a document puts the value in the failing state until the next character, and the re-style frame runs in that window. |
| **Why It Matters** | Confirms candidate C14 with a common trigger: `marked` rewrites a final list's raw (`"- a "` -> raw `"- a\n"`), `indexOf` misses it, and the whole list loses its tokens (`'- **word** '` shows 0 spans in Chromium; `'- **word**'` and `'- **word**  '` show 5). The documented "empty `- ` item renders plain" limit is a symptom of this. Text and tiling still hold, so existing properties never see it. |

**Open Questions:**

- Is the documented "value ending in an empty `- ` item renders plain" limit meant to cover any final single trailing space? `(needs human input)`
- Which `marked` block types rewrite `raw` at end of input? `(partial: lists do; HTML, table, paragraph, heading, blockquote and code do not)`
- Can `retokenizeBlocks` hit the skip mid-document? `(partial: code reading says only at the value end, because slices end on line boundaries; not probed)`

- Confidence: high (violated in Node and Chromium; mechanism read in code)
- Provenance: Focus 11 Wildcard
- Test surface: `tokenize`, `tokenizeBlocks` from `src/tokenizer.ts` (Node); optional browser echo: count of `.md-list-item` spans after `el.value = v` vs `v + ' '`.
- Generator: `markdownLF` whose last line is non-blank, often a list line (`- `, `1. `, `- [ ] `, nested `  - `, lazy continuation text after a list), and a whitespace character from `[' ', '\t']`. Secondary: append to a random non-blank line, excluding lines that are only a container marker (`> - `), which change `marked` structure for other reasons.
- Oracle: sorted list of token kinds (recursing into `children`) before and after; also `Lexer.lex(v)` block count equals the number of blocks with tokens or spaces that `tokenizeBlocks` located (a direct check on the skip).
- Evidence: properties/trailing-whitespace-keeps-block-tokens.md

### enter-adds-exactly-one-list-item -- List continuation adds exactly one list item

| | |
|---|---|
| **Type** | Safety |
| **Property** | When Enter continues a list (the handler prevents the default and inserts `"\n" + marker`), the property checks that the number of `list_item` tokens `marked` finds in the value goes up by exactly one. That holds only if the caret line was an item, and the edit neither destroyed nor nested items. |
| **Invariant** | Workload `Always` per Enter that was handled: "list continuation adds one marked list item", `countItems(lex(after)) === countItems(lex(before)) + 1`. Recorded only when `keydown.defaultPrevented` and the value changed (a handled continuation); empty-item exit is excluded. `Always` because every press that fails it shows the user a structure they did not ask for. |
| **Antithesis Angle** | Adversarial document context (paragraph before a list, HTML blocks, indented code, nested markers in the rest of the line) and caret position (start of item text vs end). There is no timing component beyond the documented task wait after `setSelectionRange`. |
| **Why It Matters** | Chromium: `'para\n2. x'` + Enter -> `'para\n2. x\n3. '` (0 items before and after); `'<div>\n- a'` continues inside an HTML block; `'para\n1. x'` with the caret after `1. ` -> `'para\n1. \n2. x'`, and the list disappears (1 -> 0 items, 0 spans). Node model of the handler: 1,897 of 11,606 continuations were not +1. |

**Open Questions:**

- Is the regex rule or `marked`'s list detection the source of truth for "inside a list item"? (shared with Focus 4 `list-enter-continuation-matches-marked`) `(needs human input)`
- Should Enter at the start of an item's text insert an empty item above it?

- Confidence: high (violated)
- Provenance: Focus 11 Wildcard
- Test surface: the element in tapout (Enter `KeyboardEvent` with `cancelable:true` after `value=`, `focus()`, `setSelectionRange`, one task wait); `Lexer` from `marked` in the test for the count. A faster Node pre-check can copy the handler's regexes, but only the browser test exercises the real handler.
- Generator: a short document of 1-6 lines from `line`, biased to list lines, with 0-2 context lines before (`para`, `<div>`, blank, `    ` indented, setext underline); a caret at line ends, at item content start, and mid-line; skip positions where `inFencedCode` is true.
- Oracle: recursive count of `list_item` in `Lexer.lex(value, {gfm:true})` before and after; assert +1 when the handler acted.
- Evidence: properties/enter-adds-exactly-one-list-item.md

### equivalent-edit-paths-converge -- Equivalent edit paths reach the same state

| | |
|---|---|
| **Type** | Safety |
| **Property** | From the same value, replacing range `[i, j)` with `s` through a page's `execCommand('insertText')`, through `setRangeText(s, i, j)`, or by setting `value` to the result gives the same value, markup, `FormData`, validity flags and `:state(empty)`. The property also checks that the three hosts then answer an identical next edit identically. History and events are excluded, since they differ by design. ADR-025 claims execCommand edits "match a textarea: exact text, newlines included". |
| **Invariant** | Workload `Always` in the browser: "equivalent edit paths converge", a deep-equal of the snapshots of the three hosts after the edit and again after a shared follow-up edit. `Always`, because a path-dependent value is data corruption that depends on how a page chose to write. |
| **Antithesis Angle** | Explores the order of the queued `selectionchange` and the script edit (the required task wait), the frame between edit and follow-up, and the hidden per-host state (`lastHostText`, `lastSelection`, `rendered`) that only the follow-up exposes. |
| **Why It Matters** | Chromium: `execCommand('insertText', false, '\r\n')` doubles the newline whenever the value has styled content (`'# a'` + `'\r\nb'` -> `'# a\n\nb'`; textarea and `setRangeText` give `'# a\nb'`), turning soft breaks into paragraph breaks and tight lists into loose ones. The handler rebuilds the value from the raw argument without normalizing, and `patchHost` miscounts the CR. With CR excluded and preserved values only, 596 cases converged. |

**Open Questions:**

- Should the execCommand handler normalize `\r\n?` like `setRangeText` and the value setter? (ADR-025 implies yes)
- Should undo be part of the follow-up comparison for the `setRangeText`/`value=` pair? Depends on the sut-analysis question on `setRangeText` history. `(needs human input)`
- Is typing (original `execCommand` via `userEdit`) a fourth path that must converge on everything but history? (not probed)

- Confidence: high for the CR violation; medium that no other divergence exists
- Provenance: Focus 11 Wildcard
- Test surface: three hosts per case in tapout, in one `<form>` with names; `document.execCommand` (the wrapped one, a page edit), `setRangeText`, `value`; `serializeNodes` or `innerHTML` for markup.
- Generator: `v` from `markdownLF` (no leading `\n`), `0 <= i <= j <= v.length`, `s` from an insert alphabet that includes `\r\n`, `\r`, `\n\n`, list markers, `**`, emoji and words; random `required`/`minlength`; a follow-up offset `k`. Use `tc.assume` to drop values (and results) whose `renderPreview` text differs from the value, so this property stays separate from the renderer-gap ones.
- Oracle: equality of `{value, innerHTML, FormData.get(id), validity.valid, valueMissing, tooShort, :state(empty)}` across the three hosts, and `value` equal to the string model `(v.slice(0,i) + s + v.slice(j))` with `\r\n?` -> `\n`; repeat after the follow-up edit.
- Evidence: properties/equivalent-edit-paths-converge.md

### format-shortcut-yields-recognized-token -- A formatting wrap is the token it claims

| | |
|---|---|
| **Type** | Safety |
| **Property** | README: Ctrl/Cmd+B, I, U "Toggle `**strong**` / `*emphasis*` / `__underline-bold__` around the selection". For a selection CommonMark can emphasize (non-empty, one line, word characters at both ends, no marker characters inside or adjacent), the property checks that a wrap produces a value where `tokenize` reports a token of the matching kind whose `text` range is exactly the new selection. |
| **Invariant** | Workload `Always`: "formatting wrap yields a matching token", checked after each Ctrl+B/I/U that wrapped (the value grew by two markers). `Always` because the shortcut's whole contract is that the selection becomes styled. |
| **Antithesis Angle** | Context and ordering: a shortcut followed by typing a space, in the last list item, before the next frame. The shortcut's own `applyPreview` and the frame after the following keystroke both render the failing state. |
| **Why It Matters** | 2,961 of 50,000 restricted cases failed (Node model of `applyFormatting`), all with a single trailing space after the wrap in a list at the end of the value (`'- **word** '`, `'1. __x1__ '`), so the root cause is the block skip in `trailing-whitespace-keeps-block-tokens`. The user sees literal markers and the whole list unstyled. |

**Open Questions:**

- Should a selection that already contains markers (`*a*`) unwrap rather than turn italic into bold? (shared with Focus 4's involution property) `(needs human input)`
- Should the wrap trim whitespace from the selection's ends, which would widen the domain?
- After the skip is fixed, does any failure remain in the domain? `(partial: the restricted probe found none outside the trailing-space class)`

- Confidence: medium (violated, but only through the shared root cause; mainly a keyboard and tokenizer agreement guard)
- Provenance: Focus 11 Wildcard
- Test surface: the element in tapout (`setSelectionRange`, dispatched `keydown` with `ctrlKey` and `cancelable:true`), then `tokenize(el.value)` from `src/tokenizer.ts` in the page. A Node pre-check can apply a copy of `applyFormatting`.
- Generator: prefix document (`''`, a paragraph, a heading, a list), a line context (`''`, `- `, `* `, `1. `, `2) `, `# `, `> `, `- [ ] `, `text `), a word from a word-character alphabet (letters, digits, inner `-`, `.`, `'`, non-ASCII letters), a suffix (`''`, `' tail'`, `.`, `' '`, `'  '`), and a marker key (B, I, U).
- Oracle: some token in `tokenize(el.value)` (recursing into `children`) with kind `strong` / `emphasis` / `underline-bold` and `text` equal to `{start: selectionStart, end: selectionEnd}` after the shortcut.
- Evidence: properties/format-shortcut-yields-recognized-token.md

## Probed and not promoted

- Tokenizer translation and duplication invariance (`tokenizeBlocks(p + v)`
  tail equals `tokenizeBlocks(v)` shifted, when a block starts at
  `p.length`; `p` a paragraph, an HTML comment separator, or `v` itself):
  0 mismatches in about 52,000 cases. `indexOf(raw)` offset recovery held
  under repeated text at top level.
- `inFencedCode` vs tokenizer `fenced-code` ranges for container-free
  values with no indented lines: 0 disagreements in 25,105 cases. All
  disagreements came from indented code (which the tokenizer reports as
  `fenced-code` with an empty text range) and fences inside list items
  (documented: no tokens in containers).
- Caret stability across a highlighter notification for preserved values
  (`selectionStart/End` unchanged, value unchanged): 0 failures in 270
  Chromium cases, with and without an escaping highlighter.
