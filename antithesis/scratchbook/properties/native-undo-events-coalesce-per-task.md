# native-undo-events-coalesce-per-task -- evidence

Gap-fill: gap 8 (ticket 09, `git show 9d0b0d5^:.scratch/long-form-editing/
issues/09-webkit-native-undo-repeats.md`). Probe: /private/tmp/claude-501/s/109694201414/scratchpad/gap3/probe.entry.ts
(section B), Chromium.

Chromium cannot reproduce the native path (`execCommand('undo')` fires no
`beforeinput` there), so the property is driven with synthetic events; the
WebKit-native form needs a WebKit driver (`npx playwright` WebKit, as ticket
07 did).

Oracle: N events in one task undo exactly one step; two events in two
separate tasks undo two; one synthetic event undoes one and is cancelled;
same for `historyRedo`.

Hegel: `test/hegel/input.ts` fails with two `historyUndo` events in one
task (expected `"aa"`, got `""`); the variant "(excluding same-task
repeats)" passes 100 cases. Reported as
`faults/history-undo-events-not-coalesced-per-task.md`.

## Open questions

- What is the coalescing rule (same task, same frame, a time window)? `(partial: ticket 09, written by the owner, gives same-task coalescing as "one direction" with matching acceptance criteria; not decided)`

### Investigation Log

#### Do N `historyUndo` events in one task undo N steps?

- Examined: `src/index.ts:565-581` (`beforeinput` listener). Probe section B: three `execCommand('insertText')` edits (`aa `, `bb `, `cc `) 600 ms apart (three undo steps, value `aa bb cc `), then three cancelable `beforeinput` events with `inputType: 'historyUndo'` dispatched synchronously in one task.
- Found: the value is `''` -- all three steps undone by what, in WebKit, is one native undo. Each event is cancelled and calls `history.undo()`, with no per-task coalescing. Ticket 09 measured 2 to 9 events per native undo in Playwright WebKit 27.2 and an emptied field.
- Conclusion: confirmed for synthetic events in Chromium; the WebKit-native trigger rests on ticket 09's measurement, which names the mechanism (WebKit's own undo stack holds overwritten edits and fires one event per entry), not just the symptom.

#### What is the coalescing rule?

- Examined: ticket 09 (status ready-for-agent, author `nichoth`, deleted unimplemented in 9d0b0d5; `progress.md` has no entry for it), README undo section ("The browser's Edit menu undo and redo use the same history"), AGENTS.md "Undo history module".
- Found: ticket 09: "One direction: treat the `historyUndo` (or `historyRedo`) events that arrive in the same task as one request. Native dispatch runs a microtask checkpoint after each listener, so a microtask is too short to tell them apart." Its acceptance criteria: one native undo after a reset and two typed groups leaves the value from before the last group only; two native undos in separate tasks undo two steps; a single synthetic event still undoes one step and is cancelled.
- Not found: a decision between same task, same frame or a time window; the ticket calls same-task "one direction".
- Conclusion: `(partial: ...)`. The property's oracle follows ticket 09's acceptance criteria.
