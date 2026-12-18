# trailing-whitespace-keeps-block-tokens

Provenance: Focus 11 Wildcard. Status: violated in Node and Chromium
(probes below). Confirms candidate C14 with a common trigger.

## Why this property

CommonMark gives no meaning to one trailing space or tab on a line (two
spaces make a hard break, which the tokenizer has no kind for). So adding a
single space or tab to the end of a non-blank line should leave the
tokenizer's token kinds the same. This is a metamorphic oracle that needs
no reference renderer. It fails because of a silent skip in block
discovery, which the SUT analysis listed as candidate C14 with no trigger
found.

## Mechanism

- `src/tokenizer.ts:75-94` `lexBlocks`: for each block from
  `Lexer.lex(source)`, `const at = source.indexOf(block.raw, offset); if
  (at === -1) continue`. The block and all its tokens are dropped with no
  signal.
- `marked` gives a list at the end of its input whose last line ends in
  exactly one space or tab a `raw` with the whitespace removed and a `\n`
  added: `"- a "` lexes to `list` with raw `"- a\n"`, which is not a
  substring of the source. `"- a  "` (two spaces) gives raw `"- a"` plus a
  `space` block, which is found.
- `src/tokenizer.ts:62-69` `tokenizeBlocks`: when nothing is found it
  pushes one empty block, so tiling (`blocks-tile-value`) still holds and
  the text is still preserved. Only the styling goes. That is why the
  existing tiling and text properties never saw it.

## Probes

Node (`wild2/p5.cjs`, `p5b.cjs`): adding `' '` to the end of a random
non-blank line changed the token-kind multiset in 3,499 of 35,852 values.
3,474 of those were on the last line. 1,871 of 40,000 generated values hit
the skip at all, and every one ended in whitespace. Minimal cases:

| value | `marked` blocks | `tokenize` kinds |
|---|---|---|
| `"- **word**"` | list | list-item, strong |
| `"- **word** "` | list raw `"- **word**\n"` | none |
| `"- **word**  "` | list `"- **word**"`, space | list-item, strong |
| `"- a\t"`, `"1. a "`, `"- a\n- b "`, `"- a\n\n  b "` | list, raw not found | none |
| `"> a "`, `"# h "`, `"<div>\nx "` | found | unchanged |

Chromium (`wild2/e.js`): `el.value = '- **word**'` gives 5 spans,
`'- **word** '` gives 0 spans, `'- **word**  '` gives 5 again. Enter at the
end of `'- a'` gives `'- a\n- '` with 0 spans.

The 25 failures not on the last line involved empty list items in
blockquotes (`"> - "` + space) and are `marked` structure changes, not this
skip. A test should either restrict the edit to the last line or exclude
lines that hold only a container marker.

## Questioning the documented limit

AGENTS.md: "A value ending in an empty `- ` or `2. ` item currently renders
as plain text with no spans". `"- "` and `"2. "` are a marker plus one
trailing space. They are a symptom of this skip, not a separate limit about
empty items. The real class is "a list at the end of the value whose last
line ends in exactly one space or tab". It includes the most common typing
state in a list: after Enter (`"- "`), and after the space between two
words in the last item. While the user types in the last list item, the
whole list loses its styling at every space and gets it back at the next
letter.

## Failure scenario

The writer types `- buy milk` at the end of a document. At each space the
whole list (every item, not only the last) flickers to plain text. Any
formatting shortcut applied just before a space shows no styling (see
`format-shortcut-yields-recognized-token`).

## Instrumentation status

Nothing in `src` or tests. SUT-side: an `Unreachable` at the skip
(`tokenizer.ts:82`, message "tokenizer: lexed block not found in value")
turns the silent drop into a signal. Workload-side: the metamorphic check
below.

## Open questions

- Is the documented "value ending in an empty `- ` or `2. ` item renders plain" limit meant to cover any final trailing space? `(needs human input)` (AGENTS.md says "currently", as a testing caveat, and README lists lists as recognized; the owner must say whether this is a known limitation or a defect.)

