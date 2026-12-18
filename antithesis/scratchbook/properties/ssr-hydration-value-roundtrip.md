# ssr-hydration-value-roundtrip

Merged at synthesis from `ssr-hydration-value-roundtrip` (Focus 10) and
`fallback-textarea-upgrade-parity` (Focus 10), plus the browser hydrate
halves of `ssr-markup-matches-client` (Focus 1) and `ssr-render-inert`
(Focus 6), whose files were merged into `ssr-markup-matches-client`.
Provenance: Focus 1, Focus 6, Focus 10.

## Merged property

Initial content that reaches the element as markup becomes a value equal
to what the no-JS path holds: (a) parsing the Node output of
`MarkdownArea.render({}, {children: v})` into a connected host and letting
setup run gives `el.value === normalizeAndTrim(v)` (one leading newline
dropped once, not twice) and a DOM holding only `span.md-*` elements and
the line-end `<br>`; (b) for `<markdown-area><textarea>T</textarea>
</markdown-area>`, the upgraded element's `value` and `defaultValue` equal
a sibling `<textarea>` parsed from the same HTML.

## Synthesis notes

- Why merged: both shapes are "first content arrives as HTML, setup runs
  `extractDefault`, which trims once more" and fail by the same mechanism
  (D15: a second leading-newline drop after one already happened). The
  generator picks the shape (SSR text child or fallback textarea) as a
  dimension.
- `ssr-render-inert` asked for a `window.__xss` canary on hydrate; it is
  kept as part of the DOM-element check in (a).
- Renderer gap values (D1) are excluded from (a) or reported separately;
  otherwise the oracle is wrong for a known reason.

## Open questions (after investigation)

- Which side should own the single leading-newline drop, server or hydration? README:519-523 says the hydrated value is the server text and the server drops one; setup drops a second and cannot tell server markup from hand-written text. `(needs human input)`
- Is a second drop from a fallback textarea intended? README:199 says its `defaultValue` is used "with one leading newline dropped", which supports the code, but no-JS submit keeps the extra newline. `(needs human input)`

## From `ssr-hydration-value-roundtrip` (Focus 10)

Provenance: Focus 10.

### What and why

ADR-011/ADR-019: the server renders the preview so the first paint shows it,
and the client then hydrates. The value the page author passed as `children`
must equal `el.value` after the HTML is parsed and the element upgrades.
Oracle: `normalizeAndTrim(children)` (the documented single leading-newline
drop) for values the renderer preserves; and an exact model for the
Node-side half.

### Code paths

- `MarkdownArea.render({}, {children})` (`index.ts:37`): `renderPreview(
  normalizeAndTrim(children))`, so the server drops one leading `\n`, and the
  parser keeps what is left (a custom element is not `pre`).
- Hydration: setup `extractDefault(host)` -> `normalizeAndTrim(textContent)`
  drops a second one (D15 confirmed: `children:'\n\n# T'` renders `'\n# T'`,
  hydrates to `'# T'`; `'\n# T'` renders `'# T'`).
- Text-preservation gaps in `renderPreview` (D1/D2: `> > a\n> > b`) carry
  into SSR output: the hydrated value is corrupted. Probe confirmed the
  SSR markup for `> > a\n> > b` has text `> > a\n> >> > b`.
- CR/CRLF: server normalizes to `\n`.
- Non-string `children` (number) throws on the server (`replace` of a
  number): `render({}, {children:5})` -> TypeError. `null`/`undefined` ->
  empty.

### Failure scenarios

- `n` leading newlines (n >= 2) in `children`: hydrated value is missing
  `n - 1`... server drops 1, hydration drops 1, so two are lost where the
  design intends one.
- Hydrated value differs from `normalizeAndTrim(children)` for any value the
  full renderer does not preserve.
- Server markup text vs client first render: the client's `applyPreview` at
  setup replaces children with the `<br>`-ended render; with equal text no
  visible change.

### Open questions

See the top-level Open questions and the Investigation Log; the questions here were resolved or merged there.

### Instrumentation status

Missing. `test/ssr.ts` pins the server-side trim at `:364-377` but not the
hydrate half (`renderPreview(normalizeAndTrim(...))` is the only check).

## From `fallback-textarea-upgrade-parity` (Focus 10)

Provenance: Focus 10.

