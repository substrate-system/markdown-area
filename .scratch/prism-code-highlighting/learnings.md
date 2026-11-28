<!-- redeye:entry ticket=prism-code-highlighting:1 attempt=1 outcome=done -->
## 2026-11-27 20:42 -- prism-code-highlighting/01 attempt 1 -- done

Effort: medium. Agent exit: 0. Subagents: 0. Cost: $1.34. Checked items: "The fake highlighter receives exactly the lines between the fences as `code`, and `js` as `lang` for a `` ```js title=x `` fence", "ADR and glossary entries written as described above".

### Agent notes
# Notes: ticket 01 highlighter contract

## Implemented
- `Highlighter` interface + `useHighlighter()` live in `src/live-preview.ts`
  (pure module, shared by client re-style and server render); re-exported
  from `src/index.ts`.
- `renderHighlightedFence()` in live-preview substitutes the highlighter's
  HTML for the fenced code token text. Fence lines still render via
  `markerSpan`.

## Readings / decisions
- Tokenizer's token text for an UNCLOSED fence is one char short when the
  value has no trailing newline (`textEnd = blockEnd - 1`). Spec says the
  tokenizer stays unchanged, so the render path computes the code range
  itself: closed -> `text.start..text.end`, unclosed -> `text.start..value
  .length`. The extension only happens when a highlighter returns HTML, so
  output with no highlighter / `null` stays byte-identical to before.
- Fenced code tokens are only emitted at top level (processCode is only
  called from processBlocks), so "unclosed runs to end of value" holds.
- `npm run lint` is broken before this ticket: ESLint 10 finds no
  `eslint.config.*`. Not touched (rule: never change eslint settings).
  Type-checked with `npx tsc --noEmit` instead.

