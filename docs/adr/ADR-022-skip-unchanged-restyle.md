# ADR-022: Skip the DOM write when the markup already matches

**Date:** 2026-11-30

## Context

Every input re-styles the host: `applyPreview` saves the caret, sets
`host.innerHTML = renderPreview(value)` and restores the caret, once per
animation frame ([ADR-012](ADR-012-plaintext-only-contenteditable.md)).
That write costs work in proportion to the whole value, resets the
selection, can make spellcheck squiggles flicker as text nodes are
swapped, and can make assistive technology and extensions lose their
place in the host.

Most keystrokes do not need it. Typing an ordinary character inside a
word lands in an existing text node, so the DOM already is the new
render. The write replaces it with an identical copy.

Prior art, researched on 2026-11-30:

- Editors that style in place without replacing everything keep a
  document model and patch the DOM by diff: ProseMirror compares its
  state to the DOM and patches only the differences; CodeMirror 6
  renders decorations and only the visible viewport; Discord's
  composer cancels `beforeinput` and applies edits itself.
- CodeJar, the closest small library to this design, replaces the
  element's HTML on every (debounced) change and restores the caret by
  character offset, as this element does today.
- Editors that keep the browser's native undo (GitHub's comment box,
  OverType) do not change typography while typing: GitHub uses a plain
  `<textarea>` with a separate preview, OverType a transparent textarea
  over a monospace mirror. The CSS Custom Highlight API cannot set
  `font-weight`, `font-style`, `font-family` or `font-size`, so it
  cannot carry this element's preview either.

No editor found keeps native undo while styling with real typography,
so the element's own undo history stays. This ADR and the two after it
([ADR-023](ADR-023-patch-changed-blocks.md),
[ADR-024](ADR-024-incremental-tokenize.md)) only reduce how much DOM and
tokenizing work each input costs.

## Decision

Before writing markup into the host, compare it with the DOM it would
replace. If they are equal, write nothing and leave the selection
alone.

The comparison serializes the DOM with the same rules `renderPreview`
uses: text through the same escaping, and elements as the same
`<span class="...">` markup. `innerHTML` is not used for this, because
the browser's serializer escapes differently (it leaves `"` in text
unescaped, and writes U+00A0 as `&nbsp;`), so it would never match.

The check applies at whatever granularity the write has: the whole
value, or the changed range from
[ADR-023](ADR-023-patch-changed-blocks.md).

## Consequences

Ordinary typing inside a word causes no DOM write: the caret, the
text nodes, and the spellcheck and assistive technology state they
carry are left alone.

Tokenizing still runs on every input; this decision does not reduce
it. [ADR-024](ADR-024-incremental-tokenize.md) does.

The serializer must track `renderPreview`'s output format. If they
drift apart, the check never matches and the element falls back to
writing on every input: still correct, but the saving is silently
lost. A browser test guards it by checking that typing a plain
character keeps the same text node, a behavior check rather than a
markup assertion.

The element still rewrites the DOM whenever the structure changes, so
the browser's native undo stack is still unusable and `src/history.ts`
is still required.
