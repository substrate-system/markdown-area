# readonly-disabled-block-history-commands -- evidence

Gap-fill: gap 11. Probes: /private/tmp/claude-501/s/109694201414/scratchpad/gap3/probe.entry.ts (section C) and p2.entry.ts.

Code: every keydown path (Enter, B/I/U/K, Ctrl+Z/Y) is gated by
`!isDisabled && !isReadonly()` (`index.ts:936-1108`). The
`beforeinput` `historyUndo`/`historyRedo` listener (`index.ts:565`) and the
`execCommand` handler (`index.ts:607`) are not.

Reachability: real browsers do not fire `beforeinput` at a non-editable
host, so only page script or a test can reach the ungated path; WebKit's
native undo on a focused readonly host (tabindex 0) is untested. P3.

Oracle: on a readonly or disabled host, user-command paths (keydown,
`beforeinput` of an edit or history type) leave value, history, form value
and fire no `input`; script paths (`value`, `setRangeText`, reset)
still work as on a textarea twin.

Hegel: `test/hegel/input.ts` fails on a synthetic `historyUndo` on a
locked host (expected `"aa"`, got `""`); the variant "(excluding
beforeinput history types)" passes 100 cases. Reported as
`faults/beforeinput-history-ignores-readonly-and-disabled.md`. A related
window for the Antithesis Angle: `readonly` is applied from a
MutationObserver microtask, so a command in the same task as the attribute
write still runs (`faults/readonly-applies-a-microtask-late.md`).

## Open questions

- None.

### Investigation Log

#### Which user-command paths are gated on a readonly or disabled host?

- Examined: `src/index.ts:565-581`, `:607-641`, `:919-1108`. Probes section C and `p2.entry.ts` (Chromium, readonly and disabled hosts, two typed history steps).
- Found: keydown Ctrl+Z, B, I, K change nothing (gated, as intended). `execCommand('insertText')` on a readonly or disabled host returns false and changes nothing (the host is not editable, the browser refuses). A synthetic cancelable `beforeinput historyUndo` / `historyRedo` is preventDefaulted, changes the value (`one two` -> `one ` -> `one two`), fires one `input` and updates FormData (readonly); disabled updates the element's value but its form value stays null (no `name` form entry while disabled, correct). A readonly textarea ignores an untrusted `beforeinput`. `setRangeText` on a readonly host works, like a readonly textarea (script writes are allowed), so it is not a divergence.
- Conclusion: only the `beforeinput` history path is ungated.

#### Should the `beforeinput` history handler honor readonly and disabled?

- Examined: README "Attributes" (`readonly`: "Not editable but focusable"; `disabled`: "Not editable, not focusable"), README undo section ("The browser's Edit menu undo and redo use the same history"), README "Changes to `readonly` ... apply immediately", ADR-012, AGENTS.md "Form association through microtags" (`updateEditable()`).
- Found: the README states both attributes make the host not editable, and that the Edit menu's undo and redo (which arrive as `historyUndo`/`historyRedo` `beforeinput`) use the element's history. An undo that changes the value of a readonly host contradicts "not editable"; a readonly textarea ignores the same event. The claim is documented; the property tests it.
- Not found: any carve-out for history commands.
- Conclusion: resolved by the documented claim; removed from Open Questions. Priority stays P3 because the trigger is page script or an untested native path.
