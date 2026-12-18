# Properties: Protocol Contracts (Focus 4) and Version Compatibility (Focus 10)

All instrumentation is currently missing in `src/` (no SDK assertions). Existing
Bombadil `always` properties (`test/bombadil.ts`): `maxlengthHolds`,
`formValueInSync`, `lineEndBreak`. Only `formValueInSync` overlaps (partial,
see `formdata-tracks-value-name-disabled`). Each property below is a Hegel test;
the "Invariant" row names the check and the equivalent SDK assertion.

Common test rules for browser properties: unique host id + `el.remove()`;
one host at a time (selection is document-global, D12); `focus()` before
selection ops; wait a task after moving the caret; restore
`UndoHistory.groupTimeout` and `useHighlighter(null)`; avoid values in the
known text-preservation gap class (D1/D2, 6c) unless the property is about it.

## Selection and range API

### selection-range-clamping-parity -- Selection API clamps like a textarea

| | |
|---|---|
| **Type** | Safety |
| **Property** | After `setSelectionRange`, `selectionStart`/`selectionEnd` setters and `select()`, the readback equals the documented clamp model (NaN and negatives to 0, above length to length, reversed swapped) and agrees with a `<textarea>` twin for in-range integers. |
| **Invariant** | `Always(readback == model(op, len))` after each selection op. `Always` because it must hold on every call. |
| **Antithesis Angle** | Arbitrary numeric inputs (NaN, +-Infinity, fractions, negatives, 2^32 wrap) and op orderings; document-global selection and focus shift between ops. |
| **Why It Matters** | Page code ported from `<textarea>` passes computed offsets; a wrong clamp moves the caret or edits the wrong range. |

**Confidence:** medium-high (clamp code read; `Infinity` and fractions unverified). **Provenance:** Focus 4.
**Test surface:** browser, element + textarea twin. **Generator:** value from a safe alphabet (no markdown-gap constructs) length 0..30; ops `setSelectionRange(a,b)`, `selectionStart=a`, `selectionEnd=b`, `select()`, with `a,b` from `{integers in [-5,len+5], NaN, +-Infinity, 1.5, 2^32+1, -1}`.
**Oracle:** model `clamp` plus the textarea twin, filtering documented divergence (negative -> 0 rather than wrap) and the open `Infinity`/fraction cases (report as separate fault if they differ).

**Open Questions:**

- Is `Infinity` clamped to the end (current code) or 0 (textarea IDL)? `(needs human input)`
- Should fractional offsets truncate before use?
- What does a never-focused host report: 0,0 or the previous document selection?

### set-range-text-textarea-parity -- setRangeText matches textarea in all four modes

| | |
|---|---|
| **Type** | Safety |
| **Property** | For every replacement, range and `selectMode` in `select|start|end|preserve`, the host's value and selection after `setRangeText` equal the textarea twin's; invalid ranges (`start > end`) throw `IndexSizeError`; no range uses the selection. |
| **Invariant** | `Always(host.value == twin.value && selection == twin.selection)` after each call; `Always` per call. |
| **Antithesis Angle** | Random replacement text (CR, CRLF, NUL, surrogates), ranges beyond length, selections inside/straddling the range for `preserve`. |
| **Why It Matters** | The README sells `setRangeText` as textarea-equivalent; wrong `preserve` arithmetic moves the user's caret. |

**Confidence:** medium (manual `preserve` branch is the risk). **Provenance:** Focus 4.
**Test surface:** browser. **Generator:** base value, selection (s0,e0), replacement string, optional (start,end) incl. out of range and reversed, mode incl. undefined and an invalid string.
**Oracle:** textarea twin; filter text-preservation gaps and NUL (D14). Leading `\n` stays.

**Open Questions:**

- Is a half-specified range (start without end) valid, or should it throw like a textarea?
- Is a non-string replacement (throws `.endsWith` today) in scope? Overlaps `value-setter-coercion-and-normalization`.

### programmatic-writes-fire-no-events-change-rule -- Script writes fire no input/change; change fires only when value differs from focus

| | |
|---|---|
| **Type** | Safety |
| **Property** | `value=`, `setRangeText`, `form.reset()` fire no `input` or `change`; `change` fires on blur iff the user-visible value differs from the value at focus; the event log of the host equals a textarea twin's for the same op sequence. |
| **Invariant** | `Always(eventLog(host) == eventLog(twin))`; `Unreachable("change after script-only write")`. |
| **Antithesis Angle** | Interleavings of focus, blur, script writes, undo; events counted on both element and twin. |
| **Why It Matters** | Forms listen to `change` for dirty tracking and autosave; spurious `change` (D9) or silent writes mislead them. |

