# 03: Keep the text when the page refuses the policy

**What to build:** a page can restrict policy names
(`trusted-types <names>`) and leave out `markdown-area`. Creating the
policy then throws. The render must still not lose text (ADR-027):
every host keeps its text, as plain text with no live preview, stays
editable, and one reported error names the policy so the page author
can find the directive to change.

**Blocked by:** 02

**Touches:** `src/patch.ts` (`markupPolicy`, new export
`markupAllowed`), `src/element.ts` (`applyPreview`, new `showPlain`
inside setup), `test/pages.ts`

**Status:** done

Where this file and `spec.md` differ, this file is right. The spec was
written without running anything; this file was written after probes
and a prototype run against the repo.

## What ticket 02 left

`src/patch.ts` has a module-private `markupPolicy()`, which creates
the policy named `markdown-area` (`POLICY_NAME`) on first use and
keeps it in `policy` (`undefined` until asked, `null` on a page with
no Trusted Types), and `trusted(markup)`, which `parseMarkup` uses for
both of its assignments to `template.innerHTML`. When `createPolicy`
throws, the error escapes `parseMarkup`, setup fails, the host is left
uneditable and a host with a fallback textarea shows no text.

## The decision

Once the page has refused the policy, the element never parses markup
on that page again and never touches the sink. It does not try a plain
string either: on an enforcing page that would be one more violation
for every render. This holds even on a page that restricts names
without enforcing Trusted Types, which is rare and is told how to fix
it by the error.

The shape, from the prototype that was run (all cases below passed
with it). In `src/patch.ts`:

```ts
let refused = false

function markupPolicy ():MarkupPolicy|null {
    if (policy !== undefined) return policy
    const factory = (globalThis as { trustedTypes?:PolicyFactory })
        .trustedTypes
    try {
        policy = factory ?
            factory.createPolicy(POLICY_NAME, {
                createHTML:markup => markup,
            }) :
            null
    } catch (cause) {
        policy = null
        refused = true
        // report it here, once
    }
    return policy
}

/**
 * Whether markup can be parsed on this page. False once the page has
 * refused the policy; the host then shows its text plain.
 */
export function markupAllowed ():boolean {
    markupPolicy()
    return !refused
}
```

In `applyPreview` in `src/element.ts`, the one call of `patchHost`
becomes a choice. Everything else in `applyPreview` stays: the
segments are still rendered (the Enter handler reads their fence
blocks from `rendered`), and `keepLineEnd(host)`, `edits.forget()`
and the lines after them run in both cases.

```ts
if (markupAllowed()) patchHost(host, rendered, next, touched)
else showPlain(value)
```

`showPlain(value)` is a function next to `applyPreview`, inside setup,
called from nowhere else (`applyPreview` stays the only writer of the
host's children). It leaves the host alone when its `textContent`
already equals `value` and it has no element child other than the line
end `<br>`. Otherwise it saves the caret (`saveCaret(host)`), replaces
all of the host's children with one Text node holding `value` (no node
for an empty value) made with `host.ownerDocument.createTextNode`, and
puts the caret back with `keepCaret(host, caret)` if there was one.
`keepLineEnd` then adds the line end again. Both caret functions are
already imported in `src/element.ts`.

The error, reported once for the page with the global `reportError`,
is an `Error` whose message names the policy (`markdown-area`) and the
`trusted-types` directive, and says the text is shown without the live
preview. Its `cause` is the error `createPolicy` threw.
`markupPolicy()` runs its `createPolicy` branch only once, so one
report follows from putting the call in the catch.

Constraints:

- `src/patch.ts` is loaded in Node by `npm run test:dist`: touch
  `trustedTypes` and `reportError` only inside functions.
- `markupAllowed` is the only new export. `src/element.ts` imports it
  from `./patch.js`.
- On a page that allows the policy, or has no Trusted Types, nothing
  changes: `markupAllowed()` is `true` and no error is reported.

## How to test a refusal

A real refusal cannot be tested in tapout: the browser logs its own
console error (`Creating a TrustedTypePolicy named 'markdown-area'
violates ...`) and tapout fails the run on any console error. So the
fixture page enforces Trusted Types and replaces `createPolicy` before
the element loads:

```ts
const REFUSE = `trustedTypes.createPolicy = function () {
    throw new TypeError('refused by the page')
}`

openPage({ csp:ENFORCE, before:REFUSE, body })
```

`ENFORCE` (`"require-trusted-types-for 'script'"`) is already in
`test/pages.ts`. Because the page enforces, any attempt to use the
sink shows as a violation and a failed run, which is how the "never
touches the sink" decision is checked. Measured with the prototype:
this page gives plain text, one recorded error, no violation and a
clean console.

