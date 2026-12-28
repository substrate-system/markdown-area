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

**Format command** -- A named change to the Markdown around the
selection, such as `bold` or `link`, given by a keyboard shortcut or by
`format()`. Where it changes the value, it counts as a user edit. See
[ADR-030](adr/ADR-030-format-command-api.md).
_Avoid_: action, toolbar command, style.

**Active format** -- A format command whose format all of the selection
has, or whose format is pending. A bare caret inside a token counts as
having that token's format. Whitespace and the markers of blocks (`- `,
`> `, `# `) in a selection do not count against it. The same command then takes the format off. See
[ADR-034](adr/ADR-034-active-and-pending-formats.md).
_Avoid_: current style, selected format.

**Pending format** -- A format that a command has turned on at a bare
caret: `bold`, `italic`, `underline` or `code`. The value does not change
until text is inserted, and that text then gets the markers. Text of only
whitespace goes in plain and leaves the format pending. Any other edit,
or a change of the selection, drops it. It stays while another control
has focus, as the selection does. See
[ADR-034](adr/ADR-034-active-and-pending-formats.md).
_Avoid_: format mode, sticky format.

**Code highlighting** -- Coloring the token text of a fenced code block
by the language named in its opening fence. It applies only to that
token text, never to fence lines, inline code or indented code. It is
separate from the live preview, which styles Markdown, not code. See
[ADR-021](adr/ADR-021-pluggable-code-highlighter.md).
_Avoid_: syntax highlighting (ambiguous with the live preview).

**Highlighter** -- The one object installed for the page with
`useHighlighter()`, which turns the token text of a fenced code block
into HTML whose text is exactly that token text, or returns `null` to
leave it plain.
_Avoid_: syntax highlighter, colorizer.

**Language loader** -- A function the page author gives the Prism
adapter for one fence name, which dynamically imports that language's
grammar. It runs the first time a block in that language appears.
_Avoid_: grammar loader, language plugin.

**Underline-bold** -- The token written `__text__`. The live preview
shows it bold and underlined. This deviates from GFM, where it is only
strong emphasis.
_Avoid_: underline (alone), dunder.

**Image** -- The token written `![alt](url)`. Its markers are `![`,
`](`, the destination (the URL and any title) and `)`, and its token
text is the alt text. The live preview styles the text and never loads
or shows the picture.
_Avoid_: picture, embed.

**Comment** -- An HTML comment, `<!-- ... -->`, as a block of its own
or inline. The whole comment is one marker and the token has no text,
so the live preview shows it dimmed. Other raw HTML is not a token.
_Avoid_: HTML token, hidden text.

## Component internals

**`MarkdownArea`** -- The class returned by the microtags builder
chain's `setup()` call, exported from every entry. It is not a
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
It needs no other import. See
[ADR-011](adr/ADR-011-server-rendering.md) and
[ADR-031](adr/ADR-031-server-client-hydrate-builds.md).

**Server build** -- The files an entry (the default one or `/generic`)
resolves to in Node and Workers, and wherever no more specific export
condition applies. It has the server render. See
[ADR-031](adr/ADR-031-server-client-hydrate-builds.md).
_Avoid_: Node build, SSR bundle.

**Client build** -- The files an entry resolves to under the `browser`
export condition. It works for an empty host and a server-rendered one,
and has the server render too. See
[ADR-031](adr/ADR-031-server-client-hydrate-builds.md).
_Avoid_: browser bundle, frontend build.

**Hydrate build** -- The files an entry resolves to under the custom
`hydrate` export condition, which a page opts into. It has no server
render, for a page whose markup comes from the server. An empty host
still works. See
[ADR-031](adr/ADR-031-server-client-hydrate-builds.md).
_Avoid_: stripped build, slim build.

**Segment** -- One top-level block of the `marked` lexer's output
(a blank-line run is a block too), with its range in the value, its
tokens and its rendered markup. Segment ranges tile the value with no
gaps: each runs from its block's start to the next block's start, the
first from 0, the last to the end of the value. `renderSegments` in
`src/live-preview.ts` produces them, and `renderPreview` is their markup
joined. See [ADR-023](adr/ADR-023-patch-changed-blocks.md).
