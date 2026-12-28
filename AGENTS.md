<!-- redeye:start -->
## Agent skills

### Issue tracker

Issues are tracked as local markdown files under `.scratch/`. See `docs/agents/issue-tracker.md`.

### Triage labels

Default label vocabulary. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context layout. See `docs/agents/domain.md`.
<!-- redeye:end -->

## Development notes

### Fault reports

Every report is back in `faults/` and closed (b308065 had removed the
directory; `git show b308065^:faults/<name>.md` has the originals).
A Status reads `fixed at <short sha>` and names its regression test. The
sha must be an ancestor of the branch it is merged into: a merge that
rewrites a ticket branch's commits leaves its reports naming commits
that are not there, so check with `git merge-base --is-ancestor`.

A Hegel property found failing now is a new fault: write a report for it
rather than an `(excluding ...)` filter. The combined machine has no
known-defect mask.

### Browser test isolation

All browser tests share one `document`. Each test must create its host
with a unique `id`, wait for it with `waitFor('#id')`, and call
`el.remove()` before ending. Never use bare `waitFor('markdown-area')`.

### Fixture pages (`test:pages`)

`npm run test:pages` bundles `test/pages.ts` with `test/build-pages.mjs`
and is part of `npm test`. `openPage()` in `test/_fixture-page.ts` opens
a fixture page, the element on a page of its own: an `<iframe>` whose
`src` is a Blob URL. The element is loaded inside it, so it runs in the
iframe's own realm, under that page's policy and document type. tapout
cannot serve a second page, and need not.

`elementBundle()` in `test/_element-bundle.mjs` builds the element as a
classic script, since Chromium runs no module script in an XML document,
and `test/build-pages.mjs` and `test/hegel/build-browser.mjs` embed it
as `ELEMENT_BUNDLE`, so any Hegel browser suite can open fixture pages
too, as the twin property in `test/hegel/pages.ts` does.

Type a fixture page by `openPage({ type, csp, body })`; `type:'xhtml'`
serves `application/xhtml+xml`, and `csp` is a `<meta>` policy that the
browser enforces.

