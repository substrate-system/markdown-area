---
sut_path: /Users/nick/code/markdown-area
commit: 6303358f0869e3139974917eac4d78fa5091076b
updated: 2026-12-15
external_references: []
---

# Property Relationships

Clusters of catalog properties that share code paths, root causes or
failure mechanisms, with suspected dominance and dependency. Flagged during
synthesis; not deeply verified. Defect ids refer to `sut-analysis.md`
section 6. Updated 2026-12-15 after evaluation (`evaluation/synthesis.md`):
driver and run mode per property now live in the catalog Overview.
Extended 2026-12-15 with the 20 gap-fill properties (70 in all).

## Renderer text gap -> value corruption chain

Properties: render-text-preserved, render-readback-is-a-projection, restyle-never-changes-value, ssr-markup-matches-client, ssr-hydration-value-roundtrip, full-render-scales-on-hostile-large-input

Notes: One root cause (D1, D2, reference links) seen at five depths:
the pure renderer, its repeated application, the element's re-style, the
server render, and hydration. `render-text-preserved` dominates the rest
for preserved values: if `text(renderPreview(v)) === v` for every value,
`render-readback-is-a-projection` holds trivially and the value half of
`restyle-never-changes-value` holds. The reverse does not hold:
readback-idempotence is the weaker promise that survives documented gaps.
`full-render-scales-on-hostile-large-input` sees the same growth as a
size effect. One owner decision (fall back to escaped plain text, or
accept value changes, and whether growth is allowed) sets the domain of all
six. The same decision sets the shared per-step `preserved(v)` predicate
that gates the markup oracle of `dom-matches-render-after-edits`,
`equivalent-edit-paths-converge`, `element-idempotent-value-and-reset`,
`element-line-end-br-after-lifecycle`, `ssr-hydration-value-roundtrip` and
`set-range-text-textarea-parity`; a gap entered mid-sequence is counted, not
reported as an element failure.

## Block discovery skip (C14)

Properties: trailing-whitespace-keeps-block-tokens, format-shortcut-yields-recognized-token, blocks-tile-value, list-enter-continuation-matches-marked, sut-guard-assertions-node

Notes: `lexBlocks` silently skips a block whose `raw` `marked` rewrote
(`src/tokenizer.ts:82`); only final `list` and `html` blocks are affected
(a trailing space or tab, or a whitespace-only final line after an HTML
comment). `trailing-whitespace-keeps-block-tokens` is the
suspected root of every `format-shortcut-yields-recognized-token` failure
seen so far (all had a trailing space in a final list). Tiling still holds
when the skipped block is at the value end, so `blocks-tile-value` does not
dominate this cluster. The list-Enter count oracle reads `marked`
directly and is unaffected, but a tokenizer-based count would be.

## Tokenizer offsets feeding patch, highlighter and incremental render

Properties: token-ranges-bounded-and-flat, blocks-tile-value, incremental-chain-equals-full, incremental-lex-cost-proportional-to-edit, dom-matches-render-after-edits, render-total-on-hostile-input, fence-close-rule-agrees-with-marked, in-fenced-code-agrees-with-marked, container-child-token-on-its-own-line

Notes: All consume offsets reconstructed by `indexOf(raw)` and the
container line maps (`buildLineMap`, `mapStrippedOffset`). Tiling
(`blocks-tile-value`) is a precondition for `patchHost`'s block diff, so a
tiling failure would surface as a `dom-matches-render-after-edits` failure.
`incremental-chain-equals-full` and `incremental-lex-cost-proportional-to-edit`
are the correctness and cost faces of the same `retokenizeBlocks` boundary
rules. Out-of-range tokens (D3) reach the highlighter code slice and
`inFencedCode`.

## Patch accounting and DOM convergence

Properties: dom-matches-render-after-edits, host-dom-only-spans-after-edits, element-idempotent-value-and-reset, element-line-end-br-after-lifecycle, equivalent-edit-paths-converge, composition-defers-restyle-and-recovers, foreign-dom-write-converges-or-resyncs, caret-offsets-and-direction-survive-restyle

