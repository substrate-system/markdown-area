---
sut_path: /Users/nick/code/markdown-area
commit: 6303358f0869e3139974917eac4d78fa5091076b
updated: 2026-12-15
external_references: []
---

# Evaluation synthesis

## Summary

Four lenses evaluated the 50-property catalog: `antithesis-fit.md` (AF),
`coverage-balance.md` (CB), `implementability.md` (IM) and `wildcard.md`
(W). Five open-question investigations (`discovery/oq-*.md`) ran in
parallel and changed several properties. This file categorizes every lens
finding as Gap, Bias or Refinement and records the action taken.
Duplicate findings across lenses are merged into one row and list every
source.

Counts (merged findings): 27 Refinements (25 applied; R-26 and R-27
examined and not applied, with reasons), 13 Gaps (queued for targeted
discovery; all filled, see "Gaps for targeted discovery"), 3 Biases (escalated to the human).

Changes of type or priority: `composition-flag-never-stuck` Liveness /
`Sometimes` -> Safety / `Always` with a `Sometimes` anchor;
`composition-defers-restyle-and-recovers` P2 -> P1;
`script-edit-routing-by-active-element` P2 -> P1; `escape-html-lossless`
P1 -> P2. `token-ranges-bounded-and-flat` is split into a positive `Always`
variant and a reported boundary variant (type unchanged).

## Assumptions

- The lenses did not read every evidence file; where a lens claim conflicted
  with an `oq-*.md` result, the investigation result (a probe or a code
  read) won. Rows R-26 and R-27 record two such cases.
- The user's request is a Hegel property-test suite plus fault reports.
  That frames Bias B1.

## Findings and actions

### Refinements (applied to the catalog, evidence files and relationships)

