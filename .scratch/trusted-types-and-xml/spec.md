# Spec: edit under Trusted Types and in XML documents

**Status:** ready-for-agent

Written from the `md-input` repo on 2026-12-23, as a prerequisite of
`~/code/markdown-input/.scratch/md-input-rewrite/spec.md`. The
mechanism below is a recommendation. It was not discussed with the
maintainer, which is why this is not marked ready. Nothing here was
run against this repo: the sinks were found by reading `src/` on
`wip`.

## Problem Statement

The markdown area builds its live preview from markup strings. The
patcher parses them in a `<template>` by assigning `innerHTML`
(`parseMarkup` in `src/patch.ts`).

On a page that enforces Trusted Types
(`Content-Security-Policy: require-trusted-types-for 'script'`) that
assignment is blocked, so the preview cannot be written or updated.

In an XML document the assignment is parsed as XML. The preview ends
lines with `<br>` (ADR-026), which is not well-formed XML, so the
parse throws. In an XML document that is not XHTML,
`createElement('template')` does not give a template element and
`createElement('br')` (`src/selection.ts`) gives an element that is
not a line break.

An empty host is also filled by microtags, which has the same two
problems. That half is covered by
`~/code/microtags/.scratch/trusted-types-and-xml/spec.md`, and this
spec depends on it.

## Solution

A page author does nothing new. The markdown area renders, hydrates,
edits and formats on a page that enforces Trusted Types, on a page
served as `application/xhtml+xml`, and after being moved into an XML
document, with the same value and the same preview nodes as on an
ordinary HTML page.

A page whose policy also restricts policy names
(`trusted-types <names>`) adds two documented names: `microtags` and
`markdown-area`.

## User Stories

1. As a page author with `require-trusted-types-for 'script'`, I want
   the markdown area to render and stay editable, so that I do not
   have to add a default policy for it.
2. As a page author who lists allowed policy names, I want the names
   documented, so that I know what to allow.
3. As a page author on an XHTML page, I want the markdown area to
   work as on an HTML page, so that the document type does not matter.
4. As a page author who moves an element between documents, I want a
   move into an XML document to keep the value and throw nothing, so
   that adoption is safe.
5. As a writer, I want typing, undo and the format commands to behave
   the same in all of these, so that I never notice the difference.

## Implementation Decisions

- `parseMarkup` stays the only place that turns a markup string into
  nodes. It parses with the HTML parser whatever the host's document
  is: the `<template>` is made in an inert HTML document
  (`document.implementation.createHTMLDocument`), and the parsed
  nodes are adopted into the host's document when they are patched
  in. The U+0000 stand-in logic in that function is unchanged.
- Trusted Types: where `trustedTypes` exists, the element creates a
  policy named `markdown-area` once, on first use, whose `createHTML`
  returns its input, and `parseMarkup` passes its string through it.
  The markup is the element's own render output, already escaped
  (ADR-027), so the policy is a pass-through on purpose. Where
  `trustedTypes` does not exist, nothing changes.
- If creating the policy throws because the page does not allow the
  name, the render must still not lose text (ADR-027): the host keeps
  its plain text and stays editable, and the error names the policy.
- Elements the element creates itself (the line-end `<br>`) are
  created in the HTML namespace explicitly, so they are real HTML
  elements in any document.
- `document.execCommand` (ADR-025) is checked under Trusted Types and
  in an XML document. If an edit path inserts HTML there, it goes
  through the same policy or is replaced by a text insertion.
- Any comparison that assumes upper-case tag names uses `localName`.
  None was found in `src/` by search, so this is a check, not a known
  change.
- Server rendering is not touched.
- A new ADR records the policy name and the inert-document parse. The
  README gets a "Content Security Policy" section with both policy
  names, and a line under Browser support for XHTML pages.

## Testing Decisions

- Tests check what a page or a user can observe: `value`,
  `defaultValue`, the selection, `FormData`, events, that no
  `securitypolicyviolation` event fires and no error is thrown. No
  test checks markup strings or CSS.
- Browser seam, the tapout suite: a fixture page that enforces
  Trusted Types (by `<meta http-equiv>` or by `tapout --html`), with
  and without a `trusted-types` directive that lists both names.
  Cases: an empty host, a host with default text, a fallback
  textarea, server-rendered markup that hydrates, typing, each format
  command, undo.
- The same cases in a fixture served as `application/xhtml+xml`. This
  needs a server that sets the content type; `tapout` serves HTML
  today, so either it gains a way to serve one fixture with another
  type, or these cases run under the Playwright harness named below.
- A case that moves a rendered, edited element into a document made
  with `document.implementation.createDocument` and back, and checks
  the value and that typing still works.
- The Hegel browser suite gets one property: for any default value,
  the element under Trusted Types has the same `value` and the same
  preview text as a twin on a plain page.
- Prior art, with repro scripts that serve the headers and content
  types: `~/code/markdown-input/.scratch/faults/renders-under-trusted-types.md`,
  `wild-dom-xhtml-page.md` and `wild-dom-xml-adoption.md` in the same
  directory, and the server in
  `~/code/markdown-input/test/chaos/harness/server.ts`. In this repo:
  `test/_early-default-host.ts` for a host present before the import,
  and `test/hydrate.ts` for node identity after upgrade.

## Out of Scope

- The microtags host fill, which has its own spec.
- Sanitizing anything. The value is text and is escaped already.
- A strict `style-src`. No inline style or `<style>` write was found
  in `src/`.
- The Prism adapter's own markup, unless it turns out to reach a sink
  other than `parseMarkup`.

## Further Notes

- The alternative to a named policy is to build the preview spans
  with DOM calls and never parse a string. That removes the policy,
  and it would also remove the U+0000 stand-in, but it replaces the
  string renderer that the server render and the patcher use.
- A second finding from the same work, not part of this spec: how the
  element behaves when it is defined before the parser has delivered
  its content (an `async` script, a script in the `<head>`) was not
  measured. `md-input` uses a bare markdown area as its oracle for
  that case, so a loss here becomes a loss there.

## Comments

### 2026-12-23: marked ready, and checked against the repo

The maintainer approved the mechanism and the ticket breakdown, so this
is `ready-for-agent`. Before the tickets were written the spec was run
against the repo (probes on fixture pages, and a prototype of the fix).
Where the text above and the tickets in `issues/` differ, the tickets
are right. The differences:

- **No dependency on the microtags spec.** microtags fills a host by
  `innerHTML` only when the host's constructor has `renderParts`, and
  `src/render-statics.ts` gives hosts a constructor without it. Under
  Trusted Types the only blocked sink is `parseMarkup`. A page lists
  one policy name, `markdown-area`, not two.
- **No new server or tapout option.** tapout has no `--html`. A
  fixture page is an iframe from a Blob URL: HTML with a `<meta>`
  policy, or type `application/xhtml+xml`. Both were verified.
- **An XHTML page already works for ordinary values.** It fails for a
  value with a character XML forbids (a control character, U+0000),
  where the `value` setter throws. The line end `<br>` is made with
  `createElement`, not from markup, so it is not what breaks the parse
  there; it is wrong only in an XML document that is not XHTML.
- **A refused policy is tested with a stand-in.** The browser logs its
  own console error for a real refusal, which fails a tapout run, so
  the test replaces `trustedTypes.createPolicy` on an enforcing page.
- **After a refusal the sink is never tried again**, not even with a
  plain string: the host shows plain text.
- **A highlighter's HTML passes through the same policy.** It reached
  the same sink before; the ADR and the README say so.
