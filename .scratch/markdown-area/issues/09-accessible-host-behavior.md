# 09: Accessible host behavior

**What to build:** The markdown area behaves as one labeled multi-line
textbox for keyboard users and assistive technology, with placeholder,
focus and spelling behavior applied directly to the authored host.

**Blocked by:** 07 (Form participation and submission).
**Touches:** `src/index.ts` (internals ARIA defaults and attributes),
`src/index.css`, `test/index.ts`.

**Status:** done

Follow ADR-018 and ADR-019. Set the default textbox role and multi-line
state through `ElementInternals`. Author-written ARIA stays on the host
and takes its normal precedence. Do not create an inner textbox, copy
labels to another element or insert placeholder text into the value.

- [x] `focus()` and activation of an associated label focus the host
  itself, with no separate editable child or extra tab stop.
- [x] A placeholder is exposed as an accessibility hint and displayed
  only for an empty value; changing it never affects `value`,
  `defaultValue`, submission text or input/change events.
- [x] Author-supplied accessible names and descriptions remain on the
  host through edits, re-styling and disabled/readonly transitions.
- [x] A newly inserted autofocus host receives focus according to
  native autofocus rules without stealing focus on routine edits.
- [x] `spellcheck` applies to the host editing surface and remains
  effective after a preview rebuild.
- [x] Tab can enter and leave an editable or readonly host normally;
  disabled hosts follow native disabled-control focus behavior.

Use browser public APIs for focus, associations, attributes and value
invariants. Supply a visible `:focus-visible` indicator using global
color variables and no border radius. Manually verify focus visibility
and screen-reader announcement of the multi-line role, label,
description and placeholder; do not assert private internals, CSS or
specific live preview markup as a substitute.