These cases do not use `onEveryPage` (it asserts that the page
reported no error). Give them a small helper of their own that opens
the refusing page and a twin with `{ body }`, and closes both in a
`finally`. A plain-text host does not have its twin's preview nodes,
so compare `value` and `textContent` with the twin's `value`, not with
`sameAsTwin`.

The body for the first cases holds four hosts: an empty one, one with
the default text `hello **bold**`, one with a fallback textarea and a
`name` inside a `<form>`, and a server-rendered one with a `name` in
the same form. In the prototype the editing cases all passed once the
fallback was in. If one fails, that is a defect: find its cause in
`src/` and fix it there.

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
  the page's uncaught errors, each one cancelled so it does not fail
  the run; an error passed to `reportError` lands here), `violations`
  (one entry per `securitypolicyviolation` event), `host(id)`,
  `parsed(id)`, `close()`.
- `typeText(page, text)` types into the focused host as a keystroke
  would. `page.doc.execCommand(...)` is a page's script edit.
- `undo(host)` dispatches the `historyUndo` `beforeinput` event.
- `nextFrame()` (a pending re-style has run), `nextTask()`.

Rules there:

- A fixture page's nodes belong to another realm: compare `localName`
  and `nodeType`, never `instanceof`.
- Never use an HTML sink (`innerHTML`, `outerHTML`,
  `insertAdjacentHTML`) on a fixture page's nodes. Put markup in
  `body`, or use `createElement` and `textContent`.
- After `setSelectionRange()` wait `nextTask()` before `typeText()`.
  Focus a host before typing. Wait a task between two `undo()` calls.
- Use the page's own constructors: `new page.win.FormData(form)`.

Server-rendered markup for a body comes from
`MarkdownArea.render({}, { attrs:{ id, name }, children:value })`,
with `MarkdownArea` from `../src/index.js`.

## Commands and house rules

- `npm run test:pages`: this suite alone. `npm run test:types` and
  `npm run lint` must stay clean. `npm test` is the gate.
- Browser suites share port 8123 and `scripts/tapout.mjs` waits for it;
  never kill another run that holds the port. Stop every process you
  start.
- Tests check what a page can observe (`value`, the selection,
  `FormData`, events, errors, violations). No test asserts specific
  HTML text or CSS. Checking that the reported error's message names
  the policy is in scope: the spec asks for exactly that.
- TypeScript: no space between a colon and its type, no line over 80
  columns, ternaries with `?` and `:` at the ends of lines, as in the
  snippets above. No em dashes and no arrow characters in comments or
  docs: write `--` and `->`. No emojis.

## Acceptance criteria

- [x] On the refusing page each of the four hosts has the same `value`
  as its twin on a plain page, and each host's `textContent` equals
  its `value` (today the host with a fallback textarea shows nothing)
- [x] The page's `FormData` holds the two named hosts' values
- [x] The host with default text takes typing: after `focus()`,
  `setSelectionRange` to its end, a task and `typeText(page, '!')`,
  its `value` ends with `'!'`
- [x] A `value` written by script reads back, and after a frame the
  host's `textContent` equals it
- [x] On the refusing page with four hosts, `page.errors` has exactly
  one entry, its message contains `markdown-area` and `trusted-types`,
  and after a `value` write to every host and a frame there is still
  exactly one
- [x] Typing: with the value `'one'`, the caret at 3 and
  `typeText(page, ' two')`, the host's `value` is `'one two'`, one
  `input` event fired, and after a frame its `textContent` is
  `'one two'`
- [x] A format command: `setSelectionRange(0, 3)`, a task,
  `format('bold')` returns `true` and gives the same `value` as on the
  twin; after a frame the host's `textContent` equals it; `undo(host)`
  then gives the same `value` as on the twin
- [x] A page's own script edit: with `'XY'` and the caret at 1,
  `page.doc.execCommand('insertText', false, 'aa\naa')` gives
  `'Xaa\naaY'` and one `input` event
- [x] Typing on the last line: with the value `'a\n'` and the caret at
  the end, `typeText(page, 'b')` gives `'a\nb'`, as on the twin
- [x] After all of these edits `page.violations` is empty (the sink
  was never tried) and `page.errors` has one entry
- [x] A page that enforces Trusted Types and allows the policy reports
  no error (the `onEveryPage` cases from ticket 02 still pass), and
  `npm run test:dist` still passes: `src/patch.ts` loads in Node