## Progress
- [x] item 1: element structure inside token text, text equals value
- [x] item 2: code = lines between fences, lang = first word (passed on first run; verified it fails when the full info string is passed)
- [x] item 3: unclosed fence -> code to end of value (verified failing against tokenizer text.end)
- [x] item 4: no info string -> no call (verified failing with the guard removed)
- [x] item 5: null result -> identical output (verified failing if null falls back through the highlight path)
- [x] item 6: no highlighter / after null -> unchanged. 'Unchanged from today' read as: output before install == output after uninstall, plus the existing live-preview/ssr suites (which pin today's no-highlighter output) still pass. Verified failing when null does not uninstall.
- [x] item 7: ADR-021 + INDEX row + glossary (Code highlighting, Highlighter, Language loader). Docs only, no test (project rule).

## Final
- `npm test` full run: all green (tokenizer 576, live-preview 24,
  history 4, ssr 41, browser 452).
- Files: src/live-preview.ts, src/index.ts, test/ssr.ts,
  docs/adr/ADR-021-pluggable-code-highlighter.md, docs/adr/INDEX.md,
  docs/GLOSSARY.md, AGENTS.md.
- For ticket 03: index.ts will need read access to the current
  highlighter (e.g. export a getter from live-preview, or move the
  install/notify logic) to subscribe on connect. Not added here to
  avoid speculative API.

---
<!-- redeye:entry ticket=prism-code-highlighting:2 attempt=1 outcome=done -->
## 2026-11-27 20:50 -- prism-code-highlighting/02 attempt 1 -- done

Effort: medium. Agent exit: 0. Subagents: 0. Cost: $1.17. Checked items: "`npm run build` output: the main entry's files contain no Prism code; the adapter entry contains Prism core and no grammars (checked by hand, not by a test)".

### Agent notes
# Notes: ticket 02 prism adapter

## Implemented
- `src/prism.ts`: imports `prismjs/components/prism-core.js` (core only;
  the `prismjs` main file bundles markup/css/clike/js grammars), sets
  `Prism.manual = true` and `globalThis.Prism`, exports `prism()`.
- package.json: prismjs optional peer (^1.30.0) + dev dep, @types/prismjs
  dev dep. Installed with `npm install --prefer-offline --no-audit
  --no-fund` (npm, lockfile updated).

## Decisions
- Per-instance "settled" state: a grammar already present in the global
  `Prism.languages` (e.g. loaded by another prism() instance or an earlier
  test) does NOT count as loaded for a new instance until that instance's
  own loader has run. Keeps "without loading first -> plain" deterministic.

## Progress
- [x] item 1: load('js') then render -> highlight elements, text == value
- [x] items 2-8 (plain without load, unknown lang, shared loader, single
  in-flight load, rejecting loader, unregistered grammar, notify once).
  Each verified red by mutation (drop loader cache, drop per-loader settle
  cache, mark failed as ready). Item 4 originally loaded both keys; tightened
  to load only `js` -> went red -> fixed by settling every name that shares
  the loader when its load settles.
- Item 1 also caught two real bugs while writing items 2-8: the loader was
  deferred a microtask (now called synchronously, sync throws caught), and a
  grammar already in global `Prism.languages` made a failed name highlight
  (now explicit per-instance status 'ready'|'failed').
- [x] build check by hand: dist/index.{js,cjs,min.js} and live-preview.js
  contain no "prism" at all; prism.js / prism.cjs import
  `prismjs/components/prism-core.js` externally; prism.min.js bundles core
  only (no `Prism.languages.<grammar> =` registrations).

## Environment issues (not fixed, out of scope)
- `npm run build` fails at `build-css`: node_modules/.bin/lightningcss is
  the lightningcss-cli placeholder; its postinstall never ran (npm blocks
  install scripts here). JS build steps all succeed before it.
- `npm run lint` broken before this ticket (ESLint finds no config).
- Interpreted "loader map is never consulted" via its parenthetical: no
  loader called.
- Subscribers get one call per language that became available, so a shared
  loader for `js` + `javascript` notifies twice (once per name).

## Final
- `npm test` all green: tokenizer 576, live-preview 24, history 4, ssr 56,
  browser 452.

---
<!-- redeye:entry ticket=prism-code-highlighting:4 attempt=1 outcome=tests -->
## 2026-11-27 21:00 -- prism-code-highlighting/04 attempt 1 -- failed (tests)

Effort: medium. Agent exit: 0. Subagents: 0. Cost: $1.26. Checked items: "The README examples use only the public API (`useHighlighter`, `prism`, `load`) and match the demo's working loaders".

Test gate failed.
Last 40 lines of `04-demo-and-readme.test.log`:
```
ok 51 javascript highlights
# repeated highlight() before a load settles starts one load
ok 52 the loader ran once
# a rejecting loader leaves blocks plain and is not retried
ok 53 the block stays plain
ok 54 the loader was not called again
# a loader that does not register the grammar leaves it plain
ok 55 the block stays plain
# a subscriber is called once when a language becomes available
ok 56 notified exactly once

1..56
# tests 56
# pass  56

# ok
npm notice run @substrate-system/markdown-area@0.0.0 test:browser
npm notice run esbuild ./test/index.ts --bundle --loader:.css=text | tapout -t 60000
node:events:505
    throw er; // Unhandled 'error' event
    ^

Error: listen EADDRINUSE: address already in use :::8123
    at Server.setupListenHandle [as _listen2] (node:net:2390:16)
    at listenInCluster (node:net:2499:12)
    at Server.listen (node:net:2624:7)
    at runTestsInBrowser (file:///Users/nick/code/markdown-area.prism-code-highlighting-04-demo-and-readme/node_modules/@substrate-system/tapout/dist/index.js:100:12)
    at main (file:///Users/nick/code/markdown-area.prism-code-highlighting-04-demo-and-readme/node_modules/@substrate-system/tapout/dist/cli.js:108:11)
    at process.processTicksAndRejections (node:internal/process/task_queues:104:5)
Emitted 'error' event on Server instance at:
    at emitErrorNT (node:net:2478:8)
    at process.processTicksAndRejections (node:internal/process/task_queues:90:21) {
  code: 'EADDRINUSE',
  errno: -48,
  syscall: 'listen',
  address: '::',
  port: 8123
}

Node.js v26.11.1
```

### Agent notes
# Notes: ticket 04 demo and README

## Implemented
- example/index.ts: imports `prismjs/themes/prism.css` (stock theme) and
  installs `useHighlighter(prism({...}))` with loaders for js,
  javascript, ts, typescript, css, html, json. Loaders import deps in
  order (ts: clike -> javascript -> typescript). No CSS files changed.
- README.md: new "Code highlighting" section (adapter install, loaders,
  dependency order, aliases, load(lang) for SSR, token colors, custom
  highlighter + escaping requirement, prismjs optional peer). Markdown
  dialect bullet links to it. `npm run toc` run.

## Decisions
- Docs/demo only: no test-first (project rule: no tests for docs/CSS).
- Ticket 03 (re-style on grammar arrival) is NOT merged in this
  branch. So in the demo the "Every token" js block becomes highlighted
  on the next re-style (first edit), not on load. Once 03 lands it
  re-colors as soon as the grammar arrives. Verified in Playwright:
  after one edit, js/javascript/ts/typescript/css/json/html blocks all
  contain Prism tokens, theme colors apply, textContent === value.
- README SSR example (load ahead then render) verified by a throwaway
  esbuild+node script: output contains highlight tokens.

## Blockers
- `npm run lint` fails before and after this ticket: ESLint finds no
  config file. Not fixed (rule: never change eslint settings).
  `tsc --noEmit` on the project shows no errors in example/.

---
<!-- redeye:entry ticket=prism-code-highlighting:3 attempt=1 outcome=done -->
## 2026-11-27 21:02 -- prism-code-highlighting/03 attempt 1 -- done

Effort: medium. Agent exit: 0. Subagents: 0. Cost: $1.70. Checked items: "With the adapter installed and a `` ```js `` block in the value, the code block's token text contains no highlight elements before the grammar loads, and does contain them after", "Throughout, `value` and `textContent` equal the original value", "When the grammar arrives while the area is focused, `selectionStart` / `selectionEnd` are unchanged", "The grammar arriving fires no `input` event, and a following undo does not undo anything the user did not do", "An unlisted language and a rejecting loader both leave the block plain and throw nothing", "Typing into a highlighted block keeps it highlighted and keeps the value exact, including in a block with no closing fence", "A grammar arriving during IME composition re-styles after the composition ends, and later re-styles still happen", "A removed markdown area is not re-styled when a grammar arrives (it unsubscribed in cleanup)".

### Agent notes
# Notes: ticket 03 re-style on grammar arrival

## Implemented
- `watchHighlighter(watcher)` in src/live-preview.ts: calls watcher now
  and on every `useHighlighter()`. Internal (imported by index.ts, not
  re-exported from the main entry).
- src/index.ts setup: watches the installed highlighter, subscribes
  `scheduleRestyle` to it (if it has `subscribe`), unsubscribes from the
  old one on change, and both unwatches + unsubscribes in cleanup.
  On a highlighter change (not the initial one) it also schedules a
  re-style so already-rendered blocks see the new highlighter.
- Re-style goes through `scheduleRestyle` -> `applyPreview` (caret
  preserving, no history, no events, no validity/form value work).
  `scheduleRestyle` already skips while composing and `compositionend`
  calls it, so IME deferral comes for free.

## Progress
- [x] item 1: plain before load, highlighted after (red before impl:
  "highlighted after the grammar loads" failed)
- [x] items 2-8 tests added in test/index.ts (section "Code highlighting:
  re-style when a grammar arrives"), plus a test that areas follow the
  installed highlighter only (useHighlighter swap/uninstall/removal).

## Key finding
- microtags ignores the function returned from `.setup()`. The old
  `return () => cancelAnimationFrame(rafId)` never ran. Teardown now
  uses `ctx.onCleanup()`; this made the "removed area" test pass (it was
  red: the detached host got highlighted). Cleanup runs a microtask after
  removal.
- Earlier tests leave ~200 areas connected in the shared document, all of
  which subscribe; the follow test counts deltas.

## Verification by mutation
- Notify -> raw innerHTML re-render (no caret restore, no composing
  guard): caret tests and "no re-style during composition" fail.
- Notify -> dispatch input: "no input event" and the undo assertion fail.
- Items 5 and 6 passed on first run: they rely on ticket 01/02 behavior
  (plain on null, unclosed-fence range), exercised now through the
  element.

## Environment
- Port 8123 is contended by other worktrees; runs got EADDRINUSE or were
  SIGKILLed by another session's `lsof | kill`. Retried until a clean run.
- `npm run lint` broken before this ticket (no eslint config); used
  `npx tsc --noEmit`.

---
<!-- redeye:entry ticket=prism-code-highlighting:4 attempt=2 outcome=done -->
## 2026-11-27 21:05 -- prism-code-highlighting/04 attempt 2 -- done

Effort: high. Agent exit: 0. Subagents: 0. Cost: $0.86. Checked items: "The README examples use only the public API (`useHighlighter`, `prism`, `load`) and match the demo's working loaders".

### Agent notes
# Notes: ticket 04 demo and README (attempt 2)

## Starting point
Attempt 1 committed all the work (88dfc1f demo, 314cd05 README,
d14377e AGENTS.md). It failed only at the test gate: tapout got
EADDRINUSE on port 8123, held by another worktree's browser run.

## This attempt
- No code changes. The demo, README and AGENTS.md were already right.
- Docs/demo only, so I skipped test-first (project rule: no tests for
  docs or CSS).
- `npm test`: tokenizer 576, live-preview 24, history 4, ssr 56 pass.
  The browser suite again hit EADDRINUSE: ticket 03's worktree
  (`...-03-restyle-on-grammar-arrival`) was running tapout on 8123.
  I did not kill another session's run. I waited for the port to free,
  then ran `npm run test:browser`: 452/452 pass.
- Demo checked with Vite on port 8891 plus Playwright, then stopped.
  - On page load, the "Every token" js block (`#themed-area`) has 0
    Prism tokens.
  - After one edit, the grammar loads. After the next re-style, js has
    tokens, a newly added ts block has tokens, the theme colors
    keywords, and textContent === value.

## Checklist status
- [ ] js block highlighted / new ts or css block highlights once its
  grammar loads -- BLOCKED by ticket 03, which is not merged into this
  branch. Nothing re-styles the element when a grammar arrives, so
  blocks highlight only on the next edit after the load. The demo code
  is right and needs no change once 03 lands. The ticket says to review
  this after 03.
- [x] README examples use only the public API and match the demo's
  loaders (checked by attempt 1, still true).
- [ ] `npm run lint` -- BLOCKED. ESLint 10 finds no eslint.config.*
  (the repo has only `.eslintrc`). This was broken before this
  ticket. Not fixed, per the rule to never change ESLint settings.

## For the next attempt
- Port 8123 is shared across worktrees. If the gate fails with
  EADDRINUSE, check `lsof -i:8123` for another worktree's tapout run.
  That is contention, not a code failure.

---