| # | Finding | Source | Action |
|---|---|---|---|
| R-1 | No per-property statement of how a check runs or whether it reaches Antithesis; the demo page cannot host most browser properties. | AF-F1, AF-F2, IM-F1, IM-F2, W2 | Added **Driver** (Hegel-node, Hegel-browser, +Bombadil, +SUT-assertion) and **Run mode** (CI-only, Antithesis, CI + Bombadil) rows to all 50 properties and two Overview columns. Assumptions state the reporting route (browser Hegel = driver exit code; page SUT assertions = `window.__violations` or `console.error` read by Bombadil; Node SDK only for Node). Harness page adopted as the working assumption. |
| R-2 | P0 conflates defect value with Antithesis value. | AF-F8 | Summary now says priority is defect value; run mode carries Antithesis value. No P0 changed. |
| R-3 | `composition-flag-never-stuck` asserts `Sometimes` but checks a precondition-guarded safety condition; Hegel has no `Sometimes`; re-insert passes by construction. | AF-F5, IM-F9 | Type -> Safety, assertion -> `Always` after each blur or disable abandonment plus two frames; `Sometimes(abandonment op executed with compositionend dropped)` kept as an anchor (Antithesis/Bombadil; a run-level count in Hegel); re-insert a negative control. Folded in the oq result that blur/disable/readonly stay stuck when the end event is dropped. |
| R-4 | Wall-clock ratios are noisy and a hang cannot be killed in-process. | AF-F7, IM-F6 | `full-render-scales-on-hostile-large-input` now asserts on wrapped `exec`/`indexOf` call counts and scanned length plus the output bound, in a child process or `vm` with a timeout. `incremental-lex-cost-proportional-to-edit` drops coarse timing (lexed-block count is exact). `history-model-agreement-stateful` drops per-op timing. Evidence file records that the counter is unverified against the mixed-emphasis family. |
| R-5 | `restore-nbsp-terminates` needs out-of-process termination. | IM-F7, oq-dom-highlighter | Child process with `--max-old-space-size` or `vm` timeout; watchdog caps memory. |
| R-6 | `history-grouping-clock-window` overstates the clock fault. | AF-F6 | Antithesis Angle rewritten as a deterministic table; CI-only; real clock skew deferred to the combined machine (Gap 4). |
| R-7 | Browser time budget infeasible at default counts in tapout; catalog says "tapout". | IM-F3, catalog OQ (60 s) | Assumptions: the former Playwright runner (900 s default), 20-50 cases locally, `stateful.runAsync`, microtask/task waits except where the frame is the subject. Catalog open question removed (resolved). |
| R-8 | A failing browser case skips cleanup and poisons later cases and the shrink. | IM-F4 | Assumptions require a shared `withHost(attrs, fn)` harness with `try/finally` restoring every global patch. |
| R-9 | `teardown-reinsert-microtask-race` cannot count signal-removed listeners with wrappers. | IM-F5 | Invariant reworded to exactly-one behavior for per-host listeners; wrapper counts kept only for `document` `selectionchange`, observers, rAF and subscriptions. |
| R-10 | Filtered generators (`tc.assume`) risk health-check failures; gap filter applied only to the start value. | IM-F8, W7, oq-dom-highlighter | Shared per-step `preserved(v)` predicate in Assumptions; markup check stops on gap values, value/form checks continue; gap entries counted. Applied to `dom-matches-render-after-edits`, `equivalent-edit-paths-converge`, `element-line-end-br-after-lifecycle`, `ssr-hydration-value-roundtrip`, `set-range-text-textarea-parity`; `element-idempotent-value-and-reset` already generates preservation-safe values. |
| R-11 | Notification tests need a highlighter with `subscribe`. | IM-F10 | Shared test highlighter factory (`subscribe` plus `notify()`) in Assumptions; named in `restyle-never-changes-value`, `host-recovers-after-failed-restyle`, `highlighter-seam-multi-host`, `teardown-reinsert-microtask-race`. |
| R-12 | `dist-cjs-esm-render-equivalence` has an unstated fresh-build precondition. | IM-F11, oq-render-tokenizer | Test builds first or skips; property widened to "every `exports` target resolves" (new: `./min/*` under `require` missing); never an Antithesis target. |
| R-13 | D16 is reached only through an optional generator arm. | CB-D16, CB gap 13 | Adversarial-highlighter arm made mandatory in `dom-matches-render-after-edits`, emitting astral numeric entities (the oq probe's reproducer). |
| R-14 | D8 oracle could not fail (twin has no undo). | CB-D8, oq-undo-form | oq found the Chromium textarea clears its undo stack on `setRangeText`, so the twin is a valid oracle; follow-up Ctrl+Z added to `set-range-text-textarea-parity` as a reported sub-case. |
| R-15 | Undo property lacks non-history writes before an undo (C11), Ctrl/Cmd+Shift+Z (C18), element-level no-op steps (D6). | CB-C11, CB-C18, CB gaps 4, 5, 9 | `undo-redo-restores-value-and-selection` op alphabet gains `value=` and `form.reset()` with the resolved C11 model; redo uses `Control+y`; reported sub-cases for shift-redo, `setRangeText` before undo, and no-op edits. Targets gain D6. |
| R-16 | maxlength enforced on paths beyond typing is only an open question. | CB gap 10, CB-rank 13, oq-undo-form | Quantifier narrowed to the enforced paths (typing, `execCommand`, list Enter, format); documented unenforced paths excluded; list Enter and format ops added. |
| R-17 | Composition is the Android typing path; P2 underweights it; controlled echo missing. | W4, CB-C22, CB gap 14 | `composition-defers-restyle-and-recovers` P2 -> P1; controlled echo added as a reported sub-case there and as a listener choice in `reentrant-page-input-listener-edits`. Owner question added to the catalog. |
| R-18 | Extension isolated-world edits bypass the `execCommand` wrapper. | W6 | `equivalent-edit-paths-converge` gains a fourth path (unwrapped native `execCommand`), asserted on value and `FormData` with event count and undo steps reported; `script-edit-routing-by-active-element` P2 -> P1 (two probe-confirmed bypasses with the C8 shadow-root probe). |
| R-19 | Some properties have no search space and should not take Antithesis budget. | AF-F2, AF-F11, CB-5 | Run mode CI-only for 33 properties, including `equivalent-edit-paths-converge`. |
| R-20 | Over-investment in low-rank pure properties. | CB-5 | `escape-html-lossless` P1 -> P2; others already P2 and now CI-only; none removed. |
| R-21 | Bombadil owns three checks and no catalog property targets it; several properties can be restated as model-free page invariants. | W2, IM-F2, CB-5 | "Bombadil formulation" added to the Driver row of nine properties (`render-text-preserved`, `render-readback-is-a-projection`, `host-dom-only-spans-after-edits`, `restyle-never-changes-value`, `element-line-end-br-after-lifecycle`, `form-value-tracks-value-all-paths`, `validity-recomputed-on-every-write-path`, `maxlength-never-exceeded-no-split`, `element-readonly-disabled-toggle-state-model`). |
| R-22 | SUT-side suggestions are not implementable in a page as SDK calls. | IM-F1, CB-4 | Driver row marks `+SUT` with the channel: Node SDK for `trailing-whitespace-keeps-block-tokens` and `prism-adapter-output-inert`; page violation list for `restyle-never-changes-value`, `teardown-reinsert-microtask-race`, `programmatic-writes-fire-no-events-change-rule`. Promotion to catalog entries is part of Gap 6. |
| R-23 | Property changes from the open-question investigations. | oq-render-tokenizer, oq-robustness-safety, oq-dom-highlighter, oq-undo-form, oq-selection-lifecycle | Applied: `token-ranges-bounded-and-flat` split; `trailing-whitespace-keeps-block-tokens` widened to whitespace-only final lines; `incremental-lex-cost-proportional-to-edit` bound restated; `host-recovers-after-failed-restyle` adds history-cursor agreement; `prism-adapter-output-inert` and `host-dom-only-spans-after-edits` allow `title` on Prism token spans; `preview-markup-allowlist` exact class set; `ssr-markup-matches-client` strips the host tag; `programmatic-writes-fire-no-events-change-rule` change rule reworded ("user edit since focus and value differs") and new divergence; `form-reset-restore-default-semantics` restore via the prototype callback; `selection-range-clamping-parity` oracle split; `prism-load-failure-recovery` own-key readiness and inherited-name defect class; `element-reinsert-state-equals-fresh` "derived, not sticky"; `incremental-chain-equals-full` C13 closed and fragment-level triggers; `highlighter-seam-multi-host` count after a microtask; generator notes for `reentrant-page-input-listener-edits`, `element-early-props-match-textarea`, `two-hosts-state-isolation`, `validity-recomputed-on-every-write-path`, `maxlength-never-exceeded-no-split`. |
| R-24 | Open Questions lists out of sync with evidence files after investigation. | oq-*.md | Every property's list synced from its evidence file with exact tags; resolved questions dropped and their answers folded into the prose. Two tagged questions whose log entries sat under a differently titled heading got cross-reference entries (`incremental-chain-equals-full`: `EMPTY_ITEM`; `full-render-scales-on-hostile-large-input`: quadratic `marked` acceptance). |
| R-25 | Catalog-wide owner questions scattered across properties. | W8, CB-1, oq-*.md | File-level Open Questions rewritten: renderer-gap policy first, then highlighter contract, size/depth, textarea parity, page integrations, IME, leading newline, keyboard commands, undo stack, engine scope, Antithesis plumbing. |
| R-26 | Raise `highlighter-seam-multi-host` to P1 (C6 re-arm, D19 re-subscribe are live interleaving risks). | AF-F9 | Not applied. oq-dom-highlighter found the browser effect of D19 a self-healing transient; oq-selection-lifecycle found C6 reachable only through a highlighter that ignores unsubscribe and harmless. P2 stands; run mode Antithesis; the Prism loader-settle op goes into Gap 4. |
| R-27 | Correct the SUT analysis's provenance for tickets 08-11 (in `9d0b0d5^`, not `70de78a`). | W1, W3 | Not applied here (outside the synthesizer's write set). Flagged for the orchestrator: `sut-analysis.md` open question on the mobile tickets should cite `git show 9d0b0d5^:.scratch/long-form-editing/...`. |

