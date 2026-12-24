# 01: Fixture pages suite (`test:pages`)

**What to build:** a tapout suite, `npm run test:pages`, that opens the
built markdown area on a page of its own and drives it from the test. A
test can open an HTML or an XHTML page, give it a Content Security
Policy and a script that runs first, read what the page reported
(uncaught errors, policy violations), see the nodes a host had before
the element was defined, type into a host and undo. This ticket changes
no code in `src/`: it builds the test seam the rest of the feature
needs, and every test it adds passes on today's code.

**Blocked by:** None (can start immediately)

**Touches:** `test/build-pages.mjs` (new), `test/pages.ts` (new),
`test/_fixture-page.ts` (new: `openPage`, `typeText`, `undo`,
`sameAsTwin`, `nextFrame`, `nextTask`, `PageOptions`, `FixturePage`,
`MdArea`), `package.json` (`test:pages`, `test`)

**Status:** done

Where this file and `spec.md` differ, this file is right. The spec was
written without running anything; this file was written after probes
against the repo.

## Why a page of its own

The later tickets test the element on a page that enforces Trusted
Types, on a page served as `application/xhtml+xml`, and in an XML
document. tapout serves one fixed HTML page and has no `--html` option
(the spec's guess), so a **fixture page** is an `<iframe>` whose `src`
is a Blob URL:

- A Blob of type `text/html` whose markup has
  `<meta http-equiv="Content-Security-Policy" content="...">` enforces
  that policy. Verified: Trusted Types is enforced there.
- A Blob of type `application/xhtml+xml` gives a real XHTML document
  (`document.contentType` says so) and runs classic scripts. Chromium
  runs no module scripts in an XML document, so the element is loaded
  as a classic script.

The element must run inside the fixture page's own realm (its own
`customElements`, its own `trustedTypes`). So the build makes two
bundles: the element (`src/index.ts`, format `iife`) as a string, and
the suite, with the string embedded as the constant `ELEMENT_BUNDLE`.

## Names

- `test/build-pages.mjs`: bundles `./src/index.ts` with esbuild
  (`bundle:true`, `format:'iife'`, `write:false`,
  `loader:{ '.css':'text' }`), then bundles `./test/pages.ts` with
  `define:{ ELEMENT_BUNDLE:JSON.stringify(<that code>) }` and
  `loader:{ '.css':'text' }`. With no `outfile` the second build
  writes to stdout. Model it on `test/build-hydrate.mjs`.
- `package.json`: `"test:pages": "node ./test/build-pages.mjs | node
  ./scripts/tapout.mjs -t 60000"`, and `&& npm run test:pages` at the
  end of the `test` script.
- `test/pages.ts`: the suite. It imports `./_fixture-page.js` first.
  Like `test/hydrate.ts`, it registers
  `GLOBAL_TEST_RUNNER.onFinish(...)` to set `window.testsFinished`
  (and `window.testsFailed` when a test failed).
- `test/_fixture-page.ts`: the helper, described below.

## `test/_fixture-page.ts`

```ts
export interface PageOptions {
    /** `'html'` (the default), or `'xhtml'`. */
    type?:'html'|'xhtml';
    /** A Content-Security-Policy, set by a `<meta>` in the head. */
    csp?:string;
    /** HTML markup of the body, parsed before the element is defined. */
    body?:string;
    /** Script source that runs before anything else on the page. */
    before?:string;
}

export interface FixturePage {
    win:Window&typeof globalThis;
    doc:Document;
    /** Messages of the page's uncaught errors so far (a copy). */
    readonly errors:string[];
    /** One entry per `securitypolicyviolation` event so far (a copy). */
    readonly violations:string[];
    /** The markdown area with this id. */
    host(id:string):MdArea;
    /** Every node under that host as the parser made it, in order. */
    parsed(id:string):Node[];
    /** Remove the iframe and revoke its Blob URLs. */
    close():void;
}

export function openPage (options?:PageOptions):Promise<FixturePage>
```

Other exports:

- `MdArea`: `HTMLElement` plus `value`, `defaultValue`,
  `selectionStart`, `selectionEnd`, `setSelectionRange(start, end)`
  and `format(command:FormatCommand):boolean` (`FormatCommand` is a
  type import from `../src/format.js`).
- `nextFrame()`: resolves in a task after the next animation frame
  (`requestAnimationFrame(() => setTimeout(resolve, 0))`). A pending
  re-style has run by then.
