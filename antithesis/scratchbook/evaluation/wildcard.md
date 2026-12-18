---
sut_path: /Users/nick/code/markdown-area
commit: 6303358f0869e3139974917eac4d78fa5091076b
updated: 2026-12-15
external_references: []
---

# Wildcard evaluation of the property catalog

## Summary

The catalog is careful inside the frame it accepted: one Chromium, the
tapout runner, synthetic events, and a pure renderer as oracle. This lens
questions that frame. Its main findings:

1. The catalog's input model is almost entirely synthetic: `userEdit`, a
   dispatched `keydown` with no default action, synthetic composition
   events. Real input classes are not represented by any property: real
   IME, Android keyboards that compose every word, WebKit native undo,
   paste, drop, spellcheck and autocorrect replacement, extensions,
   framework re-renders. The project's own deleted tickets (09, 10, 11 in
   `.scratch/long-form-editing/`) had measured defects in exactly these
   classes, and the SUT analysis did not read them.
2. A throwaway probe reproduced ticket 09 in Playwright WebKit (iPhone 15
   emulation): one native undo fired three `historyUndo` events and
   emptied the field. No catalog property can see it, because the plan is
   Chromium-only.
3. Not one of the 50 properties, as planned, reports an Antithesis
   property. The topology sends the Node suites to CI, and browser Hegel
   failures surface only as a TAP exit code. The only harness that reports
   to Antithesis is Bombadil, which also drives real trusted input, and
   the catalog puts nothing in it.
4. An edit sequence can walk into a renderer-gap value partway through.
   The browser properties filter gap values with an enumerated list on the
   start value, so a renderer bug mid-sequence will be reported as an
   element bug.
5. Edits from an extension's isolated world go around the `execCommand`
   wrapper. A Chromium probe of that path showed 5 `input` events and a
   dead undo step for one multi-line insert.

The probes ran in the scratchpad against an esbuild bundle of `src/`. No
repo file was changed.

## Method

I read the catalog, `sut-analysis.md`, `deployment-topology.md` and
`existing-assertions.md` in full, plus `test/bombadil.ts`, ADR-012,
`docs/manual-testing.md` and the relevant parts of `src/index.ts`
(setup, `applyPreview`, `scheduleRestyle`, the value setter, composition
and `beforeinput` listeners, `commitInput`, `limitEdit`). I also recovered
the deleted ticket texts from git (`git show 9d0b0d5^:...`). I wrote one
throwaway Playwright probe
(`/private/tmp/claude-501/s/109694201414/scratchpad/wild/probe.mjs`) that
loads an IIFE bundle of `src/index.ts`. It covers real Chromium input
(keyboard Enter and Backspace, CDP `insertText`, clipboard paste, a
select-all copy and paste round trip), the native `execCommand` without
the wrapper, and WebKit native undo.

## Findings

Ordered by scope: catalog-wide findings first.

### W1. The input model is synthetic; real input modalities have no property (catalog-wide)

**Concern.** Every browser property drives the element through tapout:
`userEdit` (the original `execCommand('insertText')`, which fires no
`beforeinput`), `document.execCommand`, setters, and dispatched
`KeyboardEvent`s. AGENTS.md says the dispatched events have "no default
action at all". Composition is synthetic `CompositionEvent`s
(`composition-defers-restyle-and-recovers`,
`composition-flag-never-stuck`). The catalog's Assumptions end with "Only
Chromium is exercised; Firefox, WebKit, real IMEs and mobile stay manual".
`docs/manual-testing.md` lists CJK IME, iOS and Android typing, Edit menu
undo, Edge, Safari and Firefox as pending or partial.

The SUT analysis frames "faults" as event orderings, frame timing, clock
jumps, slow loads and hostile text (Summary, section 4). For a
contenteditable editor, the larger fault surface is the input modality and
the engine. That surface decides which DOM mutations and which
`inputType`s reach `commitInput`:

- WebKit native undo (iOS shake, three-finger swipe, Edit menu) fires
  `historyUndo` once per entry on WebKit's own stack (W3).
- Android keyboards (Gboard) compose every word, so on Android the
  synthetic-composition properties describe the main typing path, not an
  edge case (W4).
- Spellcheck and autocorrect replace text away from the caret
  (`insertReplacementText`).
