---
sut_path: /Users/nick/code/markdown-area
commit: 6303358f0869e3139974917eac4d78fa5091076b
updated: 2026-12-15
external_references: []
---

# Evaluation lens 3: Implementability

Scope: can each of the 50 properties be checked as a Hegel property test
(Node bundle or Chromium wasm bundle) and, secondarily, under Antithesis
(`deployment-topology.md`)? External references: none.

Method: read the catalog, sut-analysis, topology and existing-assertions;
spot-checked `src/index.ts`, `src/history.ts`, `src/tokenizer.ts`, microtags
`dist/index.js`, Hegel's `BROWSER.md` and `stateful.d.ts`,
`test/bombadil.ts`, the former Playwright runner, `package.json`.

Facts verified in the code that the verdicts rest on:

- `UndoHistory` reads `Date.now()` (`src/history.ts:70`), so the clock can be
  stubbed; `retokenizeBlocks` returns `head`/`tail` (`Retokenized`,
  `src/tokenizer.ts:125`), so the lexed-count bound is observable.
- microtags defines `formStateRestoreCallback` and `formResetCallback` on the
  element prototype, so tests call `el.formStateRestoreCallback(s, 'restore')`
  directly. `hostWithInternals` is not needed for restore (only for
  `ariaRequired`/`ariaReadOnly`).
- Hegel `stateful.run` requires synchronous rules; `stateful.runAsync` exists
  for async rules, which every browser property needs (rAF and microtask
  waits). Hegel has no `Sometimes` primitive.
- Browser generation and shrinking run synchronously on the main thread
  (`BROWSER.md`), the wasm engine reports nothing to Antithesis, and there is
  no database in the browser.
- Element listeners are registered with `{ signal }` (`src/index.ts:187, 553,
  559, 581, 603, 1120-1133`); only `document.removeEventListener(
  'selectionchange')` (`:1270`) is an explicit removal.

## Findings (catalog-wide first)

### F1. Browser Hegel properties cannot emit Antithesis assertions; "Antithesis Angle" and SUT-side assertions are mostly not implementable in a page

