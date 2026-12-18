---
sut_path: /Users/nick/code/markdown-area
commit: 6303358f0869e3139974917eac4d78fa5091076b
updated: 2026-12-15
external_references: []
---

# Evaluation: Coverage Balance

Lens: is the 50-property catalog the right set against `sut-analysis.md`
(risk areas, D1-D19, C1-C22, ranking in section 9) and
`deployment-topology.md`? Inputs read in full: catalog, SUT analysis,
topology, `existing-assertions.md`. Evidence files were consulted only through
the catalog's own summaries of them.

## 1. Defect and candidate map

"Weak" means the id is named in a Targets column or open question but no
operation, generator shape or oracle in the property can reach it.

| Id | Catalog property | Verdict |
|---|---|---|
| D1 | render-text-preserved, render-readback-is-a-projection, restyle-never-changes-value, ssr-markup-matches-client | covered (4) |
| D2 | same four | covered |
| D3 | token-ranges-bounded-and-flat | covered |
| D4 | render-total-on-hostile-input, host-recovers-after-failed-restyle | covered |
| D5 | same two | covered |
| D6 | history-push-purity-noop-and-aliasing | covered (pure half only; `applyListEdit` and `executeFormat` no-op pushes are element-level, see Gap 4) |
| D7 | validity-recomputed-on-every-write-path | covered |
| D8 | set-range-text-textarea-parity | weak: a textarea twin has no undo, and "push or clear history" is an open question, so the oracle cannot fail |
| D9 | programmatic-writes-fire-no-events-change-rule | covered |
| D10 | form-value-tracks-value-all-paths | covered |
| D11 | reentrant-page-input-listener-edits | covered |
| D12 | two-hosts-state-isolation, set-range-text-textarea-parity | covered |
| D13 | value-setter-coercion-and-normalization, element-early-props-match-textarea | covered |
| D14 | value-setter-coercion-and-normalization, dom-matches-render-after-edits | covered |
| D15 | ssr-hydration-value-roundtrip, element-early-props-match-textarea | covered |
| D16 | dom-matches-render-after-edits (optional adversarial highlighter) | covered, depends on one optional generator arm |
| D17 | formatting-shortcut-toggle-involution, maxlength-never-exceeded-no-split | covered |
| D18 | list-enter-continuation-matches-marked | covered |
| D19 | highlighter-watcher-unsubscribe-during-notify, highlighter-seam-multi-host, teardown-reinsert-microtask-race | covered (3) |
| C1 | composition-flag-never-stuck | covered |
| C2 | composition-defers-restyle-and-recovers | covered |
| C3 | composition-defers-restyle-and-recovers | weak: only an open question, no assertion on one undo step or one `input` per composition |
| C4 | dom-matches-render-after-edits | weak: listed as a target, but its own open question asks if reachable; no generator targets `touchedSpan` stale siblings (page-side node removal inside a dirty range) |
| C5 | element-reinsert-state-equals-fresh, element-readonly-disabled-toggle-state-model | covered |
| C6 | teardown-reinsert-microtask-race, highlighter-seam-multi-host | covered |
| C7 | teardown-reinsert-microtask-race | weak: no op makes setup throw between line ~190 and ~1263, so the leak path is unreachable by the op alphabet |
| C8 | script-edit-routing-by-active-element | covered |
| C9 | script-edit-routing-by-active-element | weak: "a command that throws" is in the angle, but the invariant is one edit and one `input`; nothing asserts `scriptChanged` resets or that the next edit commits |
| C10 | form-value-tracks-value-all-paths | weak: Targets lists it, but the op list has no page write to `host.textContent` |
| C11 | undo-redo-restores-value-and-selection | weak: ops are setSel, userEdit, execCommand, list Enter, B/I/U, Ctrl+Z/Y; no `value=`, reset, restore or `setRangeText` before an undo, which is exactly C11 |
| C12 | history-grouping-clock-window | covered |
| C13 | incremental-chain-equals-full | covered (only an open question; generator bias to `<a\t` and `<a\n` is not stated) |
| C14 | trailing-whitespace-keeps-block-tokens, blocks-tile-value | covered |
| C15 | restore-nbsp-terminates | covered |
| C16 | maxlength-never-exceeded-no-split | covered |
| C17 | prism-load-failure-recovery | covered |
| C18 | undo-redo-restores-value-and-selection | weak: open question only; ops include Ctrl+Y but not Ctrl+Shift+Z (`key === 'Z'`) |
| C19 | none | gap |
| C20 | programmatic-writes-fire-no-events-change-rule, form-reset-restore-default-semantics | covered |
| C21 | history-model-agreement-stateful (step bound), composition-flag-never-stuck | weak: stack-growth check is a step-count bound, "unbounded is acceptable?" stays open; `watchEdits` record growth has no counter |
| C22 | none | gap (low value; the SUT analysis calls it a design consequence) |

