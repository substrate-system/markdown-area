# ADR-029: Run on Preact signals by default, any engine through `/generic`

**Date:** 2026-12-18

## Context

microtags 0.1.12 runs a page on one **signal engine**. Its default
entry (`microtags`) has alien-signals built in. Its generic entries
(`microtags/generic` and the others) run on the engine the page
registers with `signals(lib)` from `microtags/signals/preact` or
`microtags/signals/alien`. Registering a second, different engine
throws `microtags: two signal engines`.

A component that imports `define` from `microtags` therefore picks
alien-signals for the whole page. The apps this element is written for
run on Preact signals, and a page like that could not run its own
microtags components next to the markdown area.

0.1.12 also makes a prop a signal, read through `.value`. Calling it
throws.

## Decision

The markdown area runs on Preact signals by default and can be given
another engine.

- **Element module.** `src/element.ts` holds the whole component: the
  builder chain, setup, `MarkdownAreaElement`, `HOST_MEMBERS`,
  `SYNC_ATTRIBUTES` and re-exports such as `useHighlighter`. It imports
  `define` from `microtags/generic`, never from `microtags`, so it
  registers no engine and does not pull in alien-signals.
- **Default entry.** `src/index.ts` imports `src/engine.ts` first, then
  re-exports the element module. The engine module calls `signals()`
  from `microtags/signals/preact` with `@preact/signals-core`. ES module
  order, and `require` order in the CommonJS build, put the engine in
  place before `define()` upgrades the hosts already in the page.
- **Generic entry.** `src/generic.ts` re-exports the element module and
  does nothing else. A page on another engine registers it in a module
  that it imports first, then imports
  `@substrate-system/markdown-area/generic`. The `./*` export publishes
  it, so `exports` does not change. Both entries export the same names.
- **`@preact/signals-core`, not `@preact/signals`.** It is the same
  signal implementation (`@preact/signals` re-exports it), it is the
  peer that microtags declares, and it does not make every consumer
  install `preact`. An app that registers `@preact/signals` gets the
  same `effect` once npm dedupes `@preact/signals-core`, which microtags
  treats as the same engine, so the default entry does not throw there.
- **CommonJS.** `@preact/signals-core` is external in the CommonJS
  build, as `microtags` is, so a consumer shares the app's copy instead
  of a bundled second engine. The `/min` files bundle their own copy.
- **No engine option on the element.** The choice is microtags'
  page-level registration. The element does not read microtags' engine
  registry to guess which entry the page needed.

This changes two earlier records:

- [ADR-002](ADR-002-idempotent-registration.md) places registration
  "at the bottom of `src/index.ts`". It now happens at the bottom of
  `src/element.ts`; both entries get it by re-exporting that module.
- The example in
  [ADR-001](ADR-001-microtags-define-builder.md) predates `.value`
  props. With 0.1.12 it reads `ctx.props.example.value`, and imports
  `define` from `microtags/generic` on a page with a registered engine.

## Consequences

- A page with no engine of its own, or one on Preact signals, imports
  the package as before.
- A page on alien-signals, or one that runs components on the default
  `microtags` entry, fails when it imports the default entry, with
  microtags' "two signal engines" error. The README sends such pages to
  `/generic`. Mixing the default `microtags` entry with the default
  markdown area entry is not supported.
- `/generic` with no engine registered imports cleanly and fails only
  when a host upgrades, with microtags' "no signal engine" error.
  Imports are hoisted, so the README says to register the engine in its
  own module, imported first.
- `src/engine.ts` becomes a public subpath through `./*`. It only
  registers Preact signals, which is accepted.
- The minified default and generic entries share chunks, so a page
  loads only one of them.
- The engine is page-global, so each engine gets its own test bundle:
  the browser, Preact and Node suites run the default entry on Preact
  signals (the Preact suite registers `@preact/signals` first),
  `test:generic` runs `/generic` on alien-signals, and `test/dist.ts`
  checks both entries after an alien-signals registration in a fresh
  process.
