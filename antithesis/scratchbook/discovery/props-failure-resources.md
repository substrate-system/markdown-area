# Properties: Failure Recovery (Focus 3) and Resource Boundaries (Focus 5)

Evidence files are in `antithesis/scratchbook/properties/{slug}.md`. No SDK
assertions exist in `src/`; assertion types below name the check a workload
or Hegel test makes (`Always` = checked on every generated case, `Sometimes` =
reached at least once in a run).

### render-total-on-hostile-input -- Rendering never throws on any string

| | |
|---|---|
| **Type** | Safety |
| **Property** | `renderPreview`, `renderSegments`, `tokenizeBlocks` and `retokenizeBlocks` return normally for every input string, or throw only above a documented limit and then leave the host usable. |
| **Invariant** | `Always`: no exception from the render entry points over generated strings, including nesting depth up to 5000. `Always` (not `AlwaysOrUnreachable`) because the entry points are reached on every edit. |
| **Antithesis Angle** | Hostile text is the fault: deep nesting, huge values, malformed container mixes. Timing is not involved. |
| **Why It Matters** | A throw in `applyPreview` propagates out of the value setter, `commitInput`, undo/redo and the rAF. Confirmed D4: 2000 `>` overflows the stack. |

**Open Questions:**

- Is a thrown render an accepted limit (document a depth cap) or a defect?
- Which stage overflows, line-map recursion or `renderRegionWithChildren`?
- Can `marked` throw for any string? No trigger found in 30k+ samples.

Confidence: high (D4 confirmed). Provenance: Focus 3, Focus 5.
Test surface: Node, `src/live-preview.ts`, `src/tokenizer.ts`.
Generator: depth d in 0..5000 over prefix alphabet (`>`, `> `, `- `, `1. `,
indent, tab) followed by an inline atom; plus unbalanced bracket/comment/HTML
fragments and random Unicode with NUL, NBSP, CR.
Oracle: no exception. For depth below the cliff also `text(renderPreview(v))
=== v` is checked elsewhere. A depth sweep reports the smallest throwing d.

### host-recovers-after-failed-restyle -- Host recovers after a render fault clears

| | |
|---|---|
| **Type** | Safety |
| **Property** | After a re-style fails (throwing or erroring highlighter) the host keeps its value, form value and history, and once the fault is removed one later frame makes the DOM equal `renderPreview(value)`. |
| **Invariant** | `Always`: after fault removal and a settle wait, `host.textContent === model value`, form value equals value, and `serializeNodes(contentNodes) === renderPreview(value)` for values without highlighted blocks. Checked each step, so `Always`. |
| **Antithesis Angle** | Throw on the Nth `highlight` call, transient vs permanent, thrown from rAF, from `value=`, from undo; swap highlighter mid-sequence to trigger `restyleAll`. |
| **Why It Matters** | `applyPreview` has no containment; `rendered`/`lastHostText` stay stale and `edits.forget()` is skipped (`index.ts:132-143`). |

**Open Questions:**

- Is a throwing highlighter a contract violation (ADR-021 trusts it), so only recovery is promised?
- In each write path, which state is updated before the throw? Determines cross-state consistency.

Confidence: medium. Provenance: Focus 3.
Test surface: browser (tapout), the element plus `useHighlighter`.
Generator: op sequence of type, `value=`, undo, redo, `useHighlighter(throwing|ok|null)`, wait frame; throwing highlighter parameterized by call-count schedule.
Oracle: pure string model for value; `renderPreview` for DOM; no wedge: an edit after the fault clears must re-style within 2 frames.

### malformed-highlighter-output-preserves-value -- Highlighter output cannot change the value

| | |
|---|---|
| **Type** | Safety |
| **Property** | For a contract-conforming highlighter (returned text equals `code`) every edit preserves `textContent` equal to the model; for non-conforming output the core either falls back to plain text or the divergence is the documented trust boundary. |
| **Invariant** | `Always`: `text(render) === value` and after one keystroke `textContent === model`. |
| **Antithesis Angle** | Adversarial highlighter: named, decimal and hex entities for astral characters, `>` inside attributes, NUL, nested and unclosed tags, empty string, null. |
| **Why It Matters** | D16 shows a conforming highlighter deleting `\n\n` after the fence on one keystroke (`patch.ts textLength`). Value is `textContent`, so this is silent corruption. |

**Open Questions:**

- Is numeric-entity output inside the contract? Decides whether D16 is a defect.
- Should non-conforming output fall back to plain text?