## 2. Risk ranking map (section 9)

| Rank | Area | Properties | Assessment |
|---|---|---|---|
| 1 | Render text preservation, value write-back, SSR | 5 Node + restyle-never-changes-value, ssr-hydration | Heavy, appropriate |
| 2 | Write-path bookkeeping | form-value, validity, programmatic-writes, reset-restore | Good; C10 and C11 half missing |
| 3 | Undo history | 4 | Good; element integration lacks non-history write boundaries (value=, reset, restore, setRangeText, reinsert) |
| 4 | Re-entrancy, script edits | reentrant, script-edit-routing | Two properties for a P0-adjacent area; C9 weak |
| 5 | Render robustness | render-total, host-recovers, 2 scale | Good |
| 6 | Tokenizer offsets | token-ranges, blocks-tile, trailing-whitespace | Under-covered: no property on `inFencedCode`, `processCode` closing rule, or container line maps (G-TOK-5, 6, 7; A12, A13) |
| 7 | Patch and DOM offset accounting | dom-matches (P0), idempotent, host-dom-only-spans, line-end-br | One property carries D14, D16, C4 and all `textLength` risks; no selection.ts property for caret conversion |
| 8 | Selection and focus | clamping, set-range-text, two-hosts | Adequate; caret preservation across re-style missing |
| 9 | IME composition | 2 | Adequate for synthetic events; C3 weak |
| 10 | Incremental tokenize and render | chain, lex-cost | Good |
| 11 | Lifecycle | 5 | Good; arguably over-invested relative to evidence (C5-C7 all code-reading only) |
| 12 | Normalization asymmetry | value-setter, early-props, ssr-hydration | Good |
| 13 | maxlength | 1 | Thin: other paths (list Enter, format, undo, composition) stay open questions |
| 14 | Keyboard vs tokenizer | formatting x2, list-enter | Good |
| 15 | Prism adapter | 4 | Over-invested for rank 15 |

## 3. Gaps (targeted discovery foci)

1. `inFencedCode` and fence closing (C19, G-TOK-5, G-TOK-6, A12). No property
   compares `inFencedCode(value, pos)` to `marked` fenced `code` tokens for
   fences in lists and blockquotes, indented fence-like lines, tildes, longer
   closers, trailing tabs, backticks in info strings, or values containing the
   private-use probe character. Focus: Node differential of `inFencedCode` and
   `processCode` closing against `Lexer.lex`.
2. Container offset mapping (G-TOK-7, A13, 06231ac, 89bae94). Repeated child
   text, lazy continuation (`> a\nb`), `>\ta`, short list continuation indent.
   Text preservation is checked end to end, but no property asserts child token
   ranges map to the right line, so a wrong-but-text-preserving mapping (styling
   on the wrong span) is invisible. Focus: token child text equals the
   substring `marked` reports, per container kind.
3. Caret preservation across re-style (`saveCaret`/`restoreCaret`,
   `findBoundary`, G-P-4, product failure class 4). The only caret property is
   after undo. Focus: browser property that the character-offset selection is
   unchanged across a frame, `restyleAll`, and a highlighter notification, with
   the selection on a Text node, on the host element (after a deletion), and at
   the final-newline `<br>` boundary.
4. Element-level no-op history steps (D6 second half). `applyListEdit` and
   `executeFormat` push without a change check; the catalog tests only the pure
   `UndoHistory`. Focus: browser property that Enter and B/I/U that leave the
   value unchanged add no undo step.
5. Undo across non-history writes (C11, D8, followup 02). Add `value=`, reset,
   restore, `setRangeText`, and remove/re-insert to the ops of
   `undo-redo-restores-value-and-selection`, with a model that states what
   undo returns after each. Needs an owner answer on `setRangeText` and history
   first (open question).