### Gaps (queued for targeted discovery)

Sources per gap: Gap 1 CB-C19 and CB gap 1; Gap 2 CB gap 2; Gap 3 CB gap
3 and W4 (caret under echo); Gap 4 AF-F4, AF-F9 (Prism op), catalog
open question on `consistent(el)`; Gap 5 AF-F10, CB-C21; Gap 6 AF-F3, CB-4;
Gap 7 CB-C3, CB gap 7, W4; Gap 8 W3; Gap 9 CB-C4, CB-C10, CB gap 6, W5, the
line-end oq boundary; Gap 10 CB-C7, CB-C9, CB gap 8; Gap 11 CB gap 11; Gap
12 CB gap 12; Gap 13 W9.

### Biases (escalated to the human)

Sources: B1 AF-F1, AF-F2, IM-F1, W2, CB-4, CB-5; B2 W1, W3, W9 (drag-move,
autocorrect), CB-5 (engines); B3 W8, CB-1, AF-F8.

## Gaps for targeted discovery

1. `inFencedCode` and fence-closing differential (C19, A12, G-TOK-5,
   G-TOK-6). No property compares `inFencedCode(value, pos)` and the
   `processCode` closing-fence rule with `Lexer.lex` fenced `code` tokens.
   Focus: a Node differential over fences inside list items and
   blockquotes, indented (4+ spaces) fence-like lines, tilde fences, closers
   longer than the opener, closers with trailing spaces or tabs, backticks
   in a backtick info string, unclosed fences, and values that already
   contain the private-use probe character `inFencedCode` inserts. Oracle:
   whether a `marked` fenced `code` token holds the position, and whether a
   line of code is read as a closer.
   **Filled by** `fence-close-rule-agrees-with-marked`, `in-fenced-code-agrees-with-marked` (gap-fill, 2026-12-15).

