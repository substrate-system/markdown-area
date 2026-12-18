# prism-adapter-output-inert

Merged at synthesis from `prism-adapter-output-inert` (Focus 6) and
`prism-adapter-preserves-text` (Focus 1). Provenance: Focus 1, Focus 6.
Kept apart: `restore-nbsp-terminates` (termination of `restoreNbsp` on
malformed HTML, C15), which needs a replaced `Prism.highlight`.

## Merged property

For any code string (NBSP runs, `<`, `>`, `&`, `"`, astral characters) and
any fence language name (including `__proto__`, `constructor`, `toString`,
`hasOwnProperty`), the shipped Prism adapter's `highlight(code, lang)`
returns `null` or HTML containing only `<span class="token ...">` tags whose
tag-stripped, entity-decoded text equals `code` exactly, and it never calls
a loader for a name that is not an own key of the languages map.

## Synthesis notes

- Why merged: same call, same generator; Focus 1 checks text, Focus 6
  checks tags and lookup. One Hegel test applies both oracles.
- The `restoreNbsp` loop question raised by both files is owned by
  `restore-nbsp-terminates`.

## Open questions (merged)

After investigation (see Investigation Log):

- Can Prism hang or throw on some code string? `(partial: 8 bundled grammars fuzzed with 4000 hostile strings each, no throw or hang; the markup grammar is quadratic, 60 KB of "<a " takes 8.5 s per call; other grammars not tried)`

Resolved: the documented contract makes a custom highlighter trusted code
(ADR-021 trust boundary), so only the adapter is testable; Prism emits no
numeric entities in text. Property changed: the adapter's tag allowlist is
`<span class="token ...">` with an optional `title` attribute (markup
grammar), not class only.

## From `prism-adapter-output-inert` (Focus 6)

Focus 6. Confidence: high for Prism output; contract question open.

### Code paths
- src/prism.ts:27-58 `restoreNbsp`; :60-131 `prism()`: `Object.hasOwn(languages, lang)` guards at :112 and :127; `status.get(lang)` and `Prism.languages[lang]` after the guard.
- src/live-preview.ts:249-275 `renderHighlightedFence`: `tk.lang` first word -> `currentHighlighter.highlight(code, lang)` -> HTML concatenated unescaped into the preview and then `template.innerHTML` (patch.ts:240).
- Highlighter contract (live-preview.ts doc): output text must equal `code`, "the output is inserted as markup and is not verified".

### Probe (Node bundle of src/prism.ts)
With a `javascript` grammar loaded: `highlight('<img onerror=x> & "a"', 'javascript')` returned only `<span class="token ...">` plus escaped `&lt;`/`&amp;`, leaving `>` and `"` raw (valid in text). Fence info strings `__proto__`, `toString`, `hasOwnProperty`, `constructor` returned null from `highlight` and rendered as escaped plain text. A comment containing `</span><script>` stayed inside a `token comment` span as `&lt;/span>&lt;script>`. A custom highlighter that returns its input verbatim (`highlight: c => c`) produced a live `<img onerror>` in the markup: that is the documented trust boundary, not an adapter defect.

### Failure scenario
- A Prism grammar or hook (author-added) emits an attribute or element beyond `span.token`; or `restoreNbsp` (walks html, skips to next `>` or `;`) mis-slices on a string with a bare `<` or `&` that Prism leaves raw (`indexOf('>')` returns -1 -> `end = 0` -> `i = 0`: infinite loop). Prism encodes `<` and `&`, so this needs a code string where encode and restore disagree; worth fuzzing with NBSP-heavy hostile code.
- Language name lookup falling through to the prototype chain (`languages['__proto__']`) if the `hasOwn` guard is moved or a Map is replaced by an object literal.

### Key observations
- Oracle for the adapter: output tags limited to `span class="token ..."`; entity-decoded, tag-stripped output equals `code` exactly (NBSP and astral characters included); language names in {`__proto__`, `constructor`, `toString`, `valueOf`, `hasOwnProperty`, `isPrototypeOf`, arbitrary text} never call a loader nor throw.
- The loader object passed to `prism()` is author-controlled, so `{ '__proto__': fn }` is not a hostile-input case (object literal sets prototype); skip it.

### Open questions
- (resolved) Highlighter contract: ADR-021 Consequences declare the trust boundary; only the adapter is testable.
- Does Prism throw or hang for any code string? `(partial: no throw or hang in 32,000 highlights over 8 grammars; markup grammar quadratic)` -- see log.

### Instrumentation
Instrumentation status: no Antithesis SDK assertions exist in src/ (existing-assertions.md). test/bombadil.ts does not cover this property (missing).

