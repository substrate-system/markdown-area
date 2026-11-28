# 04: Demo page and README for code highlighting

**What to build:** The demo page shows code highlighting working, and
the README tells a page author how to turn it on.

Demo:

- The demo installs the Prism adapter with loaders for at least `js`,
  `javascript`, `ts`, `typescript`, `css`, `html` and `json`, each
  loading its dependencies in order (`ts` imports `clike`, then
  `javascript`, then `typescript`).
- It includes a stock Prism theme stylesheet. The library itself ships
  no token colors, and the existing `.md-fenced-code` rules stay
  unchanged.
- The `` ```js `` block in the "Every token" example shows highlighted.

README, a new code highlighting section covering:

- installing the adapter with `useHighlighter(prism({...}))`
- writing language loaders, including dependency order, with working
  loaders for the languages the demo uses
- aliases (`js` and `javascript` sharing one loader)
- loading ahead of time with `load(lang)` for server render
- adding a Prism theme, or your own styles for Prism's token classes
- `prismjs` as an optional peer dependency

Run `npm run toc` after adding the section. Do not use em dashes or
arrow characters in the README.

**Blocked by:** 02 (the demo only re-colors live once 03 lands, so
review it after 03)

**Touches:** `example/index.ts`, `example/index.html` or
`example/style.css` (Prism theme import only), `README.md`

**Status:** done

No automated tests (project rule: no tests for docs or CSS). Verify by
running the demo (`npm start`) and reviewing the README; stop the dev
server afterwards.

- [x] In the demo, the `` ```js `` block in "Every token" shows
      highlighted, and a newly typed `` ```ts `` or `` ```css `` block
      highlights once its grammar loads
- [x] The README examples use only the public API (`useHighlighter`,
      `prism`, `load`) and match the demo's working loaders
- [x] `npm run lint` passes