2. Container child-offset mapping (G-TOK-7, A13, commits 06231ac,
   89bae94). Text preservation is checked end to end, but a mapping that
   puts a child token on the wrong line while keeping the text is
   invisible. Focus: a Node property that, for each child token of a
   blockquote or list item, the value slice at its text range equals the
   text `marked` reports for that child, with repeated child text on
   several lines, lazy continuation (`> a\nb`), `>\ta`, short list
   continuation indent, nested quotes and task items.
   **Filled by** `container-child-token-on-its-own-line` (gap-fill, 2026-12-15).

3. Caret preservation across re-style (`saveCaret`/`restoreCaret`,
   `findBoundary`, G-P-4, product failure class 4). The only caret property
   is after undo. Focus: a browser property that the character-offset
   selection is unchanged across a frame re-style, `restyleAll` from a
   highlighter install or notification, and a controlled `el.value =
   el.value` echo, with the selection inside a Text node, on the host
   element after a deletion (`(host, 1)`), and at the final-newline `<br>`.
   **Filled by** `caret-offsets-and-direction-survive-restyle` (gap-fill, 2026-12-15).

4. Combined stateful machine with a shared `consistent(el)` checker. Each
   browser property has its own op alphabet, but failures cross them.
   Focus: one `stateful.runAsync` machine over 1-3 hosts with the union
   alphabet (typing via `userEdit`, wrapped `execCommand`, `value=`,
   `setRangeText`, undo, redo, B/I/U, list Enter, reset, restore, attribute
   churn, remove and insert with 0-2 microtasks, highlighter install,
   notify and throw, a Prism adapter whose loader is a controllable promise
   with load-settle as an op, composition start/update/end/abandon, frame,
   task wait, optionally an unstubbed clock) and `consistent(el)` after
   every op: value vs string model, `FormData`, validity recomputation,
   `:state(empty)`, one line-end `<br>`, DOM equals render on preserved
   values, history cursor agreement. This is the Antithesis entry point.
   **Filled by** `combined-machine-consistent` (gap-fill, 2026-12-15).