- Drag-move within the host is two `input` events (`deleteByDrag`,
  `insertFromDrop`). A `<textarea>` gives one undo step for it.
- Extensions edit from an isolated world (W6) or write the DOM directly
  (W5).
- Frameworks re-render or echo `value` (W4, W5).

**Evidence.** The project's own tickets, deleted in `9d0b0d5` ("rm
completed tickets") while still marked `Status: ready-for-agent`:

- 09 `webkit-native-undo-repeats`: one native undo undoes 2 to 9 steps.
  Reproduced here (W3).
- 10 `composition-undo-steps`: Pixel 7 emulation, Gboard-style CDP
  composition gave one undo step per letter. This is C3, which the SUT
  analysis lists as "code reading only".
- 11 `autocorrect-own-undo-step`: a replacement of the word just typed
  merged into the typing group.

`src/index.ts:598-602` still commits every non-`insertText` input
(including `insertCompositionText`) as `'other'`. The `beforeinput`
listener (`:565-581`) still calls `history.undo()` once per event. The
SUT analysis's open question says the mobile tickets were "files deleted
in `70de78a`" and their state is unknown. In fact they are in
`9d0b0d5^`, and their content carries measured evidence.

**Mitigating evidence (a pass).** In Chromium, the real native paths held
in my probe. Real Enter inside `**bold**` gave `"**bo\nld** text"`, and
Backspace restored it. Pasting `"\r\nline1\r\nline2"` gave LF only. CDP
`insertText("\nb\nc")` was exact. A select-all, copy, delete and paste
round trip was the identity. `FormData` matched the value and there was
one `<br>` every time. So for Chromium, the catalog's choice to focus on
script, setter and bookkeeping paths over native typing is supported. The
gap is other engines and modalities.

**Suggested action.** Record the engine and modality restriction as an
explicit bias for the human. It is not a hidden assumption. Run ticket
09 and 10 shapes as properties (W3, W4). Consider a Playwright WebKit and
Firefox driver alongside Chromium in the topology. Playwright WebKit runs
in a Linux container. I have not checked whether Bombadil supports
non-Chromium engines.

### W2. Not one property reports to Antithesis as planned; Bombadil is the feasible bridge (catalog-wide, cross-lens Fit x Implementability)

**Concern.** `deployment-topology.md` says the Node Hegel suites "gain
little from Antithesis and are better run in CI". It also says browser
Hegel failures "surface as test failures (TAP exit code), not as
Antithesis assertions". So the 20 Node properties do not belong in the
run, and the 30 browser properties give one pass or fail bit per run.
The `Assertion` column (`Always`, and `Sometimes` on
`composition-flag-never-stuck`) has nothing to map to: a `Sometimes`
cannot be reported at all. The one harness that does report to
Antithesis is `test/bombadil.ts`. It also drives real, trusted CDP input
(`TypeText`, `PressKey` 13 and 8 for Enter and Backspace), which is W1's
missing modality. It has only three properties, and no catalog property
targets it.

The Fit lens would value the browser properties (orderings), and the
Implementability lens would find they cannot report. The same risks can
be restated as model-free page invariants, which a Bombadil extractor can
check after every real action:

- `FormData.getAll(name)` equals `[el.value]` (exists as
  `formValueInSync`). Extend it to unnamed, disabled and renamed hosts:
  `form-value-tracks-value-all-paths`, D10.
- `validity` equals a recomputation from the value and attributes:
  `validity-recomputed-on-every-write-path`. D7 is reachable from
  Bombadil's existing Ctrl+Z shortcut on a `required` host.
- After a quiet period, `el.value` equals the value after the last action
  (the value does not change with no input): `restyle-never-changes-value`.
- `text(renderPreview(el.value)) === el.value`, or the value is known to
  be outside the renderer's domain. This needs `renderPreview` on
  `window` in the harness page. It covers the live half of
  `render-text-preserved`.
- `el.value.isWellFormed()`: `render-readback-is-a-projection`,
  `maxlength-never-exceeded-no-split`.
- Every element in the host is `span.md-*` or the line-end `<br>`:
  `host-dom-only-spans-after-edits`.
