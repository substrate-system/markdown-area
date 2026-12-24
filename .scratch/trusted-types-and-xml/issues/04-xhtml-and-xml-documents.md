# 04: Edit on XHTML pages and in XML documents

**What to build:** the markdown area keeps its value and its live
preview on a page served as `application/xhtml+xml`, and when it is
moved into an XML document (one made with
`document.implementation.createDocument`) and back, with the same value
and the same preview nodes as on an HTML page, and it throws nothing.

**Blocked by:** 03 (shares `parseMarkup` and the suite file)

**Touches:** `src/patch.ts` (`parseMarkup`, `patchHost`),
`src/selection.ts` (`keepLineEnd`), `test/pages.ts` (`PAGES`)

**Status:** done

Where this file and `spec.md` differ, this file is right. The spec was
written without running anything; this file was written after probes
and a prototype run against the repo.

## What happens today (measured)

`parseMarkup` in `src/patch.ts` makes its `<template>` with
`doc.createElement('template')`, where `doc` is the host's document,
and assigns markup to its `innerHTML`.

- **XHTML page.** The assignment is parsed as XML. The element's own
  markup is well-formed, so an XHTML page already works for ordinary
  values: default text, a fallback textarea, typing, format commands
  and undo all match an HTML page. It fails for text that XML forbids.
  Writing `host.value = 'a\u0001b **c**'` or `'a\0b **c**'` throws
  `SyntaxError: The provided markup is invalid XML` out of the `value`
  setter.
- **XML document.** `createElement('template')` there gives an element
  that is not a template, with no `content`. A host moved in keeps its
  value while nothing renders, but `host.value = 'x'` there throws
  `TypeError: Cannot read properties of undefined (reading
  'textContent')` and the write is lost. A host whose first connect is
  in an XML document fails setup: it is not editable and shows no
  text.
- **Line end.** `keepLineEnd` in `src/selection.ts` makes the line end
  with `host.ownerDocument.createElement('br')`. In an XML document
  that is an element named `br` with no namespace, not an HTML line
  break. `lineEnd()` accepts it by its `localName`, so it stays when
  the host moves to a page. There it breaks typing: with the value
  `'a\n'` and the caret at the end, typing `b` gives `'ab\n'` where a
  real line end gives `'a\nb'`, and Enter at the end of `'a'` gives
  `'a\n\n'` where it should give `'a\n'`.

## The decision

- `parseMarkup` stays the only place that turns a markup string into
  nodes, and it always uses the HTML parser. Its `<template>` is made
  in one inert HTML document that the module keeps:
  `document.implementation.createHTMLDocument('')`, made on first use
  from the module's own `document`. It no longer takes the host's
  document: drop that parameter and update the two calls in
  `patchHost`. `range.insertNode(parsed.content)` in `patchHost`
  already adopts the parsed nodes into the host's document.
- Use the module's own `document` for it, not the host's. The policy
  from ticket 02 belongs to the module's realm, and Chromium enforces
  Trusted Types on an inert document made from an enforcing page
  (measured), so the assignments still go through `trusted()`.
- The tree walker in the U+0000 stand-in path is made with the same
  inert document. The stand-in logic itself does not change.
- `keepLineEnd` makes its `<br>` in the HTML namespace explicitly:
  `createElementNS('http://www.w3.org/1999/xhtml', 'br')`. `lineEnd()`
  does not change.
- `src/patch.ts` is loaded in Node by `npm run test:dist`: make the
  inert document inside the function, never at module load.

From the prototype that was run (every case below passed with it):

```ts
// One for the page: the HTML parser, whatever document a host is in.
let inert:Document|undefined

function parseMarkup (markup:string):HTMLTemplateElement {
    inert ??= document.implementation.createHTMLDocument('')
    const template = inert.createElement('template')
    template.innerHTML = trusted(markup)
    // ... the U+0000 stand-in path as before, with `inert` for the
    // tree walker
}
```