5. Long-run accumulation bounds (C21). Slow failures need 500-5000 ops.
   Focus: a long browser leg of the Gap 4 machine with counters for
   `watchEdits` pending records (especially during a long composition),
   history entry count and retained bytes, cached `rendered` segment count
   vs block count, and subscriber count, each with an `Always` bound and a
   reachability count per growth source. The history bound depends on the
   C21 owner answer.
   **Filled by** `long-run-history-retention-bounded`, `long-run-host-resources-bounded` (gap-fill, 2026-12-15).

6. Coverage guards and SUT-side assertions as catalog entries. The catalog
   has no `Sometimes`/`Reachable` entries, so `Always` can pass vacuously.
   Focus: entries that prove the workload reached a scenario, each with
   its channel (Node SDK, Bombadil, or a Hegel run-level count): a frame
   fired between an edit and the next op; a highlighter notification
   landed while an edit was pending; remove then re-insert with 0 and with
   1 microtask; undo after a caret move with no task wait; a composition
   started with a frame queued; a Prism load settled after its host was
   removed; each full-lex trigger taken (`]:`, `<a `, empty item);
   `limitEdit` cut at a surrogate pair; `patchHost` skipped a write
   (ADR-022); a multi-line command folded by `scriptChanged`; a sequence
   entered a renderer-gap value; survival rate of each filter; grammar
   load followed by a notified re-style (G-L-4); teardown cancelled a
   pending frame (G-L-5). Also promote the five SUT-side suggestions
   (`tokenizer.ts:82` block not found, non-own loader call, rAF on a
   torn-down host, `change` after a script-only write, `applyPreview`
   write-back) to entries.
   **Filled by** `workload-interleaving-anchors`, `sut-path-reachability-anchors`, `sut-guard-assertions-node`, `sut-applypreview-writeback-always`, `sut-page-unreachable-guards` (gap-fill, 2026-12-15).

7. Composition undo grouping and input count (C3, ticket 10). A CDP-driven
   IME in Chromium gave 4 undo presses for one composition; no property
   asserts the grouping. Focus: a browser property that one committed
   composition is one undo step, no step holds a partial composition
   string, and one `input` is dispatched per commit (or the owner's
   alternative), under synthetic and, where available, CDP IME input.
   Depends on the C3 owner answer.
   **Filled by** `composition-one-undo-step-per-commit` (gap-fill, 2026-12-15).

8. Native undo coalescing (ticket 09). In Playwright WebKit (iPhone 15
   emulation) one native undo fired 3 `historyUndo` `beforeinput` events
   and emptied the field; `index.ts:565-581` calls `history.undo()` once
   per event with no coalescing. Focus: a browser property that N
   `historyUndo` `beforeinput` events delivered in one task undo exactly
   one step and two in separate tasks undo two, runnable in Chromium with
   synthetic events; a WebKit-native form if a WebKit driver is added
   (Bias B2).
   **Filled by** `native-undo-events-coalesce-per-task` (gap-fill, 2026-12-15).

9. Foreign writes to the host's children (C10, C4 `touchedSpan`
   under-report, `rendered` cache self-heal). Extensions, translation,
   frameworks and page scripts write into contenteditable hosts; no
   property states what must hold after. Focus: ops that insert a foreign
   element or Text node at a random offset, set `data` on an inner Text
   node, remove a span, or set `textContent` (including on a host removed
   and re-inserted in the same task, which today keeps 2 `<br>`), each
   followed by a frame and a typed edit; assert no foreign element remains
   after one frame, the value equals the visible text, form value,
   validity and history agree with it, and the next edit is not corrupted
   by the stale cache. Depends on the owner answer on support.
   **Filled by** `foreign-dom-write-converges-or-resyncs` (gap-fill, 2026-12-15).