Never use an HTML sink (`innerHTML`, `insertAdjacentHTML`) on a fixture
page's nodes: on a Trusted Types page that is a violation, which the
browser logs as a console error, and tapout fails the run on any console
error. So no test can trip a policy on purpose; a refused policy is
tested by replacing `createPolicy` (see "Trusted Types and XML
documents"). Put markup in `body`, or build nodes with `createElement`
and `textContent`.

A fixture page's nodes belong to another realm, so compare by
`localName`/`nodeType`, never `instanceof`.

Type with `typeText(page, text)`. It uses the main page's `execCommand`
captured at module load, so it is a plain browser edit, not the
element's wrapped script edit.

The `before` option is appended to the trap script, the first script on
the page, so it runs before the element is defined; use it for setup
that must precede `define()`. The trap records uncaught errors and
`securitypolicyviolation` events, and cancels each error event, so a
recorded error does not fail the tapout run (verified: an uncaught error
in a fixture iframe is recorded in `page.errors` and the run still
passes). `page.errors` and `page.violations` return copies of those
arrays. Loading the element bundle under a Trusted Types policy is no
violation: defining a custom element is not a sink.
`page.parsed(id)` holds the nodes the parser made in a host, taken before
the element was defined; use it to check that setup kept them.
`undo(host)` dispatches a `beforeinput`, so wait a task between two.
`sameAsTwin(t, host, twin, what)` is the cross-page assertion: it checks
two hosts on two fixture pages have the same `value` and the same
`serializeNodes` (which compares by `nodeType`, so it crosses realms and
document types). An `xhtml` body round-trips through `asXml`, so entities
and newlines survive and the same `body` yields the same value on both
page kinds; pass the same `body` to both `openPage` calls.
`onEveryPage(what, body, run)` in `test/pages.ts` runs a case on each
entry of `PAGES` beside a twin on a plain page, and checks that the page
reports no error or violation. Write a new page case with it, and add a
new kind of page to `PAGES`. Drive the page and its twin one after the
other, never interleaved: each needs the focus while it is typed in.

An element with a `name` (`<img name="createRange">`), or an `<object>`
with an `id`, shadows that member of `document` (see "Named elements and
the members of `document`"). `onShadowedPage(what, shadow, body, run,
before)` in `test/pages.ts` runs a case on a page with such elements
(`shadow`, HTML only) beside a plain twin. In harness code, and in those
cases, never read a member off `page.doc` or `host.ownerDocument`: call
the main page's `Document.prototype` method or getter on it, as
`page.host()` and `undo()` do. A platform method accepts a document of
another realm.

`worksAsTwin()` in `test/pages.ts` runs every kind of use (value,
format, typing, script edit, undo, removal, form data) on the host of
`NAMED_HOST` and compares each step with the twin. To run it beside
another shadowing element, add its markup to `SHADOWS`.

`EVERY_MEMBER` in `test/pages.ts` is `shadow` markup that shadows every
member of `document` at once, so its cases also cover a member that
`src/` starts to use later. It cannot show a member read only on a page
that refused the Trusted Types policy (`createTextNode`): give such a
member a case with `onRefusingPage()`. A failure there names only the
first member hit; add single names to `SHADOWS` to find the rest. For a
host moved into an iframe on the page, type with `typeInto(doc, text)`.

`adoptBeforeUse()` reads `window.event`, which the browser sets on the
window of the listener's own realm. To test a page listener that calls a
member during an edit, put the listener in a `<script>` in `body`: one
made by the test file sets the main page's `event`, and the edit is then
adopted as a foreign write on a plain page too. The selection getters
adopt nothing, so call a setter or a method.

### Named elements and the members of `document`

A named element on the page can shadow any member of `document`
(ADR-033), so `src/` takes every one from the prototype, through
`src/document-members.ts`. A new read of a document gets a new function
there, one per member; call that, never the member on a document object
(`document`, `host.ownerDocument`, an iframe's). Nothing lints for it,
and `defaultView` and `activeElement` fail with no error when shadowed.

Look the prototype up inside the function, never at module load: Node
loads the module too, and a page can patch the prototype later. Use this
realm's `Document.prototype` for any document, an iframe's or an XML one
included. Its getters throw for anything but a document, so read
`activeElement` of a shadow root directly, as `isFocused()` does.
Nothing shadows a shadow root's members.

Test such a page with `onShadowedPage()` in `test/pages.ts`, beside a
twin on a plain page. The all-members page (`EVERY_MEMBER`) is the guard
for a new read: when `src/` uses a member in a way that `driveHost()`
does not reach, add a step or a case that reaches it. A test there may
not read a member of `page.doc`: reach nodes from `page.host()`, and
call methods from a prototype. "Fixture pages (`test:pages`)" has the
helpers.

### Trusted Types and XML documents

`parseMarkup()` in `src/patch.ts` is the only HTML sink in `src/`
(ADR-032). Both of its `innerHTML` assignments go through `trusted()`,
which uses the page's one `markdown-area` policy. Parse any new markup
through `parseMarkup()`; do not add a sink elsewhere. The policy and the
inert document are made on first use and kept: a page that lists policy
names refuses a second one of the same name. `src/patch.ts` must touch
`trustedTypes` and `document` only inside functions, as Node loads it
too (`test:dist`).

An element's `id` fills a `window` name the browser lacks (it never
shadows a built-in), so `markupPolicy()` checks that `createPolicy` is a
function before it takes `trustedTypes` for the factory. Check any other
optional global the same way: by the method, not by truthiness. To test
one, delete the global in the `before` script of `onShadowedPage()`.

When the page refuses the policy, `markupAllowed()` is false for good
and one error is reported. `applyPreview()` then calls `showPlain()`
instead of `patchHost()`, so nothing may parse markup without asking
`markupAllowed()` first. The host then holds Text nodes and the line end
only, while `rendered` still has the segments, so do not assume the DOM
has their spans.

A real refusal makes the browser log a console error, which fails a
tapout run. Test one with `onRefusingPage()` in `test/pages.ts`, which
replaces `createPolicy` on an enforcing page. `onEveryPage()` cannot be
used there: it expects no error and a twin with the same nodes.
Its last argument is the page type; pass `'xhtml'` for an XHTML page.

An XML document can hold a CDATA section, which is neither an element
nor a Text node, so `host.children` misses it and the selection offsets
do not count it. To check what a host holds, test every `childNodes`
entry with `isText()`. `openPage()`'s `body` cannot hold one (it is
parsed as HTML first); make it by script with `createCDATASection()`.

`parseMarkup()` always uses the HTML parser: its `<template>` is made in
one inert HTML document from the module's own `document`, the realm the
policy belongs to. `implementationOf()` reads the `implementation` that
makes it; the inert document's own members are called directly, as
nothing is ever in its tree to shadow them. `patchHost()` adopts the
nodes into the host's document when it inserts them. Never parse or make
a `<template>` with `host.ownerDocument`: in an XML document `innerHTML`
is parsed as XML, and throws for control characters. Make elements in
the host's document with `newElement(host.ownerDocument, XHTML, ...)`
(`src/document-members.ts`; `XHTML` is the namespace,
`'http://www.w3.org/1999/xhtml'`), since a named element can shadow the
document's own `createElementNS`. Compare `localName`, never `tagName`.
An element with no namespace stays in the host when it moves back to a
page: a `<br>` like that passes `lineEnd()` but breaks typing on the
last line.

In `test/pages.ts`, `onEveryPage()` runs on XHTML pages too, so its body
cannot hold text that XML forbids; set that by script. Use `intoXml()`
with `onTwoPages()` for a host in a `createDocument` document. Such a
document has no window, so no selection: nothing can be typed there, only
after the host is moved back.

### Input event re-dispatch pattern

The host is the contenteditable, so the browser's own `input` events
fire on the host. The `input` listener must call
`stopImmediatePropagation()` on the original event and re-dispatch a
new `Event('input')`, always through `emitInput()`. A `dispatching`
flag guards against recursion. It lets through only events with an
`inputType`: a page listener's `execCommand` fires the browser's own
while the element's event is dispatched, and must be committed. Test
with `'inputType' in e`, as `instanceof` fails across realms.

A delete that changes nothing (Backspace in an empty host removes only
the line end) is not an edit. `commitInput()` compares with
`shownText`, not `lastHostText`, which stays at a composition's start.
Only deletes are compared: typing over a selection with the same text
still fires `input`, as on a textarea, also where `maxlength` cuts the
new text down to the old one.

### The `change` event

`change` follows Chromium's textarea: `emitInput()` counts as a user
edit and saves the value before the first one (`editBase`, taken from
`quietValue`); a user edit that brings the value back clears it. Every
other path that changes the text (value setter, `setRangeText`, reset,
restore, an adopted foreign write) is a script write and must call
`scriptWrote()`, which moves `quietValue` only while no user edit is
pending. Blur fires `change` when `editBase` is set and differs. Test
it against a real `<textarea>` given the same steps, not a hand table.

### Testing constraints

- FormData contribution of a fallback textarea cannot be tested after
  the custom element is defined in the same page.
- The browser runner does not load CSS by itself. `test:browser`
  bundles with `--loader:.css=text`, so a test can import
  `../src/index.css` as a string and inject it in a `<style>` for its
  own duration (remove it afterwards -- the document is shared).
  Use that for observable behavior the stylesheet drives (sizing,
  scrolling), never to assert specific CSS. Visual look still needs
  manual review.
- `document.execCommand('insertText')` on a focused host lands exactly
  (see "Script edits through execCommand"), so tests can assert multi-line
  inserts with strict equality.

- Bugs at the edge of a preview span often need the span to be
  `display: block`, as `example/style.css` makes `.md-fenced-code`.
  Without that style the same test can pass on broken code.

### Form association through microtags

Use `.formAssociated()` on the builder chain before `.setup()`.
Inside setup, `ctx.internals` is the `ElementInternals` instance and
`ctx.form(handlers)` registers reset/disabled/restore/associated
callbacks. Set the form value with `internals.setFormValue()` after
every change to keep FormData in sync. Pass `null` to exclude an
unnamed host.

The disabled callback reports only changes, and microtags drops one
that fires before setup (a host made by script with `disabled`, then
inserted). Setup reads `host.matches(':disabled')`, keeps the flag in a
closure variable, and calls `updateEditable()`, which also removes a
`contenteditable` left by an earlier setup.

`readonly`, `required`, `minlength`, `maxlength` and `name` must apply
in the task that writes them (`name` syncs the form value), so a
MutationObserver is too late. They are declared with `withProps` only to
make them observed attributes, and setup follows them with `ctx.effect`,
which runs inside `attributeChangedCallback`. `SYNC_ATTRIBUTES` in
`src/element.ts` lists them again to delete the accessors microtags adds:
with one, a framework sets a property instead of writing the attribute.
Add a new one to both places. `withProps` must come before
`.formAssociated()` (its type drops `internals`), and the class is cast
back to a type with no props, or `render()` requires them.

Since microtags 0.1.12 a prop is a signal: read it as
`ctx.props.<name>.value`, never call it (a call throws at runtime, and
esbuild bundles it without a type error). An effect that reads a prop
only to subscribe passes the value to `track()`; a bare `.value`
statement or `void` fails lint.

The server `render` statics use `renderRecord`, whose `m` is empty, so
these declared props are never written as attributes. Keep it that way:
a `false` written as `readonly="false"` locks the host.

### Public element type

`MarkdownAreaElement` in `src/element.ts` is written by hand; nothing
ties it to the members that setup defines on the host. Change it, the
README's Properties and Methods tables, and `test/types.ts` together.

`test/types.ts` is checked by `npm run test:types` and never run. A
new member needs a use there, and a new restriction (read-only, a
narrower parameter) needs a `// @ts-expect-error` line.

### Undo history module

`src/history.ts` is a pure module with no DOM dependency. It owns the
undo/redo stack and grouping logic. `src/element.ts` calls it on each
input and on undo/redo shortcuts.

`UndoHistory.push(entry, kind, before)` takes the selection from
before the edit: a `before` that differs from the current entry's
selection is a caret move, and a new group stores `before` on the entry
it leaves, so undo restores it. An entry keeps that apart from its own
post-edit caret, which redo restores; never write one over the other.
Without `before`, caret movement is inferred from the values: a value
that grew or shrank must be an insertion, backspace or forward delete
possible at the previous entry's caret. A same-length replacement is
not read as a move.

A committed IME composition is one step. While `composing`,
`commitInput()` pushes nothing and sets `compositionEdited`;
`commitComposition()` pushes once, on `compositionend` or when the
composition is abandoned, with the selection from `compositionstart` as
`before`. Until then the history lacks the composed text, so undo, redo
and the formatting shortcuts are cancelled and do nothing. A new path
that pushes history or moves it must also wait for the composition.

A push of the current entry's value is not an edit and changes nothing,
redo stack included. The current entry can differ from the host's value
(`setRangeText()` pushes nothing). The history copies every entry and
selection it is given and returns, so never rely on object identity. A
clock that steps back ends the typing group.

Text put over the same text (typed or by `execCommand`) fires `input`,
as on a textarea, and is such a push: no step, so undo does not bring
back the selection it replaced. A model that expects a step for every
`input` fails there.

For typed input, `before` is the host's stored `selection` in
`src/element.ts` (see "Selection API and formatting").
`document.execCommand('insertText')` does NOT fire `beforeinput` in the
tapout/Chromium test runner, so it is tracked on `selectionchange` and
only refined on `beforeinput`. Any new path that commits an edit and
places the caret must call `rememberSelection()`, and a script caret
move goes through `setSelection()`: `selectionchange` is queued, so the
next edit can come first. A caret the browser moved (a native
`userEdit`, `selectFromTo`) is still seen only after a task, so a test
waits one before the next `userEdit`.

The maxlength cut (`limitEdit()`, called by `commitInput()`) reads the
same selection to find what an edit replaced. Where the new value is the
old one with that selection replaced by text ending at the caret, the cut
takes exactly that text. Do not widen it to a surrogate pair boundary: a
deletion can join two lone halves of the existing text into a pair, and a
delete with no selection is never cut. A test against a
`<textarea>` that skips the wait can see the host keep text the textarea
drops (typing over a selection when nothing fits). Real typing fires
`beforeinput` first and agrees.

Text put in front of a combining mark or an emoji modifier joins it into
one character, and Chromium leaves the caret after that character, past
text the edit did not insert. The cut then takes the text at the
selection's start (the second branch of `limitEdit()`), not the text
that ends at the caret.

A `'typing'` edit that replaces a selection or inserts more than one
grapheme (`Intl.Segmenter`) is pushed like `'other'`: its own step,
and the next typed character starts another. A single emoji is one
grapheme, so typed input groups with it unless it replaces a selection.

The execCommand handler is stricter: every script edit is pushed as
`'other'`, even a one-character insert, so it never merges with typing.
Real keyboard input does not go through the handler and follows the
grapheme rule.

`undo()` and `redo()` end the typing group, so the next typed character
starts a new step instead of overwriting the entry the history landed on.

A `beforeinput` `historyUndo` or `historyRedo` moves the history once
per task and direction, as WebKit sends several for one native undo.
Every one is cancelled, and a locked host ignores them. A test or
state machine that dispatches them must wait a task between two of the
same kind. Undo and redo write the host only through
`applyHistoryEntry()`, which also syncs the form value and validity.

### Script edits through execCommand

`src/script-edit.ts` wraps `Document.prototype.execCommand` on the first
setup (ADR-025). When the focused element is a host, that host's
handler runs the command. Chromium turns a multi-line `insertText` into
one edit and one `input` event per line and per newline, and adds a
trailing newline at the end of the value. While the command runs, the
host's `input` listener only sets `scriptChanged`. Afterwards the handler
rebuilds the value from the selection before the call and the command's
text argument, writes it through `applyPreview()` if the DOM differs,
and calls `commitInput()` once. `commitInput()` is the shared body of
the `input` listener: maxlength, form value, validity, history, one
re-dispatched `input`. This runs in a `finally`, so a command that
throws after editing is still committed. It runs during a composition
too, as the raw command loses the newlines.

Chromium refuses an `execCommand` nested in another one and logs a
warning, which crashes tapout. To test a page listener that runs one
after typing, set the text and dispatch an `InputEvent` instead of
using `userEdit`.

The rebuild follows a textarea, not the raw offsets: the inserted text's
line endings are normalized on their own before splicing (a final CR does
not join a following LF), and a selection end inside a grapheme cluster
moves to the end of it (`characterEnd()`). A `delete` whose ends then meet
is the browser's Backspace, so it is not rebuilt. History still gets the
raw selection, so undo restores what the page had selected. Where the
deletion joins two lone halves, `insertionPoint()` follows Chromium:
text whose first line is empty or holds a space or tab goes after the
pair, other text between the halves. Where the deleted text had a line
break, all text goes between them. The text counts as `maxlength` cuts
it, and typed text follows the same rule, which `placeInPair()` in
`commitInput()` sees to. Measure a real textarea before changing these
rules.

An `insertText` that starts with a CRLF, over a selection, where
`maxlength` has no room, does nothing in Chromium's textarea; any other
text still deletes the selection. A test that inserts text for a textarea
to model must not normalize its line ends first.

An `insertText` of no text that deletes a selection up to the end of the
value leaves the caret before a final newline, not on the empty last
line. A `delete` of the same selection leaves it after the newline.

`document.execCommand` in a test is therefore a page's edit, not a
keystroke. To test typing (undo grouping), use `userEdit` from
`test/_page-exec.ts`, the original `execCommand` taken before the
wrapper is installed. `test/index.ts` imports that module first: its
early host sets up, and wraps `execCommand`, during the import. A page
patch the element must wrap goes there too. A native keystroke after a final newline lands before that
newline; the handler's rebuild hides this for script inserts.

After a browser edit the DOM can hold nodes a render never writes, and
the selection can sit on an element: deleting the text after a final
newline leaves `<br>` with the caret at `(host, 1)`. There the offset
counts child nodes, so `saveCaret()` converts it to characters. Do not
read a selection offset as a character offset without checking that its
node is a Text node.

A host in a shadow root is not
`document.activeElement`, so the wrapper checks each registered host
against its own root's `activeElement`, then each shadow host above it
(this works for closed roots).

A host can move into another document (a same-origin iframe). Each
realm has its own `Document.prototype`, so `routeScriptEdits(doc)` wraps
that realm's `execCommand` once; setup calls it, and so does the host's
`focus` listener (`followDocument()`), which also moves the
`selectionchange` listener. A same-task move keeps the setup and
microtags has no adoption hook, so focus is the only place that sees
it. Tell DOM nodes apart with `nodeType` (`isText()`, `isElement()` in
`src/selection.ts`), never `instanceof`: an iframe's nodes fail
`instanceof Text` against the main window, and a render write is then
skipped as "already matches". In a test, type in an iframe with the
main realm's original `execCommand` called on the iframe document.

Test for a shadow root with `isShadowRoot()` (`src/selection.ts`), not
`'host' in root`: a link, a form with a `host` field and a document with
an element named `host` all have that property.

Read the selection only through `saveCaret()`. In a shadow root
`getRangeAt()` moves a selection the browser made out to the shadow host,
while one set by script reads back intact, so a test of a shadow host
must place the caret with `userEdit` too.

`UndoHistory.groupTimeout` is a static property that controls the
idle-break threshold (default 500ms). Tests set it to 20ms to avoid
long waits. Keep test `setTimeout` values above the groupTimeout.

`crossesBoundary` uses `prev.selStart` to locate characters inserted
at the cursor, not `next.slice(prev.length)`. Mid-string insertions
place characters at the cursor position, not at the end of the string.

### Running one Hegel property

A whole Hegel browser suite is slow while other properties in it fail.
To run a few, bundle a scratch entry that imports the suite module (and
what its `*.entry.ts` imports), filters `GLOBAL_TEST_RUNNER.tests` by
`name`, and sets `window.testsFinished` in `onFinish`. Check the TAP
plan: a filter that matches nothing still passes (`1..0`).

tapzero filters by itself, by a regular expression on test names
(`TAPZERO_NAME_PATTERN`), and fails a run where it matches nothing. In
Node, set the environment variable. In a browser bundle, put a line
setting `localStorage.TAPZERO_NAME_PATTERN` in front of the bundle;
this works for `test/index.ts` too.

### Browser test timeout budget

The tapout runner has a 5-second timeout (`page.waitForFunction` for
`window.testsFinished`). Its auto-finish detects completion by
watching for 1000ms of console silence, so the actual budget is
roughly 4 seconds of wall-clock test time. With many tests, the
safe approach is to signal completion explicitly:

```ts
import { GLOBAL_TEST_RUNNER } from '@substrate-system/tapzero'
GLOBAL_TEST_RUNNER.onFinish(() => {
    (window as any).testsFinished = true
})
```

Keep individual wait times short (20-30ms for groupTimeout tests)
and avoid unnecessary double-rAF waits. Many small waits accumulate.

### Accessibility and the host-is-textbox pattern

Because the host IS the textbox (ADR-018), `aria-*` attributes,
`spellcheck`, and `placeholder` written by the page author survive
re-styling -- `innerHTML` replaces children, not host attributes.

The `placeholder` attribute is synced to `internals.ariaPlaceholder`
via a MutationObserver. The CSS
`:empty::before { content: attr(placeholder) }` displays it.
`required` is synced to `internals.ariaRequired` by its effect; the
`required` attribute alone does not expose a custom element as required.
`readonly` is synced to `internals.ariaReadOnly` in
`updateEditable()`.

`internals` is private. A browser test reads it by wrapping
`HTMLElement.prototype.attachInternals` while its host is created
(`hostWithInternals` in `test/index.ts`).

Readonly hosts need explicit `tabindex="0"` because removing
`contenteditable` removes native focusability. Disabled hosts must
NOT get a tabindex. The `updateEditable()` function handles both.
It only adds a tabindex when the host has none, and only removes one
it added itself (`ownTabindex`) -- an author-written tabindex is
never touched. Once the page writes or removes `tabindex`, the
attribute is the page's: a `MutationObserver` on `tabindex` clears
`ownTabindex`, and the add and remove functions take its pending
records first and drop the record of their own write. Teardown removes
the element's own tabindex and the next setup adds it again, so a
tabindex that setup finds is the page's. No observer may watch a torn
down host (the Hegel leak probes count them).

### Module seams

`src/tokenizer.ts` and `src/live-preview.ts` are pure modules with no
DOM dependency -- they run in Node for server render and in the browser.
`src/selection.ts` requires a browser DOM (uses TreeWalker and
Selection API). All three are consumed by `src/element.ts`.

### Tokenizer and marked lexer

The tokenizer uses `Lexer.lex()` from marked with `gfm: true`. Offsets
are reconstructed by searching `value.indexOf(token.raw, offset)`.
The `__text__` vs `**text**` distinction comes from inspecting
`token.raw.startsWith('__')` on `strong` type tokens. Nested inline
tokens (e.g., emphasis inside strong) are not recursively emitted --
only the outermost token is returned to keep the flat list
non-overlapping.

When tokenizing fenced code blocks, `marked`'s `block.raw` may end
with a trailing newline (e.g. when followed by more content). The
close fence detection must skip empty trailing lines when looking for
the close fence line.

Lex through `lex()` in `src/bounded-lex.ts`, not `Lexer.lex()`. It
passes a `Tokenizer` subclass that skips a quadratic `marked` rule only
where it cannot match (emphasis with no closer in reach, a setext
heading inside a list item, the email lookahead with no `@`), so tokens
must equal `marked`'s. `test/live-preview.ts` checks that with a seeded
comparison; rerun it with many more cases after a `marked` upgrade or a
change to a bound. A bound must not read the rest of the string per
token (`includes`, `endsWith`): that is quadratic too, and `exec` counts
do not show it. Ask the whole source once in `lex()` instead.

`marked` joins the text lines of a list item one at a time and reads the
whole token again for each (`raw.endsWith`), so one long item is
quadratic. `text()` in `BoundedTokenizer` takes the whole run of lines at
once, where no setext underline is ahead; `textLinesEnd()` must stop at
every line another block rule would take. A line `marked` trims can end
in any Unicode whitespace, so the underline patterns there allow it.
Reference definition lines (`[a]: b`) in one item are still quadratic.

### Blocks and segments

`tokenizeBlocks` and `renderSegments` split the work by top-level block;
`tokenize` and `renderPreview` are their concatenations. A segment's
`start`/`end` are offsets in the value as given, but token offsets (and
`Block.tokenStart`) count a CRLF as one character. `renderBlock` in
`src/live-preview.ts` maps them to the given string (`rawOffsets()`)
before it cuts anything; new code there must not slice `value` with an
unmapped token offset.

A segment's markup does not always hold exactly the text of its range.
An indented code token takes the newline after its block. Code that
maps segments to DOM positions must not assume `textContent` length
equals `end - start`.

The plain-text safety net (ADR-027): `renderBlock` compares the text of
its markup (`markupText()` in `src/markup-text.ts`, no DOM) with the
value from where the markup started to where it stopped, in the value's
own offsets, and renders that slice escaped if they differ. So CRLF
offsets and a token past its block do not trip it. `markupText()` gives
`null` where it cannot be sure of the parser (an unknown named
reference, `&#0;`, a raw text element), which counts as a mismatch.
It runs on every block, so it must stay linear: find the next `<` and
`&` once each, not again from every character (escaped text is all
`&lt;`).
The net hides mapping bugs from every "rendered text equals the value"
test, browser Hegel suites included. The token-range properties in
`test/hegel/tokenizer.ts` and `test/hegel/fences.ts`, which check
tokens directly, are the oracle for mapping bugs. The differential test
in `test/live-preview.ts` fails if a segment with tokens falls back.

At the end of its input `marked` trims the trailing whitespace of a
list or HTML block and adds a newline (`- a ` has the raw `- a\n`).
`locate()` in `src/tokenizer.ts` finds such a block by its text before
that whitespace; never skip a block that `indexOf(raw)` misses. A
token's width must come from its own `raw`, never from a fixed prefix
(`# `, `- `): an empty heading or item has no space after its marker.
A reference link (`[x]`, `[x][y]`) has no `](`; its brackets pair up
like an image's alt text (`altEnd()`).

### Incremental tokenize and render

`retokenizeBlocks(previousValue, previousBlocks, value)` in
`src/tokenizer.ts` returns the blocks of `value`, of which the first
`head` and last `tail` are the old ones (the tail shifted) and were not
lexed. `rerenderSegments` in `src/live-preview.ts` keeps their markup, so
only the lexed blocks are rendered and highlighted (ADR-024). The full
render is the oracle: both must give exactly what `renderSegments` does.

The boundary rules (cases in `test/live-preview.ts`):

- Start at least one block before the edit, then go back to offset 0 or
  to a block that follows a blank-line block and starts with a
  non-whitespace character (indented or NBSP lines can join a list
  above).
- A blank-line block holds a whole blank line. `marked` can also make a
  `space` block of the whitespace that ends a non-blank line.
- Blank means `[ \t\n]` only here. An NBSP is text to `marked` except
  in its list rule.
- End after a lookahead block that is not all whitespace (`trim`, NBSP
  included). `marked` splits trailing blank lines off a list or HTML
  block at the end of its input.
- The lexed block and the old one must match, the slice must end on a
  line boundary (a block can end mid-line), and no setext underline may
  follow before the next blank line (it can reach back over several
  blocks).
- After three misses the step doubles, so an edit that reaches the end
  stays linear.

A full lex happens with no previous blocks, or when either value has
`]:` (a possible reference definition), an empty list item (`marked`
decides where it ends from text far below), a `#word` line with a
setext underline (`processHeading` reads it as ATX, so its inline tokens
can be found anywhere later), or `<a ` (`marked` carries `inLink` across
blocks until `</a>`, which turns off bare URL autolinks). A value with a CR is lexed incrementally
but rendered in full.

A change to `marked` or to block processing can need a new rule. The
differential test in `test/live-preview.ts` is seeded and short; raise
its case count and seeds in a scratch copy to hunt for gaps. Its values
must mostly stay clear of the full-lex cases, or it tests nothing. A new
rule needs its trigger common enough there that the test fails with the
rule disabled.

### Nesting cap and lexer throws

`MAX_NESTING` (100) in `src/bounded-lex.ts` caps how deep `marked`
recurses (ADR-027). Lists and quotes share one count: past it, the rest
of the containing list item or quote becomes one `too-deep` token, so it
has no tokens and renders as plain text. Emphasis and strikethrough
share another: past it, their markers are plain text. A new recursive
`marked` rule needs the same guard.

`marked` also throws on a few malformed inputs (to make it throw in a
test, use `'- : \n    > 1. \na|'`). `lexSource()` in `src/tokenizer.ts`
then lexes each run between blank lines alone, and a run that still
throws is one plain block. Every block of such a value has the shape
`unlexed`, and neither the incremental lex nor the Enter probe reuses
them. Deep nesting does not make `marked` throw.

### Splitting inline tokens from `raw`

The text of a link or image can hold `](` (a nested link or image, a
code span, an escape), so the first `](` in `raw` is not always the end
of it. `altEnd()` pairs brackets for images. The link branches still
take the first `](`, so a linked image (`[![alt](a.png)](b)`) splits
early.

### Block tokens and container mapping

Block tokens (heading, thematic-break, fenced-code, blockquote,
list-item, task-list-item) carry optional fields: `depth`, `lang`,
`ordered`, `checked`, and `children` (inline tokens within the block).

Container blocks (blockquotes, list items) strip their prefixes
(`> `, `- `, `1. `, continuation indent) before tokenizing children.
`processContainer` reads the blocks inside as a value of their own, then
maps every range to the containing value through a line map
(`buildLineMap` / `mapStrippedOffset`), so each level of nesting maps
once. This is per ADR-014. The stripped text is `block.text` for
blockquotes and `item.text` for list items.

A line map aligns each stripped line with its original line character by
character from the end: `marked` expands tabs (up to four spaces), adds
indentation and trims, so a prefix length alone can be negative.

`marked` does not keep `text` and the inner blocks' `raw` consistent for
quotes inside quotes (lazy lines, tabs): lines can be stripped twice,
garbled or added. So in `processContainer` an inner quote or list is
skipped unless each line of its `raw` ends the same line of the
container, and is aligned from `raw` when `text` does not hold it. An
inline search is cut off at its block's end. A renderer test on a few
fixed values does not find these; compare the text of `renderPreview`
with the value over many random container prefixes and tabs.

Task list checkbox markers (`[x] `, `[ ] `) are found in the item's
original `raw`, not in the stripped `text` -- marked strips them from
the text property.

Setext headings are excluded by checking `block.raw.startsWith('#')`.

`childStarts()` gives each block its start in the stripped text, so a
repeated one does not map onto the first copy. A checkbox takes no
line.

A comment over a line break takes in the container prefixes of its
later lines. A blockquote splits the comment's marker around its own
markers (`cutFromComments`), so it can have several; a list indent is
not a marker and stays inside. An inline token's text range does run
over the prefixes, and the renderer draws the parent's markers inside
it. Images over a line break have a text range and get no token in a
container.

### Live preview rendering of block tokens

`renderBlockToken` wraps the entire block in a span. Markers and
children are interleaved using an event-based approach
(`renderRegionWithChildren`). Children are rendered recursively,
supporting nested containers (e.g., blockquote within blockquote,
nested lists).
A quote has a marker and a child on every line, so never test each
marker against each child: find the ones that overlap a range with
`indexRanges()` / `overlapping()` (or `withoutAll()`), or a long quote
renders in quadratic time. `test/live-preview.ts` counts array work for
this. A child that runs over lines holds the container's
prefixes, so those markers are passed down and drawn inside it. A token
range therefore can contain a parent's marker; its own markers do not
overlap it.

### Live preview re-styling

Re-styling replaces the changed blocks of the host with the span markup
of `renderSegments()`. A write destroys nodes, so caret position must be
saved/restored by character offset (via `src/selection.ts`). Re-styling
is batched to `requestAnimationFrame` and suppressed during IME
composition.

A selection has a direction: `saveCaret()` records `backward` and
`restoreCaret()` rebuilds it with `setBaseAndExtent`. Pass the whole
saved state back; a copy of only `start` and `end` comes back forward.
Do not restore with `addRange`, which has no direction.

Any code path that changes the host's displayed text must call
`applyPreview()`, the per-host function inside setup in `src/element.ts`
and the only writer of the host's children. Do not set
`host.textContent` or `host.innerHTML` elsewhere. This includes form
lifecycle callbacks (reset, restore), the value setter, undo/redo and
list edits. A path that needs a particular selection calls
`applyPreview()` and then `restoreCaret()`.

`restoreCaret()` sets the selection, which focuses an editable host. To
put back a caret that was saved from the host around a write, use
`keepCaret()`: it keeps the offsets and leaves focus where it is. A
re-style can run after the user has moved to another control. On an
unfocused host `keepCaret()` cannot keep a backward direction, as
`setBaseAndExtent()` and `extend()` both focus the host.

`serializeNodes()` in `src/serialize.ts` (needs a DOM) turns host
nodes back into `renderPreview()`'s format, sharing its escaping. Do
not compare with `innerHTML`, which escapes differently. Browser tests
check `serializeNodes(el.childNodes) === renderPreview(el.value)`
after an edit; a change to the markup format must change both.
Highlighter output is not normalized: Prism leaves `>` and `"`
unescaped, so a highlighted block does not string-match the serializer.

Each host caches the value and segments it last rendered, and
`patchHost()` in `src/patch.ts` diffs that against the new segments
(ADR-023). The cache describes the DOM only while every write goes
through `applyPreview()`. A highlighter install or notification clears
it, so the next re-style covers the whole host.

The diff keeps an unchanged prefix (same range and markup) and suffix
(same markup, range shifted by the change in length). The segments
between are the dirty range. Three rules widen or place it:

- DOM offsets come from the text length of the segments' markup, not
  from their value ranges, because the two can differ (see Blocks and
  segments). The length is that of the parsed markup: a highlighter's
  output can hold `>` in an attribute or an astral numeric entity, so
  never measure markup with string operations. `patchHost()` keeps the
  lengths per render and parses only changed segments. The end is measured from the back of the host, so it holds
  whether the DOM has the old text or the new.
- A `MutationObserver` (`watchEdits()`) records what the browser or page
  changed since the last render, and those nodes join the dirty range.
  Without it, an edit that leaves the markup equal (pasting the same
  text over a span, replacing `textContent` then resetting) would keep
  the broken nodes.
- Both ends must lie between top-level nodes or inside a top-level Text
  node (`findBoundary()` in `src/selection.ts`). An end inside an
  element takes in the neighbouring segment. This is why a deletion
  never leaves an emptied span.

The range is written only if it does not already match (ADR-022). An
empty Text node serializes to nothing, so a range that holds one never
matches: Chromium leaves one when `execCommand('insertText', false, '')`
empties the host. Otherwise `applyPreview()` cannot be relied on to reset the selection or to
replace nodes. The markup is parsed by `parseMarkup()` and serialized
for that comparison. The serializer must keep writing every attribute,
or a highlighter change that only touches `style` or `data-*` would be
skipped.

The HTML parser does not keep every character: it drops U+0000 from
text and reads `&#0;` as U+FFFD. `parseMarkup()` in `src/patch.ts`
parses with a stand-in for U+0000 and puts it back, so parse segment
markup only through it. It also applies the page's Trusted Types policy;
where the page refused that, `applyPreview()` writes plain text with
`showPlain()` and nothing is patched. The server render is exempt.

Patching leaves neighbouring Text nodes unmerged, so do not assume a
run of plain text is one node.

A randomized test comparing the DOM with `renderPreview()` should still
check that the render keeps the value's text first and skip a value it
does not, so a new render gap fails one property, not all of them.

### Foreign DOM writes

A page's own write to the host's children is adopted by
`adoptForeignWrite()` in `src/element.ts`: its own undo step, no `input`
event. It tells a write apart by `committed`, the host text as of the
element's last edit. `applyPreview()` and `commitInput()` set it; a new
path that lets the text change must set it too, or its edit is adopted
as a second step.

`watchEdits()` posts a task, and the re-style frame, `beforeinput` and
`keydown` adopt as well. A page can write and then act before that task,
so the members that read or edit the text call `adoptBeforeUse()` first;
a new one must too. Never adopt from a microtask or the observer
callback itself: with real input, microtasks run between a page's
listeners and the element's `input` handler (React listens in capture at
its root), so typing would be read as a foreign write and escape the
`maxlength` cut. Script-driven tests cannot reproduce this.

