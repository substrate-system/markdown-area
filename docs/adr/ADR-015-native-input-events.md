# ADR-015: Fire native `input` and `change` from the host

**Date:** 2026-11-23

Amends [ADR-005](ADR-005-namespaced-events.md).

## Context

The markdown area is meant to be a drop-in replacement for
`<textarea>`. Code that uses a textarea, including framework bindings,
listens for `input` and `change` and reads `event.target.value`.

ADR-005 says components emit tag-prefixed events. Following it here
would break every existing textarea listener. Letting the inner
editable's native `input` bubble does not help either: its `target`
is the inner element, which has no `value`.

## Decision

The markdown area dispatches `input` and `change` events with the host
as the target, with the same timing as `<textarea>`: `input` after each
change to the value made by the user, `change` when the element loses
focus with a value different from when it gained it. The inner
editable's own `input` events are stopped from reaching the host.

Events with no native counterpart keep the ADR-005 form, for example
`markdown-area:submit`.

## Consequences

Existing textarea listeners and framework value bindings work
unchanged.

Setting `.value` from code fires no event, as with `<textarea>`.

The rule for future events is: native name when there is a native
equivalent with the same meaning, tag-prefixed name otherwise.
