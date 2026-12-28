# Architecture Decision Records

Decisions for `markdown-area`. ADR-001 to ADR-011 were inherited from
the component template this repo started from; most follow
[microtags](https://github.com/nicholasgasior/microtags), and say
which of its options were picked and why. ADR-012 onward are specific
to the markdown area. Numbers are never reused, so ADR-009 (a
template-only scaffold decision, removed) is absent.

| # | Decision | Date |
|---|----------|------|
| [ADR-001](ADR-001-microtags-define-builder.md) | Build on the microtags `define` builder | 2026-07-28 |
| [ADR-002](ADR-002-idempotent-registration.md) | Register elements idempotently | 2026-07-28 |
| [ADR-003](ADR-003-light-dom.md) | Render into light DOM | 2026-07-28 |
| [ADR-004](ADR-004-one-way-attribute-to-prop.md) | Attributes flow one way into props | 2026-07-28 |
| [ADR-005](ADR-005-namespaced-events.md) | Emit tag-prefixed custom events | 2026-07-28 |
| [ADR-006](ADR-006-fouce-mitigation.md) | Mitigate FOUCE in two layers | 2026-07-28 |
| [ADR-007](ADR-007-dual-format-distribution.md) | Ship ESM and CJS, keep compiled output out of git | 2026-07-28 |
| [ADR-008](ADR-008-browser-and-node-tests.md) | Run tests in a real browser and in Node | 2026-07-28 |
| [ADR-010](ADR-010-client-render.md) | Keep the render function in the client bundle | 2026-07-28 |
| [ADR-011](ADR-011-server-rendering.md) | Server rendering with `Example.render()` | 2026-07-28 |
| [ADR-012](ADR-012-plaintext-only-contenteditable.md) | Edit in a `plaintext-only` contenteditable | 2026-11-23 |
| [ADR-013](ADR-013-gfm-with-underline-bold.md) | GFM semantics, with `__text__` as underline-bold | 2026-11-23 |
| [ADR-014](ADR-014-marked-lexer.md) | Tokenize with the `marked` lexer | 2026-11-23 |
| [ADR-015](ADR-015-native-input-events.md) | Fire native `input` and `change` from the host (amends ADR-005) | 2026-11-23 |
| [ADR-016](ADR-016-form-associated-via-microtags.md) | Form-associated through microtags | 2026-11-23 |
| [ADR-017](ADR-017-default-value-from-children.md) | Take the default value from children, like `<textarea>` (partly supersedes ADR-003) | 2026-11-24 |
| [ADR-018](ADR-018-host-is-the-textbox.md) | The host is the textbox | 2026-11-24 |
| [ADR-019](ADR-019-textcontent-is-the-value.md) | The host's `textContent` is always the value | 2026-11-24 |
| [ADR-020](ADR-020-keep-undefined-host-visible.md) | Keep the undefined host visible (partly supersedes ADR-006) | 2026-11-27 |
| [ADR-021](ADR-021-pluggable-code-highlighter.md) | A pluggable code highlighter, with Prism as an opt-in adapter | 2026-11-27 |
| [ADR-022](ADR-022-skip-unchanged-restyle.md) | Skip the DOM write when the markup already matches | 2026-11-30 |
| [ADR-023](ADR-023-patch-changed-blocks.md) | Patch the changed blocks instead of replacing all markup | 2026-11-30 |
| [ADR-024](ADR-024-incremental-tokenize.md) | Re-tokenize from the edited block, not the whole value | 2026-11-30 |
| [ADR-025](ADR-025-wrap-exec-command.md) | Wrap `document.execCommand` for script edits | 2026-12-14 |
| [ADR-026](ADR-026-line-end-br.md) | End the host's text with a `<br>` | 2026-12-14 |
| [ADR-027](ADR-027-render-never-throws-or-loses-text.md) | The render never throws and never loses text | 2026-12-16 |
| [ADR-028](ADR-028-textarea-parity-for-undocumented-behavior.md) | Textarea parity resolves behavior the docs do not cover | 2026-12-16 |
| [ADR-029](ADR-029-preact-signals-engine-by-default.md) | Run on Preact signals by default, any engine through `/generic` | 2026-12-18 |
| [ADR-030](ADR-030-format-command-api.md) | A public format command API, shared with the keyboard shortcuts | 2026-12-22 |
| [ADR-031](ADR-031-server-client-hydrate-builds.md) | Server, client and hydrate builds through export conditions (amends ADR-007, ADR-010, ADR-011) | 2026-12-22 |
| [ADR-032](ADR-032-trusted-types-policy-and-inert-parse.md) | A Trusted Types policy, and markup parsed in an inert HTML document | 2026-12-23 |
| [ADR-033](ADR-033-document-members-from-the-prototype.md) | Read the members of a document from the prototype | 2026-12-25 |
| [ADR-034](ADR-034-active-and-pending-formats.md) | Active formats, and formats that are pending at a caret (amends ADR-030) | 2026-12-27 |

These describe `microtags` `^0.1.12`. That version is required, not
incidental: 0.1.4 is the first version whose `setup()` skips
`customElements.define` when the tag is already registered
([ADR-002](ADR-002-idempotent-registration.md)), and 0.1.12 the first
that runs a page on one registered signal engine and reads a prop
through `.value` ([ADR-029](ADR-029-preact-signals-engine-by-default.md)).
Note that a `^` range on a `0.x` version allows patch-level updates
only, so moving to a new minor is always a deliberate edit.

See also [the glossary](../GLOSSARY.md).
