# 03: Block live preview and container mapping

**What to build:** Structured Markdown has a live preview in the browser
and on the server, including nested lists and multi-line blockquotes,
without changing any character of the value.

**Blocked by:** 02 (Inline live preview and server render).
**Touches:** `src/tokenizer.ts`, `src/live-preview.ts`, `src/index.css`,
tokenizer Node tests, `test/index.ts`, `test/ssr.ts`.

**Status:** done

Follow ADR-013, ADR-014 and ADR-019. Container child offsets must map
back line by line because marked strips prefixes. Do not find repeated
child text with substring searches. Extend the shared rendering path
so browser and server support stay aligned.

- [x] ATX headings and thematic breaks have accurate token and marker
  ranges, with heading prefixes and break characters kept in the value.
- [x] Fenced code tokens retain opening and closing fences, indentation,
  newlines and the declared language label. The label stays visible;
  code text receives no syntax highlighting.
- [x] Multi-line and nested blockquotes map all prefixes and nested
  inline token ranges to their original positions, even when lines
  contain identical text.
- [x] Ordered and unordered lists, nested lists and multi-line items
  retain their original numbering, indentation and marker positions.
  Inline tokens inside them still map to the original value.
- [x] Task-list tokens preserve the literal checked or unchecked
  marker and introduce no interactive checkbox behavior.
- [x] Tables, raw HTML, images, footnotes, setext headings and link
  reference definitions stay plain text rather than acquiring an
  unsupported live preview. Their text survives edits and server render.
- [x] Property-based range coverage from 02 continues to hold for
  containers, blank lines, repeated text and normalized CRLF/CR values.
- [x] Editing across block boundaries and hydrating block-rich server
  markup preserve the value and selected character offsets.

Verify through tokenizer output, the browser public API and decoded
SSR text. Review the appearance of all block kinds manually. Decoration
must add no value characters or implicit line breaks; no block elements,
clickable links or clickable task-list controls belong inside the host.