Notes: Shared path: `applyPreview` -> `rerenderSegments` ->
`watchEdits`/`touchedSpan` -> `patchHost` (`textLength`, `findBoundary`) ->
`keepLineEnd`, with `rendered = next` stored even when the write is
skipped (no self-heal). Suspected dominance: `dom-matches-render-after-edits`
together with `preview-markup-allowlist` implies
`host-dom-only-spans-after-edits` for preserved values; the latter still
earns its place on gap values and as a canary. `element-idempotent-value-and-reset`
is the minimality side (no write when equal) of the same ADR-022 rule whose
correctness side is `dom-matches-render-after-edits`. The CRLF doubling in
`equivalent-edit-paths-converge` is partly a `patchHost` CR miscount, the
same class as D14 and D16 `textLength` miscounts.

## Markup safety surfaces

Properties: preview-markup-allowlist, escape-html-lossless, host-dom-only-spans-after-edits, ssr-markup-matches-client, ssr-hydration-value-roundtrip, prism-adapter-output-inert

Notes: `escape-html-lossless` is a precondition of `preview-markup-allowlist`
(the renderer and serializer share `escapeHtml`, so patch comparisons cannot
detect its bugs). SSR output is `renderPreview` of the normalized value, so
the allowlist half of `ssr-markup-matches-client` is dominated by
`preview-markup-allowlist` unless `render` adds attributes. The Prism adapter
is the one surface where markup bypasses the allowlist by design (ADR-021).

## Render fault containment

Properties: render-total-on-hostile-input, host-recovers-after-failed-restyle, full-render-scales-on-hostile-large-input, restore-nbsp-terminates, prism-load-failure-recovery, script-command-throw-keeps-host-and-page-consistent

Notes: No try/catch around `applyPreview` (`src/index.ts:132`). A failure of
`render-total-on-hostile-input` (D4 depth overflow, D5 throwing highlighter)
is the trigger that `host-recovers-after-failed-restyle` needs in the
browser; the two are the cause and consequence halves. The consequence
half now also requires the history cursor to agree with the value after a
throw, which undo and redo break (the cursor moves first). Hangs
(`restore-nbsp-terminates`, superlinear families in the scale probe) are
the non-throwing variants of the same missing containment. Second pass
(2026-12-15): the same throw has a third site, the script-edit handler's
rebuild (`src/index.ts:631-635`), reached by a CRLF `execCommand` insert;
there it escapes to the page's caller and strands the edit, so
`render-total-on-hostile-input` (D4, D5) is also the no-page-fault trigger
of `script-command-throw-keeps-host-and-page-consistent` and of the
first-render leak in `failed-setup-leaves-no-document-listeners`.

## Undo history: pure stack and element integration

Properties: history-model-agreement-stateful, history-grouping-clock-window, history-push-purity-noop-and-aliasing, undo-redo-restores-value-and-selection, formatting-shortcut-toggle-involution, validity-recomputed-on-every-write-path, set-range-text-textarea-parity, native-undo-events-coalesce-per-task, long-run-history-retention-bounded

Notes: The pure properties are preconditions for the element property:
a model disagreement in `UndoHistory` makes `undo-redo-restores-value-and-selection`
fail for reasons unrelated to selection. No-op pushes (D6) come from
`applyListEdit` and `executeFormat`, which also feed the formatting
involution's "one Ctrl+Z restores" check. The undo path
(`applyHistoryEntry`) skips `updateValidity` (D7), and `setRangeText` sits
outside history (D8), so those two properties fail on the same path from
a different side.

## Write-path bookkeeping divergence

Properties: form-value-tracks-value-all-paths, validity-recomputed-on-every-write-path, programmatic-writes-fire-no-events-change-rule, form-reset-restore-default-semantics, reentrant-page-input-listener-edits, maxlength-never-exceeded-no-split, restyle-never-changes-value, equivalent-edit-paths-converge

