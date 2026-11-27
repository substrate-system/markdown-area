# ADR-016: Form-associated through microtags

**Date:** 2026-11-23

## Context

The markdown area must behave as a form control: submit its value
under its `name`, take part in constraint validation (`required`,
`minlength`, `maxlength`), follow `disabled` from the element and from
an ancestor `<fieldset>`, and restore its default value on form reset.

The platform way is a form-associated custom element: a static
`formAssociated = true` and an `ElementInternals` from
`attachInternals()`. The static is read when `customElements.define`
runs. microtags 0.1.4 calls `customElements.define` inside `setup()`
with no way to set the static first, and does not expose
`ElementInternals` or the form lifecycle callbacks.

Alternatives were a hidden `<input>` or `<textarea>` inside the host
(no real validation: the browser cannot focus a hidden invalid
control) and dropping microtags for a hand-written class (which would
supersede ADR-001, ADR-004, ADR-010 and ADR-011).

## Decision

Add form-associated support to microtags upstream, then build the
markdown area on it. The microtags side is specified in the microtags
repo at `.scratch/form-associated/spec.md`.

## Consequences

The markdown area cannot ship form participation until microtags
releases the feature. The dependency moves off `^0.1.4`, which is a
deliberate minor bump (see the note in [INDEX](INDEX.md)).

Other microtags components gain the same capability.

The value, validity and disabled state are all driven through
`ElementInternals`, so form submission, `FormData`, `:invalid` and
`:disabled` behave as they do for built-in controls.
