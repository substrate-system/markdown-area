# 02: Render and edit under Trusted Types

**What to build:** on a page that enforces Trusted Types
(`Content-Security-Policy: require-trusted-types-for 'script'`), the
markdown area renders, hydrates and edits exactly as on a plain page,
and causes no violation. The same holds when the page also restricts
policy names and lists this one: `trusted-types markdown-area`. A page
author does nothing new.

**Blocked by:** 01

**Touches:** `src/patch.ts` (`parseMarkup`, new module-private
`markupPolicy` and `trusted`), `test/pages.ts` (new `ENFORCE`, `PAGES`,
`onEveryPage`)

**Status:** done

Where this file and `spec.md` differ, this file is right. The spec was
written without running anything; this file was written after probes
and a prototype run against the repo.

## What happens today (measured)

`parseMarkup` in `src/patch.ts` is the only HTML sink in `src/`. It
assigns a string to `template.innerHTML`, twice: once for the markup,
and once more for markup that holds U+0000 (the stand-in path). On an
enforcing page the assignment throws `TypeError: This document requires
'TrustedHTML' assignment`, and:

- Setup fails for every host. The host has no `contenteditable`, the
  members setup defines (`setSelectionRange`, `format`, ...) are gone,
  and a `value` write no longer reaches the host's text.
- A host with a fallback textarea shows no text at all.
- The browser fires `securitypolicyviolation` and logs a console
  error for each attempt.

Nothing else is involved. microtags does not write `innerHTML` for a
markdown area (`src/render-statics.ts` gives hosts a constructor
without `renderParts`), so the page needs no `microtags` policy name,
whatever the spec says. `execCommand('insertText')` is not a Trusted
Types sink, and `src/` never calls `insertHTML`.

## The decision

Where the page has `trustedTypes`, `src/patch.ts` creates one policy,
named `markdown-area`, the first time markup is parsed, and both
assignments in `parseMarkup` pass their string through it. The policy
returns its input unchanged on purpose: the markup is the element's own
render of the value, already escaped (ADR-027). Where the page has no
`trustedTypes`, the string is assigned as today.

The shape, from the prototype that was run (all cases below passed
with it):

```ts
const POLICY_NAME = 'markdown-area'

// TypeScript's DOM types have no Trusted Types, so these are local.
interface MarkupPolicy {
    createHTML(markup:string):unknown;
}
interface PolicyFactory {
    createPolicy(
        name:string,
        rules:{ createHTML:(markup:string) => string },
    ):MarkupPolicy;
}

// `undefined` until markup is first parsed, `null` on a page with no
// Trusted Types.
let policy:MarkupPolicy|null|undefined

function markupPolicy ():MarkupPolicy|null {
    if (policy !== undefined) return policy
    const factory = (globalThis as { trustedTypes?:PolicyFactory })
        .trustedTypes
    policy = factory ?
        factory.createPolicy(POLICY_NAME, {
            createHTML:markup => markup,
        }) :
        null
    return policy
}

/** `markup` as the page's policy requires it for an HTML sink. */
function trusted (markup:string):string {
    const made = markupPolicy()
    // A `TrustedHTML` object where there is a policy.
    return made ? made.createHTML(markup) as string : markup
}
```

Constraints:

- Create the policy lazily, inside the function. `src/patch.ts` is
  loaded in Node by `npm run test:dist`, where `trustedTypes` and
  `document` do not exist; nothing may touch them at module load.
- Create it once. With a `trusted-types markdown-area` directive (no
  `'allow-duplicates'`) a second `createPolicy` of the same name
  throws, however many hosts and parses there are.
- Keep these names private to the module. Add no export.
- The U+0000 stand-in logic in `parseMarkup` stays as it is; only the
  two assignments change.
- A page that refuses the policy name is ticket 03. Here `createPolicy`
  may throw.

## The pages suite (made by ticket 01)

`npm run test:pages` bundles the element (`src/index.ts`, an IIFE) into
the string `ELEMENT_BUNDLE` and runs `test/pages.ts` in tapout. Tests
open a **fixture page**, an iframe from a Blob URL in which the element
runs in its own realm, with `openPage` from `test/_fixture-page.ts`:

- `openPage({ type, csp, body, before })`: `type` is `'html'` (the
  default) or `'xhtml'`; `csp` is a Content-Security-Policy set by a
  `<meta>`; `body` is HTML markup, parsed before the element is
  defined; `before` is script source that runs first on the page.
- It resolves to a `FixturePage`: `win`, `doc`, `errors` (messages of
  the page's uncaught errors), `violations` (one entry per
  `securitypolicyviolation` event), `host(id)`, `parsed(id)` (every
  node under that host as the parser made it), `close()`.
- `typeText(page, text)` types into the focused host as a keystroke
  would. `page.doc.execCommand(...)` is a page's script edit.
- `undo(host)` dispatches the `historyUndo` `beforeinput` event.
- `sameAsTwin(t, host, twin, what)` asserts the two hosts have the
  same `value` and the same preview nodes.
- `nextFrame()` (a pending re-style has run), `nextTask()`.

Rules there:

- A fixture page's nodes belong to another realm: compare `localName`
  and `nodeType`, never `instanceof`.
- Never use an HTML sink (`innerHTML`, `outerHTML`,
  `insertAdjacentHTML`) on a fixture page's nodes. Put markup in
  `body`, or use `createElement` and `textContent`.