Checked and needing no change: nothing in `src/` compares `tagName` or
`nodeName` (they are lower case in an XML document); `src/` tells nodes
apart with `localName` and `nodeType`. `src/` never calls
`execCommand('insertHTML')`, and `insertText` works on an XHTML page.
An XML document made with `createDocument` has no window, so it has no
selection and runs no commands: nothing can be typed there, and no
test tries.

## What tickets 02 and 03 left in `test/pages.ts`

- `ENFORCE`: `"require-trusted-types-for 'script'"`.
- `PAGES`: the kinds of page every general case runs on, each a
  `PageOptions` with a `name`. It has `Trusted Types` and
  `Trusted Types, names listed`.
- `onEveryPage(what, body, run)`: for each entry of `PAGES`, a test
  named `<name>: <what>` that opens the page with `body`, opens a twin
  with `{ body }` alone (a plain HTML page), calls
  `run(t, page, twin)`, asserts that the page reported no error and no
  violation, and closes both.
- Cases registered with it: default text, script value writes, U+0000,
  three hosts, the start states (empty, fallback textarea,
  server-rendered), typing, a page's script edit, undo, and all ten
  format commands.

If these names are not there, read `test/pages.ts` to see how the
Trusted Types cases are registered for each kind of page, and follow
that.

## The cases

Write the inert-parse and line-end cases first; they fail on today's
code (a `SyntaxError` out of the `value` setter, a `TypeError`, and
`'ab\n'` where `'a\nb'` is right).

- **Every case on an XHTML page.** Add two entries to `PAGES`:
  `{ name:'XHTML', type:'xhtml' }` and
  `{ name:'XHTML with Trusted Types', type:'xhtml', csp:ENFORCE }`.
  Every case registered with `onEveryPage` then also runs on a page
  served as `application/xhtml+xml`, beside its twin on a plain HTML
  page. In the prototype they all passed on both new kinds of page. If
  a case fails on an XHTML page, that is a defect: find its cause in
  `src/` and fix it there. Do not skip the case for that kind of page.
- **A host first connected in an XML document.** On a plain fixture
  page: make a host with `page.doc.createElement('markdown-area')`,
  set its `value` before connecting it, append it to the root of an
  XML document made with
  `page.doc.implementation.createDocument(null, 'root')`, wait a
  frame, append it to `page.doc.body`, wait a frame, then edit. The
  twin gets the same value and goes straight into `page.doc.body`.
- **Into an XML document and back.** A host with the default text
  `moved **bold**`; focus, the caret at 5, a task,
  `typeText(page, '!')`; a frame; append the host to the root of
  `page.doc.implementation.createDocument(null, 'root')`; a frame;
  append it back to `page.doc.body`; a frame. The twin has the same
  default text and the same typing and never leaves the page.

A host goes into an XML document with
`xml.documentElement.appendChild(host)`. Moving a host in one
`appendChild` keeps its setup (microtags tears down a microtask after a
removal, and a move re-inserts in the same task).

## The pages suite (made by ticket 01)

`npm run test:pages` bundles the element (`src/index.ts`, an IIFE) into
the string `ELEMENT_BUNDLE` and runs `test/pages.ts` in tapout. Tests
open a **fixture page**, an iframe from a Blob URL in which the element
runs in its own realm, with `openPage` from `test/_fixture-page.ts`:

- `openPage({ type, csp, body, before })`: `type` is `'html'` (the
  default) or `'xhtml'`, a real `application/xhtml+xml` document;
  `csp` is a Content-Security-Policy set by a `<meta>`; `body` is HTML
  markup (serialized as XML for an XHTML page), parsed before the
  element is defined; `before` is script source that runs first.
- It resolves to a `FixturePage`: `win`, `doc`, `errors` (messages of
  the page's uncaught errors, each cancelled so it does not fail the
  run), `violations`, `host(id)`, `parsed(id)`, `close()`.
- `typeText(page, text)` types into the focused host as a keystroke
  would. `page.doc.execCommand(...)` is a page's script edit.
