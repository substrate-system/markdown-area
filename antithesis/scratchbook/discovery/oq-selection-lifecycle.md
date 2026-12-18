# Open-question investigation: Selection and commands, Lifecycle and multi-host

Evidence files updated: `antithesis/scratchbook/properties/{slug}.md` (Open questions rewritten, `### Investigation Log` appended). Probes: `/private/tmp/claude-501/s/109694201414/scratchpad/oq5/` (Chromium via Playwright request interception, no port; Node model for tokens). No property invalidated. `src/` and `test/` untouched.

Cross-cutting: `existing-assertions.md` lists no SDK assertions and only Bombadil `maxlengthHolds`, `formValueInSync`, `lineEndBreak`; none covers these 12 properties, so every instrumentation status stays Missing.

## selection-range-clamping-parity

Resolved:
- Infinity: intentional documented clamp (commit 3aa90fd, README:264). Negative, infinite and >= 2^32 offsets are a documented divergence; oracle = clamp model there, textarea for in-range, NaN, fractions.
- Fractions: truncate like a textarea (probe, existing test).

Remaining (catalog text):
- What does a never-focused host, or one whose selection another element took, report? Element 0,0; textarea (len,len) after `value=` and keeps its own selection. README silent. `(needs human input)`

Property changed: oracle split as above; baseline readback limited to a focused host.

## set-range-text-textarea-parity

Resolved:
- Half-specified range: out of typed contract (two overloads in `MarkdownAreaElement`, `test/types.ts`); runtime diverges (element ignores start, textarea throws or treats undefined as 0). Generator uses typed overloads only.
- Undo after setRangeText (D8): generator rule, not a question.
- Non-string replacement: type error; element throws TypeError, textarea stringifies. Out of domain.

Remaining: None. Property unchanged.

## formatting-shortcut-toggle-involution

Resolved: none fully.

Remaining (catalog text):
- Does "symmetric" mean an involution on all inputs? README and code agree on toggle-off whenever the same marker characters sit outside the selection; no document claims an involution. `(needs human input)`
- Should unwrap be allowed when the value is over `maxlength`? Code refuses any result longer than the limit, shrinking or not; README silent. `(needs human input)`

Property changed: none; main assertion stays wrap-first, unwrap-first shapes are boundary sub-cases.

## format-shortcut-yields-recognized-token

Resolved: none.

Remaining (catalog text):
- Should a selection already containing markers (`*a*` + Ctrl+I) unwrap rather than change emphasis? README only defines markers outside the selection. `(needs human input)`
- Should the wrap trim whitespace from the selection's ends? `(needs human input)`
- After the block skip is fixed, does any failure remain? `(partial: independent 20,000-case Node probe in the restricted domain found 1,245 failures, all with a single trailing space after the wrapped text; post-fix answer needs the fix)`

Property unchanged.

## list-enter-continuation-matches-marked

Resolved: none (docs exhausted).

Remaining (catalog text):
- Is the regex rule or `marked`'s item detection the source of truth? README and AGENTS.md describe regex marker rules; only the fence check uses `marked` (a6adca7). `(needs human input)`
- Should Enter at the start of an item's text insert an empty item above it? Existing test pins only that text is kept and the line splits. `(needs human input)`
- Should Enter continue a list inside a blockquote? README does not exclude it; regex never matches `> - a`. `(needs human input)`

Property unchanged; if regex wins, narrow to the "no item lost or nested" half.

## script-edit-routing-by-active-element

Resolved:
- `getRootNode().activeElement` resolves the host (probe true); it is a fix detail, drop from the list.

Remaining (catalog text):
- Is a host in a page-owned shadow root supported? Probe: shadow-hosted host bypasses the wrapper (3 `input` events vs 1 for multi-line insertText); docs silent. `(needs human input)`

Property: light DOM only, shadow a negative control until decided.

## teardown-reinsert-microtask-race

Resolved:
- microtags 0.1.8 uses exactly one `queueMicrotask`, guarded by `isConnected`/`_live`; 0 microtasks keeps the setup, >= 1 tears it down; probe k=0..3 gave one `input` per edit. `appendChild` move fires both callbacks (single setup observed); `moveBefore` is a no-op.
- `restyleAll` after teardown: reachable only via a custom highlighter that ignores unsubscribe (Prism adapter snapshots synchronously); harmless in probe.
- Three observers (`tabindexWrites`, attribute `observer`, `watchEdits`) are all disconnected on cleanup.

Remaining: None. Property unchanged.

## element-reinsert-state-equals-fresh

Resolved:
- Derived vs sticky: must be derived. Probe: readonly set while detached then re-inserted leaves `contenteditable` on and the host editable; `tabindex="0"` leaks after readonly is removed. Both are defects (fault candidates).

Remaining (catalog text):
- Should a custom validity message survive re-insert, as in a `<textarea>`? Element drops it, textarea keeps it; the oracle (fresh element vs textarea twin) decides. `(needs human input)`

Property unchanged; the first question's `(needs human input)` tag is dropped.

## element-readonly-disabled-toggle-state-model

Resolved:
- Pre-settle window: observable only as mutation records within one reaction pass; final state correct.
- Readonly + disabled: no contenteditable, no tabindex; matches textarea (not focusable).

Remaining: None. Property unchanged (oracle samples after callbacks).

## element-early-props-match-textarea

Resolved:
- Pre-connect precedence matches a textarea; post-connect default change on a pristine host diverges but README documents it.
- `null`: pre-setup `'null'` (textarea `''`), post-setup throws; out of the `value:string` contract, generator uses strings.

Remaining (catalog text):
- Pre-connect `value` follows a later `defaultValue` write, but after setup it does not (README: setting it does not change `value`). Is the pre-connect behavior intended? `(needs human input)`

Property: oracle excludes pristine-host default changes after setup.

## ssr-hydration-value-roundtrip

Resolved:
- Server `children` ending in `\n`: no `<br>` in markup by design (ADR-026); setup adds it. Oracle compares text only.

Remaining (catalog text):
- Which side should own the single leading-newline drop? Confirmed double drop (`'\n\n# T'` -> markup `'\n# T'` -> value `'# T'`); README:519-523 says hydrated value is the server text; setup cannot tell server markup from hand-written text. `(needs human input)`
- Is a second drop from a fallback textarea intended? README:199 literally supports the code; no-JS submit keeps the extra newline. `(needs human input)`

Property unchanged.

## two-hosts-state-isolation

Resolved:
- `UndoHistory.groupTimeout`: internal static, not exported or documented; not a supported coupling. Property must not depend on it.

Remaining (catalog text):
- Is focus theft from `setSelectionRange` (also `selectionStart`, `select`, `setRangeText`) on an unfocused host intended? Element moves focus; textarea does not; README silent. `(needs human input)`
- Should `selectionStart` on a host that lost the document selection be remembered per host? Element reads 0,0; textarea keeps its selection. `(needs human input)`

Property: oracle excludes these calls on an unfocused host until decided.