6. Page write to `host.textContent` (C10, `rendered` cache self-heal, C4).
   Add an op that a page replaces or edits child nodes directly, then a
   follow-up edit. Covers form-value staleness, `touchedSpan` stale-sibling
   under-report, and cache divergence; today none of the 13 browser write-path
   properties has the op.
7. Composition detail (C3, C21). Assert one undo step and one `input` per
   composition update (or the intended alternative once decided), and bound
   `watchEdits` pending records during a long composition.
8. Setup failure and `run()` throw (C7, C9). Needs a fault op: a throwing
   `attachInternals`/`ctx.form` hook, a throwing page `input` listener during
   `execCommand`. Assert recovery: next edit commits, listeners return to
   baseline.
9. Keyboard C18. Add Ctrl+Shift+Z (`key === 'Z'`, no `beforeinput`) and Cmd+Shift+Z
   to the undo/redo op alphabet.
10. maxlength on every write path (rank 13). Extend
    `maxlength-never-exceeded-no-split` or split a property for list Enter,
    format, undo and composition (C2); today these are open questions only.
11. Readonly and disabled gating of edit paths. The toggle property checks
    attributes; nothing asserts that Enter list handling, B/I/U, undo
    shortcuts, `execCommand` handler and `setRangeText` respect readonly or
    disabled. Not in the SUT analysis, so treat as a speculative focus.
12. Accessibility mirrors (G-E-9; product failure class 7). `placeholder`,
    `required`, `readonly` to `internals.aria*`, and `:state(empty)` for
    placeholder, have no property except `:state(empty)` inside
    `element-line-end-br-after-lifecycle`.
13. Highlighter-conforming-entity arm (D16). The only property that reaches D16
    makes the adversarial highlighter optional. Make it a mandatory generator
    arm or a dedicated property so a run cannot skip it.
14. C22 controlled Preact. No property. Low value; note only.

## 4. Assertion-type balance

Counts from the overview table: 49 `Always`, 1 `Sometimes`
(`composition-flag-never-stuck`), 0 `Reachable`, 0 `Unreachable`, 0
`AlwaysOrUnreachable`. 49 Safety, 1 Liveness. This is the imbalance the lens
warns about.

- The catalog names SUT-side `Unreachable` and `Always` suggestions (trailing
  whitespace at `tokenizer.ts:82`, adapter loader for a non-own name, rAF on a
  torn-down host, change after script-only write, applyPreview write-back) but
  only in prose, marked "missing". None is a catalog entry, so they will not be
  tracked.
- Reachable and Sometimes are absent where they would steer exploration and
  detect a generator that never bites: each full-lex trigger (`]:`, `<a `,
  empty item, setext, `#word`) actually taken; `limitEdit` cut a surrogate
  pair; `patchHost` skipped a write (ADR-022); a non-empty dirty range written;
  `scriptChanged` fold of a multi-line command; composition with maxlength
  overshoot; a grouped typing push; Prism loader settled and notified;
  highlighter returned non-null for a fence; teardown cleanup ran while a rAF
  was pending.
- Liveness is thin. G-L-1 (converges after quiet) is an `Always` at a fixed
  settle, which cannot say "eventually"; G-L-4 (grammar loads, then a notified
  re-style) and G-L-5 (teardown cancels the frame) have no `Sometimes` or
  `Unreachable`.
- Under Antithesis the topology says browser Hegel results arrive as TAP
  failures, not SDK assertions, so none of the types above is observable by the
  platform for the 30 browser properties. A SUT-side assertion layer is
  therefore the only route to `Reachable`/`Sometimes` signals.

Suggested action: add a "coverage guards" group of `Sometimes`/`Reachable`
entries per the list above, and promote the five "missing" SUT-side
suggestions into the catalog as `Unreachable`/`AlwaysOrUnreachable` entries.

## 5. Component balance

Approximate property counts (a property counts once under its main component):

| Component | Properties | Note |
|---|---|---|
| tokenizer | 3 + token-tied Node (render-total, incremental x2) | Gaps 1, 2 |
| live-preview / render | ~7 | Dense |
| patch / selection / serialize | ~4 | dom-matches carries most of the risk; selection.ts has no direct property (Gap 3) |
| history | 4 | Good |
| index.ts write paths and form | ~15 | Densest, fits the evidence |
| script-edit | 1 | Rank 4 area with one property (+ reentrant) |
| composition | 2 | |
| lifecycle and multi-host | 6 | |
| prism | 4 | Over-invested for rank 15; two have no counterexample and `restore-nbsp-terminates` is unreachable via stock Prism |
| SSR | 3 | Appropriate |

