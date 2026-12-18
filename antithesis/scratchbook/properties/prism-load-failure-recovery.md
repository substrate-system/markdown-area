# prism-load-failure-recovery

Focus 3 (Failure Recovery). Node.

## What led here

`src/prism.ts:76-111` (`settle`, `startLoad`) and `:113-118` (`highlight`):

- `startLoad` catches a synchronous throw and a rejection (`pending.then(ok,
  fail)`), so `load()` should "never reject". `done` is cached in `loads` by
  loader function, so retries are impossible: "A failed name stays failed for
  the life of the page" (documented).
- A loader that resolves without registering a grammar: `settle(loader, true)`
  computes `available = ok && !!Prism.languages[name]`; unavailable -> status
  `failed`, silently, no notification.
- Names sharing a loader: `settle` marks all names; `ready` listeners fire once
  per ready name (N notifications for one load, each triggering `restyleAll`
  in every host).
- `highlight` for a non-`ready` status calls `startLoad` then returns `null`:
  never throws for unknown/failed/loading. For `ready`, `Prism.highlight` is
  unguarded (see host-recovers-after-failed-restyle).
- Alias names (`js`) not registered by Prism fail permanently even when
  `javascript` loaded (C17).
- Process-global `Prism.languages` is shared across tests and instances; readiness
  is per `prism()` instance.

## Failure scenario

Loader rejects / throws synchronously / returns a non-promise / never settles /
resolves without registering / registers the wrong key / registers then
deletes. Oracle (per instance, per name):

1. `load(lang)` always returns a promise that resolves (never rejects, no
   unhandled rejection).
2. `highlight(code, lang)` returns `null` (never throws) until `ready`; after
   a successful load it returns HTML whose text equals `code`.
3. A failed or unsettled name does not poison other names, other instances,
   or a second `prism()` using a working loader.
4. Listener notification count equals the number of names that became ready;
   zero for failures.
5. Unknown names (including `__proto__`, `constructor`, `toString`) call no
   loader (`Object.hasOwn` guard).

## Open questions

- Should a never-settling loader surface a timeout? `(needs human input)`

## Instrumentation status

Missing. Prism-adapter behaviour has example tests (test/ssr.ts, node suites)
but no generated loader failure schedule.

## Evaluation refinements (2026-12-15)

Source: `evaluation/synthesis.md`. Applied to the catalog entry.

- Driver: Hegel-node. Run mode: CI-only.
- Property adds "a name becomes ready only when its own grammar key is registered" (inherited-name finding); `__proto__` and `constructor` are a reported defect class. Two resolved questions dropped.

### Investigation Log

#### Should a never-settling loader eventually surface (timeout)?

- Examined: `src/prism.ts` (no timer anywhere), README "Code highlighting" (names with failing loaders stay plain; `load()` "resolves once it is available or has failed"), Node probe `oq3/n.ts` (loader `() => new Promise(() => {})`).
- Found: `load('hang')` stays pending, `highlight` returns `null` for that name every time, and no other name is affected. No document mentions hangs.
- Conclusion: `(needs human input)`. The property asserts only no-throw, no-poison and no notification for an unsettled name.

#### Is permanent failure after a transient error intended?

- Examined: README lines 626-629 ("A failed load is not retried"), `src/prism.ts` header comment ("A failed name stays failed for the life of the page"), `loads` cache by loader.
- Found: documented as intended in both places.
- Conclusion: resolved. The property asserts stays-failed. Question removed.

#### A loader shared by N names triggers N notifications; accepted?

- Examined: `settle`, probe `oq3/n.ts`.
- Found: two names on one loader gave 2 notifications per listener; the code comment says "once per language that became available". In the element they collapse into one frame.
- Conclusion: resolved as intended-by-code (explicit comment). Question removed.

#### Further finding while probing (changes the property)

- Probe `oq3/n.ts`: `Prism.languages` is a plain object, so `!!Prism.languages[name]` in `settle` is true for inherited names. A name mapped to a loader that registers nothing is `failed` for `ok`-style names (`empty`, `wrongKey`, `nonPromise`, `throwSync`, `rej`), but the name `constructor` (own key of `languages`, loader resolves without registering) became `ready` and `highlight` then ran `Prism.highlight` with `Object` as the grammar. `toString` and `__proto__` were not own keys of the mapping and returned `null` through the `Object.hasOwn` guard. Effect: the model "ready iff the loader registered an own grammar" fails for names such as `constructor`, `toString`, `valueOf` when they are mapped. Unlikely in real use (the page author names the fences), but the generator draws such names, so the oracle must either exclude them or record this as a confirmed defect (C17 class). `load()` never rejected, no unhandled rejection, no notification for failed names in any of the probed loader kinds.

Probe scripts: `/private/tmp/claude-501/s/109694201414/scratchpad/oq3/` (Chromium via Playwright; harness `run.cjs` + `page.js`).
