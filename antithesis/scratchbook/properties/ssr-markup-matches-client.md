# ssr-markup-matches-client

Merged at synthesis from `ssr-markup-matches-client` (Focus 1),
`ssr-markup-text-matches-normalized-value` (Focus 10) and `ssr-render-inert`
(Focus 6). Provenance: Focus 1, Focus 6, Focus 10. This is the Node half;
the browser hydrate half of all three files moved to
`ssr-hydration-value-roundtrip`.

## Merged property

For every `children` string `v`, `MarkdownArea.render({}, {children: v})`
in Node returns markup whose inner part equals
`renderPreview(normalizeAndTrim(v))`, whose decoded text equals
`normalizeAndTrim(v)`, whose tags pass the preview allowlist (only
`<span class="md-...">` and `</span>`), and the call never throws.

## Synthesis notes

- Why merged: the three files run the same call on the same generator and
  differ only in the oracle applied to its output (differential markup,
  decoded text, tag allowlist). One Hegel test applies all three.
- The text oracle fails on the renderer gap class (D1, D2, reference
  links) exactly as `render-text-preserved` does. The test runs a positive
  variant that excludes the documented 6c classes and a boundary variant
  that reports them.
- Leading-newline values are in scope here (one drop is the documented
  server behavior); the double drop (D15) is a hydration finding and is
  asserted in `ssr-hydration-value-roundtrip`.

## Open questions (merged)

- Should SSR fall back to escaped plain text when the rendered text differs from the value? No guard exists in the render callback (`src/index.ts:37-42`). `(needs human input)`
- Is the double leading-newline drop known and intended? Code confirms two drops (`src/index.ts:39` on the server, `:1466` in `extractDefault` on hydrate); README, ADR-017 and ticket 01 describe each drop but never the combination, and no test covers hydration of a value starting with a newline. `(needs human input)`

## Instrumentation (corrected against existing-assertions.md)

No SDK assertions in `src/`; `test/bombadil.ts` does not touch SSR. `test/ssr.ts` pins fixed values only, including the single server drop at lines 364-377 (the SSR half of D15 is therefore pinned as intended). `test/index.ts:837-920` hydrates server markup with HTML-sensitive text but never with a leading newline.

## Property changes

- `MarkdownArea.render({}, {children})` returns the whole element: `<markdown-area ...attrs>inner</markdown-area>`. The oracle must strip `^<markdown-area[^>]*>` and `</markdown-area>$` (as `test/ssr.ts:367` does) before comparing the inner part. Attributes are supplied by the second argument's `attrs` option; the first argument is ignored (README: "it has none"). No attribute oracle is needed beyond escaping: probe shows `"`, `<`, `>` and `&` in attribute values are entity-escaped and an attribute name containing `"` is dropped.
- Invariant, assertion type and scope otherwise unchanged. The leading-newline double drop stays in `ssr-hydration-value-roundtrip`.

## From `ssr-markup-matches-client` (Focus 1)

Code: `index.ts:normalizeAndTrim:1448`, `extractDefault`, `MarkdownArea.render` path, `renderPreview`. Failure scenario: D15 (SSR trim then `extractDefault` trims again). Test pins server-side trim at `test/ssr.ts:364-377`, so the test encodes current behavior; hydration is untested. Instrumentation: missing.

### Open questions

See "Open questions (merged)" above. The "does render wrap the value" question is resolved: it returns the whole element tag.

## From `ssr-markup-text-matches-normalized-value` (Focus 10)

Provenance: Focus 10. (Overlap with a renderer text-preservation property from
Focus 1; this one is the SSR-surface instance and adds the escaping and
whitespace edge cases of the server path.)

### What and why