- `:state(empty)` holds if and only if the value is empty, and the line
  end is exactly one `<br>`: `element-line-end-br-after-lifecycle`.

The demo page lacks named forms, `required`, `maxlength` churn and
several hosts in one form. The topology's open question (demo or
purpose-built harness) therefore decides whether most of this is
reachable.

**Suggested action.** Add a "Bombadil formulation" note to the properties
above. Resolve the topology question in favour of a harness page that
exposes `renderPreview` and has named, constrained hosts. Treat the Hegel
suites as the pre-Antithesis CI layer, which is what the topology already
implies.

### W3. WebKit native undo undoes several steps (property-specific gap; probe-confirmed)

**Concern.** No property covers "one native undo request undoes exactly
one step". `undo-redo-restores-value-and-selection` drives Ctrl+Z and
Ctrl+Y keydowns and a single synthetic `beforeinput`.

**Evidence.** Probe, Playwright 1.65 WebKit with the `iPhone 15` device
profile. Type `**zz** `, `# yy`, `\n- a`, ` b`, ` *c*` with 600 ms pauses.
Set `el.value = ''`. Type `one two`, pause 600 ms, type ` three`. Call
`document.execCommand('undo')` once. A capture listener counted **3**
`historyUndo` `beforeinput` events, and the value became `''` (expected
`one two`). With a single short prior group, it fired one event. This
matches ticket 09: WebKit keeps its own stack for the host, holding
edits the component has since overwritten, and fires one cancelable
`historyUndo` per entry. The mechanism on the element side is confirmed
in code (`index.ts:565-581`: each event calls `history.undo()`; there is
no coalescing). The competing explanation, an emulation artifact, is not
ruled out for real iOS. The ticket and this probe both used emulation.

**Suggested action.** Add a property, browser, P1 (data-loss class,
recoverable only by redo): "N `historyUndo` `beforeinput` events in one
task undo exactly one step; two in separate tasks undo two". It can run
in Chromium tapout with synthetic events (the ticket's acceptance
criteria). Keep the WebKit-native form for a WebKit driver. Correct the
SUT analysis's provenance for tickets 08-11.

### W4. Composition is the Android typing path, and controlled frameworks write under it (property-specific; re-weighting plus a missing op)

**Concern.** Both composition properties are P2. On Android, every word is
a composition (ticket 10), so `composing` is true for most keystrokes.
The maxlength rewrite during composition (C2) then runs on every
over-limit keystroke. The per-update undo steps (C3) affect every typed
word. Neither composition property asserts the undo grouping: C3 appears
only in "Why It Matters" of `composition-defers-restyle-and-recovers`.

Separately, the value setter (`index.ts:462-474`) does not check
`composing`. It calls `applyPreview` and `history.clear`. A controlled
component (Preact or React 19 `value={state}` with `onInput` setting
state) runs the setter on every `input`, including each
`insertCompositionText` update. That writes the host's children under the
IME and clears undo on every keystroke (C22). The composition property's
invariant is scoped to "the element writes no host children". It does
not include a page setter inside the element's own re-dispatched `input`,
and `reentrant-page-input-listener-edits` does not include composition.

**Suggested action.** Raise `composition-defers-restyle-and-recovers` to
P1 and make it two-sided. The element writes nothing during a
composition. Then decide (human question) whether a page `value=` with
an equal value during a composition must be a no-op write.
`element-idempotent-value-and-reset` already asserts the no-write part
outside composition. Add a composition undo-grouping invariant: one
committed word is one step, and no step holds a partial composition
string. Add "controlled echo" (`input` listener sets `el.value =
el.value`) to the op alphabets of both composition properties and of
`reentrant-page-input-listener-edits`. Also assert that the caret is
preserved under that echo, which no property checks.

### W5. Foreign writers of the host's children are excluded everywhere (catalog-wide gap)

**Concern.** `host-dom-only-spans-after-edits` treats a page-written
foreign node as a "negative control, not this property". C10 (page writes
to `textContent`) appears only as a target of
`form-value-tracks-value-all-paths`. In practice several parties write
into a contenteditable host:

- grammar and spell extensions;
- page translation;
- frameworks rendering children, such as
  `<markdown-area>{text}</markdown-area>` or a hydration mismatch
  clearing children;
- page scripts.

