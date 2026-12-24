# 06: Document the policy and the document types

**What to build:** a page author can read in the README what to put in
a Content Security Policy and what happens when the policy name is not
allowed, and that XHTML pages and XML documents work. A new ADR records
the decision, and `AGENTS.md` tells later agents about the fixture
pages suite, the policy and the parse. This ticket changes no code and
adds no test: this repo does not test documentation. It is done when
each file says what its criteria list and `npm test` still passes.

**Blocked by:** 03, 04

**Touches:** `docs/adr/ADR-032-trusted-types-policy-and-inert-parse.md`
(new), `docs/adr/INDEX.md`, `README.md`, `AGENTS.md`

**Status:** done

Where this file and `spec.md` differ, this file is right. The spec was
written before anything was run; the facts below were measured, and
are what the code does now. Before writing, read `parseMarkup`,
`markupPolicy` and `markupAllowed` in `src/patch.ts`, `showPlain` and
`applyPreview` in `src/element.ts`, and `keepLineEnd` in
`src/selection.ts`, and describe what is there. If the code differs
from a statement below, the code is right.

## The facts to document

Trusted Types:

- `parseMarkup` in `src/patch.ts` is the only place in `src/` that
  turns a markup string into nodes, and the only HTML sink.
- Where the page has `trustedTypes`, the element creates one policy
  named `markdown-area`, the first time markup is parsed, and passes
  every markup string through it. Where there is no `trustedTypes`,
  nothing changes.
- The policy returns its input unchanged, on purpose. The markup is
  the element's own render of the value, which is text and is escaped
  (ADR-027). It is not a sanitizer.
- One caveat belongs in the record: the HTML an installed highlighter
  returns (ADR-021) goes through the same policy unchanged, as it went
  into the same sink before. A page vouches for the highlighter it
  installs.
- A page that only has `require-trusted-types-for 'script'` needs to
  do nothing. A page that also restricts policy names adds one name:
  `trusted-types markdown-area`.
- The spec expected a second name, `microtags`. It is not needed:
  microtags fills a host by `innerHTML` only when the host's
  constructor has `renderParts`, and `src/render-statics.ts` gives
  hosts a constructor without it (ADR-010, ADR-031).
- When the page refuses the policy name, `createPolicy` throws. The
  element then shows each host's text plain, as one Text node with no
  live preview; the host stays editable and its value, form value,
  typing, format commands and undo all work. One error is reported for
  the page (`reportError`), naming the policy and the `trusted-types`
  directive. The element does not try the sink again, not even with a
  plain string, so there is no further violation.
- `execCommand('insertText')` is not a Trusted Types sink, and `src/`
  never calls `insertHTML`.

XHTML pages and XML documents:

- `parseMarkup` makes its `<template>` in one inert HTML document that
  the module keeps (`document.implementation.createHTMLDocument('')`),
  so markup is always parsed by the HTML parser. `patchHost` inserts
  the parsed nodes with `range.insertNode`, which adopts them into the
  host's document.
- Why it was needed: in an XML document `innerHTML` is parsed as XML.
  On an XHTML page that made a value with a character XML forbids (a
  control character, U+0000) throw out of the `value` setter. In an
  XML document that is not XHTML, `createElement('template')` gives an
  element with no `content`, so a `value` write threw and a first
  connect failed setup.
- The inert document comes from the module's own `document`, not the
  host's: the policy belongs to the module's realm, and Chromium
  enforces Trusted Types on an inert document made from an enforcing
  page.
- The line end `<br>` (ADR-026) is created in the HTML namespace
  explicitly. A `br` made by an XML document's `createElement` has no
  namespace and is not a line break: with it, typing on the last line
  after a final newline put the text before the newline.
- An XML document made with `createDocument` has no window: no
  selection and no commands, so nothing can be typed there. The value
  can be read and written there, and the host works again when it is
  moved back to a page.

The alternative that was not taken: build the preview spans with DOM
calls and never parse a string. That needs no policy and no U+0000
stand-in, but it replaces the string renderer that the server render
and the patcher share.

Testing (for `AGENTS.md`):

- `npm run test:pages` (`test/build-pages.mjs`, `test/pages.ts`,
  `test/_fixture-page.ts`) is part of `npm test`. It bundles the
  element as an IIFE into the string `ELEMENT_BUNDLE` (in
  `test/build-pages.mjs`, or in `test/_element-bundle.mjs` once
  ticket 05 has landed) and opens **fixture pages** with
  `openPage`: an iframe from a Blob URL, in which the element runs in
  its own realm. A Blob of type `application/xhtml+xml` is a real
  XHTML page; a `<meta http-equiv="Content-Security-Policy">` in a
  Blob page is enforced. tapout has no option to serve another page,
  and none is needed.
- The browser logs every enforced violation as a console error and
  tapout fails the run on any console error. So a test can never trip
  a policy on purpose, and a test must not use an HTML sink on a
  fixture page's nodes.
- A real refused policy also logs a console error. The refusal is
  tested by replacing `trustedTypes.createPolicy` on an enforcing
  fixture page before the element loads.
- Chromium runs no module scripts in an XML document, which is why
  the element is loaded there as a classic script.
