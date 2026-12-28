# ADR-030: A public format command API, shared with the keyboard shortcuts

**Date:** 2026-12-22

**Amended by:** [ADR-034](ADR-034-active-and-pending-formats.md).
`format()` also returns `true`, and takes focus, for a change of the
selection or of the pending formats alone. Such a change is no edit and
fires no `input`.

## Context

Ctrl/Cmd+B, I, U and K format the selection through helpers inside
setup that nothing outside the element could reach. A toolbar needs the
same formats. It could rebuild them on `setRangeText()`, but that would
be a second implementation, free to drift from the shortcuts, and
`setRangeText()` fires no `input` event and adds no undo step. The
usual toolbar, `@github/markdown-toolbar-element`, drives only a real
`<textarea>`.

A `<textarea>` has no formatting method, so
[ADR-028](ADR-028-textarea-parity-for-undocumented-behavior.md) does
not settle how one should behave.

## Decision

The host has a method, `format(command)`, that applies one named
**format command** to the selection. It returns `true` when the value
changed and `false` when the command did nothing.

- **One implementation.** The shortcuts run the same commands through
  the same function as `format()`. Each command is a pure function in
  `src/format.ts` from a value and selection to a new value and
  selection. The element applies the result.
- **It fires `input`.** Changes made by script normally fire no events
  (`value`, `setRangeText()`). `format()` stands for a user's action, a
  press of a toolbar button, so it is committed as a user edit: one undo
  step of its own, one `input` event, and a `change` event when the host
  later loses focus.
- **The user's limits apply.** `format()` returns `false` and changes
  nothing while the host is `disabled` or `readonly`, during an IME
  composition, and when the result would exceed `maxlength`. Removing
  markers is allowed even over the limit.
- **It acts on the host's own selection, then takes focus.** The host
  keeps its selection while another control has focus, so a button that
  takes focus on click needs no special handling. After an edit the host
  is focused with the result selected, ready for typing. A command that
  changes nothing leaves focus where it is.
- **An unknown command throws a `TypeError`**, as `setRangeText()` does
  for an unknown mode, on a locked host too.

The host is focused before the write, not after. Its `focus` listener
records the value that `change` compares with, so focusing after the
write would record the formatted value and lose the `change` event.

## Consequences

- A toolbar button and its shortcut cannot disagree.
- A page that calls `format()` from its own `input` listener gets a
  nested `input` event, unlike with `setRangeText()`.
- `format()` moves focus, so it is not suited to editing in the
  background. `value` and `setRangeText()` remain for that.
- `FormatCommand` names every planned command. One with no transform
  yet throws like an unknown one.
