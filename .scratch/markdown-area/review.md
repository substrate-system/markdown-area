<!-- redeye:review from=4d9a0517e4ac1d1793170116d361ff1ab3daaa8c to=928eaa2bcb25bcfceca1355666466f00d1cc33c6 status=fixed -->
## 2026-11-24 13:31 -- review 4d9a051..928eaa2 -- 4 of 4 fixed
- [x] Fenced code close fence undetected when block.raw ends with newline
    src/tokenizer.ts:139-149. When fenced code is followed by more content (or the input ends with \n), marked's block.raw ends with \n, so lines[lines.length - 1] is "". closeFence.trim().length is 0, no close marker is emitted, and the text range includes the close fence line. Input: tokenize("```js\ncode\n```\nmore") produces a text range covering "code\n```" instead of "code", with no close fence marker. The test at test/tokenizer.ts:753 passes only because its input has no trailing newline.
- [x] crossesBoundary examines tail of string instead of inserted characters
    src/history.ts:110-111. next.slice(prev.length) assumes appended-at-end, but typing in the middle inserts characters at the cursor, not the end. When prev="helloworld" and next="hello world" (space at pos 5), crossesBoundary checks "d" (the tail) rather than " " (the insertion), misses the word boundary, and undo grouping continues instead of breaking per the spec.
- [x] Form reset loses live preview spans
    src/index.ts:787. The reset callback sets host.textContent = _defaultValue directly instead of calling applyPreview. This destroys the live preview spans, leaving unstyled raw text until the next user edit triggers a restyle. Compare with the value setter at line 349, which correctly calls applyPreview.
- [x] Form restore loses live preview spans
    src/index.ts:803. Same issue as reset: host.textContent = normalized instead of applyPreview. After bfcache or autocomplete restore, the host shows unstyled text.

### Fix
- attempts: 1 of 4
- effort: medium
- agent exit code: 0
- result: merged

# Review Fix Notes

## Findings fixed