- Typing on a fixture page is the main page's original `execCommand`
  called on the fixture document (`typeText`).
- `test/hegel/pages.ts` holds the Hegel twin property. If it is not
  there yet (ticket 05 can land after this one), leave it out.

## The three documents

**The ADR.** Use the next free number (ADR-032 as this is written).
Follow the layout of `docs/adr/ADR-031-server-client-hydrate-builds.md`:
a title line `# ADR-032: ...`, a `**Date:**` line with the day it is
written, then `## Context`, `## Decision` and `## Consequences`. The
alternative that was not taken goes in Consequences. Link the ADRs it
builds on by relative link, as ADR-031 does: ADR-021 (highlighter),
ADR-023 (patching), ADR-026 (line end), ADR-027 (the render never loses
text). Then add its row to the table in `docs/adr/INDEX.md`, after
ADR-031's, in the same format.

**The README.** Two additions. First, a new
`## Content Security Policy` section, placed directly before the
`## CSS` section, written for a page author: what to do, then what
happens. Second, under `## Browser support`, extend the paragraph that
says the element works in a shadow root, in another document and after
adoption, so that it also covers a page served as
`application/xhtml+xml` and a move into an XML document and back. The
table of contents sits between `<!-- toc -->` and `<!-- tocstop -->`
and is generated: run `npm run toc` after adding the heading, and do
not edit it by hand.

**`AGENTS.md`.** Two sections under `## Development notes`, in the
style of the sections already there: short paragraphs that say what a
later agent must know and must not do, with the file and function
names. One is about the fixture pages suite, the other about the policy
and the parse. Ticket 01 may already have added notes on fixture pages;
bring those up to date instead of adding a second section. Also bring
two existing sections up to date where this feature changed what they
say: "Live preview re-styling" (it describes `parseMarkup`) and "Line
end `<br>`" (the `<br>` is now made in the HTML namespace). Change only
sentences this feature made wrong or incomplete; leave the rest of the
file alone.

## House rules for docs

- No em dashes anywhere: write `--`. No arrow characters: write `->`.
  No emojis.
- Wrap prose at about 72 columns, like the files being edited.
- Use the glossary's words (`docs/GLOSSARY.md`): markdown area, value,
  default value, fallback textarea, live preview, highlighter, setup,
  host.
- Do not write tests for docs, and do not change code in this ticket.
- `npm test` is the gate and must still pass.

## Acceptance criteria

- [x] The ADR's Context says what failed before: the blocked
  `innerHTML` under Trusted Types, the XML parse on an XHTML page, the
  missing template and the non-HTML `br` in an XML document
- [x] Its Decision names the policy `markdown-area`, says it is
  created once on first use, that it passes its input through and why
  that is sound, and that no `microtags` policy name is needed and why
- [x] Its Decision records the inert HTML document parse, why the
  inert document is the module's own, and the HTML-namespace line end
- [x] Its Decision records what happens when the page refuses the
  policy: plain text, editable, one reported error, the sink never
  tried again
- [x] Its Consequences include that a highlighter's HTML passes
  through the same policy, that an XML document has no window to type
  in, and the alternative of building spans with DOM calls, with why
  it was not taken
- [x] `docs/adr/INDEX.md` has the new row
- [x] The README's new section says that a page with
  `require-trusted-types-for 'script'` needs no change, and that a
  page which restricts policy names adds `markdown-area`, with one
  example header: `Content-Security-Policy:
  require-trusted-types-for 'script'; trusted-types markdown-area`
- [x] It says in a sentence or two what the policy is: it passes the
  element's own markup through unchanged, that markup is the escaped
  render of the value, and a highlighter's HTML goes through it too
- [x] It says what happens when the name is not allowed: the text is
  shown without the live preview, editing still works, and an error
  in the console names the policy
- [x] `## Browser support` mentions XHTML pages and XML documents, and
  that typing needs a document with a window
- [x] The README's table of contents lists the new section (from
  `npm run toc`), and nothing else in the README changed
- [x] `AGENTS.md` has a section on the pages suite that names
  `npm run test:pages`, `test/build-pages.mjs`,
  `test/_fixture-page.ts` and `openPage`, says what a fixture page is
  and why the element runs in its realm, and states the rules: no HTML
  sink on a fixture page's nodes, no test that trips a policy (a
  violation is a console error and fails the run), `localName` and
  `nodeType` and never `instanceof`, a refused policy is tested by
  replacing `createPolicy`, typing goes through `typeText`
- [x] `AGENTS.md` has a section on the policy and the parse that says
  `parseMarkup` is the only HTML sink, that both of its assignments go
  through the `markdown-area` policy, that the template lives in the
  module's own inert HTML document, and that `src/patch.ts` must touch
  `trustedTypes` and `document` only inside functions (Node loads it
  in `test:dist`)
- [x] That section says what a new code path must respect: no new HTML
  sink outside `parseMarkup`, elements created with the HTML
  namespace, and `applyPreview` showing plain text through `showPlain`
  when `markupAllowed()` is false
- [x] The two existing `AGENTS.md` sections agree with the code as it
  is now
- [x] No em dash and no arrow character in any added text