## From `prism-adapter-preserves-text` (Focus 1)

Code: `prism.ts:restoreNbsp:35`, `prism():65`, `live-preview.ts:renderHighlightedFence:~239-275` (no try/catch, no text check). `restoreNbsp` counts each `&` as one character and each other char as one; correct only when Prism entity-encodes `& < >` as `&amp;` etc. Existing coverage: example tests in `test/ssr.ts`/`test/live-preview.ts` for NBSP; no generated test. Instrumentation: missing.

### Open questions (why they matter)

- (resolved) `restoreNbsp` loop: confirmed by a replaced `Prism.highlight` in `faults/prism-restore-nbsp-infinite-loop.md` and owned by `restore-nbsp-terminates`; unreachable with unmodified Prism (see log).
- (resolved) Numeric entities: none in text, only in `title` attribute values (see log).

## Evaluation refinements (2026-12-15)

Source: `evaluation/synthesis.md`. Applied to the catalog entry.

- Driver: Hegel-node; the non-own loader `Unreachable` can use the Node SDK. Run mode: CI-only.
- Allowlist is `<span class="token ...">` with an optional `title`. Resolved questions (trust boundary, numeric entities) dropped.

### Investigation Log

#### Is a highlighter allowed to return markup other than classed spans?

- Examined: ADR-021 (Decision, Consequences), `src/live-preview.ts` highlighter doc comment and `renderHighlightedFence`, README highlighter section.
- Found: ADR-021: `highlight()` returns "HTML whose text content equals `code` exactly" and "the core trusts this and does not verify it"; Consequences: "A highlighter's output is inserted as HTML, not escaped text. This is a new trust boundary: a custom highlighter that fails to escape `<` or `&` lets user-typed text become markup ... Prism encodes its input, so the shipped adapter is safe." A custom highlighter returning its input verbatim yields a live element (probe in the original evidence).
- Not found: a statement of which tags a custom highlighter may emit.
- Conclusion: resolved: the contract is "trusted code, text-preserving"; only the shipped adapter is testable for inertness. The test oracle for the adapter is spans with `token` classes.

#### Does Prism throw or hang on some code string?

- Examined: Node probe, bundled `src/prism.ts` with `prismjs` grammars `javascript`, `markup`, `css`, `markdown`, `bash`, `python`, `regex`, `json` (clike loaded first): 4,000 random strings of 1-50 fragments (`<`, `>`, `&`, `&#x41;`, `&#65;`, `"`, NBSP, `<!--`, `/*`, `` ` ``, `${`, CR, CRLF, `</script>`, astral and lone-surrogate characters, ...) times 8 languages = 32,000 highlights; plus size-doubling.
- Found: 0 throws, worst single call 13 ms; decoded, tag-stripped output equalled the code exactly in all 32,000 (CR and CRLF included, so no newline normalization). Superlinear time in the `markup` grammar: `"<a "` repeated: 2,000 chars 10 ms, 4,000 37 ms, 8,000 148 ms, 16,000 544 ms (4x per doubling); 60,000 chars 8.5 s. Other pathological strings at 15-30 KB: markdown `*a_` 400 ms, javascript template-literal openers 269 ms, css 75 ms, regex 5 ms. No call failed to return.
- Not found: a hang or throw; the other bundled grammars (only 8 tried); real-world grammar plugins.
- Conclusion: `(partial: ...)` -- a quadratic markup grammar exists but no throw or hang was observed.

#### Do Prism grammars ever emit numeric entities (textLength miscount)?

- Examined: `textLength` in `src/patch.ts`, probe output of `markup` highlight of `&#65; &#x42; &#xZZ; &amp;`.
- Found: in text, Prism only writes `&amp;` and `&lt;` (and leaves `>` and `"` raw); the code text `&#65;` is output as `&amp;#65;`, and `textLength` counts that as 5 characters (one for `&amp;`, four literal), which is correct. Numeric or named entities appear only inside `title="..."` attribute values (the `markup` grammar's `entity` token), which `textLength` removes with the tag-stripping step before it counts entities. 4,519 of 32,000 outputs had `&#` and every one was inside a `title` attribute.
- Not found: a text-level numeric entity.
- Conclusion: resolved: no.

#### New finding: `title` attribute on token spans

- Found: Prism `markup` output contains `<span class="token entity" title="&#65;">` and `<span class="token entity named-entity" title="&amp;">`. The merged property says only `<span class="token ...">`. The title text derives from the code (entity text, no `"`, `<`, `>`), so it is inert, but the oracle must allow an optional `title`. The existing Hegel oracle (`test/hegel/highlighter.ts`) already does.
- Conclusion: property changed: tag allowlist is `span.token*` with an optional `title`.