Notes: One failure mechanism: each write path (`commitInput`,
`applyHistoryEntry`, setters, `setRangeText` shim, reset/restore callbacks,
`applyListEdit`, `executeFormat`, the rAF re-style) updates a different
subset of form value, validity, `valueAtFocus`, history and the limit check
(`sut-analysis.md` 5.5). D7-D11 and C20 are instances. A shared
`consistent(el)` checker after every op would exercise all eight at once.
`reentrant-page-input-listener-edits` (D11) is the re-entrancy variant of
`form-value-tracks-value-all-paths`.

## Input normalization and textarea parity on entry

Properties: value-setter-coercion-and-normalization, element-early-props-match-textarea, ssr-hydration-value-roundtrip, form-reset-restore-default-semantics, element-idempotent-value-and-reset, dom-matches-render-after-edits

Notes: `normalizeAndTrim` and `normalizeNewlines` are applied differently
per entry path (setter, pre-upgrade accessor, `extractDefault`, reset,
restore). The leading-newline double drop (D15), non-string throw (D13) and
NUL loss (D14, in `patchHost` parsing) recur across these properties. A
single owner decision on the leading newline (followup 01) changes the
oracle of four of them.

## Document-global selection and focus

Properties: two-hosts-state-isolation, set-range-text-textarea-parity, selection-range-clamping-parity, undo-redo-restores-value-and-selection, script-edit-routing-by-active-element, maxlength-never-exceeded-no-split

Notes: All read or write the single document selection through
`saveCaret`/`restoreCaret` and the per-host `lastSelection` kept by
`selectionchange`. D12 (focus theft, offset-0 `setRangeText`) and C11
(stale `lastSelection`) are the shared mechanisms. `limitEdit` reads the
same selection to find what an edit replaced, so a stale selection can
also show up as a maxlength cut in the wrong place.

## Keyboard commands vs the tokenizer

Properties: list-enter-continuation-matches-marked, formatting-shortcut-toggle-involution, format-shortcut-yields-recognized-token, maxlength-never-exceeded-no-split, in-fenced-code-agrees-with-marked

Notes: The Enter and B/I/U handlers decide structure with local regexes or
adjacent-character checks instead of `marked`. D17 and D18 are instances;
both properties carry the same owner question (regex convenience vs
`marked` as source of truth). The over-`maxlength` unwrap refusal links the
formatting property to the maxlength one.

## Lifecycle teardown and re-setup

Properties: teardown-reinsert-microtask-race, element-reinsert-state-equals-fresh, element-readonly-disabled-toggle-state-model, element-line-end-br-after-lifecycle, highlighter-seam-multi-host, composition-flag-never-stuck, failed-setup-leaves-no-document-listeners, adopted-host-keeps-working-across-documents, sut-page-unreachable-guards

Notes: Shared path: microtags' one-microtask `onCleanup`, `wasSetUp`
re-setup, `updateEditable`/`ownTabindex`, and `keepLineEnd` on re-setup.
`teardown-reinsert-microtask-race` (resources) and
`element-reinsert-state-equals-fresh` (observable state) are the two halves
of "re-insert equals fresh"; `element-readonly-disabled-toggle-state-model`
overlaps the tabindex part (C5). Re-insert is also one of the exits that
should reset a stuck `composing` flag.

## Global highlighter seam

Properties: highlighter-watcher-unsubscribe-during-notify, highlighter-seam-multi-host, teardown-reinsert-microtask-race, restyle-never-changes-value, dom-matches-render-after-edits, prism-load-failure-recovery

Notes: `useHighlighter` iterates a `[...watchers]` snapshot (D19).
`highlighter-watcher-unsubscribe-during-notify` is a suspected
precondition of the no-leak halves of `highlighter-seam-multi-host` and
`teardown-reinsert-microtask-race` (C6: a torn-down host re-subscribes and
re-arms a frame). Every notification triggers `restyleAll` in every host,
which is what turns renderer gaps into value growth in
`restyle-never-changes-value`. Investigation found the browser effect of
D19 a self-healing transient and C6 reachable only through a highlighter
that ignores unsubscribe (harmless in probe), so the no-leak halves are
lower risk than first suspected.

## Prism adapter

Properties: prism-adapter-output-inert, restore-nbsp-terminates, prism-load-failure-recovery

