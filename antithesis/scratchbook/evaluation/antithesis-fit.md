---
sut_path: /Users/nick/code/markdown-area
commit: 6303358f0869e3139974917eac4d78fa5091076b
updated: 2026-12-15
external_references: []
---

# Evaluation: Antithesis Fit

Lens: does each property need a state space deterministic tests cannot
cover, and does its assertion type match the testing mode? Inputs read:
`property-catalog.md`, `sut-analysis.md` (sections 4, 5.6, 8, 9),
`deployment-topology.md`, `existing-assertions.md`, and the evidence files
named below. No external references (user answered "just this directory").

## Premise that shapes every verdict

This SUT is a single-threaded browser library. There is no network, no
node, no process to kill. The only "faults" are event orderings (rAF vs
edit vs `selectionchange` vs MutationObserver vs the teardown microtask vs
Prism promise settle), long operation sequences, and hostile data. Three
facts from the topology and catalog limit what Antithesis adds:

1. Hegel in the browser runs as wasm and "surfaces as test failures (TAP
   exit code), not as Antithesis assertions" (deployment-topology,
   Assumptions). Every `Always`/`Sometimes` in the catalog is therefore
   notional under Antithesis: nothing reaches the Antithesis assertion
   catalog, so no `Sometimes` reachability report and no per-property
   triage. Only Bombadil (`always`) and SDK calls in the page bundle report
   natively, and `existing-assertions.md` says there are none in `src/`.
2. The orderings are chosen by the workload (Hegel op strings with
   "0-2 awaits between ops"), not discovered by Antithesis. Antithesis can
   perturb Chromium's real scheduling a little, but the main combinatorial
   engine is Hegel's generator, which is just as available in CI. Antithesis
   adds long wall-clock budget, replay of a failing seed, and (uncertain)
   scheduling jitter.
3. JS inside the page is not instrumented for coverage, so Antithesis
   cannot steer toward new branches in `src/`. The search is blind except
   for what the generator biases do.

Consequence: Antithesis budget is justified only for properties whose
failing schedule is an interleaving the generator must choose among many
possibilities. Everything else is a Hegel test that should run in CI.

## Classification of all 50 properties

### Deterministic Node/unit territory (run in CI, not Antithesis budget)

Pure functions of a string or a pure model with a stubbed clock. No
interleaving exists; failure is a function of the input, found by case
count, not by scheduling. The topology already says Node suites "gain
little from Antithesis".

- render-text-preserved, render-readback-is-a-projection,
  ssr-markup-matches-client, dist-cjs-esm-render-equivalence (a build
  check, not even a property test), token-ranges-bounded-and-flat,
  blocks-tile-value, trailing-whitespace-keeps-block-tokens,
  render-total-on-hostile-input (depth sweep is a deterministic scan),
  preview-markup-allowlist, escape-html-lossless (a tiny unit property),
  prism-adapter-output-inert, restore-nbsp-terminates (deterministic hang
  on a crafted string),
  history-model-agreement-stateful, history-grouping-clock-window (clock is
  stubbed by the test, so it is a table of dt values),
  history-push-purity-noop-and-aliasing (its own Antithesis Angle says
  "None beyond op orderings; pure logic"),
  highlighter-watcher-unsubscribe-during-notify (synchronous, snapshot
  semantics, D19 reproduces in one call),
  incremental-chain-equals-full, incremental-lex-cost-proportional-to-edit.
- full-render-scales-on-hostile-large-input is worse than neutral:
  wall-clock time ratios under Antithesis's simulated/slowed time are noisy.
  Keep it in CI, or assert on lexed-block or work counters instead of ms.
- prism-load-failure-recovery: Node, but its state space is
  loader-settle ordering vs highlight calls. It is a small model with a
  finite set of loader behaviors; exhaustive enumeration in CI covers it.

