# 07: Form participation and submission

**What to build:** The markdown area participates in native forms,
restores values through form lifecycle actions, and supports cancelable
keyboard submission for both forms and chat-style applications.

**Blocked by:** 01 (Plain-text editing and value lifecycle).
**Touches:** `src/index.ts` (`MarkdownArea` builder, setup and public
properties), `test/index.ts`, `test/ssr.ts`.

**Status:** done

Follow ADR-016 through ADR-018. Microtags has already been patched and
the dependency updated to `^0.1.5`; there is no outstanding upstream
release blocker. Use `.formAssociated()`, `ctx.internals` and
`ctx.form(...)`, not a hidden control or a hand-written replacement
class. Read effective disabled state during setup as well as callbacks.

- [x] `name` and `form` expose the expected public associations, and
  `FormData` includes exactly one entry containing the current value
  under the current name. An unnamed host contributes no entry.
- [x] Disabling the host or an ancestor fieldset makes it
  non-editable and excludes it from submission. Enabling it restores
  the appropriate state, including when initially connected disabled.
- [x] A readonly host rejects user edits but remains focusable and
  contributes its current value to form submission.
- [x] `form.reset()` restores the stored default value, including
  changes made through `defaultValue`, without emitting user input or
  change events. Reset cannot expose an old value through later undo
  when the history feature is present.
- [x] The form state restore callback restores the saved value into
  both the host text and `FormData`, including a restore received
  before setup, without synthetic user-change events.
- [x] Moving a host between forms and reconnecting it preserves its
  current value, updates associations and does not duplicate form
  submissions or lifecycle handling.
- [x] `labels` exposes associated labels, and a label's normal
  activation focuses the host itself.
- [x] Ctrl/Cmd+Enter emits one cancelable `markdown-area:submit`
  event without inserting a newline. Canceling it prevents the form
  submission fallback.
- [x] An uncanceled submit shortcut calls the associated form's
  `requestSubmit()`; without a form it emits the event without an
  error. Disabled and readonly hosts do not initiate a user submit.
- [x] A server-rendered host gains the same form submission and reset
  behavior after hydration without changing its default value.

Use real forms in the browser suite. State restore can be exercised
through the platform `formStateRestoreCallback`, as in the upstream
spec; do not inspect microtags internals. No dependency publishing or
changes in the microtags repository are part of this ticket.