## Instrumentation (corrected against existing-assertions.md)

No SDK assertions in `src/` and nothing in Bombadil or the tests covers it. SUT-side: an `Unreachable` at the skip (`src/tokenizer.ts:82`) would turn the silent drop into a signal. Workload-side: the metamorphic check. Missing.

## Property changes

- Scope widened: the same skip drops an `html` block (so an HTML comment token) when the value ends in a newline plus a whitespace-only line: `"<!--c-->\n"` gives a comment token; `"<!--c-->\n "` and `"<!--c-->\n\t"` give none. The edit is therefore "append a final line holding only spaces or tabs, or one space/tab to the last line", not only "one trailing space". The invariant (the token-kind multiset does not change) and `Always` are unchanged; the generator needs both edits.
- Mid-document skip does not exist (see log), so the property does not apply to `retokenizeBlocks` separately.

## Evaluation refinements (2026-12-15)

Source: `evaluation/synthesis.md`. Applied to the catalog entry.

- Driver: Hegel-node; the `src/tokenizer.ts:82` `Unreachable` can use the Node SDK. Run mode: CI-only.
- Scope widened: `ws` now includes a whitespace-only final line (`'\n '`, `'\n\t'`) to cover `<!--c-->\n `. The two partial questions were resolved (only `list` and `html` rewrite `raw`; no mid-document skip) and dropped.

### Investigation Log

#### Is the documented empty-item limit meant to cover any trailing single space?

- Examined: AGENTS.md line 391 and its section "Live preview re-styling", README "Markdown dialect" (lines 438-466) and Enter/list rows, ADR-024, `test/tokenizer.ts` and `test/live-preview.ts` for a pinned `- ` case, `git log -S` on the AGENTS.md text.
- Found: the AGENTS.md sentence sits in a paragraph about test oracles ("so a markup check on it cannot tell `applyPreview()` from a `textContent` write"), with the word "currently". README lists "bullet and ordered lists ... nested in any combination" as recognized and does not list a trailing-space exception among the plain-text constructs. No test pins `- ` as unstyled. Re-probed with the current source: `"1. a "`, `"- a "`, `"- "`, `"2. "` all give no tokens; `"1. a"` gives a list item.
- Not found: any ADR or ticket describing this as accepted behavior.
- Conclusion: the evidence supports that this is wider than the documented limit and contradicts the README, but intent is the owner's call. `(needs human input)`. A fault report is warranted either way.

#### Which marked block types rewrite `raw` at end of input?

- Examined: `oq/b1.cjs`, `oq/b2.cjs` (80,000 values; 12 targeted shapes).
- Found: `list` (trailing single space or tab on the last line) and `html` (final whitespace-only line after a newline, e.g. `"<!--c-->\n\t"`). Not rewritten: paragraph, heading, blockquote, table, code (indented and fenced), hr, and `html` whose last line has text (`"<div>\nx "`, `"<div> "`, `"<div>a</div> "`).
- Not found: other types in the sample; marked minor versions may change this.
- Conclusion: resolved (lists and html comments, bounded sample).

#### Can `retokenizeBlocks` hit the skip mid-document?

- Examined: `src/tokenizer.ts:137-215` (`retokenizeBlocks`, `isSameBlock`), `lexBlocks`; chain probes `oq/c2.cjs` with a fragment set of list items, trailing spaces/tabs, blank lines, `1. `, `> ` and html (192,000 steps).
- Found: the slice's last lexed block is accepted only if it equals the old block (`isSameBlock(found.at(-1), expected)`), so a block dropped at the slice end cannot be spliced in; otherwise lexing continues, and the final fallback lexes to the value end, which skips exactly as the full lex does. 0 mismatches against the full render in 192,000 steps. Direct check: `"x\n\n- a \n"` keeps its list item (the line ends in `\n`, so marked does not rewrite it); only a value-end space does.
- Not found: a mid-document skip.
- Conclusion: resolved: only at the value end, and incremental equals full there too, so `incremental-chain-equals-full` cannot see this bug.
