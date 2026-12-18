# sut-path-reachability-anchors

Gap-fill for Gap 6 of `evaluation/synthesis.md` (sources: AF-F3, CB-4).
AF-F3 noted that every SUT-side suggestion in the catalog was an
`Always`/`Unreachable`, and that the SUT-side reachability set was absent.
These are `Reachable` markers on branches that only `src/` can see (a
skipped write, a suppressed or coalesced frame, a full-lex fallback). They
are suggestions: `src/` is not modified by this analysis, and adding them
is an owner decision.

## Sites

| # | Location | Message | Branch |
|---|---|---|---|
| S1 | `src/patch.ts:241-244`, the `return` after the serialized range equals the parsed markup | `patchHost skipped a write: range already matched` | ADR-022 no-op write |
| S2 | `src/tokenizer.ts:149-150`, `retokenizeBlocks` full-lex branch, split by which predicate of `isNonLocal` matched | `retokenizeBlocks full lex: link reference definition` | `]:` |
| S3 | same | `retokenizeBlocks full lex: open a tag` | `<a ` |
| S4 | same | `retokenizeBlocks full lex: empty list item` | `EMPTY_ITEM` |
| S5 | `src/index.ts:1403-1404`, `head--` or `tail--` taken | `limitEdit widened the edit to keep a surrogate pair` | pair rounding of the edit range |
| S6 | `src/index.ts:1408`, `room--` taken | `limitEdit shortened the kept text to keep a surrogate pair` | pair rounding of the cut |
| S7 | `src/index.ts:663`, maxlength branch entered | `maxlength cut rewrote a user edit` | `limitEdit` result differs from the edit |
| S8 | `src/index.ts:624-639`, after `run()` with 2 or more `input` events counted while `scriptEditing` (a counter next to `scriptChanged` at `:595`) | `script edit folded several input events into one commit` | ADR-025 fold |
| S9 | `src/index.ts:213`, `scheduleRestyle` returning because `composing` | `re-style suppressed by an open composition` | ADR-012 deferral |
| S10 | `src/index.ts:1242-1244`, `restyleAll` entered while `pendingRestyle` is true | `highlighter notification coalesced into a queued re-style` | notify during a pending edit |
| S11 | `src/index.ts:1274`, `cancelAnimationFrame` with a non-zero `rafId` | `teardown cancelled a queued re-style` | G-L-5 |

S2 to S4 need `isNonLocal` split into three tests at the call site (or a
helper returning which one matched); the trigger patterns stay in one
place, unlike the workload copies in `workload-interleaving-anchors`
A10-A12.

## Channel (implementability F1)

`src/` runs in two places:

- Node (Hegel Node suites, SSR): `tokenizer.ts` and `live-preview.ts`
  sites (S2-S4) can call the Antithesis JavaScript SDK directly; it is a
  no-op outside Antithesis.
- Chromium page: the JS SDK is not assumed to emit from a page (no native
  library or output file there; implementability F1, unverified against
  the SDK docs). Fallback: a page-global hit table,
  `window.__reached[message] = (window.__reached[message] ?? 0) + 1`,
  behind a build-time flag so the published bundle carries none of it.
  The Hegel driver reads the table at the end of each run (and the
  Antithesis driver relays it to the Node SDK as `Reachable` per message).
  Bombadil cannot express `Reachable`; it is not a channel here.

A shared `report(kind, message, details)` helper with two backends (SDK
in Node, page table in the browser) keeps one call per site.

## Relationship to the workload anchors

S5, S6, S8, S10 and S11 have workload-side approximations (A13, A14, A2,
A9). The SUT-side ones are exact: A2 cannot tell whether `pendingRestyle`
was true, A13 computes the model's cut, not `limitEdit`'s. S1, S7 and S9
have no workload equivalent that reads the branch itself.

## Why `Reachable`

Each marks the fact that a branch ran. None states a condition beyond
that, so `Sometimes(cond)` would be `Sometimes(true)`, which the catalog
guidance calls a smell.

## Optional companion (C21)

A counter in the `watchEdits` callback (`src/patch.ts:30-32`) for
`pending.length`, reported as a high-water mark, would make
`long-run-host-resources-bounded` check 7 exact outside compositions. It
is a metric, not an assertion, until an owner sets a cap.

## Hook design (second pass, 2026-12-15)

A reporting helper in `src/` would be published: `build-cjs`, `build-esm`
and `build-esm:min` compile every `src/*.ts` file as an entry, with no
`--define`, so a `src/report.ts` would ship as `dist/report.*`. A lighter
form needs no build change: each site calls an optional global hook,
`globalThis.__markdownAreaReport?.(kind, message, details)`, which is
undefined in production (one property read per site) and is installed by
the test bundle (in the page) or by the Node suites (calling the SDK or
writing fallback JSON lines). The `report(kind, message, details)` helper
below then lives in `test/`, not `src/`. The relay driver writes a
`hit: false` declaration per message at start, so an unreached site is
reported (fallback API, `reference/sdk/fallback/assert.md`).

Under Bombadil, the page's branches (these sites included) already get
Bombadil's own coverage instrumentation (`docs/bombadil.md`,
`--instrument-javascript`, default `files,inline`; `--coverage-symbols`
maps branch ids to script, function and line). That may steer Bombadil's
exploration without any `src/` change, but it yields no named property
per site.

## Open questions with context

- Will the owner accept test-only instrumentation in `src/` behind a
  build flag? If not, only the workload anchors exist, and S1, S7 and S9
  have no observation at all. `(needs human input)`
- Does the Antithesis JS SDK run in a Chromium page? If it does, the page
  table is unnecessary and the anchors guide exploration directly.
  `(partial: the docs say browser JavaScript instrumentation is
  unsupported and the JS SDK is available on request; the fallback JSON
  API covers the relay)`

### Investigation Log

#### Will the owner accept test-only instrumentation in `src/`? (2026-12-15)

- Examined: AGENTS.md (all sections), `docs/adr/INDEX.md` and ADR-007
  (dual-format distribution), ADR-008 (browser and Node tests),
  `package.json` build and test scripts, `grep` of `src/` for
  `process.env`, `import.meta.env` and globals.
- Found: `src/` reads no environment and has no test hooks; the builds
  compile every `src/*.ts` with no defines, so any new file or flag is a
  new published surface. AGENTS.md's only rule on build contents is that
  the main entry stays Prism-free. The optional-global hook above avoids
  a new file and a build flag.
- Not found: any precedent or statement for or against test
  instrumentation in `src/`.
- Conclusion: `(needs human input)`; the hook design lowers the cost of a
  yes.

#### Does the Antithesis JS SDK run in a Chromium page? (2026-12-15)

- Examined: `node_modules/@antithesishq/` (only `bombadil` is installed);
  Antithesis docs fetched 2026-12-15 (`reference/sdk.md`,
  `reference/sdk/javascript_sdk.md`, `reference/sdk/fallback.md`,
  `reference/sdk/fallback/assert.md`).
- Found: "We do not support instrumenting JavaScript code that runs in a
  browser" and "Contact us about the availability of the JavaScript SDK".
  The fallback API (JSON lines in `$ANTITHESIS_OUTPUT_DIR/sdk.jsonl`) lets
  the Node driver emit `Reachable` lines for hits read from the page.
- Not found: a statement on running SDK assertions (as opposed to
  instrumentation) in a page.
- Conclusion: `(partial: ...)`; the page table plus the fallback relay is
  the working channel.
