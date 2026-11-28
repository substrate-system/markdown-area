# Prism code highlighting for fenced code blocks

**Status:** ready-for-agent

## Problem Statement

A fenced code block in the markdown area shows its token text as plain
monospace text. Someone writing ```` ```js ```` sees the same flat text
as for ```` ``` ````, even though the language is right there in the
opening fence. The demo page's "Every token" example makes this obvious.

A page author who wants colored code has no way to get it. A page author
who doesn't want it must not have to pay for it: the markdown area is a
small form control, and one shipped grammar per language would grow the
main bundle for everyone.

## Solution

The markdown area gains **code highlighting**: the token text of a
fenced code block whose opening fence names a language is colored by
that language's grammar, in place, with markers unchanged and the value
untouched.

Highlighting is opt-in and pluggable. The main component knows only a
small **highlighter** contract and ships no highlighter. A separate
entry point, `@substrate-system/markdown-area/prism`, provides a
highlighter built on [Prism](https://prismjs.com/). The page author
composes it in. They pass one **language loader** per language they
want, each a function that dynamically imports Prism's grammar file.
A grammar downloads the first time a code block in that language shows
up, not before.

Until a grammar has loaded, its code blocks show as they do today. When
it arrives, every markdown area on the page re-styles, and its code
blocks become highlighted without disturbing the caret, the value, the
undo history or the input events.

## User Stories

1. As a page author, I want to turn on code highlighting by installing
   a highlighter once, so that every markdown area on the page
   highlights code blocks.
2. As a page author, I want to choose exactly which languages are
   available, so that I control what my users can highlight and what my
   page can download.
3. As a page author, I want each language's grammar fetched only when a
   code block in that language first appears, so that pages without
   code pay nothing for it.
4. As a page author who installs no highlighter, I want the main
   component to include no Prism code at all, so that my bundle does
   not grow.
5. As a page author, I want to register aliases (`js` and `javascript`)
   for the same grammar, so that either fence spelling highlights.
6. As a page author, I want to use any Prism stylesheet, or my own, to
   color the code, so that highlighting matches my site.
7. As a user typing in a markdown area, I want my caret and selection
   to stay where they are when a grammar finishes loading and the code
   block re-colors, so that typing is not interrupted.
8. As a user, I want the grammar arriving to cause no undo step and no
   `input` event, so that undo and change tracking see only my edits.
9. As a user, I want a code block whose language is unknown, unlisted
   or failed to load to keep showing as plain code, so that nothing
   breaks.
10. As a user typing a new code block, I want highlighting to follow
    as I type, including while the closing fence is not written yet.
11. As a page author using server render, I want code blocks to come
    out highlighted when I load their grammars first, so that the first
    paint is already colored.
12. As a page author, I want the form value, `textContent` and
    selection API to see only the value, so that highlighting never
    leaks into submitted text.

## Implementation Decisions

**Highlighter contract (main component).**

- The main entry exports a `Highlighter` type and a registration call,
  `useHighlighter(highlighter | null)`. It installs one highlighter for
  every markdown area on the page and for server render. `null`
  uninstalls it. This replaces the `MarkdownArea.use(...)` sketch from
  the design conversation. A named export avoids augmenting the class
  the microtags builder returns, and it matches the fact that the
  highlighter is global.
- A highlighter has a synchronous `highlight(code, lang)` that returns
  either an HTML string or `null`. `null` means "not available now"
  (unknown language, grammar not loaded yet, load failed). The core
  renders plain escaped text for `null`, exactly as today.
- A highlighter may offer `subscribe(listener)`, which returns an
  unsubscribe function. It calls the listener when a language becomes
  available. The core subscribes when a markdown area connects and
  unsubscribes in the setup cleanup.
- A highlighter must return HTML whose text content equals `code`
  exactly. That keeps [ADR-019](../../docs/adr/ADR-019-textcontent-is-the-value.md)
  true: the host's `textContent` is always the value. The core trusts
  this and does not verify it.
- `lang` is the first whitespace-delimited word of the opening fence's
  info string, as the tokenizer records it on the `fenced-code` token.
  A fence with no info string never calls the highlighter.
- The highlighter sees only the fenced code block's token text, the
  lines between the fences, or up to the end of the value when the
  block is not closed. Markers (the fence lines) render exactly as
  today.
- Live preview rendering takes the installed highlighter into account.
  Both the client re-style path and server render go through the same
  render function, so both highlight the same way. The tokenizer stays
  unchanged and stays free of the highlighter.

**Re-style when a grammar arrives.**

- When a subscribed highlighter reports a new language, each connected
  markdown area re-styles through the existing caret-preserving path
  (`applyPreview`), never by setting `textContent` (see the live
  preview re-styling note in AGENTS.md).
- This re-style changes no value. It pushes no undo history entry,
  dispatches no `input` or `change` event, and leaves validity and the
  form value untouched.
- A re-style is deferred while IME composition is in progress, like
  every other re-style. It must not leave a stuck flag that blocks later
  re-styles (AGENTS.md, list continuation note).

**Prism adapter (`@substrate-system/markdown-area/prism`).**

- It is a new source module built as its own entry. The existing `./*`
  package export already maps it, so no export map change is needed.
- It exports a factory, `prism(languages)`. `languages` maps a fence
  language name to a language loader, `() => Promise<unknown>`. The
  factory returns a `Highlighter` with `subscribe`, plus
  `load(lang):Promise<void>` for loading ahead of time (server render,
  tests, avoiding the first plain paint).
- `highlight(code, lang)`:
  - For a language that is not a key in `languages`, it returns `null`
    and loads nothing.
  - For a key whose grammar is not loaded, it starts the load (at most
    one in flight per loader) and returns `null`.
  - Once loaded, it returns Prism's highlighted HTML for the grammar.
- After a loader resolves, the grammar is looked up in
  `Prism.languages` under the same key. Prism's component files register
  their usual aliases (`js`, `ts`, `html`, ...), so the key is the fence
  name. If the key is missing after the load, the language counts as
  failed.
- Two keys with the same loader function share one load.
- A rejected loader marks that language failed for the life of the
  page. It is not retried, its blocks stay plain, and nothing throws.
  The adapter does not log anything about the failure.
- Subscribers are notified once per language, after it becomes
  available.
- Prism v1 component files are not real modules. They write into a
  global `Prism` and do not load the grammars they depend on. So the
  adapter:
  - imports Prism core statically (only in this entry, never in the
    main one),
  - puts it on `globalThis.Prism` before any loader runs,
  - turns off Prism's automatic page highlighting (manual mode), so it
    never scans the host page.
- Loading a grammar's dependencies is the page author's job, done in
  that language's loader: `ts` imports `clike`, then `javascript`, then
  `typescript`. The README documents this with working loaders for the
  languages the demo uses.

**Packaging.**

- `prismjs` becomes an optional `peerDependency` (`^1.30.0`) and a
  `devDependency`. `@types/prismjs` becomes a `devDependency`.
- The main entry's build output must not contain Prism. The adapter
  entry contains Prism core and no grammars.

**Styling.**

- The library ships no token colors. Prism's token classes (`.token`,
  `.keyword`, ...) are styled by whatever Prism theme the page author
  includes. The existing `.md-fenced-code` rules are unchanged.

