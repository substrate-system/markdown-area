# processCode closing-fence rule agrees with marked

Code: `src/tokenizer.ts:processCode:453` (close rule at the regex built from the opener fence), consumers `renderPreview` highlighter slice and `inFencedCode`'s documentation. Instrumentation: none; `test/tokenizer.ts` has fixed cases only (no differential). Missing.

## Open questions

- Text range versus `marked`'s `code.text`: opener indent (1-3 spaces) is not stripped from the slice, and an unclosed fence followed by a final newline keeps that newline. Reaches the highlighter. `(needs human input)`

## Property changes

Gap-fill property, P2. Second pass (2026-12-15): the property gains an
indented-code clause. The Hegel suite (`test/hegel/fences.ts`, variant
"(indented code is code)") checks that every character of an indented code
block `marked` reports is inside `md-fenced-code` and none is in an
`md-marker` span; it fails on `"    a"` (the line is drawn as a fence
marker) and `"    a\n    a"` (the last character is outside the span). Both
are reported in `faults/indented-code-lines-styled-as-fence-markers.md`.
The
closed-state and text-range halves still pass (20,000 and 12,000 cases in
`adv1run/r3-fences-big.txt`), so the fence rule itself remains a
regression guard; the indented-code clause is where it fails.

### Investigation Log

#### Does processCode close a fence exactly when marked does?

- Examined: `src/tokenizer.ts:453-510`. Probes `gap1/p.ts` (20 fixed cases) and `gap1/d.ts` (20,000 seeded values of 1-5 lines from 27 shapes: fences of both characters, lengths 2-5, trailing space or tab, ` x` after the closer, info strings including a backtick, 1-4 space and tab indents, `- `, `> ` lines, blank lines; optional final newline). Oracle: closed iff re-lexing the token's `raw` (trailing newlines cut) plus `\nZZ` leaves `ZZ` out of the code text.
- Found: 0 closed-state mismatches, 0 token-count mismatches (indented code excluded by `codeBlockStyle`). Text slice differs from `code.text` in two ways, both in Open Questions.
- Not found: a closer read as code, code read as a closer, a longer closer rejected, a tilde fence closed by a backtick line.
- Fixed observations: `"````\na\n```"` is unclosed, one marker; `"```\na\n``` x"` is unclosed; `"```\na\n```  \t"` is closed; `"```a`b\nx\n```"` is a paragraph plus an unclosed fence of `"```"`, both sides agree.

#### Is the text range's kept indent and kept final newline accepted?

- Examined: `src/tokenizer.ts:493-505` (text start and end), `src/live-preview.ts` (the highlighter is given `value.slice(text.start, text.end)`), AGENTS.md "Code highlighter seam" ("For an unclosed fence (one marker) that range runs to the end of the block, so to the end of the value"), README "Write your own highlighter", ADR-021; `marked` output for `" ```\n  a"` (text `" a"`) and `"   ```\n  a\n  ```"` (text `"a"`), run 2026-12-15.
- Found: the tokenizer gives the raw lines between the fences. `marked` removes up to the opener's indent from each code line; the tokenizer does not. AGENTS.md documents the unclosed-fence range "to the end of the value", which covers the kept final newline. The Hegel variant that compares the slice with marked's text after stripping the opener indent passes 20,000 cases; the variant that compares against the lines between the fences passes 12,000.
- Not found: any statement of whether a highlighter should receive the indented or de-indented code. ADR-021 and the README describe the call (`highlight(code, lang)`) but not which text `code` is for an indented opener.
- Conclusion: `(needs human input)`. The indent half is a contract choice for the highlighter seam; the final-newline half is documented.

#### Should `"```a`b\nx\n```"` be pinned as a fixed case? (second pass, 2026-12-15)

- Examined: `test/hegel/fences.ts:60`, `:72`, `:578` (line-shape lists).
- Found: `` '```a`b' `` is one of the generated line shapes in all three generators, so every run draws it.
- Conclusion: resolved; removed from Open Questions.
