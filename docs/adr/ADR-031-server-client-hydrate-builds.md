# ADR-031: Server, client and hydrate builds through export conditions

**Date:** 2026-12-22

## Context

The package had one build for every environment. Its `exports` map
offered only `import` and `require`, so nothing could differ between a
server and a browser, and the render statics (`render` and
`renderParts`) were part of the element module.
[ADR-011](ADR-011-server-rendering.md) also told server code to import
`microtags/render-support` before the component.

## Decision

Each entry, the default one (`.`) and `/generic`, resolves to a build
through package export conditions, behind the same import path.

- **Module split.** `src/element.ts` holds the component and no server
  render code. `src/render-statics.ts` imports
  `microtags/render-support`, adds the statics to `MarkdownArea`, and
  gives hosts a `constructor` without them, so microtags does not fill a
  blank host ([ADR-010](ADR-010-client-render.md)).
- **Entries.** An entry only composes modules: engine registration first
  ([ADR-029](ADR-029-preact-signals-engine-by-default.md)), then the
  element, then the render statics. `/generic` skips the engine.

  | Build | Default entry | Generic entry |
  | --- | --- | --- |
  | Server | `src/server.ts` | `src/generic-server.ts` |
  | Client | `src/index.ts` | `src/generic.ts` |
  | Hydrate | `src/hydrate.ts` | `src/generic-hydrate.ts` |

- **Server and client have the same contents.** They are separate
  entries so that each can be built for its own environment, and can
  diverge later without a change to the `exports` map. An empty host
  still works in the client build, as before.
- **The hydrate build leaves out the render statics module**, and with
  it render support. It is for a page whose markup comes from the
  server. An empty host still works there, because setup writes the live
  preview itself. This amends ADR-010, which said there is no separate
  stripped browser build. The client build stays the default for
  browsers, since a page may call `MarkdownArea.render()` there.
- **`hydrate` is a custom condition.** No tool sets it, so a page opts in
  through its bundler config, and its imports do not change.
- **Conditions, in order:** `workerd` -> server, `hydrate` -> hydrate,
  `browser` -> client, `node` -> server, then `import` and `require` ->
  server. The first match wins. `workerd` comes before `browser` because
  Wrangler resolves with both. `hydrate` comes before `browser` because
  a bundler that is given `hydrate` sets `browser` too. Each condition
  has its own `types`, and the hydrate ones declare `MarkdownArea`
  without `render` and `renderParts`.
- **The server build registers render support itself.** This amends
  ADR-011: `MarkdownArea.render()` needs no other import. Importing
  `microtags/render-support` as well is harmless.
- **`./*` does not change**, so each build is also reachable by an
  explicit subpath, such as `/server` or `/hydrate`. That serves tools
  that cannot set a custom condition, such as an import map.
- **Formats per build.** This amends
  [ADR-007](ADR-007-dual-format-distribution.md), which shipped every
  file in every format.

  | Build | ESM | CommonJS | Minified ESM |
  | --- | --- | --- | --- |
  | Server | yes | yes | no |
  | Client | yes | no | yes |
  | Hydrate | yes | no | yes |

  Only server code still calls `require()`; browsers and bundlers take
  ESM. The minified files are for `<script type="module">` and import
  maps, so `./min/*` has no `require` target. The modules that the
  entries share, such as `/live-preview` and `/prism`, ship in all three
  formats, since server code uses them too.
- **CommonJS files have types of their own.** The package is
  `"type": "module"`, so TypeScript reads a `.d.ts` as an ES module, and
  under `module: node16` a CommonJS file cannot import one. Each `.cjs`
  has a `.d.cts` next to it, made from the `.d.ts`, and a `require`
  target names it.
- **`./index`, `./hydrate` and `./generic-hydrate` have keys of their
  own**, with only an `import` target. Without them `./*` would send a
  `require` to a `.cjs` file that is not built. `./generic` has a key
  already.

## Consequences

- Server code that still imports `microtags/render-support` keeps
  working.
- The `/element` subpath no longer has `render` or `renderParts`. Code
  that used them from there imports the root or `/generic` instead.
- The client and hydrate builds are ESM only through the root and
  `/generic`. A `require` under the `browser` or `hydrate` condition gets
  an ES module.
- A `require` of `/min/*`, `/index`, `/hydrate` or `/generic-hydrate`
  fails with `ERR_PACKAGE_PATH_NOT_EXPORTED`. CommonJS code requires the
  root or `/generic` instead. There is no `/min/server`.
- The condition must be set for the browser bundle only. A server bundle
  resolved with it has no `render`.
- The entries of a row or column must be changed together.
  `test/dist.ts` loads each one under its condition in a fresh Node
  process, and `test/hydrate.ts` runs the hydrate bundle on markup made
  by the server build.