`watchEdits` exists precisely so these nodes join the dirty range. No
property states what must hold after a foreign write. Candidates:

- Within one frame, no foreign element remains in the host.
- The value is the visible text, and form value, validity and history
  agree with it.
- A later edit is not corrupted by the stale `rendered` cache.

**Suggested action.** Ask the owner whether foreign child writes are
supported (the SUT analysis already has this question for `textContent`).
If they are, add a browser property with ops covering:

- insert a foreign element or text node at a random offset;
- set `data` on an inner text node;
- remove a span;
- set `textContent`.

Each op is followed by a frame and a typed edit. The oracle is a
convergence check and `consistent(el)`. If they are not supported,
record the limit in 6c so other properties can exclude it on purpose.

### W6. Extension edits bypass the `execCommand` wrapper (property-specific; probe-confirmed for the native path)

**Concern.** ADR-025's wrapper patches `Document.prototype.execCommand`
in the page's main world. Extension content scripts run in an isolated
world with their own wrappers of DOM prototypes, so their
`document.execCommand('insertText', ...)` calls the native function. This
is the standard isolated-world model. I did not test it with a real
extension. The native path is the one AGENTS.md calls `userEdit`, and
the catalog uses it only as "typing".

**Evidence.** Probe, Chromium. The value was `'x'` with the caret at 1.
The native `execCommand` was saved before the bundle loaded and then
called with `'a\nb\nc'`.

- The value was `'xa\nb\nc'` (correct) and `FormData` matched.
- A page `input` listener heard **5** events. The wrapped path gives 1.
- The first Ctrl+Z left the value unchanged (a dead step, consistent with
  D6 no-op pushes). The second returned to `'x'`.

ADR-025 claims "one `input` event, one undo step" for this path.

**Suggested action.** In `equivalent-edit-paths-converge`, promote the
open question "is `userEdit` a fourth path" to an explicit
"unwrapped native `execCommand`" path, with multi-line text. Assert the
event count and the undo steps as well as the value. Raise
`script-edit-routing-by-active-element` to P1 at least for this
sub-case, because extensions are the common real caller of `execCommand`
on a contenteditable.

### W7. Renderer-gap filtering is applied to the start value, not along the sequence (cross-lens Implementability x Coverage)

**Concern.** The browser properties that use `renderPreview(model)` as an
oracle exclude "renderer-gap values" through `tc.assume` or the 6c list:

- `dom-matches-render-after-edits`
- `equivalent-edit-paths-converge`
- `element-idempotent-value-and-reset`
- `element-line-end-br-after-lifecycle`
- `ssr-hydration-value-roundtrip`
- `set-range-text-textarea-parity`

D1 shows the gap class is wider than 6c, and an edit script over
line-structured values can create `> > ` runs across lines partway
through. Bombadil's typing alphabet (`> `, Enter) can reach it too. A
failure then looks like a patch bug. The renderer properties already own
that root cause, so the result is duplicate, misattributed faults.

