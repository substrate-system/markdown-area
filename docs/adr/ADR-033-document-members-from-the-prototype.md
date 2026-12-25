# ADR-033: Read the members of a document from the prototype

**Date:** 2026-12-25

Builds on [ADR-025](ADR-025-wrap-exec-command.md) and
[ADR-032](ADR-032-trusted-types-policy-and-inert-parse.md).

## Context

HTML lets an element shadow a member of `document`. With
`<img name="createRange">` on the page, `document.createRange` is that
image, not the method. A `name` does this on an `img`, `form`, `embed`,
`object` or `iframe` (an `iframe` gives its window, not the element),
and an `id` does it on an `object`. An `img` with only an `id` shadows
nothing.

A page author who picks such a name, or whose content system lets users
pick one, broke the markdown area. At 0.0.6 the effect depended on the
member (measured in Chromium):

- **`createRange`, `createTreeWalker`, `createElementNS`,
  `implementation`, `addEventListener`:** setup threw. The host showed
  its text, but was not editable and had no members such as `format`.
- **`getSelection`:** setup finished for a host whose default value has
  no preview markup. Then the `value` setter, `format()`, the selection
  members and typing all threw. With a default value such as
  `one **two**`, setup threw as well.
- **`defaultView`, `activeElement`:** nothing threw, but script edits
  were no longer routed
  ([ADR-025](ADR-025-wrap-exec-command.md)). A three-line
  `execCommand('insertText')` fired five `input` events, not one.
- **`removeEventListener`:** nothing until the host was removed.
  Teardown then reported an error.

`window` had a second fault of the same kind. A named element never
shadows a built-in of `window`, but an element with an `id` fills a name
that the browser does not have. In a browser without Trusted Types,
`<div id="trustedTypes">` was taken for the policy factory. It has no
`createPolicy` to call, and that was read as a page refusing the policy
([ADR-032](ADR-032-trusted-types-policy-and-inert-parse.md)): the hosts
lost the live preview, and the page got an error about a
Content-Security-Policy it did not have.

## Decision

Every member of a document that `src/` reads is taken from the
prototype, and none is left as it is. The members that fail silently
are the worst to leave, as nothing reports them.

- **One module holds the reads.** `src/document-members.ts` has one
  small function per member, such as `newRange(doc)` and `viewOf(doc)`.
  Other modules call those functions, never a member on a document
  object. A method is called on the document from
  `Document.prototype` or `EventTarget.prototype`; an attribute is read
  with the getter from `Document.prototype`.
- **The prototype is looked up in each call**, never when the module
  loads. Node loads every `src/*.ts` module, and has no `Document`. A
  lookup at call time also keeps in force a patch that a page makes to
  the prototype later.
- **The prototype of the module's own realm serves every document.** A
  platform method accepts a document of another realm, so this covers a
  host moved into a same-origin iframe. It also covers an XML document,
  whose prototype inherits from `Document.prototype`.
- **`isFocused()` in `src/script-edit.ts` reads a shadow root
  directly.** It goes up through the roots around a host, and only the
  document goes through the `activeElement` getter, which throws for
  anything else. Nothing shadows a member of a shadow root.
- **The inert document in `parseMarkup()` keeps its own member calls.**
  Nothing is ever in its tree, as parsed markup stays in a template's
  content. Only the `implementation` that makes it is read from the
  page's document, so only that goes through the module.
- **`isShadowRoot()` and `execCommand` did not change.**
  `isShadowRoot()` compares `nodeType` with the number 11, which an
  element or a window that shadows it never equals. The wrapper of
  ADR-025 already takes `execCommand` from the prototype.
- **`trustedTypes` counts only if its `createPolicy` is a function.**
  Otherwise `markupPolicy()` in `src/patch.ts` treats it as absent, and
  markup is parsed with no policy. A `createPolicy` that throws is still
  a refusal, handled as ADR-032 says.

## Consequences

- A page author does nothing. No public API changed.
- A new read of a document needs a function in
  `src/document-members.ts`. No lint rule enforces that. The guard is a
  fixture page in `test/pages.ts` that shadows every member of
  `document` at once, so it also covers a member that `src/` starts to
  use later, with no list of names to keep. It does not reach
  `createTextNode`, which only a page that refused the Trusted Types
  policy calls, so that member has a case of its own.
- XHTML pages were not probed. Whether an XML document exposes named
  elements at all was not checked, and the cases cover HTML pages only.
- These were left out of scope:
  - The same fault in microtags' `parse()`, which calls
    `document.importNode`. A markdown area on its own is not affected.
  - A form control that shadows a member of its form. By reading,
    `<input name="requestSubmit">` breaks the Ctrl+Enter submit.
  - A page that replaces the prototypes themselves.
  - Highlighter output that holds a named element.
  - An `id` that fills any other global the browser lacks.
