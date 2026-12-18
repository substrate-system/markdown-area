# format-shortcut-yields-recognized-token

Provenance: Focus 11 Wildcard. Status: violated, root cause shared with
`trailing-whitespace-keeps-block-tokens` (Node model, probes below).

## Why this property

README: "Ctrl/Cmd+B | Toggle `**strong**` around the selection" (also I for
`*emphasis*`, U for `__underline-bold__`). Focus 4's
`formatting-shortcut-toggle-involution` checks the string algebra (toggle
twice). This property checks the meaning: after a wrap, the element's own
tokenizer should report a token of the matching kind whose text range is
exactly the selection the shortcut leaves selected. That cross-cut ties
the keyboard path (`applyFormatting`) to the renderer's notion of
emphasis. If they disagree, the user sees literal asterisks after "making
it bold".

The claim is only reasonable for selections CommonMark can emphasize:
non-empty, one line, not starting or ending with whitespace or
punctuation, with no marker characters inside or next to the selection,
in a paragraph, heading, list item, task item or blockquote line. Outside
that domain, flanking rules make literal asterisks correct markdown
(`'# *é😀*tail'` is not emphasis by CommonMark), so the generator has to
stay inside it.

## Code paths

- `src/index.ts:807-855` `applyFormatting(val, s, e, marker)`: unwrap if
  the marker is right outside the selection, else wrap; the new selection
  is `[s + ml, e + ml]`.
- `src/index.ts:880-917` `executeFormat`; keydown branches at
  `src/index.ts:1040-1088` (B, I, U).
- `src/tokenizer.ts:1074` `processInline`, `:592`
  `processContainerInline` (children in list items and blockquotes).
- Failure root cause: `src/tokenizer.ts:82` silent block skip.

## Probes (Node, `wild2/p4.cjs`, `p7.cjs`)

Model: the probe applies `applyFormatting` (copied) to a value and checks
`tokenize` for a token of kind `strong`, `emphasis` or `underline-bold`
with `text` equal to the new selection.

Restricted generator (words like `word`, `a.b`, `über`; contexts `''`,
`- `, `* `, `1. `, `2) `, `# `, `> `, `- [ ] `, `text `, `| a | `; suffixes
`''`, `' tail'`, `.`, `' '`, `'  '`, `!`, `)`; prefixes including a
preceding paragraph or list): 2,961 of 50,000 failed. Every failure has
the single-space suffix in a list at the end of the value, for example
`'- **word** '`, `'1. __x1__ '`, `'# h\n\n- [ ] **a** '`, and the lazy
continuation `'- a\ntext **x** '`. Two-space suffixes pass. A heading or
blockquote with one trailing space passes.

Wider generator (`p4.cjs`) also failed on whitespace-bounded selections
(`' a '`, `'  a'`), selections with markers inside (`'a*b'`, `'*a*'` ->
`'**a**'`, which turns an italic selection into bold), and code spans or
HTML. These are CommonMark semantics or applyFormatting's design, so they
are outside the property's domain. Focus 4's involution property covers
the marker-adjacent cases.

## Failure scenario

The writer selects a word in the last list item, presses Ctrl+B, then
types a space: the list shows plain `**word**` with no styling, and every
other item in that list loses its styling too.

## Instrumentation status

None. Formatting tests in `test/index.ts` assert strings, not tokens.

## Open questions (after investigation)

- Should a selection that already contains markers (`*a*` + Ctrl+I) unwrap rather than change emphasis? README defines toggle only for markers outside the selection. `(needs human input)`
- Should the wrap trim whitespace from the selection's ends? README and tests are silent. `(needs human input)`
- After the block skip is fixed, does any failure remain? `(partial: an independent 20,000-case Node probe in the restricted domain found 1,245 failures, every one with a single trailing space after the wrapped text; the post-fix answer needs the fix)`

## Evaluation refinements (2026-12-15)

Source: `evaluation/synthesis.md`. Applied to the catalog entry.

- Driver: Hegel-browser. Run mode: CI-only. Open questions synced; no invariant change.

### Investigation Log

#### Should Ctrl+I on a selection that already holds `*a*` produce bold or unwrap?

- Examined: README:319-322 and :343-344, `src/index.ts:807-855`, tests for formatting in `test/index.ts`, git log.
- Found: README states toggle semantics only for markers outside the selection; markers inside it are never mentioned. The code wraps (`*a*` becomes `**a**`).
- Not found: any statement or test of the marker-inside case.
- Conclusion: `(needs human input)`; the generator keeps marker-inside selections out of the main domain.

#### Should `applyFormatting` trim whitespace from the selection's ends?

- Examined: same sources.
- Found: no trimming; a whitespace-bounded selection wraps verbatim (`* a *`), which CommonMark does not read as emphasis. No doc or test addresses it.
- Conclusion: `(needs human input)`; whitespace-bounded selections stay outside the domain.

#### Once the trailing-space skip is fixed, does any failure remain in the restricted domain?

- Examined: re-ran an independent Node model (`oq5/n1.ts`: copy of `applyFormatting`, `tokenize`, oracle = a token of the matching `kind` with `text` equal to the new selection, searched through `children`). 20,000 random cases: words (including `a.b`, `über`, multi-word), contexts (`''`, `- `, `* `, `1. `, `2) `, `# `, `> `, `- [ ] `, `text `, nested list, preceding paragraph), suffixes (`''`, ` tail`, `.`, ` `, two spaces, `!`, `)`, newline, `\nnext`), markers `**`, `*`, `__`.
- Found: 1,245 failures; zero failures when the suffix is not a single space. Consistent with the evidence's earlier probe.
- Not found: the post-fix answer cannot be measured without changing `src/`.
- Conclusion: `(partial: ...)` as in the list above.

Checked against `existing-assertions.md`: no Antithesis SDK assertions exist in `src/`; the only related instrumentation is Bombadil's `maxlengthHolds`, `formValueInSync` and `lineEndBreak` in `test/bombadil.ts:119-127`, none of which covers this property. Status stays Missing. Probes for this log ran as throwaway Chromium (Playwright) bundles of `src/index.ts` in the scratchpad `oq5/` folder; none touched `src/` or `test/`.
