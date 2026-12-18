# host-dom-only-spans-after-edits

Focus 6. Confidence: medium (browser, not probed by this agent).

## Code paths
- src/patch.ts:239-250 (template parse, `insertNode`), src/index.ts `applyPreview` (only child writer, per AGENTS.md), setter at :458, history/list/format paths calling `applyPreview`.
- src/serialize.ts:19-25 comment: foreign elements and attributes are written out "so they never match markup that lacks them", i.e. the patcher is designed to replace a foreign node when it lands in a dirty range, but a foreign node outside the dirty range survives.

## Failure scenario
After any sequence of setter writes, script edits and incremental patches with hostile text (`<img src=x onerror=...>`, `<script>`, attribute fragments), the host holds an element that is not a span with an `md-` class or the line-end br; or an element carries an attribute other than `class`. A hostile string that the render escapes correctly can still become live if a non-render path (a fallback `textContent` copy through `innerHTML`, history restore) writes it.

## Key observations
- Oracle: walk `el.querySelectorAll('*')`; every element is `span.md-*` with only a `class` attribute, or the single trailing `br`; plus `el.value` equals the string model. No page dialogs or network requests may occur (set `window.__xss = 0` hooks in payloads: `<img src=x onerror="window.__xss=1">`).
- A `<script>` string set through innerHTML does not run, so the `onerror` image payload is the real detector.
- Page-author writes (`host.innerHTML = ...`) are the page's own trust decision; the property must not do that. It only checks values and edits.

## Open questions
None. Resolved: `restyleAll` drops the cache and repairs the whole host; a
page-written foreign node is repaired by the next `applyPreview`. New
constraint recorded: with a Prism `markup` highlighter installed a span can
legitimately carry a `title` attribute, so the "class only" attribute rule
holds only with a null highlighter or an oracle that allows `title` on
`token` spans.

## Instrumentation
Instrumentation status: no Antithesis SDK assertions exist in src/ (existing-assertions.md). test/bombadil.ts does not cover this property (missing). test/bombadil.ts `lineEndBreak` (partial) checks the last child only; it does not check element allowlist.

## Evaluation refinements (2026-12-15)

Source: `evaluation/synthesis.md`. Applied to the catalog entry.

- Driver: Hegel-browser. Bombadil formulation: every element is `span.md-*` or the line-end `<br>` after every action. Run mode: CI + Bombadil.
- Scoped to a null highlighter; with Prism the walk must allow `span.token*` plus `title`. Foreign child writes moved to a gap (see synthesis).

### Investigation Log

#### Does `restyleAll` re-use a stale `rendered` cache so a foreign node outside `touched` stays?

- Examined: `restyleAll` (`src/index.ts:1242`), `patchHost`, `watchEdits`, `touchedSpan` (`src/patch.ts`); Chromium probe that inserts an `<img onerror>` into the host as a page-authored child, then edits and swaps highlighters.
- Found: `restyleAll` sets `rendered = null`, so `patchHost` runs with no previous render: the dirty range is the whole host, and `serializeNodes` writes foreign elements and attributes, so the foreign node never matches and is replaced. Without `restyleAll`, the `MutationObserver` records the page's childList change, `touchedSpan` adds the top-level node to the dirty range, and the next `applyPreview` removes it. Probe: after the page inserted an `<img onerror>`, it stayed (count 1) with no edit, was gone after the next typed edit, and a second foreign node was gone after `useHighlighter(null)` (which notifies and restyles). No `onerror` canary ran.
- Not found: a persistence path for a foreign node through `applyPreview`. A foreign node does persist until the next `applyPreview` (no restyle is scheduled by the mutation itself).
- Conclusion: resolved. The negative control stays valid: assert repaired after the next edit, not immediately.

#### New finding: attributes other than `class`

- Examined: Prism `markup` grammar output through the shipped adapter (probe for `prism-adapter-output-inert`).
- Found: a highlighted `markup`-language fence emits `<span class="token entity" title="&#65;">` for entities in the code. The `title` value is entity text derived from the code and contains no quote or angle bracket. A host with such a fence holds spans that are not `md-` classed and carry `title`, so the oracle "every element is `span.md-*` with only a `class`" gives a false positive when a Prism highlighter is installed.
- Conclusion: scope the oracle to a null highlighter, or allow `span.token*` with an optional `title` when the shipped adapter is installed. The existing Hegel test in `test/hegel/restyle.ts` draws hostile values; whether it installs a Prism highlighter was not checked.