10. Setup failure and command throw recovery (C7, C9). No op makes setup
    throw between listener registration and `ctx.onCleanup`, or makes a
    wrapped command throw. Focus: fault ops (a throwing
    `attachInternals`/`ctx.form` hook during setup, a page `input`
    listener that throws during `execCommand`, a command whose `run()`
    throws); assert `scriptChanged` resets, the next edit commits with one
    `input` and one history step, and observers and the `selectionchange`
    listener are exactly one or zero.
   **Filled by** `failed-setup-leaves-no-document-listeners`, `script-command-throw-keeps-host-and-page-consistent` (gap-fill, 2026-12-15).

11. Readonly and disabled gating of edit paths (speculative; inferred from
    code structure, not a finding). Focus: on a readonly or disabled host,
    do list Enter, B/I/U/K, Ctrl+Z/Y, `beforeinput historyUndo`, the
    `execCommand` handler and `setRangeText` change the value, history or
    form state, compared with a readonly or disabled textarea twin (script
    `setRangeText` works on a readonly textarea; user commands do not).
   **Filled by** `readonly-disabled-block-history-commands` (gap-fill, 2026-12-15).

12. Accessibility mirrors (G-E-9, product failure class 7). Focus:
    `placeholder`, `required` and `readonly` mirrored to
    `internals.ariaPlaceholder`, `ariaRequired` and `ariaReadOnly` under
    attribute churn, re-insert and form moves (read through
    `hostWithInternals`), and `:state(empty)` iff the value is empty
    across all write paths.
   **Filled by** `aria-mirrors-and-empty-state-track-attributes` (gap-fill, 2026-12-15).

13. Cross-document adoption (low). Moving a host into another document
    (iframe adoption, Document Picture-in-Picture): `doc` is captured at
    setup, the `execCommand` wrapper is per realm, and
    `requestAnimationFrame` comes from the old window. Focus: after
    adoption, typing, script edits, re-style and form participation still
    work, and the old window holds no live frame for the host. Not read in
    microtags and not probed.
   **Filled by** `adopted-host-keeps-working-across-documents` (gap-fill, 2026-12-15).

## Biases for the human

### B1. Antithesis reporting vs a Hegel CI suite

Evidence: `deployment-topology.md` says Node Hegel suites "gain little from
Antithesis and are better run in CI" and browser Hegel failures surface "as
test failures (TAP exit code), not as Antithesis assertions" (AF-F1, IM-F1,
W2). So none of the 50 properties reports as a named Antithesis property:
20 belong in CI, and 30 give one pass/fail bit per driver run, with no
`Sometimes` tracking. The only native bridge is Bombadil, which owns three
checks and drives trusted CDP input, and the catalog targeted nothing at it
(W2, CB-5). The refinements add driver and run-mode rows and Bombadil
formulations, but do not build the bridge.

Judgment needed: is the primary deliverable a Hegel property-test suite in
CI (what the request asked for), with Antithesis a later layer? Or should
effort move to a purpose-built harness page with Bombadil `always`
extractors and page-global violation lists (and possibly a driver that runs
each browser property as its own process) so that properties report to
Antithesis individually? The answer decides whether Gaps 4-6 are built now
and which topology question is closed.

### B2. Engine and input-modality scope