- The browser logs every enforced violation as a console error, and
  tapout fails the whole run on any console error. So a failing test
  here can also show up as a failed run with the browser's message
  `This document requires 'TrustedHTML' assignment`.
- After `setSelectionRange()` wait `nextTask()` before `typeText()`.
  Focus a host before typing. Wait a task between two `undo()` calls.
- Use the page's own constructors: `new page.win.FormData(form)`.
- Each test closes its pages in a `finally`.

## How the cases are written

Every case in this ticket runs on each kind of page beside a twin on a
plain page. Add this to `test/pages.ts`:

- `const ENFORCE = "require-trusted-types-for 'script'"`.
- `PAGES`: a list of `PageOptions` with a `name`:
  `{ name:'Trusted Types', csp:ENFORCE }` and
  `{ name:'Trusted Types, names listed',
  csp:ENFORCE + '; trusted-types markdown-area' }`. Ticket 04 adds
  XHTML entries, so every case here later runs on those too.
- `onEveryPage(what, body, run)`: for each entry of `PAGES`, registers
  a test named `<name>: <what>`. The test opens the page with that
  entry's options and `body`, opens a twin with `{ body }` alone, calls
  `run(t, page, twin)`, then asserts that `page.errors` and
  `page.violations` are both empty, and closes both pages in a
  `finally`.

Server-rendered markup for a body comes from
`MarkdownArea.render({}, { attrs:{ id, name }, children:value })`,
with `MarkdownArea` from `../src/index.js`.

Write the rendering cases first: they fail before the change in
`src/patch.ts`. In the prototype the start states, the edits and the
format commands all passed once the policy was in. If one of them
fails, that is a defect: find its cause in `src/` and fix it there.

The format commands are the ten keys of `FORMATS` in `src/format.ts`:
`bold`, `italic`, `underline`, `code`, `link`, `heading`, `quote`,
`unordered-list`, `ordered-list`, `task-list`. For each: set the value
to `'word'`, focus, `setSelectionRange(0, 4)`, wait a task, call
`format(command)`, on the host and on its twin.

## Commands and house rules

- `npm run test:pages`: this suite alone. `npm run test:types` and
  `npm run lint` must stay clean. `npm test` is the gate.
- Browser suites share port 8123 and `scripts/tapout.mjs` waits for it;
  never kill another run that holds the port. Stop every process you
  start.
- Tests check what a page can observe (`value`, the selection,
  `FormData`, events, errors, violations). No test asserts specific
  HTML text, CSS, or the text of a doc.
- TypeScript: no space between a colon and its type, no line over 80
  columns, ternaries with `?` and `:` at the ends of lines, as in the
  snippet above. No em dashes and no arrow characters in comments or
  docs: write `--` and `->`. No emojis.

## Acceptance criteria

Each criterion holds on every entry of `PAGES`, and on each the page
reports no error and no violation (`onEveryPage` asserts that).

- [x] A host with the default text `hello **bold**` and a `- item`
  line under it passes `sameAsTwin` against its twin on a plain page
- [x] A `value` written by script (`'a **b**\n'`) reads back, and
  after a frame the host passes `sameAsTwin` against a twin given the
  same write
- [x] A value that holds U+0000 (`'a\0b **c**'`) written by script
  reads back unchanged, the host's `textContent` equals it, and the
  host passes `sameAsTwin`
- [x] A page with three hosts, each with its own default text, renders
  all three, and after a `value` write to each and a frame each still
  passes `sameAsTwin` against its twin
- [x] An empty host has the `value` `''`, takes typing (`typeText`
  after `focus()`), and passes `sameAsTwin` after the same typing on
  its twin
- [x] A host with a fallback textarea
  (`<markdown-area id="fb" name="note"><textarea>fall *back*</textarea>
  </markdown-area>` inside a `<form>`) has the textarea's text as its
  `value`, its `textContent` equals that value, and
  `new page.win.FormData(form).get('note')` is that value
- [x] A server-rendered host (markup from `MarkdownArea.render`) has
  the rendered value as its `value`, after a frame every node in
  `page.parsed(id)` is still inside the host, and inside a `<form>` it
  gives its value in the page's `FormData` under its `name`
- [x] Typing: with the value `'one'`, focus, `setSelectionRange(3, 3)`,
  a task, `typeText(page, ' two')` gives the `value` `'one two'`, the
  `selectionStart` 7 and exactly one `input` event; after a frame the
  host passes `sameAsTwin`; then `undo(host)` brings the `value` back
  to `'one'`
- [x] A page's own script edit: with the value `'XY'` and the caret at
  1, `page.doc.execCommand('insertText', false, 'aa\naa')` gives the
  `value` `'Xaa\naaY'` and exactly one `input` event; after a frame
  the host passes `sameAsTwin`
- [x] Typing a line break at the end (`typeText(page, '\n')` with the
  caret at the end of `'a'`) leaves the same `value` on the host as on
  its twin
- [x] For each of the ten format commands, `format(command)` returns
  `true`, the host's `value`, `selectionStart` and `selectionEnd` equal
  its twin's, after a frame the host passes `sameAsTwin`, and
  `undo(host)` brings the `value` back to `'word'`
- [x] `npm run test:dist` still passes: `src/patch.ts` loads in Node,
  where there is no `trustedTypes`
