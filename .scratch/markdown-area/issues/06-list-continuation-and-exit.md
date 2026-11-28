# 06: List continuation and exit

**What to build:** Enter makes writing lists quicker by continuing a
non-empty item or leaving an empty item, while preserving ordinary
newline behavior elsewhere.

**Blocked by:** 04 (Grouped undo and redo).
**Touches:** `src/index.ts` (Enter handling), list-editing command
logic, `src/history.ts`, `src/selection.ts`, `test/index.ts`.

**Status:** done

Use the common editing and history paths. This behavior operates on
the value and does not require 03's block live preview. Recognize the
spec's list forms without adding Tab indentation or a toolbar. Honor
disabled, readonly and any installed user-input limits.

- [x] Enter in a non-empty unordered list item inserts a newline and
  the next item marker with the current indentation and marker style.
- [x] Enter in a non-empty ordered item inserts the next number with
  the current indentation and ordered marker style.
- [x] Enter in a non-empty task item starts a new unchecked task and
  preserves the existing item's text and checked state.
- [x] Enter on an empty list item removes that item's marker and
  leaves a plain line at that position, so typing can leave the list.
- [x] Enter outside a list, including inside fenced code, inserts an
  ordinary newline without inventing list markers.
- [x] Each list action replaces any active selection correctly,
  places the caret for continued typing, and undoes or redoes as one
  complete action including the selection.
- [x] Each effective action emits one native host-targeted `input`
  event, preserves `textContent === value`, and rejects edits when
  disabled or readonly. Tab keeps normal focus navigation.

Use the browser public-API seam and dispatched Enter keydown events.
Observe selection with the browser Selection API if 05 has not landed.
