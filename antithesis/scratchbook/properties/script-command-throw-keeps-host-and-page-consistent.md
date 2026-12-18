# script-command-throw-keeps-host-and-page-consistent

## What led here

Gap 10 (C9). The handler in `src/index.ts:610-640` wraps `run()` in
`try/finally` that clears `scriptEditing` but returns early on exception
before `commitInput`. While `scriptEditing`, the host's capture `input`
listener calls `stopImmediatePropagation()` and only sets `scriptChanged`.

## Test shape

Browser Hegel: stateful op `throwingCommand` using a flaky original
installed at module top; invariant on `FormData == el.value` and event
count after a frame; follow with a typed edit and check one `input`, one
history step. Implemented in `test/hegel/robust.ts`; reported as
`faults/script-command-throw-strands-edit.md` (the "throw before the edit"
variant passes 300 cases). Second pass: add a second throw source with no
page patch, a CRLF `insertText` (so the rebuilt value differs from the DOM
and the handler calls `applyPreview`) on a value whose render throws (D4
nesting depth, or the D5 throwing highlighter).

## Property changes

Second pass (2026-12-15): the stranded edit is reachable without a page
patch. After `run()` returns, the handler's rebuild calls `applyPreview`
(`src/index.ts:631-635`) when the DOM differs from the rebuilt value, and a
render that throws there escapes to the page's `execCommand` caller before
`commitInput` (`:639`). Probe below: value changed, form value stale, no
`input`. The owner question on native throws no longer gates the property.
This handler path is a separate site from the frame and notification
paths of `host-recovers-after-failed-restyle`: there the throw is uncaught
in a frame, here it reaches the page's caller.

## Open Questions

- None.

### Investigation Log

#### Is the C9 stale flag real, and what does a command that throws after editing leave?

- Examined: `src/index.ts:591-641`. Probe `gap2/d.entry.ts`: `Document.prototype.execCommand` replaced before the first setup with a function that runs the real command and then throws on a flag; the wrapper wraps that.
- Found: with the flag set, `insertText 'X'` on `abc` threw to the caller; `el.value` was `abcX`, `FormData` `abc`, the page's `input` listener had not run. Next edit (native `insertText 'Y'` through the unwrapped original): `FormData` `abcXY`, one `input`; Ctrl+Z went straight to `abc`, so one undo covered both. `scriptChanged` is reset to `false` before every `run()`, so the suspected stale flag (C9) is not a defect; the lost commit is. A page `input` listener that throws does not reach the caller (event dispatch reports it), so that variant cannot trigger the path.
- Conclusion: C9's flag half closed; the lost commit confirmed.

#### Can the command throw after editing without a page patch? (second pass, 2026-12-15)

- Examined: the handler body after `run()` (`src/index.ts:625-640`: rebuild, `applyPreview(value)` when `host.textContent !== value`, `restoreCaret`, `commitInput`), `faults/script-insert-crlf-misplaces-caret.md` (a CRLF insert leaves the DOM different from the rebuild), `faults/render-throws-range-error-on-deep-nesting.md` (D4), `faults/throwing-highlighter-escapes-render.md` (D5). Probe `oq6/throw.ts` in Chromium through the former Playwright runner: a named host in a form, caret at the end, then `document.execCommand('insertText', ...)`, two frames, then `FormData`, `el.value` and the page's `input` count; then one more script edit.
- Found: (1) a highlighter installed after setup that throws once armed, insert `"\r\n```js\r\nq\r\n```"` into `"x"`: the caller caught `Error: hl fault`; value 13 characters, form value `"x"`, 0 `input` events. (2) No highlighter, insert `"> ".repeat(3000) + "a\r\nb"` into an empty host: the caller caught `RangeError: Maximum call stack size exceeded`; value 6003 characters, form value `""`, 0 `input` events. In both, the next script edit repaired the form value with one `input`. The same inserts with LF only (`"\n```js\nq\n```"`, also mid-value) did not call `applyPreview` in the handler, committed normally and threw nothing (the D4 throw then happened in the frame, uncaught).
- Not found: a native Chromium `execCommand` that throws after editing; Chromium's only throw is for a non-HTML document, before any edit (not probed).
- Conclusion: resolved. The SUT's own render throws strand the edit when the inserted text holds a CR; a page patch is one more trigger, not the only one.
