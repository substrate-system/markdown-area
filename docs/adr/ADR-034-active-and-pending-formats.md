# ADR-034: Active formats, and formats that are pending at a caret

**Date:** 2026-12-27

Amends [ADR-030](ADR-030-format-command-api.md) on three points: what
`format()` returns, when the host takes focus, and that a command can
change state without changing the value.

## Context

ADR-030 gave a toolbar the format commands, but no way to show which of
them apply to the selection. A Bold button looked the same in bold text
as anywhere else.

The commands also disagreed with what a user saw. They looked only at
the characters next to the selection, so Bold in the middle of
`**bold text**` added markers to it. At a bare caret, Bold wrote `****`
into the value at once, and the empty markers stayed there, and in the
submitted form, when the user went elsewhere. Heading knew only `### `,
and Link could not be taken off.

## Decision

Each command is a toggle of what the user sees. It is an
**active format** when all of the selection has its format, and then the
same command takes the format off. Otherwise it puts the format on.

- **`activeFormats()` lists the active commands**, in the order of the
  `FormatCommand` type. It reads the host's own selection, so it answers
  on an unfocused, `disabled` or `readonly` host.
- **The list and the commands come from one test.** The transforms ask
  `src/active-formats.ts`, or share its parts (`linkAt()`, `fenceAt()`,
  and `allMarked()` in `src/line-format.ts`), so a listed command takes
  its format off and an unlisted one adds it. One exception is kept from
  before: `code` still unfences a block in a list item when its whole
  lines are selected, though it is not listed there.
- **The test reads nested inline tokens; the live preview does not.** In
  `**a *b* c**`, a caret in `b` has both formats. `tokenizeNested()`
  gives the inner tokens as `children`. `tokenize()` still gives the
  outer token only, and the preview is styled by that.
- **The host fires `markdown-area:formatchange` when the list changes**,
  for every cause, by script too. It bubbles, cannot be cancelled and
  carries no detail: a listener calls `activeFormats()`, so there is one
  source for the answer. After an edit it comes after `input`. It does
  not fire at setup.
- **A format can be pending.** `bold`, `italic`, `underline` and `code`
  at a bare caret outside a run of their kind change no text. The command
  is then active, and the next inserted text arrives with the markers
  around it, as one `input` event and one undo step. Any other edit, or a
  change of the selection, drops it. `link` and the line commands are
  never pending.
- **A pending format lives in the element, not in the markup.** It is
  not in `value`, the form value, the undo history, a clone or the
  server render.
- **A blur keeps a pending format.** A press on a toolbar button moves
  focus out of the host before `format()` runs. If a blur dropped it,
  pressing Bold and then Italic would lose the bold, and two pending
  formats could not combine. The host keeps its selection through a blur
  too, and a change of that selection is what drops the format.

What changes in ADR-030:

- **`format()` returns `true` when it changed the value, the selection
  or the pending formats**, and `false` when it changed none of them.
- **The host takes focus whenever `format()` returns `true`**, not only
  after an edit.
- **A command can change state without changing the value.** Setting or
  dropping a pending format, and stepping out past the closing marker at
  the end of a run, are no edits: no `input` event and no undo step.

## Consequences

- A toolbar needs no Markdown parser. It reads `activeFormats()` once
  when it starts, and again on each `markdown-area:formatchange`.
- A page that took `true` from `format()` to mean a new value must
  listen for `input` instead.
- A command at a bare caret leaves no empty markers behind.
- Whether markers work depends on the text around them, in ways that no
  simple rule covers. A command makes candidates and takes the first
  that `marked` reads as meant. Where none works, it writes plain
  markers, and is then not listed. The same command again takes exactly
  those markers off, so presses do not pile up markers.
- No run can go from one block to the next, so a command on a selection
  over several blocks puts a run in each. The markers of the blocks
  (`- `, `> `, `# `) count as whitespace does, for the list and for the
  commands. Otherwise bold on two list items would never be listed.
- The active formats are compared after every move of the caret. Only
  the blocks near the selection are lexed for that, with the block
  boundaries of the last render.
- Every new path that changes the text or the selection has to drop the
  pending formats and report a changed list. `AGENTS.md` names the
  functions to call.
