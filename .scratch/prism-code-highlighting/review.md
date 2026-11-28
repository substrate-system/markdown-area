<!-- redeye:review from=6ab90f2c6616e202ce339b08f93e458c2be05b0c to=0d44b0b3e56bc33310669407e1b845d368488125 status=fixed -->
## 2026-11-27 21:10 -- review 6ab90f2..0d44b0b -- 1 of 1 fixed
- [x] The Prism adapter changes the value: Prism turns non-breaking spaces into plain spaces, which breaks the "text must survive" contract (ADR-019)
    src/prism.ts:86 returns `Prism.highlight(...)` without changes. Prism v1's `encode` (node_modules/prismjs/components/prism-core.js:91) runs `.replace(/ /g, ' ')`. Example: a value of "```js\nlet a = \"x y\"\n```" (an NBSP between x and y) with `js` loaded. The highlighted HTML's text is `let a = "x y"` with a normal space, so it differs from the value; this was checked with real Prism in Node. In the browser, the grammar-arrival re-style then writes that HTML into the host. `host.textContent`, the form value and the next history entry silently get a normal space in place of the NBSP, with no `input` event. Server render also emits the wrong text. One fix: after `Prism.highlight`, return `null` when the code contains ` `, or re-insert the NBSPs into the output. Also add an SSR test where a highlighted block contains ` `.

### Fix
- attempts: 1 of 4
- effort: medium
- agent exit code: 0
- result: merged

# Notes

## Finding: Prism adapter turns NBSP into space -- DONE

- Test: test/ssr.ts "Prism keeps a non-breaking space in a highlighted
  block" (real js grammar, value with NBSPs in a string and outside it;
  asserts highlight elements present and markup text equals value).
  Failed before the fix, passes after.
- Fix: src/prism.ts `restoreNbsp(html, code)` -- after Prism.highlight,
  walks the HTML, skips tags, counts `&...;` entities as one char, and
  swaps a ' ' back to U+00A0 wherever `code` has one. No-op when code
  has no NBSP. Chose re-insertion over returning null so NBSP blocks
  still highlight.
- AGENTS.md: added a note on Prism's NBSP normalization.
- `npm test` passes in full.
- `npm run lint` fails on HEAD before and after: ESLint 10 finds no
  eslint.config.* file. Not touched (user rule: never change eslint
  settings). `tsc --noEmit` reports no errors.
---