- `nextTask()`: `setTimeout(resolve, 0)`.
- `typeText(page, text)`: types into the page's focused host, as a
  keystroke would. It calls the **main** page's
  `Document.prototype.execCommand`, taken when the helper module
  loads, with `this` set to `page.doc` and the arguments
  `('insertText', false, text)`. The element wraps `execCommand` only
  in its own realm, so this call is a plain browser edit with a native
  `input` event. `page.doc.execCommand(...)` is something else: a
  page's script edit (ADR-025).
- `undo(host)`: dispatches a `beforeinput` event with
  `inputType:'historyUndo'`, `bubbles:true`, `cancelable:true` on the
  host, made with the `InputEvent` of the host's own window
  (`host.ownerDocument.defaultView`).
- `sameAsTwin(t, host, twin, what)`: two assertions, that the hosts
  have the same `value`, and that
  `serializeNodes(host.childNodes)` equals
  `serializeNodes(twin.childNodes)` (`serializeNodes` from
  `../src/serialize.js`; it compares nodes by `localName` and
  `nodeType`, so it works across documents and document types).

How the page is put together. This is adapted from the probe that was
run, and encodes the order of the scripts, which matters: the trap is
the first script on the page, with `before` appended to it, so `before`
runs ahead of the element and its errors are recorded; the snapshot
runs after the body is parsed and before the element is defined.

```ts
declare const ELEMENT_BUNDLE:string

const XHTML = 'http://www.w3.org/1999/xhtml'

// First script on the page. A cancelled error does not fail the run.
const TRAP = `
window.__errors = [];
window.__violations = [];
addEventListener('error', function (event) {
    __errors.push(String(event.message));
    event.preventDefault();
});
document.addEventListener('securitypolicyviolation', function (event) {
    __violations.push(event.violatedDirective + ' ' + event.sample);
});
`

// After the body is parsed, before the element is defined.
const SNAPSHOT = `
window.__parsed = {};
document.querySelectorAll('markdown-area[id]').forEach(function (host) {
    var nodes = [];
    (function walk (node) {
        node.childNodes.forEach(function (child) {
            nodes.push(child);
            walk(child);
        });
    })(host);
    __parsed[host.id] = nodes;
});
`

function blobUrl (text:string, type:string):string {
    return URL.createObjectURL(new Blob([text], { type }))
}

/** The same markup as well-formed XML, for an XHTML page. */
function asXml (html:string):string {
    const template = document.createElement('template')
    template.innerHTML = html
    const xml = new XMLSerializer()
    return Array.from(template.content.childNodes)
        .map(node => xml.serializeToString(node))
        .join('')
}

// `urls`: the trap (with `before` appended), the snapshot, the element.
function pageMarkup (options:PageOptions, urls:string[]):string {
    const [trap, snapshot, element] = urls
        .map(url => `<script src="${url}"></script>`)
    const meta = options.csp ?
        '<meta http-equiv="Content-Security-Policy" ' +
            `content="${options.csp}"/>` :
        ''
    const body = options.body ?? ''
    return options.type === 'xhtml' ?
        '<?xml version="1.0" encoding="utf-8"?>' +
            `<html xmlns="${XHTML}"><head><title>fixture</title>` +
            `${meta}${trap}</head><body>${asXml(body)}` +
            `${snapshot}${element}</body></html>` :
        '<!doctype html><html><head><meta charset="utf-8"/>' +
            `${meta}${trap}</head><body>${body}` +
            `${snapshot}${element}</body></html>`
}
```

`openPage` makes the three script Blob URLs (type `text/javascript`),
then the page Blob URL (type `text/html` or `application/xhtml+xml`),
sets it as the `src` of a new `<iframe>` appended to `document.body`,
waits for the iframe's `load` event and then `nextFrame()`. The scripts
are classic and parser-blocking, so at `load` the element is defined
and every host in `body` is set up. `errors` and `violations` return
copies of the page's `__errors` and `__violations` arrays.

Server-rendered markup for a test comes from the real server render:
`MarkdownArea.render({}, { attrs:{ id:'server', name:'body' },
children:value })`, with `MarkdownArea` imported from `../src/index.js`
in `test/pages.ts`. Keep the import of `./_fixture-page.js` first. The
import defines the element on the main page too, which is harmless: no
host is ever put there.

## Rules for tests on a fixture page