That is 21 of 50. Of these, 5 are P0 (render-text-preserved,
render-readback-is-a-projection, preview-markup-allowlist,
history-model-agreement-stateful, and the allowlist's relatives). The
catalog's P0 label means "defect value", not "Antithesis value"; the two
should not be conflated when allocating search time.

### Browser properties that are still mostly deterministic

Single-call or short-sequence behaviors where a textarea twin or a string
model decides correctness and ordering does not matter beyond "wait a
task": run in tapout, good Hegel tests, little Antithesis gain.

- value-setter-coercion-and-normalization, selection-range-clamping-parity,
  set-range-text-textarea-parity, formatting-shortcut-toggle-involution,
  format-shortcut-yields-recognized-token,
  list-enter-continuation-matches-marked, element-early-props-match-textarea,
  ssr-hydration-value-roundtrip, form-reset-restore-default-semantics,
  element-idempotent-value-and-reset, element-line-end-br-after-lifecycle,
  element-readonly-disabled-toggle-state-model, maxlength-never-exceeded-no-split,
  programmatic-writes-fire-no-events-change-rule, script-edit-routing-by-active-element.

That is 15. Several have a long-op-sequence component (line-end br across
lifecycle, readonly toggle model, programmatic writes) where longer runs
help, but a single shared `consistent(el)` checker applied inside the
stateful machine below covers them.

### Real Antithesis fit (ordering-dependent, long-sequence)

The remaining 14 are where the failing schedule is a choice among
interleavings or a long accumulation: 

- dom-matches-render-after-edits (P0): edit landing between queued rAF and
  its run; sync `applyPreview` paths racing the frame; C4 `touchedSpan`.
- restyle-never-changes-value (P0): highlighter notifications interleaved
  with pending edits and frames. The strongest fit in the catalog.
- host-recovers-after-failed-restyle: throw schedules vs rAF vs `value=`
  vs undo; stale `rendered` cache.
- composition-defers-restyle-and-recovers (C2: a frame queued before
  `compositionstart`) and composition-flag-never-stuck (C1).
- teardown-reinsert-microtask-race: remove/re-insert gap in 0/1/2
  microtasks vs in-flight rAF, notify and Prism load.
- highlighter-seam-multi-host: hosts joining and leaving across notify and
  load settle.
- undo-redo-restores-value-and-selection (P0): the explicit
  await-between-caret-move-and-edit axis (none/microtask/task/rAF).
- form-value-tracks-value-all-paths (P0), validity-recomputed-on-every-write-path
  (P0): large op alphabets with awaits.
- reentrant-page-input-listener-edits, two-hosts-state-isolation,
  equivalent-edit-paths-converge, element-reinsert-state-equals-fresh.

## Findings

### F1 (catalog-wide): Assertion types are notional; browser Hegel does not report to Antithesis

Properties: all 30 browser properties, catalog summary line "The assertion
type names the Antithesis SDK assertion the check maps to".

The catalog treats `Always`/`Sometimes` as SDK assertions, but
deployment-topology Assumptions states browser Hegel under Antithesis
reports only through TAP exit code. A failing property becomes one pass/fail
bit for the driver, not a named property with its own triage, moments or
Sometimes tracking. Only 49 of 50 properties are `Always` anyway; the one
`Sometimes` can never report as such.

Suggested action: choose a reporting bridge explicitly: (a) a driver script
in the test template that runs each Hegel property as its own process and
emits one `assert_always` per property (via the JS SDK from the Node side),
or (b) move the shared invariants (`consistent(el)`: value vs model,
FormData, validity, `:state(empty)`, one `<br>`, DOM equals render) into
the Bombadil spec as `always` extractors, where reporting is native and
exploration is action-driven rather than op-string-driven. (b) fits
"event orderings in one browser" best; Bombadil already owns three of
these checks.

### F2 (catalog-wide): Search budget is spread over properties with no search space

Roughly 36 of 50 properties are deterministic (Node pure, or short browser
cases with a twin). Putting them under Antithesis spends budget on inputs
that tapout/Node already cover cheaply, and the catalog's own Antithesis
Angle for several is "input variety only" or "None".

Suggested action: tag each property with a run mode (CI-only vs Antithesis)
in the catalog. Proposed Antithesis set: the 14 above, folded into two or
three stateful Hegel machines (see F4) plus Bombadil. Keep the rest as CI
Hegel tests. Node suites stay in `test:hegel:node` per the topology.

### F3 (catalog-wide): No reachability anchors; `Always` can pass vacuously

The catalog has 49 `Always` and 1 `Sometimes`. Under a search tool,
unanchored `Always` over a stateful op alphabet can hold simply because the
interesting interleaving was never produced. Several browser properties
discard cases (`tc.assume` in equivalent-edit-paths-converge drops
renderer-gap values; maxlength precondition "did not start over the limit";
"preserved values" filters in dom-matches-render and element-idempotent).

Suggested action: add `Sometimes` companions that prove the scenario was
reached, and fail the run if not:

- a frame fired between an edit and the next op (rAF landed mid-sequence);
- a highlighter notification landed while an edit was pending;
- remove then re-insert with 0 microtasks between them, and again with 1;
- an undo ran after a caret move with no task wait;
- a composition started with a frame already queued;
- a Prism load settled after its host was removed;
- a case survived each `assume` filter at a minimum rate.

These are the real Antithesis assertions for this SUT. Note the catalog's
suggested SUT-side assertions are all `Always`/`Unreachable`; the SUT-side
reachability set (`Sometimes` in `applyPreview` after a pending notify,
`restyleAll` after teardown) is absent.

### F4 (catalog-wide): Missing combined stateful machine; per-property harnesses split the interleaving space

Each browser property defines its own small op alphabet. The interesting
failures cross them (a notification during a pending edit during an undo of
a reinserted host). The analysis (section 8, generator 4) already proposes
`consistent(el)` after every op, and the catalog Open Questions ask for it.

Suggested action: make one shared `hegel.stateful.run` machine the
Antithesis entry point: ops {type via `userEdit`, execCommand, `value=`,
`setRangeText`, undo, redo, format, list Enter, reset, attribute churn,
remove/insert with k microtasks, highlighter install/notify/throw,
composition start/end/abandon, frame, wait-task}, 1-3 hosts, `consistent(el)`
after each op. The per-property tests stay as focused CI tests with narrow
oracles. This also makes the 60 s tapout limit (Open Question 5) less
binding: Antithesis runs the machine for hours, not tapout for 60 s.

### F5 (property-specific): composition-flag-never-stuck: assertion type does not match its stated check

The invariant is `Sometimes(host re-styled and ends in one br after an
abandoned composition)`, but the Hegel test asserts, per case after an
abandonment op and two frames, that serialize equals render and the `<br>`
is present. That is a safety check with a precondition, not a reachability
goal. As a `Sometimes` it passes the moment any case recovers, which hides
C1 (`composing` has one reset); the catalog also says the omit of
`compositionend` is "often-omitted" by the generator, so reaching the
state is trivial and needs no `Sometimes`.

Suggested action: assert `Always` after "abandonment op and 2 frames" and
add `Sometimes(abandonment op executed)` as the anchor. Also note the
window of the failure (a frame queued before `compositionstart`, C2) is
workload-chosen, not Antithesis-explored; synthetic `CompositionEvent`
cannot model real IME ordering (catalog Assumptions), which caps this
property's value.

### F6 (property-specific): history-grouping-clock-window overstates the clock fault

Angle: "Clock skew is the fault: a backward Date.now() step". The test stubs
the clock with a table `{negative, 0, below, at, above T, huge}`, so it is a
deterministic table-driven check; the C12 finding is already decided by one
call. Antithesis does not obviously offer a `Date.now` step inside
headless Chromium. Whether Antithesis fault injection includes clock jumps
visible to JS is an uncertainty (below).

Suggested action: demote to CI. If a real clock fault is wanted, run the
machine in F4 with a real (not stubbed) clock and let Antithesis skew time.

### F7 (property-specific): full-render-scales-on-hostile-large-input uses wall-clock ratios

Time ratios in a simulated/throttled environment are noisy, and a kill timer
in a child process measures nothing Antithesis-specific. P2 already.

Suggested action: assert on counted work (blocks lexed, characters
re-rendered, output length bound, which are exact) and keep any
millisecond check in CI.

### F8 (property-specific): P0 on Node properties vs Antithesis priority

`render-text-preserved`, `render-readback-is-a-projection`,
`preview-markup-allowlist`, `history-model-agreement-stateful` are P0 for
defect value (D1, D2, XSS) but have no Antithesis angle. They are correct to
write first and to run constantly in CI.

Suggested action: record two priorities (defect value vs Antithesis value)
or state that P0 is value-chain impact only, so the Antithesis plan does not
inherit the Node P0 set.

### F9 (underestimated): element-level highlighter and Prism ordering

`highlighter-seam-multi-host` is P2 and `prism-load-failure-recovery` is a
Node-only property. The live risk (C6 `restyleAll` after teardown re-arming
a rAF, D19 re-subscribing a torn-down host, grammar load settling after the
host was removed or replaced while edits are pending, notify ordering vs the
cleanup microtask) is a pure interleaving problem in the browser and shares
the `restyle-never-changes-value` P0 machinery. The notify-under-pending-edit
cell is also where D16 (entities in highlighter output) and the cache
(`rendered = next`) interact.

Suggested action: raise `highlighter-seam-multi-host` to P1 and add a real
Prism adapter (loader with a controllable promise) to the F4 machine, with
load-settle as an op.

### F10 (underestimated): long accumulation properties

Observer-record growth (C21, "records grow while composing"), unbounded undo
stack, `rendered` cache drift, and per-edit work over 500+ ops are slow
failures that need long sequences, which Antithesis's time budget supports
and a 60 s tapout run does not. `history-model-agreement-stateful` mentions
"flat per-op timing over 5000 steps" only for the pure stack.

Suggested action: add a long-run browser leg to F4 with counters
(MutationObserver pending records, history length, cached segment count) and
`Always` bounds, plus a `Sometimes` for each growth source reached.

### F11 (property-specific): equivalent-edit-paths-converge and similar twin comparisons

Three hosts per case plus a follow-up edit is deterministic per case; the
`\r\n` doubling it targets is a fixed Chromium behavior, not an ordering.
The "queued selectionchange vs script edit" angle is real but narrow.

Suggested action: keep as a CI Hegel test; contribute only its
"snapshot equality after a frame" check to the F4 machine.

## Passes

- Topology (one container, no network faults) matches the SUT; deployment
  topology itself is sound and honest about Node suites.
- The catalog identified the right interleaving axes: rAF vs edit, the
  teardown microtask, selectionchange lag, notify vs pending edit,
  composition. These are the real search dimensions.
- dom-matches-render-after-edits, restyle-never-changes-value,
  teardown-reinsert-microtask-race, undo-redo-restores-value-and-selection
  and host-recovers-after-failed-restyle correctly use `Always` with
  quiescence checks and are well suited to ordering exploration.
- Properties that name a pure oracle (string model, textarea twin,
  `renderPreview`) give Antithesis a crisp pass/fail with no flakiness.
- Splitting `composition-*` into safety plus liveness is the right shape
  (only the assertion form needs correction, F5).

## Uncertainties

- Whether Antithesis fault injection can step the clock or add useful
  scheduling jitter inside headless Chromium, and whether it can pause the
  renderer between a queued rAF and its run. This decides whether F6 and
  the timing-angle claims hold.
- Whether Hegel wasm in-browser draws entropy from Antithesis at all
  (topology says only the native library does); if not, Antithesis adds no
  new randomness over CI.
- Whether Bombadil can express the `consistent(el)` check as an `always`
  extractor across lifecycle ops (remove/insert, `useHighlighter`) or only
  against UI actions on the demo page.
- The demo page or a purpose-built harness page may be the target
  (topology Decisions); several Antithesis candidates (fieldset, forms,
  shadow roots, multiple hosts) need the harness page.

## Second pass (gap-fill properties, 2026-12-15)

Scope: the 20 gap-fill properties and how they join the rest. Single-agent
pass. Evidence: the gap-fill evidence files and their Investigation Logs,
the Hegel runs under the scratchpad, the `faults/` corpus, the Antithesis
SDK docs (JS SDK, fallback API) and `docs/bombadil.md`.

- AF2-F1. `composition-one-undo-step-per-commit` gains nothing from
  Antithesis on its own: its variation (update count, candidate, typing
  around it, blur) is an op sequence Hegel enumerates, and the oracle is a
  model. The interleavings with frames and teardown are already the
  combined machine's composition ops. Run mode CI + Antithesis -> CI-only.
- AF2-F2. `adopted-host-keeps-working-across-documents` fails in one op
  (any value write after adoption) for a deterministic reason
  (realm-bound `instanceof` in `serializeNodes`). Nothing for Antithesis
  to search. Antithesis (low) -> CI-only.
- AF2-F3. The page channel's Antithesis half is now concrete: the JS SDK
  does not instrument browser code, so the Node driver relays through the
  fallback API (JSON lines in `$ANTITHESIS_OUTPUT_DIR/sdk.jsonl`). The
  docs require a `hit: false` declaration per assertion for a never-hit
  `Sometimes`/`Reachable` to fail. Without it, every Category 11 anchor
  that never fires is silent, which inverts the anchors' purpose.
- AF2-F4. Bombadil relates one state to the next (`now`/`next`,
  `docs/bombadil.md:610-638`), so checks 1 (value unchanged without an
  input) and 5 (one `input` per commit) of `combined-machine-consistent`
  have one-step Bombadil forms; only the whole-run model checks (6, 8)
  need Hegel.
- AF2-F5. The two fault properties with real timing exposure,
  `foreign-dom-write-converges-or-resyncs` and
  `failed-setup-leaves-no-document-listeners`, should be ops of the
  combined machine (masked) so Antithesis can place them between frames,
  notifications and teardown. Both fail in CI today, so they stay masked.
- AF2-F6. `script-command-throw-keeps-host-and-page-consistent` has a
  path with no page fault (a CRLF insert whose rebuild render throws). The
  trigger is input shape, not timing, so CI-only stays right.

Fit is strongest for `combined-machine-consistent` and the two long-run
properties; their Antithesis legs depend on the relay in AF2-F3, which is
not built.
