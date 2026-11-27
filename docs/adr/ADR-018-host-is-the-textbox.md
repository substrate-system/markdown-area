# ADR-018: The host is the textbox

**Date:** 2026-11-24

## Context

The editing surface is a `plaintext-only` contenteditable
([ADR-012](ADR-012-plaintext-only-contenteditable.md)). Either the host
can be that element, or an inner element can, with the host
forwarding focus and accessibility relationships to it.

An inner textbox needs focus forwarding, and label and `aria-*`
relationships copied from the host. In light DOM with no
`delegatesFocus`, that copying is manual and drifts.

## Decision

`<markdown-area>` itself is the contenteditable element. Its role
comes from `ElementInternals` (`role = 'textbox'`,
`ariaMultiline = 'true'`), and the live preview spans are its
children.

## Consequences

`<label for>`, author-written `aria-*` attributes, `el.focus()`,
`:focus` and `:focus-visible` all apply to the element the author
wrote, with no forwarding code.

The host's children are the live preview, so nothing else can be
rendered inside the host: no toolbar, no counter. Anything like that
lives outside the element.

`disabled` and `readonly` switch the host's own `contenteditable`
off.
