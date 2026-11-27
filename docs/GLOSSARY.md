# Glossary

The vocabulary of `markdown-area`. Standard web-component terms
(`connectedCallback`, `observedAttributes`, Shadow DOM, ESM/CJS) are not
defined here -- see
[MDN](https://developer.mozilla.org/en-US/docs/Web/API/Web_components).
Markdown terms not listed here follow
[GFM](https://github.github.com/gfm/).

## Editing

**Markdown area** -- The `<markdown-area>` element: a multi-line input
for Markdown that styles its own text in place as the user types.
_Avoid_: editor (when meaning the element), rich text editor.

**Value** -- The Markdown text the user is editing, exactly as typed.
It is the only thing the element outputs.
_Avoid_: content, source, body, markdown (as a noun for the text).

**Default value** -- The value the element starts with, and returns to
when its form is reset. Written as the element's text content, or as
the contents of a fallback textarea.
_Avoid_: initial value.

**Fallback textarea** -- An optional `<textarea>` child of the markdown
area that carries the default value without HTML escaping, and remains
a working textarea if the script never loads.
_Avoid_: inner textarea, hidden textarea.

**Live preview** -- The in-place styling of the value: each token is
shown formatted, with its markers still present. Not a separate
rendered view.
_Avoid_: WYSIWYG, rendered view, syntax highlighting.

**Token** -- A span of the value that has a Markdown meaning, such as
a strong emphasis run, a heading line, or a fenced code block. A token
is made of its markers and its text.
_Avoid_: node, element, block (unless meaning a block token).

**Marker** -- The literal syntax characters of a token, such as `**`,
`# `, `` ` ``, `> `, or the brackets and URL of a link. Markers stay
visible in the live preview, dimmed.
_Avoid_: delimiter, syntax character, punctuation.

**Token text** -- The part of a token between or after its markers,
which receives the token's formatting.
_Avoid_: content, inner text.

**Underline-bold** -- The token written `__text__`. The live preview
shows it bold and underlined. This deviates from GFM, where it is only
strong emphasis.
_Avoid_: underline (alone), dunder.

## Component internals

**`MarkdownArea`** -- The class returned by the microtags builder
chain's `setup()` call, exported from `src/index.ts`. It is not a
hand-written class -- the builder produces it.

**Setup** -- The `setup(ctx => { ... })` step of the builder chain,
where effects, event listeners, and ref-dependent logic are registered.
The setup function receives a context object (`ctx`) with access to
`ctx.props`, `ctx.refs`, `ctx.host`, `ctx.effect`, and `ctx.emit`.

**Ref** -- A typed reference to a DOM element inside the component,
declared with `withRefs` and selected by the `data-ref` attribute. The
render function places `data-ref="<name>"` on elements that the setup
function needs to read or update. Refs resolve after the first render.

**Client render** -- The render function passed to
`.render(fn, { client: true })`, which produces the host's inner markup
from props. `{ client: true }` keeps the function in the client bundle
so an empty host renders in the browser. See
[ADR-010](adr/ADR-010-client-render.md).

**Server render** -- `MarkdownArea.render(props, options)`, a static
method on the class returned by `setup()`. It returns the full host
markup as an HTML string, suitable for embedding in a server response.
Requires `import 'microtags/render-support'` before first use in Node.
See [ADR-011](adr/ADR-011-server-rendering.md).
