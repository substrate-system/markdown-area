# failed-setup-leaves-no-document-listeners

## What led here

Gap 10 (C7). `ctx.onCleanup` is called at `src/index.ts:1263`, after
`doc.addEventListener('selectionchange', ...)` (`:190`), `watchEdits`
(`:126`), `onScriptEdit` and the tabindex and attribute observers.
`watchHighlighter` (`:~1252`) calls the installed highlighter's `subscribe`
synchronously during setup.

## Test shape

Browser Hegel: fault op sets a throwing `subscribe`, a throwing
`highlight` on a fenced default text, or a default text nested about 2000
levels deep; model counts of registered listeners, observers on the host
and highlighter watchers; invariant on remove plus two microtasks equals
baseline. Install the wrappers before the first setup. A second variant
inserts the failed host again and checks that the new setup owns its
edits. Implemented in `test/hegel/robust.ts`; reported as
`faults/failed-setup-leaks-listeners-and-observers.md`.

## Property changes

Second pass (2026-12-15): the property covers any throw before
`ctx.onCleanup`, not only after the `selectionchange` listener, and adds a
re-insert clause. A first render that throws (`:156`) leaves the two
observers created before it, with no page fault when the default text is
nested deeply enough (D4). The dead setup's host listeners (capture
`input`, `keydown`, `beforeinput`), added with a signal that is never
aborted, run before the new setup's when the host is inserted again: one
undo after one typed edit restores a value from before the re-insert
(Hegel: expected `"```"`, got `""`). That is a value change, but it needs a
failed setup first, so the priority stays P2.

## Open Questions

- None.

### Investigation Log

#### What does a setup that throws leave behind?

- Examined: `src/index.ts:61`, `:126`, `:156`, `:190`, `:1171`, `:1252`, `:1263`; `src/live-preview.ts:46-47`. Probe `gap2/e.entry.ts`: wrap `document.add/removeEventListener` for `selectionchange` and `MutationObserver` construction/`disconnect`.
- Found: healthy host inserted and removed: 0 document listeners, 1 baseline observer (not from the host). Highlighter with `subscribe: () => { throw }`: each insertion reports one uncaught error from setup. After 3 inserts and removals: 3 listeners, 10 observers (9 above the baseline, three per host). The failed host is still usable (`setSelectionRange` exists, the early accessors are replaced before the throw), so the fault is silent apart from the error. Re-inserting after the failure with a working highlighter gave one `input` per typed edit; stale-listener effects on history were not observable in that probe (the Hegel re-insert variant later found them, see Property changes).
- Conclusion: C7 confirmed for the `subscribe` source.

#### Which setup steps can throw without a page fault?

- Examined: the fault report's repro (four sources: healthy, `subscribe` throws, `highlight` throws, deep default text); `node_modules/microtags/dist/index.js:165` (`attachInternals()` runs in the element constructor, before setup); `src/index.ts:1202` (`ctx.form(...)` only stores handlers).
- Found: the first `applyPreview(initial)` at `:156` throws on a default text nested about 2000 levels (D4) with no page fault, and leaves 2 observers on the removed host; a throwing `highlight` on a fenced default text leaves the same. `attachInternals` throws, if at all, in the constructor, before setup registers anything. `ctx.form` does not call out.
- Not found: another library-internal throw point between `:61` and `:1263`.
- Conclusion: resolved; the library itself can trigger the leak (D4). Removed from Open Questions.

#### Is a throwing `highlighter.subscribe` in scope?

- Examined: the previous entry; README "Write your own highlighter"; the catalog's file-level Highlighter-contract question (whether a highlighter or watcher may throw).
- Found: the property no longer depends on the answer, because the deep default text triggers the same missing cleanup with no page code. Whether a throwing `subscribe` is a caller error is part of the file-level Highlighter-contract question.
- Conclusion: resolved for this property (the `subscribe` source stays as a generator arm); removed from Open Questions.