**Demo page.**

- The demo installs the Prism adapter with loaders for at least `js`,
  `javascript`, `ts`, `typescript`, `css`, `html` and `json`, and
  includes a stock Prism theme. The ```` ```js ```` block in the
  "Every token" example then shows highlighted.

**Docs.**

- A new ADR records the decision: a pluggable highlighter in the core,
  with Prism as an opt-in adapter entry and grammars loaded on first use.
- The glossary gains **Code highlighting**, **Highlighter** and
  **Language loader**. "Code highlighting" applies only to the token
  text of a fenced code block. It is distinct from the live preview,
  whose entry keeps avoiding "syntax highlighting".
- The README gets a code highlighting section: installing the adapter,
  writing loaders (including dependency order), loading ahead of time
  for server render, and adding a Prism theme.
- AGENTS.md gets a note on the highlighter seam and the global-`Prism`
  requirement.

## Testing Decisions

- Tests exercise only the public API: `useHighlighter`, the `prism()`
  adapter with real Prism grammars, the `<markdown-area>` element and
  `MarkdownArea.render()`. There is no new test suite and no direct
  test of the render function or adapter internals.
- Good tests check observable behavior: the host's `textContent`
  equals the value, the caret offset is preserved, events and undo
  behave correctly, and the fenced code block's token text gains
  element structure after highlighting. Per the project rules, they
  never assert specific HTML text, Prism class names or CSS.
- **Browser seam (`test/index.ts`)**, prior art in the existing
  fenced-code and live preview tests in that file:
  - With the adapter installed and a ```` ```js ```` block in the
    value, the code block's token text contains no highlight elements
    before the grammar loads and does contain them afterwards.
  - Throughout, `value` and `textContent` are equal to the original
    value.
  - When the grammar arrives while the area is focused, the caret
    offset (`selectionStart` / `selectionEnd`) is unchanged.
  - The grammar arriving fires no `input` event, and a following undo
    does not undo anything the user did not do.
  - An unlisted language and a rejecting loader both leave the block
    plain and throw nothing.
  - Typing into a highlighted block keeps it highlighted and keeps the
    value exact.
  - Each test controls load timing with a loader that wraps the real
    Prism import behind a promise the test resolves. Each test
    uninstalls the highlighter (`useHighlighter(null)`) before ending,
    because the document and the highlighter are shared. It also
    follows the unique-`id`, `waitFor('#id')` and `el.remove()` rules.
    Waits stay short to fit the tapout time budget.
- **Server render seam (`test/ssr.ts`)**, prior art in the existing
  `render with ...` tests:
  - After `await highlighter.load('js')`, `MarkdownArea.render()` of a
    value with a ```` ```js ```` block produces highlight elements
    inside the code block, and the markup's text equals the value.
  - Without loading first, the same render produces the code block
    plain.
  - With no highlighter installed, the output is unchanged from today.
- The bundled Node suite must handle the Prism grammar files' global
  `Prism` (the adapter provides it). Paths must not come from
  `import.meta.url` (AGENTS.md, Node suites note).

## Out of Scope

- Highlighting inline code spans (`` `code` ``).
- A different highlighter per markdown area. The highlighter is global.
- Resolving Prism grammar dependencies automatically, or shipping a
  ready-made language map.
- Prism plugins (line numbers, copy button, ...) and Prism v2.
- Token colors or a theme shipped by this library.
- Highlighters other than Prism, beyond the contract making them
  possible.
- Re-highlighting cost tuning (incremental or per-block caching). The
  whole value is re-rendered per re-style as today.

## Further Notes

- The `md-fenced-code` span and its markers stay the semver-covered
  styling API. Prism's `.token` classes appear only inside the token
  text, and only when the page author installs the adapter.
- `prismjs` 1.30.0 is the current release, and the Prism v1 line is in
  maintenance. The highlighter contract is what keeps a later switch
  (Prism v2, Shiki, ...) away from the core.