### IME composition

While `composing` is set, the element's own paths must not write the
host's children or selection: check it again inside a queued callback,
not only when queuing. The maxlength cut waits for the end, so
`lastHostText` stays at the text the composition started on and no
over-limit value is pushed to history.

`compositionend` may never come. `endComposition()` also runs on blur
and when the host is disabled or made readonly. A new way to lose focus
or editability must call it.

The line end cannot be put back during a composition, so a line break on
the last line is two newlines in Chromium. `dropDoubledBreak()` takes the
second one out by its character alone, which keeps the nodes of the
composition. It shows only with `src/index.css` loaded.

In a test, `userEdit` between synthetic `compositionstart` and
`compositionend` stands in for the IME's update. In a Hegel model, a
composition lives only on a focused, editable host. The
`compositionend` handler can write (the maxlength cut), so a test that
records writes during a composition stops before dispatching it.

### Line end `<br>`

After setup, the host's last child is a `<br>`, the line end, for every
value including the empty one (ADR-026). It gives a final newline a line
to draw, so Chromium neither doubles an Enter at the end nor drops a
final newline when the empty last line is typed on. It has no text, so
`value === textContent` holds. `keepLineEnd()` makes it in the HTML
namespace, as an XML document's `createElement('br')` is no line break.

- It is outside every segment. `applyPreview()` adds it after
  `patchHost()` or `showPlain()`, `patchHost()` ends its range before it
  (`contentEnd()` in `src/selection.ts`), and `findPosition()` puts a
  caret at the end of a value that ends in `\n` before it.
