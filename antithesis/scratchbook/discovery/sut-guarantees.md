# SUT Discovery: Safety and Liveness Guarantees (Focus 4 and 5)

Scope: `/Users/nick/code/markdown-area` only (user said "just this directory").
Every item below is a CLAIM made by docs or comments. None is stated as
holding. "Probe" notes record what a throwaway Node script (kept in the
scratchpad, no repo file touched) showed when run against `src/` at
commit 1b71452; they are leads for properties, not verified faults, until a
Hegel test confirms them.

Check-ability key: NODE = pure function, generated inputs, runs in Node
(`test:tokenizer`, `test:live-preview`, `test:history`, `test:ssr` bundle
style). BROWSER = needs a real DOM, selection, `execCommand`, rAF, form,
or `ElementInternals` (tapout runner, port 8123).

Existing coverage worth knowing before choosing targets:
- `test/live-preview.ts:733-780` seeded differential: incremental render ==
  full render (250 values x 12 edits, seeds 1 and 2, plain and highlighted).
- `test/tokenizer.ts:570-612` "property" tests run on a FIXED list of inputs
  (bounds, gaps), plus a 50-trial random no-crash test (line 1101).
- `test/tokenizer.ts:1136` block tiling, on a fixed list of 10 values.
- No generated test compares `textContent(renderPreview(v))` to `v`, no
  generated test of `UndoHistory`, none of Prism `restoreNbsp`, none of
  `limitEdit`.

---

## Focus 4: Safety Guarantees

### S1. The host's textContent is the value; rendered markup text equals the value

- Quote: "At every point where the element reads its DOM, the host's
  `textContent` is exactly the value" and "for any value, the rendered
  markup's text equals the value." (ADR-019 Decision / Consequences).
  `renderPreview` doc: "@returns HTML whose text content equals `value`"
  (`src/live-preview.ts:107-109`). README `value` row: "always equal to the
  host's `textContent`" (README.md:251).
- Implemented by: `renderSegments` / `renderBlock` (`live-preview.ts:120-243`)
  slicing the value between token spans and `escapeHtml`; `applyPreview`
  (`index.ts:132`); `value` getter returns `host.textContent`
  (`index.ts:~470`).