**Suggested action.** Use a computed predicate at every step, not only
on the start value: `text(renderPreview(v)) === v`. When it fails, stop
the markup comparison but keep the value and form checks. Count each
entry into a gap value as a `Sometimes`/`Reachable` event ("sequence
reached a renderer gap"), so a run shows how often real edit sequences
hit it. That count is evidence for the owner's styling-loss vs
value-change decision.

### W8. Six properties hinge on one unanswered owner decision (catalog-wide oddity)

**Concern.** 40 of 50 properties target known defects or candidates. The
catalog is partly a confirmation suite. The domains of
`render-text-preserved`, `render-readback-is-a-projection`,
`restyle-never-changes-value`, `ssr-markup-matches-client`,
`ssr-hydration-value-roundtrip` and `full-render-scales-on-hostile-large-input`
all change with one answer: should `applyPreview` fall back to escaped
plain text when the text differs? (See `property-relationships.md`,
"Renderer text gap".) Writing their tests before that answer means
writing them twice.

**Suggested action.** Put this single question at the top of the bias
list for the human, ahead of the per-property open questions.

### W9. Lower-confidence angles worth a line

- **Drag-move within the host.** It is two `input` events, so two
  `'other'` steps. After one Ctrl+Z the moved text is missing from both
  places. A `<textarea>` gives one step. Neither tapout (no trusted
  drag) nor Bombadil (no drag action) can drive it. Not probed.
- **Spellcheck and autocorrect `insertReplacementText` away from the
  caret.** `limitEdit` falls back to a common prefix and suffix diff
  (`index.ts:1378-1402`), which looked robust on reading. The undo
  `before` is the caret, not the replaced word. Low.
- **Moving a host into another document** (Document Picture-in-Picture,
  iframe adoption). `doc` is captured at setup, the wrapper is per realm,
  and `requestAnimationFrame` comes from the old window. Not read in
  microtags and not probed. Low.
- **A host in a `display:none` or background tab.** rAF does not fire, so
  `pendingRestyle` stays set. The value and form state are synchronous,
  so this is cosmetic. Pass.

## Passes

- The core framing holds: `value === textContent` is a definition, and
  oracles must be external (a string model, a textarea twin, or render
  text). Every browser property honours it.
- Chromium native editing (real Enter mid-span, Backspace, CRLF paste
  normalized to LF, CDP `insertText` with newlines, a select-all copy and
  paste round trip) kept the value, `FormData` and the single `<br>`
  correct in the probe. The catalog's emphasis on script, setter and
  bookkeeping paths is justified for Chromium.
- Renderer text fidelity as P0 matches real use. `> > ` across lines is
  the shape of pasted email-reply quoting, and reference links are common
  in long-form markdown. The risk is not only theoretical.
- `limitEdit`'s diff fallback makes off-caret replacements (autocorrect,
  spellcheck) safe for the cut position.

## Uncertainties

- W3 was reproduced only under Playwright WebKit emulation, as in the
  ticket. Real iOS Safari may differ.
- W6 assumes an extension's isolated world sees the native
  `execCommand`. The probe used a native reference saved in the main
  world, which is the same function but not a real extension.
- I do not know whether Bombadil supports temporal operators beyond
  `always` (needed for "value unchanged with no input"), or engines other
  than Chromium.
- Whether Gboard's Enter arrives as keyCode 229 (which the Enter handler
  ignores, so list continuation would be lost on Android) was not
  checked. Ticket 07's emulation reported that list continuation passed.
- Whether real paste on Windows (CRLF clipboard) behaves like the macOS
  Chromium probe was not checked.

## Open Questions

- Are foreign writes to the host's children (extensions, frameworks,
  translation) a supported use? `(needs human input)`
- Should a page `value=` with an equal value during a composition be a
  no-op write? `(needs human input)`
- Is the plan Chromium-only by decision, given that WebKit is a supported
  browser and has a reproduced data-loss defect (W3)? `(needs human input)`

## Second pass (gap-fill properties, 2026-12-15)

- W2-F1. The script-edit handler's rebuild can throw on its own: a CRLF
  `execCommand('insertText')` makes the DOM differ from the rebuilt value,
  so the handler calls `applyPreview` (`src/index.ts:631-635`) before
  `commitInput` (`:639`). A render that throws there (a 3000-level quote,
  a throwing highlighter) escapes to the caller with the value changed,
  the form value stale and no `input`. Probe `oq6/throw.ts`. No fault
  report covers this path (`faults/` was out of scope for this pass).
- W2-F2. After a failed setup the dead setup's host listeners are never
  aborted; on a re-insert they run before the new setup's and commit to
  the dead history, so undo after one typed edit gives `""` instead of the
  previous value. This is a second way to break "exactly one live setup"
  (`teardown-reinsert-microtask-race`).
- W2-F3. `inFencedCode` takes any number: `inFencedCode("```", 4)` is
  true. Callers pass in-range carets today, so the reach is an API one.
- W2-F4. The ADR-022 "already matches" skip explains two unrelated
  failures: an empty Text node serializes to `''`, so it survives every
  re-style; and iframe-realm nodes serialize to `''`, so an adopted host
  skips every write.
- W2-F5. The README contradicts itself on script edits: the "Programmatic
  changes" section says a script edit is its own undo step "except that a
  single plain character groups with typing next to it"; the undo section
  says a page's `execCommand` insert "is always one step of its own, even
  for a single character". AGENTS.md agrees with the second. Not a
  property; a doc fix for the owner.