- `undo(host)` dispatches the `historyUndo` `beforeinput` event.
- `sameAsTwin(t, host, twin, what)` asserts the two hosts have the
  same `value` and the same preview nodes. It compares by `localName`,
  so it works between an XHTML page and an HTML one.
- `nextFrame()` (a pending re-style has run), `nextTask()`.

Rules there:

- A fixture page's nodes belong to another realm: compare `localName`
  and `nodeType`, never `instanceof`. On an XHTML page `tagName` is
  lower case.
- Never use an HTML sink (`innerHTML`, `outerHTML`,
  `insertAdjacentHTML`) on a fixture page's nodes. Use `createElement`
  and `textContent`, or put markup in `body`.
- Text XML forbids (control characters, U+0000) cannot be in `body`
  on an XHTML page. Set such a value by script.
- After `setSelectionRange()` wait `nextTask()` before `typeText()`.
  Focus a host before typing. Wait a task between two `undo()` calls.
- Each test closes its pages in a `finally`.

## Commands and house rules

- `npm run test:pages`: this suite alone. `npm run test:browser`: the
  main browser suite; it has iframe and adoption tests that exercise
  `parseMarkup` and `keepLineEnd`. `npm run test:types` and
  `npm run lint` must stay clean. `npm test` is the gate.
- Browser suites share port 8123 and `scripts/tapout.mjs` waits for it;
  never kill another run that holds the port. Stop every process you
  start.
- Tests check what a page can observe (`value`, the selection,
  `FormData`, events, errors). No test asserts specific HTML text or
  CSS.
- TypeScript: no space between a colon and its type, no line over 80
  columns, ternaries with `?` and `:` at the ends of lines. No em
  dashes and no arrow characters in comments or docs: write `--` and
  `->`. No emojis.

## Acceptance criteria

- [x] On an XHTML page (`openPage({ type:'xhtml', ... })`),
  `host.value = 'a\u0001b **c**'` does not throw, reads back
  unchanged, and after a frame the host passes `sameAsTwin` against a
  host on an HTML page given the same write; the same holds for
  `'a\0b **c**'`
- [x] A host on a plain page, moved into an XML document, takes
  `host.value = 'set in xml *x*'` there without throwing, and the
  value reads back; moved back to the page's `body` it has that value,
  and after a frame passes `sameAsTwin` against a twin that was given
  the same value and never left its page
- [x] A host first connected in an XML document with the value `'a\n'`
  keeps that value there and is editable (`contenteditable` is set)
- [x] Moved to the page, with the caret at the end,
  `typeText(page, 'b')` gives that host the `value` `'a\nb'`, as on
  the twin; a second such host with the value `'a'`, moved to the
  page, the caret at the end and a line break typed
  (`typeText(page, '\n')`), has the same `value` as its twin after the
  same typing; after a frame each passes `sameAsTwin`
- [x] Every `onEveryPage` case runs and passes on a page whose
  `doc.contentType` is `application/xhtml+xml`, and on an XHTML page
  that enforces Trusted Types, with no violation
- [x] On both, a server-rendered host keeps every node of
  `page.parsed(id)` and gives its value in the page's `FormData`, and
  a host with a fallback textarea has the textarea's text as its
  `value`
- [x] Round trip: inside the XML document the edited host's `value` is
  `'moved! **bold**'`; back on the page its `value` is the same, and
  it passes `sameAsTwin` against its twin
- [x] After the round trip typing still works: with the caret at the
  end, `typeText(page, '?')` appends to the `value`, with one `input`
  event, and after a frame the host passes `sameAsTwin` against its
  twin given the same typing; `undo(host)` then takes that typing
  back, on the host as on the twin; `format('bold')` over a selection
  gives the same `value` as on the twin
- [x] The pages report no error, `npm run test:browser` and
  `npm run test:dist` still pass, and the pages suite still finishes
  inside tapout's 60 second timeout