- Documented exceptions (AGENTS.md "Blocks and segments", "Live preview
  re-styling"): CRLF values (markup cut by normalized offsets, misaligned);
  bare reference links `[x]` with a definition (marker one char before block,
  text duplicated); "some nested empty list items"; nested blockquote over
  two lines duplicates text (`> > a\n> > b`); list inside blockquote gets no
  children (benign for text); a value ending in empty `- ` renders plain.
- Probe (NODE, 20k random fragment strings, 60k with filters): mismatches
  occur ONLY for (a) any value containing `]:` (reference definition: e.g.
  `[x]: /a\n\n[x]` renders text `[x]: /a\n\n[[\n[x]`), (b) nested blockquotes
  (`> > a\n> > b` -> `> > a\n> >> > b`; also `> > \t<a ` -> `> > \t<a > \t<a `),
  (c) nested empty list items (`1. *\n` -> `1. *\n\n`, `- - \n` -> `- -  \n`,
  `- *    ` gains a space). Also differ with a lone CR in some nested cases.
  Plain CRLF and bare CR values passed. These are all covered by documented
  exceptions, but the exception set is broader than the AGENTS.md wording
  ("some nested empty list items"): any list item whose content is itself an
  empty bullet/number (`1. *`, `- *`) triggers it. A property must define a
  "no known-bad construct" generator or assert the weaker, DOCUMENTED form
  and report new classes as faults.
- Corruption matters because the form submits `textContent`, so the
  exceptions mean a user-visible live preview can show doubled text; but the
  host's DOM text is what is read, so in the browser these exceptions
  change the VALUE, not just the display (the DOM is written from markup).
  That makes them value-corruption candidates, not cosmetic.
- Check: NODE (markup -> text via tag stripping + entity decode) for the
  render; BROWSER for `host.textContent === host.value` after sequences of
  edits.

### S2. Tokens are in bounds and non-overlapping

- Quote: tests named "property: ranges within value bounds" and "tokens
  + gaps cover value exactly" (`test/tokenizer.ts:570-612`); `Block` doc:
  "The ranges of all blocks tile the value: each runs to the next one's
  start" (`tokenizer.ts:36-43`); AGENTS.md "only the outermost token is
  returned to keep the flat list non-overlapping".
- Implemented by: `tokenizeBlocks` / `toBlocks` (`tokenizer.ts:62-123`),
  `processBlock` (377) and friends.
- Probe (NODE): block tiling held on every sample tried. TOKEN RANGES
  within `[0, value.length]` do NOT always hold: `*` -> list-item marker
  `{0,2}` on a 1-char value; `-` same; `1.` marker `{0,2}`; `#` -> heading
  marker `{0,2}` and text `{2,1}` (start > end, inverted); an indented
  line `\t ![` -> kind `fenced-code` text `{5,5}` on a length-4 value;
  unclosed `` ``` `` is fine. `renderPreview` clamps via `slice`, so the
  rendered text is still right, but anything that uses ranges as offsets
  (highlighter code slice at `live-preview.ts:262`, `inFencedCode`, patch
  offsets) is exposed. Not listed in AGENTS.md exceptions except the
  indented-code newline note ("An indented code token takes the newline
  after its block"), which explains only the `\t ![` case. Treat as
  candidate fault (marker end > value length; text.start > text.end).
- Check: NODE, generated values; shrink to minimal ("*", "#").

### S3. Incremental tokenize/render equals full render (the oracle)

- Quote: "The full render is the oracle: both must give exactly what
  `renderSegments` does." (AGENTS.md "Incremental tokenize and render");
  ADR-024 Consequences: "Node tests compare incremental and full
  tokenizing over generated values and generated edits".
- Implemented by: `retokenizeBlocks` (`tokenizer.ts:137-207`) with
  `isNonLocal` (238) fallbacks and `startBlock`/`underlineFollows`;
  `rerenderSegments` (`live-preview.ts:138-179`).
- Documented exceptions/known gaps: "A value with a CR is lexed
  incrementally but rendered in full" (so the CR path is trivially
  equal); AGENTS.md says a new rule is needed when the differential test
  has gaps and that its values "must mostly stay clear of the full-lex
  cases"; `marked` "throws on a few malformed inputs, in a full lex as
  well".
- Existing: seeded differential (250x12, two seeds). Short by its own
  admission ("raise its case count and seeds in a scratch copy to hunt for
  gaps"). A Hegel version gets shrinking and larger budgets; compare
  `JSON.stringify(actual)` to `expected` (blocks, tokens, html), also
  `retokenizeBlocks` `head`/`tail` are consistent (head + tail <= blocks).
- Also claimed: "A `retokenizeBlocks` result's first `head` and last
  `tail` blocks are the old ones", i.e. old objects reused with the shift.
- Check: NODE.

### S4. Segments tile and join to renderPreview

- Quote: "`renderPreview(value)` is the concatenation of the segments' markup"
  (ADR-023); `tokenize` = flatten of `tokenizeBlocks` (`tokenizer.ts:337`);
  test names at `test/live-preview.ts:443` and `test/tokenizer.ts:1163`.
- Exceptions: a segment's text length is not always `end - start` (CRLF,
  indented code takes the following newline, bare reference link).
- Check: NODE. Also: `tokenizeBlocks(v)` is a pure function of `v`
  (determinism) and does not throw for any string (README does not promise
  it; `marked` throwing "on a few malformed inputs" is a known caveat, so
  the no-throw property may find a documented-adjacent issue).

### S5. DOM equals renderPreview(value) after any edit sequence

- Quote: "after any sequence of edits, the host's DOM, serialized as in
  ADR-022, equals `renderPreview(value)`" (ADR-023 Consequences);
  AGENTS.md: "Browser tests check `serializeNodes(el.childNodes) ===
  renderPreview(el.value)` after an edit". With ADR-026 the last child is
  the line-end `<br>` so tests use `contentNodes(el)` (ADR-026 notes
  `serializeNodes(host.childNodes)` no longer equals the full render).
- Implemented by: `applyPreview` (`index.ts:132`), `patchHost`
  (`patch.ts:182-250`), `diffSegments` (131), `watchEdits` (28),
  `serializeNodes` (`serialize.ts:13`).
- Exceptions: highlighter output is not normalized (Prism leaves `>` and
  `"` unescaped) so highlighted blocks do not string-match; values where
  `renderPreview` does not preserve text (S1 list) must be skipped;
  "A value ending in an empty `- ` ... renders as plain text with no
  spans, so a markup check cannot tell `applyPreview()` from a
  `textContent` write"; "Patching leaves neighbouring Text nodes
  unmerged"; an emptied span must never remain at a block boundary.
- Related invariant: "The cached render is a new way to go stale. Any
  code that writes the host's DOM without going through `applyPreview`
  leaves the cache describing markup that is no longer there" (ADR-023);
  `rendered` cache vs real DOM; `edits.touched()` marks browser/page
  mutations dirty.
- Check: BROWSER. A pure-Node approximation of `patchHost` is not
  possible (needs Range/DOM), though jsdom-like environments are not in
  the repo's tooling.

### S6. Every host ends in exactly one line-end `<br>` (setup done)

- Quote: "The host's last child is a `<br>`, the line end, whenever setup
  has run, whatever the value, the empty value included" (ADR-026);
  "`value === textContent` holds" with it; typing removes it and
  `commitInput()` puts it back "at once", "During IME composition it
  waits for `compositionend`".
- Implemented by: `keepLineEnd`/`lineEnd`/`contentEnd` (`selection.ts:9-25`),
  `applyPreview` (`index.ts:136`), `commitInput` (`index.ts:655`,
  `edits.quietly`), `patchHost` ending its range before the `<br>`.
- Exceptions: author style making a span `display:block` (demo
  `.md-fenced-code`) doubles Enter at end of that span (ticket 05, known
  violation of the intent); during composition the `<br>` may be absent
  until `compositionend`; value setter etc. go through `applyPreview` so
  keep it.
- Check: BROWSER. Property: after any of {value=, setRangeText, form
  reset/restore, execCommand insert/delete, undo/redo, list/format
  edits, highlighter restyle}, `host.lastChild` is a single `<br>` and
  no other `<br>` sits at top level beyond browser-made ones; and
  `host.textContent === host.value`.

### S7. maxlength is never exceeded by user edits; programmatic exceptions

- Quote: README attributes table: "`maxlength` User input beyond the limit
  is cut off. A longer value set by script is kept and reports
  `tooLong`." (README.md:221); `limitEdit` doc: "Cut the text an edit
  inserted so the value fits in `max`, as a textarea does. The text
  around the edit is kept even when it alone is longer than `max`, so a
  deletion is never cut, and a surrogate pair is never split"
  (`index.ts:1359-1367`). README keyboard: "When the new marker would
  exceed `maxlength`, Enter inserts a bare newline if that fits."
- Implemented by: `commitInput` (`index.ts:648-715`) + `limitEdit`
  (1368). `applyListEdit`/`executeFormat` have their own maxlength checks.
- Exceptions: script `value=`, `setRangeText`, form reset/restore do not
  enforce it (documented, `tooLong` reported instead); text outside the
  edit may stay over the limit; the `limitEdit` selection dependency
  (AGENTS.md "Undo history module": a test that skips the wait after a
  caret move can see the host keep text a textarea drops).
- Pure core: `limitEdit` is NOT exported, so NODE-check would need an
  export (cannot modify src); BROWSER check via typing/`userEdit`.
  Candidate properties: result `value.length <= max` unless the
  non-edited text alone is longer; never splits a surrogate pair; result
  contains `prev`'s untouched head and tail; idempotent.
  Property names for a copy-adapted pure model are a fallback.

### S8. Form value and validity track the value

- Quote: "Set the form value with `internals.setFormValue()` after every
  change to keep FormData in sync" (AGENTS.md); README "`name` ... Without
  it the element contributes nothing to `FormData`"; validity priority
  "customError, valueMissing, tooShort, tooLong" (AGENTS.md);
  `checkValidity()` true while disabled/readonly; "Changes to `readonly`,
  `required`, `minlength`, `maxlength` and `placeholder` apply
  immediately" (README.md:225).
- Implemented by: `syncFormValue` (`index.ts:223`), `updateValidity`
  (236), MutationObserver (`index.ts:~1165`).
- Candidate gap (hypothesis, from code reading only): the observer
  `attributeFilter` is `readonly, required, minlength, maxlength,
  placeholder` -- NOT `name`. `host.setAttribute('name', 'x')` after
  setup does not call `syncFormValue()`, so FormData stays empty until
  the next edit; `removeAttribute('name')` leaves a stale form value.
  The `name` property setter does call it (`index.ts:~494`). README
  says only that "Changes to readonly, required, ... apply immediately",
  so `name` is outside the explicit claim, but "FormData equals value"
  for a named host is the general claim. A native `<textarea>` reflects
  `name` live. Needs BROWSER confirmation.
- Also: `minlength` check skips empty value (matches textarea);
  `value.length` counts UTF-16 units (textarea does too).
- Check: BROWSER.

### S9. Undo/redo restores value and selection

- Quote: "Undo and redo restore the selection as well as the value."
  (README.md:361); "Undo restores the value and the selection from before
  the edit" (ADR-025); `UndoHistory.push` doc (`history.ts:~55`);
  AGENTS.md: `selStart/selEnd` is post-edit caret for redo, `before` is
  pre-edit for undo, "never write one over the other"; `undo()` and
  `redo()` end the typing group so the next typed character starts a new
  step.
- Implemented by: `UndoHistory` (`history.ts:42-176`), `applyHistoryEntry`
  (`index.ts:192`).
- Pure: `UndoHistory` has no DOM dependency (AGENTS.md), runs in Node
  (`test:history`). Properties: (a) undo^n then redo^n returns the same
  entries; (b) after `push` of an entry, `current()` equals it; (c) after
  a push following undos, redo returns null (redo stack truncated:
  `commitNew` sets `stack.length = cursor + 1`); (d) `undo()` selection
  equals the selection given as `before` for the entry just left, else the
  entry's own; (e) `clear()` makes `undo()` null; (f) `current().value`
  always equals the last pushed value (grouped entries overwrite);
  (g) grouping never merges across `kind:'other'`, selection-replacing
  edits, `\n`/whitespace insert, or `groupTimeout` elapse.
- Known quirks to probe: `shouldGroup && this.cursor > 0` -- at cursor 0
  the first typed char always makes a new entry; in the grouped branch
  `stack[cursor] = entry` overwrites without touching `before`, so the
  `before` of a grouped step stays from the group's first edit (intended);
  `Date.now()`-based timing is non-deterministic (use
  `UndoHistory.groupTimeout`, tests set 20ms).
  Probe (NODE): 50 typed chars with caret-before given -> 15 undo steps
  and redo 15 returned the final value (consistent, grouping by space).
- Check: NODE for `UndoHistory`; BROWSER for undo through the element
  (selection, `input` event count, "one `input` event per edit").

### S10. One `input` event per user/script edit, none for programmatic sets

- Quote: "Setting `value`, calling `setRangeText()` and `form.reset()` fire
  no `input` or `change` event" (README.md:288); "The element fires one
  `input` event" per `execCommand` (README.md:~299, ADR-025 "one `input`
  event before `execCommand` returns", all synchronous);
  `input` "dispatched after `value` has been updated" and "is not an
  `InputEvent`" (README Events); `change` "when the element loses focus
  with a value different from when it gained it" (ADR-015).
- Implemented by: capture `input` listener with `stopImmediatePropagation`
  + `dispatching` flag (`index.ts:~600`), `commitInput`, script-edit
  handler (`index.ts:612-646`, `src/script-edit.ts`), blur handler.
- Subtle: in the maxlength-trim branch of `commitInput` an event is
  dispatched only `if (trimmed !== prevText)`; if the edit is entirely
  cut away, no event and no history -- consistent with textarea.
  In `applyHistoryEntry` the event always fires, even if value equals the
  current one.
- Check: BROWSER.

### S11. execCommand script edits land exactly (ADR-025)

- Quote: "`execCommand` edits match a textarea: exact text, newlines
  included, one `input` event, one undo step, all synchronous."
  AGENTS.md: "`document.execCommand('insertText')` on a focused host lands
  exactly".
- Implemented by: `src/script-edit.ts` wrapper + handler (`index.ts:612`):
  value rebuilt as `before.slice(0, sel.start) + inserted +
  before.slice(sel.end)` when DOM differs. Caveat in code: collapsed
  `delete` "keeps whatever the browser removed" (so not an exact model).
  When `composing`, command runs unchanged. If another library wraps
  too, each calls the one it replaced (ADR-025).
- Check: BROWSER. Property: for any (value, selection, text) the result
  equals the textarea model; `selectionStart === selectionEnd ===
  sel.start + text.length`; wrapper is installed once (idempotent
  across many host setups); non-host focus runs the original unchanged.

### S12. Selection offsets: UTF-16 code units, newline = 1, spans never affect them

- Quote: README.md:274-276; `setSelectionRange` "Offsets are clamped to the
  value length and swapped if reversed" (README table); `setRangeText`
  "like `<textarea>`" with selectMode adjustments following the HTML spec
  (code comment at `index.ts:~385`).
- Implemented by: `saveCaret`/`restoreCaret`/`charOffset`/`findPosition`
  (`selection.ts:32-168`), setters in `index.ts:300-460`.
- Documented caution: "Do not read a selection offset as a character
  offset without checking that its node is a Text node"; `<br>` caret at
  `(host,1)`; "Patching leaves neighbouring Text nodes unmerged".
- Divergence from textarea by documentation: out-of-range offsets are
  CLAMPED not wrapped, README says so.
- Properties: for any value and `a <= b <= len`, `setSelectionRange(a,b)`
  then `selectionStart/End` return `(a,b)`; `setRangeText` produces
  `val.slice(0,s)+r+val.slice(e)` with CR/CRLF normalization and the
  "preserve" rule. BROWSER (selection API); the selectMode arithmetic
  could be modelled in Node but is not exported.

### S13. value setter / defaultValue / reset semantics

- Quote: "Setting [value] normalizes line endings, drops one leading
  newline, re-renders the preview and clears the undo history. It fires
  no events." (README.md:251). ADR-017: default value from children with
  "one leading newline is dropped", `defaultValue` kept for form reset;
  README.md:515 "text content is exactly the value, with one leading
  newline dropped"; AGENTS: "A host inserted again keeps its value as
  is: it is text, not markup, so no leading newline is dropped"; restore
  from state string keeps leading newline.
- Implemented by: `normalizeAndTrim`/`normalizeNewlines`
  (`index.ts:1356,1448`), value setter (`index.ts:~473`), `ctx.form`
  reset/restore (`index.ts:1197-1236`).
- Invariant: `el.value = v; el.value === normalize(v).replace(/^\n/,'')`;
  also `el.value = el.value` is a fixpoint EXCEPT when the value starts
  with `\n` (second assignment drops another newline) -- consistent with
  textarea but a good property to pin: the idempotence only holds for
  values without a leading newline.
- Check: BROWSER (value setter); `normalizeAndTrim` is not exported.

### S14. SSR markup equals client markup; render needs no browser DOM

- Quote: "Server render runs the same tokenizer in Node and outputs the same
  spans, so the first paint shows the live preview." (ADR-019); ADR-011:
  "The render function must escape user-supplied values", first paint
  "no layout shift when JS loads"; AGENTS.md: "The render function
  calls `renderPreview()` to produce the same span markup the browser
  would"; `src/tokenizer.ts` and `src/live-preview.ts` "pure modules with
  no DOM dependency".
- Implemented by: `MarkdownArea.render({}, {children})` via microtags
  `render-support`; `renderPreview`.
- Check: NODE for text(render(children)) == value-with-one-leading-newline
  dropped and `render` escaping (`<`, `&`, `"`); BROWSER for "hydrated
  value equals SSR text" and no re-render of non-empty host ("microtags
  treats a non-empty host as finished markup", ADR-011) -- verify
  `renderPreview(value)` == `MarkdownArea.render({}, {children:value})`
  inner HTML for generated value (NODE, oracle both ways).
  Note leading `\n` in children is dropped (documented).

### S15. Highlighter contract and Prism NBSP preservation

- Quote: "`highlight()` returns HTML whose text content equals `code`
  exactly, or `null` to render the block as plain text. The core trusts
  this and does not verify it." (ADR-021); "Prism's `util.encode` rewrites
  every U+00A0 to a plain space, so raw `Prism.highlight()` output breaks
  ADR-019 ... The adapter re-inserts them" (AGENTS.md; `prism.ts:28-34`);
  "The highlighter is given the value at the fence token's `text`
  range"; highlighter applies "only to fenced code with an info string",
  `lang` = "first whitespace-delimited word of the info string",
  `useHighlighter(null)` uninstalls (`live-preview.ts:32`); "Every
  re-style calls `highlight()` again ... at most once per animation
  frame"; `load(lang)` "never rejects" (`prism.ts:16`, README.md:654).
- Implemented by: `restoreNbsp` (`prism.ts:35-63`) walks HTML counting
  entity as one char and skipping tags; `prism()` factory
  (`prism.ts:65-131`); `renderHighlightedFence` (`live-preview.ts:244`).
- Properties (NODE; `prism.ts` imports Prism and runs in Node, the SSR
  suite already loads grammars): for generated `code` (including NBSP,
  `&`, `<`, `>`, `"`, tabs, `\n`) and a loaded grammar,
  `text(highlight(code, lang)) === code`. `restoreNbsp` risks to probe:
  it treats `&` in HTML as the start of an entity unconditionally
  (assumes Prism always encodes a literal `&`), and `html.indexOf(';')`
  after `&` -- a custom Prism hook or a grammar that emits `&` unescaped
  or an entity without `;`... would misalign. Also U+2028/2029, `\r`, and
  lone surrogates are not covered by existing tests (hypothesis).
  Another path: a code span whose HTML text contains `>` from Prism (left
  unescaped) vs `escapeHtml` in the non-highlight path -- different
  escapes but same text.
- Documented "not verified": a custom highlighter violating the contract
  corrupts the value; this is a stated trust boundary, not a fault of the
  core, but a property can show that the core produces text != value when
  given a bad highlighter (document, do not file as defect).
- Check: NODE.

### S16. Teardown leaves nothing behind; reconnect keeps value

- Quote: "Teardown aborts the setup's signal (`listeners`), which removes
  its listeners, and disconnects the attribute, `watchEdits()` and
  `tabindexWrites` observers. It also records the default reader in
  `wasSetUp`, so a host inserted again keeps its value and `defaultValue`"
  (AGENTS.md); "runs one microtask after the host is removed (so a
  same-tick re-insert keeps its setup)"; ADR-020/002 idempotent
  registration.
- Implemented by: `ctx.onCleanup` block (`index.ts:1262-1285`), `wasSetUp`.
- Safety property: after remove+insert, no duplicate listeners (one
  `input` event per edit, one history push), subscribed-highlighter count
  returns to baseline (AGENTS.md: count relative to existing subscribers),
  `document` `selectionchange` listener removed. Note `removeEventListener`
  for `selectionchange` uses same function ref (ok). `execCommand` wrapper
  is never uninstalled (global patch persists; documented).
- Check: BROWSER.

### S17. Prevented keydown owns the key; IME composition is left to browser

- Quote: README.md:~320 "A keydown whose default action was already
  prevented is left alone"; AGENTS.md "Any Enter during IME composition
  (`isComposing`, the `composing` flag, keyCode 229) is left to the
  browser"; "Lines that GFM reads as thematic breaks (`* * *`, `- - -`)
  are not list items"; "does nothing inside a fenced code block".
- Implemented by: keydown handler (`index.ts:~900-1130`), `inFencedCode`
  (`tokenizer.ts:349`), `getListContinuation` (723).
- `inFencedCode` is PURE (NODE): property vs `marked`'s own fenced code
  tokens, existing test at `test/tokenizer.ts:1186` is fixture based.
  List-continuation regexes are inside setup (not exported).
- Check: `inFencedCode` NODE; the rest BROWSER.

### S18. Disabled / readonly / tabindex rules

- Quote: "Disabled hosts must NOT get a tabindex"; "It only adds a tabindex
  when the host has none, and only removes one it added itself
  (`ownTabindex`) -- an author-written tabindex is never touched"
  (AGENTS.md); README `disabled`/`readonly` table rows;
  `readonly`/`disabled` hosts are barred from constraint validation
  (`checkValidity()` true).
- Implemented by: `updateEditable` (`index.ts:1141`), `addOwnTabindex`
  (75), `removeOwnTabindex` (84), `tabindexWrites` observer.
- Check: BROWSER. State machine: {disabled, readonly, page tabindex
  write/remove} sequences; invariants on `contenteditable`, `tabindex`,
  `ariaReadOnly` internals, `validity.valid`.

### Claims that are weak or only partially claimed (note for catalog triage)

- "The element never outputs HTML" (README.md:24): value is always
  plain text; custom highlighter HTML is inserted into the DOM but not
  into the value. Safe to test through S1.
- "No span class names change" (semver covered): not a property, skip.
- ADR-022: "The write is skipped when markup matches" is a performance
  claim ("typing a plain character keeps the same text node"), checked
  by behavior in a browser test; liveness-like but safety of
  non-replacement. BROWSER.

---

## Focus 5: Liveness Guarantees

The system makes no timing SLAs. All liveness claims are "eventually" and
depend on the browser event loop. Antithesis-style use here means: under
arbitrary interleavings of edits, composition events, highlighter
notifications, grammar loads and teardown, every pending re-style
eventually flushes and the DOM converges to `renderPreview(value)`.

### L1. A re-style eventually runs after an edit

- Claim: "Re-styling is batched to `requestAnimationFrame` and suppressed
  during IME composition" (AGENTS.md "Live preview re-styling");
  ADR-012 (re-style on each input); README "Every re-style ... at most
  once per animation frame" (ADR-021).
- Implemented by: `scheduleRestyle` (`index.ts:212-221`): returns if
  `pendingRestyle || composing`; `pendingRestyle = false` is cleared
  BEFORE `applyPreview` runs in the rAF callback, so a throw in
  `applyPreview` does not wedge the flag (good). AGENTS.md explicit
  warning: "Do not add a flag that makes `scheduleRestyle()` return
  early without also guaranteeing it gets cleared -- a stuck flag
  silently stops all later re-styling."
- Eventual property: after any finite sequence of edits and a quiet
  period of N animation frames, serialized DOM == `renderPreview(value)`
  and `host.textContent === value`. Guard: `pendingRestyle` false and
  `rafId === 0` (not observable from outside; observe via DOM).
- Caveats/hypotheses: rAF does not fire in a background tab, so liveness
  depends on page visibility (platform, not a defect); a throwing
  `highlight()` inside the rAF callback aborts that restyle with the
  cache unchanged, and nothing reschedules it until the next edit
  (hypothesis; the Highlighter contract has no try/catch -- see
  `renderHighlightedFence`); the maxlength-trim path of `commitInput`
  returns early and calls `applyPreview` itself (no `scheduleRestyle`),
  fine.
- Check: BROWSER.

### L2. After IME composition ends, the deferred re-style runs

- Claim: "re-styling waits until `compositionend`" (ADR-012);
  `compositionend` handler sets `composing=false`, refreshes
  `lastHostText`, `scheduleRestyle()` (`index.ts:555-559`); ADR-026:
  the line-end `<br>` is restored by that re-style.
- Failure windows to probe (hypotheses, from code reading):
  (a) `compositionstart` without a `compositionend` (browser cancels
  composition on blur in some engines) leaves `composing === true`
  forever: restyles, `execCommand` handling (`composing` early return),
  `keepLineEnd`, and the script-edit path all stay disabled until a
  later `compositionend`. (b) host removed during composition:
  teardown aborts the signal; on re-insert setup runs anew with
  `composing = false`, OK. (c) `scheduleRestyle` called by
  highlighter notification while composing returns without scheduling;
  `rendered = null` was set so the NEXT restyle redraws everything --
  only if `compositionend` fires.
- Check: BROWSER with synthetic `CompositionEvent`s (focus on state
  `composing` reachable orderings: start,start,end; end without start;
  start then removal).

### L3. A highlighter notification eventually re-styles

- Claim: "A notification re-styles through `scheduleRestyle` ->
  `applyPreview`, so it inherits caret restore and IME deferral and
  pushes no history and fires no events." (AGENTS.md "Code highlighter
  seam"); ADR-021 "`subscribe` lets a highlighter tell connected areas
  that a later `highlight()` call may return something new".
- Implemented by: `watchHighlighter` (`live-preview.ts:43`),
  subscription in `index.ts:~1245-1258` (`restyleAll`: `rendered = null;
  scheduleRestyle()`); `useHighlighter` swaps and unsubscribes the old
  one.
- Safety side: a notification never changes value, history length,
  validity, or fires `input`/`change`.
- Probes: swapping highlighters while a restyle is pending; subscribe
  listener invoked after teardown (unsubscribe done in cleanup, fine);
  `firstHighlighter` flag means the very first `useHighlighter` call
  seen by a host does not itself restyle: the host's initial
  `applyPreview` at setup already used `currentHighlighter`. If the
  highlighter is installed BETWEEN `applyPreview(initial)` (line 146)
  and `watchHighlighter(...)` (about line 1247) -- all synchronous
  within setup, so unreachable (leave as a non-issue).
- Check: BROWSER (NODE for the pure `useHighlighter`/`watchHighlighter`
  watcher bookkeeping: watchers called once per install, `[...watchers]`
  copy makes unwatch-during-callback safe).

### L4. A Prism grammar eventually loads and highlights

- Claim: "A grammar loads the first time a block in that language is
  highlighted, or on `load(lang)`"; "`load(lang)` starts loading a
  language now and resolves once it is available or has failed. It
  never rejects."; "Names that share a loader share one download."
  (README.md:640-660, `prism.ts` doc).
- Implemented by: `startLoad` (one promise per loader function, cached in
  `loads`), `settle` (marks every name of that loader `ready` only if
  `Prism.languages[name]` exists, else `failed`; notifies listeners once
  per ready language).
- Properties: (a) for loader that resolves and registers the grammar,
  `highlight` returns null first call, then after `await load(lang)` a
  non-null string, and listeners were notified exactly once per ready
  name; (b) `load` never rejects even if the loader throws synchronously
  or rejects (`startLoad` converts throw to rejection); (c) unknown name
  -> `highlight` null, never calls any loader (`Object.hasOwn`);
  (d) two names sharing a loader: loader runs once.
- Known permanent-failure behavior (documented): "A failed name stays
  failed for the life of the page" (`prism.ts` comment); a loader that
  resolves without registering the grammar is also `failed` forever
  (e.g. a loader whose `import()` resolves before it has written
  `Prism.languages`). Hypothesis worth a test: name aliasing -- loader
  registers `javascript` but fence uses `js` only works if Prism
  registers alias; `ready` gate uses `Prism.languages[name]` per name,
  so alias names that Prism does not define fail permanently, though
  `load('javascript')` succeeded.
- `highlight()` sync path: when status is `undefined` it calls
  `startLoad` as a side effect of render (also in SSR, per README
  "Use it before server rendering"), returning null that time.
- Eventual end-to-end: element shows highlighted markup after the
  grammar arrives, through L3. Check: NODE for adapter; BROWSER for the
  element reaction.

### L5. Setup finishes and the element becomes interactive (no FOUCE hang)

- Claim: ADR-006 / ADR-020 (undefined host visible; two-layer FOUCE
  mitigation); README says form works "without JavaScript" via fallback
  textarea; AGENTS: `microtags/render-support` is required "Without it
  an empty host throws in `connectedCallback`".
- This is a startup-progress property rather than an invariant; low
  priority for property testing. BROWSER.

### L6. Pending work is cancelled on teardown

- Claim: cleanup cancels the rAF (`if (rafId) cancelAnimationFrame(rafId)`,
  `pendingRestyle = false`, `index.ts:~1281`). Property: after remove,
  no restyle runs on the detached host (DOM untouched); after
  re-insert, a fresh setup restyles normally (stuck `pendingRestyle`
  cannot leak, since it is closure state of the old setup).
- Check: BROWSER.

### L7. The undo grouping window eventually closes

- Claim: grouping ends "until a pause of half a second, a word boundary,
  a newline or a caret move" (README.md:~357); `groupTimeout` default 500.
- Time-based: tests must set `UndoHistory.groupTimeout`; with real
  timers in Antithesis a property is "after a pause > groupTimeout the
  next typed char starts a new undo step". NODE (`Date.now` stub or
  small timeout).

