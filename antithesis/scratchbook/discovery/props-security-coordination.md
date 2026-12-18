# Properties: Security Boundaries (Focus 6) and Distributed Coordination (Focus 7)

Assertion types below are the Antithesis types the check maps to. The SUT has no SDK assertions; each property is realized as a Hegel test (Node or tapout browser). Evidence files are in `properties/{slug}.md`.

### preview-markup-allowlist -- Rendered preview contains only fixed span markup

| | |
|---|---|
| **Type** | Safety |
| **Property** | For any value, `renderPreview`, `renderSegments` and `rerenderSegments` (no highlighter installed) emit only `<span class="md-...">` open tags and `</span>`, no other element or attribute, so typed text never becomes markup. |
| **Invariant** | `Always`: every `<` in the output begins an allowed span tag; no `href`, `src`, `on*` or other attribute appears. A safety invariant on every render. |
| **Antithesis Angle** | Hostile fragments (tags, quotes, entities, NUL, `javascript:` links) combined with markdown structure and with incremental edit chains that reuse cached segment markup. |
| **Why It Matters** | The host writes this string as HTML; a missed escape is stored XSS in any page that embeds the editor. |

**Open Questions:**

- Which class names are the complete set (regex vs exact set from `KIND_CLASS` plus heading levels)?
- Is rendering with a highlighter in scope? (covered by `prism-adapter-output-inert`)

Confidence: high (Node probe over 14 hostile values found none). Provenance: Focus 6. Test surface: Node, `src/live-preview.ts`. Generator: markdown line fragments (existing `test/hegel/_generators.ts`) interleaved with hostile atoms (`<script>`, `<img src=x onerror=1>`, `"onerror="`, `'>`, `&lt;`, `&#60;`, `javascript:`, `\u0000`, ` `, lone surrogates), plus edit chains for `rerenderSegments`. Oracle: tag scanner over the output (allowlist regex per tag); catch and count `marked` throws as skips.

### escape-html-lossless -- escapeHtml is a lossless, inert text encoding

| | |
|---|---|
| **Type** | Safety |
| **Property** | For any string `s`, decoding `escapeHtml(s)` gives `s`, and the output has no raw `<`, `>` or `"`, and every `&` starts one of the four entities it emits. |
| **Invariant** | `Always` on every evaluation (pure function). |
| **Antithesis Angle** | None beyond input variety; value is as a regression guard because `serializeNodes` and the render share the function, so the patch comparison cannot detect its bugs. |
| **Why It Matters** | A silent drop or double-escape corrupts the value (ADR-019); a missed class injects markup. |

**Open Questions:**

- Should the serializer's attribute output use a stricter escaper (apostrophe unescaped)? Low risk while all attributes are double-quoted.

Confidence: high. Provenance: Focus 6. Test surface: Node, `escapeHtml`. Generator: arbitrary strings plus hostile atoms and all of `&<>"'` runs, lone surrogates. Oracle: reference decoder over the four entities; negative scan for raw characters.

### ssr-render-inert -- Server render and hydration of hostile values stay inert

| | |
|---|---|
| **Type** | Safety |
| **Property** | `MarkdownArea.render` output for any default value passes the same markup allowlist, and hydrating that output yields a host whose value equals the default (values without a leading newline) and whose DOM holds only span and line-end br elements. |
| **Invariant** | `Always` (render allowlist, Node); `Always` (hydrated value and element set, browser). |
| **Antithesis Angle** | Hostile defaults arriving through `children`, then a connect that runs setup over server markup. |
| **Why It Matters** | Values stored from users are re-rendered on the server; SSR is the most exposed injection point. |

**Open Questions:**

- What exactly does `render` return in Node (inner markup, or the element tag with attributes)? Decides whether an attribute oracle is needed.
- Is a leading-newline default in scope, given the known double-trim defect (D15)?

Confidence: medium-high. Provenance: Focus 6. Test surface: Node (`test/ssr.ts` style bundle) and browser hydrate. Generator: hostile value strings and markdown values. Oracle: tag allowlist on the string; after hydrate `el.value === original` and `querySelectorAll('*')` all `span.md-*` or one `br`; no `window.__xss` flag set by `onerror` payloads.

### host-dom-only-spans-after-edits -- Live host DOM never holds foreign elements or attributes

| | |
|---|---|
| **Type** | Safety |
| **Property** | After any sequence of setter writes, script edits, undo/redo and incremental patches with hostile text, every element in the host is a `span` with only a `class` attribute starting `md-`, or the single line-end `br`. |
| **Invariant** | `Always`, checked after each operation in the sequence. |
| **Antithesis Angle** | Event ordering across rAF re-style, MutationObserver touched ranges and history restore; each path writes children through `applyPreview` and `patchHost`. |
| **Why It Matters** | The patcher reparses markup via `template.innerHTML` and inserts it; a path that writes a different string than the render is live injection. |

**Open Questions:**

- Does a stale `rendered` cache let a page-written foreign node persist outside the dirty range? (a negative control, not this property)

Confidence: medium. Provenance: Focus 6. Test surface: browser (tapout), host element. Generator: sequences of {setValue, userEdit, execInsert, undo, redo, wait frame} over hostile atoms, unique host id per AGENTS.md. Oracle: element walk plus `el.value` vs string model; `window.__xss` canary from `<img onerror>` payloads stays unset.

