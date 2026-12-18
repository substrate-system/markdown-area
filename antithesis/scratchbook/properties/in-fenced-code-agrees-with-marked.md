# inFencedCode agrees with marked's fenced code tokens

Code: `src/tokenizer.ts:inFencedCode:349`, `holdsFence:367`. Consumer: the list Enter handler in `src/index.ts`. Instrumentation: none. Tests: `test/tokenizer.ts` fixed cases. Missing differential.

## Open questions

- A position inside a container prefix of a fenced line returns false: column 0 of a quoted line (the probe replaces the `>`), and columns inside a list item's continuation indent (`"- ```\n  a"` at 6 and 7). In scope? `(needs human input)`
- Positions inside an opening fence run longer than three characters are decided by the probe (it splits the run into a fence and an info string). Is the JSDoc's "counts once its fence is complete" meant to cover them? `(partial: every other fence-line position agrees with "true from the end of the opening fence run to the end of the closing line", 8,000 cases)`

## Property changes

Gap-fill property, P2. C19 (probe collides with the value) is not
reproduced: the working tree picks the first U+E000 upward not in the
value. Second pass (2026-12-15): the property gains an out-of-range clause
(a position below 0 or above the length is in no fenced block). The Hegel
variant "(out of range)" fails on `inFencedCode("```", 4)` (true); reported
in `faults/in-fenced-code-out-of-range-position.md`. Column 0 of a quoted
line is reported in `faults/in-fenced-code-false-at-column-zero-of-quoted-line.md`.

### Investigation Log

#### Does the probe change how marked reads the value?

- Examined: `src/tokenizer.ts:349-375`. Probes: `gap1/f.ts` (6,000 values, every position, top-level only, 21,028 pairs after skipping fence lines; oracle: character range of a non-indented `code` token, an unclosed fence extending to the end), `gap1/k.ts` (20,000 container values, line ends, oracle: line range recursing through `blockquote`, `list`, `list_item`), `gap1/g.ts` and `gap1/l.ts` (fixed positions).
- Found: top-level 0 mismatches after the oracle counted an unclosed fence to the end of the value. Container line ends: 3 of 17,069 differ, all with an indented-code line inside a list inside a quote (oracle line offsets, not reproduced by hand). Column 0 inside a quote returns false: `"> ```\n> a\n|> b"` and `"> > ```\n> > a\n> |> b"`; the same position in a list item (`"- ```\n  a\n|  b"`) and an ordered item returns true. A value holding U+E000 gets another probe: `"```\na\nb"` at 6 is true. `"```\na"` correctly false.
- Not found: a fence in a list item or quote missed at line end, an indented fence-like line opening a fence, a tilde or longer closer misread.

#### Is a position inside a container prefix of a fenced line in scope?

- Examined: the `inFencedCode` JSDoc (`src/tokenizer.ts:340-348`: "a fence opened in a list item or a blockquote counts"), its only caller (the Enter handler, which reads the text before the caret for a list marker), AGENTS.md "List continuation and exit"; probe `oq6/ifc.ts` (2026-12-15) and the Hegel run `adv1run/r3-fences-big.txt` (variant "every column of a contained code line").
- Found: the gap is wider than column 0 of a quote. In `"- ```\n  a"` positions 6 and 7 (inside the two-space continuation indent) return false, position 8 returns true; in `"> ```\n> a"` position 6 (before `>`) returns false and 7 (after `>`) returns true. In each case the probe character makes the line leave the container, so `marked` no longer reads it as code. The other container failure in that run, `"- ```\n  a\n- "` at the end of line 1, is an oracle artifact: `marked` does put `"```\na"` in the first item's code token, and `inFencedCode` correctly returns true.
- Not found: a statement in the JSDoc, README or AGENTS.md on whether a caret inside a container prefix is "in" the fenced block. `marked`'s code token text excludes the prefix, so either reading is defensible.
- Conclusion: `(needs human input)`. The question now covers every prefix column, not only column 0 of a quote.

#### Is the opener-counts-once-complete rule meant to cover fence lines?

- Examined: the JSDoc ("The opening fence line counts once its fence is complete"), `test/hegel/fences.ts:590-660` (variant "every position, fence lines included"), its run in `adv1run/r3-fences-big.txt`.
- Found: the variant checks that the result is true exactly from the end of the opening fence run to the end of the closing line, including positions inside the closing fence; it passes 8,000 cases. It skips positions inside an opening run longer than three, where the probe splits the run into a three-character fence plus an info string (a tilde fence accepts any info string, a backtick fence none with a backtick).
- Not found: a documented answer for positions inside a long opening run.
- Conclusion: `(partial: ...)`. The rule holds for every fence-line position except inside an opening run longer than three.