**Confidence:** high for `setRangeText` (confirmed D9). **Provenance:** Focus 4.
**Test surface:** browser. **Generator:** op sequences over `{focus, blur, set value, setRangeText, reset, userEdit, undo}`.
**Oracle:** textarea twin event log; for the user-edit and undo steps compare "change iff value != value at focus".

**Open Questions:**

- Should `restore` update `valueAtFocus`? `(partial: code shows it does not, C20)`
- Is textarea's change rule exactly "dirty since focus" on the runner's Chromium?

### value-setter-coercion-and-normalization -- value/defaultValue accept any input and normalize newlines

| | |
|---|---|
| **Type** | Safety |
| **Property** | `el.value = x` never throws for any JS value; after assignment `el.value == String-coerce(x)` with `null` as empty, CR/CRLF as LF and one leading LF dropped; the pre-upgrade accessor and the post-setup setter agree. |
| **Invariant** | `Always(no throw && value == normalizeAndTrim(coerce(x)))`. |
| **Antithesis Angle** | Odd types (number, null, undefined, object, array, symbol-free), newline mixes, NUL, lone surrogates. |
| **Why It Matters** | Preact/Vue frameworks assign numbers and null; a throw after setup crashes the app (D13). |

**Confidence:** high (D13 confirmed). **Provenance:** Focus 4.
**Test surface:** browser (+ Node for `normalizeAndTrim` via `render`). **Generator:** `fc`-style union of strings (with CR/LF/NUL), numbers, null, undefined, small objects.
**Oracle:** textarea twin for coercion; documented model for the leading-newline drop.

**Open Questions:**

- Is throwing on non-strings accepted behavior? The pre-setup accessor coerces. `(needs human input)`
- Should NUL be kept, stripped or rejected? (D14)

## Form participation

### validity-recomputed-on-every-write-path -- Validity always equals a recomputation from value and attributes

| | |
|---|---|
| **Type** | Safety |
| **Property** | After any operation, `validity` flags equal `expected(value, required, minlength, maxlength, customError, disabled, readonly)` with priority customError, valueMissing, tooShort, tooLong, and `checkValidity()` is true when disabled or readonly. |
| **Invariant** | `Always(validity == expected(...))` checked after every op; `Always` because stale flags are wrong at any time. |
| **Antithesis Angle** | Interleaves undo/redo, `setRangeText`, reset, list Enter, formatting, and attribute churn (including malformed `minlength`/`maxlength`). |
| **Why It Matters** | Wrong flags block or allow form submit incorrectly (D7: after undo to empty a required host is "valid"). |

**Confidence:** high (D7 confirmed). **Provenance:** Focus 4.
**Test surface:** browser. **Generator:** model with attribute ops (set, remove, malformed values), `setCustomValidity`, value ops, user edits via `userEdit`, undo/redo, reset, disabled/readonly toggles.
**Oracle:** pure function `expected(...)`; textarea twin for non-divergent flags.

**Open Questions:**

- Should `tooShort` apply to script-set values? Spec says no for a textarea. `(needs human input)`

### formdata-tracks-value-name-disabled -- FormData reflects value, name and disabled state

| | |
|---|---|
| **Type** | Safety |
| **Property** | `FormData.getAll(name)` is `[value]` for a named enabled host and empty for an unnamed, nameless-after-removal or disabled host, after every op including `name` attribute writes, undo/redo and `setRangeText`. |
| **Invariant** | `Always(formData == expected)`; partially exists as Bombadil `formValueInSync`. |
| **Antithesis Angle** | Attribute churn on `name`, fieldset disable, DOM moves between forms. |
| **Why It Matters** | Wrong form submission (D10: `setAttribute('name', ...)` after setup leaves the field out). |

**Confidence:** high (D10 confirmed). **Provenance:** Focus 4.
**Test surface:** browser. **Generator:** ops over `{setAttribute name, removeAttribute name, name=, disabled toggle, fieldset disable, value ops, userEdit, undo}`.
**Oracle:** textarea twin in the same form.

**Open Questions:**