Notes: All three live in `src/prism.ts`. `restoreNbsp` is shared by the
text-preservation half of `prism-adapter-output-inert` and by
`restore-nbsp-terminates` (C15); the per-instance readiness map is shared
by the load-failure property and the null-before-load behavior of the
output property.

## IME composition

Properties: composition-defers-restyle-and-recovers, composition-flag-never-stuck, maxlength-never-exceeded-no-split, undo-redo-restores-value-and-selection, reentrant-page-input-listener-edits, composition-one-undo-step-per-commit, long-run-host-resources-bounded

Notes: No rewrite while composing (C2) and recovery after an abandoned
composition (C1) of the same `composing` flag; both are now `Always`
checks (the second with a `Sometimes` anchor). Composition also feeds the
maxlength branch (C2) and creates one undo step per intermediate string
(C3, confirmed with a CDP IME, queued as a gap). A controlled framework
echoing `el.value` from its `input` listener writes under the IME on every
update, which links this cluster to `reentrant-page-input-listener-edits`.

## Script edit wrapper

Properties: script-edit-routing-by-active-element, equivalent-edit-paths-converge, reentrant-page-input-listener-edits, teardown-reinsert-microtask-race, script-command-throw-keeps-host-and-page-consistent

Notes: `src/script-edit.ts` wraps `Document.prototype.execCommand` once and
routes by `document.activeElement`; the handler rebuilds the value from the
command argument (the CRLF doubling), sets `scriptChanged` (C9), and runs
inside page `input` listeners (D11). The teardown property checks the
wrapper is installed once across re-setups. Two probe-confirmed bypasses
skip the fold entirely: a host in a page-owned shadow root (C8) and an
extension's isolated world calling the native `execCommand` (one
multi-line insert gives 5 `input` events and a dead undo step).

## Build parity

Properties: dist-cjs-esm-render-equivalence, render-text-preserved, ssr-markup-matches-client

Notes: If `dist-cjs-esm-render-equivalence` holds, the Node properties run
against the `src/` bundle transfer to published builds; if it fails, every
Node property should also run against `dist/`. The property now also checks
that every `exports` target resolves (`./min/*` under `require` does not).

## Antithesis-run set and the shared checker

Properties: dom-matches-render-after-edits, restyle-never-changes-value, host-recovers-after-failed-restyle, composition-defers-restyle-and-recovers, composition-flag-never-stuck, undo-redo-restores-value-and-selection, form-value-tracks-value-all-paths, validity-recomputed-on-every-write-path, reentrant-page-input-listener-edits, teardown-reinsert-microtask-race, element-reinsert-state-equals-fresh, two-hosts-state-isolation, highlighter-seam-multi-host, combined-machine-consistent

Notes: The 13 properties with run mode Antithesis. Their failing schedules
cross each other's op alphabets (a notification during a pending edit
during an undo of a re-inserted host), so the evaluation queued one
combined stateful machine with a shared `consistent(el)` checker as a gap.
The per-property tests stay as focused CI tests; the machine is the
Antithesis entry point. The Bombadil formulations (form value, validity,
line-end `<br>`, element walk, maxlength, well-formed value) are the only
checks that report to Antithesis natively.

## Combined machine and its legs

Properties: combined-machine-consistent, long-run-history-retention-bounded, long-run-host-resources-bounded, workload-interleaving-anchors, sut-path-reachability-anchors, dom-matches-render-after-edits, restyle-never-changes-value, host-dom-only-spans-after-edits, form-value-tracks-value-all-paths, validity-recomputed-on-every-write-path, element-line-end-br-after-lifecycle, undo-redo-restores-value-and-selection, maxlength-never-exceeded-no-split, element-readonly-disabled-toggle-state-model, two-hosts-state-isolation, teardown-reinsert-microtask-race, highlighter-seam-multi-host, composition-defers-restyle-and-recovers

Notes: `combined-machine-consistent` folds the per-step invariants of the
thirteen focused browser properties listed after it (two-hosts isolation
minus selection, teardown counts only, readonly state only) into one
`consistent(el)` checker; those properties stay as focused CI tests and the
machine is the Antithesis entry point. The two long-run properties are legs
of the machine (the same ops at 500-5000 steps with checkpoints), and
`workload-interleaving-anchors` guards it against vacuity: A2, A9, A13 and A14
have exact SUT-side twins in `sut-path-reachability-anchors`. A failure of a
focused property is expected to fail the machine too, so the machine's
known-defect mask is the cross-link: each masked defect names the focused
property that owns it.

