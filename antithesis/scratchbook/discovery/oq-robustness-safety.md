# Open-question investigation: Robustness and resources, Markup safety

Probes ran in /private/tmp/claude-501/s/109694201414/scratchpad/oq2/ (Node 26.11.1, marked 18.3.0, Chromium via Playwright). No src/ or test/ changes. Evidence files carry the full Investigation Logs.

## render-total-on-hostile-input

Resolved:
- Overflow stage: both `marked`'s own blockquote/list recursion and `renderRegionWithChildren`; `buildLineMap` is not in any overflow stack. The cliff depends on shape and stack size (about 1.6k-2.9k for `>` runs; `'> '` x4000 and `'1. '` x2700 also throw), so the sweep must search for it.
- Does `marked` throw? Only as a depth stack overflow; 0 throws in 40,000 hostile samples, so the `inFencedCode` catch is not dead code.

Remaining (catalog text):
- Is a thrown render an accepted limit (document a depth cap) or a defect? `(needs human input)`
- Should a throwing highlighter be contained? `(needs human input)`

Property change: none (unconditional `Always` kept).

## full-render-scales-on-hostile-large-input

Resolved:
- Is `marked` superlinear? Yes: mixed emphasis on one line (`*a_` repeated) is quadratic in `marked`'s lexer (16 KB 2.6 s, 32 KB 10.6 s per render); other families are linear to 32 KB; output <= 11x input. Not merely exploratory.

Remaining (catalog text):
- What size does the project consider supported? `(needs human input)`
- Is the quadratic `marked` behaviour on mixed emphasis delimiters an accepted limit? `(needs human input)`

Property change: needs a per-family threshold or an exemption for mixed emphasis; scope otherwise unchanged.

## incremental-lex-cost-proportional-to-edit

Resolved:
- "Stays linear" means per edit, linear in document size (not amortized). Edit reaching the end costs 4x-12x a full lex.
- Full-lex triggers are documented in AGENTS.md; one `]:` forces a full lex (40,001 of 40,001 blocks).

Remaining: none.

Property change: the proposed "`head === 0 && tail === 0` implies a trigger" is false for single-block documents (one big list, quote, fence or HTML block). State it as "lexed blocks <= about 5 + size of the unit holding the edit" (3 at the ends, 3-5 in the middle for 100-20,000 paragraphs).

## host-recovers-after-failed-restyle

Resolved:
- Ordering: `value=` sets `lastHostText` then throws, leaving value, form value and DOM old (atomic). Typing: form, validity, history and `input` precede the rAF restyle, so a throw leaves state consistent. Undo/redo: the history cursor moves before the throw, so after the fault clears the next undo is swallowed (probed in Chromium). The maxlength-trim path is code-read only.
- Recovery: a lost frame does not self-heal; the next edit anywhere or a highlighter swap (`restyleAll`) converges the DOM.

Remaining (catalog text):
- Is a throwing highlighter a contract violation (ADR-021 trusts output text, silent on exceptions)? `(needs human input)`

Property change: strengthen the invariant to include "after a throwing `applyPreview`, history cursor, value, form value and DOM agree". It currently fails for undo/redo; a fault report candidate (test/hegel/restyle.ts checks value and form only).

## preview-markup-allowlist

Resolved:
- Class set: the README styling table plus `md-heading md-hN` (N 1-6), and an undocumented `md-unknown` fallback. Observed in 20,000 samples: only `span`, only `class`, classes inside the set.
- Highlighter out of scope (null highlighter; splice owned by prism-adapter-output-inert).

Remaining: none. Property change: none.

## escape-html-lossless

Resolved:
- `serializeNodes` already escapes attribute values with `escapeHtml`; sufficient for double-quoted attributes. 50,000 random strings (lone surrogates, NUL, U+2028, NBSP, `'`) round-trip with no `<`, `>`, `"` left.

Remaining: none. Property change: none (use an independent decoder in the oracle).

## host-dom-only-spans-after-edits

Resolved:
- `restyleAll` sets `rendered = null` and repairs the whole host; a page-written foreign node is repaired at the next `applyPreview` via the MutationObserver (probed: persists until the next edit, then gone).

Remaining: none.

Property change: with a Prism `markup` highlighter installed a span may carry `title`, so "class only" holds only with a null highlighter, or must allow `span.token*` plus `title`.

## prism-adapter-output-inert

Resolved:
- Allowed markup: ADR-021 declares custom highlighters a trust boundary (trusted code, text-preserving); only the shipped adapter is testable.
- Numeric entities: none in text (`&#65;` becomes `&amp;#65;`); they appear only inside `title` attribute values, which `textLength` strips first.
- `restoreNbsp` loop: owned by `restore-nbsp-terminates` (fault file exists).

Remaining (catalog text):
- Can Prism hang or throw on some code string? `(partial: 8 bundled grammars fuzzed with 4000 hostile strings each, no throw or hang; the markup grammar is quadratic, 60 KB of "<a " takes 8.5 s per call; other grammars not tried)`

Property change: the tag allowlist is `<span class="token ...">` with an optional `title` attribute (markup grammar entity tokens), not class only. Text equality held exactly in 32,000 highlights, CR and CRLF included.