- Is the `name` attribute meant to be reactive? `(needs human input)`

### form-reset-restore-default-semantics -- Reset and restore return the documented value

| | |
|---|---|
| **Type** | Safety |
| **Property** | `form.reset()` sets value to `normalizeAndTrim(defaultValue)`, clears undo, resyncs form value, validity and empty state; `restore(string)` sets exactly the saved string (leading newline kept). |
| **Invariant** | `Always(value == expected && history.undo() == null && validity/FormData in sync)` after reset/restore. |
| **Antithesis Angle** | Reset after edits, after `defaultValue` writes, after undo, while focused and while detached. |
| **Why It Matters** | Reset is the only way back to the author's default; a stale history can undo to pre-reset text. |

**Confidence:** medium. **Provenance:** Focus 4.
**Test surface:** browser (restore through the registered form callback via internals wrapper). **Generator:** default text, edits, reset, `defaultValue` writes.
**Oracle:** documented model; textarea twin for reset only, filtering the documented `defaultValue` divergence.

**Open Questions:**

- Restore from a `FormData` state is ignored; is that intended?
- Should `defaultValue` follow a pristine value like a textarea? README says no.

## Version compatibility

### fallback-textarea-upgrade-parity -- Upgrading a fallback textarea keeps its value

| | |
|---|---|
| **Type** | Safety |
| **Property** | For `<markdown-area><textarea>T</textarea></markdown-area>` the upgraded element's value and defaultValue equal a sibling real `<textarea>` parsed from the same HTML, up to the documented CR normalization. |
| **Invariant** | `Always(el.defaultValue == twin.defaultValue)`. |
| **Antithesis Angle** | Leading newlines (0..3), entities, markup characters, CRLF in the source HTML. |
| **Why It Matters** | Progressive enhancement: the no-JS submit and the enhanced value must agree (D15: `\n\nfoo` -> `foo` vs submits `\nfoo`). |

**Confidence:** high (D15 confirmed). **Provenance:** Focus 10.
**Test surface:** browser (define the element once; parse via `innerHTML` then upgrade or `document.createElement` + `innerHTML` after definition).
**Oracle:** sibling `<textarea>`; also `normalizeAndTrim(textarea.defaultValue)` as the weaker documented model.

**Open Questions:**

- Is the second leading-newline drop intended for fallback textareas? `(needs human input)`

### ssr-hydration-value-roundtrip -- Server children survive hydration

| | |
|---|---|
| **Type** | Safety |
| **Property** | Parsing `MarkdownArea.render({}, {children: v})` and upgrading yields `el.value == normalizeAndTrim(v)` (one leading newline dropped once, not twice). |
| **Invariant** | `Always(hydrated.value == normalizeAndTrim(v))`. |
| **Antithesis Angle** | Leading newlines, CRLF, HTML-significant text, text-preservation-gap constructs (excluded or reported). |
| **Why It Matters** | Hydration corruption silently changes what the form submits (D15, D1). |

**Confidence:** high (D15 probe: `'\n\n# T'` -> `'# T'`). **Provenance:** Focus 10.
**Test surface:** browser (render in browser through the bundled `MarkdownArea.render`).
**Oracle:** documented single drop `normalizeAndTrim(v)`.

**Open Questions:**

- Which side owns the leading-newline drop, server or hydration? `(needs human input)`

### ssr-markup-text-matches-normalized-value -- SSR markup text equals the normalized value

| | |
|---|---|
| **Type** | Safety |
| **Property** | For every string `v`, the decoded text of `MarkdownArea.render({}, {children: v})` equals `normalizeAndTrim(v)`; escaping round-trips; `render` never throws for any string. |
| **Invariant** | `Always(decode(stripTags(inner)) == normalizeAndTrim(v))`. |
| **Antithesis Angle** | Line-structured markdown with container prefixes, NBSP, astral characters, CR. |
| **Why It Matters** | The same renderer feeds the first paint; a text gap becomes a visible and submitted corruption. |

**Confidence:** high (probe: `> > a\n> > b` gives `> > a\n> >> > b`). **Provenance:** Focus 10.
**Test surface:** Node (`MarkdownArea.render`). **Generator:** line-structured with prefix stack and inline atoms.
**Oracle:** `normalizeAndTrim(v)` (documented); exclude documented gaps (reference links, `> > ` runs) in a positive variant and test the boundary.

