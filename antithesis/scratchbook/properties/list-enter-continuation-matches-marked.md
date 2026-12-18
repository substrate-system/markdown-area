# list-enter-continuation-matches-marked

Merged at synthesis from `list-enter-continuation-matches-marked` (Focus 4)
and `enter-adds-exactly-one-list-item` (Focus 11 Wildcard). Provenance:
Focus 4, Focus 11.

## Merged property

Enter continues a list only where `marked` sees a list item: when the
handler prevents the default and inserts `"\n" + marker`, the caret line was
a `marked` list item outside fenced code, the marker matches that item
(number + 1, task unchecked), and the count of `list_item` tokens in
`Lexer.lex(value, {gfm: true})` goes up by exactly one.

## Synthesis notes

- Why merged: both use `marked` as the oracle for the same handler and
  share the same open question; Focus 11's count oracle (+1 items) is the
  marker-agnostic form of Focus 4's marker check. One browser test applies
  both. D18 and the Focus 11 probes (`'para\n2. x'`, `'<div>\n- a'`,
  `'para\n1. x'` with caret after `1. `) are the confirmed failures.

## Open questions (after investigation)

- Is the regex rule or `marked`'s item detection the source of truth? README:318 and :343-349 and AGENTS.md describe marker syntax (regex rules) with only the fence check delegated to `marked`; no document says Enter must agree with `marked`. `(needs human input)`
- Should Enter at the start of an item's text insert an empty item above it? The existing test only pins that the text is kept and the line splits. `(needs human input)`
- Should Enter continue a list inside a blockquote? README says "Inside a list item" and does not exclude quotes; the regex anchors at `^\s*` so `> - a` never matches. `(needs human input)`

## From `list-enter-continuation-matches-marked` (Focus 4)

Provenance: Focus 4.

### What and why

AGENTS.md: Enter continues task, ordered, unordered lists, exits on an empty
item, ignores thematic breaks, does nothing in fenced code or during
composition. The oracle is `marked` through the pure `tokenize`: Enter at the
end of a line continues a list only if that line is a list item in the
tokenizer's view, and the inserted marker equals the item's marker
(numbers incremented by one, task items unchecked).

### Code paths

- `src/index.ts` Enter handler (regexes on the current line), `inFencedCode`
  (`tokenizer.ts`), `applyListEdit`.
- D18 confirmed: `'para\n\n    - code'` + Enter adds `'    - '` inside indented
  code; `'1234567890. x'` + Enter -> `'1234567891. '` (more than 9 digits is
  not a list item in CommonMark; `parseInt` loses precision above 2^53); no
  continuation inside `> - a`.

### Failure scenarios

- Indented code, setext/underline, `1)` vs `1.`, `* * *` thematic breaks,
  tabs, empty items nested in blockquotes, ordered number overflow.
- Caret mid-line vs end; selection non-collapsed.
- Result value must be `before + '\n' + marker + after`, history step 'other'.

### Open questions

See the top-level Open questions and the Investigation Log; the questions here were resolved or merged there.

### Instrumentation status

Missing; example tests only.

## From `enter-adds-exactly-one-list-item` (Focus 11)

Provenance: Focus 11 Wildcard. Status: violated (Node model of the handler
and Chromium, probes below).

### Why this property

Focus 4's `list-enter-continuation-matches-marked` checks that the inserted
marker equals the caret line's marker. This property is the cross-cut
between the Enter handler's regex view of lists and `marked`'s list view,
stated as a structural count that needs no knowledge of which marker is
right. When Enter continues a list (the handler calls `preventDefault()`
and inserts `"\n" + marker`), the number of `list_item` tokens `marked`
finds in the value goes up by exactly one. That covers both directions:

- soundness: the caret line must already be a list item. If it was not,
  the count stays the same.
- structure: the edit must not destroy or nest items. If an item stops
  being an item, or two appear, the count changes by something other
  than 1.

README: "Inside a list item, continue the list". `marked` is the project's
own definition of "list item" (ADR-014). `inFencedCode` already asks
`marked`, so the handler mixes two models of the same document.

### Code paths

- `src/index.ts:933-1012` Enter branch of the keydown handler: reads the
  line before the caret and the rest after the selection, a thematic break
  regex, then `getListContinuation`.
- `src/index.ts:723-776` `getListContinuation`: three regexes anchored at
  `^\s*`; marker is `indent + bullet` or `indent + (parseInt(n) + 1) +
  sep`. No check of block context (HTML block, paragraph, indented code).