---

## Cross-cutting notes for the catalog

- Biggest value: NODE properties on `tokenizer`/`live-preview`/`history`/
  `prism` with generators and shrinking (S1-S4, S9, S14, S15, L4); these
  are cheap and the AGENTS.md notes already admit generator gaps.
- Candidate real defects to confirm (do not state as facts):
  1. Token ranges out of bounds / inverted for empty block markers at
     end of value (`*`, `-`, `1.`, `#`) -- probed in Node, deterministic.
  2. `renderPreview` text != value for nested empty list items
     (`1. *\n`, `- *`) -- broader than the AGENTS.md "some nested empty
     list items" wording; documented in spirit.
  3. `setAttribute('name', ...)` after setup does not sync FormData
     (code reading; not run).
  4. `composing` stuck without `compositionend` (code reading).
  5. Throwing `highlight()` loses the restyle (code reading).
- Faults per the coordinator's instruction go in `faults/<issue>.md`; this
  agent did not create any.

## Areas examined

README.md (Properties, Methods, Attributes, Events, Keyboard, Highlighter
sections), AGENTS.md (all), ADR-011, 012, 015, 016, 017, 019, 021, 022,
023, 024, 025, 026, `src/index.ts` (setup, commitInput, scheduleRestyle,
setters, form callbacks, teardown, limitEdit), `src/history.ts`,
`src/prism.ts`, `src/live-preview.ts` (render, rerender, highlighter
seam), `src/tokenizer.ts` (blocks, retokenize), `test/live-preview.ts`
(differential test), `test/tokenizer.ts` (property tests, block tests),
test inventory names in `test/history.ts`, `test/ssr.ts`. Probes in the
scratchpad only (`probe*.ts`), esbuild-bundled and run in Node; nothing in
the repo changed.

