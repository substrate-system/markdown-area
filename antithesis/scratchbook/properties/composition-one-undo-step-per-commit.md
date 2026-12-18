# composition-one-undo-step-per-commit -- evidence

Gap-fill: gap 7 (C3, ticket 10). Probe: /private/tmp/claude-501/s/109694201414/scratchpad/gap3/probe.entry.ts (section A),
Chromium headless via Playwright request interception, working tree of src/.

Code: `index.ts` `input` listener calls `commitInput(itype === 'insertText' ?
'typing' : 'other', ...)`, so every `insertCompositionText` is an `'other'`
entry and `history.push` never merges it. `compositionend` only resets
`composing` and schedules a re-style; it does not group.

Oracle: the number of undo presses to return to the pre-composition value
equals the number of committed compositions (plus 0 for partial strings);
no history entry value is a strict prefix state of a composition that later
changed. Input count: one re-dispatched `input` per `input` event the
browser sent, which ticket 10 calls right (a textarea fires one per
update).

Hegel: `test/hegel/input.ts` fails on a two-update composition (values
after each undo: expected `["",""]`, got `["a",""]`); the variant
"(excluding multi-update compositions)" passes 100 cases. Reported as
`faults/composition-updates-each-push-an-undo-step.md`.

## Property changes

Second pass (2026-12-15): run mode CI + Antithesis -> CI-only. Every
search dimension in the Antithesis Angle (composition length, update
count, typing around it, a committed candidate, maxlength overshoot,
cancel by blur) is a deterministic op sequence that Hegel explores; the
interleavings with frames, notifications and teardown belong to
`combined-machine-consistent`, whose alphabet already has composition ops.
Once the owner answers C3, the per-composition step count becomes a check
of that machine.

## Open questions

- Is one undo step per committed composition intended, and should typing before it merge with it? `(partial: ticket 10, written by the owner, asks for one step per composed word, merged with adjacent typing by the typing rule; it was deleted unimplemented in 9d0b0d5)`

### Investigation Log

#### How many undo steps and `input` events does one composition give?

- Examined: `src/index.ts:551-559` (composition listeners), `:591-603` (capture `input` listener), `:648-720` (`commitInput`), `src/history.ts` `push`. Probe section A: a host, `compositionstart`, five rounds that set the host text to `b`, `br`, `bro`, `brow`, `brown` and dispatch `input` with `inputType: 'insertCompositionText'`, then `compositionend`, two frames.
- Found: 5 `input` events (matches a textarea, which also fires one per update), and undo (synthetic `beforeinput historyUndo`) walks `brown`, `brow`, `bro`, `br`, `b`, `` -- six values, five undo steps for one composed word. The earlier CDP IME run in the catalog gave 4 presses.
- Conclusion: C3 confirmed in Chromium with synthetic events.

#### Is one undo step per committed composition intended, and should typing before it merge?

- Examined: `git show 9d0b0d5^:.scratch/long-form-editing/issues/10-composition-undo-steps.md` (ticket 10, "A composed word undoes like a typed word", status ready-for-agent, author `nichoth`), `git show 9d0b0d5^:.scratch/long-form-editing/progress.md`, commit 9d0b0d5 ("rm completed tickets"), README undo section, AGENTS.md "Undo history module".
- Found: ticket 10's acceptance criteria: "Composing a word letter by letter and committing it, then undo, removes the whole word in one step (or with the typing before it, as typed characters would group)"; "No undo step holds a partial composition"; "A committed candidate that differs from the composed text ... undoes to the value before the word". `progress.md` marks tickets 01-07 complete and has no entry for 08-11, so ticket 10 was deleted without being done. The README's grouping rule mentions typing, paste, deletion and emoji, not compositions.
- Not found: a later ticket, ADR or README line that keeps or withdraws ticket 10's rule.
- Conclusion: `(partial: ...)`. The owner's own ticket states the intended rule; whether it still stands after the deletion is unconfirmed.

#### Is one `input` per composition update intended?

- Examined: ticket 10 (as above), README "Events" (`input` "after every change the user makes"), the probe.
- Found: ticket 10 says "The `input` events themselves are right: a `<textarea>` also fires one per composition update." The element re-dispatches one per update.
- Conclusion: resolved by the owner's ticket and textarea parity; removed from Open Questions. The property asserts one re-dispatch per browser `input`.