Over-investment candidates (no counterexample, low rank): `dist-cjs-esm-render-equivalence`
(no target), `escape-html-lossless` (pure, trivial), `selection-range-clamping-parity`
(no target), `full-render-scales-on-hostile-large-input` (no target),
`restore-nbsp-terminates`. All P1/P2 and cheap in Node; recommend keeping but
deprioritizing, not removing.

Topology tension: 20 of 50 properties are Node-only, and the topology file says
Node suites "gain little from Antithesis and are better run in CI". The
Antithesis-relevant portfolio is therefore the 30 browser properties plus the
Bombadil spec. The catalog has no entry describing what the Bombadil action set
should explore (undo, attribute writes, page listeners are missing from its
action set per section 5.5 of the SUT analysis). Firefox and WebKit are not
exercised at all; composition (C1) and `Intl.Segmenter` fallback (C12) are
engine-dependent.

## 6. Cross-cutting and lifecycle patterns

- Maxlength x composition x undo: C2 is one property, the rest are open
  questions (Gap 10).
- Highlighter x teardown x re-style: covered (3 properties).
- Highlighter x incremental render x edits: chain test is deterministic
  highlighter only; the throwing and non-conforming cases are in separate
  properties, so the combination (a notification landing mid-chain with a
  stale `rendered`) is only in `restyle-never-changes-value`.
- Form restore x `valueAtFocus` x change: C20 covered.
- Operational/lifecycle: reinsert loses undo (followup 02) is a documented
  limit, so excluded; form-state restore from a `FormData` state is an open
  question in the catalog and untested.
- Configurable features: `minlength`/`maxlength` malformed values are in
  validity; `placeholder`, `spellcheck`, aria and CSS-driven `display:block`
  spans (ticket 05, documented) have no property.

## 7. Passes

- Every confirmed defect D1-D19 maps to at least one property; 17 of 19 map
  cleanly and D8, D16 are weak.
- Risk ranks 1, 2, 3, 5, 10, 11, 12, 14 have proportionate coverage.
- Safety coverage of the value chain is deep and well deduplicated; merge
  rationales are recorded.
- Priorities (9 P0) align with rank 1-3 and the evidence.

## 8. Uncertainties

- Whether `dom-matches-render-after-edits` generators reach `touchedSpan`
  under-report (C4); the evidence file for it was not read, only the catalog.
- Whether tapout's 60 s budget fits 30 browser properties at useful case
  counts (a catalog open question); coverage may shrink in practice.
- Gap 11 (readonly/disabled gating) and Gap 12 are inferred from AGENTS.md and
  code structure, not from a probe or a SUT-analysis finding.
- Property counts per component are approximate; assignment of a property to one
  component is a judgment.

## Second pass (gap-fill properties, 2026-12-15)

- CB2-F1. Implementation coverage inside Category 11 is uneven: the
  combined machine and `long-run-host-resources-bounded` are built and
  run, `long-run-history-retention-bounded` only in its Node half, and
  none of `workload-interleaving-anchors` or the four `sut-*` entries is
  built. The category meant to measure coverage has the least measured.
- CB2-F2. Run modes of the 20 gap-fill properties after this pass: 12
  CI-only and 8 Antithesis (one with a short CI leg, one with counts
  checked in CI). The gap-fill no longer adds a mixed CI + Antithesis
  mode, and every Antithesis entry is a Category 11 or fault-interleaving
  property.
- CB2-F3. The fault corpus is wider than the catalog's citations: 48 of
  the 76 reports in `faults/` are not cited by any catalog entry or
  evidence file (examples: `setup-aborts-when-first-render-throws.md`,
  `highlighter-watcher-kept-when-first-call-throws.md`,
  `reentrant-listener-execcommand-not-committed.md`). Several belong to
  gap-fill properties (setup throw, watcher faults); most belong to the
  first 50. Mapping them is outside this pass.
- CB2-F4. Regression guards among the gap-fill, each now backed by a
  Hegel pass: `aria-mirrors-and-empty-state-track-attributes` (100
  cases), the fence-rule half of `fence-close-rule-agrees-with-marked`
  (20,000), caret offsets (offsets-only variant) and the pure history
  bound (400). The rest of the gap-fill carries confirmed failures, so the
  balance is defect-heavy as for the first 50 (B3).
