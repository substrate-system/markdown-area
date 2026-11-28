# 04: Grouped undo and redo

**What to build:** Users can undo and redo meaningful editing actions,
restoring both the value and selection despite live preview rebuilds.

**Blocked by:** 02 (Inline live preview and server render).
**Touches:** `src/index.ts`, `src/history.ts` (new history module),
`src/selection.ts`, `test/index.ts`.

**Status:** done

Follow ADR-012 and the spec's Undo stories. Maintain element-owned
history containing value and selection. Separate history decisions
from DOM event handling. Integrate through the common editing path so
later formatting and list actions can record one complete action.

- [x] Ctrl/Cmd+Z restores the prior value and selection; both
  Shift+Ctrl/Cmd+Z and Ctrl+Y redo the action.
- [x] `historyUndo` and `historyRedo` input requests use the same
  history as keyboard shortcuts, without applying an action twice.
- [x] A continuous typing run undoes together. An idle period of
  about 500ms, a word boundary or a newline starts a new undo group.
- [x] Moving the caret or changing the selection before typing
  creates a new undo group and restores the relevant selection when
  undone or redone.
- [x] Paste, selection replacement and deletion restore their whole
  value change and selection rather than losing individual fragments.
- [x] A new user edit after undo discards the redo branch. Undo and
  redo at the ends of history leave value and selection unchanged.
- [x] Assigning `value` clears prior history even if the assignment
  repeats the current value; undo cannot resurrect earlier text.
- [x] A successful undo or redo emits exactly one host-targeted
  native `input` event, leaves `textContent` equal to `value`, and
  participates in the normal blur-time `change` behavior.

Exercise these behaviors through the browser public API and real input
events. Observe selection with the browser Selection API until 05
exposes the textarea-style methods. Verify browser Edit-menu and mobile
undo gestures manually; synthetic history input tests cover routing,
not actual gesture support.