Evidence: every browser property uses synthetic input (`userEdit`,
dispatched keydowns with no default action, synthetic `CompositionEvent`)
in Chromium only (W1). The project's own deleted tickets measured defects
outside that frame: ticket 09 (WebKit native undo undoes 2-9 steps,
reproduced here: 3 `historyUndo` events, field emptied), ticket 10
(Android composition gives one undo step per letter), ticket 11
(autocorrect merges into the typing group). Drag-move is two `input`
events (two undo steps vs one in a textarea), and extension edits bypass
the wrapper (W6, W9). In Chromium, real native editing held in the probe,
so the script-path focus is justified there. Firefox and WebKit are not
exercised at all; C1 and the `Intl.Segmenter` fallback are
engine-dependent (CB-5).

Judgment needed: is Chromium-only a deliberate scope (then record the
limit and accept W3 as out of scope), or should the topology add a
Playwright WebKit and Firefox driver, which turns Gap 8 and parts of Gap 7
into WebKit-native and real-IME properties?

### B3. Owner-policy dependence and a confirmation-heavy catalog

Evidence: 40 of 50 properties target a known defect or code-reading
candidate (W8), so the catalog is partly a confirmation suite. The domains
of six properties change with one answer (renderer gap: fall back to
escaped plain text, or accept value changes and growth), and the per-step
`preserved(v)` filter of six more depends on it. Many oracles depend on
textarea-parity answers (`name` reactivity, `setRangeText` history, focus
theft, non-string values, NUL) that are tagged `(needs human input)`. P0
reflects defect value, so the nine P0s are mostly Node or deterministic
(AF-F8).

Judgment needed: answer the renderer-gap policy before the tests are
written (otherwise they are written twice: positive and boundary variants
now, re-scoped later), and decide whether the remaining budget should
confirm known defects or widen discovery (Gaps 1-3, 9 are discovery-type
gaps in areas with no known defect).

## Open Questions

- Lens uncertainties not resolvable from the repo: whether
  Chromium's entropy comes from Antithesis; whether the JS SDK can run in a
  page; whether Bombadil supports temporal operators beyond `always`,
  prior-state models, lifecycle ops, or non-Chromium engines; whether
  Antithesis can step JS-visible time or pause between a queued rAF and
  its run. These are carried in the catalog's last file-level question.
- Whether a second evaluation pass is needed depends on gap-fill size:
  Gaps 4-6 added a new category (Category 11, Antithesis harness and
  anchors), which per `property-evaluation.md` warrants re-evaluation. The
  gap-fill added 20 properties to the catalog (now 70); deduplication against
  the existing 50 found no merge. Done for the gap-fill properties: see
  "Second pass" below. The JS SDK half of the first bullet is now partly
  answered there (browser instrumentation unsupported; fallback API), and
  Bombadil's prior-state half is answered (one-step `now`/`next`).

## Second pass (gap-fill properties, 2026-12-15)

Single-agent pass over the 20 gap-fill properties and their joins with the
first 50. Lens notes are in the "Second pass" sections of
`antithesis-fit.md` (AF2), `coverage-balance.md` (CB2),
`implementability.md` (IM2) and `wildcard.md` (W2). Before the lenses,
every gap-fill evidence file got a standard `### Investigation Log` with
one entry per tagged question, and untagged questions were investigated
(code, README, ADRs, the deleted owner tickets 09 and 10, `docs/bombadil.md`,
the Antithesis SDK docs, the `faults/` corpus, throwaway probes under
`scratchpad/oq6/`). Catalog Open Questions now mirror the evidence files.

Counts: 14 Refinements (all applied), 6 Gaps (for a future pass), 0 new
Biases.

### Refinements (applied)

