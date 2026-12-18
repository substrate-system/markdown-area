# sut-guard-assertions-node

Gap-fill for Gap 6 of `evaluation/synthesis.md` (promote the SUT-side
suggestions to catalog entries). These are the `Unreachable` guards in the
pure modules, the two of the five suggestions that can use the Antithesis
JavaScript SDK directly because the code also runs in Node. A third guard
for the same file is added from `prism-load-failure-recovery`'s new
defect class.

## Sites

| # | Location | Type and message | Details |
|---|---|---|---|
| G1 | `src/tokenizer.ts:82`, before the `if (at === -1) continue` in `lexBlocks`, guarded by `at !== offset` (second pass) | `Unreachable("lexBlocks: lexed block not at the expected offset")` | `{ from, to, at, offset, blockType, rawLength, rawHead: raw.slice(0, 40) }` |
| G2 | `src/prism.ts:91`, first line of `startLoad` | `Unreachable("prism adapter: loader started for a non-own language name")`, guarded by `!Object.hasOwn(languages, lang)` | `{ lang }` |
| G3 | `src/prism.ts:81`, in `settle` | `Unreachable("prism adapter: name marked ready without an own Prism grammar")`, guarded by `ok && !!Prism.languages[name] && !Object.hasOwn(Prism.languages, name)` | `{ name }` |

G1: C14. A block `marked` lexed but whose `raw` is not found in the slice
is dropped silently; block tiling and text preservation both break, and
`trailing-whitespace-keeps-block-tokens` found a probe-confirmed shape
(trailing whitespace on the last line). `blocks-tile-value` and
`trailing-whitespace-keeps-block-tokens` see the effect; the guard sees
the cause, on every input any workload produces, including the browser
re-style of a page under Bombadil.

G2: both callers check `Object.hasOwn(languages, lang)` first (`:112`,
`:127`), so this is a regression guard for a future caller. It is not
expected to fire.

G3: `prism-load-failure-recovery` found that `settle` reads
`Prism.languages[name]` through the prototype, so a mapped `constructor`
or `__proto__` whose loader registers nothing is marked ready and
`highlight` runs with an inherited value as the grammar. The guard names
that state at the point it is created. It is expected to fire on that
property's inherited-name inputs.

## Channel (implementability F1)

- Node (Hegel Node suites, `test/ssr.ts`, the SSR render path): the
  Antithesis JS SDK's `Unreachable` directly. It is a no-op outside
  Antithesis, so CI runs need a second backend: the same helper throws
  (or records) when an env flag is set, so the Node Hegel suites fail on a
  hit.
- Chromium page (both modules are bundled into the page): the SDK is not
  assumed to emit there. Fallback: push `{ message, details }` to
  `window.__violations` and `console.error('[antithesis] ' + message)`.
  The browser Hegel test fails a case on any new entry; Bombadil's
  `noConsoleErrors` catches the `console.error` on the harness page; the
  Antithesis driver relays entries to the Node SDK with the same message.

## Why `Unreachable`

Each names a state that must never occur: a lexed block with no place in
the value, a loader for a name the caller does not own, a ready name with
no own grammar. There is no rate or condition to track.

## Property changes (second pass, 2026-12-15)

G1 moves from `at === -1` to `at !== offset`: `Unreachable("lexBlocks:
lexed block not at the expected offset")` placed before the `continue`,
with `at` (`-1` for a miss) in the details. The loop's own `offset` is the
expected start, because the blocks `marked` returns tile its input, so one
guard covers both halves of C14 (a skipped block and a block mapped onto a
later copy of its `raw`). Probe below.

## Open questions with context

- Will the owner accept a reporting helper in `src/` (with a build flag so
  the published bundle has no SDK import)? Without it these guards exist
  only as the workload properties they back. `(needs human input)`

### Investigation Log

#### Should G1 also fire when the block is found at a later copy of its `raw`? (2026-12-15)

- Examined: `src/tokenizer.ts:75-94` (`lexBlocks`: `at =
  source.indexOf(block.raw, offset)`, then `offset = at +
  block.raw.length`); `blocks-tile-value.md` and
  `trailing-whitespace-keeps-block-tokens.md` investigation logs (misses
  only for the last block, when `marked` rewrites the `raw` of a final
  `list` or `html` block); probe `oq6/g1.cjs` with marked 18.3.0: 100,000
  values of 1-6 lines from 26 line shapes (lists, quotes, fences, indented
  code, html, reference definitions, tables, task items, NBSP, trailing
  spaces and tabs, empty items), each block's `raw` searched exactly as
  `lexBlocks` does.
- Found: 5,639 misses (`at === -1`, all end-of-value rewrites as already
  logged) and 0 blocks found at a position other than `offset`. So
  `offset` is the expected start of every found block, and `at !== offset`
  is a single condition for both halves.
- Not found: a later-copy mapping in this sample.
- Conclusion: resolved; G1 restated (Property changes), removed from Open
  Questions.

#### Will the owner accept a reporting helper in `src/`? (2026-12-15)

- Examined: as in `sut-path-reachability-anchors.md` (AGENTS.md, ADR
  index, build scripts, `src/` environment reads).
- Found: no hooks or flags exist; `src/*.ts` are all published entries.
  The optional global hook described there needs no build change.
- Conclusion: `(needs human input)`.