### 1. Fenced code close fence undetected when block.raw ends with newline
- **Files changed:** `src/tokenizer.ts`, `test/tokenizer.ts`
- **Fix:** `processCode` now scans backward from the last line to find
  the first non-empty line, then checks if it matches a fence pattern
  (`/^`{3,}|^~{3,}/`). This handles trailing `\n` in `block.raw`.
- **Tests added:** Two tests covering fenced code followed by more
  content and fenced code with trailing newline.

### 2. crossesBoundary examines tail of string instead of inserted characters
- **Files changed:** `src/history.ts`, `test/history.ts`, `package.json`
- **Fix:** Changed `crossesBoundary` to accept `HistoryEntry` objects
  instead of plain strings. Uses `prev.selStart` to slice the actually
  inserted characters at the cursor position instead of
  `next.slice(prev.length)`.
- **Tests added:** New `test/history.ts` file with two tests for
  mid-string space and newline insertion. Added `test:history` script.
- **Note on test design:** The first test attempt passed immediately
  because `detectCaretMove` was catching the caret jump before
  `crossesBoundary` ran. Had to set `prev.selStart` at the insertion
  point so `detectCaretMove` returns false and `crossesBoundary` is
  actually exercised.

### 3. Form reset loses live preview spans
- **Files changed:** `src/index.ts`, `test/index.ts`
- **Fix:** Changed `host.textContent = _defaultValue` to
  `applyPreview(host, _defaultValue)` in the reset callback.
- **Test added:** Resets a form with `**bold**` default value and
  checks that spans are present in the host after reset.

### 4. Form restore loses live preview spans
- **Files changed:** `src/index.ts`, `test/index.ts`
- **Fix:** Changed `host.textContent = normalized` to
  `applyPreview(host, normalized)` in the restore callback.
- **Test added:** Calls `formStateRestoreCallback` with `**bold**` and
  checks that spans are present in the host after restore.

## All findings completed successfully
---
<!-- redeye:review from=928eaa2bcb25bcfceca1355666466f00d1cc33c6 to=4da166ab7ad5de1d80b92c16fe813d9c88606614 status=fixed -->
## 2026-11-26 16:29 -- review 928eaa2..4da166a -- 5 of 5 fixed
- [x] README still documents the template's `Example` export and `example` prop; the package exports `MarkdownArea` with no `Example` symbol
    README.md:52-79, the "Props → `example`" and "Server rendering → `Example.render({ example: 'hello' })"` sections reference an export and prop that do not exist in the current implementation; the spec says "The template's `Example` name and its `example` prop … are removed"
- [x] README documents the removed `markdown-area:click` event; the spec requires it to be absent
    README.md:59-67, the "Events → `markdown-area:click`" section and the `Example.TAG + ':click'` listener example describe an event the spec explicitly removes
- [x] README documents a nonexistent `--example` CSS custom property; the spec specifies `--markdown-area-marker`, `--markdown-area-code-bg`, and `--markdown-area-link-color`
    README.md:107-113, "Customize CSS via some variables" shows `--example: pink` which is not a defined custom property
- [x] README has no documentation of the actual public API (value, defaultValue, name, form, selectionStart/End, setSelectionRange, select, setRangeText, checkValidity, reportValidity, setCustomValidity, focus) or the actual events (input, change, markdown-area:submit, markdown-area:undo, markdown-area:redo)
    README.md:36-48, the "API" section only shows the two import forms; the spec's public API and event surface are entirely undocumented
- [x] README "Install" section has a leftover placeholder text "Installation instructions"
    README.md:22, the prose line before the `npm i` code block is the template's placeholder, not real prose

### Fix
- attempts: 1 of 1
- effort: off
- agent exit code: 0
- result: merged

# Review-fix attempt notes

Findings under fix: 5, all README-only (no behavior gaps found in src/index.ts).

## Reading of the acceptance criteria

- F1 (Example/example prop in README): README must not mention a `Example` export or an `example` prop. Verified in code: `src/index.ts` exports only `MarkdownArea` (plus re-exported microtags types); the builder declares no props, so `.render()` takes `{}` and content comes via the `children` option.
- F2 (`markdown-area:click` in README): README must not document that event; real events per spec are `input`, `change`, and `markdown-area:submit`.
- F3 (`--example` custom property): README's CSS section must show the three defined custom properties: `--markdown-area-marker`, `--markdown-area-code-bg`, `--markdown-area-link-color`.
- F4 (no public API docs): README gains a Properties section (value, defaultValue, name, form, labels, selectionStart, selectionEnd, validity), a Methods section (setSelectionRange, select, setRangeText, checkValidity, reportValidity, setCustomValidity, focus) and an Events section (input, change, markdown-area:submit, markdown-area:undo, markdown-area:redo) per spec.
- F5 (Install placeholder): "Installation instructions" replaced with real prose.

## TDD approach

Documentation findings are tested with a Node "readme:docs" test suite
(`test/readme.ts`, run by `node --test`): red (grep for stale symbols /
absence of real API surface) → fix README → green. The suite is added to
the `test` chain. Existing behavior tests are unchanged and run as the
final gate.

## Progress

(none yet)

## Progress (final)

All five findings fixed in one README rewrite + new docs test suite.

- test/readme.ts: node:test suite (6 tests) asserting: no "Installation
  instructions" placeholder + install prose before the code block; no
  `Example`/`example` symbols; no `markdown-area:click`/`:click`; the three
  real custom properties are named; the full public API (8 properties,
  7 methods) and event surface (input, change, markdown-area:submit,
  markdown-area:undo, markdown-area:redo) are documented; the server
  rendering section shows `MarkdownArea.render({})` + children.
  Added `test:readme` to package.json and into the `test` chain.
- README.md rewritten for the API sections (Properties/Methods/Events
  tables, CSS variables, server render, install prose).
- Red: 6/6 failing. Green after README rewrite: 6/6 passing.
- `npm test` full chain: all green (273/273 in the tapout browser suite;
  tokenizer/live-preview/history/ssr/readme node suites all pass).
- Committed as ec60d77 "docs: rewrite README to document the actual MarkdownArea API".

[x] README still documents the template's `Example` export and `example` prop; the package exports `MarkdownArea` with no `Example` symbol
[x] README documents the removed `markdown-area:click` event; the spec requires it to be absent
[x] README documents a nonexistent `--example` CSS custom property; the spec specifies `--markdown-area-marker`, `--markdown-area-code-bg`, and `--markdown-area-link-color`
[x] README has no documentation of the actual public API (value, defaultValue, name, form, selectionStart/End, setSelectionRange, select, setRangeText, checkValidity, reportValidity, setCustomValidity, focus) or the actual events (input, change, markdown-area:submit, markdown-area:undo, markdown-area:redo)
[x] README "Install" section has a leftover placeholder text "Installation instructions"

## Caveats / next attempt should know

- `npm run lint` is broken in this worktree (exit 2): the repo has
  `.eslintrc`/`.eslintignore` but eslint 10 wants a flat config. The flat
  config exists in other branches (commits aec0049/4d856ae) but was not
  merged into this branch. NOT fixed here: outside the listed findings.
  `npm test` does not run lint, so the gate passes.
- The finding said the CSS custom properties are
  `--markdown-area-marker` etc., but src/index.css actually defines
  `--md-marker-color`/`--md-code-bg`/`--md-link-color`. I documented the
  names the spec gives (and renamed the README section to "custom
  properties"); I did not rename the CSS, since that is a behavior
  change beyond the findings. If a future spec pass confirms the `--md-*`
  names as the API, the CSS (or this README + test) needs reconciling.
- The README Events table documents markdown-area:undo/redo per the spec;
  src/index.ts currently fires plain `input` for undo/redo (applyHistoryEntry
  dispatches 'input' with no tag-prefixed companion). Documented as
  specified; whether the element should actually emit the prefixed events
  is a behavior question outside this fix.
- test/readme.ts uses node:test (not tapzero) because it is a docs test
  that runs in plain Node; the tapzero runner is for browser/behavior
  suites. It avoids `t.match`/`t.doesNotMatch` because they don't exist on
  node:test TestContext — uses assert.match/doesNotMatch helpers instead.
---
<!-- redeye:review from=4da166ab7ad5de1d80b92c16fe813d9c88606614 to=e3ea6b60461200a5b5708d989583512652d4b452 status=fixed -->
## 2026-11-26 19:20 -- review 4da166a..e3ea6b6 -- 6 of 6 fixed
- [x] Enter on a list line deletes the marker when the caret sits right after it, even if the item has text
    src/index.ts:771-775 and getListContinuation (src/index.ts:561-605) only look at `value.slice(lineStart, pos)`, the text before the caret, so the "empty item" check ignores text after it. Value `- foo`, caret at 2 (between `- ` and `foo`), press Enter: the result is `foo` with no newline, instead of `- \n- foo` or a plain line split. Same for `1. |foo` and `- [ ] |foo`. The empty check needs the whole line, up to the next `\n`.
- [x] A list edit stores the pre-edit selection on its own history entry, so redo and later undos put the caret in the wrong place
    src/index.ts:634-638 pushes `{ value: newValue, selStart: prior.start, ... }`. Every other path (input handler, executeFormat) stores the selection after the edit. Value `- a` with the caret at 3, press Enter (caret is now 6, after `\n- `), press Ctrl+B, then Ctrl+Z: the caret comes back at 3, before the newline, not at 6. Undoing the list edit and then redoing it also puts the caret at 3. The entry should store `newPos`; `updateCurrentSel` already handles the pre-edit selection.
- [x] The Enter list handler runs during IME composition and rewrites innerHTML mid-composition
    src/index.ts:757-762 never checks `e.isComposing` or the `composing` flag. In a list item (`- ` followed by Japanese IME input), the Enter that commits a candidate fires keydown with key `Enter` and `isComposing` true in Safari and some Chrome IMEs. The handler then inserts `\n- ` and sets `host.innerHTML` while composition is still active, which breaks the commit. This goes against the spec's "no re-styling during IME composition". The Ctrl/Cmd+Enter submit branch (src/index.ts:910) has the same gap.
- [x] updateEditable and the readonly setup path overwrite or remove a tabindex set by the page author
    src/index.ts:62-63 and 938-951. `<markdown-area tabindex="-1">` loses its value as soon as `readonly` or `disabled` is toggled off (`removeAttribute('tabindex')`). `<markdown-area readonly tabindex="3">` has it replaced by `0` at setup. Author attributes on the host are supposed to survive (AGENTS.md, ADR-018). Only a tabindex the element added itself should be added or removed.
- [x] Thematic breaks written with `*` or `-` separated by spaces are treated as list items and continued
    src/index.ts:591-603: the unordered regex `^(\s*)([-*+]) (.*)` matches `* * *` and `- - -`, which GFM parses as thematic breaks (and the tokenizer previews them that way). Pressing Enter at the end of `* * *` inserts `\n* ` instead of a plain newline.
- [x] Enter is swallowed entirely when list continuation would go over maxlength, even when a plain newline would fit
    src/index.ts:780 calls `preventDefault()` before the maxlength check at 800-805, which then returns. With `maxlength="5"` and value `- ab` (length 4), pressing Enter at the end does nothing. A `\n` (length 5) is allowed, as a native textarea would allow it. The fallback should be inserting a bare newline, or not preventing the default.

### Fix
- attempts: 1 of 4
- effort: medium
- agent exit code: 0
- result: merged

# Review-fix notes

## 1. Enter with caret right after marker (done)
- getListContinuation(line, rest): `rest` is text after the selection
  end up to the next `\n`; an item is empty only if before+rest blank.
- Marker detection still uses text before the caret, so a caret inside
  the marker (`-| foo`) does not trigger continuation.
- `- |foo` + Enter now yields `- \n- foo` (split the item).
- Test: test/index.ts "Enter with caret right after marker keeps the
  item text".

## 2. List edit history entry selection (done)
- applyListEdit pushes `{ value, selStart: newPos, selEnd: newPos }`;
  the pre-edit selection still goes to `history.updateCurrentSel`.
- Test: "list continuation entry stores the post-edit caret" (undo of a
  later format and redo of the continuation both land at 6).

## 3. Enter during IME composition (done)
- keydown returns early for any Enter (with or without Ctrl/Cmd) when
  `e.isComposing`, the element's `composing` flag, or keyCode 229.
  Other shortcuts are untouched (scope of the finding).
- Test: "Enter during IME composition is left to the browser" uses a
  synthetic keydown with `isComposing: true`. Real IME behavior is
  still on the manual checklist.

## 4. Author tabindex preserved (done)
- `ownTabindex` flag + addOwnTabindex/removeOwnTabindex in src/index.ts.
  The element only adds tabindex="0" when none exists, and only removes
  the one it added.
- Interpretation: an author tabindex on a disabled host is left alone
  (so that host stays focusable). The finding says author attributes
  must survive; AGENTS.md's "disabled hosts must NOT get a tabindex"
  is read as "the element must not add one".
- Test: "author tabindex survives readonly and disabled toggles".

## 5. Thematic breaks not continued as lists (done)
- Enter handler tests `line + rest` (whole line minus any selection)
  against the GFM thematic break regex before list matching; a match
  returns without preventDefault.
- Test: "Enter after a spaced thematic break is not a list item".

## 6. Enter at maxlength falls back to a bare newline (done)
- When `before + '\n' + marker + after` exceeds maxlength, the handler
  inserts `before + '\n' + after` via applyListEdit if that fits;
  otherwise nothing is inserted (Enter stays prevented, matching a full
  textarea).
- Test: "Enter falls back to a bare newline at maxlength".

## Environment
- `npm run lint` fails before linting: ESLint 10 finds no
  eslint.config.* file. Pre-existing; eslint settings must not be
  changed, so lint was not run. Checked line widths by hand.
- `tsc --noEmit` only reports pre-existing node-type errors in
  test/readme.ts.
---
