<!-- redeye:entry ticket=trusted-types-and-xml:1 item=1 attempt=1 outcome=done -->
## 2026-12-23 20:08 -- trusted-types-and-xml/01/01-open-plain-page.md attempt 1 -- done

Agent exit: 0. Checked items: "`npm run test:pages` runs the suite in tapout and exits 0, and `npm test` runs it as its last step", "On a page opened with `body:'<markdown-area id="a">one</markdown-area>'`, the host's `value` is `'one'` and the page's own `customElements.get('markdown-area')` is defined", "After `focus()`, `setSelectionRange(3, 3)`, a task, and `typeText(page, ' two')`, the host's `value` is `'one two'`, its `selectionStart` is 7, and exactly one `input` event fired on it", "After `close()` the page's iframe is no longer in the main document", "`npm run test:types` and `npm run lint` pass".

### Agent notes
# Attempt notes: 01-fixture-pages-suite / item 01

## What was implemented

Built the fixture-page suite (item 01 only).

### Files changed
- `test/build-pages.mjs` (new): bundles `src/index.ts` as IIFE, then
  `test/pages.ts` with it embedded as `ELEMENT_BUNDLE`. Modeled on
  `test/build-hydrate.mjs`. No `outfile`, so stdout.
- `test/_fixture-page.ts` (new): the full helper from the ticket's
  `index.md` (openPage, typeText, undo, sameAsTwin, nextFrame,
  nextTask, MdArea, PageOptions, FixturePage). Wrote the whole assembly
  now, as allowed; only `openPage` (html), host/close and typeText are
  exercised by item 01's tests.
- `test/pages.ts` (new): the suite. Imports `_fixture-page.js` first,
  registers `GLOBAL_TEST_RUNNER.onFinish` to set `testsFinished` /
  `testsFailed`. Three tests: host set up + value; typing one input
  event + value + caret; close removes iframe.
- `package.json`: `test:pages` script; appended `&& npm run test:pages`
  to the `test` chain (it is the last step).