### prism-adapter-output-inert -- Prism adapter output is span-only, text-preserving, and language lookup is own-property only

| | |
|---|---|
| **Type** | Safety |
| **Property** | For any code string and any fence language name (including `__proto__`, `constructor`, `toString`, `hasOwnProperty`), the Prism adapter returns null or HTML limited to `span class="token ..."` whose entity-decoded text equals the code, and never calls a loader for a name that is not an own key of the languages map. |
| **Invariant** | `Always`; plus `Unreachable` for any loader call with a non-own name. |
| **Antithesis Angle** | Hostile code with NBSP and markup characters, prototype-property names as info strings, load success/failure orderings. |
| **Why It Matters** | The highlighter HTML is spliced verbatim; the adapter is the only shipped producer. A prototype-chain lookup or a `restoreNbsp` slip breaks ADR-019 or injects. |

**Open Questions:**

- Is a custom highlighter allowed to return elements other than classed spans? If so the contract is "highlighter is trusted code" and only the adapter is testable.
- Can Prism hang or throw on some code strings (unguarded)?

Confidence: high for lookup (probe: all four prototype names returned null and rendered as plain text); medium for `restoreNbsp` robustness. Provenance: Focus 6. Test surface: Node (esbuild bundle with `--alias:prismjs`), `src/prism.ts` plus `renderPreview`. Generator: code strings from hostile and NBSP atoms; language from `{__proto__, constructor, toString, valueOf, hasOwnProperty, isPrototypeOf, javascript, arbitrary}`; loaders as counting stubs. Oracle: tag allowlist, tag-stripped decoded text equals code, loader call set is a subset of own keys.

### highlighter-seam-multi-host -- The shared highlighter reaches exactly the connected hosts

| | |
|---|---|
| **Type** | Safety |
| **Property** | With N hosts on one page and any sequence of install, replace, uninstall, add host, remove host, and notify, the number of live subscriptions equals the number of connected hosts, a removed host's DOM and timers are unaffected by later notifications, and each connected host's DOM equals the render for the current highlighter. |
| **Invariant** | `Always` (subscription count and DOM equality after each step); `Sometimes(removed host's watcher ran after removal)` is the reachability probe for D19. |
| **Antithesis Angle** | Same-task remove-and-install interleavings with microtags' one-microtask teardown; slow or rejected grammar loads with listeners pending. |
| **Why It Matters** | Module-global state shared by every host on a page; leaks or stale re-arms cause stuck re-styles or wrong highlighting on other hosts. |

**Open Questions:**

- Is "called once after unsubscribe" within the `watchHighlighter` contract (D19)?
- One notification per host per ready language, or per language? Needs an owner statement for a count property.

Confidence: medium. Provenance: Focus 7. Test surface: browser, `useHighlighter` with a counting test highlighter. Generator: operation sequences with 1-4 hosts. Oracle: the model (set of connected hosts, current highlighter) predicts subscriber count and `serializeNodes === renderPreview`.

### script-edit-routing-by-active-element -- execCommand reaches the focused host only, with the same result as a textarea

| | |
|---|---|
| **Type** | Safety |
| **Property** | `document.execCommand('insertText'|'delete')` while host A is active commits exactly one edit and one `input` event on A, gives the value a string model predicts, and leaves host B unchanged; a host in a shadow root behaves the same as a light-DOM one. |
| **Invariant** | `Always` after each command; for the shadow case the same invariant, expected to be violated if shadow roots are unsupported. |
| **Antithesis Angle** | Focus changes between hosts, remove and re-insert (stale handler), re-entrant commands inside `input` listeners. |
| **Why It Matters** | The wrapper patches a prototype for the whole page; misrouting loses text or splits one edit into many history steps. |

**Open Questions:**

- Is a host in a page-owned shadow root supported? `(needs human input)`
- Should the wrapper resolve the active element through `getRootNode().activeElement`?

Confidence: medium (shadow case from code reading only). Provenance: Focus 7. Test surface: browser. Generator: multi-line strings, selection ranges, two or three hosts, optionally one under a shadow root. Oracle: string model for A, `<textarea>` twin, B's value and FormData unchanged, input-event count 1.

### two-hosts-state-isolation -- Operations on one host never change another host's state

| | |
|---|---|
| **Type** | Safety |
| **Property** | With two hosts in one page (same form), any interleaving of typing, script edit, undo, redo, value set, reset, selection set, focus change and remove/re-insert keeps each host's value, DOM, validity and `FormData` entry equal to its own model. |
| **Invariant** | `Always` after each operation, per host. |
| **Antithesis Angle** | Interleaved events and document-global selection; `lastSelection` freshness when the selection is in the other host. |
| **Why It Matters** | Per-host closure state coexists with document-global selection, focus and statics; cross-talk is wrong form submission or wrong undo. |

**Open Questions:**

- Is selection-setter focus steal (D12) intended textarea parity? Decides whether it is a legal coupling in the oracle.
- Does `UndoHistory.groupTimeout` being static count as accepted coupling?

Confidence: medium. Provenance: Focus 7. Test surface: browser (tapout), two hosts with unique ids. Generator: operation sequences with a host index. Oracle: two independent string and undo models; `FormData.getAll(name)` per host; `serializeNodes === renderPreview`.