- Typing on the last line removes it. `commitInput()` restores it at
  once through `edits.quietly()`, because the next key can come before
  the re-style. Any new path that lets the browser edit must do the
  same.
- An empty host does not match `:empty`. `syncEmpty()` sets the custom
  state `empty`, and the placeholder rule is
  `:is(:empty, :state(empty))::before`.
- Tests that walk the host's children use `contentNodes(el)` and
  `innerBreaks(el)` in `test/index.ts`, never `el.childNodes` or
  `el.lastChild` directly.
- It works per block. An author style that makes a span a block (the
  demo's `.md-fenced-code`) ends a block inside the span, and an Enter
  at the end of that span still doubles (ticket 05).

### Code highlighter seam

`useHighlighter()` and the `Highlighter` type live in
`src/live-preview.ts` and are re-exported from `src/element.ts`. The
installed highlighter is module-global (one per page / Node process),
so every test that installs one must call `useHighlighter(null)` before
it ends. `renderPreview` calls it only for fenced code with an info
string, passing the first word of `tk.lang` (the tokenizer keeps the
whole info string).
A throw from `highlight()` counts as `null`; any new call of it must
catch too, or one bad grammar stops every re-style.

The highlighter is given the value at the fence token's `text` range.
For an unclosed fence (one marker) that range runs to the end of the
block, so to the end of the value. `processCode` in `src/tokenizer.ts`
decides what closes a fence by `marked`'s rule (same character, at
least as long as the opening, then only spaces or tabs), and must keep
matching it: a line of code read as a closing fence ends the span early.
It also handles indented code, a `fenced-code` token with no markers whose
`text` is the whole block, the newline after it included when `marked`
puts it in `raw`. Do not assume `markers[0]` exists. Token offsets count
a CRLF as one character, so this range is short for CRLF values, like all
other markup.
The highlighter gets the code with LF line ends, and `restoreLineEnds()`
puts the value's own back into the text of the returned HTML.

