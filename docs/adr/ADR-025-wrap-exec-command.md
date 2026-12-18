# ADR-025: Wrap `document.execCommand` for script edits

**Date:** 2026-12-14

Builds on [ADR-015](ADR-015-native-input-events.md).

## Context

A page that edits a `<textarea>` from script (inserting an uploaded
image's Markdown, a marker, an emoji from an autocomplete) does it with
`setSelectionRange()` and then `document.execCommand('insertText')` or
`execCommand('delete')`. The browser treats that as one undoable edit
and fires one `input` event. The markdown area should behave the same
way.

The host is a contenteditable, and Chromium handles the same command
differently there:

- A multi-line `insertText` becomes one edit per line and one per
  newline, each with its own `input` event. The `data` of each event
  holds only its piece (`null` for a newline), so no single event
  carries the text.
- An insert at the end of the value adds a newline that was not in the
  text.
- `beforeinput` does not fire, so the selection before the edit is not
  available from any event.

The `input` listener sees each piece as it lands. It cannot tell the
last piece from a keystroke, so it cannot merge the pieces into one
edit by itself. Merging them in a microtask would make the edit
asynchronous. A page that undoes, or counts `input` events, right
after `execCommand` returns would then see the old state, where a
textarea shows the new one.

## Decision

On the first setup, the element wraps `Document.prototype.execCommand`
(`src/script-edit.ts`). Each host registers a handler. When
`document.activeElement` is a markdown area, the wrapper calls that
host's handler; otherwise it runs the original command unchanged.

For `insertText` and `delete`, the handler reads the text and the
selection, then runs the original command. While it runs, the host's
`input` listener only notes that the host changed. Afterwards, if the
host's text is not the old text with the selection replaced by the
command's text argument, the handler writes that value with
`applyPreview()` and puts the caret after the text. A delete with a
collapsed selection keeps whatever the browser removed. The edit is
then committed once (history, form value, validity), and one `input`
event fires before `execCommand` returns.

The handler commits every script edit as an undo step of its own, and
passes the selection from before the edit to `UndoHistory.push`. An
insert of a single character gets its own step too, although nothing in
its shape tells it from a typed one: a page's edit never merges with the
typing before or after it. Undo restores the value and the selection
from before the edit.

## Consequences

- `execCommand` edits match a textarea: exact text, newlines included,
  one `input` event, one undo step, all synchronous.
- The module patches a global on the page. Commands sent while no
  markdown area is focused run unchanged, and the wrapper is installed
  only when a host is set up, so server render does not touch
  `Document`.
- Another library that also wraps `execCommand` still works, whichever
  wraps first, because each wrapper calls the one it replaced.
- A test cannot simulate typing with `execCommand` on the document,
  which is now always a script edit. It calls the original
  `execCommand`, taken before the first host is set up, so the browser
  fires a native `input` event as it does for a keystroke.
- `setRangeText()` and the `value` setter are unchanged: they fire no
  events and add no history, as with a textarea.

## Addendum (2026-12-17): hosts inside shadow roots

`document.activeElement` names only the outermost shadow host, so looking
the handler up by it missed every host inside a shadow root. Walking down
through `shadowRoot.activeElement` stops at a closed root. The wrapper
instead keeps the registered hosts in a `Map`, and takes the one that is
the `activeElement` of its own root, as is each shadow host above it, up
to the document that got the command. A host is removed from the `Map`
on teardown.

Routing needs the selection too. In a shadow root Chromium's
`getRangeAt()` moves a selection the browser made (by typing or a click)
out to the shadow host, so `saveCaret()` reads it with
`getComposedRanges()`, given the host's root.


## Addendum (2026-12-17): hosts in other documents

A host can be moved into another document, such as a same-origin iframe
or a Document Picture-in-Picture window. The page then edits it through
that document's `execCommand`, which is that window's
`Document.prototype.execCommand`, not the one wrapped first. The module
now wraps the prototype of each realm a host is set up or focused in,
once per realm (a `WeakSet` of the wrapped prototypes). The `Map` of
hosts stays shared, so a wrapper in any realm finds the focused host.

A host moved in the same task keeps its setup, and microtags gives no
adoption hook. A host must be focused to receive a command, so its
`focus` listener follows `host.ownerDocument`: it moves the
`selectionchange` listener to the new document and wraps its realm.

Code that tells DOM nodes apart (`serializeNodes`, the selection
helpers, `patchHost`) uses `nodeType`, never `instanceof`: an iframe's
nodes belong to its realm, and `instanceof Text` against the first
window is false for them.
