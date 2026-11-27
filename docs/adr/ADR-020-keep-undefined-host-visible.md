# ADR-020: Keep the undefined host visible

**Date:** 2026-11-27

Partly supersedes [ADR-006](ADR-006-fouce-mitigation.md) (the
component-level layer only).

## Context

ADR-006 ships a component-level rule that hides each custom element
until it is defined:

```css
markdown-area:not(:defined) {
    display: none;
}
```

[ADR-017](ADR-017-default-value-from-children.md) lets a page put a
fallback `<textarea>` inside `<markdown-area>`, so the form still works
when the component script never loads. The script can fail to load
with JavaScript enabled: a network error, a blocked request, a
syntax error in an old browser. In that case `<noscript>` does not
apply, and the `:not(:defined)` rule hides the fallback textarea
forever, leaving the form with a field the user cannot see or edit.

## Decision

`src/index.css` does not hide `markdown-area` before it is defined.
Before upgrade the page shows whatever the host contains: the fallback
textarea, the plain default text, or server-rendered preview spans,
which the stylesheet already styles because its rules match by class
under `markdown-area`.

The page-level layer from ADR-006 is unchanged and still recommended
in the README for pages with several components. Its two-second
timeout bounds how long a failed script can hide the fallback.

## Consequences

A form with a fallback textarea stays usable when the script fails to
load, not only when JavaScript is disabled.

Pages that use the fallback textarea briefly show a native textarea
before upgrade, then the styled element in its place. Pages that want
to avoid that flash use the page-level layer, at the cost of up to two
seconds of hidden page when the script fails.

Server-rendered markup appears styled immediately, so for that case
there is no flash to hide.
