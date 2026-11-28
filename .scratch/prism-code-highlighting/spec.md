# Code highlighting for fenced code blocks, with a Prism adapter

**Status:** ready-for-agent

## Problem Statement

A user writing a fenced code block in a markdown area sees its token
text in a code font, but in one flat color. Code is much harder to read
and check that way than in the editors and Markdown renderers they use
elsewhere, and the language label they typed after the opening fence
changes nothing.

A page author who wants highlighted code has no way to get it. The live
preview renders every part of the value as escaped text, so there is no
place to plug in a highlighter, and server render produces the same flat
markup. Any library they bring would also have to keep the value exact:
the host's `textContent` is the value (ADR-019), so a highlighter that
adds or drops a single character corrupts what the form submits.

Author-facing costs matter too. A page that never shows code should not
download a highlighter, and a page that does should not download
grammars for languages nobody writes.

## Solution

The core gains one pluggable **highlighter** for the page. A page author
installs it with `useHighlighter(highlighter)`, and from then on the
token text of every fenced code block whose opening fence names a
language is rendered from the highlighter's HTML, both in the browser
and in server render. The fences and language label (markers) look the
same as before, and the value, form value and selection API are
unchanged. With no highlighter installed, nothing changes.

The library ships a Prism adapter as a separate, opt-in entry,
`@substrate-system/markdown-area/prism`. The page author passes one
**language loader** per fence name (a function that dynamically imports
that Prism grammar), so a grammar is downloaded only the first time a
block in that language appears. A block shows plain until its grammar
arrives, then re-colors in place without moving the caret, firing
`input`, or adding to undo history. For server render, the author loads
grammars ahead of time so the first paint is already highlighted.

The library ships no token colors. The author adds a Prism theme or
their own styles for Prism's token classes.

## User Stories

1. As a user, I want code in a fenced code block colored by its
   language, so that I can read and check it as I write.
2. As a user, I want a block to re-color by itself once its language
   is available, so that I never have to retype or refresh to see
   highlighting.
3. As a user, I want my caret, selection and undo history untouched
   when a block re-colors, so that highlighting never interrupts or
   corrupts my typing.
4. As a user, I want a block to stay highlighted while I type in it,
   including before I write the closing fence, so that highlighting
   does not flicker on and off.
5. As a user, I want a block in a language the page does not support
   to show plain, as before, so that unsupported code is still readable
   and kept in my value.
6. As a page author, I want to install one highlighter for every
   markdown area on the page with a single call, so that I don't have
   to configure each element.
7. As a page author, I want highlighting to be opt-in and in a separate
   entry, so that pages without code don't pay for a highlighter.
8. As a page author, I want to list the languages I support, each with
   its own loader, so that grammars are downloaded only when a block
   uses them.
9. As a page author, I want aliases such as `js` and `javascript` to
   share one loader and one download, so that writers can use either
   name.
10. As a page author, I want to load languages ahead of time, so that
    server render produces highlighted markup on first paint.
11. As a page author, I want a failed grammar download to leave blocks
    plain without throwing or logging, so that a network error never
    breaks the form.
12. As a page author, I want to style highlighted tokens with a stock
    Prism theme or my own CSS, so that code matches my page.
13. As a page author, I want the submitted form value to be the exact
    text the user typed, with or without highlighting, so that
    highlighting can't corrupt stored data.
14. As a page author using a highlighter other than Prism, I want a
    small documented contract, so that I can write my own adapter.

## Implementation Decisions

- **Highlighter contract.** The core defines and exports a `Highlighter`
  type and a `useHighlighter(highlighter)` function from the main
  entry. `useHighlighter(null)` uninstalls. There is one highlighter per
  page (per process in Node), shared by every markdown area and by
  server render. The type, as settled in planning:

  ```ts
  interface Highlighter {
      highlight(code:string, lang:string):string|null;
      subscribe?(listener:() => void):() => void;
  }
  ```

  `highlight()` returns HTML, or `null` to mean "render this block as
  today". `subscribe` is optional, and tells markdown areas that a
  later `highlight()` call may return something new.
