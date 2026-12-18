---
sut_path: /Users/nick/code/markdown-area
commit: 6303358f0869e3139974917eac4d78fa5091076b
updated: 2026-12-15
external_references: []
---

# Property catalog: `<markdown-area>`

## Summary

`<markdown-area>` is a form-associated contenteditable custom element whose
value is its own `textContent` (ADR-019), re-styled on every edit from a pure
renderer (`renderPreview`, built on `marked`) through an incremental patcher.
That design puts value integrity, form state and undo history behind a
single chain: renderer -> patch -> `textContent` -> value -> form. Most of
the confirmed defects in `sut-analysis.md` section 6 (D1-D19) sit on that
chain.

The catalog holds 70 properties: 50 synthesized from seven discovery files
(11 attention focuses) and 20 added by the gap-fill pass (four files, one
per gap group, none merged into an existing property). Twenty discovery
entries were merged into 14 canonical properties where they tested the same
invariant on the same surface; the rest are unique finds kept as written.
Every property is meant to run first as a Hegel property test: 24 in Node
against the pure modules (`tokenizer`, `live-preview`, `history`, `prism`,
server render), 43 in Chromium against the element through the repo's Hegel
browser runner, and 3 that are SUT-side assertions read through the page
channel (Category 11). The assertion type is
the check's semantic commitment. Browser Hegel results reach Antithesis only
as a driver exit code, so the per-property **Driver** and **Run mode** rows
say how each check is executed and whether it is worth Antithesis time (see
Assumptions and `evaluation/synthesis.md`). No SDK assertions exist in
`src/` (`existing-assertions.md`), so SUT-side suggestions are marked
"missing".

Ten properties are P0: `combined-machine-consistent` (Category 11) and
nine others, namely the renderer and re-style value chain
(`render-text-preserved`, `render-readback-is-a-projection`,
`restyle-never-changes-value`, `dom-matches-render-after-edits`), form state
(`form-value-tracks-value-all-paths`,
`validity-recomputed-on-every-write-path`), undo
(`history-model-agreement-stateful`,
`undo-redo-restores-value-and-selection`) and markup safety
(`preview-markup-allowlist`). Priority is defect value (impact on the value
chain, form state and safety), not Antithesis value; the run mode carries
the second. Forty of the first 50 target at least one confirmed defect or
code-reading candidate, so many are expected to fail on first run; that is
the point of writing them. The gap-fill properties add a few more
(`container-child-token-on-its-own-line`, `foreign-dom-write-converges-or-resyncs`,
`failed-setup-leaves-no-document-listeners`,
`composition-one-undo-step-per-commit` and others carry probe-confirmed
failures; `aria-mirrors-and-empty-state-track-attributes` is a regression
guard that passed its probe and its Hegel run, and the tokenizer fence
pair passes on the fence rule itself but fails on indented code and on
container-prefix and out-of-range positions). The fault reports in
`faults/` are primary evidence for which properties fail today.

## Overview

Driver: `H-node` = Hegel in Node; `H-browser` = Hegel in Chromium (through
tapout); `+Bombadil` = also has a page-invariant
formulation for the Bombadil harness; `+SUT` = has a suggested SUT-side
assertion (Node SDK, or a page-global violation list in the browser). Run
mode: `CI-only` = deterministic per input, run in CI at high case counts;
`Antithesis` = failure depends on interleavings or long sequences, worth
Antithesis time (through the combined machine or Bombadil); `CI + Bombadil` =
Hegel in CI, the Bombadil formulation runs under Antithesis.

