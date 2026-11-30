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

### Browser test isolation

All browser tests share one `document`. Each test must create its host
with a unique `id`, wait for it with `waitFor('#id')`, and call
`el.remove()` before ending. Never use bare `waitFor('markdown-area')`.

### Input event re-dispatch pattern

The host is the contenteditable, so the browser's own `input` events
fire on the host. The `input` listener must call
`stopImmediatePropagation()` on the original event and re-dispatch a
new `Event('input')`. A `dispatching` flag guards against recursion.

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
- `document.execCommand('insertText', false, '\n')` may add a trailing
  newline in some browsers; test with `includes()` rather than strict
  equality for multi-line insertion.

### Form association through microtags

Use `.formAssociated()` on the builder chain before `.setup()`.
Inside setup, `ctx.internals` is the `ElementInternals` instance and
`ctx.form(handlers)` registers reset/disabled/restore/associated
callbacks. Set the form value with `internals.setFormValue()` after
every change to keep FormData in sync. Pass `null` to exclude an
unnamed host.

The disabled callback fires on initial connection when the host or
an ancestor fieldset is disabled. Track the disabled flag in a
closure variable so the readonly observer can read it.

The `readonly` attribute is not part of the form lifecycle --
observe it with a `MutationObserver` and share an `updateEditable()`
function between the disabled callback and the observer.
### Undo history module

`src/history.ts` is a pure module with no DOM dependency. It owns the
undo/redo stack and grouping logic. `src/index.ts` calls it on each
input and on undo/redo shortcuts.

`document.execCommand('insertText')` does NOT fire `beforeinput` in
the tapout/Chromium test runner. Do not rely on `beforeinput` to
capture pre-input selection. Instead, detect caret movement by
comparing the new value's insertion point against the previous
entry's cursor position.

`UndoHistory.groupTimeout` is a static property that controls the
idle-break threshold (default 500ms). Tests set it to 20ms to avoid
long waits. Keep test `setTimeout` values above the groupTimeout.

`crossesBoundary` uses `prev.selStart` to locate characters inserted
at the cursor, not `next.slice(prev.length)`. Mid-string insertions
place characters at the cursor position, not at the end of the string.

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
via the same MutationObserver that handles `readonly`. The CSS
`:empty::before { content: attr(placeholder) }` displays it.

Readonly hosts need explicit `tabindex="0"` because removing
`contenteditable` removes native focusability. Disabled hosts must
NOT get a tabindex. The `updateEditable()` function handles both.
It only adds a tabindex when the host has none, and only removes one
it added itself (`ownTabindex`) -- an author-written tabindex is
never touched.

### Module seams

`src/tokenizer.ts` and `src/live-preview.ts` are pure modules with no
DOM dependency -- they run in Node for server render and in the browser.
`src/selection.ts` requires a browser DOM (uses TreeWalker and
Selection API). All three are consumed by `src/index.ts`.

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

### Block tokens and container mapping

Block tokens (heading, thematic-break, fenced-code, blockquote,
list-item, task-list-item) carry optional fields: `depth`, `lang`,
`ordered`, `checked`, and `children` (inline tokens within the block).

Container blocks (blockquotes, list items) strip their prefixes
(`> `, `- `, `1. `, continuation indent) before tokenizing children.
Child offsets are mapped back to the original value using a line-by-line
prefix map (`buildLineMap` / `mapStrippedOffset`), never by substring
search. This is per ADR-014. The stripped text is `block.text` for
blockquotes and `item.text` for list items.

Task list checkbox markers (`[x] `, `[ ] `) are found in the item's
original `raw`, not in the stripped `text` -- marked strips them from
the text property.

Setext headings are excluded by checking `block.raw.startsWith('#')`.

### Live preview rendering of block tokens

`renderBlockToken` wraps the entire block in a span. Markers and
children are interleaved using an event-based approach
(`renderRegionWithChildren`). Children are rendered recursively,
supporting nested containers (e.g., blockquote within blockquote,
nested lists).

### Live preview re-styling

