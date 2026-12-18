# escape-html-lossless

Focus 6. Confidence: high.

## Code paths
- src/live-preview.ts:487 `escapeHtml`; shared with src/serialize.ts:17,24 (`serializeNodes`) so the renderer and the patch comparison agree.
- src/patch.ts:244-247: the write is skipped when `serializeNodes(range)` equals `serializeNodes(parsed)`; both sides use the same escaper, so a bug in `escapeHtml` can hide itself from the comparison.

## Failure scenario
If `escapeHtml` ever drops, double-escapes, or fails to escape a character class (lone surrogates, NUL, U+2028, U+00A0), the DOM text differs from the value (silent value corruption, ADR-019) or markup is injected. Because `serializeNodes` uses the same function, the patch skip test cannot detect it.

## Key observations
- Decode(escapeHtml(s)) must equal s for every string, including lone surrogates (JS strings may hold them).
- Output must contain no `<`, no `>`, no `"`, and every `&` must begin one of the four entities.
- Apostrophe is not escaped; this is safe only while no attribute is single-quoted. Property documents that coupling: no emitted attribute value is quoted with `'`.

## Open questions
None. Resolved: `serializeNodes` already uses `escapeHtml` for attribute
values, which is sufficient for double-quoted attributes.

## Instrumentation
Instrumentation status: no Antithesis SDK assertions exist in src/ (existing-assertions.md). test/bombadil.ts does not cover this property (missing). Pure function, so a Node property is the whole check.

## Evaluation refinements (2026-12-15)

Source: `evaluation/synthesis.md`. Applied to the catalog entry.

- Driver: Hegel-node. Run mode: CI-only.
- Priority P1 -> P2 (coverage balance: pure, trivial, held on 50,000 strings; kept as a regression guard).

### Investigation Log

#### Should `escapeHtml` also be the attribute escaper for `serializeNodes`?

- Examined: `src/serialize.ts` (attribute loop), `escapeHtml` (`src/live-preview.ts:487`), Node probe of 50,000 random strings.
- Found: `serializeNodes` already writes `name="${escapeHtml(value)}"`, so it is the attribute escaper; the output is always double-quoted and `escapeHtml` escapes `"`, `&`, `<`, `>`, which is sufficient (the unescaped apostrophe is harmless in double quotes). Attribute names are written as the DOM gives them (not escaped), which is safe for parsed DOM. Probe strings mixed `& < > " '`, NUL, lone high and low surrogates, NBSP, U+2028, `;` and random BMP characters: for all 50,000, decoding `&quot; &gt; &lt; &amp;` in that order restored the input, the output contained no `<`, `>` or `"`, and every `&` began one of the four entities.
- Not found: any counterexample.
- Conclusion: resolved; property stands unchanged. The oracle must decode with an independent function (not `escapeHtml`'s inverse written the same way), as the note about the shared escaper in the patch comparison says.
