# foreign-dom-write-converges-or-resyncs

## What led here

Gap 9 (C10, C4). `applyPreview` runs only from `scheduleRestyle` (after a
commit) and a few paths; a `MutationObserver` (`watchEdits`) records foreign
writes but only reads them on the next `applyPreview`.

## Test shape

Browser Hegel stateful: ops {foreign insert at offset, data set, remove
span, textContent set (also in a remove/insert same-task), frame, typed
edit}; after a quiet frame run `consistent(el)`: element-children check,
one `<br>` last, form value, validity recomputation, `:state(empty)`.
Implemented in `test/hegel/robust.ts`; reported as
`faults/foreign-dom-write-not-reconciled.md`.

## Property changes

Second pass (2026-12-15): clause (5), the one that stays if foreign writes
are unsupported, also fails. A foreign write that removes the line-end
`<br>` (`textContent = '\n'`) is not repaired before the next keystroke, and
Chromium then drops the final newline the user typed in front of (Hegel:
expected `"x\n"`, got `"x"`). Targets gain that data-loss shape. The
combined machine gains a foreign-write op (masked in its Antithesis leg)
so the Antithesis run mode has an entry point; `test/hegel/machine.ts` does
not have it yet.

## Open Questions

- Does the owner support foreign writes at all, or is the contract "the
  page sets `value`"? If unsupported, only clause (5) (no corruption on the
  next edit) stays, and it fails today. `(needs human input)`

### Investigation Log

#### What happens to the host, the form and history after a foreign write?

- Examined: `src/patch.ts:28-77` (`watchEdits`), `src/index.ts:132-143` (`applyPreview`), `:212-221` (`scheduleRestyle`). Probe `gap2/c.entry.ts`, host `required minlength=3` in a form, value `a **b** c\n\n- x\n- y`, one frame after each op.
- Found: insert `<b>` or `<font>` into the host: element still present after the frame; `el.value` includes its text; `FormData` is the old text. Set `data` of an inner Text node: `el.value` changes, `FormData` old. Remove a span: same. `el.textContent = 'plain foreign'`: DOM is one Text node, no `<br>`; the form value is old. With `required` and `textContent = ''`: `form.checkValidity()` is `true`, `FormData` holds `"abc"`. After the next typed edit (`insertText`) every case converged: foreign element gone, form value equals text, DOM spans match. Undo after that edit returns to the value before the foreign write: the foreign text has no history entry and is lost by one undo. `el.remove(); el.textContent = 'foo'; parent.appendChild(el)` in one task: the old setup is kept (teardown is a microtask later), DOM has no `<br>`. The host's setup runs a task after insertion; a probe must `await` before reading `setSelectionRange`.
- Not found: any path that schedules a re-style or commit on a foreign write (the observer callback only appends to `pending`).
- Conclusion: confirmed C10; the Hegel run later found the final-newline loss on the next keystroke (Property changes).

#### Does the owner support foreign writes?

- Examined: README "Properties" (`value` "always equal to the host's `textContent`"), AGENTS.md "Live preview re-styling" (the `watchEdits()` observer "records what the browser or page changed since the last render, and those nodes join the dirty range"), ADR-019, ADR-022, ADR-023, the file-level catalog question on page integrations.
- Found: the design anticipates page writes in one place (ADR-023's dirty range takes in nodes the page changed), so a foreign write is repaired on the next render. Nothing schedules that render, and no document states whether a translation extension or a framework patch is a supported writer.
- Not found: a support statement or an exclusion.
- Conclusion: `(needs human input)` (also the catalog's file-level page-integration question).

#### Should a foreign write be adopted or reverted? (second pass, 2026-12-15)

- Examined: ADR-019 (the host's `textContent` is the value), README `value` row, the probe above (the next edit keeps the foreign text), `combined-machine-consistent` check 2 (`FormData` equals `el.value`).
- Found: the documented contract makes the visible text the value, so the code's de facto rule is adoption: the next render keeps the foreign text and commits it. The property is stated as "form value, validity and `:state(empty)` agree with `el.value`", which holds under adoption and under revert.
- Conclusion: resolved; the property does not depend on the answer, and the documented contract implies adoption. Removed from Open Questions.
