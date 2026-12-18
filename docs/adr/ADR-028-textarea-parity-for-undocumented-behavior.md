# ADR-028: Textarea parity resolves behavior the docs do not cover

**Date:** 2026-12-16

## Context

The element is described as a `<textarea>` for Markdown, but the
documentation cannot list every case: odd argument types, calls made
while detached, scripts that write to the host, listeners that throw.
The property tests found many such cases where the code had no stated
behavior to be right or wrong against. Each needs an answer, and
answers chosen one at a time would not be predictable to a page
author.

## Decision

Where the documentation does not say what should happen, the element
does what a `<textarea>` does in the same situation. That covers, for
example, how value setters convert non-strings, which `setRangeText()`
arguments are rejected, and what `setCustomValidity(null)` means.

Where a `<textarea>` has no equivalent (the highlighter, the render,
the history module, IME bookkeeping), the fallback is **never throw**:
the element degrades, for instance to plain text, and keeps working.
An error from page code that it swallows is reported with
`reportError` where the README says so.

"Never throw" does not override parity. An argument a `<textarea>`
rejects is still rejected.

## Consequences

- A new ambiguity is settled by checking a `<textarea>`, not by
  debate, and the answer is recorded in the README.
- Some behavior is kept although it is unattractive, such as
  `setCustomValidity(null)` setting the message `"null"`.
- A deliberate departure from a `<textarea>` needs to be written in
  the README, as the separate undo step for every page `execCommand`
  edit is.