Confidence: medium. Provenance: Focus 3.
Test surface: Node for `renderPreview` text; browser for patch offsets.
Generator: fenced-code values with random info string, code with astral characters, NBSP, `&`, `<`; highlighter that wraps random substrings and encodes with a random entity style.
Oracle: `textContent` equals string model after each edit; Node: `decode(render) === value`.

### restore-nbsp-terminates -- NBSP restoration always terminates

| | |
|---|---|
| **Type** | Safety (bounded work) |
| **Property** | The adapter's `restoreNbsp` returns for every HTML string and code containing NBSP, with output text equal to `code`. |
| **Invariant** | `Always`: the call completes within a watchdog and output length is bounded (no unbounded `out`). |
| **Antithesis Angle** | Malformed HTML from `Prism.highlight`: a `<` with no `>`, an `&` with no `;`, entities mid-text. |
| **Why It Matters** | `indexOf(...) + 1` is 0 on a miss, resetting `i` to 0: an infinite loop with unbounded memory (`prism.ts:42-50`). Unreachable with stock Prism, reachable with a hook or custom grammar. |

**Open Questions:**

- Is a malformed-HTML-producing Prism setup realistic for adapter users?
- Should the adapter return `html` unmodified when no terminator exists?

Confidence: high that the loop exists, low that stock Prism reaches it. Provenance: Focus 5.
Test surface: Node, `prism()` highlighter with `Prism.highlight` replaced or a hostile grammar; run in a child process with a kill timer.
Generator: HTML built from tokens {text, space, NBSP, `<tag>`, lone `<`, `&amp;`, lone `&`}, code string aligned to it with NBSP in random spaces.
Oracle: terminates in T ms; when well-formed, stripped text equals `code`.

### prism-load-failure-recovery -- Failed grammar loads leave the adapter consistent

| | |
|---|---|
| **Type** | Safety |
| **Property** | Whatever a loader does (throw, reject, never settle, resolve without registering, register wrong key), `load()` never rejects, `highlight()` returns `null` rather than throwing until ready, and other names and instances are unaffected. |
| **Invariant** | `Always`: no unhandled rejection, no throw from `highlight`/`load`; listener count equals names that became ready. |
| **Antithesis Angle** | Loader failure schedules and interleavings with highlight calls and shared loaders. |
| **Why It Matters** | Recovery is documented as "stays failed"; a bug would poison unrelated languages or spam `restyleAll` in every host. |

**Open Questions:**

- Should a never-settling loader surface a timeout?
- Is permanent failure after a transient error intended (documented)?

Confidence: medium. Provenance: Focus 3.
Test surface: Node, `src/prism.ts`.
Generator: map of names (including `__proto__`, `constructor`) to loaders drawn from {ok, sync-throw, reject, resolve-empty, hang}, shared loaders across names, op sequence of highlight/load/subscribe.
Oracle: per-name state machine model (unloaded -> loading -> ready|failed); `Always` never throws.

### composition-flag-never-stuck -- A lost compositionend does not freeze the host

| | |
|---|---|
| **Type** | Liveness |
| **Property** | After a composition that never receives `compositionend` and the host is blurred, disabled or re-inserted, re-styling, line-end restoration and script edits work again. |
| **Invariant** | `Sometimes(host re-styled and last child is a single br after composition abandoned)` is the liveness goal; the per-step safety piece is `Always` DOM equals `renderPreview(value)` once no composition is active. |
| **Antithesis Angle** | Event drops: omit `compositionend`, reorder blur/disabled/remove with composition events and frames. |
| **Why It Matters** | `composing` has one reset (`index.ts:555`); while true no re-style, no line-end `<br>`, observer records grow unbounded. |

**Open Questions:**

- Which exits should reset `composing`? If browsers always deliver `compositionend` the property is only robustness.
- Is `compositionend` delivered on cancel in Firefox/WebKit? Not probed.

Confidence: medium (code reading, no probe). Provenance: Focus 3.
Test surface: browser (tapout), synthetic `CompositionEvent`.
Generator: op sequence {compositionstart, input-edit, blur, disable/enable, remove/insert, compositionend (sometimes omitted), wait frames}.
Oracle: after an abandonment op and 2 frames, serialize(host) equals `renderPreview(value)` and `<br>` present; textarea-like model for value.

### teardown-leaves-no-live-resources -- Removed hosts hold no listeners, observers or subscriptions

| | |
|---|---|
| **Type** | Safety |
| **Property** | After a host is removed and microtasks drain, no document listener, MutationObserver, highlighter subscription or queued frame attributable to it remains, including after highlighter swaps and re-insertions. |
| **Invariant** | `Always` (checked after every removal): live counts return to baseline. |
| **Antithesis Angle** | Interleave remove, reinsert in the same tick vs after microtasks, `useHighlighter` from inside a subscribe callback (the snapshot in D19), notifications racing teardown. |
| **Why It Matters** | C6: `restyleAll` re-arms a rAF after teardown; D19: an unwatched watcher is called once more and can re-subscribe a dead host. Prism's listener `Set` then pins the host. |

