# ADR-017: Take the default value from children, like `<textarea>`

**Date:** 2026-11-24

Partly supersedes [ADR-003](ADR-003-light-dom.md) (authored children).

## Context

The markdown area should behave like `<textarea>`, whose default
value is its text content. ADR-003 says authored children are not
supported.

A `<textarea>` parses its contents as raw text, so
`` <textarea>`<x />`</textarea> `` keeps `<x />` literally. A custom
element's contents are parsed as HTML, so the same text inside
`<markdown-area>` becomes an `<x>` element before any script runs.

## Decision

The default value comes from the host's children, read once when
setup runs, in this order:

1. If the host has a child `<textarea>` (the fallback textarea), the
   default value is that textarea's `defaultValue`. The fallback
   textarea is then removed.
2. Otherwise, the default value is the host's `textContent`.

As with `<textarea>`, one leading newline is dropped, and only one. A
fallback textarea's `defaultValue` is used as is, because the HTML parser
already dropped it. A server render drops it too, and marks text that
still starts with a newline with an `<!--md-trimmed-->` comment. Text
made only of whitespace is a default like any other. The default value
is kept for form reset. There is no `value` attribute; `defaultValue`
and `value` are properties.

Writing a default value that contains `<` or `&` as plain text content
requires HTML escaping. The fallback textarea is the documented way to
avoid that, since only `</textarea>` needs escaping inside it.

## Consequences

Markup written for a `<textarea>` ports over by renaming the tag, or by
wrapping the existing textarea in `<markdown-area>`.

A page with a fallback textarea keeps a working, submittable textarea
if the script never loads.

Indentation from the surrounding HTML becomes part of a text-content
default value, as it does for `<textarea>`.

Because of [ADR-019](ADR-019-textcontent-is-the-value.md), the same
rule reads a server-rendered live preview correctly: its `textContent`
is the value.
