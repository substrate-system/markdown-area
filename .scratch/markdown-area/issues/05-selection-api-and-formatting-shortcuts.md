# 05: Selection API and formatting shortcuts

**What to build:** Developers can manage the selection like a textarea,
and users can apply or toggle Markdown formatting from the keyboard as
one undoable action.

**Blocked by:** 04 (Grouped undo and redo).
**Touches:** `src/index.ts` (public instance types and methods),
`src/selection.ts`, formatting command logic, `src/history.ts`,
`test/index.ts`.

**Status:** done

Implement the spec's selection API and B/I/U/K commands. Offsets use
the same character indexing as a textarea, including UTF-16 indexing.
Commands must use the common editing path, honoring readonly, disabled
and any installed user-input limits. Public programmatic methods keep
textarea event semantics.

- [x] `selectionStart` and `selectionEnd` read and set the expected
  offsets across styled spans, newlines and supplementary Unicode
  characters, with textarea-style clamping and range ordering.
- [x] `setSelectionRange()` and `select()` select the expected value
  range and continue to work after live preview rebuilds.
- [x] `setRangeText()` replaces the requested or current range and
  supports the textarea selection modes: select, start, end and
  preserve. Programmatic replacement fires no input or change event.
- [x] Ctrl/Cmd+B wraps selected text in `**`, Ctrl/Cmd+I in `*`, and
  Ctrl/Cmd+U in `__`, preserving all selected text in the value.
- [x] Repeating B/I/U on an already wrapped selection removes the
  matching markers; unrelated surrounding characters are preserved.
- [x] Ctrl/Cmd+K turns selected text into a Markdown link and places
  the selection where the user can enter the destination URL.
- [x] Each formatting command restores its complete prior value and
  selection with one undo, and redo restores the formatted result.
- [x] Each effective keyboard formatting change emits one native
  `input` event from the host; disabled and readonly hosts reject
  formatting changes, and the host text always equals its value.

Use the browser public-API seam. Cover selections crossing token
boundaries and plain text, with keydown events for shortcuts. Do not
test private selection helpers or exact live preview markup.
