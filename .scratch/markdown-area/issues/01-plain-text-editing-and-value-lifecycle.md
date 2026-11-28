# 01: Plain-text editing and value lifecycle

**What to build:** A markdown area that accepts and exposes plain text,
starts from authored defaults, and reports user changes like a textarea.
Replace the template behavior with the `MarkdownArea` public export.

**Blocked by:** None (can start immediately).
**Touches:** `src/index.ts` (`MarkdownArea` and its public types),
`src/index.css`, `test/index.ts`, `test/ssr.ts`, `example/index.ts`,
`package.json` (browser test guard).

**Status:** done

Follow ADR-001, ADR-004, ADR-015, ADR-017, ADR-018 and ADR-019. The host
is the `contenteditable="plaintext-only"` surface. Its `textContent`
is the value; newlines are literal text under `white-space: pre-wrap`.
Do not introduce an inner editable, hidden form proxy or Shadow DOM.

The user has already patched and updated microtags to `^0.1.5`.
Preserve that dependency update. Form participation belongs to 07;
selection methods belong to 05 and undo history belongs to 04.

- [x] An empty host upgrades to a usable markdown area, and importing
  `MarkdownArea` in the browser or Node remains safe. Template-only
  `Example`, the `example` prop and the click event are removed, with
  existing tests and demo imports adapted to the new API.
- [x] Authored text becomes both `value` and `defaultValue`; setup
  drops one leading newline and normalizes CRLF and CR to LF.
- [x] A fallback textarea takes precedence over other authored text,
  supplies its `defaultValue`, and is removed after setup. Its angle
  brackets and ampersands survive literally in the value.
- [x] With component JavaScript absent, a named fallback textarea is
  usable and contributes to its form's `FormData`. Component CSS does
  not hide it through the undefined-host rule.
- [x] Assigning `value` normalizes line endings and updates the host's
  text without firing `input` or `change`. Changing `defaultValue`
  changes the stored default without overwriting a user-edited value.
- [x] Typing, deleting, replacing a selection and plain-text paste
  leave `textContent` equal to `value`, including literal HTML-like
  text. Enter inserts an LF without introducing an implicit DOM break.
- [x] Each user value change produces exactly one native `input`
  event targeted at the host, observable by host and ancestor
  listeners after the public value is updated.
- [x] Blur produces one native `change` event only when the value
  differs from the value at focus. Programmatic changes alone do not
  produce a change event.
- [x] Tab keeps ordinary focus navigation and does not insert text.

Use the browser public-API seam and Node import seam. Wait for upgrade;
simulate typing with `document.execCommand('insertText')`. Keep tests
independent and replace template assertions about refs or markup with
value/event observations. The undefined-host CSS needs a documented
manual visibility check in addition to the fallback `FormData` test.

**Browser test isolation (required):** every browser test shares one
`document`, so a host left behind by an earlier test is still there.
Each test must:

1. Create its own host with a unique `id`, e.g.
   `<markdown-area id="authored-text">hello</markdown-area>`.
2. Wait for that exact host with `waitFor('#authored-text')`. Never use
   a bare `waitFor('markdown-area')` or
   `document.querySelector('markdown-area')`; they return the first
   host in the document, which is usually a leftover from another test.
3. Call `el.remove()` before the test ends, including any fallback
   form or textarea it added.

If a test reads an unexpected value right after setup succeeded,
first check that it is reading the element it created.
