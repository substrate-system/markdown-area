# dist-cjs-esm-render-equivalence

Provenance: Focus 10.

## What and why

`package.json` exports a dual package: `import` -> `dist/index.js`,
`require` -> `dist/index.cjs` (plus `./min/*`). Both bundle `marked` and
`microtags`. Contract: for every string, the ESM and CJS builds return the
same `renderPreview`, `tokenize` and `MarkdownArea.render` output and the
same `UndoHistory` behavior; and each equals the source build. Also
`marked`'s version (`^18.3.0`; installed 18.3.0) is a hidden dependency of
`isNonLocal`: a bump can change cross-block lexer state without any source
change, so a differential between the packaged build and `src/` also catches a
stale `dist/`.

## Code paths

- `package.json` exports map; `dist/index.js`, `dist/index.cjs`,
  `dist/index.min.js`; `src/live-preview.ts`, `src/tokenizer.ts`.
- Dual-package hazard: `globalThis.Prism`, `useHighlighter` module-global
  state is per bundle; loading both builds in one process gives two
  independent highlighters (not a bug for one package, but a documented
  limit).
- `marked` incremental correctness: `isNonLocal` list (`]:`, empty list items,
  `#word` + setext, `<a `) in `tokenizer.ts:~238`.

## Failure scenarios

- `dist/` stale vs `src/` (build not run after a change).
- CJS build behaving differently on `import.meta` or top-level await.
- Min build vs non-min output mismatch.
- A `marked` minor bump: `rerenderSegments` != `renderSegments`.

## Open questions

- Is the `marked` range deliberate? `package.json` pins `^18.3.0`, `package-lock.json` is tracked, but no ADR, README or AGENTS.md text says the range is intended or when to re-run the differential. `(needs human input)`

## Instrumentation (corrected against existing-assertions.md)

No SDK assertions in `src/`; Bombadil does not touch the build. `test:ssr` and the other Node suites bundle `src/`, not `dist/`. `test/hegel/render.ts` already contains a dist equivalence test that skips when `dist/` is missing.

## Property changes

- Premise correction: the builds are not bundles. `build-esm` and `build-cjs` run esbuild on `src/*.ts` without `--bundle`, so `dist/index.js` and `dist/index.cjs` import `marked` and `microtags` as external packages. Only `*.min.js` is bundled. The "both bundle marked" premise is wrong, and a `marked` bump reaches `dist` through the consumer's install, not through the build.
- The CJS build is not self-contained: `dist/index.cjs` and `dist/live-preview.cjs` `require("./live-preview.js")` / `require("./tokenizer.js")`, the ESM files (the package is `"type":"module"`). It works on Node 22.12+ (require of ESM) and CI runs 22.x; there is no `engines` field. So ESM vs CJS output differences can only come from the entry files, and the equivalence test is mostly a stale-build and export-map check. Probe: ESM vs CJS `renderPreview` and `tokenize` agree on 20,000 values.
- New check inside this property: every `exports` target must exist after `npm run build`. `./min/*` with the `require` condition maps to `./dist/*.min.cjs`, which is never built (min output is ESM only), so `require("@substrate-system/markdown-area/min/index")` fails with MODULE_NOT_FOUND (verified with `require.resolve`; `import` resolves to `dist/*.min.js`). Candidate fault.
- Assertion type unchanged (`Always`), but it only runs against a fresh build.

## Evaluation refinements (2026-12-15)

Source: `evaluation/synthesis.md`. Applied to the catalog entry.

- Driver: Hegel-node. Run mode: CI-only, never an Antithesis target (implementability F11).
- Property widened: every `exports` target must resolve under `import` and `require`; `./min/*` with `require` maps to a never-built `dist/*.min.cjs` (MODULE_NOT_FOUND, verified), recorded as Targets "new". Premises corrected: builds are unbundled and CJS requires the ESM siblings. Test runs after `npm run build` or skips with a message.

### Investigation Log

#### Is `dist/` expected to be fresh at test time (build first)?

- Examined: ADR-007, `.gitignore` (dist ignored), `package.json` scripts, `.github/workflows/nodejs.yml`, `test/hegel/render.ts:557-680`; compared `dist/*.js` with a fresh esbuild of `src/*.ts` into `oq/dist-fresh/`; probe `oq/d1.cjs` and `oq/dist-fresh/d2.mjs`.
- Found: ADR-007 says a fresh clone has no `dist` and tests avoid it by importing `src`. CI runs `npm run build` before `npm test`. The `dist/` in this working tree is stale: `dist/live-preview.js` lacks the `image` and `comment` span classes and the unclosed-fence fix that `src` has; `renderPreview` of `"![a](b)"`, `"<!--x-->"` and `"```js\nx"` differ between `dist/live-preview.cjs` and `src`, and 826 of 20,000 generated values differ. ESM and CJS dist agree with each other on 20,000 values (they share the ESM tokenizer).
- Not found: a script that rebuilds `dist` before a Node test.
- Conclusion: resolved. The test must run after a build (CI does) or build into a scratch directory itself; a stale `dist/` is a finding, not noise, but only if the run is gated on a fresh build. `test/hegel/render.ts` already notes this.

#### Is the `marked` range pinned deliberately?

- Examined: `package.json` (`"marked":"^18.3.0"`), `package-lock.json` (tracked, 18.3.0, `.npmrc` empty), ADR-014 ("about 16KB measured on 18.3.0", "marked is not a full CommonMark implementation"), ADR-024, AGENTS.md ("A change to `marked` ... can need a new rule"), `git log -S'"marked"' package.json`.
- Found: the lockfile pins contributors and CI to 18.3.0; consumers resolve any 18.x. AGENTS.md acknowledges a marked change can need a new rule.
- Not found: any statement that the caret range was chosen on purpose, or a policy for bumps.
- Conclusion: tagged `(needs human input)`.
