# ADR-010: Keep the render function in the client bundle

**Date:** 2026-07-28

## Context

microtags separates the render function from the setup function. By
default, the render function is stripped from the client bundle by the
microtags esbuild/vite plugin, because server-rendered markup is already
in the HTML and re-rendering wastes bytes.

But this template supports a common pattern: an empty custom element tag
in the HTML that renders itself when it connects in the browser. Without
the render function in the client bundle, an empty host stays empty.

## Decision

Pass `{ client: true }` to the builder's `.render()` call:

```ts
.render(({ props, refs }) => {
    return `<p data-ref="${refs.display}">`
        + `${escapeHtml(props.example ?? '')}</p>`
}, { client: true })
```

This keeps the render function in the client bundle so that an empty
host renders in the browser when the element connects.

The microtags esbuild/vite plugin is not used. Because the render link
is kept on purpose, the plugin's tree-shaking would work against the
intent.

There is no separate "stripped" client build. A single build serves
both the empty-host-renders-in-browser case and the
server-rendered-markup-hydrates case.

## Consequences

An empty `<example-component example="hello"></example-component>` in
the HTML renders its inner markup in the browser without server
rendering. This is the simplest way to use the component and does not
require a server.

The client bundle includes the render function's code, which adds a
small amount of bytes that a stripped build would avoid. For this
template's render function (a single string concatenation with escaping),
the cost is negligible.

Server-rendered markup is not re-rendered, because microtags treats a
non-empty host as finished markup
([ADR-003](ADR-003-light-dom.md)). The render function is present but
unused in that case.

## Update 2026-12-17: not for `<markdown-area>`

`<markdown-area>` does not keep a client render link. microtags treats a
host whose markup is blank as empty and replaces its children with the
render output, which dropped a whitespace-only default
([ADR-017](ADR-017-default-value-from-children.md)). Setup writes the
preview itself, so an empty host needs no client render. The `render` and
`renderParts` statics are attached to the class after `.setup()`, for
server rendering, and hosts get a `constructor` without them because
that is where microtags looks for the link.

## Update 2026-12-22: a stripped browser build

There is now a separate stripped build. The hydrate build
([ADR-031](ADR-031-server-client-hydrate-builds.md)) leaves out the
`render` and `renderParts` statics and render support, for pages that
only hydrate server-rendered markup. A page opts in with the `hydrate`
export condition; the client build still has them. An empty host works
in both.