Not read in depth: `src/patch.ts`, `src/selection.ts`, `src/serialize.ts`,
`src/script-edit.ts`, keydown/list/format handlers (`index.ts:723-1130`),
ADR-001..010, 013, 014, 018, 020, GLOSSARY, `.scratch/` tickets, `test/
index.ts` (browser), `test/preact.ts`, `example/`.

## Assumptions

- The Hegel tests will run under Node via esbuild bundling like the existing
  `test:*` scripts; BROWSER items need the tapout/Chromium runner and
  cannot be property-tested with Hegel without a harness (open question).
- "Documented exception" lists in AGENTS.md are the intended contract;
  anything outside them is a candidate fault, anything inside is a
  documented limitation (test the documented form, do not file).
- Probe generators used fragment strings with markdown-significant tokens;
  rates of mismatch are therefore not representative of real usage.
- Token-range overruns (S2) are assumed to matter only to consumers that
  index with them; rendering clamps via `slice`.

## Open questions

- Is `[x]: ` handling intended to leave text duplicated, or is only the
  BARE reference link `[x]` the documented case? The probe corrupted
  `[x]: /a\n\n[x]` (definition plus use) and `[x]\n\n[x]: /u`.
- Are token ranges allowed to extend past the value end (empty `*`, `#`)?
  `Token` has no stated bounds contract; the existing "within bounds"
  test only covers fixed inputs where it holds.
- Should `name` attribute changes after setup be reflected in FormData
  immediately (not stated in README's "apply immediately" list)?
- Can Hegel drive the browser suite, or only Node-pure modules? If only
  Node, which of S5, S6, S7, S8, S10-S13, S16, S18, L1-L3, L6 can be
  modelled by pure functions copied from `src` (not allowed to modify
  `src`), versus left as scenario-style browser tests?
- `limitEdit` and `normalizeAndTrim` are not exported; is exporting them
  (a src change) acceptable, or must they be tested only through the
  element?
- Does a cancelled IME composition always deliver `compositionend` in
  Chromium/Firefox/Safari (affects L2 hypothesis (a))?