ADR-011/019: "the same spans" on the server as in the browser, with escaped
text. For every `children` string, the text of the markup (HTML-decoded, tags
removed, wrapper stripped) equals `normalizeAndTrim(children)`, and the markup
equals `<markdown-area ...>` plus `renderPreview(normalizeAndTrim(children))`
(the render function's own definition) so the oracle is the decoded text, not
the renderer.

### Code paths

- `index.ts:37-42`: render callback; falsy `children` -> `''`.
- `escapeHtml` in `live-preview.ts`, `&`, `<`, `>`, `"`.
- Server output for `'<b>&amp;"x"'`: `&lt;b&gt;&amp;amp;&quot;x&quot;`
  (probe), decodes back correctly.
- Probe: `'\n# T'` -> text `'# T'` (one newline dropped, intended);
  `a\r\nb` -> `a\nb`.
- Text gaps (D1/D2) apply: `> > a\n> > b` server text `> > a\n> >> > b`.

### Failure scenarios

- Any generated value whose text does not round-trip: lone surrogates in
  output (D1 lone-surrogate probe), nested empty list items, etc.
- `'0'` as children: JS-falsy only for empty string, so `'0'` is fine.
- Attributes passed to `render` (props): `name`, `required`, `placeholder`
  must be escaped and match the client attributes (not checked by existing
  ssr tests beyond `name`).

### Open questions

See "Open questions (merged)" above.

### Instrumentation status

Missing; `test/ssr.ts` has ~40 example tests only.

## From `ssr-render-inert` (Focus 6)

Focus 6. Confidence: medium-high.

### Code paths
- src/index.ts:37-42 `.render(ctx)`: `renderPreview(normalizeAndTrim(ctx.children))` for the server; src/index.ts:1451 `extractDefault` on hydrate (reads `textContent`, or a fallback textarea's `defaultValue`).
- test/ssr.ts is the existing Node suite; it uses fixed inputs.

### Failure scenario
Server output for a hostile default value (a value stored from earlier user input) contains live markup, or the output text differs from the value so that hydration, which takes `textContent`, adopts a different value than the server received. The double leading-newline drop (SSR trim then `extractDefault` trim) is a known candidate defect (sut-analysis D15); this property restricts to inertness and idempotent hydration for values that do not start with a newline.

### Key observations
- `ctx.children` is the raw string handed to `render`; whether microtags itself escapes or passes it unescaped is not read (node_modules not examined). The oracle therefore checks only what `render` returns.
- Same tag allowlist as preview-markup-allowlist applies to the full returned string.
- Hydration check (browser): set `innerHTML` to the SSR string inside a connected `markdown-area`, let setup run, assert `el.value === original` for values without leading newline/CR, and that the DOM contains only span and br elements.

### Open questions

Resolved: `render` returns the whole element tag with attributes; a leading-newline value is covered by the merged question above.

### Instrumentation
Instrumentation status: no Antithesis SDK assertions exist in src/ (existing-assertions.md). test/bombadil.ts does not cover this property (missing).

## Evaluation refinements (2026-12-15)

Source: `evaluation/synthesis.md`. Applied to the catalog entry.

- Driver: Hegel-node. Run mode: CI-only.
- Oracle shape: `render` returns the whole host tag; strip it with the regex from `test/ssr.ts` before the differential. The shape question is dropped (resolved). Targets gain D15 (double leading-newline drop, code-read).

### Investigation Log

#### Does `render` return the inner markup only, or the whole element tag with attributes?

- Examined: `src/index.ts:37-42`, `test/ssr.ts:30-60,340-380`, ADR-011, README "Server rendering"; probe `oq/s1.cjs`, `oq/s2.cjs` (esbuild bundle of `src/index.ts` with `microtags/render-support`, run in Node).
- Found: `render({}, {children:'x'})` -> `<markdown-area>x</markdown-area>`. With `{attrs:{name:'a"<b>&', required:'', placeholder:'p"x'}}` the result is `<markdown-area name="a&quot;&lt;b&gt;&amp;" required placeholder="p&quot;x">x</markdown-area>`. Props passed as the first argument (`{name:'z'}`) are ignored. An attrs key `on"x` is dropped. `children` undefined or empty gives an empty element; `'0'` renders; `'a\r\nb'` -> `a\nb`; `'<b>&amp;"x"'` -> `&lt;b&gt;&amp;amp;&quot;x&quot;`.
- Not found: any unescaped attribute output.
- Conclusion: resolved. The oracle strips the element tags (regex as in `test/ssr.ts`).

#### Should SSR fall back to escaped plain text when the text differs?

- Examined: `src/index.ts:37-42`, ADR-011, ADR-019, README "Server rendering".
- Found: `render` returns `renderPreview(normalizeAndTrim(children))` with no comparison.
- Not found: any discussion of a fallback.
- Conclusion: factual part resolved; whether to add a fallback is a design call. Tagged `(needs human input)`. Until decided, the property needs a positive variant that excludes the documented loss classes (see `render-text-preserved`) and a boundary variant.

#### Is the double leading-newline drop known?

- Examined: `src/index.ts:39` (`normalizeAndTrim(ctx.children)`), `:1448-1466` (`normalizeAndTrim`, `extractDefault` strips one more `^\n` from `textContent`), ADR-017, README lines 170-200 and 495-520, `.scratch/fix-batch-followups/issues/01-setters-keep-leading-newline.md`, `test/ssr.ts:364-377`, `test/index.ts:167` and `:837-920`; probe: `render({}, {children:'\n\n# T'})` gives markup whose text is `\n# T`.
- Found: README says the server text "is exactly the value, with one leading newline dropped" and that on upgrade `value` and `defaultValue` "are the server-rendered text". Hydration reads `textContent` through `extractDefault`, which drops one more newline, so `'\n\n# T'` hydrates to `'# T'`. Ticket 01 keeps "markup" dropping (children on upgrade, fallback textarea, server render) "unchanged" as three separate cases and never discusses a server render followed by an upgrade. `test/ssr.ts:364` pins only the server half.
- Not found: any text acknowledging that the two drops compose; a browser run of the hydration (not performed here, the code path is read directly).
- Conclusion: tagged `(needs human input)`; owner decides whether `render` output starting with a newline should round-trip. A fault report belongs in `faults/` if not intended.