**Open Questions:**

- Should SSR fall back to escaped plain text when text differs? `(needs human input)`

### pure-api-totality-and-highlighter-seam -- Pure API is total and the highlighter seam honors its contract

| | |
|---|---|
| **Type** | Safety |
| **Property** | `tokenize`, `tokenizeBlocks`, `renderSegments`, `renderPreview` do not throw, are deterministic, and do not mutate inputs for any string up to a documented nesting bound; `useHighlighter(null)` restores the no-highlighter output; a function from `watchHighlighter` stops notifications even when called from another watcher; the highlighter is called only for fenced code with an info string, passed its first word. |
| **Invariant** | `Always(no throw)`, `Always(output(null) == baseline)`, `Always(no call after unsubscribe)`. |
| **Antithesis Angle** | Deep nesting, hostile highlighters (throws, null, shared mutable output), watcher unsubscribe in callbacks. |
| **Why It Matters** | No try/catch in `applyPreview`: a throw loses styling and leaves state stale (D4, D5, D19). |

**Confidence:** high for D4/D19; medium for the others. **Provenance:** Focus 4.
**Test surface:** Node. **Generator:** line-structured markdown with a nesting-depth knob 0..3000; highlighter stubs.
**Oracle:** no-throw, determinism, baseline equality, call log.

**Open Questions:**

- What nesting depth and which `marked` throw inputs are in the supported domain?
- Should a throwing highlighter be contained?

### formatting-shortcut-toggle-involution -- B/I/U/K shortcuts undo themselves

| | |
|---|---|
| **Type** | Safety |
| **Property** | Applying the same shortcut twice restores value and selection, for text with no adjacent markers, and a shortcut is never refused when the result is shorter than the limit. |
| **Invariant** | `Always(value2 == value0 && sel2 == sel0)`. |
| **Antithesis Angle** | Selections adjacent to `*` runs, collapsed carets, maxlength near the limit. |
| **Why It Matters** | AGENTS.md calls formatting "symmetric"; D17 shows `***abc***` and over-limit unwrap break it. |

**Confidence:** high (D17). **Provenance:** Focus 4.
**Test surface:** browser (`keydown` Ctrl/Cmd+B/I/U). **Generator:** base text over alphanumerics plus `*`, `_`, `~`, selection (s,e), optional maxlength.
**Oracle:** involution; pure string model of the marker check.

**Open Questions:**

- Is toggle twice = identity intended for runs of markers? `(needs human input)`

### list-enter-continuation-matches-marked -- Enter continues a list only where marked sees one

| | |
|---|---|
| **Type** | Safety |
| **Property** | For a caret at the end of a line, Enter inserts a list marker iff `marked` (via `tokenize`) reads that line as a list item outside fenced code, with the next number and unchecked task state; thematic breaks and indented code continue nothing. |
| **Invariant** | `Always(inserted marker == oracle(value, caret))`. |
| **Antithesis Angle** | Indented lines, `1)` markers, digit counts, nested containers, empty items. |
| **Why It Matters** | Wrong continuation inserts text where none belongs (D18). |

**Confidence:** high (D18). **Provenance:** Focus 4.
**Test surface:** browser (+ Node oracle through `tokenize`). **Generator:** line sets with list, quote, indent prefixes.
**Oracle:** tokenizer list-item kind and marker text.

**Open Questions:**

- Is the regex or `marked` the source of truth for "is a list item"? `(needs human input)`

### dist-cjs-esm-render-equivalence -- Published ESM and CJS builds agree with src

| | |
|---|---|
| **Type** | Safety |
| **Property** | `dist/index.js`, `dist/index.cjs` and the min builds return identical `renderPreview`, `tokenize` and `MarkdownArea.render` output for every string, equal to the `src/` bundle. |
| **Invariant** | `Always(esm(v) == cjs(v) == src(v))`. |
| **Antithesis Angle** | Dependency drift (`marked` minor), stale dist, dual-package state. |
| **Why It Matters** | Consumers get a different renderer by module system or after a `marked` bump. |

**Confidence:** low-medium (no counterexample; no probe). **Provenance:** Focus 10.
**Test surface:** Node (two bundles in one process). **Generator:** same as SSR text.
**Oracle:** differential between builds.

**Open Questions:**

- Is `dist/` expected to be fresh at test time (build first)?
- Is the `marked` range pinned deliberately?