- **Text must survive.** The highlighter must return HTML whose text
  content equals `code` exactly, with every character escaped as
  needed. This keeps ADR-019 true. The core trusts the highlighter and
  does not verify its output.
- **Where highlighting applies.** Only to the token text of a fenced
  code block whose opening fence has an info string: the lines between
  the fences, or up to the end of the value when the block is not
  closed. Fence lines, including the language label, render as markers
  exactly as today. Inline code, indented code and fences without an
  info string never reach the highlighter.
- **Language name.** `lang` is the first whitespace-delimited word of
  the info string. The `marked` lexer records the whole info string on
  the token (`` ```js title=x `` gives `js title=x`), and the tokenizer
  passes it through unchanged. The live preview module takes the first
  word itself. The tokenizer stays unchanged and knows nothing about
  highlighting (ADR-014).
- **One render path.** Highlighting happens in `renderPreview` in the
  live preview module, which already serves both the client re-style
  and server render, so both highlight the same way.
- **Re-style on notification.** Each markdown area subscribes to the
  installed highlighter (when it has `subscribe`) on connect, and
  unsubscribes in the setup cleanup. Installing or uninstalling a
  highlighter while areas are connected moves every connected area to
  the current one. On notification an area re-styles through the
  existing caret-preserving path (`applyPreview`), never by setting
  `textContent`. This re-style changes no value, so it pushes no undo
  history entry, fires no `input` or `change` event, and leaves validity
  and the form value alone. Like every re-style, it waits for IME
  composition to end, and it must not leave a flag set that blocks
  later re-styles.
- **Prism adapter entry.** A new source module, built as its own entry
  and published as `@substrate-system/markdown-area/prism`. The existing
  `./*` export already maps it, so the export map does not change. It
  exports `prism(languages)`, where `languages` maps a fence name to a
  language loader `() => Promise<unknown>`. It returns a `Highlighter`
  with `subscribe`, plus `load(lang):Promise<void>`.
- **Adapter behavior.**
  - A name not in `languages`: `highlight()` returns `null` and loads
    nothing.
  - A listed name whose grammar is not loaded: `highlight()` starts the
    load (at most one load in flight per loader function) and returns
    `null`.
  - A loaded name: `highlight()` returns Prism's HTML for that grammar.
  - After a loader resolves, the grammar is looked up in
    `Prism.languages` under the same name. If it is missing there, the
    language counts as failed.
  - Names that share one loader function share one load.
  - A rejected loader marks that language failed for the life of the
    page. It is not retried, its blocks stay plain, and nothing is
    thrown or logged.
  - Subscribers are notified once per language, after it becomes
    available.
  - `load(lang)` loads ahead of time and resolves once the language is
    available or has failed.
- **Prism's global.** Prism v1 component files write into a global
  `Prism` and do not load their own dependencies. The adapter imports
  Prism core statically (only in the adapter entry), sets
  `globalThis.Prism` before any loader runs, and puts Prism in manual
  mode so it never scans the host page. Loading a grammar's
  dependencies (`clike` before `javascript` before `typescript`) is the
  page author's job, inside the loader.
- **Packaging.** `prismjs` becomes an optional peer dependency
  (`^1.30.0`, marked optional in `peerDependenciesMeta`) and a dev
  dependency, and `@types/prismjs` becomes a dev dependency. The main
  entry's build output contains no Prism. The adapter entry contains
  Prism core and no grammars.
- **Docs.** A new ADR (the next number after ADR-020) records the
  pluggable highlighter in the core, Prism as an opt-in adapter entry,
  and grammars loaded on first use. The glossary gains **Code
  highlighting** (applies only to the token text of a fenced code
  block), **Highlighter** and **Language loader**. The **Live preview**
  entry keeps avoiding "syntax highlighting", since the live preview and
  code highlighting are different things. AGENTS.md gains a note on the
  highlighter seam and the global-`Prism` requirement. The README gains
  a code highlighting section, and the demo page shows highlighting
  working with a stock Prism theme.
- **Amends the original markdown-area spec.** That spec listed fenced
  code blocks with "language label shown, no syntax highlighting". With
  no highlighter installed that still holds; with one installed, the
  token text is highlighted. The existing `.md-fenced-code` styling and
  the span class API are unchanged.

## Testing Decisions

- **What a good test is.** Tests exercise only the public API:
  `useHighlighter`, `prism()`, `load()`, `MarkdownArea.render()`, and a
  `<markdown-area>` element. They assert observable behavior. Examples:
  elements appear inside the code block's token text, the markup's text
  equals the value, the highlighter received specific arguments, a
  loader was called a given number of times, the caret did not move, an
  event did not fire. They never assert specific HTML text, Prism class
  names or CSS. Every test uninstalls with `useHighlighter(null)` before
  it ends, because the highlighter is page-global.
- **Seam 1, server render in Node (primary).** The highlighter contract
  and the Prism adapter are tested through `useHighlighter` +
  `MarkdownArea.render()` in the Node SSR suite. Contract tests use a
  small hand-written fake highlighter that wraps code in an element and
  records its arguments. Adapter tests use real Prism grammars from
  `prismjs/components/`. The bundled Node suite is CJS, so it must not
  derive paths from `import.meta.url`, and it relies on the adapter
  setting the global `Prism`. Prior art: the existing server render
  tests in the SSR suite.
- **Seam 2, the element in the browser.** Re-styling when a grammar
  arrives is tested with real `<markdown-area>` hosts in the browser
  suite. These tests check caret preservation, no `input` event, undo
  untouched, IME deferral, typing in highlighted and unclosed blocks,
  and no re-style after removal. Each test controls load timing with a
  loader that wraps the real Prism import behind a promise the test
  resolves. Prior art: the existing host tests in the browser suite,
  following the AGENTS.md rules (unique `id`, `waitFor('#id')`,
  `el.remove()`, short waits within the tapout budget).
- **Not tested automatically.** The README, the demo page and the
  stylesheet (project rule). That the main build output contains no
  Prism, and the adapter entry contains Prism core and no grammars, is
  checked by hand after `npm run build`.

## Out of Scope

- Token colors or a theme shipped by the library.
- Adapters for other highlighters (Shiki, highlight.js, Prism v2). The
  contract allows them, but only the Prism adapter is built.
- Highlighting inline code, indented code blocks, or fences with no
  info string. Guessing a language from the code is also out.
- Loading a grammar's dependencies automatically, or a built-in table
  of languages or aliases. The page author's loader map is the only
  source.
- A highlighter per element. There is one per page.
- Prism plugins (line numbers, copy buttons, and so on).
- Retrying a failed grammar load.
- Verifying that a highlighter's output preserves the text.

## Further Notes

- **Trust boundary.** Until now, every part of the value was inserted
  as escaped text. A highlighter's output is inserted as HTML, so a
  custom highlighter that fails to escape `<` or `&` lets user-typed
  text become markup, and also breaks the value. Prism encodes its
  input, so the shipped adapter is safe. The README's section on writing
  a custom highlighter should state this requirement plainly.
- **Performance.** Re-styling re-renders the whole value at most once
  per animation frame, so every re-style calls `highlight()` again for
  every block. The existing goal of smooth typing up to about 20KB
  still applies. Caching highlighted output is a possible follow-up
  if profiling shows a need, but not part of this work.
- **Tickets.** This spec is broken down in this directory's `issues/`:
  01 highlighter contract, 02 Prism adapter, 03 re-style on grammar
  arrival, 04 demo and README.