| Slug | Category | Type | Assertion | Priority | Driver | Run mode | Targets |
|---|---|---|---|---|---|---|---|
| render-text-preserved | Renderer text fidelity | Safety | Always | P0 | H-node +Bombadil | CI-only | D1, D2 |
| render-readback-is-a-projection | Renderer text fidelity | Safety | Always | P0 | H-node +Bombadil | CI-only | D1, D2 |
| incremental-chain-equals-full | Renderer text fidelity | Safety | Always | P1 | H-node | CI-only | -- (C13 closed for marked 18.3.0) |
| ssr-markup-matches-client | Renderer text fidelity | Safety | Always | P1 | H-node | CI-only | D1, D2, D15 |
| dist-cjs-esm-render-equivalence | Renderer text fidelity | Safety | Always | P2 | H-node | CI-only | new (`./min/*` require target missing) |
| token-ranges-bounded-and-flat | Tokenizer offsets | Safety | Always | P1 | H-node | CI-only | D3 |
| blocks-tile-value | Tokenizer offsets | Safety | Always | P1 | H-node | CI-only | C14 |
| trailing-whitespace-keeps-block-tokens | Tokenizer offsets | Safety | Always | P1 | H-node +SUT | CI-only | C14 (probe-confirmed) |
| fence-close-rule-agrees-with-marked | Tokenizer offsets | Safety | Always | P2 | H-node | CI-only | G-TOK-6 (fence rule: regression guard), new (indented code drawn as markers, text range past the end) |
| in-fenced-code-agrees-with-marked | Tokenizer offsets | Safety | Always | P2 | H-node | CI-only | G-TOK-5, C19 (container-prefix boundary), new (out-of-range positions) |
| container-child-token-on-its-own-line | Tokenizer offsets | Safety | Always | P1 | H-node | CI-only | G-TOK-7, D1 class (nested quotes) |
| render-total-on-hostile-input | Robustness and resources | Safety | Always | P1 | H-node | CI-only | D4, D5 |
| full-render-scales-on-hostile-large-input | Robustness and resources | Safety | Always | P2 | H-node | CI-only | new (mixed-emphasis quadratic, in `marked`) |
| incremental-lex-cost-proportional-to-edit | Robustness and resources | Safety | Always | P2 | H-node | CI-only | -- |
| host-recovers-after-failed-restyle | Robustness and resources | Safety | Always | P1 | H-browser | Antithesis | D4, D5, new (undo cursor) |
| preview-markup-allowlist | Markup safety | Safety | Always | P0 | H-node | CI-only | -- |
| escape-html-lossless | Markup safety | Safety | Always | P2 | H-node | CI-only | -- |
| host-dom-only-spans-after-edits | Markup safety | Safety | Always | P1 | H-browser +Bombadil | CI + Bombadil | -- |
| prism-adapter-output-inert | Markup safety | Safety | Always | P1 | H-node +SUT | CI-only | -- |
| dom-matches-render-after-edits | Live DOM and re-style | Safety | Always | P0 | H-browser | Antithesis | D14, D16, C4 |
| restyle-never-changes-value | Live DOM and re-style | Safety | Always | P0 | H-browser +Bombadil +SUT | Antithesis | D1, D2 |
| equivalent-edit-paths-converge | Live DOM and re-style | Safety | Always | P1 | H-browser | CI-only | new (CRLF doubling, unwrapped native execCommand) |
| element-idempotent-value-and-reset | Live DOM and re-style | Safety | Always | P2 | H-browser | CI-only | -- |
| element-line-end-br-after-lifecycle | Live DOM and re-style | Safety | Always | P2 | H-browser +Bombadil | CI + Bombadil | -- |
| composition-defers-restyle-and-recovers | Live DOM and re-style | Safety | Always | P1 | H-browser | Antithesis | C2, C3 |
| composition-flag-never-stuck | Live DOM and re-style | Safety | Always (+ Sometimes anchor) | P2 | H-browser | Antithesis | C1, C21 |
| caret-offsets-and-direction-survive-restyle | Live DOM and re-style | Safety | Always | P2 | H-browser | CI-only | new (backward selection flips; reported boundary) |
| foreign-dom-write-converges-or-resyncs | Live DOM and re-style | Safety | Always | P1 | H-browser | Antithesis | C4, C10, new (final newline lost after a removed `<br>`) |
| composition-one-undo-step-per-commit | Live DOM and re-style | Safety | Always | P1 | H-browser | CI-only | C3, ticket 10 |
| history-model-agreement-stateful | Undo history | Safety | Always | P0 | H-node | CI-only | C21 |
| history-grouping-clock-window | Undo history | Safety | Always | P1 | H-node | CI-only | C12 |
| history-push-purity-noop-and-aliasing | Undo history | Safety | Always | P1 | H-node | CI-only | D6 |
| undo-redo-restores-value-and-selection | Undo history | Safety | Always | P0 | H-browser | Antithesis | C11, C18, D6 |
| native-undo-events-coalesce-per-task | Undo history | Safety | Always | P1 | H-browser | CI-only | ticket 09 |
| form-value-tracks-value-all-paths | Form and write paths | Safety | Always | P0 | H-browser +Bombadil | Antithesis | D10, D11, C10 |
| validity-recomputed-on-every-write-path | Form and write paths | Safety | Always | P0 | H-browser +Bombadil | Antithesis | D7 |
| programmatic-writes-fire-no-events-change-rule | Form and write paths | Safety | Always | P1 | H-browser +SUT | CI-only | D9, C20, new (script write after user edit) |
| form-reset-restore-default-semantics | Form and write paths | Safety | Always | P1 | H-browser | CI-only | C20 |
| maxlength-never-exceeded-no-split | Form and write paths | Safety | Always | P1 | H-browser +Bombadil | CI + Bombadil | C16, D17 |
| value-setter-coercion-and-normalization | Form and write paths | Safety | Always | P1 | H-browser | CI-only | D13, D14 |
| reentrant-page-input-listener-edits | Form and write paths | Safety | Always | P1 | H-browser | Antithesis | D11 |
| selection-range-clamping-parity | Selection and commands | Safety | Always | P2 | H-browser | CI-only | -- |
| set-range-text-textarea-parity | Selection and commands | Safety | Always | P1 | H-browser | CI-only | D8, D12 |
| formatting-shortcut-toggle-involution | Selection and commands | Safety | Always | P1 | H-browser | CI-only | D17 |
| format-shortcut-yields-recognized-token | Selection and commands | Safety | Always | P2 | H-browser | CI-only | C14 |
| list-enter-continuation-matches-marked | Selection and commands | Safety | Always | P1 | H-browser | CI-only | D18 |
| script-edit-routing-by-active-element | Selection and commands | Safety | Always | P1 | H-browser | CI-only | C8, C9 |
| script-command-throw-keeps-host-and-page-consistent | Selection and commands | Safety | Always | P2 | H-browser | CI-only | C9, new (lost commit; also from the SUT's own render throw on a CRLF insert) |
| teardown-reinsert-microtask-race | Lifecycle and multi-host | Safety | Always | P1 | H-browser +SUT | Antithesis | C6, C7, D19 |
| element-reinsert-state-equals-fresh | Lifecycle and multi-host | Safety | Always | P1 | H-browser | Antithesis | C5 |
| element-readonly-disabled-toggle-state-model | Lifecycle and multi-host | Safety | Always | P2 | H-browser +Bombadil | CI + Bombadil | C5 |
| element-early-props-match-textarea | Lifecycle and multi-host | Safety | Always | P1 | H-browser | CI-only | D13, D15 |
| ssr-hydration-value-roundtrip | Lifecycle and multi-host | Safety | Always | P1 | H-browser | CI-only | D15, D1 |
| two-hosts-state-isolation | Lifecycle and multi-host | Safety | Always | P1 | H-browser | Antithesis | D12 |
| failed-setup-leaves-no-document-listeners | Lifecycle and multi-host | Safety | Always | P2 | H-browser | CI-only | C7, D4, new (leaked listeners; dead listeners hijack a re-inserted host) |
| readonly-disabled-block-history-commands | Lifecycle and multi-host | Safety | Always | P3 | H-browser | CI-only | new (speculative) |
| aria-mirrors-and-empty-state-track-attributes | Lifecycle and multi-host | Safety | Always | P3 | H-browser | CI-only | G-E-9 (regression guard) |
| adopted-host-keeps-working-across-documents | Lifecycle and multi-host | Safety | Always | P3 | H-browser | CI-only | new (render writes skipped after adoption; per-realm `execCommand` wrapper) |
| highlighter-watcher-unsubscribe-during-notify | Highlighter and Prism | Safety | Always | P1 | H-node | CI-only | D19 |
| highlighter-seam-multi-host | Highlighter and Prism | Safety | Always | P2 | H-browser | Antithesis | D19, C6 |
| prism-load-failure-recovery | Highlighter and Prism | Safety | Always | P2 | H-node | CI-only | C17, new (inherited names) |
| restore-nbsp-terminates | Highlighter and Prism | Safety | Always | P2 | H-node | CI-only | C15 |
| combined-machine-consistent | Antithesis harness and anchors | Safety | Always | P0 | H-browser +Bombadil | Antithesis (short CI leg) | AF-F4 (crossing interleavings) |
| long-run-history-retention-bounded | Antithesis harness and anchors | Safety | Always | P2 | H-browser | Antithesis | C21, C3 |
| long-run-host-resources-bounded | Antithesis harness and anchors | Safety | Always | P2 | H-browser | Antithesis | C1, C21, new (empty Text nodes survive) |
| workload-interleaving-anchors | Antithesis harness and anchors | Reachability | Sometimes | P1 | H-browser (run-level counts) | Antithesis (counts checked in CI) | AF-F3, CB-4 |
| sut-path-reachability-anchors | Antithesis harness and anchors | Reachability | Reachable | P2 | +SUT | Antithesis | AF-F3 |
| sut-guard-assertions-node | Antithesis harness and anchors | Safety | Unreachable | P2 | H-node +SUT | CI-only | C14, C17 |
| sut-applypreview-writeback-always | Antithesis harness and anchors | Safety | Always | P1 | +SUT +Bombadil | Antithesis | D1, D2, D14, D16 |
| sut-page-unreachable-guards | Antithesis harness and anchors | Safety | Unreachable | P2 | +SUT +Bombadil | Antithesis | C6, D9, C20 |

Counts: 45 CI-only, 21 Antithesis, 4 CI + Bombadil, plus the other
properties with a Bombadil formulation. 68 Safety and 2 Reachability.
Priorities: P0 10, P1 34, P2 23, P3 3 (after the second evaluation pass,
`evaluation/synthesis.md`). Assertion types beyond
`Always`: the `Sometimes` anchor of `composition-flag-never-stuck`, the
`Sometimes` anchor set `workload-interleaving-anchors`, the `Reachable`
set `sut-path-reachability-anchors`, and the `Unreachable` guards
`sut-guard-assertions-node` and `sut-page-unreachable-guards`. These close
the coverage-guard gap recorded in `evaluation/synthesis.md`.

## Synthesis notes

Merged (canonical slug <- absorbed discovery slugs; each merged evidence
file opens with the merge rationale and keeps every source section):

- `history-model-agreement-stateful` <- `history-undo-redo-roundtrip`,
  `undo-history-growth-bounded`.
- `history-grouping-clock-window` <- `history-clock-grouping-model` (its
  no-op and aliasing checks routed to
  `history-push-purity-noop-and-aliasing`).
- `undo-redo-restores-value-and-selection` <-
  `element-undo-redo-replay-roundtrip`, `selection-lag-undo-caret-restore`
  (element half; the pure half is `history-model-agreement-stateful`).
- `formatting-shortcut-toggle-involution` <- `element-format-toggle-involution`.
- `teardown-reinsert-microtask-race` <-
  `element-reinsert-cycles-no-duplicate-listeners`,
  `teardown-leaves-no-live-resources`.
- `ssr-markup-matches-client` <- `ssr-markup-text-matches-normalized-value`,
  `ssr-render-inert` (Node half).
- `ssr-hydration-value-roundtrip` <- `fallback-textarea-upgrade-parity`,
  plus the browser hydrate halves of `ssr-markup-matches-client` and
  `ssr-render-inert`.
- `form-value-tracks-value-all-paths` <-
  `formdata-tracks-value-name-disabled`,
  `form-state-synchronous-before-restyle`.
- `dom-matches-render-after-edits` <-
  `restyle-converges-after-interleaved-edits`,
  `malformed-highlighter-output-preserves-value`.
- `restyle-never-changes-value` <- `highlighter-notify-during-pending-edits`.
- `prism-adapter-output-inert` <- `prism-adapter-preserves-text`.
- `render-total-on-hostile-input` <- `pure-api-totality-and-highlighter-seam`
  (its unsubscribe check routed to
  `highlighter-watcher-unsubscribe-during-notify`).
- `two-hosts-state-isolation` <- `multi-host-selection-and-focus-isolation`.
- `list-enter-continuation-matches-marked` <- `enter-adds-exactly-one-list-item`.

Kept apart although listed as candidates: `render-readback-is-a-projection`
and `full-render-scales-on-hostile-large-input` stay separate from
`render-text-preserved` (different oracle: idempotence with no exclusions,
and work/size growth); `element-idempotent-value-and-reset` stays separate
from `form-reset-restore-default-semantics` (its oracle is node identity and
mutation records, ADR-022, not the reset value model);
`restore-nbsp-terminates` stays separate from `prism-adapter-output-inert`
(it needs a replaced `Prism.highlight` and an out-of-process watchdog);
`highlighter-seam-multi-host` stays separate from the Node watcher property
(browser, subscription counts per host); `composition-defers-restyle-and-recovers`
and `composition-flag-never-stuck` stay two properties: one checks that
nothing is written during a composition, the other that the host works
again after an abandoned one.

Conflicts resolved: formatting involution scope (wrap-first domain, D17
shapes as reported boundary cases); render totality domain (unconditional
`Always`, depth sweep reports the cliff, no documented cap exists); the
no-wait undo caret case (asserted with a task wait, no-wait variant
reported, because no test channel fires `beforeinput`); and `Always`
chosen over "safety and liveness" for DOM convergence at a fixed settle.
Each resolution is recorded in the merged evidence file.

Gap-fill (2026-12-15): 20 properties from `discovery/gapfill-*.md` were
added with no merge into an existing property. Near overlaps kept apart:
`composition-one-undo-step-per-commit` (undo grouping) from
`composition-defers-restyle-and-recovers` (no rewrite while composing) and
`composition-flag-never-stuck` (recovery); `long-run-host-resources-bounded`
(growth form of the C1 backlog) from `composition-flag-never-stuck` (the
functional form); `sut-applypreview-writeback-always` (in-page cause with the
caller named) from `restyle-never-changes-value` (observed value) and
`render-text-preserved` (pure renderer); `foreign-dom-write-converges-or-resyncs`
from `dom-matches-render-after-edits` (edits through the element's own paths);
`caret-offsets-and-direction-survive-restyle` from
`undo-redo-restores-value-and-selection` (caret after undo, not after a
re-style); `native-undo-events-coalesce-per-task` from
`undo-redo-restores-value-and-selection` (one event per task versus a burst);
`fence-close-rule-agrees-with-marked` and `in-fenced-code-agrees-with-marked`
from `list-enter-continuation-matches-marked` (element-level consumer). The
three SUT-side `Unreachable`/`Always` guards are companions of the focused
properties named in their entries, not replacements.

Evaluation refinements (2026-12-15, `evaluation/synthesis.md`): driver and
run mode per property; `composition-flag-never-stuck` restated as an
`Always` with a `Sometimes` anchor; work counters replace wall-clock ratios
in the scale properties; priorities changed for
`composition-defers-restyle-and-recovers` (P2 -> P1),
`script-edit-routing-by-active-element` (P2 -> P1) and
`escape-html-lossless` (P1 -> P2); open-question investigation results
folded into every property (see each evidence file's Investigation Log).

Second evaluation pass (2026-12-15, gap-fill properties only,
`evaluation/synthesis.md` "Second pass"): every gap-fill evidence file now
has a standard Investigation Log; open questions were investigated against
the code, README, ADRs, the deleted tickets 09 and 10, the repo's
Bombadil manual, the Antithesis SDK docs and the `faults/` corpus.
Changes: `caret-offsets-and-direction-survive-restyle` P1 -> P2 with
direction as a reported boundary variant; run mode CI-only for
`composition-one-undo-step-per-commit` (was CI + Antithesis) and
`adopted-host-keeps-working-across-documents` (was Antithesis); new
clauses in `fence-close-rule-agrees-with-marked` (indented code),
`in-fenced-code-agrees-with-marked` (out-of-range positions),
`container-child-token-on-its-own-line` (multi-line children) and
`failed-setup-leaves-no-document-listeners` (any throw point, re-insert);
`sut-guard-assertions-node` G1 restated as `at !== offset`; foreign-write
and setup-fault ops added to the combined machine's alphabet; the page
channel relays through the fallback API with declarations.

## Assumptions

- Assertion types are semantic commitments: `Always` is asserted on every
  generated case, `Sometimes` must become true in a run. Hegel has no
  `Sometimes` primitive, so a `Sometimes` anchor in a Hegel test is a
  run-level counter checked after the run; under Antithesis it maps to the
  SDK only where a channel exists (Node SDK, or Bombadil).
- Reporting: Node properties can use the Antithesis JS SDK but are CI-only
  by run mode. Browser Hegel failures reach Antithesis only as a non-zero
  driver exit. A SUT-side assertion in the page is a page-global violation
  list (`window.__violations`) read by a Bombadil `always`, or a
  `console.error` caught by Bombadil's `noConsoleErrors`; the JS SDK is not
  assumed to run in a page.
- Node tests run against an esbuild bundle with `--external:@hegeldev/hegel`.
  Browser tests run in Chromium through tapout with an explicit `-t`
  (`npm run test:hegel:browser`), with Hegel's wasm inlined.
  Browser case counts are 20-50 locally and higher only under a long run;
  sequence properties use `stateful.runAsync`; waits are a microtask or a
  task except where the frame is the subject
  (`dom-matches-render-after-edits`, `restyle-never-changes-value`,
  `host-recovers-after-failed-restyle`).
- Every browser property runs its case body inside a shared `withHost(attrs,
  fn)` harness that owns the unique id, `waitFor('#id')`, and a
  `try/finally` that removes hosts and restores `UndoHistory.groupTimeout`,
  `Date.now`, `HTMLElement.prototype.attachInternals`,
  `requestAnimationFrame`, listener wrappers and `useHighlighter(null)`, so
  a failing case cannot poison later cases or the shrink.
- Properties that use `renderPreview(model)` as a markup oracle compute a
  shared `preserved(v)` predicate (`text(renderPreview(v)) === v`) at every
  step, not only on the start value. On a gap value the markup comparison
  stops and the value, form and history checks continue; each entry into a
  gap value is counted and reported. Generators produce gap-free values by
  construction first; the unfiltered generator runs only in the reported
  boundary variant.
- Properties that need highlighter notifications share one test
  highlighter factory exposing `subscribe` and a `notify()` handle (a bare
  `{highlight}` object delivers no notification).
- Oracles exclude the documented limitations of `sut-analysis.md` 6c (for
  example reference links, `> > a\n> > b`, CRLF misalignment) unless the
  property is about them; such properties run a positive variant and a
  reported boundary variant.
- Values are LF-only unless a property says otherwise; CR/CRLF are
  generated where normalization is the subject.
- `userEdit` (the original `execCommand`) is the typing path; it fires no
  `beforeinput`, so tests wait a task after moving the caret.
- Defect ids D1-D19 (confirmed by probe) and C1-C22 (code reading) refer
  to `sut-analysis.md` section 6. "new" marks a probe-confirmed failure
  found during discovery or open-question investigation that has no id
  there.
- `src/` is unchanged from the discovery commit 1b71452 through the
  recorded HEAD 6303358 (`git status` shows no `src/` edits).
- Page-side assertions (Category 11) use the `window.__violations` and
  `window.__reached` channel; the Antithesis JS SDK is not assumed to run in
  a page (implementability F1). The Antithesis docs say browser JavaScript
  instrumentation is unsupported and the JS SDK is available on request;
  the driver relays through the fallback API (JSON lines in
  `$ANTITHESIS_OUTPUT_DIR/sdk.jsonl`), declaring every message at start.
- Only Chromium is exercised, with synthetic composition and keyboard
  events; Firefox, WebKit, real IMEs and mobile stay manual. This is
  recorded as a bias for the human in `evaluation/synthesis.md`.
- The run may target the demo page or a harness page (owner's answer,
  see `deployment-topology.md`). Working assumption: a purpose-built harness
  page (named, constrained hosts in forms,
  `renderPreview` on `window`) for Bombadil, and the Hegel bundle for
  everything else.

## Open Questions

- Is a renderer text gap meant to be a styling loss (fall back to escaped
  plain text in `applyPreview` and SSR) or an accepted value change, and
  if accepted, may repeated re-styles grow the value? The answer sets the
  domain of `render-text-preserved`, `render-readback-is-a-projection`,
  `restyle-never-changes-value`, `ssr-markup-matches-client`,
  `ssr-hydration-value-roundtrip` and `full-render-scales-on-hostile-large-input`,
  and the per-step `preserved(v)` filter of six browser properties.
  `(needs human input)`
- What does the Highlighter contract allow and promise: numeric entities
  (D16), markup other than classed spans (Prism's `markup` grammar emits a
  `title` attribute), a highlighter that throws (D5: contain it or treat it
  as a caller error), a watcher that throws, and a watcher called once
  after unsubscribe (D19)? `(needs human input)`
- What document size and nesting depth are supported: is a thrown render
  at depth (D4, cliff about 1.6k-2.9k) an accepted limit with a documented
  cap, and is `marked`'s quadratic cost on mixed emphasis delimiters
  accepted? Sets thresholds for `render-total-on-hostile-input` and the
  scale properties. `(needs human input)`
- Is `<textarea>` parity the intended contract for every write path not
  listed as a documented divergence: `name` attribute reactivity (D10),
  `setRangeText` history and `change` (D8, D9), non-string `value` (D13),
  NUL (D14), focus theft and selection readback on an unfocused host (D12),
  custom validity across re-insert, `reset()` on a detached host?
  `(needs human input)`
- Which page integrations are supported: hosts in page-owned shadow roots
  (C8), page `input` listeners that edit the host (D11), foreign writers of
  the host's children (extensions, translation, frameworks), and a
  controlled framework that sets `el.value` with an equal value during a
  composition? `(needs human input)`
- What is the intended IME behavior: which exits reset `composing` (C1),
  and is one undo step and one `input` per composition update (C3) intended?
  `(needs human input)`
- Who owns the single leading-newline drop, the server render or hydration
  (D15; ticket 01 pending)? `(needs human input)`
- Are the keyboard commands defined by their regex rules or by `marked`
  (list continuation, D18), and is formatting an involution on all inputs
  (D17)? `(needs human input)`
- Is an unbounded undo stack acceptable (C21), and is a `watchEdits`
  backlog linear in composition length? Sets the cap check of
  `long-run-history-retention-bounded` and the backlog check of
  `long-run-host-resources-bounded`. `(needs human input)`
- Will the owner accept test instrumentation in `src/` (an optional
  global hook per site, `globalThis.__markdownAreaReport?.(...)`, filling
  `window.__reached` and `window.__violations` only when a test installs
  it; a new `src/` module would be published, since the build compiles
  every `src/*.ts`)? Without it
  `sut-path-reachability-anchors`, `sut-guard-assertions-node`,
  `sut-applypreview-writeback-always` and `sut-page-unreachable-guards` do
  not exist and only the workload anchors remain. `(needs human input)`
- Which confirmed defects get a mask entry in the Antithesis leg of
  `combined-machine-consistent`, and are cross-document adoption, foreign
  writers of the host's children and selection direction supported
  (`adopted-host-keeps-working-across-documents`,
  `foreign-dom-write-converges-or-resyncs`,
  `caret-offsets-and-direction-survive-restyle`)? `(needs human input)`
- Is the plan Chromium-only by decision, given WebKit native undo
  reproduced a data-loss shape (one native undo emptied the field)?
  `(needs human input)`
- Does Chromium draw entropy from Antithesis? Not verifiable from this
  repo. (Bombadil can relate one state to the
  next with `now`/`next`, `docs/bombadil.md:610-638`, so "value unchanged
  with no input" is expressible there; a whole-run model is not.)

## Category 1: Renderer text fidelity (Node)

The pure renderer (`renderPreview`, `renderSegments`, `rerenderSegments`)
produces the span markup that `applyPreview` writes into the host, and
ADR-019 makes the host's `textContent` the value. Any text the renderer
drops, duplicates or reorders becomes the value on the next re-style and
the form submission, and the server render ships the same markup as the
first paint. These properties run in Node at high case counts and are the
cheapest place to find value corruption.

### render-text-preserved -- renderPreview text equals the value

| | |
|---|---|
| **Type** | Safety |
| **Property** | For every value outside the documented exclusions, the tag-stripped, entity-decoded text of `renderPreview(v)` and of the concatenated `renderSegments(v)` html equals `v` as given, for LF, CR and CRLF values alike (ADR-019, `renderPreview` JSDoc). |
| **Invariant** | `Always`: `decode(stripTags(renderPreview(v))) === v`. `Always` because every violation is silent value corruption once `applyPreview` writes the markup back. |
| **Antithesis Angle** | Adversarial text: line-structured container prefixes (`> > `, `1. `, `- [ ] `, indents, tabs) with inline atoms. Repetition through the element compounds a gap: each re-style applies the renderer again. |
| **Why It Matters** | D1: `> > a\n> > b` reads back `> > a\n> >> > b`. D2: `1. *\n` gains a newline. Both sit inside AGENTS.md's documented classes, but the loss class is wider: a tab after a nested `>` (`> > \ta`) loses text on one line, and a clipped child range can leave a lone surrogate. Flat generators miss D1; line-structured ones find it. |
| **Priority** | P0 |
| **Provenance** | Focus 1 |
| **Hegel test** | Node; line-structured markdown (prefix stack, inline atoms, NUL, NBSP, astral, lone surrogates) in LF, CR and CRLF forms, run unfiltered (reported) and filtered of 6c classes; independent HTML text extractor vs the input as given. |
| **Driver** | Hegel-node. Bombadil formulation (live half): on the harness page, `text(renderPreview(el.value)) === el.value` or the value is a known gap. |
| **Run mode** | CI-only. |

**Open Questions:**

- Which loss classes are accepted limits beyond AGENTS.md's three (the `> > \ta` tab class, a lone surrogate from a clipped range)? `(needs human input)`
- Should `applyPreview` and SSR `render` fall back to escaped plain text when the text differs? `(needs human input)`

### render-readback-is-a-projection -- Renderer loss is idempotent and keeps UTF-16 well-formed

| | |
|---|---|
| **Type** | Safety |
| **Property** | With `f(v)` the text of `renderPreview(v)`, `f(f(v)) === f(v)` and `f(v)` is well-formed UTF-16 whenever `v` is, for every value with no exclusions. |
| **Invariant** | `Always`: two checks, "render read-back is idempotent" and "render read-back keeps UTF-16 well-formed". `Always` because the element applies `f` on every re-style, so a single non-idempotent value means unbounded growth. |
| **Antithesis Angle** | Adversarial text; the danger is repetition, as frames and highlighter notifications apply `f` again. |
| **Why It Matters** | 60,000-value probe: 892 lossy, all longer than the input, 879 not idempotent; 4 well-formed inputs produced a lone high surrogate. Growth is unbounded: `> > a\n> > b` measures 11, 14, 20, 32, 56, 104, 200 characters over successive passes, and `[x]\n\n[x]: /u` roughly doubles per pass. |
| **Priority** | P0 |
| **Provenance** | Focus 11 |
| **Hegel test** | Node; `markdown` generator unfiltered plus appended reference definitions; text extractor, `f(f(v))` vs `f(v)`, `isWellFormed()`. |
| **Driver** | Hegel-node. Bombadil formulation: `el.value.isWellFormed()` after every action. |
| **Run mode** | CI-only. |

**Open Questions:**

- Does "does not preserve the text of every value" allow growth, or only a one-time change? `(needs human input)`
- Should well-formedness also be asserted on element write paths? `(partial: only limitEdit guards surrogate pairs (src/index.ts:1403-1418); every renderer output reaches the host through applyPreview unchecked; format and undo paths not probed in a browser)`

### incremental-chain-equals-full -- Chained incremental render equals the full render

| | |
|---|---|
| **Type** | Safety |
| **Property** | Carrying segments forward through a chain of 50-300 edits, `rerenderSegments` and `retokenizeBlocks` give exactly what `renderSegments` and `tokenizeBlocks` give for each value, with reused `head`/`tail` blocks being the old ones (ADR-024: the full render is the oracle). |
| **Invariant** | `Always`: deep equality of start, end, tokenStart, tokens and html at every step, plain and with a deterministic highlighter. `Always` because any mismatch is silent styling drift that can duplicate or drop text. |
| **Antithesis Angle** | The element chains cached segments across frames and undo jumps; a stale shifted tail feeding the next edit is the interleaving. Edits are biased to the full-lex triggers of `isNonLocal` (`]:`, `<a `, empty items); the `#word` plus setext trigger in AGENTS.md no longer exists (replaced by the `upToBlock` cut, 4fb7a13). |
| **Why It Matters** | Every boundary rule was added after a failure. About 500,000 chained steps found no chain-only drift, and `OPEN_A_TAG` matches `marked` 18.3.0's `startATag` (`<a\t`, `<a\n` do not set `inLink`; C13 closed for this version). The rules bite only when triggers appear at fragment level: `]:` and `<a ` are killed at about 0.08% and 0.016% of steps, so the test needs 1M+ steps. |
| **Priority** | P1 |
| **Provenance** | Focus 1 |
| **Hegel test** | Node; line-structured start value plus an edit script with trigger strings at fragment level (`]:`/`[x]`, `<a href=x>`, empty items), undo-style jumps to earlier values and CR values; differential vs full render; high case count (1M+ steps in a nightly run). |
| **Driver** | Hegel-node. |
| **Run mode** | CI-only (nightly at high step count). |

**Open Questions:**

- Can an edit be found that needs the `EMPTY_ITEM` rule? `(partial: not found in about 7.3M single edits and about 0.44M chained steps; the repo suite, including its empty-item regression case, passes with the rule removed, so the rule is redundant or needs a rare shape)`

### ssr-markup-matches-client -- Server render equals the client render, keeps the text and stays inert

| | |
|---|---|
| **Type** | Safety |
| **Property** | For every `children` string, `MarkdownArea.render({}, {children: v})` in Node returns `<markdown-area ...attrs>inner</markdown-area>` whose inner markup equals `renderPreview(normalizeAndTrim(v))`, whose decoded text equals `normalizeAndTrim(v)` and whose tags pass the preview allowlist, without throwing. |
| **Invariant** | `Always`: differential, text and allowlist checks on the inner markup (host tag stripped with the regex from `test/ssr.ts`) for every generated value. `Always` because the server markup is the first paint and the source of the hydrated value. |
| **Antithesis Angle** | Hostile defaults through `children` (stored user content), leading newline runs, CR/CRLF, HTML-significant text. |
| **Why It Matters** | SSR inherits every renderer gap (the server text of `> > a\n> > b` duplicates) and is the most exposed injection point for stored content. Code reading: `children: '\n\n# T'` renders `'\n# T'` and hydrates to `'# T'` (two leading-newline drops, `src/index.ts:39` and `:1466`). Attributes come only from the `attrs` option and are entity-escaped. |
| **Priority** | P1 |
| **Provenance** | Focus 1, Focus 6, Focus 10 |
| **Hegel test** | Node bundle as in `test/ssr.ts`; line-structured values plus hostile atoms and leading `\n` runs; strip the host tag, then differential vs `renderPreview(normalizeAndTrim(v))`, text extractor, tag scanner; 6c classes in a reported boundary variant. |
| **Driver** | Hegel-node. |
| **Run mode** | CI-only. |

**Open Questions:**

- Should SSR fall back to escaped plain text when the text differs? `(needs human input)`
- Is the double leading-newline drop known and intended? `(needs human input)`

### dist-cjs-esm-render-equivalence -- Published builds agree with src and every export resolves

| | |
|---|---|
| **Type** | Safety |
| **Property** | After a fresh `npm run build`, every target in `package.json` `exports` resolves under both `import` and `require`, and `dist/index.js`, `dist/index.cjs` and the min build give identical `renderPreview`, `tokenize` and `MarkdownArea.render` output for every string, equal to the `src/` bundle. |
| **Invariant** | `Always`: each export target loads, and `esm(v) === cjs(v) === src(v)`. `Always` because a missing target or a differing build means consumers get a broken or different renderer depending on module system. |
| **Antithesis Angle** | None; a build and dependency-drift check (`marked` minor bump, stale `dist/`). |
| **Why It Matters** | The builds are unbundled (`marked` and `microtags` external; only `.min.js` is bundled), and `dist/*.cjs` `require` their ESM `.js` siblings (Node 22.12+, no `engines` field), so ESM and CJS differ only in entry files (0 of 20,000 differ). `./min/*` with `require` maps to `dist/*.min.cjs`, which is never built: `require('<pkg>/min/index')` throws MODULE_NOT_FOUND (verified). The working-tree `dist/` is stale (826 of 20,000 outputs differ from `src`), so the test must build first. |
| **Priority** | P2 |
| **Provenance** | Focus 10 |
| **Hegel test** | Node; run after `npm run build` (or build to a scratch dir) and skip with a clear message otherwise; resolve every `exports` target under `import` and `require`; load the bundles in one process; SSR text generator; differential. |
| **Driver** | Hegel-node. |
| **Run mode** | CI-only (never an Antithesis target). |

**Open Questions:**

- Is the `marked` range (`^18.3.0`, lockfile tracked) deliberate? `(needs human input)`

## Category 2: Tokenizer offsets and block discovery (Node)

`tokenize`, `tokenizeBlocks` and `retokenizeBlocks` reconstruct offsets from
`marked`'s `raw` strings by `indexOf` and container line maps. Their ranges
feed the renderer, the highlighter code slice, `inFencedCode` and patch
offsets. An out-of-range token or a silently skipped block corrupts or
unstyles text without failing loudly.

### token-ranges-bounded-and-flat -- Token ranges are in bounds, ordered and non-overlapping

| | |
|---|---|
| **Type** | Safety |
| **Property** | For every token of `tokenize(v)`, all marker and text ranges satisfy `0 <= start <= end <= len`, where `len` is the length of `v` with CRLF counted as one character, and the flattened markers, text and children are ordered and non-overlapping. |
| **Invariant** | `Always` in the positive variant: arithmetic checks on the token tree for every value outside three known classes (reference links with negative ranges; indented code and tab-indented lines reaching past the end; a tab after a nested `>`). A boundary variant runs the same checks on those classes and reports them. `Always` because consumers (highlighter slice, `inFencedCode`, patch) trust the ranges. |
| **Antithesis Angle** | Adversarial short text: 1-6 characters of marker punctuation, tabs after indentation, `[x]` link shapes. |
| **Why It Matters** | D3: `"*"` has a marker `{0,2}` on a 1-character value, `"#"` text `{2,1}`, `"    *"` text `{6,6}` on 5 characters. Only two reach-over cases are documented (a bare reference link's marker before its block, indented code taking the next newline). Token lists are identical for LF and CRLF forms. |
| **Priority** | P1 |
| **Provenance** | Focus 1 |
| **Hegel test** | Node; line-structured generator weighted to short marker strings, LF and CRLF; self-contained arithmetic oracle; positive variant excludes the three classes by construction, boundary variant reports them. |
| **Driver** | Hegel-node. |
| **Run mode** | CI-only. |

**Open Questions:**

- Is a range past the end, before the start or inverted allowed by contract? `(needs human input)`

### blocks-tile-value -- Block ranges tile the value exactly

| | |
|---|---|
| **Type** | Safety |
| **Property** | `tokenizeBlocks(v)` ranges start at 0, each ends where the next starts, the last ends at `v.length`, an empty value gives no blocks, `tokenize(v)` is their concatenation, and `renderSegments(v)` ranges tile the same way, in as-given offsets for LF, CR and CRLF values. |
| **Invariant** | `Always`: tiling and concatenation on every value. `Always` because `patchHost` diffs by block range, so tiling is its precondition. |
| **Antithesis Angle** | Adversarial text with CR/CRLF, whitespace-only and NBSP-only lines, blank runs, setext underlines, HTML blocks, lazy continuation. |
| **Why It Matters** | A silently skipped block (`indexOf(block.raw)` miss, C14) could break tiling and drop text. The miss is real but found only at the value end (a final list ending in one space or tab, 3,056 of 80,000 values; an HTML block followed by a whitespace-only final line), and tiling survives it; `trailing-whitespace-keeps-block-tokens` detects the skip. 30,000 mixed-ending values tiled with no CRLF split. |
| **Priority** | P1 |
| **Provenance** | Focus 1 |
| **Hegel test** | Node; line-structured values plus CR mixes; arithmetic tiling and `tokenize` vs block concatenation. |
| **Driver** | Hegel-node. |
| **Run mode** | CI-only. |

**Open Questions:**

- None.

### trailing-whitespace-keeps-block-tokens -- Trailing whitespace at the end does not unstyle a block

| | |
|---|---|
| **Type** | Safety |
| **Property** | Appending one space or tab to a non-blank last line, or appending a whitespace-only final line, leaves the multiset of `tokenize` token kinds (children included) unchanged, which requires every block `marked` emits to be located in the value. |
| **Invariant** | `Always`: `kinds(tokenize(v)) === kinds(tokenize(v + ws))` when the last line of `v` is non-blank and does not end in whitespace, for `ws` in {`' '`, `'\t'`, `'\n '`, `'\n\t'`}. `Always` because CommonMark gives trailing whitespace no meaning. A SUT-side `Unreachable` at `src/tokenizer.ts:82` ("lexed block not found in value") is the suggested companion (missing). |
| **Antithesis Angle** | Typing order in the element: every space typed in the last list item puts the value in the failing state until the next character, and a re-style frame runs in that window. |
| **Why It Matters** | Probe-confirms C14 with a common trigger: `marked` rewrites a final list's raw (`"- a "` -> `"- a\n"`), `indexOf` misses it, and the whole list loses its tokens (`'- **word** '` shows 0 spans in Chromium); `<!--c-->\n ` loses its comment token the same way. Only `list` and `html` blocks rewrite `raw` at end of input (marked 18.3.0), and the skip never happens mid-document (0 mismatches in 192,000 chained steps). The documented "empty `- ` item renders plain" limit is a symptom. |
| **Priority** | P1 |
| **Provenance** | Focus 11 |
| **Hegel test** | Node; `markdownLF` with a non-blank last line biased to list lines and HTML comments, plus one of the four `ws` shapes; sorted token kinds before and after, and `Lexer.lex` block count vs located blocks. |
| **Driver** | Hegel-node. SUT-assertion: the `Unreachable` at `src/tokenizer.ts:82` can use the Node SDK. |
| **Run mode** | CI-only. |

**Open Questions:**

- Is the documented empty `- ` item limit meant to cover any final trailing space? `(needs human input)`

### fence-close-rule-agrees-with-marked -- processCode reads a fence as closed exactly when marked does

| | |
|---|---|
| **Type** | Safety |
| **Property** | For every top-level fenced `code` token that `Lexer.lex(v, { gfm: true })` reports, `tokenize(v)` holds one `fenced-code` token with a close marker (two markers) exactly when `marked` closed the fence, and the value slice at its text range equals `marked`'s `code.text` after removing the opener's indent and trailing newlines. For every indented `code` token, every character of the block is inside the `md-fenced-code` span of `renderPreview(v)` and none is in an `md-marker` span (an indented block has no fences). |
| **Invariant** | `Always`. The closed oracle is independent of the SUT: re-lex `raw` (trailing newlines cut) plus `\nZZ`; the fence is closed iff `ZZ` is not in the first token's text. The text check is a boundary variant (see Open Questions). The indented-code clause maps each character of `renderPreview(v)` to its enclosing span classes. |
| **Antithesis Angle** | None for the tokenizer itself (deterministic per input). The highlighter and `inFencedCode` consume the same rule, so run it in CI at high case counts. |
| **Why It Matters** | AGENTS.md says `processCode` "must keep matching" `marked`'s closing rule; a line of code read as a closer ends the highlighted span early, and a closer read as code swallows the next block. G-TOK-6 had no differential. Probe: 20,000 values from 27 line shapes (fences of both characters, lengths 2-5, trailing spaces and tabs, `> x` info, backtick info strings, 1-4 space and tab indents, container lines) gave 0 closed-state mismatches and 0 token-count mismatches, and the Hegel fence-rule variants pass 20,000 cases, so that half is a regression guard. The indented-code clause fails: `processCode` gives indented code a fenced token's shape, so the first line (and a fence-like last line) is drawn as a marker (`"    a"`), and at the value end the text range runs past the end and drops the last character from the span (`"    a\n    a"`); see `faults/indented-code-lines-styled-as-fence-markers.md`. Visible in every value with indented code. |
| **Priority** | P2 |
| **Provenance** | Gap-fill: inFencedCode and fence-closing differential (G-TOK-6); indented-code clause added in the second evaluation pass |
| **Hegel test** | Node (`test/hegel/fences.ts`); 1-5 lines drawn from the line shapes above (`` ```a`b `` among them), optional trailing newline; skip values where `Lexer.lex` throws; compare closed state and token count for non-indented code tokens; the indented-code clause runs on the same values plus generated 4-space and tab-indented blocks. |
| **Driver** | Hegel-node. |
| **Run mode** | CI-only. |

**Open Questions:**

- The text range is not exactly `marked`'s `code.text`: an opener indented 1-3 spaces leaves the code lines' indent in the slice (`"   ```\n  a\n  ```"` gives `"  a"`, marked `"a"`), and an unclosed fence followed by a final newline keeps it (`"```\na\n    ```\n"` gives `"a\n    ```\n"`, marked `"a\n    ```"`). Both reach the highlighter. Is the indent half accepted (the final-newline half is documented in AGENTS.md)? `(needs human input)`

### in-fenced-code-agrees-with-marked -- inFencedCode equals marked's fenced code ranges, in containers too

| | |
|---|---|
| **Type** | Safety |
| **Property** | For a value `v` and a position `pos` that is not on a fence line, `inFencedCode(v, pos)` is true exactly when a fenced (non-indented) `code` token of `Lexer.lex(v)` covers the line of `pos`: at the top level by character range (an unclosed fence runs to the end of the value), inside a blockquote or list item by line range. A value that already holds U+E000 and the following private-use characters gets a probe that is not in the value. |
| **Invariant** | `Always`. The oracle lexes the value without a probe, so a probe that changes parsing is a defect, not a convention. A position below 0 or above `v.length` is in no fenced block. Boundary variant: positions inside a container prefix of a fenced line (column 0 of a quoted line, columns inside a list item's continuation indent). |
| **Antithesis Angle** | None (pure and deterministic). The consumer is the list Enter handler, which calls it on every Enter; its element-level property is `list-enter-continuation-matches-marked`. |
| **Why It Matters** | G-TOK-5/C19: AGENTS.md tells maintainers not to go back to hand matching because `inFencedCode` follows `marked`. Probes: 21,028 top-level (value, position) pairs and 17,069 container line ends agree with the oracle; a value holding U+E000 gets a different probe (C19 is not reproduced in the working tree). Fence-line positions follow "true from the end of the opening fence run to the end of the closing line" (8,000 Hegel cases). Gaps: the probe character in a container prefix makes the line leave the container, so `"> ```\n> a"` at 6 and `"- ```\n  a"` at 6 and 7 return false while the line is inside the fence (`faults/in-fenced-code-false-at-column-zero-of-quoted-line.md`); and `pos` is not range-checked, so `inFencedCode("```", 4)` is true (`faults/in-fenced-code-out-of-range-position.md`). |
| **Priority** | P2 |
| **Provenance** | Gap-fill: inFencedCode and fence-closing differential (G-TOK-5, C19); out-of-range clause added in the second evaluation pass |
| **Hegel test** | Node (`test/hegel/fences.ts`); lines from fence openers and closers of both characters and lengths 3-5, `    ` and `\t` indented fence-like lines, `- `, `1. `, `> `, `> > ` and two-space continuation prefixes, plain text, blank lines; positions at line ends and after the prefix are the positive variant, positions inside a container prefix the boundary variant (reported, fails today); out-of-range positions; one fixed case with U+E000 in the value; a fence-line sweep that skips positions inside an opening run longer than three. |
| **Driver** | Hegel-node. |
| **Run mode** | CI-only. |

**Open Questions:**

- Is a position inside a container prefix of a fenced line in scope (column 0 of a quoted line, the continuation indent of a list item)? The Enter handler's list-marker regex needs text before the caret, so the live effect is small. `(needs human input)`
- Positions inside an opening fence run longer than three are decided by the probe (it splits the run into a fence and an info string). Does the JSDoc's "counts once its fence is complete" cover them? `(partial: every other fence-line position agrees with "true from the end of the opening fence run to the end of the closing line")`

### container-child-token-on-its-own-line -- Child tokens in blockquotes and list items sit on their source line

| | |
|---|---|
| **Type** | Safety |
| **Property** | For a value of two to four lines, each a container prefix (`> `, `>`, `>\t`, none for lazy continuation, `- `, `- [ ] `, `1. `, short and long continuation indents) plus a body drawn from a few formats that repeat the same text (`*a*`, `**a**`, `` `a` ``, `~~a~~`, `_a_`, `*a* *a*`, `a`), and for children that open on one line and close on the next, the tokenizer's inline child tokens (a) have pairwise distinct ranges, (b) number as many on each source line as `marked` reports for it, and (c) have a marker-to-marker slice equal to `marked`'s inline `raw` once the container prefix of each continuation line is removed. |
| **Invariant** | `Always` in the positive variant (single-level quotes, no list inside a quote). Boundary variant: nested quotes over two lines, which fails (D1 class). |
| **Antithesis Angle** | None for the mapping itself. The wrong range shows up in the element as D1 text growth, so the element-level properties (`dom-matches-render-after-edits`, `restyle-never-changes-value`) are where Antithesis time goes. |
| **Why It Matters** | G-TOK-7, commits 06231ac and 89bae94: a child mapped onto the first copy of repeated text keeps the text but styles the wrong line, which the text-preservation properties cannot see. Probes: 19,408 positive-variant values (3 line-prefix kinds, repeated bodies, tabs, lazy lines) gave 0 slice, duplicate or per-line count mismatches, so the `childStarts()` fix holds. Boundary: `"> > a\n> > *b*"` gives an emphasis whose range is `"> *"` (text `" "`) on the nested blockquote, the outer blockquote marker is `"> > a\n> "`, and `">> a\n>**a**"` gives `">**a*"`. 256 of 30,000 values with nested quotes fail (`faults/nested-blockquote-child-ranges-duplicate-text.md`). Lists inside quotes get no child tokens (documented), so `"> - a\n> _a_"` yields none. Multi-line children: 20,000 values with a child over a line break gave 0 mismatches under the prefix-stripped comparison. |
| **Priority** | P1 |
| **Provenance** | Gap-fill: container child-offset mapping (G-TOK-7) |
| **Hegel test** | Node; line-structured generator as above, `Lexer.lex` oracle walking `paragraph`, `text`, `blockquote`, `list`, `list_item` tokens and collecting `em`, `strong`, `del`, `codespan`; positive variant filters out nested `>` prefixes, quote-list prefixes and a first line indented four spaces or a tab (indented code, not a container); boundary variant keeps nested `>` and is reported, not asserted. |
| **Driver** | Hegel-node. |
| **Run mode** | CI-only. |

**Open Questions:**

- The nested quote case is the documented `> > a\n> > b` class; is the child range part of the same accepted limit? `(needs human input)`

## Category 3: Robustness and resource bounds

No code path in the element contains a render failure: `applyPreview` has no
try/catch, and the value setter, `commitInput`, undo/redo, reset and the rAF
all call it. These properties ask whether hostile or large input can throw,
hang or go superlinear, and whether the host recovers once a fault clears.

### render-total-on-hostile-input -- The pure render API is total and deterministic

| | |
|---|---|
| **Type** | Safety |
| **Property** | `tokenize`, `tokenizeBlocks`, `retokenizeBlocks`, `renderSegments` and `renderPreview` return normally for every string, are deterministic, do not mutate inputs, reproduce the no-highlighter output after `useHighlighter(null)`, and call an installed highlighter only for fenced code with an info string, passing its first word. |
| **Invariant** | `Always`: no exception, equal output on repeat, call log as specified. `Always` rather than `AlwaysOrUnreachable` because the entry points run on every edit. |
| **Antithesis Angle** | Hostile text is the fault: nesting depth up to 5000, unbalanced brackets, comment and HTML fragments, NUL, NBSP, CR. |
| **Why It Matters** | D4: `'>'.repeat(2000) + ' a'` overflows the stack in `marked`'s own blockquote/list recursion and in `renderRegionWithChildren` (`'> '` x4000 and `'1. '` x2700 also throw); in the element the throw escapes `value=`, `commitInput`, undo and the rAF. `marked` throws only as a stack overflow (0 throws in 40,000 hostile samples). D5: a throwing highlighter throws out of `renderPreview`. A server render of user content fails the request. |
| **Priority** | P1 |
| **Provenance** | Focus 3, Focus 4, Focus 5 |
| **Hegel test** | Node; depth knob 0..5000 over a prefix alphabet plus an inline atom, `marked`-hostile fragments, highlighter stubs (null, recording; throwing as a reported case); no-throw, determinism, baseline equality, call log; the depth sweep searches for the smallest throwing depth per shape (the cliff is stack-size dependent, about 1.6k-2.9k for `>` runs) and reports it. |
| **Driver** | Hegel-node. |
| **Run mode** | CI-only. |

**Open Questions:**

- Is a thrown render an accepted limit (document a depth cap) or a defect? `(needs human input)`
- Should a throwing highlighter be contained? `(needs human input)`

### full-render-scales-on-hostile-large-input -- Full render work and output stay near-linear

| | |
|---|---|
| **Type** | Safety |
| **Property** | `renderPreview` on doubling hostile inputs (repeated `*`, `[`, `<`, backticks, `> `, nested lists, one long line, mixed emphasis delimiters, up to 1 MB) does work that grows near-linearly per family and produces output at most C times the input length. |
| **Invariant** | `Always`: per family, the ratio of a deterministic work counter at `2n` to `n` stays below a per-family threshold, and output length <= 11x input. The counter is the number and scanned length of `RegExp.prototype.exec` and `String.prototype.indexOf` calls, wrapped in the test process. `Always` because one superlinear family freezes typing on every re-style. Wall-clock ratios are not the assertion. |
| **Antithesis Angle** | Input size and shape as the fault. Deterministic counters keep the check stable under variable CPU or virtual time. |
| **Why It Matters** | `marked`'s lexer is quadratic on one line of mixed emphasis (`*a_` repeated: 16 KB 2.6 s, 32 KB 10.6 s per render; `**a_`, `_a*` likewise); every other family is linear to 32 KB with output <= 11x. A 16 KB paste of that shape makes each keystroke's re-style take seconds. D1 growth multiplies the input on each re-style. |
| **Priority** | P2 |
| **Provenance** | Focus 5 |
| **Hegel test** | Node; families parameterized by n; wrapped `exec`/`indexOf` counters and output length; the mixed-emphasis family carries its own threshold or a reported exemption until the owner decides; each probe runs in a child process (or `vm.runInContext` with `timeout`) so a superlinear case cannot hang the run. Any millisecond check is a secondary CI note, never the assertion. Text growth is asserted by `render-readback-is-a-projection`. |
| **Driver** | Hegel-node. |
| **Run mode** | CI-only. |

**Open Questions:**

- What document size does the project consider supported? `(needs human input)`
- Is the quadratic `marked` behaviour on mixed emphasis delimiters an accepted limit? `(needs human input)`

### incremental-lex-cost-proportional-to-edit -- Incremental lex work does not grow with document size

| | |
|---|---|
| **Type** | Safety |
| **Property** | For a one-character edit in a document with no full-lex trigger, `retokenizeBlocks` lexes at most about 5 blocks plus the structural unit (list, quote, fence or HTML block) holding the edit, independent of document size, and agrees with the full lex. |
| **Invariant** | `Always`: `blocks.length - head - tail <= K + unitBlocks(edit)` (K about 5: 3 at the ends, 3-5 in the middle, measured for 100-20,000 paragraphs) and equality with `tokenizeBlocks(next)`. `Always` because a miss in the step-doubling logic makes typing quadratic. "`head === 0 && tail === 0` implies a trigger" is not asserted: it is false for single-block documents. |
| **Antithesis Angle** | Hostile structure sizes (10k-line list, quote, HTML block, 50k-line fence), edits at start, middle and end, the step-doubling edge. |
| **Why It Matters** | Followup 03 measured 88 ms at 500 KB. "Stays linear" means per edit, linear in document size; an edit that reaches the end costs 4x-12x a full lex. Triggers (`]:`, `<a `, empty item) force a full lex by design (one `]:` lexes all 40,001 blocks). |
| **Priority** | P2 |
| **Provenance** | Focus 5 |
| **Hegel test** | Node; documents of 10..20000 trigger-free blocks; single-character insert or delete chained through returned blocks; lexed-count bound (exact, from `head`/`tail`) and full-lex equality. No timing assertion. |
| **Driver** | Hegel-node. |
| **Run mode** | CI-only. |

**Open Questions:**

- None.

### host-recovers-after-failed-restyle -- The host stays consistent through a render fault and recovers after it

| | |
|---|---|
| **Type** | Safety |
| **Property** | After a re-style throws, the history cursor, value, form value and DOM agree with each other (no write path leaves one of them ahead), and once the fault is removed the next edit or highlighter swap re-styles so that the DOM equals `renderPreview(value)` within two frames. |
| **Invariant** | `Always`, checked after each step: after a throwing `applyPreview`, `textContent` equals the model, the form value equals the value, and the history cursor points at the entry whose value is the current value; after fault removal and settle, serialize equals render for values without highlighted blocks. |
| **Antithesis Angle** | Throw on the Nth `highlight` call, transient vs permanent, thrown from the rAF, `value=` and undo; a highlighter swap mid-sequence forces `restyleAll`. |
| **Why It Matters** | `applyPreview` has no containment (`index.ts:132-143`); D4, D5. `value=` is atomic (value, form value and DOM stay old) and typing commits form, validity, history and `input` before the frame, but undo and redo move the history cursor before the throw, so after the fault clears the next undo is swallowed (probed in Chromium). A lost frame does not self-heal; the next edit or a highlighter swap converges the DOM. |
| **Priority** | P1 |
| **Provenance** | Focus 3 |
| **Hegel test** | Browser; ops type, `value=`, undo, redo, `useHighlighter(throwing or ok or null)` via the shared notifying test highlighter, frame, with a call-count throw schedule; string model, history-cursor model and render oracle. The maxlength-trim path is code-read only; include it as an op. |
| **Driver** | Hegel-browser. |
| **Run mode** | Antithesis. |

**Open Questions:**

- Is a throwing highlighter a contract violation (ADR-021 trusts output text, silent on exceptions)? `(needs human input)`

## Category 4: Markup safety

The host writes the renderer's string as HTML (`template.innerHTML` in
`patchHost`), the server sends the same string, and the Prism adapter's
output is spliced in verbatim. These properties make "typed text never
becomes markup" checkable on every surface that writes HTML.

### preview-markup-allowlist -- Rendered preview contains only fixed span markup

| | |
|---|---|
| **Type** | Safety |
| **Property** | With no highlighter, `renderPreview`, `renderSegments` and `rerenderSegments` emit only `<span class="...">` open tags whose classes are in the exact set (the README styling table, `md-heading md-hN` for N 1-6, and the undocumented `md-unknown` fallback) and `</span>`, with no other element or attribute, for every value. |
| **Invariant** | `Always`: every `<` in the output begins an allowed span tag, every class is in the set, and no `href`, `src`, `on*` or other attribute appears. `Always` because a single miss is stored XSS. |
| **Antithesis Angle** | Hostile fragments (`<script>`, `<img onerror>`, quotes, entities, NUL, `javascript:` links) inside markdown structure and through incremental chains that reuse cached markup. |
| **Why It Matters** | Embedding pages render stored user text through this string. 20,000 samples showed only `span`, only `class` and classes inside the set; no generated test exists. Highlighter output is out of scope (owned by `prism-adapter-output-inert`). |
| **Priority** | P0 |
| **Provenance** | Focus 6 |
| **Hegel test** | Node; `markdown` fragments interleaved with hostile atoms, plus edit chains for `rerenderSegments`; tag scanner with the exact class set; `marked` throws counted as skips. |
| **Driver** | Hegel-node. |
| **Run mode** | CI-only. |

**Open Questions:**

- None.

### escape-html-lossless -- escapeHtml is a lossless, inert encoding

| | |
|---|---|
| **Type** | Safety |
| **Property** | For any string `s`, decoding `escapeHtml(s)` gives `s`, the output has no raw `<`, `>` or `"`, and every `&` starts one of the four entities it emits. |
| **Invariant** | `Always` on every evaluation. `Always` because it is a pure function and any failure corrupts the value or injects markup. |
| **Antithesis Angle** | Input variety only. It is a regression guard: `serializeNodes` and the renderer share the function (attribute values included, sufficient while attributes are double-quoted), so the patch comparison cannot see its bugs. |
| **Why It Matters** | ADR-019 value preservation and markup safety both rest on it. 50,000 random strings (lone surrogates, NUL, U+2028, NBSP, `'`) round-trip. |
| **Priority** | P2 |
| **Provenance** | Focus 6 |
| **Hegel test** | Node; arbitrary strings plus `&<>"'` runs, hostile atoms, lone surrogates; independent reference decoder and negative scan. |
| **Driver** | Hegel-node. |
| **Run mode** | CI-only. |

**Open Questions:**

- None.

### host-dom-only-spans-after-edits -- The live host never holds foreign elements or attributes

| | |
|---|---|
| **Type** | Safety |
| **Property** | With no highlighter installed, after any sequence of setter writes, script edits, undo/redo and incremental patches over hostile text, every element in the host is a `span` whose only attribute is a `class` starting `md-`, or the single line-end `br`. |
| **Invariant** | `Always`, checked after each op: element walk, and a `window.__xss` canary set by `onerror` payloads stays unset. `Always` because any foreign element is live injection. With a Prism highlighter the walk must also allow `span.token*` with an optional `title` (the `markup` grammar). |
| **Antithesis Angle** | Event ordering across the rAF re-style, MutationObserver `touched` ranges and history restore; every path writes through `applyPreview` and `patchHost`, which reparses markup. |
| **Why It Matters** | A path that writes a string other than the render is live injection in any page that embeds the editor. `restyleAll` drops the cache and repairs the whole host; a page-written foreign node persists until the next `applyPreview`, then is gone (foreign writes are a separate gap, not this property). |
| **Priority** | P1 |
| **Provenance** | Focus 6 |
| **Hegel test** | Browser; sequences of `value=`, `userEdit`, `execCommand`, undo, redo, frame over hostile atoms; element walk, canary, value vs string model. |
| **Driver** | Hegel-browser. Bombadil formulation: every element in the host is `span.md-*` or the line-end `<br>`, after every action. |
| **Run mode** | CI + Bombadil. |

**Open Questions:**

- None.

### prism-adapter-output-inert -- Prism adapter output is span-only, text-preserving and own-key only

| | |
|---|---|
| **Type** | Safety |
| **Property** | For any code string and fence language name (including `__proto__`, `constructor`, `toString`), the adapter returns `null` or HTML with only `<span class="token ...">` tags (an optional `title` attribute allowed) whose decoded text equals the code exactly (NBSP, CR and CRLF included), and never calls a loader for a name that is not an own key. |
| **Invariant** | `Always`: tag allowlist, text equality and loader-call set on every call. `Always` because the output is spliced verbatim: a text mismatch corrupts the value and a foreign tag injects. A loader call for a non-own name is a suggested SUT-side `Unreachable` (missing). |
| **Antithesis Angle** | Hostile code with NBSP runs and markup characters, prototype-property info strings, load success and failure orderings (highlight before load returns null). |
| **Why It Matters** | The adapter is the only shipped highlighter and the only testable one (ADR-021 makes custom highlighters a trust boundary); Prism's `util.encode` rewrites NBSP to a space and `restoreNbsp` must undo it (ADR-019). Text equality held in 32,000 highlights; Prism emits numeric entities only inside `title` values. The `markup` grammar is quadratic (60 KB of `"<a "` takes 8.5 s per call). |
| **Priority** | P1 |
| **Provenance** | Focus 1, Focus 6 |
| **Hegel test** | Node bundle with `prismjs` aliased; code from hostile and NBSP atoms, language from prototype names plus `javascript`, `css`, `markup`, unknown; counting loaders; tag scanner allowing `title`, independent decoder, loader-call set. |
| **Driver** | Hegel-node. SUT-assertion: the non-own loader `Unreachable` can use the Node SDK. |
| **Run mode** | CI-only. |

**Open Questions:**

- Can Prism hang or throw on some code string? `(partial: 8 bundled grammars fuzzed with 4000 hostile strings each, no throw or hang; the markup grammar is quadratic, 60 KB of "<a " takes 8.5 s per call; other grammars not tried)`

## Category 5: Live DOM and re-style (Browser)

In the element, `applyPreview` is the only writer of the host's children,
and `patchHost` writes only a dirty range computed from cached segments and
MutationObserver records (ADR-022, ADR-023). The value is `textContent`, so
this layer decides both what the user sees and what the form submits. These
properties check convergence, value stability across re-styles, path
independence, write minimality, the line-end `<br>` and composition safety.

### dom-matches-render-after-edits -- Host DOM converges to renderPreview(value) after interleaved edits

| | |
|---|---|
| **Type** | Safety |
| **Property** | After any interleaving of edits and awaits, once quiet, `el.value` equals an independent string model and, with no highlighter and a preserved value, `serializeNodes(contentNodes(el)) === renderPreview(model)`; with a contract-conforming adversarial highlighter, `el.value === model` still holds after every edit. |
| **Invariant** | `Always` at quiescence (double rAF). `Always` because a skipped or miscounted patch is never repaired: `rendered = next` is stored even when the write was skipped. The markup half is skipped on steps where `preserved(model)` is false; the value half never is. |
| **Antithesis Angle** | Edits landing between a queued rAF and its run; sync `applyPreview` paths (`value=`, undo, `setRangeText`) racing the frame; edits that leave markup equal; `touchedSpan` under-report (C4); entity-heavy highlighter output. |
| **Why It Matters** | D16: a highlighter emitting an astral numeric entity (`&#128512;`) deletes the `\n` after a fence on one keystroke (`textLength` miscount); BMP numeric and named entities are safe. D14: NUL is dropped and later offsets are one off. The maxlength branch without `scheduleRestyle` converges (it calls the same `applyPreview`). |
| **Priority** | P0 |
| **Provenance** | Focus 1, Focus 2, Focus 3 |
| **Hegel test** | Browser; edit scripts over line-structured values (block-aligned inserts and deletes, fence edits, Enter at span ends, multi-line paste) with 0-2 awaits between ops; a mandatory adversarial-highlighter arm that emits astral numeric entities; string model plus `renderPreview` oracle (no highlighter installed, children serialized without the line-end `<br>`) gated by the per-step `preserved(v)` predicate. |
| **Driver** | Hegel-browser. |
| **Run mode** | Antithesis. |

**Open Questions:**

- Does the Highlighter contract allow numeric entities? `(partial: README says "text content is exactly code, with every character escaped as needed" with no restriction on entity form, and probe shows an astral numeric entity corrupts the following newline; owner ruling not recorded)`
- Is the `touchedSpan` stale-sibling under-report (C4) reachable by user input? `(partial: not reproduced in 1650 random edit sequences, several per frame, half with maxlength; the mechanism needs both captured neighbours to leave the host and no such sequence was constructed)`

### restyle-never-changes-value -- A re-style never changes the value

| | |
|---|---|
| **Type** | Safety |
| **Property** | Across a re-style (the frame after an edit, or `restyleAll` from a highlighter install, swap or notification), `el.value` is unchanged, `FormData` equals `el.value`, no `input` event fires, history depth is unchanged and validity equals a recomputation, for every value, including notifications that land while an edit is pending. |
| **Invariant** | `Always` across each notification or frame. `Always` because each violation silently changes what autosave reads and what the form submits. Suggested SUT-side `Always` at the end of `applyPreview`, "applyPreview wrote back the value it rendered" (missing; in the page it is an entry in `window.__violations`). |
| **Antithesis Angle** | Highlighter notifications (Prism grammar settling, swaps) interleaved with typing frames, `value=` and removal; each notification re-renders every host, so growth needs no user action. |
| **Why It Matters** | Chromium: `'[x]\n\n[x]: /u'` grows on `value=` and doubles per notification; with `maxlength=30` the value reaches 147 characters while `tooLong` stays false and `FormData` keeps 21. SSR then hydrate on such a page arrives already grown and hydration grows it again (four copies of the definition; same for `> > a\n> > b`). |
| **Priority** | P0 |
| **Provenance** | Focus 2, Focus 11 |
| **Hegel test** | Browser; `markdown` plus forced gap-class members; ops `value=`, k notifications through the shared test highlighter factory (`subscribe` plus `notify()`, highlight returning null), script edits, optional `maxlength` and `required`; value, `FormData`, `input` counter, history depth, validity recomputation. A throwing highlighter is out of scope (owned by `host-recovers-after-failed-restyle`). |
| **Driver** | Hegel-browser. Bombadil formulation: after a quiet period the value equals the value after the last action (needs a temporal operator, unverified). SUT-assertion: the `applyPreview` write-back check. |
| **Run mode** | Antithesis. |

**Open Questions:**

- Is a renderer gap meant to be a styling loss or a value change (should `applyPreview` fall back to escaped plain text)? `(needs human input)`
- If a re-style can change the value, should it fire `input` and resync form value, validity and history? `(needs human input)`

### equivalent-edit-paths-converge -- Equivalent edit paths reach the same state

| | |
|---|---|
| **Type** | Safety |
| **Property** | From the same value, replacing `[i, j)` with `s` through a page's `execCommand('insertText')`, through `setRangeText(s, i, j)`, or by setting `value` to the result gives the same value, markup, `FormData`, validity and `:state(empty)`, and the three hosts answer an identical follow-up edit identically. |
| **Invariant** | `Always`: equality of the three snapshots after the edit and after the follow-up, with the value equal to `v.slice(0, i) + s + v.slice(j)` with `\r\n?` -> `\n`. `Always` because a path-dependent value is corruption that depends on how a page chose to write. A fourth path, the unwrapped native `execCommand` (what an extension's isolated world calls), is asserted on value and `FormData`, with its `input` count and undo steps reported. |
| **Antithesis Angle** | Order of the queued `selectionchange` and the script edit, the frame between edit and follow-up, and hidden per-host state (`lastHostText`, `lastSelection`, `rendered`) that only the follow-up exposes. |
| **Why It Matters** | Chromium: `execCommand('insertText', false, '\r\n')` doubles the newline whenever the value has styled content (`'# a'` plus `'\r\nb'` gives `'# a\n\nb'`; textarea `'# a\n- '` vs element `'# a\n\n- '`); ADR-025 claims execCommand edits match a textarea. An unwrapped native `execCommand('insertText', 'a\nb\nc')` gave the right value but 5 `input` events and a dead first undo step (ADR-025 claims one and one). |
| **Priority** | P1 |
| **Provenance** | Focus 11 |
| **Hegel test** | Browser; three named hosts per case plus an optional fourth driven by the native `execCommand` saved before setup; `v` from a gap-free `markdownLF` grammar (per-step `preserved(v)` instead of `tc.assume`), a range, `s` from an alphabet with `\r\n`, `\r`, `\n\n`, markers, emoji; snapshot equality and string model. |
| **Driver** | Hegel-browser. Contributes its "snapshot equality after a frame" check to the combined machine (gap in `evaluation/synthesis.md`). |
| **Run mode** | CI-only. |

**Open Questions:**

- Should the execCommand handler normalize `\r\n?` like `setRangeText` and the value setter? `(partial: ADR-025 states textarea parity and the textarea normalizes, the other two paths normalize, the handler does not; no document records the owner's intent for the handler)`
- Should undo be part of the follow-up comparison for `setRangeText` and `value=`? `(needs human input)`
- Is typing (`userEdit`) a fourth path that must converge on everything but history? `(partial: native typing gave the same value as the other three in 7 CR-free cases; markup, FormData and hidden state not compared)`

### element-idempotent-value-and-reset -- Re-applying the same value or reset writes nothing

| | |
|---|---|
| **Type** | Safety |
| **Property** | For preservation-safe values, `el.value = v` twice keeps the same child node objects and records no childList or characterData mutation the second time, `el.value = el.value` is the identity (leading `\n` excepted), a same-output re-style writes nothing, and `form.reset()` twice equals once. |
| **Invariant** | `Always`: node identity and zero mutation records on the second write, and equal state after one and two resets. `Always` because ADR-022 promises no unneeded writes, and a replaced node resets the caret and breaks IME. |
| **Antithesis Angle** | Page writes to `textContent` followed by a re-set of the same text, where the stale `rendered` cache must be widened by `touched` records. |
| **Why It Matters** | A needless node replacement moves the caret or breaks composition; a needed write that is skipped leaves broken nodes. Holds in Chromium: a second `value=`, a same-output notification and a second `reset()` made 0 element records; a page `textContent` write then `el.value = el.value` is repaired. |
| **Priority** | P2 |
| **Provenance** | Focus 9 |
| **Hegel test** | Browser; preservation-safe markdown without leading `\n`, CR or NUL; a test-owned MutationObserver with `takeRecords()`, node identity, fresh-element and textarea-twin comparison for reset. |
| **Driver** | Hegel-browser. |
| **Run mode** | CI-only. |

**Open Questions:**

- None.

### element-line-end-br-after-lifecycle -- Exactly one line-end br after every lifecycle step

| | |
|---|---|
| **Type** | Safety |
| **Property** | After every op (create, set value, insert, remove, re-insert, move between forms, reset, restore, toggles, undo/redo, typing) and a frame, the host's last child is one `<br>`, `innerBreaks(el)` is empty, the DOM serializes to `renderPreview(value)`, and `:state(empty)` holds iff the value is empty. |
| **Invariant** | `Always` after settle. `Always` because ADR-026 relies on the `<br>` for every value. Oracle boundary: the op alphabet never writes the host's children; a page write to the children of a host removed and re-inserted in the same task (old setup kept) is not repaired (2 `<br>`, DOM unequal to render) and belongs to the foreign-writes gap. |
| **Antithesis Angle** | Op ordering across lifecycle boundaries, including re-setup over previously rendered children with a null cache. |
| **Why It Matters** | A missing `<br>` makes Chromium double or drop a final Enter; a duplicate shows an extra line. Re-setup over rendered or foreign children leaves one `<br>`, and remove, re-insert, same-task re-insert, form moves, toggles, restore and reset all held in Chromium. Bombadil `lineEndBreak` is the partial existing check. |
| **Priority** | P2 |
| **Provenance** | Focus 8 |
| **Hegel test** | Browser; lifecycle op sequences with no child writes; `contentNodes` and `innerBreaks`, `:state(empty)` vs value, serialize vs render gated by `preserved(v)`. |
| **Driver** | Hegel-browser. Bombadil formulation: extend `lineEndBreak` with `:state(empty)` iff the value is empty. |
| **Run mode** | CI + Bombadil. |

**Open Questions:**

- None.

### composition-defers-restyle-and-recovers -- No element rewrite during an IME composition

| | |
|---|---|
| **Type** | Safety |
| **Property** | While a composition is active, the element writes no host children (no frame re-style, no maxlength rewrite, no caret restore); only the browser's own composition edits change the host. |
| **Invariant** | `Always`: a children-write recorder between `compositionstart` and `compositionend` sees no element write, and the rAF body never runs `applyPreview` while composing. `Always` because a single rewrite breaks input for CJK users. Recovery after an abandoned composition is `composition-flag-never-stuck`. A page `input` listener that echoes `el.value = el.value` (a controlled framework) is a reported sub-case until the owner decides whether an equal-value write during a composition must be a no-op. |
| **Antithesis Angle** | A frame queued just before `compositionstart` whose pending edit changes markup (a markup-neutral edit makes the frame a no-op); maxlength overshoot during composition; one commit per intermediate string; controlled echo on every `insertCompositionText`. |
| **Why It Matters** | On Android, keyboards compose every word (ticket 10), so this is the main typing path there, not an edge case. C2 confirmed in Chromium: a frame rewrite under composition when the queued edit changes markup, and a synchronous rewrite in the maxlength branch. C3 (one undo step and one `input` per update) is confirmed with a CDP-driven IME (4 undo presses for one composition) and is queued as its own gap. |
| **Priority** | P1 |
| **Provenance** | Focus 2 |
| **Hegel test** | Browser with synthetic composition events (they run the element's code paths but not the browser's own composition edits); ops type, compStart, compUpdate, compEnd, `maxlength`, frames, an optional echo listener; MutationObserver recorder that attributes writes. |
| **Driver** | Hegel-browser. |
| **Run mode** | Antithesis. |

**Open Questions:**

- Does each engine always deliver `compositionend` on cancel, blur or disable? `(partial: Chromium with a CDP-driven IME delivers it on blur, disable, readonly, hide and cancel but not on element removal; Firefox and WebKit not probed, no IME driver there)`
- Is one undo step and one `input` per composition update (C3) intended? `(needs human input)`

### composition-flag-never-stuck -- A lost compositionend does not freeze the host

| | |
|---|---|
| **Type** | Safety |
| **Property** | After a composition whose `compositionend` is dropped, once the host is blurred or disabled and two frames pass, re-styling, line-end restoration, list Enter and script edits work again. |
| **Invariant** | `Always`: after an abandonment op of kind blur or disable plus two frames, serialize equals render and the host ends in one `<br>`. `Always` because the check has a precondition and must hold each time it is met; as a `Sometimes` it would pass on the first recovered case and hide C1. Remove and re-insert is a negative control (a fresh setup closure resets `composing` by construction). Anchor: `Sometimes(abandonment op executed with compositionend dropped)`, reported under Antithesis or Bombadil; in Hegel it is a run-level count that must be non-zero. |
| **Antithesis Angle** | Dropped events: omit `compositionend`, reorder blur, disable and remove with composition events and frames. In real Chromium blur, disable and readonly deliver `compositionend`, so abandonment by those exits needs a dropped event; removal is the real exit and it self-heals. |
| **Why It Matters** | C1: `composing` has one reset (`index.ts:555`). With the end event dropped, blur, disable and readonly leave it stuck; only re-insert heals. While it is true there is no re-style, no line-end `<br>`, no list Enter, and observer records grow (C21). |
| **Priority** | P2 |
| **Provenance** | Focus 3 |
| **Hegel test** | Browser; synthetic `CompositionEvent`; ops compositionstart, edit, blur, disable/enable, remove/insert, an often-omitted compositionend, frames; per case, after each blur or disable abandonment and two frames, serialize equals render and the `<br>` is present; count abandonment cases and fail the run if none occurred. |
| **Driver** | Hegel-browser. |
| **Run mode** | Antithesis. |

**Open Questions:**

- Which exits should reset `composing`? `(needs human input)`
- Is `compositionend` delivered on cancel in Firefox and WebKit? `(partial: Chromium with a CDP-driven IME delivers it on blur, disable, readonly, hide and cancel, not on removal; Firefox and WebKit not probed)`

### caret-offsets-and-direction-survive-restyle -- Re-style keeps the selection, direction included

| | |
|---|---|
| **Type** | Safety |
| **Property** | A frame re-style, a `restyleAll` from a highlighter install or removal, and an `el.value = el.value` echo leave `selectionStart`, `selectionEnd` and the selection direction (anchor before or after focus) unchanged, for a collapsed, forward, backward, host-element and final-`<br>` selection, over LF, CRLF and NBSP values. |
| **Invariant** | `Always` after each re-style op: `(selectionStart, selectionEnd)` equals the pre-op pair. Boundary variant (reported, not asserted, until the owner decides): the anchor-before-focus order (via `Range.comparePoint` on the anchor and focus) equals the pre-op order. |
| **Antithesis Angle** | Highlighter notifications and frames land between a user's selection change and the next edit; a notified `restyleAll` is the only re-style the user did not cause, so the selection moves under them. |
| **Why It Matters** | Offsets were correct in every probe and in the Hegel offsets-only variant, so the asserted half is a regression guard for `saveCaret`/`restoreCaret` across every re-style path. `restoreCaret` builds a forward Range with `addRange`, so a backward selection flips on any re-style that rewrites its block (`faults/restyle-flips-backward-selection.md`): after a Prism grammar loads, Shift+Arrow grows the wrong end. The README lists `selectionDirection` and the `direction` argument as not supported, which is why direction is a boundary variant. |
| **Priority** | P2 (was P1; second evaluation pass) |
| **Provenance** | Gap-fill: gap 3 |
| **Hegel test** | Browser, `test/hegel/input.ts`: one variant with direction (fails today), one "(excluding direction)". |
| **Driver** | H-browser |
| **Run mode** | CI-only (deterministic per input) |

**Open Questions:**

- Is the direction of the browser's live selection part of the contract when the element re-styles? The README excludes the `selectionDirection` property and the `direction` argument, but the browser keeps a direction that Shift+Arrow uses. `(needs human input)`

### foreign-dom-write-converges-or-resyncs -- A write by a page script or extension is reconciled

| | |
|---|---|
| **Type** | Safety |
| **Property** | After a foreign write to the host's children (insert an element or Text node, set `data` of an inner Text node, remove a span, set `textContent`, including on a host removed and re-inserted in one task) and one frame, the host holds only spans, Text and one trailing `<br>`, and form value, validity and `:state(empty)` agree with `el.value` (the visible text). |
| **Invariant** | `Always` once a frame (two rAFs and a task) has passed with no further op: (1) no foreign element child, (2) last child is one `<br>`, (3) `FormData` equals `el.value`, (4) `required`/`minlength` validity equals the recomputation from `el.value`, (5) the next typed edit leaves `serializeNodes` equal to `renderPreview`. `Always`, not `Sometimes`: a stale state is unbounded, not delayed. |
| **Antithesis Angle** | Translation, spellcheck and framework patches arrive at arbitrary points between edits, frames and microtask teardown; the same-task re-insert keeps the old setup, so no setup runs to repair it. |
| **Why It Matters** | Probe: a `<b>` or `<font>` inserted into the host stays after the frame, and `el.value` reads `"a X**b** ..."` while `FormData` still holds the old text. `textContent = ''` on a `required` host leaves it valid with form value `"abc"`. Undo after the next edit drops the foreign text with no step of its own. `textContent = 'foo'` plus same-task re-insert leaves no `<br>`. Nothing schedules a re-style or a commit for a foreign write (`faults/foreign-dom-write-not-reconciled.md`). Clause (5) also fails: a write that removes the line-end `<br>` (`textContent = '\n'`) is not repaired before the next keystroke, and Chromium drops the final newline the user typed in front of (expected `"x\n"`, got `"x"`). The documented contract (value is the text, ADR-019) makes adoption the expected repair; the checks hold under adoption or revert. |
| **Priority** | P1 |
| **Provenance** | Gap-fill: gap 9 (C10, C4) |
| **Hegel test** | Browser, `test/hegel/robust.ts` (a foreign-write op plus a "next typed edit" variant). In the combined machine as the "foreign write" op (spec only; `test/hegel/machine.ts` lacks it). |
| **Driver** | H-browser |
| **Run mode** | Antithesis (op order with frames and teardown, through the combined machine's foreign-write op) |

**Open Questions:**

- Does the owner support foreign writes at all, or is the contract "the page sets `value`"? If unsupported, only clause (5) (no corruption on the next edit) stays, and it fails today. `(needs human input)`

### composition-one-undo-step-per-commit -- One composition is one undo step

| | |
|---|---|
| **Type** | Safety |
| **Property** | After a composition (start, any number of `insertCompositionText` updates, end), the number of undo presses needed to return to the pre-composition value is one, no history entry holds a partial composition string, and each `input` the browser sent is re-dispatched exactly once. |
| **Invariant** | `Always` after `compositionend` plus two frames: `history` has gained exactly one entry for the composition (or merged it with adjacent typing by the typing rule) and the intermediate strings are not reachable by undo; one re-dispatched `input` per browser `input`. `Always` because every composed word is affected. The oracle follows ticket 10's acceptance criteria. |
| **Antithesis Angle** | Composition length and update count; typing before and after a composition (grouping across it); committed candidate differing from the composed text (`teh` committed as `the`); `maxlength` overshoot mid-composition; cancel by blur. All are deterministic op sequences for Hegel; the interleavings with frames, notifications and teardown are the combined machine's composition ops. |
| **Why It Matters** | Android keyboards compose every word (ticket 10), so undo goes one letter at a time. Probe: five updates gave 5 `input` events and 5 undo steps (`brown`, `brow`, `bro`, `br`, `b`, empty); Hegel shrinks to a two-update composition (`faults/composition-updates-each-push-an-undo-step.md`). Textarea parity holds for the `input` count, which ticket 10 calls right, not for undo. |
| **Priority** | P1 |
| **Provenance** | Gap-fill: gap 7 (C3, ticket 10) |
| **Hegel test** | Browser (`test/hegel/input.ts`); synthetic `compositionstart`, text set plus `input` with `inputType: 'insertCompositionText'`, `compositionend`; ops: type, compose(word, updates), commit candidate, blur, frames; undo through `beforeinput historyUndo`; model: one step per composition. Where a driver exists, repeat with CDP `Input.imeSetComposition`. |
| **Driver** | Hegel-browser; CDP IME form is a Playwright Chromium script. |
| **Run mode** | CI-only (was CI + Antithesis; second evaluation pass). |

**Open Questions:**

- Is one undo step per committed composition intended, and should typing before it merge with it? `(partial: owner ticket 10 asks for one step per composed word, merged with adjacent typing by the typing rule; it was deleted unimplemented in 9d0b0d5)`

## Category 6: Undo history

`src/history.ts` is a pure stack with typing groups decided by a clock,
caret moves and graphemes; `src/index.ts` feeds it from every commit path
with the selection from before the edit. It is the densest historical fix
cluster (7b10522, 259246f, d799734, c700e86, c9654be). The Node properties
check the stack against a model; the browser property checks the
integration.

### history-model-agreement-stateful -- UndoHistory equals a reference stack model

| | |
|---|---|
| **Type** | Safety |
| **Property** | Under any sequence of push (typing or other, with or without `before`), undo, redo and clear, `UndoHistory` agrees with an array-and-cursor model: push truncates redo, the first typing push after construction, `clear`, `undo` or `redo` starts a new entry, undo returns the stored `before`, redo the post-edit caret, `undo^k redo^k` returns to the deep-copied pre-undo state, the ends return null, and undo steps never exceed `1 + pushes`. |
| **Invariant** | `Always` after every rule of a `hegel.stateful.run` machine, because every rule must leave the history consistent. |
| **Antithesis Angle** | None beyond op orderings; the clock is stubbed and always advanced past `groupTimeout`. The state machine explores orderings example tests do not (undo past the bottom, push after undo, clear mid-group). |
| **Why It Matters** | No model-based test exists (`test/history.ts` has about 11 examples); truncation, `before` overwrite and cursor bugs all have fix commits. Each entry stores the full value: 1000 edits on a 50 KB document retained about 50 MB. |
| **Priority** | P0 |
| **Provenance** | Focus 5, Focus 9 |
| **Hegel test** | Node; stateful rules push, undo, redo, clear, tick, with the clock advanced past `groupTimeout` so nothing groups; array model, deep-copy snapshot, step-count bound. |
| **Driver** | Hegel-node. |
| **Run mode** | CI-only. |

**Open Questions:**

- Is an unbounded undo stack acceptable (C21)? `(needs human input)`

### history-grouping-clock-window -- Typing groups only inside the idle window

| | |
|---|---|
| **Type** | Safety |
| **Property** | Two single-grapheme typing pushes at a stable caret group iff the previous op was typing, no whitespace or newline was inserted, the caret did not move, and `0 <= elapsed < groupTimeout`; the undo count to the bottom equals the grouping model under equal, boundary, large and backward clock steps. |
| **Invariant** | `Always` per push sequence: the undo-step count equals the model count. `Always` because grouping is deterministic given the clock. |
| **Antithesis Angle** | None beyond the table: the clock is a stubbed `Date.now` driven by a table of steps, so this is a deterministic check. A real clock fault would belong in the combined browser machine with an unstubbed clock, if Antithesis can step JS-visible time in Chromium (unverified). |
| **Why It Matters** | C12: a backward `Date.now()` step makes `elapsed` negative, which satisfies `elapsed < groupTimeout`; probe at T=500: dt=-1 and dt=-100000 give 1 undo step for 7 characters, dt=500 gives 7, bounded by word boundaries. `groupTimeout = 0` is an internal test seam that disables grouping only while the clock does not run backwards. ZWJ grouping depends on `Intl.Segmenter`. |
| **Priority** | P1 |
| **Provenance** | Focus 2, Focus 9 |
| **Hegel test** | Node; ops typeChar, typeSpace, typeEmoji (ZWJ included), replaceSelection, moveCaret, other, undo, redo with `advance(dt)` from negative, 0, below, at and above `T`, and huge, `T` in 0..600; independent grouping model; restore `Date.now` and `groupTimeout` in `finally`. |
| **Driver** | Hegel-node. |
| **Run mode** | CI-only. |

**Open Questions:**

- Is "clock stepped backwards groups forever" (C12) a defect? `(needs human input)`

### history-push-purity-noop-and-aliasing -- No-op pushes add no step and history never aliases caller objects

| | |
|---|---|
| **Type** | Safety |
| **Property** | Pushing an entry with the current value adds no undo step, and mutating objects passed to the constructor or `push`, or returned by `redo()` or `current()`, never changes later history observations. |
| **Invariant** | `Always` per op sequence, against a twin history fed `structuredClone`d arguments. `Always` because a dead Ctrl+Z step or a rewritten entry is wrong on every occurrence. The aliasing half is an internal-contract check: `UndoHistory` is not exported from the main entry and `index.ts` never mutates returned entries. |
| **Antithesis Angle** | None beyond op orderings; pure logic. |
| **Why It Matters** | D6: no-op pushes create steps, and this reaches users: typing identical text over a selection leaves a dead Ctrl+Z step and fires `input` (`applyListEdit` and `executeFormat` also push without a change check). The aliasing half (the constructor's `initial` gains a `before` field; mutating `redo()`'s result changes `current()`) has no user-visible effect through the element. |
| **Priority** | P1 |
| **Provenance** | Focus 2, Focus 9 |
| **Hegel test** | Node; push, undo, redo, clear with repeated values and caller-side mutation between ops; twin history on cloned arguments; count of distinct consecutive values. |
| **Driver** | Hegel-node. |
| **Run mode** | CI-only. |

**Open Questions:**

- Are no-op steps intentional? `(partial: reproduced at element level -- typing identical text over a selection leaves a dead Ctrl+Z step and fires input; no doc says it is intended; native textarea undo for the same edit not compared)`

### undo-redo-restores-value-and-selection -- Element undo and redo restore value and selection

| | |
|---|---|
| **Type** | Safety |
| **Property** | In the element, after random edits (typing, script insert, list Enter, B/I/U) interleaved with `value=` and `form.reset()`, undo restores the previous value and the selection held before the undone edit (the caret the browser held before it, clamped, even after `value=` or reset), redo restores the value and post-edit caret, `undo^k redo^k` returns to the last snapshot, an edit after undo truncates redo, `value=` and reset clear history, and each step fires one `input` and leaves the DOM equal to the render. |
| **Invariant** | `Always` after each undo or redo: `(value, selectionStart, selectionEnd)` equals the recorded snapshot. `Always` because a wrong caret or lost step is visible on every press. |
| **Antithesis Angle** | The await between a caret move and the next edit (none, microtask, task, rAF) against the queued `selectionchange`; paths that place a caret without `rememberSelection()` (C11). |
| **Why It Matters** | A wrong undo caret is the repeat regression (c9654be, d799734, c700e86, 7b10522); the undo path also skips validity (D7, owned elsewhere). C11 resolved: after `value=` or reset the undo caret is the pre-edit caret (19,19 in a long text), not 0,0. `before` is kept for the first edit of a group only. Real Ctrl+Shift+Z and Cmd+Shift+Z (key `'Z'`) do not redo in Chromium and no `beforeinput historyRedo` arrives (C18). |
| **Priority** | P0 |
| **Provenance** | Focus 1, Focus 2, Focus 9 |
| **Hegel test** | Browser; `groupTimeout = 0`; ops setSel, `userEdit`, `execCommand`, Enter in a list, Ctrl+B/I/U, `value=`, `form.reset()`, Ctrl+Z, Ctrl+Y (`Control+y`), with a task wait after caret moves; recorded snapshots. Reported sub-cases, not the main assertion: the no-wait variant; Ctrl+Shift+Z and Cmd+Shift+Z with key `'Z'` (C18); `setRangeText` before an undo (D8, pending the history question); no-op edits (B/I/U or Enter that leave the value unchanged, identical text over a selection) with "every undo step changes value or selection" (D6). |
| **Driver** | Hegel-browser. |
| **Run mode** | Antithesis. |

**Open Questions:**

- Is pushing a value equal to current a no-op or a step (D6)? `(partial: reproduced at element level -- typing identical text over a selection leaves a dead Ctrl+Z step; no doc says it is intended)`
- Is Ctrl+Shift+Z on Windows/Linux covered only by `beforeinput historyRedo` (C18)? `(partial: real Ctrl+Shift+Z and Cmd+Shift+Z keystrokes (key 'Z') do not redo in Playwright Chromium on macOS and no beforeinput historyRedo arrives; headed Windows/Linux Chrome not checked)`

### native-undo-events-coalesce-per-task -- N historyUndo events in one task undo one step

| | |
|---|---|
| **Type** | Safety |
| **Property** | `historyUndo` (and `historyRedo`) `beforeinput` events delivered in the same task undo (redo) exactly one step; the same number of events in separate tasks undo that many steps; a single event undoes one step and is cancelled. |
| **Invariant** | `Always`: after k events dispatched in one task the history cursor moved by min(1, steps available); after k events in k tasks it moved by min(k, steps). `Always` because WebKit's native undo delivers the repeats on every use. |
| **Antithesis Angle** | Number of events per task (1 to 9), task boundaries (microtask only versus a timer), interleaved typing, `value` resets (WebKit's own stack keeps overwritten edits), redo after a coalesced undo. |
| **Why It Matters** | Ticket 09: in Playwright WebKit one native undo (iOS shake and three-finger undo) fired 2 to 9 events and emptied the field. Probe in Chromium: three synthetic events in one task took `aa bb cc ` to an empty value (`index.ts:570-580` undoes once per event). A microtask is too short to coalesce (native dispatch checkpoints after each listener). Hegel (`test/hegel/input.ts`) shrinks to two events in one task (`faults/history-undo-events-not-coalesced-per-task.md`). |
| **Priority** | P1 |
| **Provenance** | Gap-fill: gap 8 (ticket 09) |
| **Hegel test** | Browser; ops: type group (wait above `groupTimeout`), dispatch k `historyUndo` events synchronously or across timers, `historyRedo`; pure model of the cursor with coalescing by task. A WebKit run of the same case is the native form. |
| **Driver** | Hegel-browser (synthetic); Playwright WebKit script for the native form. |
| **Run mode** | CI. |

**Open Questions:**

- What is the coalescing rule (same task, same frame, a time window)? `(partial: owner ticket 09 gives same-task coalescing as "one direction" with matching acceptance criteria; not decided)`

## Category 7: Form participation and write-path bookkeeping (Browser)

The element is form-associated: every write path (typing, script edits,
setters, `setRangeText`, undo, reset, restore, list and format edits) must
update form value, validity, `change` bookkeeping, history and the limit
check the way a `<textarea>` would. Each path updates a different subset
today (`sut-analysis.md` 5.5), which is where D7 to D11 live. A same-page
`<textarea>` twin is the main oracle.

### form-value-tracks-value-all-paths -- FormData equals the value after every write path

| | |
|---|---|
| **Type** | Safety |
| **Property** | After every op in a mixed sequence, read immediately and after a frame, `FormData.getAll(name)` is `[model]` for a named enabled host and `[]` for an unnamed or disabled one, where `model` is an independent string model that agrees with a textarea twin. |
| **Invariant** | `Always` after each op. `Always` because the form submits this value. The oracle is not `textContent`, which is the value by definition. |
| **Antithesis Angle** | Form state is synchronous while styling lags a frame; `name` attribute churn, fieldset disable, moves between forms, page `input` listeners that re-edit. |
| **Why It Matters** | D10: `setAttribute('name', ...)` on a host that was unnamed at its last sync leaves the field out of `FormData` until the next edit (the `name` property works). D11: `FormData` holds `a--` while the value is `a\u2014`. Bombadil `formValueInSync` is partial (demo only, compares with `textContent`). |
| **Priority** | P0 |
| **Provenance** | Focus 1, Focus 2, Focus 4 |
| **Hegel test** | Browser; weighted ops (typing, execCommand, `value=`, `setRangeText`, undo, redo, reset, Enter, format, name set and remove, disabled and fieldset toggles) with awaits none, microtask, rAF; string model with per-path normalization (setters normalize newlines and drop one leading newline, `setRangeText` and restore keep it, reset uses the default) keyed off one constant, since ticket 01 will make setters keep the leading newline; textarea twin in the same form. |
| **Driver** | Hegel-browser. Bombadil formulation: `FormData.getAll(name)` equals `[el.value]` for named enabled hosts and `[]` otherwise, extended to unnamed, disabled and renamed hosts on the harness page. |
| **Run mode** | Antithesis. |

**Open Questions:**

- Is the `name` attribute meant to be reactive? `(needs human input)`
- Is `setRangeText` meant to push history or clear it? `(partial: Chromium textarea clears its undo stack on setRangeText, so a twin is a valid undo oracle and the element diverges (D8); README says only "not added to the undo history")`

### validity-recomputed-on-every-write-path -- Validity always equals a recomputation

| | |
|---|---|
| **Type** | Safety |
| **Property** | After any op, `validity` equals `expected(value, required, minlength, maxlength, customError, disabled, readonly)` with priority customError, valueMissing, tooShort, tooLong, and `checkValidity()` is true for a disabled or readonly host. |
| **Invariant** | `Always` after every op, because a stale flag blocks or allows submit wrongly at any time. |
| **Antithesis Angle** | Undo/redo, `setRangeText`, reset, list Enter, formatting and attribute churn (including malformed `minlength` and `maxlength`) between edits. |
| **Why It Matters** | D7: a `required` host, type `x`, Ctrl+Z gives value `''` with `valueMissing` false and `checkValidity()` true (`applyHistoryEntry` skips `updateValidity`). `tooShort` on script-set values follows the README (no user-edit qualifier), unlike a textarea. |
| **Priority** | P0 |
| **Provenance** | Focus 4 |
| **Hegel test** | Browser; attribute ops (set, remove, malformed), `setCustomValidity`, value ops, `userEdit`, undo, redo, reset, disabled and readonly toggles; pure `expected(...)` plus a textarea twin for flags that do not diverge by design (twin excluded for `tooShort` after script writes); read `checkValidity()` and `validity.*`, never `reportValidity()`. |
| **Driver** | Hegel-browser. Bombadil formulation: `validity` equals the pure `expected(...)` from attributes and value after every action (D7 is reachable through Bombadil's Ctrl+Z on a `required` host). |
| **Run mode** | Antithesis. |

**Open Questions:**

- None.

### programmatic-writes-fire-no-events-change-rule -- Script writes fire no events and change follows the focus rule

| | |
|---|---|
| **Type** | Safety |
| **Property** | `value=`, `setRangeText` and `form.reset()` fire no `input` or `change`; `change` fires on blur iff a user edit happened since focus and the value differs from the value at focus; the host's event log equals a textarea twin's for the same op sequence. |
| **Invariant** | `Always`: `eventLog(host)` equals `eventLog(twin)` after each op sequence. `Always` because forms use `change` for dirty tracking and autosave. A SUT-side `Unreachable("change after script-only write")` is a suggested companion (missing; a page violation list entry). |
| **Antithesis Angle** | Interleavings of focus, blur, script writes, undo and restore. |
| **Why It Matters** | D9: `setRangeText` while focused, then blur, fires one `change` (textarea: none), contradicting README:292. New: a user edit, then script `value='other'`, then blur fires `change` on the textarea but not the element (the setter resets `valueAtFocus`). C20: restore while focused fires a spurious `change` on blur. |
| **Priority** | P1 |
| **Provenance** | Focus 4 |
| **Hegel test** | Browser; ops focus, blur, `value=`, `setRangeText`, reset, `userEdit`, undo; textarea twin event log (valid: Chromium's textarea rule is "user edit since focus and value differs"), plus the change rule for user steps; restore as a reported sub-case. |
| **Driver** | Hegel-browser. SUT-assertion: the script-only-write `change` check. |
| **Run mode** | CI-only. |

**Open Questions:**

- Should `restore` count as a script write for `valueAtFocus`? `(partial: restore while focused fires a spurious change on blur today (C20 confirmed by probe); README is silent and a textarea has no restore twin)`

### form-reset-restore-default-semantics -- Reset and restore return the documented value

| | |
|---|---|
| **Type** | Safety |
| **Property** | `form.reset()` on a connected host sets the value to `normalizeAndTrim(defaultValue)`, clears undo, and resyncs form value, validity, `:state(empty)` and the line-end `<br>`; form state restore sets exactly the saved string (a leading newline kept). |
| **Invariant** | `Always` after each reset or restore: the value equals the documented model, undo changes nothing, and form value and validity are in sync. `Always` because reset is the only way back to the author's default. |
| **Antithesis Angle** | Reset after edits, after `defaultValue` writes, after undo, while focused; reset while detached is a reported sub-case. |
| **Why It Matters** | A stale history can undo to pre-reset text; a wrong restore loses the user's draft after navigation. The saved state is always a string (the element only calls `setFormValue(string|null)`), so restore from a `FormData` state is unreachable. `defaultValue` not following a pristine value is a documented divergence (README:252). A detached host ignores `reset()` while a textarea resets (microtags clears form handlers on teardown). |
| **Priority** | P1 |
| **Provenance** | Focus 4 |
| **Hegel test** | Browser; default text, edits, `defaultValue` writes, reset; restore by calling `el.formStateRestoreCallback(s, 'restore')` directly (microtags defines it on the prototype); documented model, textarea twin for reset only (filtering the documented `defaultValue` divergence). |
| **Driver** | Hegel-browser. |
| **Run mode** | CI-only. |

**Open Questions:**

- Is `reset()` while the host is detached expected to update it? `(needs human input)`

### maxlength-never-exceeded-no-split -- User edits never exceed maxlength or split a surrogate pair

| | |
|---|---|
| **Type** | Safety |
| **Property** | After a user typing or `execCommand` edit, a list Enter or a B/I/U format on a host whose value did not start over the limit, `value.length <= maxlength`, the value has no lone surrogate the pre-edit value lacked, and for typing and `execCommand` edits the value equals a textarea twin given the same edit. |
| **Invariant** | `Always` after each enforced edit, because over-limit text breaks form constraints and a split pair submits invalid Unicode. `value=`, reset, restore, `setRangeText` and undo/redo are documented as unenforced and excluded (undo/redo also exempt when `maxlength` was lowered). |
| **Antithesis Angle** | `selectionchange` queued after a caret move, typing over a selection when nothing fits, list and format paths. Composition overshoot (C2) is owned by `composition-defers-restyle-and-recovers`. |
| **Why It Matters** | Enforcement map: `commitInput` cuts typing and `execCommand`, list Enter degrades marker -> bare newline -> swallowed, formats refuse a result over the limit. C16 was not reproduced in 450k+ cases against a verbatim copy of `limitEdit`, so this is a regression guard for that cut. D17: unwrap is refused over `maxlength`. Bombadil `maxlengthHolds` is the only existing check. |
| **Priority** | P1 |
| **Provenance** | Focus 1 |
| **Hegel test** | Browser; value up to 12 characters (ASCII, emoji, CJK), `maxlength` 0-10, a selection, an insert of 1-6 characters (astral, newline) via `userEdit` or `execCommand` after a task wait, list Enter and B/I/U ops, seeds at max and max-1 with a straddling pair; textarea twin for typing and `execCommand`, pure cut model for all. |
| **Driver** | Hegel-browser. Bombadil formulation: `maxlengthHolds` plus `el.value.isWellFormed()`, no twin. |
| **Run mode** | CI + Bombadil. |

**Open Questions:**

- Is a twin comparison valid for every edit shape? `(partial: twin matched in 10 hand-picked insert-over-selection and straddling-pair cases; paste, drop and composition not exercised; documented divergence for script-set over-long values)`

### value-setter-coercion-and-normalization -- value and defaultValue accept any input and normalize newlines

| | |
|---|---|
| **Type** | Safety |
| **Property** | `el.value = x` and `el.defaultValue = x` never throw for any JS value; afterwards the value equals `normalizeAndTrim` of the string coercion of `x`, with `null` as empty, and the pre-upgrade accessor and the post-setup setter agree. |
| **Invariant** | `Always`: no throw, and the value equals the model. `Always` because frameworks routinely assign numbers and null. |
| **Antithesis Angle** | Odd types (number, null, undefined, object, array), newline mixes, NUL, lone surrogates, before and after upgrade. |
| **Why It Matters** | D13: after setup `el.value = 5`, `null`, `undefined` or an object throws `TypeError` (textarea gives `'5'` and `''`); before setup the accessor gives `'null'` for `null` where a textarea gives `''`. D14: `'a\0b'` reads back `'ab'` (HTML parsing of the markup drops NUL; a textarea keeps it). The leading-newline drop is documented but ticket 01 will remove it from setters. |
| **Priority** | P1 |
| **Provenance** | Focus 4 |
| **Hegel test** | Browser (plus Node for `normalizeAndTrim` via `render`); a union of strings with CR, LF and NUL, numbers, null, undefined and small objects; textarea twin for coercion, documented model for the leading-newline drop keyed off one constant. |
| **Driver** | Hegel-browser. |
| **Run mode** | CI-only. |

**Open Questions:**

- Is throwing for non-strings accepted behavior? `(needs human input)`
- Should NUL be kept, stripped or rejected (D14)? `(needs human input)`

### reentrant-page-input-listener-edits -- Page input listeners that edit leave state consistent

| | |
|---|---|
| **Type** | Safety |
| **Property** | An edit made by a page `input` listener (`execCommand`, `value=`, `setRangeText`) leaves value, `FormData`, history and DOM consistent and equal to a textarea with the same listener, on every re-dispatch path. |
| **Invariant** | `Always` after each outer op: `FormData.get(name) === value`, the value equals the twin, and there is one undo step per user edit. |
| **Antithesis Angle** | A listener edit inside the re-dispatched `input` while `dispatching` is true, which takes the early return that skips folding and committing. |
| **Why It Matters** | D11: a listener turns `--` into an em dash (U+2014); the value becomes `'a\u2014'`, `FormData` stays `'a--'`, and undo goes to `'a-'`. It reproduces on every re-dispatch path: real typing, wrapped `execCommand`, Ctrl+Z, list Enter and Ctrl+B. Pages that autocorrect text hit it. |
| **Priority** | P1 |
| **Provenance** | Focus 2 |
| **Hegel test** | Browser; listener choices (none, `--` to U+2014 via execCommand, a `value=` transform, a controlled echo `el.value = el.value`, `setRangeText`, throw once) and outer ops (real typing or the wrapped `document.execCommand`, not `userEdit`, which makes Chromium refuse the nested call; undo, redo, Enter in a list, Ctrl+B) with awaits none or rAF; textarea twin with the same listener. |
| **Driver** | Hegel-browser. |
| **Run mode** | Antithesis. |

**Open Questions:**

- Is a page `input` listener that edits the host a supported use? `(partial: README and ADR-025 document page edits via execCommand as supported but say nothing about calling it inside an input listener; the failure reproduces on every re-dispatch path)`

## Category 8: Selection API and editing commands (Browser)

The element re-implements the textarea selection API on a contenteditable
host over the document-global selection, and adds keyboard commands (list
continuation, B/I/U/K) and a page-wide `execCommand` wrapper. Each must
agree with a textarea twin or with the project's own tokenizer.

### selection-range-clamping-parity -- The selection API clamps like a textarea

| | |
|---|---|
| **Type** | Safety |
| **Property** | On a focused host, after `setSelectionRange`, the `selectionStart`/`selectionEnd` setters and `select()`, the readback agrees with a textarea twin for in-range integers, NaN and fractions (truncated), and equals the documented clamp model (negatives to 0, `Infinity` and values >= 2^32 to the end, reversed swapped) where the element documents a divergence. |
| **Invariant** | `Always`: the readback equals the twin or `model(op, len)` after each op, because the clamp must hold on every call. |
| **Antithesis Angle** | Arbitrary numbers (NaN, +-Infinity, fractions, negatives, 2^32 wrap) and op orderings on one focused host. |
| **Why It Matters** | Code ported from a textarea passes computed offsets; a wrong clamp moves the caret or edits the wrong range. Clamping `Infinity` to the end is intentional and documented (3aa90fd, README:264). |
| **Priority** | P2 |
| **Provenance** | Focus 4 |
| **Hegel test** | Browser; value from a safe alphabet, length 0..30; ops with offsets from integers in `[-5, len+5]`, NaN, +-Infinity, 1.5, `2^32+1`; textarea twin for in-range, NaN and fractions, clamp model for negative, infinite and >= 2^32 offsets; the host stays focused. |
| **Driver** | Hegel-browser. |
| **Run mode** | CI-only. |

**Open Questions:**

- What does a never-focused host, or one whose selection another element took, report? `(needs human input)`

### set-range-text-textarea-parity -- setRangeText matches a textarea in all four modes

| | |
|---|---|
| **Type** | Safety |
| **Property** | For every replacement string, range and `selectMode` (`select`, `start`, `end`, `preserve`) accepted by the typed overloads, the value and selection after `setRangeText` equal a textarea twin's; `start > end` throws `IndexSizeError`; with no range, the host's own selection is used. |
| **Invariant** | `Always` after each call. |
| **Antithesis Angle** | Replacement text with CR, CRLF and surrogates; ranges beyond length; selections inside or straddling the range for `preserve`; the document selection held by another host. |
| **Why It Matters** | README sells it as textarea-equivalent, and the hand-written `preserve` arithmetic is the risk. D12: without offsets while the document selection is elsewhere it replaces at 0. D8: it is outside history while a Chromium textarea clears its undo stack on `setRangeText`. A half-specified range and a non-string replacement are outside the typed contract. |
| **Priority** | P1 |
| **Provenance** | Focus 4 |
| **Hegel test** | Browser; base value, selection, string replacement, optional full range (out of range, reversed), mode (including undefined and an invalid string), typed overloads only; textarea twin, gap values gated by `preserved(v)`, NUL excluded; a follow-up Ctrl+Z on both is a reported sub-case (D8). |
| **Driver** | Hegel-browser. |
| **Run mode** | CI-only. |

**Open Questions:**

- None.

### formatting-shortcut-toggle-involution -- A formatting wrap is undone by the same shortcut

| | |
|---|---|
| **Type** | Safety |
| **Property** | When Ctrl/Cmd+B, I or U wraps the selection, a second press restores the exact value and selection, one Ctrl+Z after the first press does the same, and each press is one history step and one `input` event. |
| **Invariant** | `Always` over wrap-first inputs (the first press grew the value by two markers). |
| **Antithesis Angle** | Selections adjacent to `*` runs, collapsed carets, `maxlength` near the limit (reported boundary sub-cases). |
| **Why It Matters** | AGENTS.md calls formatting symmetric; README and code define a toggle off whenever the same markers sit outside the selection, and no document claims an involution. D17: `***abc***` with Ctrl+I twice gives `*abc*`; `****` gives `''`; unwrap is refused over `maxlength`. |
| **Priority** | P1 |
| **Provenance** | Focus 4, Focus 9 |
| **Hegel test** | Browser; value over letters, `*`, `_` and newline, selection via `setSelectionRange` plus a task wait, key B, I or U; pure string model of the toggle rule; D17 shapes as reported boundary cases. |
| **Driver** | Hegel-browser. |
| **Run mode** | CI-only. |

**Open Questions:**

- Does "symmetric" mean an involution on all inputs? `(needs human input)`
- Should unwrap be allowed when the value is over `maxlength`? `(needs human input)`

### format-shortcut-yields-recognized-token -- A formatting wrap is the token it claims

| | |
|---|---|
| **Type** | Safety |
| **Property** | For a selection CommonMark can emphasize (non-empty, one line, word characters at both ends, no adjacent markers), a B/I/U wrap produces a value where `tokenize` reports a `strong`, `emphasis` or `underline-bold` token whose text range equals the new selection. |
| **Invariant** | `Always` after each wrap, because the shortcut's contract is that the selection becomes styled. |
| **Antithesis Angle** | A shortcut followed by typing a space, in the last list item, before the next frame. |
| **Why It Matters** | A Node model of `applyFormatting` failed 2,961 of 50,000 restricted cases, and an independent 20,000-case probe 1,245, all with a single trailing space after the wrap in a final list, so the root cause is C14 (`trailing-whitespace-keeps-block-tokens`). The user sees literal markers and an unstyled list. |
| **Priority** | P2 |
| **Provenance** | Focus 11 |
| **Hegel test** | Browser (Node pre-check with a copy of `applyFormatting`); prefix document, line context, word, suffix and marker key; token search recursing into children. |
| **Driver** | Hegel-browser. |
| **Run mode** | CI-only. |

**Open Questions:**

- Should a selection that already contains markers (`*a*` + Ctrl+I) unwrap rather than change emphasis? `(needs human input)`
- Should the wrap trim whitespace from the selection's ends? `(needs human input)`
- After the block skip is fixed, does any failure remain? `(partial: independent 20,000-case Node probe in the restricted domain found 1,245 failures, all with a single trailing space after the wrapped text; post-fix answer needs the fix)`

### list-enter-continuation-matches-marked -- Enter continues a list only where marked sees one

| | |
|---|---|
| **Type** | Safety |
| **Property** | When the Enter handler continues a list, the caret line was a `marked` list item outside fenced code, the inserted marker matches it (number plus one, task unchecked), and the `list_item` count in `Lexer.lex(value)` rises by exactly one. |
| **Invariant** | `Always` per handled Enter (default prevented and value changed; empty-item exit excluded), because each miss shows the user a structure they did not ask for. If the owner names the regex rules the source of truth, the property narrows to its "no item lost or nested" half. |
| **Antithesis Angle** | Document context (a paragraph before a list, HTML blocks, indented code, markers after the caret) and caret position (end of item, start of item text, mid-line). |
| **Why It Matters** | D18: `'para\n\n    - code'` continues inside indented code, and `'1234567890. x'` gives `'1234567891. '`. Wildcard probes: `'para\n1. x'` with the caret after `1. ` destroys the list (1 item to 0); 1,897 of 11,606 modeled continuations did not add exactly one item. README and AGENTS.md describe regex marker rules; only the fence check uses `marked` (a6adca7). |
| **Priority** | P1 |
| **Provenance** | Focus 4, Focus 11 |
| **Hegel test** | Browser; 1-6 lines biased to list lines with 0-2 context lines, caret positions outside `inFencedCode`; Enter `KeyboardEvent` with `cancelable: true` after a task wait; `marked` item kind and marker, recursive item count; start-of-item and blockquote shapes as reported sub-cases. |
| **Driver** | Hegel-browser. |
| **Run mode** | CI-only. |

**Open Questions:**

- Is the regex rule or `marked`'s item detection the source of truth? `(needs human input)`
- Should Enter at the start of an item's text insert an empty item above it? `(needs human input)`
- Should Enter continue a list inside a blockquote? `(needs human input)`

### script-edit-routing-by-active-element -- execCommand reaches only the focused host

| | |
|---|---|
| **Type** | Safety |
| **Property** | `document.execCommand('insertText')` or `('delete')` while light-DOM host A is active commits exactly one edit and one `input` on A with the value a string model predicts, and leaves host B unchanged. |
| **Invariant** | `Always` after each command. A host in a page-owned shadow root is a negative control until the owner decides whether it is supported. |
| **Antithesis Angle** | Focus changes between hosts, remove and re-insert (stale handler), re-entrant commands in `input` listeners, a command that throws (C9, queued as a gap). |
| **Why It Matters** | The wrapper patches `Document.prototype` page-wide and is the only path that folds a multi-line command into one edit. Two probe-confirmed bypasses exist: a shadow-hosted host (C8: 3 `input` events vs 1 for a multi-line `insertText`), and an extension's isolated world calling the native `execCommand` (5 `input` events and a dead undo step, owned by `equivalent-edit-paths-converge`). Extensions are the common real caller of `execCommand` on a contenteditable. |
| **Priority** | P1 |
| **Provenance** | Focus 7 |
| **Hegel test** | Browser; multi-line strings, selections, two or three light-DOM hosts, optionally one under a shadow root as a reported negative control; string model, textarea twin, B's value and `FormData`, `input` count. |
| **Driver** | Hegel-browser. |
| **Run mode** | CI-only. |

**Open Questions:**

- Is a host in a page-owned shadow root supported? `(needs human input)`

### script-command-throw-keeps-host-and-page-consistent -- A throwing `execCommand` does not strand an edit

| | |
|---|---|
| **Type** | Safety |
| **Property** | If the command run by the wrapped `document.execCommand` throws after it changed the host, the host is not left with a changed DOM, a stale form value and no `input` event: the edit is committed once (one `input`, one history step, form value equal to the text) or the DOM is restored. `scriptEditing` is cleared and the next edit commits normally. |
| **Invariant** | `Always` after the throw and a frame: `FormData == el.value`, and `inputs.length >= 1` if `el.value` changed. The second clause is the failing one. |
| **Antithesis Angle** | An exception at the wrong point of a multi-event command, injected with a flaky `execCommand` installed before first setup, or raised by the element's own rebuild: a CRLF insert makes the DOM differ from the rebuilt value, so the handler calls `applyPreview`, and a render that throws there (D4 depth, D5 highlighter) escapes to the page. |
| **Why It Matters** | Probe: after the throw `el.value` was `"abcX"`, `FormData` held `"abc"` and the page's `input` listener never ran (the host swallows the command's own `input` events while `scriptEditing`). The next edit repaired it, and one undo then removed both edits (`faults/script-command-throw-strands-edit.md`). `scriptChanged` itself is reset at the start of each command, so only the lost commit is real. Second pass: no page patch is needed. `"> ".repeat(3000) + "a\r\nb"` inserted by `execCommand` threw `RangeError` to the caller with the value changed, the form value `""` and no `input`; a throwing highlighter with a CRLF fence insert did the same. |
| **Priority** | P2 |
| **Provenance** | Gap-fill: gap 10 (C9) |
| **Hegel test** | Browser, `test/hegel/robust.ts` (flaky `execCommand` op). To add: a CRLF `insertText` on a value whose render throws. |
| **Driver** | H-browser |
| **Run mode** | CI-only |

**Open Questions:**

- None.

## Category 9: Lifecycle, hydration and multi-host (Browser)

Hosts are created by parsers, frameworks and server markup, then moved,
removed and re-inserted, and they share one document selection, one
`execCommand` wrapper and module-global state. microtags runs teardown one
microtask after removal. These properties check that a host's state after
each lifecycle edge equals a fresh host or a textarea, and that hosts do not
leak into each other or outlive their removal.

### teardown-reinsert-microtask-race -- One live setup while connected, none after removal

| | |
|---|---|
| **Type** | Safety |
| **Property** | Across any schedule of remove, k-microtask waits, re-insert (same or another parent), edits and highlighter activity, a connected host has exactly one live setup (one `input`, one history step and one form sync per edit; one `document` `selectionchange` listener; `execCommand` wrapped once), and after final removal its observers are disconnected, its highlighter subscription is gone and no frame it scheduled re-arms. |
| **Invariant** | `Always` on exact counts after each op: `input` events and undo depth per edit, `document` `selectionchange` add/remove pairs (explicit at `index.ts:1270`), wrapped `MutationObserver.prototype.observe`/`disconnect` pairs, wrapped `requestAnimationFrame`/`cancelAnimationFrame`, and subscriber count. Per-host element listeners are removed by aborting a signal, so they are checked through exactly-one behavior, not add/remove wrapper counts. "rAF scheduled on a torn-down host" is a suggested SUT-side `Unreachable` (missing; a page violation list entry). |
| **Antithesis Angle** | The microtask gap between remove and insert decides whether teardown runs (microtags 0.1.8: one `queueMicrotask`, so 0 microtasks keeps the setup and >= 1 tears it down); rAFs, highlighter notifications and Prism loads in flight across the cleanup microtask. |
| **Why It Matters** | Doubled listeners double-commit edits. Probes with k=0..3 gave one `input` per edit; an `appendChild` move fires both callbacks with a single setup; the three observers are all disconnected. C6 (`restyleAll` after teardown) is reachable only through a custom highlighter that ignores unsubscribe and was harmless in the probe. C7 (a throw before cleanup registration) needs a fault op, queued as a gap. |
| **Priority** | P1 |
| **Provenance** | Focus 2, Focus 5, Focus 8 |
| **Hegel test** | Browser; wrapped `document.addEventListener`/`removeEventListener` for `selectionchange`, `MutationObserver` observe/disconnect, `requestAnimationFrame`/`cancelAnimationFrame`, and the counting test highlighter; ops type, remove, insert, await 0/1/2 microtasks, rAF, `useHighlighter`, notify, readonly; exact counts, string model. |
| **Driver** | Hegel-browser. SUT-assertion: the torn-down rAF check. |
| **Run mode** | Antithesis. |

**Open Questions:**

- None.

### element-reinsert-state-equals-fresh -- A re-inserted element matches a fresh one

| | |
|---|---|
| **Type** | Safety |
| **Property** | After remove, settle, attribute edits while detached and re-insert, `value`, `defaultValue`, validity, `contenteditable`, `tabindex`, the line-end `<br>` and `FormData` equal those of a fresh element with the same attributes and value; editability state is derived on every setup, never sticky. |
| **Invariant** | `Always` after each re-insert. |
| **Antithesis Angle** | Ordering of remove, insert and attribute writes against the microtask gap that decides whether teardown ran before re-setup. |
| **Why It Matters** | C5 confirmed by probe: `readonly` set while detached, then re-insert, leaves `contenteditable` on and the host editable; an own `tabindex="0"` leaks after `readonly` is removed. Keyed lists and portals re-mount hosts routinely. A custom validity message is dropped on re-insert where a textarea keeps it. |
| **Priority** | P1 |
| **Provenance** | Focus 8 |
| **Hegel test** | Browser; detach, attribute ops (readonly, disabled, required, tabindex, name), `setCustomValidity`, re-insert after 0-2 microtasks; fresh twin element; custom validity as a reported sub-case. |
| **Driver** | Hegel-browser. |
| **Run mode** | Antithesis. |

**Open Questions:**

- Should a custom validity message survive re-insert, as in a `<textarea>`? `(needs human input)`

### element-readonly-disabled-toggle-state-model -- Editability follows a pure model

| | |
|---|---|
| **Type** | Safety |
| **Property** | Under random readonly, disabled, fieldset, tabindex-write and remove/insert ops, once the form callbacks have run, `contenteditable` is present iff the host is neither disabled nor readonly, an own `tabindex` exists iff readonly, not disabled and the page wrote none, an author tabindex is never touched, and `checkValidity()` is true when disabled or readonly. |
| **Invariant** | `Always` after settle (sampled after the callbacks, not within one reaction pass). |
| **Antithesis Angle** | Attribute-write ordering against the MutationObserver microtask and the form callbacks, including the disabled callback after first connection. |
| **Why It Matters** | Focusability and accessibility regressions (the 22d5772 family); C5. Readonly plus disabled gives no `contenteditable` and no tabindex, matching a textarea (not focusable). |
| **Priority** | P2 |
| **Provenance** | Focus 8 |
| **Hegel test** | Browser; attribute op sequences; pure transition model, textarea twin for validity. |
| **Driver** | Hegel-browser. Bombadil formulation: the current-state half (`contenteditable` and own `tabindex` vs attributes) after every action. |
| **Run mode** | CI + Bombadil. |

**Open Questions:**

- None.

### element-early-props-match-textarea -- Props set before setup behave like a textarea

| | |
|---|---|
| **Type** | Safety |
| **Property** | For any sequence of string `value=` and `defaultValue=` writes before connect, then connect, later writes and `form.reset()`, the element's `value`, `defaultValue`, `FormData` and `textContent` equal a textarea twin's, and `value` read before connect equals the value after. |
| **Invariant** | `Always` per case, excluding the documented post-setup divergence (a `defaultValue` write on a pristine host does not change `value`, README). |
| **Antithesis Angle** | Preact sets props before insert; the generator varies that order. |
| **Why It Matters** | Preact SPAs lose or flip initial values (ticket 08, `earlyProps` TDZ). Pre-connect precedence matches a textarea. Non-strings are out of the `value:string` contract here (pre-setup `null` gives `'null'`, post-setup throws; owned by `value-setter-coercion-and-normalization`). |
| **Priority** | P1 |
| **Provenance** | Focus 8 |
| **Hegel test** | Browser; string write sequences before and after connect; textarea twin, leading-newline cases excluded (README:251, D15), pristine-host default changes after setup excluded. |
| **Driver** | Hegel-browser. |
| **Run mode** | CI-only. |

**Open Questions:**

- Pre-connect `value` follows a later `defaultValue` write, but after setup it does not: is the pre-connect behavior intended? `(needs human input)`

### ssr-hydration-value-roundtrip -- Server markup and fallback textareas hydrate to the no-JS value

| | |
|---|---|
| **Type** | Safety |
| **Property** | Parsing the server render of `v` into a connected host gives `el.value === normalizeAndTrim(v)` and a DOM of only `span.md-*` elements and the line-end `<br>`; an upgraded `<markdown-area><textarea>T</textarea></markdown-area>` has `value` and `defaultValue` equal to a sibling textarea parsed from the same HTML. |
| **Invariant** | `Always` per case, because hydration decides what the form submits from the first keystroke. The comparison is on text; server markup carries no line-end `<br>` by design (ADR-026, setup adds it). |
| **Antithesis Angle** | Leading newlines (0-3), CRLF, entities, markup-significant text and hostile defaults (with a `window.__xss` canary). |
| **Why It Matters** | D15: `children: '\n\n# T'` renders `'\n# T'` and hydrates to `'# T'` (README:519-523 says the hydrated value is the server text); a fallback `<textarea>\n\nfoo</textarea>` gives `'foo'` with JS but submits `'\nfoo'` without. |
| **Priority** | P1 |
| **Provenance** | Focus 1, Focus 6, Focus 10 |
| **Hegel test** | Browser (bundled `MarkdownArea.render` in the page); shape (SSR text child or fallback textarea) crossed with values with leading `\n` runs, CR, entities and hostile atoms; `normalizeAndTrim(v)` model, sibling textarea, element walk, canary; gap values gated by `preserved(v)`. |
| **Driver** | Hegel-browser. |
| **Run mode** | CI-only. |

**Open Questions:**

- Which side should own the single leading-newline drop, server or hydration? `(needs human input)`
- Is a second drop from a fallback textarea intended? `(needs human input)`

### two-hosts-state-isolation -- Operations on one host never change another

| | |
|---|---|
| **Type** | Safety |
| **Property** | With two or three hosts in one form, any op on one host (focus, selection setters on the focused host, `setRangeText` with a range, typing, script edit, undo, redo, `value=`, reset, remove and insert) leaves every other host's value, selection, focus, undo result, DOM, validity and `FormData` entry equal to its textarea twin. |
| **Invariant** | `Always` after each op, per host. Selection calls on an unfocused host are a reported sub-case until the owner decides whether focus theft is intended. |
| **Antithesis Angle** | The document-global selection and `activeElement`, N `selectionchange` listeners and one global execCommand wrapper interleave. |
| **Why It Matters** | D12: `B.setSelectionRange(2, 2)` zeroes A's selection and moves focus, so the user's next keystroke lands in B; `setRangeText` without offsets replaces at 0 when the selection is elsewhere. The static `UndoHistory.groupTimeout` is an internal test seam, not a supported coupling; the property does not depend on it. |
| **Priority** | P1 |
| **Provenance** | Focus 2, Focus 7 |
| **Hegel test** | Browser; host index plus op, with awaits none, task, rAF; textarea twin set, per-host string model and `serializeNodes`. |
| **Driver** | Hegel-browser. |
| **Run mode** | Antithesis. |

**Open Questions:**

- Is focus theft from `setSelectionRange` (also `selectionStart`, `select`, `setRangeText`) on an unfocused host intended? `(needs human input)`
- Should `selectionStart` on a host that lost the document selection be remembered per host? `(needs human input)`

### failed-setup-leaves-no-document-listeners -- A setup that throws midway releases what it registered

| | |
|---|---|
| **Type** | Safety |
| **Property** | When setup throws at any point before `ctx.onCleanup` (a highlighter whose `subscribe` throws, a first render that throws on a deeply nested default text or in a throwing `highlight`), removing the host and waiting two microtasks leaves the same number of document `selectionchange` listeners, live `MutationObserver`s on hosts and highlighter watchers as before the host was inserted; and if the host is inserted again, the new setup alone handles its edits (one typed edit, then one undo, returns the value from before that edit). |
| **Invariant** | `Always` after remove plus microtasks: counts (from wrapping `document.addEventListener`/`removeEventListener` and `MutationObserver` before the first setup, and a counting highlighter) equal the baseline; after a re-insert, the undo result equals the model. `Always` because teardown must hold on every path. |
| **Antithesis Angle** | A fault op at insertion (throwing `subscribe`, throwing `highlight` on a fenced default text, a default text past the D4 depth), repeated insert and remove cycles; leaks scale with the cycle count. |
| **Why It Matters** | Probe: 3 failed setups then removal left 3 `selectionchange` listeners and 9 extra observers, each holding its host alive. `ctx.onCleanup` is registered only at the end of setup (`src/index.ts:1263`). No page fault is needed: a first render that throws (D4) leaves 2 observers. The dead setup's host listeners were added with a signal that is never aborted, so on a re-insert they run first and commit to the dead history: one undo after one typed edit gave `""` instead of `"```"` (`faults/failed-setup-leaks-listeners-and-observers.md`). |
| **Priority** | P2 |
| **Provenance** | Gap-fill: gap 10 (C7) |
| **Hegel test** | Browser, `test/hegel/robust.ts` (four fault sources; a re-insert variant). |
| **Driver** | H-browser |
| **Run mode** | CI-only |

**Open Questions:**

- None.

### readonly-disabled-block-history-commands -- User command paths do nothing on a readonly or disabled host

| | |
|---|---|
| **Type** | Safety |
| **Property** | On a readonly or disabled host, keydown commands, `beforeinput` of history and edit types, and `execCommand` do not change the value, history or form value and fire no `input`; script writes (`value`, `setRangeText`, reset) still work as on a readonly textarea twin. |
| **Invariant** | `Always` after any user-command op while the host is readonly or disabled. `Always` because a state change under a locked field is a data-integrity issue. |
| **Antithesis Angle** | Toggle readonly or disabled between edits, with history already holding steps; fieldset disable; the delay between the attribute write and the observer (readonly is applied from a MutationObserver microtask, `faults/readonly-applies-a-microtask-late.md`); undo, redo, formatting keys, list Enter, synthetic `beforeinput`. |
| **Why It Matters** | The README says readonly and disabled hosts are "not editable" and that the Edit menu's undo uses the element's history. The keydown paths are gated, the `beforeinput` history path is not: with two steps typed, setting `readonly` and dispatching `historyUndo` changed `one two` to `one `, fired `input` and updated FormData; `historyRedo` reversed it (`faults/beforeinput-history-ignores-readonly-and-disabled.md`). Real browsers rarely fire `beforeinput` on a non-editable host, so it is page-script or untested-native reachable; speculative reach, hence P3. |
| **Priority** | P3 |
| **Provenance** | Gap-fill: gap 11 |
| **Hegel test** | Browser; ops: type, set or remove readonly or disabled, keydown (Z, Y, B, I, K, Enter), synthetic `beforeinput` of `historyUndo`, `historyRedo`, `insertText`, `execCommand`, `setRangeText`, `value=`; a textarea twin for script paths; assert state tuple (value, form value, history position, input count) unchanged for user paths. |
| **Driver** | Hegel-browser. |
| **Run mode** | CI. |

**Open Questions:**

- None.

### aria-mirrors-and-empty-state-track-attributes -- Accessibility mirrors and :state(empty) follow the attributes and value

| | |
|---|---|
| **Type** | Safety |
| **Property** | After the observer settles, `internals.ariaPlaceholder` equals the `placeholder` attribute or null for empty, `ariaRequired` is `'true'` iff `required`, `ariaReadOnly` is `'true'` iff `readonly`, and `:state(empty)` matches iff the value is empty, under any attribute churn, write path, undo, redo, reset, restore, remove and re-insert and form move. |
| **Invariant** | `Always` after settle (one task). `Always` because assistive technology reads these continuously. |
| **Antithesis Angle** | Attribute writes in the same task, writes while detached, re-insert in the same task, undo or redo to and from empty, reset and restore, list Enter, `maxlength` truncation to empty, `setRangeText`. |
| **Why It Matters** | The placeholder shows by `:state(empty)` and screen readers by the mirrors (G-E-9). Probe found no counterexample over one pass of attribute churn and five write paths, and the Hegel property (`test/hegel/input.ts`, undo included) passes 100 cases, so this is the model check that would catch a regression; `:state(empty)` is missing before Safari 17.4 (the code guards for it). |
| **Priority** | P3 |
| **Provenance** | Gap-fill: gap 12 |
| **Hegel test** | Browser; `hostWithInternals` to read internals; ops: set or remove placeholder, required, readonly (also while detached), value writes, undo, redo, reset, reinsert, form move; pure model, `el.matches(':state(empty)')`. |
| **Driver** | Hegel-browser. |
| **Run mode** | CI. |

**Open Questions:**

- None.

### adopted-host-keeps-working-across-documents -- A host moved to another document stays functional

| | |
|---|---|
| **Type** | Safety |
| **Property** | After a host is moved into a same-origin iframe document, `value` writes round-trip, the selection API round-trips, an edit fires one `input` and one history step, undo restores value and selection, and removal tears down. |
| **Invariant** | `Always` after the move and a settle. `Always` once adoption is supported; until the owner decides, the failing observations are reported, not asserted. |
| **Antithesis Angle** | Move into an iframe and back, Document Picture-in-Picture, move with pending frame and composition state, edits before and after the move. |
| **Why It Matters** | Probe counterexamples: `el.value = 'abcdef'` after adoption is dropped (value reads empty); `setSelectionRange(6, 6)` reads `[0, 0]`; the iframe's `execCommand` is unwrapped (3 to 5 `input` events for a multi-line insert); `selectionchange` is listened on the old document. Cause confirmed: `serializeNodes` tests `instanceof Text` and `instanceof Element` against the main window (`src/serialize.ts:16`, `:18`), so iframe-realm nodes serialize to `''`, the ADR-022 "already matches" check passes and every `applyPreview` write is skipped (`faults/adopted-host-skips-render-writes.md`); the unfolded script edit is the per-realm wrapper (`faults/script-edit-unrouted-in-other-documents.md`). Rare use, so P3. |
| **Priority** | P3 |
| **Provenance** | Gap-fill: gap 13 |
| **Hegel test** | Browser (`test/hegel/input.ts`); ops: adopt into iframe or back, value write, selection set, `execCommand` in the owning document, undo, attribute churn, frames; assert round-trips against a model. |
| **Driver** | Hegel-browser. |
| **Run mode** | CI-only (was Antithesis (low); second evaluation pass: the failure is deterministic and shows in one op). |

**Open Questions:**

- Is moving a host between documents supported? `(needs human input)`

## Category 10: Highlighter seam and Prism adapter

One module-global highlighter is shared by every host on a page; hosts watch
it and re-style on notifications; the opt-in Prism adapter loads grammars
asynchronously and restores the NBSPs Prism encodes. These properties check
the subscription bookkeeping and the adapter's failure and termination
behavior. Text and markup safety of adapter output is in
`prism-adapter-output-inert`.

### highlighter-watcher-unsubscribe-during-notify -- Unsubscribed watchers are never called

| | |
|---|---|
| **Type** | Safety |
| **Property** | A watcher whose unsubscribe function has returned is never called afterward, including by a `useHighlighter` call already iterating, and each live watcher is called once per `useHighlighter`. |
| **Invariant** | `Always` per watcher call: the watcher is live at invocation. |
| **Antithesis Angle** | Watchers that unsubscribe or subscribe others from inside their own callback, against the `[...watchers]` snapshot. |
| **Why It Matters** | D19 (re-confirmed): watcher A unsubscribes B, yet `useHighlighter(null)` still calls B once, contradicting "Returns a function that stops watching". A throwing watcher propagates out of `useHighlighter`, skips later watchers, and leaves `currentHighlighter` already set. |
| **Priority** | P1 |
| **Provenance** | Focus 2, Focus 4 |
| **Hegel test** | Node; `hegel.stateful.run` rules watch(body), unwatch, use(h), useNull with bodies noop, unsubscribe another, subscribe another, throw (reported); model `Set` of live watchers; `useHighlighter(null)` cleanup. |
| **Driver** | Hegel-node. |
| **Run mode** | CI-only. |

**Open Questions:**

- Is "called once after unsubscribe" acceptable snapshot semantics or a defect? `(needs human input)`
- Should a throwing watcher stop later notifications? `(needs human input)`

### highlighter-seam-multi-host -- The shared highlighter reaches exactly the connected hosts

| | |
|---|---|
| **Type** | Safety |
| **Property** | With 1-4 hosts and any sequence of install, replace, uninstall, add host, remove host and notify, live subscriptions equal the connected hosts once the teardown microtask has run, a removed host's DOM and timers are unaffected by later notifications, and each connected host's DOM equals the render under the current highlighter. |
| **Invariant** | `Always` after each step, with the subscriber count read after a microtask (a same-task remove plus `useHighlighter(h2)` shows one extra subscriber until the teardown microtask). |
| **Antithesis Angle** | Same-task remove-and-install against the one-microtask teardown; slow or rejected grammar loads with listeners pending. |
| **Why It Matters** | Module-global state is shared by every host; a leak or stale re-arm (D19, C6) would cause stuck re-styles or wrong highlighting on other hosts. In Chromium the D19 effect is a self-healing transient and the removed host's DOM was unchanged; notifications are one per listener per ready language and collapse into one frame per host. Priority stays P2 on that evidence. |
| **Priority** | P2 |
| **Provenance** | Focus 7 |
| **Hegel test** | Browser; counting test highlighter (`subscribe` plus `notify()`); op sequences with 1-4 hosts; model of connected hosts and current highlighter; counts relative to baseline, read after a microtask. |
| **Driver** | Hegel-browser. |
| **Run mode** | Antithesis. |

**Open Questions:**

- Is "called once after unsubscribe" within the `watchHighlighter` contract (D19)? `(needs human input)`

### prism-load-failure-recovery -- Failed grammar loads leave the adapter consistent

| | |
|---|---|
| **Type** | Safety |
| **Property** | Whatever a loader does (throw, reject, never settle, resolve without registering, register the wrong key), `load()` never rejects, `highlight()` returns `null` rather than throwing until the name is ready, a name becomes ready only when its own grammar key is registered, and other names and instances are unaffected. |
| **Invariant** | `Always`: no unhandled rejection, no throw, and readiness and notifications only for names whose grammar was registered as an own key (one notification per name that became ready). |
| **Antithesis Angle** | Loader failure schedules interleaved with highlight calls and loaders shared across names. |
| **Why It Matters** | A failed name stays failed (documented: "A failed load is not retried"). New: `settle` tests `!!Prism.languages[name]`, which is true for inherited names, so a mapped `constructor` whose loader registers nothing becomes ready and `highlight` runs with `Object` as the grammar; `Object.hasOwn` guards only the mapping (C17 class). Throw, reject, resolve-empty, wrong-key and non-promise loaders gave no rejection or notification. |
| **Priority** | P2 |
| **Provenance** | Focus 3 |
| **Hegel test** | Node; names (including `__proto__` and `constructor`, reported as the inherited-name defect class) mapped to loaders drawn from ok, sync-throw, reject, resolve-empty, wrong-key and hang, shared loaders, an op sequence of highlight, load, subscribe; per-name state machine model. |
| **Driver** | Hegel-node. |
| **Run mode** | CI-only. |

**Open Questions:**

- Should a never-settling loader surface a timeout? `(needs human input)`

### restore-nbsp-terminates -- NBSP restoration always terminates

| | |
|---|---|
| **Type** | Safety |
| **Property** | The adapter's `restoreNbsp` returns for every HTML string and NBSP-bearing code, and its output text equals the code when the HTML is well-formed. |
| **Invariant** | `Always`: the call completes within a watchdog that caps time and memory, with bounded output length, because one hang freezes the page and grows memory without bound. |
| **Antithesis Angle** | Malformed `Prism.highlight` output (a `<` with no `>`, an `&` with no `;`, entities mid-text) from a hook, a custom grammar or a replaced `highlight`. |
| **Why It Matters** | C15 confirmed: `indexOf(...) + 1` is 0 on a miss, resetting `i` to 0 (`prism.ts:42-50`); `'a <b b '` and `'a &amp b c'` never return and exhaust a 200 MB heap. Unreachable with stock Prism core and the shipped loaders, which encode `<` and `&` in text. |
| **Priority** | P2 |
| **Provenance** | Focus 1, Focus 5 |
| **Hegel test** | Node; each call in a child process with a hard timeout and `--max-old-space-size`, or `vm.runInContext` with `timeout` (an in-process kill timer cannot fire during a synchronous loop); `Prism.highlight` replaced; HTML built from text, space, NBSP, `<tag>`, lone `<`, `&amp;` and lone `&` tokens aligned to the code; termination and text equality. |
| **Driver** | Hegel-node. |
| **Run mode** | CI-only. |

**Open Questions:**

- Is a malformed-HTML Prism setup realistic for adapter users? `(partial: unreachable with stock Prism core and the shipped grammar loaders, since Prism encodes angle brackets and ampersands in text; whether a third-party wrap hook or plugin can emit an unterminated one was not established)`
- Should the adapter return `html` unmodified when no terminator exists? `(needs human input)`

## Category 11: Antithesis harness and anchors

These eight properties are not about one code path. `combined-machine-consistent`
is the Antithesis entry point: one stateful machine over 1-3 hosts that folds
the per-step invariants of 13 catalog properties into a shared `consistent(el)`
checker, and the two long-run properties are legs of it. The four anchor and
guard entries cover the other half of the evaluation's finding (AF-F3, CB-4):
the catalog had only `Always` checks, which can pass without ever reaching their
scenario. `workload-interleaving-anchors` proves the workload reached each
interleaving (`Sometimes`), `sut-path-reachability-anchors` proves internal
branches ran (`Reachable`), and the three SUT-side guard entries
(`sut-guard-assertions-node`, `sut-applypreview-writeback-always`,
`sut-page-unreachable-guards`) are suggested assertions inside `src/`.

Page channel (implementability F1): the Antithesis JS SDK is not assumed to
emit from a Chromium page. Page-side `Always` and `Unreachable` failures push
`{ message, details }` to `window.__violations` and call
`console.error('[antithesis] ' + message)`; `Sometimes` and `Reachable` hits
increment `window.__reached[message]`. The browser Hegel test fails a case on
any new violation and fails the run on a zero anchor count, Bombadil's
`noConsoleErrors` or an `always` extractor catches violations on the harness
page, and the driver reads the console lines tapout forwards and relays
each violation and counter to the Node SDK under the same message. In Node
(`tokenizer.ts`, `live-preview.ts`, `prism.ts`) the same helper calls the SDK
directly. SUT-side entries are suggestions: adding them changes `src/`, which
is the owner's decision.

Second pass (2026-12-15), from the Antithesis docs
(`reference/sdk/javascript_sdk.md`, `reference/sdk/fallback.md`,
`reference/sdk/fallback/assert.md`): browser JavaScript instrumentation is
not supported and the JS SDK is available on request, so the page channel
stays. The driver can relay without the SDK package by writing the
fallback API's JSON lines to `$ANTITHESIS_OUTPUT_DIR/sdk.jsonl`, which are
ingested "as if SDK functions had been invoked inline". It must write one
`hit: false` declaration per message (every check id, anchor, site and
guard) at start, or a `Sometimes`/`Reachable` that never fires is not
reported as failing. In `src/`, a site should call an optional global hook
(`globalThis.__markdownAreaReport?.(kind, message, details)`) rather than
import a helper: the build compiles every `src/*.ts` as a published entry
with no defines, so a new `src/` module would ship. Under Bombadil the
page's branches also get Bombadil's own coverage instrumentation
(`docs/bombadil.md`, `--instrument-javascript`). None of the five anchor
and guard entries (`workload-interleaving-anchors` and the four `sut-*`
entries) is implemented in `test/hegel/` yet; `combined-machine-consistent`
and the two long-run properties are (the history one only in its Node
half).

### combined-machine-consistent -- One machine over 1-3 hosts keeps every host consistent after every op

| | |
|---|---|
| **Type** | Safety |
| **Property** | Under any sequence from the union op alphabet (typing and deletes via `userEdit`, wrapped `execCommand` insert and delete, `setRangeText`, `value=`, `defaultValue=`, list Enter, B/I/U/K, undo and redo by keydown and `beforeinput`, caret moves with no, microtask or task waits, focus, blur, `form.reset()`, restore via `formStateRestoreCallback`, `setCustomValidity`, attribute churn on name, required, minlength, maxlength, readonly, disabled, placeholder, tabindex and a fieldset, remove and insert after 0, 1 or 2 microtasks or into another form, highlighter install of null, the test highlighter, the adversarial entity highlighter or a Prism adapter with controllable loaders, notify, load-settle, a throw toggle, composition start, edit, end and abandon, frame, task, microtask and clock tick, plus (second pass) a foreign write to the host's children and a setup fault at insertion) on 1-3 hosts, `consistent(el)` holds for every host after every op. |
| **Invariant** | `Always`, one message per check id of `consistent(el)`. Sync (after each op): (1) `el.value === M.value` and well-formed when the model is; (2) `FormData.getAll(name)` is `[el.value]` for a named enabled host in a form, else absent; (3) validity flags equal a recomputation from `M.value`, attributes and custom error, by priority, and `checkValidity()` is true when disabled or readonly; (4) `:state(empty)` iff the value is empty; (5) re-dispatched `input` count equals the model's (exactly one setup); (6) after undo or redo the value is the model's entry (strict mode: exact cursor and, after a task wait, selection); (7) after a user-path edit the length is at most `maxlength` unless already over, and no pair is split; (8) every other host's checks 1-4 are unchanged. Settled (microtask plus one frame, no open composition): (9) last child is the only `<br>`; (10) on a `preserved` value with no or the test highlighter, `serializeNodes(contentNodes(el)) === renderPreview(M.value)`, else the span allowlist; (11) `contenteditable` and own `tabindex` follow the editability model; (12) element `selectionchange` listeners and test highlighter subscribers equal the connected set-up hosts; (13) no element frame ran for a host while its model was composing. Run end: (14) the markup check ran on at least half of the settled checkpoints and every op kind ran. `M` is an independent per-host model driven by the op's own parameters (range, text, attributes), with a textarea-rule maxlength cut; no check reads a private field. `Always` because each check is a per-step invariant of a folded property. |
| **Antithesis Angle** | The crossings no per-property harness reaches: a notification during a pending edit during an undo on a re-inserted host; a maxlength cut and a composition start in one task; `value=` while a frame is queued with `touched` records pending; a Prism load settling across the teardown microtask; attribute writes against the observer microtask. Long sequences (500-5000 ops) under Antithesis instead of 20-50 local cases. Loose mode keeps the real clock so a clock step reaches the grouping code. |
| **Why It Matters** | The catalog's browser properties each own a slice of the op alphabet; the evaluation (AF-F4) found the interesting failures cross them and that no property is an Antithesis entry point. This machine folds the per-step invariants of 13 catalog properties (value chain, form, validity, line end, markup, history, maxlength, editability, isolation, setup counts, composition frames) into one checker. A known-defect mask, one narrow predicate per confirmed defect (D1/D2 gap values, D6, D7, D10, D16, C2, CRLF doubling), downgrades those to reported in the Antithesis leg so the search is not spent rediscovering them; `test/hegel/machine.ts` has 17 mask ids, each naming its fault report, and with the mask on passes 300 cases (every op kind ran, markup checked on 761 of 942 settled checkpoints). |
| **Priority** | P0 |
| **Provenance** | Gap-fill: Gap 4 (combined stateful machine with a shared `consistent(el)`) |
| **Hegel test** | Browser; `stateful.runAsync` over 1-3 hosts in forms (one inside a fieldset), unique ids and names, `withHost` harness with `finally` restoring `Date.now`, `requestAnimationFrame`, `document.addEventListener`, `MutationObserver`, `attachInternals`, `groupTimeout` and `useHighlighter(null)`; line-structured gap-free values with the per-step `preserved` gate; strict mode (stubbed clock past `groupTimeout`) in CI at 20-50 cases of up to 60 ops; loose mode and 500-5000 ops in the Antithesis leg; violations pushed to `window.__violations` with the check id. |
| **Driver** | Hegel-browser (`test/hegel/machine.ts`, mask on and off; the foreign-write and setup-fault ops are not in it yet). Bombadil formulation for the model-free checks (2, 3, 4, 9, 10 allowlist, 11) on the harness page, plus one-step forms of checks 1 and 5 (Bombadil relates a state to the next with `now`/`next`, `docs/bombadil.md:610-638`); checks 6 and 8 need the whole model and stay in Hegel. Violations relayed by the driver as fallback-API lines with a declaration per check id (page channel above). |
| **Run mode** | Antithesis (entry point); a short strict leg in CI. |

**Open Questions:**

- Which confirmed defects get a mask entry in the Antithesis leg, and how narrow must each predicate be? `(needs human input)`
- Does polling relay of `window.__violations` keep enough timing for Antithesis triage, or is an in-page SDK needed? `(partial: the fallback API ingests driver-written lines as if invoked inline; the docs say nothing on timing)`
- Should a CDP-driven IME be a composition op (depends on Bias B2)? `(needs human input)`

### long-run-history-retention-bounded -- Undo history retains only reachable entries and is cleared by every clear

| | |
|---|---|
| **Type** | Safety |
| **Property** | Over 500-5000 ops of the combined machine, each host's `UndoHistory` retains exactly the entries undo and redo can reach, holds one entry after every `value=`, reset or restore, grows by at most one entry per value-changing commit, and (once an owner sets a cap) stays within `N` entries and `B` retained characters. |
| **Invariant** | `Always` at checkpoints (every 100 ops and at the end): `stack.length === undoDepth + redoDepth + 1` with the depths walked by public undo and redo keystrokes (then restored) and `stack`/`cursor` read through a wrapper on `UndoHistory.prototype` in the test bundle; `stack.length === 1` right after each clear op; growth per op at most one (strict mode: exactly one per value-changing commit). The cap check is defined but disabled until C21 is answered. Reported: entries per op, retained characters, peak and slope, entries per composition. `Always` because a hidden entry or a missed clear is a leak and an undo onto pre-reset text. |
| **Antithesis Angle** | Length: the leak, if any, is only visible after thousands of ops. Interleavings of clears with undo jumps, composition commits (C3) and re-insert (new history per setup). |
| **Why It Matters** | The stack has no cap and each entry holds the full value (`src/history.ts`). Probe: 3000 ops gave 2969 and 2981 entries with grouping off, about 1 M retained characters at 680-character values; a 200-update synthetic composition added 200 entries (C3). The Node evidence of `history-model-agreement-stateful` (1000 edits on 50 KB retained about 50 MB) is the same mechanism at document scale. No retention beyond reachable entries was found in the code (`push` truncates, `clear` resets), so checks 1-3 are regression guards. |
| **Priority** | P2 |
| **Provenance** | Gap-fill: Gap 5 (long-run accumulation bounds, history) |
| **Hegel test** | Browser; long leg of `combined-machine-consistent` with a prototype wrapper recording `stack.length` and `cursor` per host; checkpoint walk with undo to the bottom and redo back; clear ops followed by an immediate length read. Built so far: the pure half only, in Node (`test/hegel/fences.ts`, 500-1500 ops per case, passes 400 cases). |
| **Driver** | Hegel-browser (element half, not built); Hegel-node (pure half). |
| **Run mode** | Antithesis. |

**Open Questions:**

- Is an unbounded undo stack acceptable (C21); if not, what cap `N` and byte budget `B`? `(needs human input)`
- Should one composition be one history entry (C3, Gap 7)? `(partial: owner ticket 10 asks for one step per composed word; it was deleted unimplemented)`

### long-run-host-resources-bounded -- Per-host resources depend on connected hosts and the value, never on run length

| | |
|---|---|
| **Type** | Safety |
| **Property** | Over 500-5000 ops on 1-3 hosts, element `selectionchange` listeners, host observers, highlighter subscriptions and queued element frames equal what the connected set-up hosts need, the `execCommand` wrapper is installed once, each host's DOM stays within a bound of a fresh render of its value, and the `watchEdits` backlog is drained whenever no composition is open. |
| **Invariant** | `Always` at checkpoints after a microtask and a frame: listeners equal connected set-up hosts; live host observers equal 3 per host; subscribers equal hosts; outstanding element frames are 0 when no host composes; `Document.prototype.execCommand` identity unchanged; per host, Text nodes `<= 2 * fresh + 2`, element nodes equal to a fresh host's, no empty Text node; records delivered to the host's `watchEdits` observer and not yet taken are 0 for every host with no open composition (an abandonment by blur or disable plus two frames counts as closed). `Always` because each is a resource that must not grow with the number of ops. |
| **Antithesis Angle** | Thousands of remove and re-insert cycles across the teardown microtask, highlighter swaps, long compositions and abandoned ones; drift too slow for short runs. |
| **Why It Matters** | Probe over 3000 ops: DOM excess over a fresh host 0-15 Text nodes and not growing, element counts equal, no empty Text node; the backlog is 0 at every frame outside a composition and reached 181 records after a 200-update composition, drained by the frame after `compositionend`. With C1 (end event dropped, then blur or disable) `composing` never resets and the backlog grows for the life of the setup, so the backlog check is the growth form of `composition-flag-never-stuck`. The `rendered` cache is replaced by a full-value segment list on every write, so it is bounded by construction and covered through DOM size. Hegel (`test/hegel/robust.ts`, 1-3 hosts, highlighters, list Enter, up to 120 ops): fails on the backlog check with an abandoned composition (C1, as designed) and on the no-empty-Text-node clause (`faults/empty-text-nodes-survive-restyle.md`: `execCommand('insertText', false, '')` over the whole text leaves an empty Text node the ADR-022 skip never replaces); with both excluded it passes 150 cases. |
| **Priority** | P2 |
| **Provenance** | Gap-fill: Gap 5 (long-run accumulation bounds, observers and caches) |
| **Hegel test** | Browser; long leg of `combined-machine-consistent` with wrapped `document.addEventListener`/`removeEventListener`, `MutationObserver` (constructor callback, `observe`, `disconnect`, `takeRecords`), `requestAnimationFrame`/`cancelAnimationFrame`, the counting test highlighter, and a fresh-host DOM count per checkpoint. |
| **Driver** | Hegel-browser. |
| **Run mode** | Antithesis. |

**Open Questions:**

- Is a `watchEdits` backlog linear in composition length acceptable, and should it have a cap (C21)? `(needs human input)`
- Is `2 * fresh + 2` Text nodes the right DOM bound? `(partial: held over 3000 ops on two value shapes, and in 150 Hegel cases of up to 120 ops on 1-3 hosts with highlighters and list Enter; not measured over 500-5000 ops with those ops)`

### workload-interleaving-anchors -- The workload reaches each interleaving the Always checks depend on

| | |
|---|---|
| **Type** | Reachability |
| **Property** | A run of `combined-machine-consistent` reaches each named interleaving at least once: a sync write while a re-style frame is queued; a notification while an edit's re-style is pending; re-insert keeping the old setup and re-insert running a fresh one; undo in the same task as a caret move; a composition started with a markup-changing frame queued; a grammar load settling after its host was removed; a load settle leading to a highlighted re-style; teardown cancelling a queued re-style; re-styles across each full-lex trigger (`]:`, `<a `, empty item); a maxlength cut inside a surrogate pair; a script edit split into several native `input` events; a markup-neutral re-style writing no children; the model entering a renderer-gap value. |
| **Invariant** | `Sometimes(cond)`, one per anchor with its own message (A1-A16 in the evidence file), each condition computed from the machine's model plus wrappers of `requestAnimationFrame`/`cancelAnimationFrame`, `document` `selectionchange` add/remove, a window capture `input` counter, a test-owned `MutationObserver` and test-held Prism loader promises. `Sometimes` because each is a rare semantic state that must occur in a run for the surrounding `Always` checks to be non-vacuous, and none must hold on every op. |
| **Antithesis Angle** | Exploration targets: each anchor is a cell of the interleaving space (frame vs sync write, notify vs pending edit, teardown microtask vs re-insert, `selectionchange` lag vs undo). Under Antithesis they are reported per message through the page counters; whether they also steer exploration depends on the SDK running in the page. |
| **Why It Matters** | The catalog has 49 `Always` and one `Sometimes` anchor (AF-F3, CB-4); several `Always` checks are skipped on filtered steps (`preserved`, maxlength preconditions) and can pass without ever reaching their scenario. These anchors make vacuity a failure. |
| **Priority** | P1 |
| **Provenance** | Gap-fill: Gap 6 (coverage guards, workload side) |
| **Hegel test** | Browser; inside `combined-machine-consistent`; Hegel has no `Sometimes`, so each anchor is a run-level counter that must be non-zero at the end of the CI run, with all counts printed; the full-lex patterns are copies of `isNonLocal`'s. |
| **Driver** | Hegel-browser (run-level counts; not implemented yet); page counters `window.__reached` relayed as `Sometimes` fallback-API lines by the driver, which writes a `hit: false` declaration for every anchor at start so a never-reached anchor fails. |
| **Run mode** | Antithesis (counts also checked in CI). |

**Open Questions:**

- Do relayed counters give Antithesis exploration guidance, or only coverage reporting, when the SDK cannot run in the page? `(partial: browser instrumentation is unsupported and the fallback API reports driver-written lines; whether a `Sometimes` steers exploration is not documented)`
- What minimum count per anchor should fail a CI run (non-zero is the working rule)? `(partial: no anchor is implemented in test/hegel/machine.ts yet, so there are no rates)`

### sut-path-reachability-anchors -- Internal branches the workload cannot see are reached

| | |
|---|---|
| **Type** | Reachability |
| **Property** | Over a run, each of these `src/` branches executes at least once: `patchHost` skipping an equal write (`src/patch.ts:241-244`); the `retokenizeBlocks` full lex for each `isNonLocal` trigger (`src/tokenizer.ts:149-150`, split three ways); `limitEdit` widening the edit (`src/index.ts:1403-1404`) or shortening the cut (`:1408`) for a surrogate pair; the maxlength rewrite in `commitInput` (`:663`); a script edit folding two or more `input` events (`:624-639`, with a counter next to `scriptChanged` at `:595`); `scheduleRestyle` suppressed by `composing` (`:213`); `restyleAll` entered while a re-style is queued (`:1242-1244`); teardown cancelling a queued frame (`:1274`). |
| **Invariant** | `Reachable`, one per site with its own message: `patchHost skipped a write: range already matched`; `retokenizeBlocks full lex: link reference definition`, `...: open a tag`, `...: empty list item`; `limitEdit widened the edit to keep a surrogate pair`; `limitEdit shortened the kept text to keep a surrogate pair`; `maxlength cut rewrote a user edit`; `script edit folded several input events into one commit`; `re-style suppressed by an open composition`; `highlighter notification coalesced into a queued re-style`; `teardown cancelled a queued re-style`. `Reachable` because each marks only that a branch ran; a condition would be `Sometimes(true)`. |
| **Antithesis Angle** | Exact branch anchors for the cells the workload anchors approximate (A2, A9, A13, A14) and for three with no workload view (the ADR-022 skip, the composition suppression, the maxlength rewrite). |
| **Why It Matters** | Every catalog SUT-side suggestion was an `Always`/`Unreachable`; the reachability set was missing (AF-F3). Each branch was added after a defect (ADR-022, ADR-024 boundary rules, C16, ADR-025, ADR-012). An optional companion metric, the `watchEdits` `pending.length` high-water mark (`src/patch.ts:30-32`), makes `long-run-host-resources-bounded`'s backlog check exact outside compositions. |
| **Priority** | P2 |
| **Provenance** | Gap-fill: Gap 6 (coverage guards, SUT side) |
| **Hegel test** | None of its own; the anchors are read by `combined-machine-consistent` runs (page table) and by the Node suites (tokenizer sites). |
| **Driver** | +SUT-assertion through an optional global hook (`globalThis.__markdownAreaReport?.(...)`, installed only by tests): the Node suites call the SDK or write fallback lines for the tokenizer sites; in the page the hook fills `window.__reached[message]`, read by the Hegel driver and relayed with a declaration per site. Bombadil cannot express `Reachable`, but its own branch coverage instruments these sites without names. |
| **Run mode** | Antithesis. |

**Open Questions:**

- Will the owner accept build-flagged test instrumentation in `src/`? Without it these anchors do not exist. `(needs human input)`
- Does the Antithesis JS SDK run in a Chromium page (which would make the page table unnecessary)? `(partial: the docs say browser JavaScript instrumentation is unsupported and the JS SDK is available on request; the fallback API covers the relay)`

### sut-guard-assertions-node -- No lexed block is dropped and the Prism adapter never works on a name it does not own

| | |
|---|---|
| **Type** | Safety |
| **Property** | `lexBlocks` finds every lexed block at the offset where the previous one ended (never skips one, never maps one onto a later copy of its `raw`), the Prism adapter never starts a loader for a name that is not an own key of its `languages` map, and it never marks a name ready without an own Prism grammar. |
| **Invariant** | `Unreachable`, three messages: `lexBlocks: lexed block not at the expected offset` at `src/tokenizer.ts:82`, guarded by `at !== offset` (details `from`, `to`, `at`, `offset`, block type, raw length and head; 100,000 probe values gave 0 found blocks off `offset`, so one guard covers both halves of C14); `prism adapter: loader started for a non-own language name` at `src/prism.ts:91`, the top of `startLoad`, guarded by `!Object.hasOwn(languages, lang)`; `prism adapter: name marked ready without an own Prism grammar` at `src/prism.ts:81` in `settle`, guarded by an inherited, not own, `Prism.languages[name]`. `Unreachable` because each is a state that must never occur, with no rate to track. |
| **Antithesis Angle** | None beyond input variety; the value is that the guards fire at the cause on any input any workload produces (Node suites, SSR, and the page through the fallback). |
| **Why It Matters** | C14: a skipped block breaks tiling and text preservation silently, and `trailing-whitespace-keeps-block-tokens` has a probe-confirmed shape. The non-own loader guard is a regression guard (both callers check `Object.hasOwn` at `:112` and `:127`). The ready-without-own-grammar guard names the inherited-name defect `prism-load-failure-recovery` found (`constructor`, `__proto__`) and is expected to fire on its inputs. |
| **Priority** | P2 |
| **Provenance** | Gap-fill: Gap 6 (SUT-side suggestions: `tokenizer.ts:82` block not found, non-own loader call) |
| **Hegel test** | Exercised by the existing Node properties `blocks-tile-value`, `trailing-whitespace-keeps-block-tokens` and `prism-load-failure-recovery` with the reporting helper in throw mode (env flag), so a hit fails the case. |
| **Driver** | Hegel-node +SUT-assertion: the Antithesis JS SDK directly in Node (a no-op outside Antithesis, hence the throw mode in CI); in the page, the F1 fallback (`window.__violations` plus `console.error`). |
| **Run mode** | CI-only. |

**Open Questions:**

- Will the owner accept a reporting helper in `src/` with a build flag that keeps the SDK out of the published bundle? `(needs human input)`

### sut-applypreview-writeback-always -- Every write of the host leaves its text equal to the value rendered

| | |
|---|---|
| **Type** | Safety |
| **Property** | Each call to `applyPreview(value)`, on every one of its eleven call sites (setup, history, frame, `setRangeText`, value setter, script edit, maxlength, list Enter, format, reset, restore), leaves `host.textContent === value`. |
| **Invariant** | `Always(host.textContent === value, "applyPreview: host text equals the value it rendered")` at `src/index.ts:142`, after `keepLineEnd` and `rendered = next`, with details value length, text length, first differing index and the calling path. `Always` because it must hold on every write and the path runs for every host at setup, so `AlwaysOrUnreachable` would be wrong. |
| **Antithesis Angle** | Every workload reaches it, including Bombadil on the demo page; repetition matters because each frame and notification re-applies the renderer, so a gap value fires again on every re-style. |
| **Why It Matters** | ADR-019 makes `textContent` the value, so a write that reads back differently changes the value with no event, form sync, validity or history: D1 (`> > a\n> > b` grows), D2 (`1. *\n`), the wider loss classes of `render-text-preserved`, D16 (astral entity under a highlighter), D14 (NUL). It is the suggested SUT-side companion of `restyle-never-changes-value`, and it sees the cause with the caller named and no model. |
| **Priority** | P1 |
| **Provenance** | Gap-fill: Gap 6 (SUT-side suggestion: `applyPreview` write-back) |
| **Hegel test** | Read by every browser Hegel property and `combined-machine-consistent`: a new `window.__violations` entry fails the case. |
| **Driver** | +SUT-assertion: page only. The JS SDK is not assumed to emit from Chromium (F1); fallback `window.__violations` plus `console.error`, read by Hegel cases, by Bombadil (`noConsoleErrors` or an `always` extractor) and relayed to the Node SDK by the driver. Workload-only approximation: a Bombadil `always` comparing the `renderPreview` text of `el.value` with `el.value` (harness page). |
| **Run mode** | Antithesis. |

**Open Questions:**

- Is a renderer gap a styling loss (then `applyPreview` should fall back to escaped text) or an accepted value change (then the guard needs an exclusion predicate)? `(needs human input)`
- Is a `textContent` read per write acceptable in production, or only behind the instrumentation flag? `(partial: applyPreview already reads host.textContent once per write, at src/index.ts:137; behind the optional global hook the guard costs nothing when no hook is installed)`

### sut-page-unreachable-guards -- No frame after teardown and change follows the textarea rule

| | |
|---|---|
| **Type** | Safety |
| **Property** | No re-style is scheduled on a host whose setup was torn down, `change` never fires on blur without a user edit since focus, and it is never missing after a user edit that changed the value since focus. |
| **Invariant** | `Unreachable`, three messages: `re-style scheduled on a torn-down host` at the start of `scheduleRestyle` (`src/index.ts:212-215`), with a `tornDown` flag set first in the cleanup (`:1263`); `change fired with no user edit since focus` inside the blur listener's `if` (`:1126-1131`), with a `userEdited` flag set where a user path commits a changed value (`commitInput`, `applyHistoryEntry`, `applyListEdit`, `executeFormat`) and cleared on focus (`:1122-1124`); `change missed after a user edit changed the value since focus` in the `else` branch of that `if`, using a `textAtFocus` copy that script writes do not reset. `Unreachable` because each is a state that must never be entered. |
| **Antithesis Angle** | Teardown microtask against highlighter notifications and watchers called after unsubscribe (C6, D19); focus, blur, script writes, restore and undo interleaved. |
| **Why It Matters** | C6: a frame armed after teardown is never cancelled and runs `applyPreview` on a detached host (reachable through a highlighter that ignores unsubscribe; harmless in the probe). D9 (`setRangeText` then blur fires `change`) and C20 (restore then blur) violate the textarea rule oq-undo-form confirmed for Chromium; the new divergence (user edit, then script `value='other'`, then blur fires no `change` because the setter resets `valueAtFocus` at `:466`) is the missed case. These are the suggested companions of `teardown-reinsert-microtask-race` and `programmatic-writes-fire-no-events-change-rule`. |
| **Priority** | P2 |
| **Provenance** | Gap-fill: Gap 6 (SUT-side suggestions: rAF on a torn-down host, `change` after a script-only write) |
| **Hegel test** | Read by `teardown-reinsert-microtask-race`, `programmatic-writes-fire-no-events-change-rule` and `combined-machine-consistent` (new `window.__violations` entry fails the case). |
| **Driver** | +SUT-assertion: page only; F1 fallback (`window.__violations` plus `console.error`), read by Hegel cases and Bombadil and relayed to the Node SDK by the driver. |
| **Run mode** | Antithesis. |

**Open Questions:**

- Is textarea parity the intended `change` contract for script writes and restore (D9, C20, the new divergence)? `(partial: README "Programmatic changes" claims textarea behavior and no `change` for `value`, `setRangeText()` and `form.reset()`, covering D9 and the new divergence; restore (C20) is not mentioned)`
- Should a frame armed after teardown be impossible, or harmless and allowed (then a `Reachable` anchor instead)? `(needs human input)`

## Fault cross-reference

One row per report in `faults/` after the consolidation of 2026-12-15
(verified against 1499f07). A report marked fixed is kept for the record.

| Fault file | Severity | Kind | Catalog property slug(s) |
| --- | --- | --- | --- |
| `faults/adopted-host-skips-render-writes.md` | low | defect | `adopted-host-keeps-working-across-documents` |
| `faults/beforeinput-history-ignores-readonly-and-disabled.md` | low | defect | `readonly-disabled-block-history-commands` |
| `faults/cjs-build-requires-esm-siblings.md` | medium | defect | `dist-cjs-esm-render-equivalence` |
| `faults/comment-child-overlaps-container-markers.md` | low | defect | `token-ranges-bounded-and-flat` |
| `faults/composing-flag-stuck-without-compositionend.md` | low | contract-ambiguity | `composition-flag-never-stuck` |
| `faults/composition-updates-each-push-an-undo-step.md` | medium | contract-ambiguity | `composition-one-undo-step-per-commit` |
| `faults/container-inline-marker-after-line-break-duplicates-prefix.md` | medium | defect | `render-text-preserved` |
| `faults/custom-validity-lost-on-reinsert.md` | low | contract-ambiguity | `element-reinsert-state-equals-fresh` |
| `faults/default-value-setter-drops-leading-newline.md` (fixed at 1499f07) | low | contract-ambiguity | `element-early-props-match-textarea` |
| `faults/disabled-before-connect-host-stays-editable.md` | high | defect | `element-readonly-disabled-toggle-state-model`, `element-reinsert-state-equals-fresh` |
| `faults/empty-atx-heading-at-value-end-range-inverted.md` | low | defect | `token-ranges-bounded-and-flat` |
| `faults/empty-text-nodes-survive-restyle.md` | low | defect | `long-run-host-resources-bounded` |
| `faults/failed-setup-leaks-listeners-and-observers.md` | medium | defect | `failed-setup-leaves-no-document-listeners` |
| `faults/fenced-code-in-containers-never-highlighted.md` | medium | defect | none (found by test/hegel/highlighter.ts) |
| `faults/foreign-dom-write-not-reconciled.md` | medium | contract-ambiguity | `foreign-dom-write-converges-or-resyncs` |
| `faults/format-unwrap-refused-over-maxlength.md` | low | contract-ambiguity | `formatting-shortcut-toggle-involution` |
| `faults/highlighter-code-range-misaligned-for-crlf-values.md` | low | defect | none (found by test/hegel/highlighter.ts) |
| `faults/highlighter-watcher-called-after-unsubscribe.md` | low | defect | `highlighter-watcher-unsubscribe-during-notify` |
| `faults/highlighter-watcher-kept-when-first-call-throws.md` | low | defect | `highlighter-watcher-unsubscribe-during-notify` |
| `faults/highlighter-watcher-throw-skips-later-watchers.md` | low | contract-ambiguity | `highlighter-watcher-unsubscribe-during-notify` |
| `faults/history-backward-clock-groups-typing-forever.md` | low | contract-ambiguity | `history-grouping-clock-window` |
| `faults/history-deletion-away-from-caret-joins-typing-group.md` | low | contract-ambiguity | `history-grouping-clock-window` |
| `faults/history-noop-push-creates-undo-step.md` | low | contract-ambiguity | `history-push-purity-noop-and-aliasing` |
| `faults/history-retains-caller-and-returned-entry-objects.md` | low | contract-ambiguity | `history-push-purity-noop-and-aliasing` |
| `faults/history-undo-events-not-coalesced-per-task.md` | medium | defect | `native-undo-events-coalesce-per-task` |
| `faults/hydration-drops-a-second-leading-newline.md` | medium | defect | `ssr-hydration-value-roundtrip` |
| `faults/in-fenced-code-false-at-column-zero-of-quoted-line.md` | low | defect | `in-fenced-code-agrees-with-marked` |
| `faults/in-fenced-code-out-of-range-position.md` | low | contract-ambiguity | `in-fenced-code-agrees-with-marked` |
| `faults/incremental-lex-scans-to-setext-underline.md` | low | defect | `incremental-lex-cost-proportional-to-edit` |
| `faults/incremental-lex-walks-back-over-indented-blocks.md` | medium | defect | `incremental-lex-cost-proportional-to-edit` |
| `faults/indented-code-lines-styled-as-fence-markers.md` | medium | defect | `fence-close-rule-agrees-with-marked`, `token-ranges-bounded-and-flat` |
| `faults/list-enter-continues-where-marked-sees-no-item.md` | medium | defect | `list-enter-continuation-matches-marked` |
| `faults/list-enter-ignores-tab-after-marker.md` | low | defect | `list-enter-continuation-matches-marked` |
| `faults/long-blockquote-render-quadratic.md` | medium | defect | `full-render-scales-on-hostile-large-input` |
| `faults/long-list-item-lex-quadratic.md` | low | defect | `full-render-scales-on-hostile-large-input` |
| `faults/maxlength-cut-deletes-joined-surrogate-pair.md` | low | defect | `maxlength-never-exceeded-no-split` |
| `faults/min-cjs-exports-targets-missing.md` | low | defect | `dist-cjs-esm-render-equivalence` |
| `faults/min-entries-bundle-separate-highlighter-state.md` | low | defect | `dist-cjs-esm-render-equivalence` |
| `faults/name-attribute-change-not-submitted.md` | medium | defect | `element-reinsert-state-equals-fresh`, `form-value-tracks-value-all-paths` |
| `faults/nested-blockquote-child-ranges-duplicate-text.md` | high | defect | `render-text-preserved`, `render-readback-is-a-projection`, `ssr-markup-matches-client` |
| `faults/nested-container-children-get-no-inline-tokens.md` | medium | defect | `format-shortcut-yields-recognized-token` |
| `faults/nested-empty-list-item-marker-overruns-item.md` | medium | defect | `render-text-preserved`, `render-readback-is-a-projection` |
| `faults/noop-delete-in-empty-host-fires-input.md` | low | defect | `script-edit-routing-by-active-element` |
| `faults/nul-dropped-from-value.md` | low | defect | `set-range-text-textarea-parity` |
| `faults/own-tabindex-becomes-author-tabindex-on-reinsert.md` | medium | defect | `element-readonly-disabled-toggle-state-model`, `element-reinsert-state-equals-fresh` |
| `faults/patch-textlength-miscounts-highlighter-markup.md` | medium | contract-ambiguity | `dom-matches-render-after-edits` |
| `faults/prism-inherited-language-name-reads-as-loaded.md` | low | defect | `prism-load-failure-recovery` |
| `faults/prism-listener-called-after-unsubscribe.md` | low | defect | `prism-load-failure-recovery` |
| `faults/prism-load-rejects-when-listener-throws.md` | medium | defect | `prism-load-failure-recovery` |
| `faults/prism-restore-nbsp-infinite-loop.md` | medium | defect | `restore-nbsp-terminates` |
| `faults/readme-script-edit-undo-grouping-contradiction.md` | low | doc-gap | `history-grouping-clock-window` |
| `faults/readonly-applies-a-microtask-late.md` | low | defect | `readonly-disabled-block-history-commands`, `validity-recomputed-on-every-write-path` |
| `faults/readonly-set-while-detached-host-stays-editable.md` | medium | defect | `element-reinsert-state-equals-fresh` |
| `faults/redo-shortcut-ignores-shift-z-key.md` | medium | defect | `undo-redo-restores-value-and-selection` |
| `faults/reentrant-listener-execcommand-not-committed.md` | medium | defect | `reentrant-page-input-listener-edits` |
| `faults/reference-link-negative-offsets-duplicate-text.md` | high | defect | `render-text-preserved`, `render-readback-is-a-projection`, `ssr-markup-matches-client` |
| `faults/render-throws-range-error-on-deep-nesting.md` | high | defect | `render-total-on-hostile-input` |
| `faults/restyle-flips-backward-selection.md` | low | contract-ambiguity | `caret-offsets-and-direction-survive-restyle` |
| `faults/restyle-frame-runs-during-composition.md` | medium | defect | `composition-defers-restyle-and-recovers` |
| `faults/script-command-throw-strands-edit.md` | low | defect | `script-command-throw-keeps-host-and-page-consistent` |
| `faults/script-edit-not-folded-during-composition.md` | low | defect | `combined-machine-consistent` |
| `faults/script-edit-routing-misses-shadow-root-hosts.md` | medium | defect | `script-edit-routing-by-active-element` |
| `faults/script-edit-splits-surrogate-pair.md` | low | defect | `script-edit-routing-by-active-element` |
| `faults/script-edit-unrouted-in-other-documents.md` | low | defect | `adopted-host-keeps-working-across-documents` |
| `faults/script-insert-crlf-misplaces-caret.md` | medium | defect | `script-edit-routing-by-active-element` |
| `faults/script-write-after-user-edit-drops-change.md` | medium | defect | `programmatic-writes-fire-no-events-change-rule` |
| `faults/set-custom-validity-ignores-falsy-non-string-messages.md` | low | defect | `validity-recomputed-on-every-write-path` |
| `faults/set-range-text-accepts-arguments-textarea-rejects.md` | low | contract-ambiguity | `set-range-text-textarea-parity` |
| `faults/set-range-text-cr-replacement-selection-differs-from-textarea.md` | low | contract-ambiguity | `set-range-text-textarea-parity` |
| `faults/set-range-text-without-range-uses-document-selection.md` | medium | defect | `set-range-text-textarea-parity`, `two-hosts-state-isolation` |
| `faults/setup-aborts-when-first-render-throws.md` | medium | defect | `host-recovers-after-failed-restyle` |
| `faults/throwing-highlighter-escapes-render.md` | medium | contract-ambiguity | `render-total-on-hostile-input` |
| `faults/trailing-space-drops-list-tokens.md` | medium | defect | `format-shortcut-yields-recognized-token`, `trailing-whitespace-keeps-block-tokens` |
| `faults/unclosed-emphasis-lex-quadratic.md` | low | defect | `full-render-scales-on-hostile-large-input` |
| `faults/undo-caret-stale-after-script-caret-move.md` | low | defect | `undo-redo-restores-value-and-selection` |
| `faults/undo-redo-skips-validity.md` | high | defect | `validity-recomputed-on-every-write-path` |
| `faults/value-setters-convert-non-strings-unlike-textarea.md` | medium | defect | `element-early-props-match-textarea` |
| `faults/whitespace-only-default-content-dropped.md` | medium | defect | `teardown-reinsert-microtask-race`, `ssr-hydration-value-roundtrip` |
