# ADR-032: A Trusted Types policy, and markup parsed in an inert HTML document

**Date:** 2026-12-23

## Context

The live preview is built from markup strings, which `parseMarkup` in
`src/patch.ts` turned into nodes by assigning `innerHTML` to a
`<template>` made in the host's document
([ADR-023](ADR-023-patch-changed-blocks.md)). That failed on three
kinds of page:

- **A page that enforces Trusted Types**
  (`require-trusted-types-for 'script'`) blocks the assignment, so the
  live preview could not be written.
- **An XHTML page** parses `innerHTML` as XML. A value with a character
  XML forbids (a control character, U+0000) made the `value` setter
  throw.
- **An XML document that is not XHTML** makes elements with no
  namespace. Its `createElement('template')` gives an element with no
  `content`, so a `value` write threw, and setup failed for a host first
  connected there. Its `createElement('br')` gives an element that is
  not a line break. With that as the line end
  ([ADR-026](ADR-026-line-end-br.md)), typing on the last line after a
  final newline put the text before the newline.

## Decision

`parseMarkup` stays the only place in `src/` that turns a markup string
into nodes, and so the only HTML sink.

- **One policy, named `markdown-area`.** Where the page has
  `trustedTypes`, the element creates the policy once, the first time it
  is needed to render, and passes every markup string through it. Where
  there is no `trustedTypes`, nothing changes.
- **The policy returns its input unchanged.** The markup is the
  element's own render of the value, which is text and is escaped
  ([ADR-027](ADR-027-render-never-throws-or-loses-text.md)), so there is nothing
  to remove. The policy is not a sanitizer.
- **No `microtags` policy is needed.** microtags fills a host by
  `innerHTML` only when the host's constructor has `renderParts`, and
  `src/render-statics.ts` gives hosts a constructor without it
  ([ADR-010](ADR-010-client-render.md),
  [ADR-031](ADR-031-server-client-hydrate-builds.md)).
- **A page that refuses the policy gets plain text.** When
  `createPolicy` throws, each host shows its text with no live preview.
  It stays editable, and its value, form value, typing, format commands
  and undo all work. The element reports one error for the page, which
  names the policy and the `trusted-types` directive. It never tries the
  sink again, not even with a plain string, so it causes no further
  violation.
- **Markup is parsed in an inert HTML document.** The `<template>` is
  made in one document that the module keeps, from
  `document.implementation.createHTMLDocument('')`, so the HTML parser
  reads the markup whatever the host's document is. Inserting the parsed
  nodes adopts them into the host's document.
- **The inert document comes from the module's own `document`**, not the
  host's. The policy belongs to the module's realm, and Chromium
  enforces Trusted Types on an inert document made from an enforcing
  page, so the document and the policy must match.
- **The line end `<br>` is created in the HTML namespace**, so it is a
  line break in any document.

## Consequences

- A page that only has `require-trusted-types-for 'script'` does nothing
  new. A page that also restricts policy names adds one:
  `trusted-types markdown-area`.
- The HTML an installed highlighter returns
  ([ADR-021](ADR-021-pluggable-code-highlighter.md)) goes through the
  same policy unchanged, as it went into the same sink before. A page
  vouches for the highlighter it installs.
- Script edits need no policy: `execCommand('insertText')` is not a
  Trusted Types sink, and `src/` never calls `insertHTML`.
- A markdown area works on a page served as `application/xhtml+xml`, and
  can move into an XML document and back.
- An XML document made with `createDocument` has no window, so it has no
  selection and no commands. The value can be read and written there,
  but nothing can be typed until the host is back on a page.
- The alternative was to build the preview spans with DOM calls and
  never parse a string. That needs no policy, and no stand-in for the
  U+0000 that the HTML parser drops. It was not taken because it
  replaces the string renderer that the server render and the patcher
  share.