### What and why

README: use "text content or a fallback textarea" for default content. Before
the element is defined, the page's `<textarea>` inside `<markdown-area>`
submits its own value; after definition the element replaces it. The value
the user sees and submits must be the same before and after definition.
Oracle: a sibling real `<textarea>` parsed from the same HTML.

### Code paths

- `src/index.ts:extractDefault` (~:1452): fallback textarea `defaultValue`
  then `normalizeAndTrim`, removing the textarea; otherwise `textContent`
  trimmed once.
- The HTML parser already drops one leading `\n` right after `<textarea>`.
  `normalizeAndTrim` drops a second (D15 confirmed: `<textarea>\n\nfoo
  </textarea>` parses to `'\nfoo'`; element value `'foo'`; no-JS submit is
  `'\nfoo'`).
- For non-textarea children (`<markdown-area>\nfoo</markdown-area>`) the
  parser does not drop a newline, so one drop is documented and correct.
- CRLF: parser normalizes; fine.

### Failure scenarios

- Fallback with leading blank line loses a newline relative to what the
  no-JS form submits.
- Fallback with `&lt;` entities and markup-significant text.
- Test boundary: cannot test FormData contribution of the fallback after
  definition in the same page (AGENTS.md "Testing constraints"). Compare
  `defaultValue`/`value` of a freshly parsed twin textarea against the
  upgraded element's `defaultValue`; define the element once per page.

### Open questions

See the top-level Open questions and the Investigation Log; the questions here were resolved or merged there.

### Instrumentation status

Missing.

## Evaluation refinements (2026-12-15)

Source: `evaluation/synthesis.md`. Applied to the catalog entry.

- Driver: Hegel-browser. Run mode: CI-only.
- Comparison on text only; no line-end `<br>` in server markup by design (question dropped). Gap values gated by `preserved(v)`.

### Investigation Log

#### Which side should own the single leading-newline drop: server or hydration?

- Examined: `src/index.ts:37-42` (render), `:1452-1467` (`extractDefault`), README:171-176 and :515-523, ADR-011, ADR-017, ADR-019, probe `oq5/p4.ts` (SSR markup parsed with `innerHTML`, then upgraded).
- Found: confirmed double drop. `children: '\n\n# T'` -> markup text `\n# T` -> hydrated value `# T`; `'\n# T'` -> markup `# T` -> hydrated `# T`. README:519-523 says the markup text is the value with one newline dropped and that on upgrade "`value` and `defaultValue` are the server-rendered text", which the second drop contradicts. The same hydration path serves hand-written `<markdown-area>\nfoo`, where the drop is correct, and the two cases are not distinguishable without a marker.
- Not found: any decision record about which side owns it.
- Conclusion: `(needs human input)` as listed; the documented intent leans to "server only".

#### Is dropping a second leading newline from a fallback textarea intended?

- Examined: README:187-200, ADR-017, probe `oq5/p4.ts`.
- Found: `<textarea>\n\nfoo</textarea>`: textarea `defaultValue` is `\nfoo` (parser drops one), element default is `foo`. README:199: the textarea's `defaultValue` becomes the default "with one leading newline dropped", which read literally is the second drop. ADR-017's "as with `<textarea>`" refers to the parser's drop.
- Not found: a statement that the form value before and after upgrade must match.
- Conclusion: `(needs human input)`; the oracle choice (strict textarea parity or `normalizeAndTrim(defaultValue)`) waits for it.

#### Is a server `children` ending in `\n` expected to render the `<br>` line end?

- Examined: ADR-026:44-60, probe `oq5/p4.ts`.
- Found: the server markup has no `<br>`; setup adds one (`x\n` -> 1 `<br>` after hydration). ADR-026 says `:empty` covers a server-rendered host before setup, so the absence is by design.
- Conclusion: resolved: the oracle compares text content, not the line end. Question removed.

Checked against `existing-assertions.md`: no Antithesis SDK assertions exist in `src/`; the only related instrumentation is Bombadil's `maxlengthHolds`, `formValueInSync` and `lineEndBreak` in `test/bombadil.ts:119-127`, none of which covers this property. Status stays Missing. Probes for this log ran as throwaway Chromium (Playwright) bundles of `src/index.ts` in the scratchpad `oq5/` folder; none touched `src/` or `test/`.
