# adopted-host-keeps-working-across-documents -- evidence

Gap-fill: gap 13. Probes: /private/tmp/claude-501/s/109694201414/scratchpad/gap3/probe.entry.ts (section E), p2.entry.ts,
p3.entry.ts, p4.entry.ts. Chromium, a host moved into a same-origin iframe
(`iframe.contentDocument.body.append(el)`).

Oracle: after `adoptNode` into a same-origin iframe, a host behaves like a
fresh one in that document: `value` round-trips, selection API round-trips,
one `input` per edit, undo restores selection, teardown on removal. Whether
adoption is supported is an owner decision (low priority: Document
Picture-in-Picture and iframe-moves are rare).

Hegel: `test/hegel/input.ts` fails on the first value write after a move
(`expected "a", got ""`), and the variant "(excluding value writes and
undo)" fails on a script edit (3 `input` events for `"aa\naa"`); the
variant that also excludes script edits passes 50 cases. Reported as
`faults/adopted-host-skips-render-writes.md` and
`faults/script-edit-unrouted-in-other-documents.md`.

## Property changes

Second pass (2026-12-15): run mode Antithesis (low) -> CI-only. The
render-write failure is deterministic (every `applyPreview` write after a
move is skipped) and shows in one op, so there is nothing for an
interleaving search to find until it is fixed. The cause is confirmed
(below) and Targets name both mechanisms.

## Open questions

- Is moving a host between documents supported? `(needs human input)`

### Investigation Log

#### What breaks after a host moves into an iframe document?

- Examined: `src/index.ts:189-190` (`doc` captured at setup), `src/script-edit.ts:35-51`, `src/selection.ts`, `src/serialize.ts`. Probes p2-p4 and section E.
- Found (counterexamples): (1) `el.value = 'abcdef'` after adoption is silently dropped: `el.value` reads `''` and `innerHTML` is `<br>` (p4); in the main document the same write works. (2) `setSelectionRange(6, 6)` then reads back `[0, 0]` with the selection on the host (p3); an `execCommand('insertText')` through the iframe's own `execCommand` then replaced the content (`X`, then `YX`). (3) The iframe's `document.execCommand` is not wrapped (the wrapper patches the top realm's `Document.prototype`), so a multi-line insert fires 3 to 5 `input` events and is not folded (ADR-025). (4) Typing in the iframe: `doc` for `selectionchange` was captured at setup, so `lastSelection` goes stale after adoption (undo restore selection is off: `[1,1]` after undo in p2, value mixed with item 1). Existing text typed before adoption (`hello`) and a plain typed insert worked; attribute-driven `readonly` toggling worked after adoption.
- Conclusion: adoption breaks render writes, script edits and selection tracking.

#### Is the cause cross-realm `instanceof`?

- Examined: `faults/adopted-host-skips-render-writes.md` (root cause and repro, run through `test/hegel/build-browser.mjs` and the former Playwright runner), `src/serialize.ts:16`, `:18`, `src/patch.ts:236-244`, `src/selection.ts:11`, `:70`, `:160`.
- Found: yes, in `serializeNodes`. `node instanceof Text` and `node instanceof Element` (`src/serialize.ts:16`, `:18`) test against the main window's constructors; nodes parsed by `patchHost` with `host.ownerDocument.createElement('template')` and cloned by `range.cloneContents()` belong to the iframe realm, so both checks are false and `serializeNodes` returns `''`. The repro prints `serializeNodes(iframe nodes): ""`. In `src/patch.ts:239-244` the ADR-022 "already matches" test then compares `'' === ''` and returns without writing, while `applyPreview` still records the new `rendered`. The same realm-bound checks in `src/selection.ts` misread the line-end `<br>` and element offsets. The unfolded script edit is a second, separate cause: the per-realm `execCommand` wrapper.
- Conclusion: resolved; removed from Open Questions.

#### Is moving a host between documents supported?

- Examined: README (Properties, Methods, "Not supported"), ADR-018, ADR-025 ("wrap `Document.prototype.execCommand` on the first setup"), AGENTS.md "Script edits through execCommand".
- Found: nothing restricts the element to the document it was created in, and nothing promises adoption either. ADR-025 wraps one realm's prototype, which assumes one realm.
- Not found: a statement on iframes or Document Picture-in-Picture.
- Conclusion: `(needs human input)`.