- A fixture page's nodes belong to another realm. `instanceof
  HTMLElement` is false for them; compare `localName` and `nodeType`.
  On an XHTML page `tagName` and `nodeName` are lower case.
- Never use an HTML sink (`innerHTML`, `outerHTML`,
  `insertAdjacentHTML`) on a fixture page's nodes. Put markup in
  `body`, or build nodes with `createElement` and `textContent`. On a
  Trusted Types page a sink is a violation, the browser logs it as a
  console error, and tapout fails the whole run on any console error.
- For the same reason nothing in this ticket can show a policy being
  enforced: every enforced violation fails the run. The `csp` option
  gets its first real test in ticket 02.
- Text XML forbids (control characters, U+0000) cannot be in `body` on
  an XHTML page. Set such a value by script.
- After `setSelectionRange()` wait `nextTask()` before `typeText()`.
- Focus a host (`host.focus()`) before typing into it.
- Use the fixture page's own constructors for objects that hold its
  nodes: `new page.win.FormData(form)`.
- TypeScript's DOM types have no Trusted Types, so read
  `page.win.trustedTypes` through a cast.
- An error thrown from a timer has no fixed time relative to `load`:
  wait for it in `page.errors` by polling tasks, with a limit.
- Each test closes its pages in a `finally`.

## Commands and house rules

- `npm run test:pages`: this suite alone. `npm run test:types` and
  `npm run lint` must stay clean. `npm test` is the gate.
- Browser suites share port 8123 and `scripts/tapout.mjs` waits for it;
  never kill another run that holds the port. Stop every process you
  start.
- Tests check what a page can observe (`value`, the selection,
  `FormData`, events, errors). No test asserts specific HTML text, CSS,
  or the text of a doc.
- TypeScript: no space between a colon and its type, no line over 80
  columns, ternaries with `?` and `:` at the ends of lines, as in the
  snippet above. No em dashes and no arrow characters in comments or
  docs: write `--` and `->`. No emojis.

## Acceptance criteria

- [x] `npm run test:pages` runs the suite in tapout and exits 0,
  `npm test` runs it as its last step, and `npm run test:types` and
  `npm run lint` pass
- [x] On a page opened with
  `body:'<markdown-area id="a">one</markdown-area>'`, the host's
  `value` is `'one'` and the page's own
  `customElements.get('markdown-area')` is defined
- [x] After `focus()`, `setSelectionRange(3, 3)`, a task, and
  `typeText(page, ' two')`, the host's `value` is `'one two'`, its
  `selectionStart` is 7, and exactly one `input` event fired on it
- [x] After `close()` the page's iframe is no longer in the main
  document
- [x] A page opened with `type:'xhtml'` has
  `doc.contentType === 'application/xhtml+xml'`, and its own
  `customElements.get('markdown-area')` is defined
- [x] A host with the default text `hello **bold**` and a `- item`
  line under it, on an XHTML page, passes `sameAsTwin` against the
  same body on an HTML page, and a default text written in `body` with
  `&amp;` and `&lt;` has the same `value` on both kinds of page
- [x] `sameAsTwin` fails its assertion for two hosts with different
  values (check by calling it with a stand-in for `t` that records
  what it was given, not by failing a real test)
- [x] A `before` script runs before the element is defined: with
  `before:"window.definedEarly = !!customElements.get('markdown-area')"`
  the page's `definedEarly` is `false`, while after `openPage`
  resolves the element is defined
- [x] An uncaught error thrown on the page, from a timer that `before`
  sets, shows up in `page.errors` with its message, and the run still
  passes; a page with no `csp` and a host in its body has no entry in
  `errors` and none in `violations`
- [x] A page opened with `csp:"require-trusted-types-for 'script'"`
  and no host in its body loads with no errors and no violations, and
  its `trustedTypes` is an object
- [x] On an HTML page whose body holds the server render of
  `'# Hello\n\n**bold** & <b>\n\n- one\n- two\n'`, `parsed('server')`
  is not empty; after the page has loaded and a frame has passed,
  every node in it is still inside the host and the host's `value` is
  the value that was rendered. `parsed(id)` of a host with plain
  default text holds its one text node
- [x] After a host has a typed edit (`typeText`), `undo(host)` brings
  its `value` back to what it was before the edit

## Comments

### 2026-12-23: rewritten from a ticket directory

This ticket was first a `microtickets` directory, and a `redeye --micro`
run built three of its four items on the branch
`markdown-area--trusted-types-and-xml-01-fixture-pages-suite` (not
merged into `wip`): the build script, the suite, the whole helper as
above, and tests for the HTML page, the XHTML page, `before`, `errors`
and the policy page. Not done there: the criteria for `parsed(id)` and
`undo(host)`. If your branch already has `test/_fixture-page.ts`, check
it against this file and add what is missing, instead of starting over.