A fenced block in a list item or blockquote is a child token
(`processNestedCode`), with `lines`: the code, one range per line, without
the container prefixes (a list indent is not a marker, so the text range
alone cannot give the code). The highlighter gets those lines joined with
LF, and `replaceNewlines()` puts each line end and the next line's prefix
(the ancestors' markers drawn as markers) in place of each newline of the
returned HTML. So prefixes can sit inside a highlighter's span. Indented
code in a container gets no token. A new range on `Token` must be mapped
in `mapToken()` and `rawToken()` too.

`renderHeld()` draws each ancestor's marker as a span of its own. Two
quotes' markers can touch (`> > `), and one span over both differs from
the render with no highlighter.

Each markdown area follows the installed highlighter through
`watchHighlighter()` (internal to `src/live-preview.ts`, not re-exported):
it subscribes `scheduleRestyle` to the current highlighter's `subscribe`,
drops the old subscription when `useHighlighter` installs another, and
unsubscribes on teardown. A notification re-styles through
`scheduleRestyle` -> `applyPreview`, so it inherits caret restore and IME
deferral and pushes no history and fires no events.

A notification skips a watcher removed earlier in the same round, and
reports a watcher's throw with `reportError` (a microtask rethrow where
Node lacks it) instead of stopping. A watcher whose first call throws is
not registered. To test a reported error, replace `reportError` and
restore it: tapout's own `error` listener runs before any the test adds,
even with `preventDefault()`, and fails the run.

Many browser tests leave hosts connected, and every connected host
subscribes too. A test that counts subscribers must count relative to
the number already subscribed.

### Setup teardown in microtags

microtags IGNORES a function returned from `.setup()`. Register teardown
with `ctx.onCleanup(fn)`. It runs one microtask after the host is
removed (so a same-tick re-insert keeps its setup); tests that check
teardown must `await` a couple of microtasks after `el.remove()`.

The setup body runs inside `runSetup()` in `src/element.ts`. It registers
the release of each listener, observer and watcher through `onRelease`
right after creating it, not in one cleanup at the end, so a setup that
throws partway releases what it made. `runSetup()` then removes
`contenteditable` and the members setup defined on the host
(`HOST_MEMBERS`; add a new one there), reports the error with
`reportError` instead of throwing, and runs setup again at the next
highlighter change. Effects from a failed run stay with microtags but
read no signal. Anything setup takes from the host or a WeakMap (early
props, `wasSetUp`) must be given back by a release while `complete` is
false. To fail a setup in a test, install a highlighter whose
`subscribe` throws, and replace `reportError` for the test.

Teardown aborts the setup's signal (`listeners`), which removes its
listeners, and disconnects the `placeholder`, `watchEdits()` and
`tabindexWrites` observers. It also records the default reader in
`wasSetUp`, along with the `UndoHistory` instance and a reader for the
custom validity message (kept across reinsertion, as on a textarea).
State the next setup must keep goes there too. Setup reuses that
history when its current value matches the host text and ends the open
typing group. The disconnected `value` setter still clears that same
history. A test of that must assign the current value: a different one
fails the text match anyway.

The match is on text alone, so a write that changes the text without
touching history (`setRangeText`) makes the next re-insertion start a
new history.

Teardown also cancels the pending re-style and drops what `watchEdits()`
saw, so it drops the render cache (`rendered`) too: a browser edit made in
the frame of the removal is in no record, and the next write (a `value`
set while disconnected, or the next setup) must patch the whole host.
Whatever drops `watchEdits()` records without a render must do the same.

### Prism adapter and the global `Prism`

`src/prism.ts` is the opt-in `/prism` entry. It is the only module
that imports Prism, and it imports `prismjs/components/prism-core.js`,
not `prismjs` (the main file bundles several grammars). Never import
it from `src/index.ts`, `src/element.ts` or `src/live-preview.ts` --
the main entry's build must stay Prism-free.

Prism v1 grammar files (`prismjs/components/prism-*.js`) write into a
global `Prism` and do not load their own dependencies. The adapter sets
`globalThis.Prism` and `Prism.manual = true` at import time, so a
loader must run after the adapter module is imported, and must load
dependencies itself (`clike` before `javascript`). The bundled Node SSR
suite relies on the adapter for that global; in its CJS bundle the
dynamic `import('prismjs/components/...')` becomes a lazy `require`, so
use package specifiers, never paths derived from `import.meta.url`.