### How I read the acceptance criteria
- "exactly one input event": mirrored the proven pattern
  in `test/index.ts` (`typing fires exactly one input event at the
  host`. typeText uses the main page's captured `execCommand` (not the
  element's wrapped one), so the element re-dispatch still yields
  exactly one event reaching the test listener.
- `close()` removes the iframe; the test captures `frameElement` before
  closing.

### Verification
- `npm run test:pages` -> 7/7 pass in chromium.
- `npm run test:types` -> clean.
- `npm run lint` -> clean.
- Did NOT run the full `npm test` chain (heavy); the
  chain now ends with `test:pages`.

### Notes for the next attempt
- `typeText` must keep using the main page's `nativeExec`
  (`Document.prototype.execCommand` captured at module load), not
  `page.doc.execCommand`, which is the element's wrapped script-edit
  path (ADR-025).
- The fixture page's element runs in the iframe's own realm; compare by
  `localName`/`nodeType`, never `instanceof`.
- `sameAsTwin` and `undo` are present but unused by item 01; later
  tickets use them.
- No em dashes / arrows in comments (used `--` and `->`).

---
<!-- redeye:entry ticket=trusted-types-and-xml:1 item=2 attempt=1 outcome=done -->
## 2026-12-23 20:32 -- trusted-types-and-xml/01/02-xhtml-page.md attempt 1 -- done

Agent exit: 0. Checked items: "A page opened with `type:'xhtml'` has `doc.contentType === 'application/xhtml+xml'`, and its own `customElements.get('markdown-area')` is defined", "A host with the default text `hello **bold**` and a `- item` line under it, on an XHTML page, passes `sameAsTwin` against the same body on an HTML page", "A default text written in `body` with `&amp;` and `&lt;` has the same `value` on both kinds of page", "`sameAsTwin` fails its assertion for two hosts with different values (check by calling it with a stand-in for `t` that records what it was given, not by failing a real test)".

### Agent notes
# Item 02: Open the same body as an XHTML page

## What I implemented

Added four tests to `test/pages.ts` covering the item 02 checklist. The
fixture-page helper (`test/_fixture-page.ts`) already had the
`type:'xhtml'` path (`asXml`, the XHTML branch of
`pageMarkup`) and `sameAsTwin`, because item 01 wrote the whole page
assembly from `index.md` ("writing the whole page assembly from index.md
now is fine"). So no change to `_fixture-page.ts` was needed; only
`test/pages.ts` changed.

Tests added to `test/pages.ts`:

1. `an XHTML page serves as application/xhtml+xml` -- asserts
   `doc.contentType === 'application/xhtml+xml'` and that the page's own
   `customElements.get('markdown-area')` is defined.
2. `an XHTML host matches its HTML twin` -- a host with default text
   `hello **bold**\n- item` on an XHTML page passes `sameAsTwin` against
   the same body on an HTML page (same value, same serialized preview).
3. `entity text holds the same value on both page kinds` -- body with
   `&amp;` and `&lt;` gives value `a & b < c` on both page kinds.
4. `sameAsTwin reports a mismatched value` -- two hosts with different
   values; a stand-in `{ ok(v,msg) }` records what it was
   given, and the test asserts the value assertion was recorded `false`
   (not by failing a real test).

## Files changed

- `test/pages.ts` (only). Added `sameAsTwin` to the import and the four
  tests above.

## How I read the acceptance criteria

- Item 4 "fails its assertion ... by calling it with a stand-in for `t`
  that records what it was given": I read "fails its assertion" as
  `sameAsTwin` reporting `false` for the value check, and the stand-in
  records the call instead of throwing, so the real test does not fail.
  I record `{v, msg}` and assert `valueCall?.v === false`.
- Item 2 "passes sameAsTwin against the same body on an HTML page": two
  pages (xhtml + html), same body, `sameAsTwin(t, xhtmlHost, htmlHost)`.
- The body newline in item 2 is a literal `\n` in the JS string; it
  survives `asXml` (XMLSerializer keeps newlines, and even if it emitted
  `&#10;` the XML parser decodes it back), so both hosts hold the same
  value.

## TDD note

The helper already existed (item 01), so there was no red phase to write
first: the four tests passed on the first run. They are not
tautological -- each would fail if the xhtml path, `sameAsTwin`, or
entity decoding were broken (e.g. test 1 fails if contentType is
`text/html`; test 4 fails if `sameAsTwin` did not detect the mismatch).

## Blockers

None.

## For the next attempt

- `test:pages` runs 16 tests, all pass. `test:types` and `lint` clean.
- If a later item reuses `sameAsTwin`, note it compares `value` and
  `serializeNodes(host.childNodes)`; `serializeNodes` uses `nodeType` so
  it works cross-realm and across document types.
- The xhtml `asXml` round-trips entities (`&amp;` -> `&` -> `&amp;`), so
  entity text is stable across page kinds.

---
<!-- redeye:entry ticket=trusted-types-and-xml:1 item=3 attempt=1 outcome=done -->
## 2026-12-23 21:02 -- trusted-types-and-xml/01/03-csp-before-and-errors.md attempt 1 -- done

Agent exit: 0. Checked items: "The `before` script runs before the element is defined: with `before:"window.definedEarly = !!customElements.get('markdown-area')"`, the page's `definedEarly` becomes `false`, and after `openPage` resolves, the element is defined", "A `before` script runs before the element is defined: with `before:"window.definedEarly = !!customElements.get('markdown-area')"` the page's `definedEarly` is `false`, while after `openPage` resolves the element is defined", "An uncaught error thrown on the page, from a timer that `before` sets, shows up in `page.errors` with its message, and the run still passes", "A page with no `csp` and a host in its body has no entry in `errors` and none in `violations`", "A page opened with `csp:"require-trusted-types-for 'script'"` and no host in its body loads with no errors and no violations, and its `trustedTypes` is an object. No test here trips the policy: an enforced violation fails the run (see `index.md`)".

### Agent notes
# Notes: item 03-csp-before-and-errors

## State at start

- Items 01 and 02 are done (commits 6d088c9, 7887ac2). `_fixture-page.ts`
  already has the whole page assembly from index.md: `openPage` with
  `type`/`csp`/`body`/`before`, the TRAP script (first script on the
  page), the SNAPSHOT script, and the `errors`/`violations` members
  returning copies of `__errors`/`__violations`. So item 03's "what to
  build" already existed; this item added the checklist tests in
  `test/pages.ts`.

## Checklist progress

- [x] `before` runs before the element is defined -- commit 9b811d5.
  Test in `test/pages.ts`: `before` sets
  `definedEarly` from `customElements.get`; asserted
  `false`, and that the element is defined after `openPage`. Teeth
  checked: with the scripts reordered (before after the element) the
  test failed with `definedEarly === true`; restored, green.
- [x] Uncaught error recorded, run still passes -- commit 655b29c.
  `before` throws in a `setTimeout(0)`; the test polls `page.errors`
  (up to 100 tasks) for the message. Empirically confirmed the trap's
  `preventDefault()` keeps tapout's `pageerror`/console-error failure
  path clear: the run exited 0 with the error recorded.
- [x] Plain page records nothing -- commit 2c22aa9.
- [x] CSP page loads clean, `trustedTypes` an object -- commits 8998887
  plus 05aedc1. No host in the body, so nothing trips the policy. Note:
  this test does not prove the CSP is enforced (it would pass without
  it either); enforcement itself is out of this ticket's checklist (the
  spec's comments put the refused-policy stand-in test in a later
  ticket). Gotcha: TypeScript 6's `lib.dom` has no Trusted Types types,
  so `page.win.trustedTypes` needed a cast (`as unknown as
  { trustedTypes?:unknown }`), not a plain property read.

## Final gate

`npm run lint` clean, `npm test` exit 0 (all suites, incl. test:pages at
24 assertions). Commits: 9b811d5, 655b29c, 2c22aa9, 8998887, 05aedc1,
6eee33e (AGENTS.md). `.redeye/notes.md` is gitignored, never committed.

## Decisions and readings

- "A `before` script runs before the element is defined" read as: the
  `before` source is appended to the trap script, which is the first
  script on the page, so it runs ahead of the element script.
- The error test polls `page.errors` because the timer's firing time
  relative to the load event is not predictable.
- No em dashes or arrows in code/comments; AGENTS.md
  updated with the `before`/trap/`errors` facts (reusable for later
  tickets).

## Blockers

None.

## For the next attempt

- All four checklist items are done and committed. Nothing left in this
  item. If re-run: `npm run test:pages` should show 24 assertions
  (21 before this item's tests).
- If a later ticket needs a policy that IS violated, remember the spec's
  note: a real refusal logs a console error that fails tapout, so the
  test must replace `trustedTypes.createPolicy` on an enforcing page.

---
<!-- redeye:entry ticket=trusted-types-and-xml:1 attempt=1 outcome=done -->
## 2026-12-23 23:01 -- trusted-types-and-xml/01 attempt 1 -- done

Effort: medium. Agent exit: 0. Subagents: 0. Cost: $0.82. Checked items: "`npm run test:pages` runs the suite in tapout and exits 0, `npm test` runs it as its last step, and `npm run test:types` and `npm run lint` pass", "On a page opened with `body:'<markdown-area id="a">one</markdown-area>'`, the host's `value` is `'one'` and the page's own `customElements.get('markdown-area')` is defined", "After `focus()`, `setSelectionRange(3, 3)`, a task, and `typeText(page, ' two')`, the host's `value` is `'one two'`, its `selectionStart` is 7, and exactly one `input` event fired on it", "After `close()` the page's iframe is no longer in the main document", "A page opened with `type:'xhtml'` has `doc.contentType === 'application/xhtml+xml'`, and its own `customElements.get('markdown-area')` is defined", "A host with the default text `hello **bold**` and a `- item` line under it, on an XHTML page, passes `sameAsTwin` against the same body on an HTML page, and a default text written in `body` with `&amp;` and `&lt;` has the same `value` on both kinds of page", "`sameAsTwin` fails its assertion for two hosts with different values (check by calling it with a stand-in for `t` that records what it was given, not by failing a real test)", "A `before` script runs before the element is defined: with `before:"window.definedEarly = !!customElements.get('markdown-area')"` the page's `definedEarly` is `false`, while after `openPage` resolves the element is defined", "An uncaught error thrown on the page, from a timer that `before` sets, shows up in `page.errors` with its message, and the run still passes; a page with no `csp` and a host in its body has no entry in `errors` and none in `violations`", "A page opened with `csp:"require-trusted-types-for 'script'"` and no host in its body loads with no errors and no violations, and its `trustedTypes` is an object", "On an HTML page whose body holds the server render of `'# Hello\n\n**bold** & <b>\n\n- one\n- two\n'`, `parsed('server')` is not empty; after the page has loaded and a frame has passed, every node in it is still inside the host and the host's `value` is the value that was rendered. `parsed(id)` of a host with plain default text holds its one text node", "After a host has a typed edit (`typeText`), `undo(host)` brings its `value` back to what it was before the edit".

### Agent notes
# Notes: 01-fixture-pages-suite

The previous attempt had built everything except the criteria for
`parsed(id)` and `undo(host)`. This attempt finished those two.

- `undo()` in `test/_fixture-page.ts` was broken: it dispatched an event
  of type `historyUndo`, not a `beforeinput` with that `inputType`. A new
  test failed first, then passed with the fix.
- `parsed()` already worked. The two new tests (plain default text,
  server render) passed at once, so there was no red step for them.
- Both items are in one commit, as they touch the same two files.
- Also wrapped an over-long line, removed a stale comment reference, and
  fixed a garbled sentence in the AGENTS.md "Fixture pages" section.
- Files: `test/_fixture-page.ts`, `test/pages.ts`, `AGENTS.md`. No `src/`
  changes.
- `npm test` exit 0 (32 assertions in `test:pages`); types and lint clean.
- No blockers. `undo()` works once per task: the element ignores a second
  `historyUndo` in the same task, so wait `nextTask()` between two.

---
<!-- redeye:entry ticket=trusted-types-and-xml:2 attempt=1 outcome=done -->
## 2026-12-23 23:09 -- trusted-types-and-xml/02 attempt 1 -- done

Effort: medium. Agent exit: 0. Subagents: 0. Cost: $1.03. Checked items: "A host with the default text `hello **bold**` and a `- item` line under it passes `sameAsTwin` against its twin on a plain page", "A `value` written by script (`'a **b**\n'`) reads back, and after a frame the host passes `sameAsTwin` against a twin given the same write", "A value that holds U+0000 (`'a\0b **c**'`) written by script reads back unchanged, the host's `textContent` equals it, and the host passes `sameAsTwin`", "A page with three hosts, each with its own default text, renders all three, and after a `value` write to each and a frame each still passes `sameAsTwin` against its twin", "An empty host has the `value` `''`, takes typing (`typeText` after `focus()`), and passes `sameAsTwin` after the same typing on its twin", "A host with a fallback textarea (`<markdown-area id="fb" name="note"><textarea>fall *back*</textarea> </markdown-area>` inside a `<form>`) has the textarea's text as its `value`, its `textContent` equals that value, and `new page.win.FormData(form).get('note')` is that value", "A server-rendered host (markup from `MarkdownArea.render`) has the rendered value as its `value`, after a frame every node in `page.parsed(id)` is still inside the host, and inside a `<form>` it gives its value in the page's `FormData` under its `name`", "Typing: with the value `'one'`, focus, `setSelectionRange(3, 3)`, a task, `typeText(page, ' two')` gives the `value` `'one two'`, the `selectionStart` 7 and exactly one `input` event; after a frame the host passes `sameAsTwin`; then `undo(host)` brings the `value` back to `'one'`", "A page's own script edit: with the value `'XY'` and the caret at 1, `page.doc.execCommand('insertText', false, 'aa\naa')` gives the `value` `'Xaa\naaY'` and exactly one `input` event; after a frame the host passes `sameAsTwin`", "Typing a line break at the end (`typeText(page, '\n')` with the caret at the end of `'a'`) leaves the same `value` on the host as on its twin", "For each of the ten format commands, `format(command)` returns `true`, the host's `value`, `selectionStart` and `selectionEnd` equal its twin's, after a frame the host passes `sameAsTwin`, and `undo(host)` brings the `value` back to `'word'`", "`npm run test:dist` still passes: `src/patch.ts` loads in Node, where there is no `trustedTypes`".

### Agent notes
# Notes: 02-trusted-types

- `src/patch.ts`: `markupPolicy()` and `trusted()`, as in the ticket's
  snippet; both assignments in `parseMarkup` go through `trusted()`.
- `test/pages.ts`: `ENFORCE`, `PAGES`, `onEveryPage`, and all cases.
- Red first: default text (first assignment), then U+0000 (second
  assignment). The other cases passed at once, as the ticket expected;
  no other defect in `src/` was found.
- Page and twin are driven one after the other, since each needs focus.
- AGENTS.md: `onEveryPage` and a "Trusted Types" section.
- A page that refuses the policy name still throws: ticket 03.
- `npm test` exit 0 (354 assertions in test:pages); types and lint clean. No blockers.

---
<!-- redeye:entry ticket=trusted-types-and-xml:5 attempt=1 outcome=done -->
## 2026-12-23 23:16 -- trusted-types-and-xml/05 attempt 1 -- done

Effort: medium. Agent exit: 0. Subagents: 0. Cost: $0.94. Checked items: "`npm run test:pages` still passes, built through `elementBundle()`", "The command in the header of `test/hegel/pages.entry.ts` runs the new suite alone in tapout and exits 0", "Another Hegel entry still builds: `node test/hegel/build-browser.mjs test/hegel/form.entry.ts` writes a bundle with no build error", "For any value drawn with `markdown`, the host on the enforcing page and its twin on the plain page have the same `value` and the same `textContent`", "The enforcing page has reported no error and no violation after any case", "The two pages are opened once for the suite, and each case removes its hosts in a `finally`", "The property is named so that it reads as a statement, and runs with `weight:0.2`", "`test/hegel/browser.ts` imports the suite, so `npm run test:hegel:browser` runs it, and `npm run test:types` and `npm run lint` pass".

### Agent notes
# Notes: 05-hegel-trusted-types-twin

- `test/_element-bundle.mjs` (new): `elementBundle()`, used by
  `test/build-pages.mjs` and `test/hegel/build-browser.mjs`.
- `test/hegel/pages.ts`, `pages.entry.ts` (new); `browser.ts` imports it
  last, since its two pages stay open for the rest of the run.
- Red first: `ELEMENT_BUNDLE is not defined`. Then 200 cases pass, exit 0.
- Mutation check: removing `trusted()` from either sink in
  `parseMarkup` fails the property (the U+0000 one too). `src/` restored.
- No defect found in `src/`, so no fault report or pages.ts case.
- The form entry and browser.ts both build. The full
  `test:hegel:browser` (hours) was not run, only built.
- Errors/violations are cumulative, as the ticket asks ("so far").
- `npm test` exit 0, lint and types clean, property exit 0.

---
<!-- redeye:entry ticket=trusted-types-and-xml:3 attempt=1 outcome=done -->
## 2026-12-23 23:16 -- trusted-types-and-xml/03 attempt 1 -- done

Effort: medium. Agent exit: 0. Subagents: 0. Cost: $1.09. Checked items: "On the refusing page each of the four hosts has the same `value` as its twin on a plain page, and each host's `textContent` equals its `value` (today the host with a fallback textarea shows nothing)", "The page's `FormData` holds the two named hosts' values", "The host with default text takes typing: after `focus()`, `setSelectionRange` to its end, a task and `typeText(page, '!')`, its `value` ends with `'!'`", "A `value` written by script reads back, and after a frame the host's `textContent` equals it", "On the refusing page with four hosts, `page.errors` has exactly one entry, its message contains `markdown-area` and `trusted-types`, and after a `value` write to every host and a frame there is still exactly one", "Typing: with the value `'one'`, the caret at 3 and `typeText(page, ' two')`, the host's `value` is `'one two'`, one `input` event fired, and after a frame its `textContent` is `'one two'`", "A format command: `setSelectionRange(0, 3)`, a task, `format('bold')` returns `true` and gives the same `value` as on the twin; after a frame the host's `textContent` equals it; `undo(host)` then gives the same `value` as on the twin", "A page's own script edit: with `'XY'` and the caret at 1, `page.doc.execCommand('insertText', false, 'aa\naa')` gives `'Xaa\naaY'` and one `input` event", "Typing on the last line: with the value `'a\n'` and the caret at the end, `typeText(page, 'b')` gives `'a\nb'`, as on the twin", "After all of these edits `page.violations` is empty (the sink was never tried) and `page.errors` has one entry", "A page that enforces Trusted Types and allows the policy reports no error (the `onEveryPage` cases from ticket 02 still pass), and `npm run test:dist` still passes: `src/patch.ts` loads in Node".

### Agent notes
# Notes: 03-refused-policy

- `src/patch.ts`: `markupPolicy()` catches a refusal, reports one error
  (with `cause`), `markupAllowed()` exported.
- `src/element.ts`: `applyPreview` picks `patchHost` or new `showPlain`.
- `test/pages.ts`: `REFUSE`, `onRefusingPage`, all cases. The helper
  checks one error, its message and no violation after every case.
- Red first: the four-host case (6 failures). The editing cases passed
  at once with the fallback in, as the ticket expected; no other defect
  in `src/` found.
- Added one case beyond the ticket: a page's own element becomes text
  and the caret stays (covers the write path of `showPlain`).
- README and ADR are not in this ticket.
- `npm test` exit 0 (426 assertions in test:pages); types and lint clean. No blockers.

---
<!-- redeye:entry ticket=trusted-types-and-xml:4 attempt=1 outcome=done -->
## 2026-12-23 23:21 -- trusted-types-and-xml/04 attempt 1 -- done

Effort: medium. Agent exit: 0. Subagents: 0. Cost: $1.06. Checked items: "On an XHTML page (`openPage({ type:'xhtml', ... })`), `host.value = 'a\u0001b **c**'` does not throw, reads back unchanged, and after a frame the host passes `sameAsTwin` against a host on an HTML page given the same write; the same holds for `'a\0b **c**'`", "A host on a plain page, moved into an XML document, takes `host.value = 'set in xml *x*'` there without throwing, and the value reads back; moved back to the page's `body` it has that value, and after a frame passes `sameAsTwin` against a twin that was given the same value and never left its page", "A host first connected in an XML document with the value `'a\n'` keeps that value there and is editable (`contenteditable` is set)", "Moved to the page, with the caret at the end, `typeText(page, 'b')` gives that host the `value` `'a\nb'`, as on the twin; a second such host with the value `'a'`, moved to the page, the caret at the end and a line break typed (`typeText(page, '\n')`), has the same `value` as its twin after the same typing; after a frame each passes `sameAsTwin`", "Every `onEveryPage` case runs and passes on a page whose `doc.contentType` is `application/xhtml+xml`, and on an XHTML page that enforces Trusted Types, with no violation", "On both, a server-rendered host keeps every node of `page.parsed(id)` and gives its value in the page's `FormData`, and a host with a fallback textarea has the textarea's text as its `value`", "Round trip: inside the XML document the edited host's `value` is `'moved! **bold**'`; back on the page its `value` is the same, and it passes `sameAsTwin` against its twin", "After the round trip typing still works: with the caret at the end, `typeText(page, '?')` appends to the `value`, with one `input` event, and after a frame the host passes `sameAsTwin` against its twin given the same typing; `undo(host)` then takes that typing back, on the host as on the twin; `format('bold')` over a selection gives the same `value` as on the twin", "The pages report no error, `npm run test:browser` and `npm run test:dist` still pass, and the pages suite still finishes inside tapout's 60 second timeout".

### Agent notes
# Notes: 04-xhtml-and-xml-documents

- `src/patch.ts`: `parseMarkup(markup)` parses in one lazy inert HTML
  document; the document parameter is gone.
- `src/selection.ts`: `keepLineEnd` uses `createElementNS`.
- `test/pages.ts`: two XHTML entries in `PAGES`, a control character
  case, a contentType check in `onEveryPage`, `intoXml`, `onTwoPages`, four
  XML document cases.
- Red first: control character and U+0000 cases (SyntaxError), then the
  line-end cases ('ab\n', 'a\n\n'). The write-in-XML case was written after
  the fix and confirmed failing on the old src. The round trip passes on
  the old src too, as the ticket measured: a regression guard.
- README and ADR belong to ticket 06.

---
<!-- redeye:entry ticket=trusted-types-and-xml:6 attempt=1 outcome=done -->
## 2026-12-23 23:26 -- trusted-types-and-xml/06 attempt 1 -- done

Effort: medium. Agent exit: 0. Subagents: 0. Cost: $1.28. Checked items: "The ADR's Context says what failed before: the blocked `innerHTML` under Trusted Types, the XML parse on an XHTML page, the missing template and the non-HTML `br` in an XML document", "Its Decision names the policy `markdown-area`, says it is created once on first use, that it passes its input through and why that is sound, and that no `microtags` policy name is needed and why", "Its Decision records the inert HTML document parse, why the inert document is the module's own, and the HTML-namespace line end", "Its Decision records what happens when the page refuses the policy: plain text, editable, one reported error, the sink never tried again", "Its Consequences include that a highlighter's HTML passes through the same policy, that an XML document has no window to type in, and the alternative of building spans with DOM calls, with why it was not taken", "`docs/adr/INDEX.md` has the new row", "The README's new section says that a page with `require-trusted-types-for 'script'` needs no change, and that a page which restricts policy names adds `markdown-area`, with one example header: `Content-Security-Policy: require-trusted-types-for 'script'; trusted-types markdown-area`", "It says in a sentence or two what the policy is: it passes the element's own markup through unchanged, that markup is the escaped render of the value, and a highlighter's HTML goes through it too", "It says what happens when the name is not allowed: the text is shown without the live preview, editing still works, and an error in the console names the policy", "`## Browser support` mentions XHTML pages and XML documents, and that typing needs a document with a window", "The README's table of contents lists the new section (from `npm run toc`), and nothing else in the README changed", "`AGENTS.md` has a section on the pages suite that names `npm run test:pages`, `test/build-pages.mjs`, `test/_fixture-page.ts` and `openPage`, says what a fixture page is and why the element runs in its realm, and states the rules: no HTML sink on a fixture page's nodes, no test that trips a policy (a violation is a console error and fails the run), `localName` and `nodeType` and never `instanceof`, a refused policy is tested by replacing `createPolicy`, typing goes through `typeText`", "`AGENTS.md` has a section on the policy and the parse that says `parseMarkup` is the only HTML sink, that both of its assignments go through the `markdown-area` policy, that the template lives in the module's own inert HTML document, and that `src/patch.ts` must touch `trustedTypes` and `document` only inside functions (Node loads it in `test:dist`)", "That section says what a new code path must respect: no new HTML sink outside `parseMarkup`, elements created with the HTML namespace, and `applyPreview` showing plain text through `showPlain` when `markupAllowed()` is false", "The two existing `AGENTS.md` sections agree with the code as it is now", "No em dash and no arrow character in any added text".

### Agent notes
# Notes: 06-docs

- Docs only, so no test-first (the repo does not test docs).
- New ADR-032 and INDEX row; README "Content Security Policy" section,
  Browser support lines, toc from `npm run toc`.
- AGENTS.md: ticket 01-05 notes already existed. "Fixture pages" updated;
  "Trusted Types" and "XHTML pages and XML documents" merged into one
  section, "Trusted Types and XML documents". "Live preview re-styling"
  and "Line end" corrected. Older duplicated text elsewhere left alone.
- Checked against src: each statement in the ticket matched the code.
- npm test and lint: see final run, exit code recorded in the session.

---
