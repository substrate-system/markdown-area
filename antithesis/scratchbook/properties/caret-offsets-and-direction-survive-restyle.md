# caret-offsets-and-direction-survive-restyle

## What led here

Gap 3. The only caret property was after undo. `applyPreview` saves and
restores the selection through `saveCaret`/`restoreCaret`
(`src/selection.ts`); `restoreCaret` builds one Range and calls
`sel.addRange(range)`.

## Test shape

Browser Hegel: generator of value (reuse render generators with CRLF/NBSP),
selection `(a, b)` with direction, op in `{frame, install, remove, echo}`.
Record `[start, end, anchorBeforeFocus]` before, compare after one frame.
Wait a task after setting the selection (`selectionchange` is queued).
Implemented in `test/hegel/input.ts` as two variants: offsets and direction
(fails, `faults/restyle-flips-backward-selection.md`) and "(excluding
direction)" (offsets only).

## Property changes

Second pass (2026-12-15): the `Always` covers offsets in the positive
variant; direction moves to a reported boundary variant, because the
README lists `selectionDirection` and the `direction` argument of
`setSelectionRange()` as not supported. Priority P1 -> P2: the asserted
half passed every probe and is a regression guard; the failing half is
outside the documented API.

## Open Questions

- Is the direction of the browser's live selection part of the contract
  when the element re-styles? If yes, `restoreCaret` must record which end
  is the anchor and rebuild with `setBaseAndExtent`; if no, the boundary
  variant stays reported. `(needs human input)`

### Investigation Log

#### Do a re-style, a highlighter install or removal and a value echo keep the selection?

- Examined: `src/selection.ts:32-62` (`saveCaret`, `restoreCaret`), `src/patch.ts:246-249`. Probes in Chromium (scratch `gap2/b.entry.ts`, `gap2/a.entry.ts`): a highlighter install (`useHighlighter`, `restyleAll`), removal, `el.value = el.value` and a frame, over values with a fenced block, CRLF, NBSP and a final newline; selections collapsed, forward, backward, whole value, at the final `<br>` (`(host, 3)`), on the host after a deletion (`(host, 1)`).
- Found: `selectionStart` and `selectionEnd` were identical before and after in every case (CRLF values report CRLF as one character on both sides). A selection set on the host element at `(host, 1)` read as offset 2 before and after. Backward selection: `anchor=#text|5, focus=#text|1` before; after `restyleAll` the anchor is the lower offset (`#text|1 ... #text|1`, in different nodes): the direction flipped. Every re-style that rewrites a block holding a non-collapsed selection does this.
- Not found: an offset change on any path.
- Conclusion: offsets hold; direction flips. The Hegel run confirms both (`"```js"` with anchor at the end, focus at the start, op install: `dir` -1 becomes 1).

#### Is selection direction part of the contract?

- Examined: README "Not supported" (lists the property `selectionDirection` and "The `direction` argument to `setSelectionRange()`"), README "Properties" and "Methods" tables, `src/index.ts` selection API definitions, ADR-018 (host is the textbox), the fault report's root-cause section.
- Found: the element exposes no direction and accepts none, by documented decision. The browser still keeps a direction on its own selection, and Shift+Arrow extends from the focus, so a flip changes which end the next keyboard extension moves. Nothing in the README or ADRs says whether a re-style (not a user action) may change it.
- Not found: an owner statement on the live selection's direction.
- Conclusion: `(needs human input)`. Resolution changes scope only: the property keeps its offset `Always` either way.