`Prism.languages` is process-global and shared across tests, so a
grammar loaded by one test is visible to the next. The adapter tracks
readiness per `prism()` instance (a name highlights only after that
instance's own loader settled), which keeps "not loaded yet" tests
deterministic regardless of test order.

Prism's `util.encode` rewrites every U+00A0 to a plain space, so raw
`Prism.highlight()` output breaks ADR-019 for values with NBSPs. The
adapter re-inserts them after highlighting by walking the HTML (tags
skipped, an entity counts as one character). Any new adapter must check
its library for similar normalization of the input text.

A name is ready only when it is an own key of `Prism.languages` holding
an object: the object also answers for `Object.prototype` names and holds
its own helper functions. Do not require the key to be new after the
loader, since an already imported grammar module does not register again.

`restoreNbsp` must advance on any HTML, so a `<` or `&` that does not
start a whole tag or entity is one character of text. A listener error
goes to `reportError`, or to `console.error` in Node.
### Build and `dist/`

`dist/` must hold one instance of each module per format and variant,
because `live-preview` holds the installed highlighter. `build-esm:min`
uses `--splitting`, so `dist/*.min.js` import hashed `chunk-*` files.
`scripts/build-cjs.mjs` keeps sibling imports as `.cjs` requires and
bundles `marked`, which is ESM-only.

Formats differ per build (ADR-031): no `.cjs` for the client and hydrate
entries (`esmOnly` in `scripts/build-cjs.mjs`), no `.min.js` for the
server ones (the `grep` in `build-esm:min`). An entry with no `.cjs` needs
its own `exports` key with only `import`, or `./*` sends a `require` to a
missing file. A new entry goes in the right list, and `SERVER_ENTRIES` in
`test/dist.ts` if it is a server one.

`npm run test:dist` (`test/dist.ts`) builds, then loads every exports
target in a fresh Node process, with `require(esm)` off for `require`.
A new runtime dependency must load that way or be bundled.

`scripts/build-cts.mjs` writes a `.d.cts` for each `.cjs`, from its
`.d.ts`, by rewriting the import lines. In `exports`, `types` goes inside
each `import` and `require` target, never beside them: a shared `.d.ts`
is an ES module to TypeScript, and a CommonJS consumer then fails under
`module: node16`. `typeErrors()` in `test/dist.ts` type-checks a consumer
that exists only in memory; use it for any check of the built types.

### Signal engine and entry modules

The component lives in `src/element.ts`, which imports `define` and its
types from `microtags/generic`, never from `microtags` (that entry has
alien-signals built in and registers it). `src/index.ts`, the default
entry, imports `src/engine.ts` first, which registers
`@preact/signals-core` with `signals()` from `microtags/signals/preact`,
then re-exports the element module, with `MarkdownArea` taken from
`src/render-statics.ts`. Keep that order: the element
module's `define()` upgrades hosts already in the page, and with no
engine microtags throws "no signal engine". New component code goes in
`src/element.ts`; the entries hold nothing else.

`@preact/signals-core` is external in the CommonJS build, as
`microtags` is, so a consumer shares the app's copy; two copies are two
engines and microtags throws. The `/min` files bundle their own copy
and cannot share one. A test of the default entry's engine registers the
app's `@preact/signals-core` after importing the entry and checks it
does not throw (`test/dist.ts`). `src/engine.ts` must not import
`@preact/signals`: it loads the Preact runtime and still passes that
engine check. `printPreactFiles()` in `test/dist.ts` catches it, reading
source maps too, since a bundled copy loads no file of its own.
A host present before the import is
made by `test/_early-host.ts`, imported ahead of the entry in
`test/preact.ts`. That one upgrades on the app's engine, so it cannot
show that the default entry registers its own before `define()`;
`test/_early-default-host.ts` does, in `test/index.ts`, a bundle that
registers no engine. Its test must check something only a set-up host
does (a `value` write reaching `textContent`): the prototype's early
accessors answer `value` without setup.

`src/generic.ts` (`/generic`) re-exports the element module and
registers no engine; the page registers its own first. All entries
must export the same names, so a new export goes in `src/element.ts`,
never in an entry. The `./*` export publishes every `src/*.ts`
module, so a new one is a public subpath and the dist suite loads it
with no engine registered. Engine checks in `test/dist.ts` each run in
a fresh process, since a process holds one engine; `alien-signals` is a
dev dependency for them and must stay the copy microtags resolves.
`test/preact.ts` imports `test/_app-engine.ts` first, which registers
the app's `@preact/signals` the way a Preact SPA does; the default
entry then registers the same engine again, which must not throw. Keep
that import ahead of `_early-host` and the entry. A test there can
define its own component with `define` from `microtags/generic` and
drive it with a raw `@preact/signals` signal.

`test/generic.ts` (`test:generic`) runs `/generic` on alien-signals,
registered by `test/_alien-engine.ts`, imported ahead of
`src/generic.ts`. An engine is page-global, so a suite on another
engine needs its own bundle and script; never import an entry that
registers an engine into it. Without the engine import, every host
fails to set up, which is a quick check that the suite depends on it.

### Builds and export conditions

`.` and `./generic` each resolve to a server, client or hydrate build by
export condition (ADR-031). The client entries are `src/index.ts` and
`src/generic.ts`, the server ones `src/server.ts` and
`src/generic-server.ts`, the hydrate ones `src/hydrate.ts` and
`src/generic-hydrate.ts`. Server and client have the same contents, so
change both; hydrate is the same without `src/render-statics.ts`.

`src/element.ts` must not import `microtags/render-support`, nor
`src/render-statics.ts`, which adds `render` and `renderParts` and
registers render support. The entries export its `MarkdownArea` by name,
which wins over the one from `export *`. Code the element and the server
render share goes in a module of its own (`src/default-text.ts`), not in
an export of `src/element.ts`, which every entry would publish.

Order the conditions in `package.json` with care: the first match wins.
`workerd` precedes `browser` because Wrangler sets both. `test/dist.ts`
runs each condition with Node's `--conditions` flag. Its sweep of the map
reads `import`/`require` keys under a condition as the ways to load it.

`test/hydrate.ts` (`test:hydrate`) imports the package by its own name, so
that esbuild's `--conditions` applies; a `../src` import would skip the
`exports` map. It therefore needs `dist/`, which its script builds.
`test/_package.d.ts` types that name, because `test:types` runs before
any build: a new member the suite uses goes there.
`test/build-hydrate.mjs` renders the page's markup with the server build
and embeds it with `define`.

### Demo and README loaders stay in sync

`example/index.ts` installs the Prism adapter with the same language
loaders the README's code highlighting section shows. Change both
together. The demo imports `prismjs/themes/prism.css` for token colors;
the library stylesheet has none. To check the demo by script, set
`value` and then make one edit with `execCommand('insertText')` --
inserting text containing `\n` that way can drop the newlines.

### Server render with microtags

`MarkdownArea.render({}, { children: 'markdown text' })` passes the
default value through the `children` option. `renderRecord` in
`src/render-statics.ts` turns it into the same span markup the browser would.

Do not add `.render()` to the builder, or a `renderParts` static that a
host's `constructor` can reach: microtags would fill a blank host with
its output and drop a whitespace-only default (ADR-010, ADR-017). Setup
runs inside `.setup()` for hosts already in the page, so module constants
that setup reads must be declared above the builder chain.

One leading newline is dropped from markup, once. Server markup whose
text still starts with a newline begins with the `TRIMMED_MARK` comment,
and `readText()` then drops nothing. A fallback textarea's
`defaultValue` is never trimmed; the parser did that.

### Adding new Node test suites

Add a script like `test:tokenizer` in package.json using the same
esbuild pattern as `test:ssr`. Add it to the `test` script chain.

Bundled node suites must not resolve paths from `import.meta.url`
directly: the `--format=cjs` bundle emits an empty `import.meta`, so
derive the path from `process.cwd()` instead.

Do not write tests that assert README or other documentation text.
Validate documented examples by exercising the same calls through the
public API in `test/index.ts` (browser) or `test/ssr.ts` (Node).

### fast-check property suites

The real-input suite is on `wip`: `test/prop/real-input.mjs`, its page
`test/prop/real-input.page.ts`, and `test/prop/real-input-repro.mjs`.
`npm run prop:real-input` compares a `<markdown-area>` with a
`<textarea>` under real Chromium input: Playwright sends keys, IME
compositions and clipboard events through CDP. The header of
`real-input.mjs` lists its environment variables (`RUNS`, `SEED`,
`MODE`, `REPLAY`). It answers its page by route interception, so it
binds no port and can run beside a tapout suite.

It is not part of `npm test`: on the `src/` of 0.0.12 it finds
mismatches within a few cases. `SURVEY=1` tallies the kinds and never
fails. `npm run prop:real-input:repro` runs one fixed case per finding;
a `not ok` there is an open finding, and the script still exits 0.
Triage a mismatch as a Hegel failure is triaged: a defect in `src/` or
in the suite's own model, never a weaker check.

`npm run lint` skips `.mjs` files. Lint these with
`npx eslint test/prop/`.

The other fast-check suites are on no branch that `wip` or `main`
descends from. They are on `proptest-discovery` and on three branches
cut from it, each with commits the others lack: `prop/host-pipeline`,
`prop/incremental` and `proptest-discovery-04-srt-oracle`. None has a
worktree; add one with `git worktree add` to work on a suite, and
remove it afterwards.

Never `git merge` one of them into `wip`, nor `wip` into one of them.
They fork from 0.0.3 and hold, commit by commit, the fixes that `main`
took as squashes, so a merge conflicts in most of `src/`.
`git merge-tree --write-tree --name-only wip <branch>` lists the
conflicts and touches nothing.

To bring a suite to `wip`, take its files, not its history, as the
real-input suite was: `git checkout <branch> -- test/prop/<file>`, then
add a `prop:*` script. `fast-check` is already a dev dependency. A
suite imports `../../src/*` modules by name, so check that each still
exists.

### Constraint validation

`updateValidity()` runs after every value change (input, value setter,
reset, restore) and after constraint attribute mutations. It uses
`internals.setValidity()` with the host as the validation anchor.
Priority order: customError, valueMissing, tooShort, tooLong.

Effects on the `required`, `minlength` and `maxlength` attributes
recompute validity as they are written.

Maxlength enforcement on user input is in the `input` handler, not
`beforeinput` -- the handler checks the new textContent against the
limit, truncates if needed via `applyPreview()`, and either
suppresses or dispatches the re-dispatched `input` event depending
on whether the value actually changed.

Both `disabled` and `readonly` form-associated custom elements are
barred from constraint validation by the browser -- matching native
`<textarea>` behavior. `checkValidity()` returns `true` for both.

### Browser test completion

The tapout runner's auto-finish heuristic (console.log silence
detection) is unreliable when tests call `reportValidity()` or other
APIs that trigger `console.error`. The test file registers a
`GLOBAL_TEST_RUNNER.onFinish()` callback that explicitly sets
`window.testsFinished = true` to bypass this. Keep this callback
when adding tests.

### Hegel browser suites

`npm run test:hegel:browser` runs every suite; the header of each
`test/hegel/*.entry.ts` names the command for one suite. They run
through tapout on port 8123, so run one at a time, never beside
`test:browser` or `test:preact` (the port-clearing note below applies).
They stay out of `npm test`; run them on their own, for example before a
release.

- `build-browser.mjs` inlines Hegel's wasm, as tapout serves only the
  bundle. Pipe it into `scripts/tapout.mjs`, like the other browser
  suites, so a run waits for port 8123. Always pass `-t`, so a long silent shrink is not taken for the
  end of the run.
- tapout fails a run on a `console.error`, a page error, or console text
  holding `Error:`, `Failed` or `FAIL`, and it crashes on any console
  warning. A suite must not provoke one (`addRange()` on a detached
  range warns).
- tapout's page ends a run at the first `window` error, even a cancelled
  one, so the bundle runs the suite in an iframe. `preventDefault()` on
  an injected fault's `error` event is enough there. Do not load a suite
  straight into tapout's page.

A property over fixture pages (`test/hegel/pages.ts`) opens its pages
once, in the first case, as each one loads the whole element. The page's
`errors` and `violations` add up over the cases, so after a first one
every case fails and Hegel shrinks to an empty value: look at the
message, not at the shrunk value.

A probe that counts the listeners `src/` adds must patch
`EventTarget.prototype`, not the document object: `src/` calls the
prototype's (ADR-033), so a patched document counts none.

A Hegel rule rejected (`assume`) after it edited the DOM still has the
invariants checked, so put the host back to the model before rejecting.

`src/` calls a member of `document` from its prototype, so a probe that
counts listeners must wrap `EventTarget.prototype.addEventListener`, as
`test/hegel/machine.ts` does. One put on `document` counts none.

### Hegel Node suite

- A process holds one signal engine, and the ESM, CommonJS and `/min`
  builds each bring their own. The dist equivalence properties in
  `test/hegel/render.ts` load each build in a worker thread of its own,
  and `everyBuild()` fails a property that would run over no build.
- The scale probe in `test/hegel/tokenizer.ts` judges growth, the CPU
  time of the largest size against a quarter of it, not a wall-clock
  bound: the same render takes twice as long while other work loads the
  machine.
- A generator that rejects most draws (`assume`, `filter`) fails on some
  seeds with Hegel's filter health check. Build the case instead.

### Prevented keydowns

The host `keydown` listener returns first thing when `defaultPrevented`
is set, so a capture-phase widget can own a key. Keep any new keyboard
behavior below that guard. A synthetic `KeyboardEvent` needs
`cancelable:true`, or `preventDefault()` does nothing in a test.

### List continuation and exit