- `src/index.ts:778-805` `applyListEdit`.
- `src/tokenizer.ts:349` `inFencedCode` (the only `marked` consult).

### Probes

Node model (`wild2/p8.cjs`): the handler's regexes copied into the probe,
60,000 random line-structured values and caret positions outside fenced
code. Of 11,606 Enter presses that inserted a marker, 1,897 did not add
exactly one item: delta 0 in 1,535, delta 2 in 341, delta 3 in 8, delta -1
in 10, delta -2 in 3.

Chromium (`wild2/e.js`), real element, Enter `keydown` dispatched with
`cancelable:true`:

| value, caret | result | `marked` items before -> after |
|---|---|---|
| `'para\n2. x'`, end | `'para\n2. x\n3. '` | 0 -> 0. An ordered list not starting at 1 cannot interrupt a paragraph, so neither line is an item |
| `'<div>\n- a'`, end | `'<div>\n- a\n- '` | 0 -> 0. Inside an HTML block |
| `'para\n1. x'`, after `1. ` | `'para\n1. \n2. x'` | 1 -> 0. An empty item cannot interrupt a paragraph, so the whole list becomes paragraph text and the host shows 0 spans |
| `'para\n\n    - code'`, end | `'...\n    - '` | 0 -> 0 (D18, indented code) |
| `'* ](**'`, before the last `*` | `'* ](*\n* *'` | 1 -> 3. The rest of the line starts with `*`, and the inserted `* ` makes a nested item |

Realistic: pressing Enter at the start of an item's text (to push it down)
in a list right after a paragraph line deletes the list's structure.

### Instrumentation status

None. Bombadil's actions include Enter on the demo, but its properties do
not look at list structure.

### Open questions

See the top-level Open questions and the Investigation Log; the questions here were resolved or merged there.

## Evaluation refinements (2026-12-15)

Source: `evaluation/synthesis.md`. Applied to the catalog entry.

- Driver: Hegel-browser. Run mode: CI-only.
- Invariant notes the narrowing to "no item lost or nested" if the regex rule wins; start-of-item and blockquote shapes are reported sub-cases.

### Investigation Log

#### Is the regex rule or `marked`'s item detection the source of truth for "inside a list item"?

- Examined: `src/index.ts:672-776` (`getListContinuation`), the Enter branch (`:933-1012` region of the keydown handler), README:318 and :343-349, AGENTS.md "List continuation and exit", ADR-014, `git show a6adca7` (the commit that moved only the fence check to `marked`), `test/index.ts` list tests (:3544-4400, :6021-6300).
- Found: AGENTS.md says the Enter handler "uses regex matching on the current line from the caret position". README lists the supported markers. The only `marked` consult is `inFencedCode()`, introduced by a6adca7, whose message gives a fence-specific reason. ADR-014 makes `marked` the definition of tokens, not of editor commands.
- Not found: any sentence that says Enter must not continue where `marked` sees no item (`para\n2. x`, HTML blocks, indented code).
- Conclusion: `(needs human input)`. If regex wins, the property narrows to the "no item lost or nested" half on values where `marked` already agrees the line is an item.

#### Should Enter at the start of an item's text insert an empty item above?

- Examined: `test/index.ts:6021-6055` ("Enter with caret right after marker keeps the item text"), README.
- Found: the test asserts only that the text survives and the line splits and that the marker before the caret is unchanged; it does not say whether an empty item or a bare newline is intended. Code inserts `\n` + marker (an empty item above).
- Conclusion: `(needs human input)`.

#### Should Enter continue a list inside a blockquote?

- Examined: README:318, `getListContinuation` regexes, tests (none for quotes), AGENTS.md note that lists in blockquotes get no inline child tokens.
- Found: `> - a` is never matched, so Enter behaves as a plain newline. No doc says that is intended or a limit.
- Conclusion: `(needs human input)`.

Checked against `existing-assertions.md`: no Antithesis SDK assertions exist in `src/`; the only related instrumentation is Bombadil's `maxlengthHolds`, `formValueInSync` and `lineEndBreak` in `test/bombadil.ts:119-127`, none of which covers this property. Status stays Missing. Probes for this log ran as throwaway Chromium (Playwright) bundles of `src/index.ts` in the scratchpad `oq5/` folder; none touched `src/` or `test/`.