Catalog-wide. `deployment-topology.md` admits browser-run Hegel properties
surface only as a TAP exit code. The catalog also lists SUT-side suggestions
(`Unreachable` at `src/tokenizer.ts:82`, `Always` at the end of
`applyPreview`, `Unreachable("change after script-only write")`, "rAF on a
torn-down host", a loader call for a non-own Prism name) and the topology
says they "would use the JavaScript SDK in the page bundle". The Antithesis
JS SDK emits through the native `libvoidstar` or a local-output file, neither
of which exists in a Chromium page (needs validation against the SDK docs).
Under Antithesis the only in-page channels are Bombadil extractors and
`console.error` (caught by Bombadil's `noConsoleErrors`).

Action: state that browser properties are Antithesis-visible only as a
non-zero driver exit (and verify that Antithesis flags it), and that SUT-side
assertions must be implemented as a page-global violation list
(`window.__violations`) read by a Bombadil `always`, or as `console.error`.
Only the Node-side assertions (tokenizer `Unreachable`, adapter loader call)
can use the real SDK, and Node suites are the part the topology says belong
in CI anyway.

### F2. The demo page cannot host most browser properties; the open "demo vs harness page" question is a blocker

Catalog-wide. Twenty-plus browser properties need a textarea twin, several
hosts in forms and fieldsets, shadow roots, attribute churn, synthetic
composition, a wrapped `attachInternals`/`addEventListener`, or the pure
`renderPreview` as an oracle in the page. Bombadil extractors "must not close
over anything from this module" (`test/bombadil.ts` header), so none of that
is reachable from the demo. What fits Bombadil as an `always` on the demo:
`host-dom-only-spans-after-edits` (element walk), `element-line-end-br-
after-lifecycle` (partially present), `maxlength-never-exceeded-no-split`
(without the twin), `form-value-tracks-value-all-paths` (named hosts only),
`validity-recomputed-on-every-write-path` (pure `expected(...)` from
attributes and `textContent`), `element-readonly-disabled-toggle-state-model`
(current-state half only). Model-oracle, twin and counter properties need the
Hegel browser bundle driven by `singleton_driver_hegel_browser.sh`.

Action: resolve the open question as "purpose-built harness page for Bombadil
plus the Hegel bundle for everything else"; add a column to the catalog
overview naming the driver (Hegel-node, Hegel-browser, Bombadil) per
property.

### F3. Browser time budget is not feasible at default case counts; timing mix is unstated

Catalog-wide. Each browser case awaits rAF or tasks per op (up to 20 ops x
16 ms, plus element creation), all in one synchronous-generation page. At 100
cases x ~20 ops x ~16 ms per await the single property takes about 30 s, so 30
properties exceed tapout's 60 s (`test:browser -t 60000`), and any case that
hangs freezes the page (no worker). The repo's own Playwright runner (default
900 s, `test:hegel:browser` passes 1,800,000 ms) sidesteps tapout, but the
catalog still says "tapout" in several places.

Action: set per-property case counts (browser 20-50 locally, higher only under
Antithesis), use `await microtask`/`task` rather than double rAF except where
the rAF is the subject (`dom-matches-render-after-edits`,
`restyle-never-changes-value`, `host-recovers-after-failed-restyle`), prefer
the repo runner, and use `stateful.runAsync` for sequence properties. State
this in the Assumptions.

### F4. Browser tests leak shared-document state when a case throws

Catalog-wide. Hegel reruns the body many times while shrinking. AGENTS.md
requires `el.remove()`, `useHighlighter(null)`, restoring
`UndoHistory.groupTimeout`, `Date.now`, `HTMLElement.prototype.attachInternals`,
`requestAnimationFrame` and listener wrappers. A failing assertion that skips
cleanup poisons every later case and the shrink, producing a misleading
minimal counterexample. The catalog lists the cleanups but not that they must
run in `try/finally` inside the Hegel body.

Action: add a shared harness (`withHost(attrs, fn)`) that owns the unique id,
`waitFor('#id')`, finally-cleanup and global-patch restoration, and require
all browser properties to use it.

### F5. `teardown-reinsert-microtask-race`: listener counting via `addEventListener`/`removeEventListener` wrappers cannot see signal-based removal

Property-specific (P1). The element registers most listeners with `{ signal }`
and removes them by aborting; a `removeEventListener` wrapper never fires, so
"listeners return to baseline" cannot be measured that way. A wrapped
`addEventListener` can count adds and read `options.signal.aborted` after
teardown, but a listener on a signal that is later re-created is hard to
attribute.

Action: assert exactly-one behavior instead (one `input` per edit, one history
step per edit via undo depth, one form sync, one `selectionchange` handler by
counting `document` add/remove which is explicit at `:1270`), and drop the
"baseline counters" wording for per-host listeners. Observers: count wrapped
`MutationObserver.prototype.observe`/`disconnect` pairs (works). rAF: wrap
`requestAnimationFrame`/`cancelAnimationFrame` (works).

### F6. `full-render-scales-on-hostile-large-input` and the time half of `incremental-lex-cost-proportional-to-edit`: wall-clock ratios are flaky, and a hang cannot be killed in-process

Property-specific (P2). Time ratios on a shared CI box or inside Antithesis
(variable CPU, virtual time) give false positives, and a superlinear case
blocks the Node event loop so a "kill timer" never fires in the same process.

Action: replace time with a deterministic work counter (blocks lexed,
`marked` token count, output length bound, calls into `indexOf`) and run
growth probes in a `child_process` with a hard timeout, or `vm.runInContext(...,
{ timeout })`. Keep the `blocks.length - head - tail <= K` check, which is
exact and implementable.

### F7. `restore-nbsp-terminates`: needs out-of-process or `vm` termination

Property-specific (P2). The catalog says "kill timer"; a non-terminating
synchronous loop inside the Hegel process hangs the whole run. `restoreNbsp`
is pure over the HTML that a stubbed `Prism.highlight` returns.

Action: run the adapter inside `vm.runInContext` with `timeout`, or a child
process, feeding pathological HTML through the stub; otherwise bound it with
an iteration-count check on a copy of the walker. Add this to the test notes.

### F8. Filtered generators (`tc.assume`) for "gap" values risk Hegel health-check failures and weak coverage

Cross-property: `equivalent-edit-paths-converge`,
`element-idempotent-value-and-reset`, `set-range-text-textarea-parity`,
`ssr-hydration-value-roundtrip`, `dom-matches-render-after-edits`,
`form-value-tracks-value-all-paths`. Sut-analysis reports about 1.5 percent
of unfiltered values are lossy, so a filter is cheap for the markdown
generator, but values built by prefix stacks plus atoms may be filtered far
more often, and `tc.assume` over three hosts per case wastes element
creation. An oracle predicate `textOf(renderPreview(v)) === v` is
independent (decoder plus tag scanner), which is good.

Action: share one `preserved(v)` predicate, generate by construction from a
gap-free grammar first (positive variant), and use the unfiltered generator
only in the reported-boundary variant, as the catalog already intends for
some properties. Make the same split mandatory for the rest.

### F9. `composition-flag-never-stuck`: `Sometimes` is not a Hegel assertion and "re-insert" trivially passes

Property-specific (P2). Hegel has no `Sometimes`; the test must be an `Always`
over a case-level predicate. Also `composing` is a per-setup closure, so after
remove and re-insert it is fresh by construction; only blur and disable
exercise C1.

Action: restate as `Always` ("after an abandonment op of kind blur or disable
plus two frames, the host re-styles") with re-insert kept as a negative
control; keep `Sometimes` only for the Antithesis/Bombadil reachability goal.
Synthetic `CompositionEvent` runs the element's code paths but not the
browser's own composition edits; say so.

### F10. `restyle-never-changes-value` and others that need `useHighlighter({highlight: () => null})` notifications also depend on `subscribe` semantics

Property-specific (P0). The harmless-notification trick requires a highlighter
object with `subscribe`; the catalog's snippet omits `subscribe`. Without it
no notification is delivered.

Action: spell out a test highlighter factory exposing `subscribe` and a
`notify()` handle, and reuse it in `highlighter-seam-multi-host`,
`host-recovers-after-failed-restyle`, `teardown-reinsert-microtask-race`.

### F11. `dist-cjs-esm-render-equivalence` has an unstated precondition

Property-specific (P2). `dist/` exists but is whatever was last built; a stale
`dist/` fails the property for a reason unrelated to `src/`.

Action: build in the test script (`npm run build`) or skip with a clear
message; do not use it as an Antithesis target.

## Passes

- `render-text-preserved`, `render-readback-is-a-projection`,
  `preview-markup-allowlist`, `escape-html-lossless`,
  `token-ranges-bounded-and-flat`, `blocks-tile-value`,
  `trailing-whitespace-keeps-block-tokens`, `incremental-chain-equals-full`,
  `ssr-markup-matches-client`, `render-total-on-hostile-input`: pure exports,
  independent oracles (HTML text extractor, tag scanner, arithmetic,
  `Lexer.lex`, full render). `normalizeAndTrim` is reachable through
  `MarkdownArea.render`.
- `history-model-agreement-stateful`, `history-grouping-clock-window`,
  `history-push-purity-noop-and-aliasing`: pure, clock stub works, sync
  stateful rules suffice.
- `highlighter-watcher-unsubscribe-during-notify`, `prism-adapter-output-inert`,
  `prism-load-failure-recovery`: Node; adapter takes injected loaders, so
  failure and ordering are controllable.
- `form-value-tracks-value-all-paths`, `validity-recomputed-on-every-write-
  path`, `value-setter-coercion-and-normalization`,
  `element-early-props-match-textarea`, `form-reset-restore-default-
  semantics` (restore via the prototype callback), `maxlength-never-exceeded-
  no-split` (`userEdit` plus a task wait), `set-range-text-textarea-parity`,
  `selection-range-clamping-parity`: observable through the public API with a
  textarea twin or pure model.
- `undo-redo-restores-value-and-selection`, `list-enter-continuation-matches-
  marked`, `formatting-shortcut-toggle-involution`: synthetic cancelable
  `KeyboardEvent` plus a task wait is a sound precondition; no-wait variants
  reported separately is the right call.
- `composition-defers-restyle-and-recovers`: a childList observer between
  synthetic composition events attributes every record to the element,
  because no real IME edit occurs.

## Uncertainties

- Whether Antithesis counts a non-zero exit from a `singleton_driver_*` command
  as a property failure, and whether Chromium's entropy (Web Crypto) is
  drawn from Antithesis, so browser Hegel runs explore different seeds per
  timeline. Neither is verifiable from this repo.
- Whether the Antithesis JS SDK can run in a page at all (F1); assumed not,
  from how the SDK emits.
- Whether Bombadil temporal formulas can carry a prior-state model across
  steps (needed for model-oracle `always`); only current-state extractors are
  evidenced in `test/bombadil.ts`.
- Firefox/WebKit behavior of `execCommand` and `selectionchange` timing; only
  Chromium is in scope.

## Second pass (gap-fill properties, 2026-12-15)

- IM2-F1. A reporting helper in `src/` would ship: the build compiles
  every `src/*.ts` as a published entry, with no defines and no env
  reads. An optional global hook per site
  (`globalThis.__markdownAreaReport?.(kind, message, details)`) needs no
  new module and no flag; the helper itself lives in the test bundle or
  the Node suite. Applied to the Category 11 entries.
- IM2-F2. `sut-guard-assertions-node` G1 is implementable as one
  condition, `at !== offset`, computable at the site: a probe over 100,000
  values found 5,639 misses and no block found off `offset`. The
  open "later copy" question is resolved.
- IM2-F3. The combined machine's spec now lists a foreign write and a
  setup fault op; `test/hegel/machine.ts` has neither. Until added, the
  Antithesis leg cannot reach those two failures.
- IM2-F4. The element half of `long-run-history-retention-bounded` can
  read `stack.length` by wrapping `UndoHistory.prototype` in the test
  bundle (the bundle includes the same module the element uses); no
  `src/` change is needed.
- IM2-F5. Selection direction is declared unsupported in the README, so
  `caret-offsets-and-direction-survive-restyle` asserts offsets only and
  reports direction (boundary variant).
- IM2-F6. `sut-applypreview-writeback-always` costs one extra
  `textContent` read per write; `applyPreview` already reads it once
  (`src/index.ts:137`), and behind the hook it costs nothing in
  production.