The Enter handler in `src/element.ts` intercepts Enter (without
Ctrl/Meta) to continue or exit lists. `listEnter()` in
`src/list-enter.ts` decides, and `marked` is the judge: a loose regex
(a bullet or 1-9 digits, then a space or tab) only gates the lex. The
caret line must be the first line of a `marked` item, the next marker
comes from that item (a task box only when `marked` says task, so a
bare `- [ ] ` continues as `- `), and the edit is taken only if it adds
exactly one item next to it, or removes an item `marked` reads as
empty. Anything else is left to the browser. It lexes the same bounded
window as the fence probe (`localWindow()` in `src/tokenizer.ts`), but
that window is chosen for the value before the edit: a new item can
take in the lines under it, and a selection can break a fence. So when
the edited window's last block differs from the old one, it lexes the
whole value. `test/tokenizer.ts` compares windows with the full lex.
After a paragraph an empty new item reads as a setext underline, so
Enter just after the marker of such an item does nothing. Whether the
caret is in fenced code is `inFencedCode()` in `src/tokenizer.ts`: it
puts a private-use character at the caret and asks `marked` whether a
fenced `code` token holds it, so a fence inside a list item or
blockquote counts and an indented (4+ spaces) fence-like line does
not. A mark in front of a line's `>` or list indent takes the line out
of its container, so `probeFence` asks again just after that prefix
(for an empty line, behind the next line's indent). A position outside
the value is in no fence. Do not go back to matching fence lines by
hand or from the tokenizer's tokens: it gives fenced code in containers
only where it can map the block, and indented code there not at all.

Enter checks for a list continuation before probing for a fence. The
probe uses the last render's block boundaries, refreshed incrementally
when the host text has changed. It restarts at the same safe boundary
as the incremental tokenizer and stops after a nonblank lookahead
block on a line boundary. Without usable cached blocks it lexes the
whole document.

`inFencedCodeFull()` is the oracle for the bounded probe
(`src/fence-probe.ts`, `src/fence-window.ts`). The differential test in
`test/tokenizer.ts` separates values with blank lines, so it does not
notice a stale block list; that has its own case.

List edits are applied directly (not via `execCommand`): the value
is rebuilt, innerHTML set via `renderPreview`, caret restored, and
the change pushed to history as `'other'` kind (always a separate
undo group). The `dispatching` flag and manual `input` event
dispatch follow the same pattern as `applyHistoryEntry`.

`applyListEdit` stores the post-edit caret (`newPos`) in its own
history entry, like every other push, and passes the pre-edit selection
to `history.push()` as `before`. Without it, undo would restore the
caret of the prior entry (e.g. 0,0 after a `value=` reset), not the
user's actual pre-edit selection.

Do not add a flag that makes `scheduleRestyle()` return early without
also guaranteeing it gets cleared -- a stuck flag silently stops all
later re-styling. `preventDefault()` on the Enter keydown is enough to
stop the browser inserting its own newline; dispatched keydown events in
tests have no default action at all.

The Enter handler reads the whole line: the item `marked` reads there
decides the next marker, and the text after the marker, before the
caret and after the selection (to the next `\n`), decides whether an
empty item is ended. Lines `marked` reads as thematic breaks
(`* * *`, `- - -`) or indented code are not list items. Any Enter
during IME composition (`isComposing`, the `composing` flag, keyCode
229) is left to the browser. To simulate a caret position in tests,
set `value`, `focus()`, then `setSelectionRange()` before dispatching.

The combined Hegel machine predicts each Enter with `enterExpected()`
in `test/hegel/machine.ts`, which asks `marked` over the whole value
through `test/hegel/_lists.ts`, as the list Enter properties in
`test/hegel/commands.ts` do. Change it with the Enter rule, or the
machine fails.

### Browser test tapout timeout

With many tests, the 15-second default tapout timeout is
insufficient. The package.json `test:browser` script uses
`-t 120000`: the suite takes about a minute on a loaded machine. If
tests are added, verify this is enough. A run that ends with `Tests timed
out` and no `not ok` reached the limit.

`test:browser` and `test:preact` pipe the bundle into
`scripts/tapout.mjs`, not into tapout. It waits while something answers
on port 8123 (up to 30 minutes), runs tapout with the same arguments,
and runs it again only if tapout died on `listen EADDRINUSE`, before
any test ran. A test failure is never run again. Pipe any other bundle
into it the same way to wait for the port instead of failing.

### Port 8123 conflicts

Port 8123 is used by the tapout test runner. External tools
(Playwright-based MCP plugins, other Claude sessions) can hold or
interfere with this port. Never kill the holder without looking: it is
often another worktree's test run, which then fails with `Killed: 9`
and no failing assertion. `lsof -a -p <pid> -d cwd` says whose it is.
Wait for another worktree's run to end; kill only a stale process of
your own. The port can be taken between a free check and tapout's bind,
so wait and run again on `EADDRINUSE`.
interfere with this port. Before running browser tests, check the
holder (`lsof -ti:8123`). Kill it only if it is a stale process of
this worktree; otherwise wait (see "Tapout port contention").

### Selection API and formatting

`selectionStart`, `selectionEnd`, `setSelectionRange()`, `select()`,
and `setRangeText()` are defined as `Object.defineProperty` on the
host in `src/element.ts`. They use `saveCaret` / `restoreCaret` from
`src/selection.ts` for character-offset-based DOM selection.

`setRangeText()` follows Web IDL: an arity or `selectMode` error is a
`TypeError` thrown before anything changes. The new selection is measured
with the replacement as given, before its CRs normalize, then clamped to
the value, as Chromium's textarea does. Test it against a live
`<textarea>` on the same page, not hand-written offsets.

Each host keeps its own selection, as a textarea does. `selection` in
setup follows the document selection only while the host has focus
(`rememberSelection()` on `selectionchange`, and once more on `blur`).
`getSelection()` reads the live selection when focused and the stored
one otherwise. Write it with `setSelection()`, which touches the
document selection only on a focused host: adding a range to an
unfocused editable host takes focus. `select()` is the exception and
focuses, as on a textarea. The `focus` listener puts the stored
selection back, direction included, unless a selection the page placed
in the unfocused host is what focused it. Chromium's `focus()` puts a
caret at offset 0 before the `focus` event, so the listener keeps a live
selection only when it does not end at 0. A value set on an unfocused host
moves its caret to the end, as on a textarea. A test that needs the
document selection in a host must `focus()` it before setting the
selection.

Format commands (ADR-030, ADR-034) are pure transforms in `src/format.ts`, in
the `FORMATS` map keyed by `FormatCommand`. `format()` and the shortcuts
(`SHORTCUTS` in `src/element.ts`) both call `runFormat()`, which
hands the result to `executeFormat()`: maxlength, focus, preview,
selection, form value, history, `input`. A result with the same value and
another selection (a step out of a run) only gets focus, `setSelection()`
and `formatsMayDiffer()`: no write, no history, no `input`. So does one with
a new `pending` list. A new command is a new map
entry plus a row in the README's command table. Like
`applyListEdit`, `executeFormat()` passes the pre-format selection to
`history.push()`, so undo restores the selection the user had before
formatting. It returns `false`, without taking focus, for a result with
the current value and selection.

The line commands are in `src/line-format.ts`. A `LineMarker` describes
each one, and its `has` pattern and `LIST` must agree on what a marker
is, task box included. A list marker goes after the line's indent, to
keep nesting; `### ` and `> ` go at the line's start. A selection that
ends at the start of a line does not touch that line.
Blank lines are skipped, but for a bare caret on a line of only spaces
and tabs (`onEmptyLine`), which gets the marker. Another whitespace
character (NBSP) must not count there: `has` allows only spaces and tabs
before a marker, so the command would be unlisted and would write twice.

An edit that can start on an unfocused host must focus it before the
write. The `focus` listener resets `quietValue` to the current text, so
focusing afterwards (or letting `restoreCaret()` do it) loses `change`.
Then store the selection with `setSelection()`: a detached or hidden
host cannot take focus, and `rememberSelection()` skips it.

An inline command on a selection is in `src/inline-format.ts`. Whether
the format comes off or goes on is the answer of `activeFormats()`; never
test for markers around the selection there. A bare caret goes to
`leaveInline()`, which takes its runs from `runsAtCaret()`, as the listing
does. Only a caret with no such run sets or drops a pending format, which
the transform returns as `pending` (see "Pending formats").

- `unwrap()` goes before `takeOff()`: `marked` can pair a literal marker
  character in the selection, or next to it, with the new markers
  (`**X***` for `X*`, `*_a_*X` for `_a_`), and the runs alone then take
  off the wrong pair. It counts only as the exact inverse of a press, and
  only where the selection does not touch two runs of the kind: all of
  `**a** **b**` gives `a b`, not `a** **b`.

- No rule here is enough to say where a marker works (`x**"a"**y` is
  plain text, and `marked` misreads some nested runs), so `rewrite()`
  makes candidates and `firstToggled()` takes the first that `marked`
  reads as meant. A new way to place markers is one more candidate.
- A new run that crosses another format splits that format first, then
  itself. It never splits a link, a code span or an image: turning a
  format on takes all of it in. `code` ends the other format instead, as
  markers in code are plain text.
- `Inline.isText` marks the characters that are not whitespace or a
  marker of a format or link. Work out ranges on text, and move them out
  over markers only when writing. The text of a run over lines holds
  container prefixes (`isBlockMarker`), where no marker may go.
- `__` does nothing inside a word, so `underline` there loses the whole
  run, or gets plain markers. A test over all four commands must select
  whole words. In code, too, markers are added as plain text. `unwrap()`
  takes them off on the next press, though the command is not listed: it
  is the one case where an unlisted command removes. `code` has none.
- A run cannot cross blocks: `textOfBlocks()` cuts the text at the
  `edges` of block tokens and at blank lines, and `makeRuns()` writes a
  run in each part. Block markers are no text there, nor in
  `withoutBlockMarkers()` in `src/active-formats.ts`. The two must agree,
  or a listed command does nothing.
- Cut a token's own `markers`, never `text.end` to `end`: the text of a
  code span in a quote can end on the line above its closing marker, with
  the quote's prefix between them.
- Index characters by UTF-16 unit: `Array.from(string)` splits by code
  point and shifts every offset after an emoji.

The toggle properties in `test/hegel/commands.ts` state the rule without
the transform. `formatModel()` in `test/hegel/machine.ts` calls the
transform, as that suite checks the state around it. Only the `link` rule
is stated there on its own.

A transform on whole lines uses `lineStart()` and `lineEnd()` in
`src/line-format.ts` (`src/format.ts` imports it, so the other way round
is a cycle). A newline that ends the selection does not select the
next line, but the new selection keeps it, so that the same command
again sees the same lines. A transform that must know the block at the
selection asks `tokenize()`, not the lines around it: the lines between
two fenced blocks also have a fence above and below. Fences added inside
a block, or across one end of it, close it early, so `toggleCode()`
returns the value unchanged there (`cutsBlock()`). An unclosed block's
token range takes in the blank lines after its code.

`fenceAt()` in `src/active-formats.ts` is the one test of which fenced
block `code` unfences, for the listing and the command. It takes the
top-level tokens only. A block in a list item is never listed, but the
command still unfences it when its whole lines, or those of its code, are
selected (the loop in `toggleCode()`). The fence test comes before the
inline toggle, so `code` in a block's code never adds backticks.

### Active formats

`src/active-formats.ts` is a pure module: `activeFormats(value, start,
end)` gives the commands whose format the selection has. Its Node suite
is `test/format.ts` (`test:format`), which draws a selection as `|` in
the value.

- It reads `tokenizeNested()`, which is `tokenize()` with the inline
  tokens inside each inline token as `children`. Never give those tokens
  to the renderer: it styles the outer token only.
- An empty pair (`**|**`) is no token to `marked`, nor is a run with a
  space before its closing marker (`**a |**`). `openRuns()` puts a letter
  before the marker and lexes again, so code, escapes and comments need no
  rule of their own. A code span with such a space is a token, and can
  need the space (a backtick next to its marker), so `stepOut()` moves
  spaces only where the run is still read afterwards.
- `runsAtCaret()` can give several runs of one kind (`_a *b|* c_`). The
  outer one decides whether the caret is at the end.
- In `***x***` the bold does not hold the outer stars. A selection is
  compared with a run's `reach`, which takes in the markers of each run
  that it fills; a caret is compared with the run itself.
- A token can have no markers (indented code, a bare URL), so pick
  tokens by kind before reading `markers[0]`.
- `linkAt()` finds the link for both the listing and the `link` command.
  `marked` puts no link inside a link, but taking one off can uncover
  another (`[[x]]` with `x` defined), so the command repeats.
- A link's text ends at `linkTextEnd()` in `tokenizeNested()` only.
  `tokenize()` still ends it at the first `](`. Do not cut the text out
  of the value with `altEnd()`: it differs from `marked` when backticks
  are uneven, and an unwrap then loses text.
- It lexes only `localWindow()` around the selection when it is given
  the last render's blocks. The full lex is the oracle: the seeded
  comparison in `test/format.ts` must agree. An empty pair is looked up
  in the window of the value with the letter in it, not of the old one.
- The line commands share `allMarked()` in `src/line-format.ts` with the
  test, so a command and its listing cannot differ. A new line command
  goes in `LINE_MARKERS` too.

### Pending formats

`pending` in setup (`src/element.ts`) holds the inline commands that the
next inserted text gets, at the bare caret in `selection`. It is not in
the markup or the history. Read it through `pendingAt(offsets)`: it gives
none where the live selection has moved and `selectionchange` is still to
come. `insertPending()` in `src/inline-format.ts` writes the markers, in
the order of `NESTING`, and gives the formats that are still pending.

- `insertPending()` puts each format on with `putOn()`, as a command on a
  selection does, so joining a run needs no rule of its own. It reads the
  value from before the insert (`readInserted()`): `marked` no longer sees
  the run in `**a.**x` or `_a_x`. A caret in a URL or a marker gets plain
  markers.
- A composition takes them up in `commitComposition()`. While `composing`,
  `pendingAt()` ignores the offsets and `storeSelection()` drops nothing,
  as the IME moves the caret. A selection the page asks for goes through
  `moveSelection()`, which drops them then too.
- A drop moves the caret to the drop point before its `beforeinput`, and
  leaves the text selected at `input` (measured in Chromium). So
  `beforeinput` keeps the formats in `pendingForDrop`, which only the
  drop's own `input` uses. `browserInsert()` in `test/index.ts` makes the
  same events for a paste and a drop.

- Everything but inserted text drops it. A new path that changes the text,
  or one that locks the host, calls `dropPending()` itself: the caret can
  stay where it was (a heading taken off at offset 0, a write on a host
  without focus), so the selection does not do it. End such a path with
  `formatsMayDiffer()`.
- Write `selection` only through `storeSelection()` or `moveSelection()`,
  which drop it when the offsets differ. Never drop on the event alone: a
  blur, a focus and the `selectionchange` of the element's own caret report
  the same offsets.
- `commitInput()` takes it up, through `takePending()`, which compares the
  text with `lastHostText`. The step is pushed as `'other'`, so it does not
  join the typing before it. An edit that ends it without an `input` (cut
  by `maxlength`) calls `reportFormats()`, as `formatsMayDiffer()` does
  nothing inside the browser's `input`.
- `__` in a word, and `code` with another format right after a letter, are
  plain text to `marked`, so the command is not listed once text is typed.
- `HostModel.pending` in `test/hegel/machine.ts` models all of this, with
  the value from `insertPending()` itself. A selection there that is set to
  the same caret keeps it.
- Any other Hegel model that presses a format key and later types must
  expect the markers: a textarea twin has no pending formats.
  `pendingFormats()` and `insertedValue()` in `test/hegel/form.ts` do it.

### The `markdown-area:formatchange` event

`reportFormats()` in `src/element.ts` compares the active formats with
the ones at the last event and fires it. `emitInput()` calls it after an
edit's `input`. Any other path that changes the text or the selection
must end with `formatsMayDiffer()`, once the value, the selection and the
form state are all set. That one does nothing while an `input` event is
being dispatched, as the edit reports the change afterwards.

A getter must fire no event, and neither may a microtask, so
`adoptForeignWrite()` only posts a task that compares.

`selectionchange` covers most paths a task later on a focused host, so a
test that waits for it passes without the call. Check the log in the same
task, or use a host without focus. To move the caret as a user does, use
`userCaret()` in `test/index.ts`, not the selection API, which fires the
event itself.

### Tapout port contention

All worktrees share the same hardcoded port (8123) for the tapout
browser test runner. When multiple worktrees run browser tests
concurrently, one will get `EADDRINUSE`. Wait for the other run to
finish. tapout has no port option, and the old
`test/hegel/run-browser.mjs` is gone. To iterate meanwhile, run the
bundle through a scratch copy of tapout's `runTestsInBrowser`
(`node_modules/@substrate-system/tapout/dist/index.js`) that listens on
port 0 and serves the same `test-runner.html`, with the same failure
rules. Keep that copy out of the repo, and still finish with `npm test`.
With a `TAPZERO_NAME_PATTERN`, `#ix-early` stays connected (its own test
removes it), so a faulty highlighter makes one more error report.
The `-b firefox` flag can help avoid OOM kills when the system is under
memory pressure.
concurrently, one will get `EADDRINUSE`. Kill the other runner or
wait for it to finish. Check who holds the port before killing it
(`lsof -a -p <pid> -d cwd`): it may be another agent's run. The
`-b firefox` flag can help avoid OOM kills when the system is under
memory pressure.
concurrently, one will get `EADDRINUSE`. Wait for the other runner to
finish; it takes under two minutes. Before killing a port holder, see
which worktree it runs in (`lsof -a -p <pid> -d cwd`): kill it only if
it is your own or left over from a dead session. The `-b firefox` flag
can help avoid OOM kills when the system is under memory pressure.
finish; do not kill it. A browser run that dies with exit 137 and
`Killed: 9` was most likely killed by another session clearing the
port, so run it again. The `-b firefox` flag can help avoid OOM kills
when the system is under memory pressure.

### Theming and auto-growth

The host has `overflow-y: auto`, so authors bound it with `max-height`
and `min-height`; growth itself is the normal block layout of the
contenteditable host, with no JS. The custom properties
`--md-marker-color`, `--md-code-bg` and `--md-link-color` and the span
class names are the semver-covered styling API.

A preview token is an inline span that can run over several lines, so a
border or padding on it needs `box-decoration-break: clone` to show on
every line. Write the `-webkit-` form too, by hand: WebKit ignores the
unprefixed one and Firefox the prefixed one. A prefix added by the CSS
build would miss the demo and the browser suites, which import
`src/index.css`. To check such a rule, load the stylesheet and
`renderPreview()` markup in the pinned Playwright's Chromium, Firefox and
WebKit, and read `getClientRects()` of the span.

### Install

Use `npm ci --prefer-offline --no-audit --no-fund` in worktrees.

The repo has no lockfile, so an install resolves the newest versions in
range. `marked` is held at `~18.3.0`: 18.4 no longer throws on the input
the tokenizer tests use for a throw, and fails the bounded-lexer
comparison in `test/live-preview.ts`. `overrides` in `package.json`
holds tapout's `playwright` at 1.65.2, whose Chromium build (1255) is in
the local Playwright cache; a newer one fails with `Executable doesn't
exist`. Each `playwright` version names its build in
`playwright-core/browsers.json`. Raise either pin as a change of its
own, with the suites passing on the new version. `test:types` needs `@types/node`, a direct
dev dependency since nothing else brings it in.

### Preact and props set before setup

Preact sets props on a new element before inserting it, so before
setup runs, and writes an attribute when `name in dom` is false.
`value` and `defaultValue` therefore also have accessors on
`MarkdownArea.prototype`: a value set before setup is held in a
`WeakMap` and taken by setup (`takeEarlyProps`). The accessors setup
defines on the host shadow them afterwards.

The component's `input` listener is registered in the capture phase.
On the target, capture listeners run before bubble listeners, so
`stopImmediatePropagation()` also stops a listener (such as Preact's
`onInput`) added before setup ran.

`test/preact.ts` is its own browser suite (`test:preact`). It must not
import `microtags/render-support`, so it runs like a Preact SPA.

### Values keep a leading newline, markup drops one

Text from a value path (the `value` and `defaultValue` setters, their
prototype forms used before setup, form state restore) goes through
`normalizeNewlines()`, as on a `<textarea>`. Text from markup (children,
a fallback textarea, the server render's `children`) goes through
`normalizeAndTrim()`, which also drops one leading newline (ADR-017).

Both setter paths (the host's and the prototype's early accessors)
convert their argument with `toValueString()`: a DOMString, as on a
textarea, except `value` reads `null` as `''`. `setCustomValidity`
stores `String(message)`, so `null` is a custom error.