## SUT-side assertion suggestions

Properties: sut-guard-assertions-node, sut-applypreview-writeback-always, sut-page-unreachable-guards, sut-path-reachability-anchors, trailing-whitespace-keeps-block-tokens, blocks-tile-value, prism-load-failure-recovery, restyle-never-changes-value, render-text-preserved, teardown-reinsert-microtask-race, programmatic-writes-fire-no-events-change-rule

Notes: The three guard entries are the suggested in-`src/` companions of the
focused properties named above (`sut-guard-assertions-node` of
`trailing-whitespace-keeps-block-tokens`, `blocks-tile-value` and
`prism-load-failure-recovery`; `sut-applypreview-writeback-always` of
`restyle-never-changes-value`, the cause-side view of the renderer gap in
`render-text-preserved`; `sut-page-unreachable-guards` of
`teardown-reinsert-microtask-race` and
`programmatic-writes-fire-no-events-change-rule`). All share one owner
decision (build-flagged instrumentation in `src/`) and one channel
(`window.__violations` and `window.__reached` in the page, the Node SDK in
Node). The workload-side `sut-path-reachability-anchors` shares that channel.

## Caret, selection direction and foreign writers

Properties: caret-offsets-and-direction-survive-restyle, foreign-dom-write-converges-or-resyncs, undo-redo-restores-value-and-selection, two-hosts-state-isolation, dom-matches-render-after-edits

Notes: `restoreCaret` rebuilds a forward Range after every re-style, so a
backward selection flips whenever a notification lands (the only re-style the
user did not cause). A foreign write between edits is the other way the host
and the cached render disagree: nothing schedules a re-style or commit for it,
so the next re-style can discard or keep it by accident, and the selection
sits in nodes the cache does not know.

## Input gating, undo coalescing and accessibility mirrors

Properties: readonly-disabled-block-history-commands, native-undo-events-coalesce-per-task, composition-one-undo-step-per-commit, aria-mirrors-and-empty-state-track-attributes, element-readonly-disabled-toggle-state-model, undo-redo-restores-value-and-selection

Notes: `beforeinput` is the shared seam: the history handler runs once per
event with no readonly or disabled gate and no coalescing, so one native
undo that fires several events undoes several steps and a synthetic one runs
on a locked host. `composition-one-undo-step-per-commit` is the same
"history grows per event" shape on the input side (C3).
`aria-mirrors-and-empty-state-track-attributes` shares the attribute observer
with `element-readonly-disabled-toggle-state-model` and reads the same
state tuple.

## Cross-document hosts and setup faults

Properties: adopted-host-keeps-working-across-documents, failed-setup-leaves-no-document-listeners, teardown-reinsert-microtask-race, script-edit-routing-by-active-element, element-idempotent-value-and-reset, long-run-host-resources-bounded

Notes: Setup captures `document` and registers `selectionchange` and the
`execCommand` wrapper per realm; a host that changes document keeps the old
listener, and a setup that throws keeps what it registered before
`ctx.onCleanup`. Both leave resources teardown does not know about. A
throwing wrapped command (`script-command-throw-keeps-host-and-page-consistent`)
is the same missing-recovery shape on the edit path. Second pass
(2026-12-15): the adoption failure's main cause is realm-bound
`instanceof` in `serializeNodes` (`src/serialize.ts:16`, `:18`), which
makes `patchHost`'s ADR-022 skip (`element-idempotent-value-and-reset`'s
mechanism) swallow every write; and a failed setup's never-aborted host
listeners run before a re-inserted host's new setup, which ties
`failed-setup-leaves-no-document-listeners` to
`teardown-reinsert-microtask-race` (exactly one live setup) as a second
way to break it. The ADR-022 skip also explains
`long-run-host-resources-bounded`'s empty Text node: an empty node
serializes to `''` and "matches".
