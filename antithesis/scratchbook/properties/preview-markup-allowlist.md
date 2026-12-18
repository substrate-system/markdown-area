# preview-markup-allowlist

Focus 6 (Security Boundaries). Confidence: high that the property holds for non-highlighted renders (probe); the property is a regression guard.

## Code paths
- src/live-preview.ts:487 `escapeHtml` (escapes & < > "; apostrophe left alone, safe because every attribute is a fixed class in `spanOpen`, :495).
- src/live-preview.ts:51-57 `markerSpan`, `tokenSpan`; :195-235 `renderBlock` (every gap and marker text goes through `escapeHtml`); :249-275 `renderHighlightedFence` (highlighter HTML spliced verbatim, :262 onward).
- src/live-preview.ts `rerenderSegments` reuses `previous[j].html` (incremental path must keep the same allowlist).
- src/patch.ts:239 parses the markup with `template.innerHTML`; any unescaped fragment becomes a live node here (template content is inert for scripts, but `<img onerror>` in a template is not fetched either; the live write is `range.insertNode(parsed.content)` at :248).

## Probe (Node, scratchpad, no repo change)
`renderPreview` over `<script>`, `<img onerror>`, `[x](javascript:..)`, `![a"onerror="x](a.png)`, ```__proto__` fences, `<https://a"><b>`, NUL, entities: every `<` in the output began a `<span class="md-...">` or `</span>`. No `href`, `src` or event attribute was ever emitted. Link/image tokens render as marker and text spans only, never an `<a>`.

## Failure scenario
A new token kind, a refactor of `spanOpen` to take author text (for example the info string as a class or `data-lang`), or a render path that forgets `escapeHtml` (the `value.slice` calls at :220, :231, :262, :266, :335, :346, :352, :453, :467, :480 are all separate call sites) lets typed text become an element or attribute. Typed text would then execute in the page that hosts the editor (stored XSS when the value is re-rendered from a database through SSR or setter).

## Key observations
- The invariant is independent of the known text-preservation defects (reference links, nested blockquotes): it checks structure, not text equality.
- The allowlist is: `<span class="CLASS">` where CLASS matches `md-[a-z0-9 -]+` (heading class is `md-heading md-h1`, so more than one class token), and `</span>`. Nothing else outside highlighter output.
- `marked` throws on a few malformed inputs (sut-analysis D-list); a throw is not a violation of this property but the generator should catch and skip, counting throws.

## Open questions
None. Resolved: the oracle uses an exact set (README table plus the
undocumented `md-unknown` fallback); the property is scoped to a null
highlighter (see Investigation Log).

## Instrumentation
Instrumentation status: no Antithesis SDK assertions exist in src/ (existing-assertions.md). test/bombadil.ts does not cover this property (missing). A SUT-side `Always` would sit at the end of `renderBlock`, but a workload-side check in Node is cheaper and complete.

## Evaluation refinements (2026-12-15)

Source: `evaluation/synthesis.md`. Applied to the catalog entry.

- Driver: Hegel-node. Run mode: CI-only.
- The class set is the exact set (README table, `md-heading md-hN`, undocumented `md-unknown`); open question dropped.

### Investigation Log

#### Which class names are the complete semver-covered set?

- Examined: README "Styling" table (lines 757-770), `KIND_CLASS` and `renderBlockToken` / `renderInlineToken` in `src/live-preview.ts` (59-75, 313, 364-367), Node probe of 20,000 hostile renders.
- Found: README documents `md-marker`, `md-em`, `md-strong`, `md-underline-bold`, `md-del`, `md-code`, `md-link`, `md-autolink`, `md-image`, `md-comment`, `md-heading` plus `md-h1` to `md-h6`, `md-hr`, `md-fenced-code`, `md-blockquote`, `md-list-item`, `md-task-list-item`. The source adds one unreachable-in-practice fallback, `md-unknown` (a token kind missing from `KIND_CLASS`), not in the README. Probe: tags were only `span` and `/span`, the only attribute was `class`, and the classes seen were all in the documented set (including `md-heading md-h1`, `md-heading md-h2`, `md-heading md-h6`); `md-unknown` never appeared.
- Not found: a headings class form other than `md-heading md-hN` for N in 1..6.
- Conclusion: resolved: exact set; heading is the two-class string `md-heading md-hN`; allow `md-unknown` only as a loud failure if it ever appears.

#### Is rendering with a highlighter installed in scope?

- Examined: `renderHighlightedFence`, `src/prism.ts` probe.
- Found: out of scope by construction. With the shipped Prism adapter the markup is `<span class="token ...">` and a `markup` grammar adds a `title` attribute (see `prism-adapter-output-inert`), so the `md-`-only span rule cannot apply with a highlighter installed.
- Conclusion: resolved: the property holds for a null highlighter; the highlighter splice is owned by `prism-adapter-output-inert`.