**Open Questions:**

- Is a rAF after teardown harmful beyond retaining the host one frame?
- Do the three MutationObservers each get disconnected? Counting needs wrappers before creation.

Confidence: medium. Provenance: Focus 5.
Test surface: browser, wrapped `addEventListener`/`MutationObserver`/`requestAnimationFrame` and a counting highlighter.
Generator: schedule of create, remove, await k microtasks, reinsert, swap highlighter, notify, edit, compositionstart.
Oracle: counters relative to baseline (other hosts may stay connected).

### undo-history-growth-bounded -- Undo history growth is linear and per-op cost flat

| | |
|---|---|
| **Type** | Safety (resource) |
| **Property** | `stack.length <= 1 + pushes`, `undo^n` terminates, `undo^k redo^k` round-trips, and push/undo/redo cost does not grow with stack length or with backwards clock jumps. |
| **Invariant** | `Always` structural bounds; a retention cap would be a separate assertion only if the owner declares one. |
| **Antithesis Angle** | Clock faults (`Date.now` backwards, constant), long edit sequences, large values. |
| **Why It Matters** | Stack stores full strings with no cap (C21); no-op pushes create steps (D6). |

**Open Questions:**

- Is an unbounded undo stack acceptable? `(needs human input)`
- What should a negative elapsed time do?

Confidence: low for the cap, high for structural bounds. Provenance: Focus 5.
Test surface: Node, `src/history.ts` with stubbed `Date.now`.
Generator: push ops with kind, `before`, value from growing text, clock script, undo/redo ops; 1 MB variant.
Oracle: simple reference model (array of entries plus cursor); coarse timing ratio.

### incremental-lex-cost-proportional-to-edit -- Incremental lex work does not grow with document size

| | |
|---|---|
| **Type** | Safety (resource), scale probe |
| **Property** | For a one-character edit in a document with no full-lex trigger, `retokenizeBlocks` lexes a number of blocks independent of document size, and agrees with the full lex. |
| **Invariant** | `Always`: `blocks.length - head - tail <= K` for unit-bounded edits and equality with `tokenizeBlocks(next)`. |
| **Antithesis Angle** | Hostile structure sizes (10k-line list, quote, HTML block, 50k-line fence), edit at start/middle/end, step-doubling edge. |
| **Why It Matters** | Triggers for a full lex (`]:`, `<a `, empty item, setext) make a typed edit linear; a miss in the doubling logic would make typing quadratic. Followup 03 measured 88 ms at 500 KB. |

**Open Questions:**

- What does "stays linear" mean precisely (per edit or amortized)?
- Is the full-lex trigger set the only reason for `head = tail = 0`?

Confidence: medium. Provenance: Focus 5.
Test surface: Node, `src/tokenizer.ts`.
Generator: documents of B blocks (10..20000) from paragraph/list/quote/fence mixes, trigger-free; single-character insert/delete at a random block; chained edits through the returned blocks.
Oracle: lexed-block count bound, full-lex equality, coarse time ratio.

### full-render-scales-on-hostile-large-input -- Full render is near-linear and non-growing on large hostile text

| | |
|---|---|
| **Type** | Safety (resource), scale probe |
| **Property** | `renderPreview` on doubling hostile inputs (repeated `*`, `[`, `<`, backticks, `> `, nested lists, one long line, 1 MB) completes with a bounded time ratio and output size, and the rendered text length equals the input length (no growth). |
| **Invariant** | `Always`: output length <= C x input length; `text(render).length === input.length` outside documented limits; time(2n)/time(n) below threshold. |
| **Antithesis Angle** | Input size and shape as the fault; CPU watchdog. |
| **Why It Matters** | D1: `v -> text(renderPreview(v))` grows 1, 3, 7, 15 per iteration and each restyle feeds `textContent` back as value. `indexOf` offset reconstruction and `marked` regexes may be superlinear. |

**Open Questions:**

- Supported document size? Only a manual 20-60 KB check exists. `(needs human input)`
- Does `marked` go superlinear on any family? Not probed.

Confidence: medium (growth confirmed, timing unknown). Provenance: Focus 5.
Test surface: Node, `src/live-preview.ts`.
Generator: families with parameter n, nesting depth, mixed delimiters; line-structured container prefixes for the growth check.
Oracle: text equality with growth/fixpoint check; ratio thresholds; child-process kill timer.