| # | Source | Change |
|---|---|---|
| R2-1 | AF2-F1 | `composition-one-undo-step-per-commit` run mode CI + Antithesis -> CI-only; open question tagged partial from ticket 10; the `input`-count question resolved by the same ticket. |
| R2-2 | AF2-F2, W2-F4 | `adopted-host-keeps-working-across-documents` run mode Antithesis -> CI-only; cause confirmed (`src/serialize.ts:16`, `:18`); cause question removed. |
| R2-3 | AF2-F3, IM2-F1 | Page channel: fallback-API relay with a `hit: false` declaration per message; optional global hook in `src/` instead of a published helper module. Catalog Category 11 paragraph, Assumptions, anchor and `sut-*` entries, file-level question on instrumentation. |
| R2-4 | AF2-F4, AF2-F5, IM2-F3 | `combined-machine-consistent`: foreign-write and setup-fault ops added to the alphabet (spec only), one-step Bombadil forms of checks 1 and 5, implementation state in Driver; relay timing question tagged partial. |
| R2-5 | IM2-F5 | `caret-offsets-and-direction-survive-restyle` P1 -> P2; offsets asserted, direction a reported boundary variant (README: `selectionDirection` unsupported). |
| R2-6 | IM2-F2 | `sut-guard-assertions-node` G1 restated as `Unreachable` on `at !== offset`; the later-copy question resolved (0 of 100,000 probe values found a block off `offset`). |
| R2-7 | W2-F1, AF2-F6 | `script-command-throw-keeps-host-and-page-consistent`: the SUT's own render throw on a CRLF insert added as a trigger; its open question resolved (no page patch needed). |
| R2-8 | W2-F2 | `failed-setup-leaves-no-document-listeners` broadened to any throw before `ctx.onCleanup` (first render, D4) plus a re-insert clause; both questions resolved. |
| R2-9 | W2-F3 | `in-fenced-code-agrees-with-marked`: out-of-range clause; the column-0 question widened to every container-prefix position (list continuation indent included); the fence-line question tagged partial. |
| R2-10 | evidence | `fence-close-rule-agrees-with-marked`: indented-code clause (two fault reports); the `` ```a`b `` pin resolved (in the generators). |
| R2-11 | evidence | `container-child-token-on-its-own-line`: multi-line children added to clause (c) (20,000 probe values, 0 mismatches); question resolved. |
| R2-12 | evidence | `foreign-dom-write-converges-or-resyncs`: clause (5) fails (a removed line-end `<br>` drops the next final newline); adopt-or-revert resolved by ADR-019. |
| R2-13 | evidence | `readonly-disabled-block-history-commands` and `native-undo-events-coalesce-per-task`: questions resolved from the README and tagged partial from ticket 09 respectively; fault reports cited. |
| R2-14 | CB2-F1, W2-F4 | Long-run properties: Hegel results and implementation state recorded (history Node half 400 cases; host resources 150 cases with two exclusions); empty Text nodes added to Targets; relationships notes for the render-throw site, the ADR-022 skip and the re-insert hijack. |

Catalog Overview counts after the pass: 45 CI-only, 21 Antithesis, 4 CI +
Bombadil (the CI + Antithesis mode is gone); priorities P0 10, P1 34, P2 23,
P3 3.

### Gaps (for a future pass; no discovery run here)

1. Implement the anchors and guards: A1-A16 counters and S/G/U sites in
   `test/hegel/machine.ts` and the relay with declarations (CB2-F1,
   AF2-F3).
2. Add the foreign-write, setup-fault, adoption and script-throw ops to
   `test/hegel/machine.ts` with mask entries (IM2-F3).
3. Build the element half of `long-run-history-retention-bounded`
   (IM2-F4).
4. Write a fault report for the handler-throw path (W2-F1): a CRLF
   `execCommand` insert whose render throws strands the edit with no page
   fault. Not written here because `faults/` was out of scope.
5. Map the 48 uncited reports in `faults/` to catalog properties, and add
   properties where none fits (CB2-F3).
6. Re-check the remaining file-level owner questions against the README
   and the deleted tickets (this pass found answers there for three
   property-level ones), and resolve the topology wording on Hegel entropy
   and demo versus harness page left from the self-review.

Also for the owner, not a property: the README contradicts itself on
whether a single-character script insert groups with typing (W2-F5).

### Biases

None new. The CDP IME feasibility check (`newCDPSession` plus
`exposeFunction`) strengthens the evidence for B2; B1 and B3 stand.
