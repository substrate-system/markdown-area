---
sut_path: /Users/nick/code/markdown-area
commit: 1b7145280df289b7b26187a1a52d00b72c340342
updated: 2026-12-15
external_references: []
---

# Deployment Topology

## Summary

The SUT is a client-side library: a `<markdown-area>` custom element plus
pure modules (tokenizer, live preview, undo history, Prism adapter, server
render). It has no server, no network peers, no persistence and no
processes of its own. All of its concurrency is the browser event loop
(rAF, microtasks, queued `selectionchange`, MutationObserver delivery,
async grammar loads). Antithesis therefore adds value here by exploring
*event orderings and input sequences* inside one browser, not by injecting
network or node faults.

The minimal topology is **one container**: it serves the demo page and runs
a headless Chromium driven by the workload. Splitting the static server
from the browser buys no useful fault surface (a partition between them
only fails the page load) and doubles the state space.

```text
+-------------------------------------------------------------+
| workload (single container)                                 |
|                                                             |
|  static server  --HTTP localhost-->  headless Chromium      |
|  (vite preview of example/        (Bombadil spec or tapout  |
|   or test bundle)                  + Hegel wasm properties) |
+-------------------------------------------------------------+
```

## Components

| Container | Image source | Role | Runs | Connections | Replicas |
|---|---|---|---|---|---|
| `workload` | New Dockerfile: `node:22-bookworm` + Playwright Chromium deps + `npm ci` of this repo | client + service (the SUT is a library loaded into the page) | (a) `vite preview` of the built demo (`npm run build-example`) on localhost, then `bombadil browser test --headless test/bombadil.ts` against it; or (b) the Hegel browser bundle (`test/hegel/build-browser.mjs`) in headless Chromium through tapout (`npm run test:hegel:browser`), which serves the page on localhost port 8123. The Hegel suites build their own hosts, forms, fieldsets, iframes and shadow roots, so (b) is already a purpose-built harness and does not need the demo page. The run may target the demo page or a harness page | localhost only | 1 |

No dependency containers: `marked`, `microtags` and Prism are bundled into
the page. No Dockerfile exists in the repo today.

## Test template (for `/antithesis workload`)

`/opt/antithesis/test/v1/markdown-area/`:

- `singleton_driver_bombadil.sh` -- runs the Bombadil spec against the demo
  for the timeline. Bombadil already emits Antithesis-compatible
  properties (`always`) and explores actions.
- `singleton_driver_hegel_browser.sh` -- runs the Hegel browser suite
  (`npm run test:hegel:browser`). Hegel's `Backend.Urandom` / `workload`
  profile is documented to draw entropy from Antithesis when running
  under it; whether the browser (wasm) engine does so is unverified --
  `BROWSER.md` says the wasm engine reports to Antithesis only from the
  native library. Treat browser Hegel failures as driver exit codes.
- `first_build.sh` is NOT used for readiness; the container's entrypoint
  builds the demo and emits `setup_complete` before any command runs.
- Helpers (bundle builder, server launcher) live under `helper_*`.

Node-only Hegel suites (`npm run test:hegel:node`) are deterministic pure
functions; they gain little from Antithesis and are better run in CI.

## SDK selection

- Workload: the Antithesis JavaScript SDK is not needed for Bombadil
  (it reports its own properties) nor for Hegel (it reports through
  libhegel under Antithesis). If SUT-side assertions are added (see the
  property catalog's instrumentation notes), they would use the
  JavaScript SDK in the page bundle, which is a no-op outside Antithesis.

## Assumptions

- Antithesis can run headless Chromium in a container (Bombadil documents
  running inside Antithesis).
- The Hegel wasm engine reports to Antithesis only from the native library
  (per `BROWSER.md`), so browser-run Hegel properties surface as test
  failures (TAP exit code), not as Antithesis assertions.

## Decisions

- The Antithesis run may target the demo page (`example/`) or a harness
  page (owner's answer). A Bombadil leg that needs forms, fieldsets or
  shadow roots needs a harness page of its own.
- The Hegel browser bundle runs through tapout, the project's one browser
  runner. tapout uses port 8123, so one browser suite runs at a time.

## Documentation lookups for `/antithesis workload`

- Whether Antithesis counts a non-zero exit of a `singleton_driver_`
  command as a property failure. The Antithesis documentation answers
  this; it needs no decision from the owner.

## Open Questions

- How should page-side violations (`window.__violations`, see catalog
  Category 11) reach the SDK? `(needs human input)`
