# 08: Constraint validation and input limits

**What to build:** Forms validate the markdown area like a textarea,
and users cannot type or paste beyond its configured maximum length.
Developers can inspect validity and supply their own validation errors.

**Blocked by:** 07 (Form participation and submission).
**Touches:** `src/index.ts` (value updates and validity API), pure
validation logic, `test/index.ts`.

**Status:** done

Use `ElementInternals.setValidity()` with the host as the validation
surface. Apply user-input limits through the common edit path, so
commands from 05 and 06 also honor limits whenever they are present.
Those tickets are not prerequisites for implementing this behavior.

- [x] An empty required value fails host and form validation, exposes
  `validity.valueMissing` and matches `:invalid`; entering a valid
  value clears the missing-value error.
- [x] `minlength` and `maxlength` produce the corresponding validity
  results with textarea-style length counting, and validity updates
  when the value or constraint attributes change.
- [x] `checkValidity()`, `reportValidity()` and `validity` expose the
  constraint state through the public API and cooperate with native
  invalid events and form submission.
- [x] `setCustomValidity()` blocks validation with the supplied
  message, and clearing it removes the custom error without losing
  other constraint failures.
- [x] Typing and pasting at the maximum cannot grow the value beyond
  the limit. Replacing a selection uses the available length, and
  deleting text permits subsequent insertion again.
- [x] Keyboard formatting and list edits, when installed, obey the
  same user-input limit without leaving partial markers or corrupting
  value/selection. Add their public regression tests as available.
- [x] Programmatic value assignment is not silently truncated by
  `maxlength` and emits no user-change events. Its validity follows
  textarea semantics, including distinctions from user edits.
- [x] Disabled and readonly states participate in validation like a
  textarea; reset and state restoration recompute the appropriate
  validity without user input events.
- [x] Rejected input leaves the value unchanged without an `input`
  event; accepted or limited input emits one event for the resulting
  change and leaves host text equal to the value.

Use the browser public-API seam, native forms and `FormData`. Do not
assert private validators or CSS. Compare edge cases against a native
textarea where the spec explicitly calls for textarea behavior.
