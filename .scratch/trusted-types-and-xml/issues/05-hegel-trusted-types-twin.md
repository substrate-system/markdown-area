# 05: Hegel property: the Trusted Types twin

**What to build:** the Hegel browser suite gets one property: for any
default value, a markdown area on a page that enforces Trusted Types
has the same `value` and the same preview text as its twin on a plain
page. For that, the Hegel browser bundle learns to open fixture pages.

**Blocked by:** 02

**Touches:** `test/_element-bundle.mjs` (new: `elementBundle`),
`test/build-pages.mjs`, `test/hegel/build-browser.mjs`,
`test/hegel/pages.ts` (new), `test/hegel/pages.entry.ts` (new),
`test/hegel/browser.ts`

**Status:** done

Where this file and `spec.md` differ, this file is right.

## The fixture page seam (made by ticket 01)

`test/_fixture-page.ts` opens a **fixture page**: an iframe from a
Blob URL in which the element runs in its own realm. It needs the
element as one classic script, the string constant `ELEMENT_BUNDLE`,
which the bundler puts into the suite with esbuild's `define`.
`test/build-pages.mjs` does that for the pages suite: it bundles
`./src/index.ts` (`bundle:true`, `format:'iife'`, `write:false`,
`loader:{ '.css':'text' }`) and passes the code as
`define:{ ELEMENT_BUNDLE:JSON.stringify(code) }` when it bundles
`test/pages.ts`.

- `openPage({ type, csp, body, before })` resolves to a `FixturePage`
  with `win`, `doc`, `errors` (messages of the page's uncaught
  errors), `violations` (one entry per `securitypolicyviolation`
  event), `host(id)`, `parsed(id)` and `close()`.
- `nextFrame()` resolves after a frame, when a pending re-style has
  run.
- A page that enforces Trusted Types is
  `openPage({ csp:"require-trusted-types-for 'script'" })`. Since
  ticket 02 the element renders there through its `markdown-area`
  policy.

The element must run in the enforcing page's own realm for the
property to mean anything, which is why the hosts are made on fixture
pages and the Hegel module itself does not import `src/`.

## The bundle

Move the element build out of `test/build-pages.mjs` into
`test/_element-bundle.mjs`, which exports `elementBundle()` (async,
resolves to the IIFE code as a string), and use it in both build
scripts: `build-pages.mjs` as before, and `build-browser.mjs` by adding
`define:{ ELEMENT_BUNDLE:JSON.stringify(await elementBundle()) }` to
its `esbuild.build` call.

## How the Hegel browser suites run

`test/hegel/build-browser.mjs <entry>` bundles one entry to stdout for
tapout, and the bundle runs the suite inside an iframe of tapout's
page. Fixture pages are then iframes inside that iframe, which works.
Each suite is a module `test/hegel/<name>.ts` with an entry
`test/hegel/<name>.entry.ts` (copy `test/hegel/restyle.entry.ts`: its
header names the command, and it sets `window.testsFinished` in
`GLOBAL_TEST_RUNNER.onFinish`), and `test/hegel/browser.ts` imports
every suite module.

- A property is registered with `propertyAsync(name, fn, { weight })`
  from `test/hegel/_property.ts`. `weight` scales the 1000 base cases;
  use `0.2`.
- A value is drawn with `tc.draw(generator, 'label')`. The generator
  for any Markdown value is `markdown` in `test/hegel/_generators.ts`.
- `assertEqual(actual, expected, what)` from `_property.ts` throws
  with both values shown.
- Hegel reruns the body while it shrinks, so each case builds its
  hosts inside `try` and removes them in `finally`.
- Do not reject draws with `assume` or `filter`; build the case.

Run the new suite alone, always with `-t`:

```sh
node test/hegel/build-browser.mjs test/hegel/pages.entry.ts |
    node ./scripts/tapout.mjs -t 3600000
```

The Hegel browser suites are not part of `npm test`, so the gate does
not run this property. Run the command above yourself before you call
the ticket done. tapout fails a run on any console error and crashes
on a console warning. Browser suites share port 8123 and
`scripts/tapout.mjs` waits for it; never kill another run that holds
the port.

## The shape of the property

Opening a page loads the whole element, so open the two pages once for
the suite (lazily, in the first case) and reuse them: one that
enforces Trusted Types and one plain. In each case:

1. Draw `value` with `markdown`.
2. On each page make a host with
   `page.doc.createElement('markdown-area')`, set its `textContent` to
   `value` (the default value comes from the host's children, and
   `textContent` is not a Trusted Types sink), and append it to
   `page.doc.body`.
3. Wait `nextFrame()`.
4. Compare the two hosts' `value`, and their `textContent`, with
   `assertEqual`.
5. Check that the enforcing page has reported no error and no
   violation so far.
6. In `finally`, remove both hosts.

Never use `innerHTML`, `outerHTML` or `insertAdjacentHTML` on a
fixture page's nodes: on the enforcing page that is itself a
violation.

## If the property fails

A failing property is a defect, not a reason to narrow the property.
Do not weaken it, filter its values, or add an exclusion. Find the
cause in `src/` (or in the test's own steps, if they are wrong), fix
it there, add a regression case to `test/pages.ts`, and write a fault
report as the "Fault reports" section of `AGENTS.md` describes.

## House rules

- TypeScript: no space between a colon and its type, no line over 80
  columns, ternaries with `?` and `:` at the ends of lines. No em
  dashes and no arrow characters in comments or docs: write `--` and
  `->`. No emojis.
- `npm run test:types`, `npm run lint` and `npm test` must stay clean.
  Stop every process you start.

## Acceptance criteria

- [x] `npm run test:pages` still passes, built through
  `elementBundle()`
- [x] The command in the header of `test/hegel/pages.entry.ts` runs
  the new suite alone in tapout and exits 0
- [x] Another Hegel entry still builds:
  `node test/hegel/build-browser.mjs test/hegel/form.entry.ts` writes
  a bundle with no build error
- [x] For any value drawn with `markdown`, the host on the enforcing
  page and its twin on the plain page have the same `value` and the
  same `textContent`
- [x] The enforcing page has reported no error and no violation after
  any case
- [x] The two pages are opened once for the suite, and each case
  removes its hosts in a `finally`
- [x] The property is named so that it reads as a statement, and runs
  with `weight:0.2`
- [x] `test/hegel/browser.ts` imports the suite, so
  `npm run test:hegel:browser` runs it, and `npm run test:types` and
  `npm run lint` pass
