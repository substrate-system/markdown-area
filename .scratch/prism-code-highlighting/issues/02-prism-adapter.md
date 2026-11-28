# 02: Prism adapter entry (`@substrate-system/markdown-area/prism`)

**What to build:** A page author imports `prism` from
`@substrate-system/markdown-area/prism`, calls
`prism({ js: loadJs, javascript: loadJs, ... })` with one **language
loader** per fence name, and installs the result with `useHighlighter`.
Code blocks in a listed language are highlighted with Prism once that
language's grammar has loaded. `load(lang)` loads ahead of time, so
server render can produce highlighted markup on first paint.

Adapter behavior (from the spec):

- `prism(languages)` takes a map of fence name to
  `() => Promise<unknown>` and returns a `Highlighter` with `subscribe`,
  plus `load(lang):Promise<void>`.
- `highlight(code, lang)`:
  - key not in `languages` -> returns `null`, loads nothing
  - key known but grammar not loaded -> starts the load (at most one in
    flight per loader) and returns `null`
  - loaded -> returns Prism's highlighted HTML for that grammar
- After a loader resolves, the grammar is looked up in
  `Prism.languages` under the same key. Missing after load -> the
  language counts as failed.
- Two keys with the same loader function share one load.
- A rejected loader marks that language failed for the life of the
  page: not retried, blocks stay plain, nothing throws, nothing logged.
- Subscribers are notified once per language, after it becomes
  available.
- Prism v1 component files write into a global `Prism` and do not load
  their dependencies. The adapter imports Prism core statically (only in
  this entry), sets `globalThis.Prism` before any loader runs, and turns
  off Prism's automatic page highlighting (manual mode) so it never
  scans the host page. Loading a grammar's dependencies is the page
  author's job, inside the loader.

Packaging:

- New source module built as its own entry. The existing `./*` export
  already maps it; no export map change.
- `prismjs` becomes an optional `peerDependency` (`^1.30.0`, via
  `peerDependenciesMeta`) and a `devDependency`; `@types/prismjs`
  becomes a `devDependency`.
- The main entry's build output must not contain Prism. The adapter
  entry contains Prism core and no grammars.

AGENTS.md gains a note on the highlighter seam and the global-`Prism`
requirement (including that the bundled Node suite relies on the
adapter providing the global, and paths must not come from
`import.meta.url`).

**Blocked by:** 01

**Touches:** `src/prism.ts` (new; export `prism`), `package.json`
(`peerDependencies`, `peerDependenciesMeta`, `devDependencies`),
`test/ssr.ts`, `AGENTS.md`

**Status:** done

Tests go in `test/ssr.ts` through the public API with real Prism
grammars (`prismjs/components/prism-*`). Each test uninstalls with
`useHighlighter(null)`. Do not assert Prism class names or HTML text.

- [x] After `await highlighter.load('js')`, `MarkdownArea.render()` of a
      value with a `` ```js `` block produces highlight elements inside
      the code block, and the markup's text equals the value
- [x] Without loading first, the same render produces the code block
      plain
- [x] A language not in the map renders plain and its loader map is
      never consulted (no loader called)
- [x] Two keys sharing one loader function call it once; after loading
      one key, both highlight
- [x] Calling `highlight()` repeatedly before a load settles starts only
      one load
- [x] A rejecting loader leaves the block plain, throws nothing, and is
      not called again on later renders
- [x] A loader that resolves without registering the key in
      `Prism.languages` leaves the block plain
- [x] A subscriber is called once when a language becomes available,
      and not again for the same language
- [x] `npm run build` output: the main entry's files contain no Prism
      code; the adapter entry contains Prism core and no grammars
      (checked by hand, not by a test)