Re-styling replaces the host's `innerHTML` with span markup from
`renderPreview()`. This destroys the browser's DOM state, so caret
position must be saved/restored by character offset (via
`src/selection.ts`). Re-styling is batched to `requestAnimationFrame`
and suppressed during IME composition.

Any code path that changes the host's displayed text must call
`applyPreview()`, not set `host.textContent` directly. Direct
assignment destroys the preview spans. This includes form lifecycle
callbacks (reset, restore) and the value setter.

### Code highlighter seam

`useHighlighter()` and the `Highlighter` type live in
`src/live-preview.ts` and are re-exported from `src/index.ts`. The
installed highlighter is module-global (one per page / Node process),
so every test that installs one must call `useHighlighter(null)` before
it ends. `renderPreview` calls it only for fenced code with an info
string, passing the first word of `tk.lang` (the tokenizer keeps the
whole info string).

The tokenizer's `text` range for an UNCLOSED fence stops one character
short of the end of the value. The highlight path computes its own
range (to `value.length` when there is no close marker) instead of
changing the tokenizer, and only when `highlight()` returns non-null,
so output with no highlighter stays byte-identical.

Each markdown area follows the installed highlighter through
`watchHighlighter()` (internal to `src/live-preview.ts`, not re-exported):
it subscribes `scheduleRestyle` to the current highlighter's `subscribe`,
drops the old subscription when `useHighlighter` installs another, and
unsubscribes on teardown. A notification re-styles through
`scheduleRestyle` -> `applyPreview`, so it inherits caret restore and IME
deferral and pushes no history and fires no events.

Many browser tests leave hosts connected, and every connected host
subscribes too. A test that counts subscribers must count relative to
the number already subscribed.

### Setup teardown in microtags

microtags IGNORES a function returned from `.setup()`. Register teardown
with `ctx.onCleanup(fn)`. It runs one microtask after the host is
removed (so a same-tick re-insert keeps its setup); tests that check
teardown must `await` a couple of microtasks after `el.remove()`.

### Prism adapter and the global `Prism`

`src/prism.ts` is the opt-in `/prism` entry. It is the only module
that imports Prism, and it imports `prismjs/components/prism-core.js`,
not `prismjs` (the main file bundles several grammars). Never import
it from `src/index.ts` or `src/live-preview.ts` -- the main entry's
build must stay Prism-free.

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

### Demo and README loaders stay in sync

`example/index.ts` installs the Prism adapter with the same language
loaders the README's code highlighting section shows. Change both
together. The demo imports `prismjs/themes/prism.css` for token colors;
the library stylesheet has none. To check the demo by script, set
`value` and then make one edit with `execCommand('insertText')` --
inserting text containing `\n` that way can drop the newlines.

### Server render with microtags

`MarkdownArea.render({}, { children: 'markdown text' })` passes the
default value through the `children` option. The render callback
receives it as `ctx.children`. The render function calls
`renderPreview()` to produce the same span markup the browser would.

### Adding new Node test suites

Add a script like `test:tokenizer` in package.json using the same
esbuild pattern as `test:ssr`. Add it to the `test` script chain.

Bundled node suites must not resolve paths from `import.meta.url`
directly: the `--format=cjs` bundle emits an empty `import.meta`, so
derive the path from `process.cwd()` instead.

Do not write tests that assert README or other documentation text.
Validate documented examples by exercising the same calls through the
public API in `test/index.ts` (browser) or `test/ssr.ts` (Node).

### Constraint validation

`updateValidity()` runs after every value change (input, value setter,
reset, restore) and after constraint attribute mutations. It uses
`internals.setValidity()` with the host as the validation anchor.
Priority order: customError, valueMissing, tooShort, tooLong.

The MutationObserver watches `required`, `minlength`, `maxlength`,
and `readonly` attributes to recompute validity on attribute changes.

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

### List continuation and exit

The Enter handler in `src/index.ts` intercepts Enter (without
Ctrl/Meta) to continue or exit lists. It uses regex matching on
the current line from the caret position. Priority: task list,
ordered list, unordered list. Fenced code blocks are detected by
tracking opening/closing fence pairs before the cursor.

