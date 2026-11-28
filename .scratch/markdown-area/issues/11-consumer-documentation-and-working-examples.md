# 11: Consumer documentation and working examples

**What to build:** Consumers can install and use the finished markdown
area from accurate documentation and working examples covering writing,
forms, fallback markup, styling and server render.

**Blocked by:** 05 (Selection API and formatting shortcuts),
06 (List continuation and exit),
08 (Constraint validation and input limits),
09 (Accessible host behavior),
10 (Theming and bounded auto-growth).
**Touches:** `README.md`, `example/index.html`, `example/index.ts`,
`test/index.ts`, `test/ssr.ts`, manual verification checklist.

**Status:** done

Replace template-only usage with the actual public API. Document the
complete properties, methods, attributes and event timing, including
selection indexing, programmatic changes and cancelable submission.
List unsupported textarea attributes and Markdown syntax explicitly.
Document CSS imports, stable span classes and the three theming
properties with the global color-variable convention.

Explain text-content escaping, the fallback textarea and its closing-tag
escaping caveat, one-leading-newline removal and the lack of a `value`
attribute. Preserve usable fallback markup if JavaScript fails. Document
any exception to ADR-006 needed to avoid hiding that fallback.

Explain the GFM dialect and underline-bold deviation, including how to
extend a renderer that must preserve the underline after submission.
Explain `microtags/render-support` and the actual
`MarkdownArea.render()` default-value calling convention, using a
working example instead of the obsolete template prop.

- [x] The documented basic usage and demo allow typing Markdown,
  reading the plain value and observing native input/change events
  without the removed template prop or click event.
- [x] The form example submits once under its name, demonstrates
  validation and reset, and shows both canceling the submit shortcut
  and allowing native form submission.
- [x] The fallback example supplies the same default value after
  upgrade and remains a named, submittable textarea when the component
  script never loads.
- [x] The documented selection and formatting examples operate on
  character offsets and preserve value and selection through undo.
- [x] The server example runs in Node, emits the default value as
  decoded text and hydrates into an editable, submittable host with
  the same value and default value.
- [x] The consumer styling example demonstrates token customization,
  the three color properties and a height cap without altering the
  value or placing UI inside the host.

Validate example behaviors through the existing browser public-API and
Node SSR seams; no tests of documentation strings or private markup.
Run relevant tests, build and lint checks and build the example.

Include a manual checklist for CJK IME composition; iOS Safari and
Android Chrome typing, selection and undo; browser Edit-menu undo;
screen-reader role, label and placeholder; every token's appearance;
no-JavaScript fallback visibility; and smooth editing around 20KB.
Document desktop Chrome, Edge, Safari and Firefox 136+ support. Record
checks actually performed and leave unavailable checks explicitly
pending. Publishing a package or deploying the demo is outside scope.

## Comments

### 2026-11-27 -- completed

Ticket 10's branch had never merged into `wip` (redeye logged "merge
failed"). It was merged first (94075d6), resolving the conflicts in
`package.json` (kept `-t 60000`, added `--loader:.css=text`) and
`test/index.ts` (kept both sides' tests).

Docs: `README.md` rewritten against the source. Corrections to the
previous README: the color properties are `--md-marker-color`,
`--md-code-bg` and `--md-link-color` (not `--markdown-area-*`); the
`markdown-area:undo` and `markdown-area:redo` events never existed;
the stylesheet does not hide the undefined host. That last point is
the ADR-006 exception, recorded as
`docs/adr/ADR-020-keep-undefined-host-visible.md`.

Bug fix found while validating the documented formatting example:
after `value = ...` and `setSelectionRange()`, a formatting shortcut
followed by undo restored the selection from when `value` was set
(0, 0), not the selection before formatting. `executeFormat` now calls
`history.updateCurrentSel()` with the pre-format selection, as
`applyListEdit` already did. A failing test came first.

Tests: browser tests mirror the documented formatting, `setRangeText`,
fallback (including an iframe with no component script, which shows
the fallback textarea still submits under its name), and server render
+ hydration examples. `test/ssr.ts` checks the documented
`render({}, { attrs, children })` call and one-leading-newline
removal. `test/readme.ts` was deleted: it asserted documentation
strings (including the wrong property names), which this ticket and
the project rules prohibit. `AGENTS.md` updated to match.

Demo: `example/` now has basic, forms (validation, reset, canceled and
native submit shortcut), fallback, selection, server render and
styling sections, plus `example/_vars.css` and `example/style.css`.

Verification: `npm test` passes (452 browser tests and 31 SSR tests,
plus the tokenizer, live-preview and history suites). `npm run build`
and `npm run build-example` succeed. `npm run lint` cannot run:
ESLint 10 is installed but only `.eslintrc` exists. This predates the
ticket, and eslint settings are off-limits. `stylelint` passes for the
new example CSS. It reports two existing `currentColor` case errors in
`src/index.css`, which were left alone.

Manual checks are recorded in `docs/manual-testing.md`. Done in
Playwright Chromium: the demo walkthrough, the no-JavaScript fallback,
the accessibility tree, a light-mode token screenshot, and 20KB render
timing. Pending: CJK IME, iOS Safari, Android Chrome, Edit-menu undo,
a real screen reader, dark mode, and Edge, Safari and Firefox.

Follow-up found: a host with `required` is exposed to assistive
technology as `required=false`; it needs `internals.ariaRequired`
synced with the attribute. Not fixed here (ticket 09 scope).