List edits are applied directly (not via `execCommand`): the value
is rebuilt, innerHTML set via `renderPreview`, caret restored, and
the change pushed to history as `'other'` kind (always a separate
undo group). The `dispatching` flag and manual `input` event
dispatch follow the same pattern as `applyHistoryEntry`.

`applyListEdit` stores the post-edit caret (`newPos`) in its own
history entry, like every other push, and calls
`history.updateCurrentSel()` with the pre-edit selection so
the *previous* entry carries the selection that was active before
the edit -- that is what `undo()` restores. Without `updateCurrentSel`,
undo would restore the selection stored when the prior entry was
created (e.g. 0,0 after a `value=` reset), not the user's actual
pre-edit selection.

Do not add a flag that makes `scheduleRestyle()` return early without
also guaranteeing it gets cleared -- a stuck flag silently stops all
later re-styling. `preventDefault()` on the Enter keydown is enough to
stop the browser inserting its own newline; dispatched keydown events in
tests have no default action at all.

The Enter handler reads the whole line: text before the caret decides
the list marker, text after the selection (to the next `\n`) decides
whether the item is empty. Lines that GFM reads as thematic breaks
(`* * *`, `- - -`) are not list items. Any Enter during IME
composition (`isComposing`, the `composing` flag, keyCode 229) is
left to the browser. To simulate a caret position in tests, set
`value`, `focus()`, then `setSelectionRange()` before dispatching.

### Browser test tapout timeout

With many tests, the 15-second default tapout timeout is
insufficient. The package.json `test:browser` script uses
`-t 60000`. If tests are added, verify this is enough.

### Port 8123 conflicts

Port 8123 is used by the tapout test runner. External tools
(Playwright-based MCP plugins, other Claude sessions) can hold or
interfere with this port. Kill processes on the port before running
browser tests: `lsof -ti:8123 | xargs kill -9`.
### Selection API and formatting

`selectionStart`, `selectionEnd`, `setSelectionRange()`, `select()`,
and `setRangeText()` are defined as `Object.defineProperty` on the
host in `src/index.ts`. They use `saveCaret` / `restoreCaret` from
`src/selection.ts` for character-offset-based DOM selection.

Formatting shortcuts (B/I/U/K) use an `applyFormatting` helper that
toggles markers by checking whether the characters immediately
surrounding the selection are the marker string. The `executeFormat`
helper handles the common path: apply preview, restore caret, push
to undo history, dispatch input event, and check maxlength. Like
`applyListEdit`, it calls `history.updateCurrentSel()` with the
pre-format selection, so undo restores the selection the user had
before formatting.

The `applyFormatting` function is symmetric: it checks if the marker
already wraps the selection and removes it, or adds it. The link
shortcut (`Ctrl/Cmd+K`) uses a separate `applyLinkFormat` that
wraps in `[text](url)` and selects the `url` placeholder.

### Tapout port contention

All worktrees share the same hardcoded port (8123) for the tapout
browser test runner. When multiple worktrees run browser tests
concurrently, one will get `EADDRINUSE`. Kill the other runner or
wait for it to finish. The `-b firefox` flag can help avoid OOM
kills when the system is under memory pressure.

### Theming and auto-growth

The host has `overflow-y: auto`, so authors bound it with `max-height`
and `min-height`; growth itself is the normal block layout of the
contenteditable host, with no JS. The custom properties
`--md-marker-color`, `--md-code-bg` and `--md-link-color` and the span
class names are the semver-covered styling API.

### Install

Use `npm ci --prefer-offline --no-audit --no-fund` in worktrees.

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

`src/index.ts` imports `microtags/render-support`. Without it an
empty host throws in `connectedCallback`, because microtags calls the
render link for empty hosts (ADR-010).

`test/preact.ts` is its own browser suite (`test:preact`). It must not
import `microtags/render-support`, so it runs like a Preact SPA.
