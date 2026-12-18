# Open-question investigation: Live DOM and re-style, Highlighter and Prism

Scope: all 11 properties of catalog categories 5 and 10 (list confirmed against
`property-catalog.md`). Evidence files under `properties/` carry the
`### Investigation Log`. Probes: `/private/tmp/claude-501/s/109694201414/scratchpad/oq3/`
(Chromium via Playwright incl. CDP IME; Node bundles). No `src/` or `test/` edits.
`existing-assertions.md` re-checked: no SDK assertions; only Bombadil
`lineEndBreak`, `formValueInSync`, `maxlengthHolds` exist, and the evidence
instrumentation notes already match.

## dom-matches-render-after-edits

Resolved:
- maxlength branch without `scheduleRestyle`: no gap; the frame calls the same `applyPreview`, so it could not repair anything either; all maxlength fuzz cases converged.
- Oracle exclusions: compute them (skip when the text of `renderPreview(v)` differs from `v`), no highlighter installed for the markup oracle, serialize children without the line-end `<br>`.
- Non-conforming highlighter output fallback: documented as out of scope (README "The element does not check this", ADR-021 trust boundary).

Remaining (catalog text):
- Does the Highlighter contract allow numeric entities? `(partial: README says "text content is exactly code, with every character escaped as needed" with no restriction on entity form, and probe shows an astral numeric entity corrupts the following newline; owner ruling not recorded)`
- Is the `touchedSpan` stale-sibling under-report (C4) reachable by user input? `(partial: not reproduced in 1650 random edit sequences, several per frame, half with maxlength; the mechanism needs both captured neighbours to leave the host and no such sequence was constructed)`

Property change: none to the invariant. Generator note: BMP numeric and named entities are safe; astral numeric entities (`&#128512;`) reproduce D16 in Chromium (a `\n` after the fence lost on one insert).

## restyle-never-changes-value

Resolved:
- SSR then hydrate on a reference-link page: yes, arrives already grown (server text has the duplicate) and hydration grows it again (four copies of the definition); same for `> > a\n> > b`.
- Throwing highlighter (D5): out of scope, owned by `host-recovers-after-failed-restyle`.

Remaining (catalog text):
- Is a renderer gap meant to be a styling loss or a value change (should `applyPreview` fall back to escaped plain text)? `(needs human input)`
- If a re-style can change the value, should it fire `input` and resync form value, validity and history? `(needs human input)`

Property change: none; the SSR path is a further instance of the same violation.

## equivalent-edit-paths-converge

Resolved: none fully.

Remaining (catalog text):
- Should the execCommand handler normalize `\r\n?` like `setRangeText` and the value setter? `(partial: ADR-025 states textarea parity and the textarea normalizes, the other two paths normalize, the handler does not; no document records the owner's intent for the handler)`
- Should undo be part of the follow-up comparison for `setRangeText` and `value=`? `(needs human input)`
- Is typing (`userEdit`) a fourth path that must converge on everything but history? `(partial: native typing gave the same value as the other three in 7 CR-free cases; markup, FormData and hidden state not compared)`

Property change: none. CR doubling re-confirmed (textarea `'# a\n- '`, element `'# a\n\n- '`).

## element-idempotent-value-and-reset

Resolved:
- characterData record on an equal range: never happens; second `value=` of the same value, a same-output highlighter notification and a second `form.reset()` all gave 0 element-made records and identical nodes/state. Page `textContent` write then `el.value = el.value` is repaired.

Remaining: none (catalog: "None").

Property change: none; holds in Chromium.

## element-line-end-br-after-lifecycle

Resolved:
- Re-setup over previously rendered or foreign children leaves exactly one `<br>`; also one `<br>`, correct render and `:state(empty)` across remove, re-insert, same-task re-insert, move form, readonly, disabled, restore, empty, reset.

Remaining: none (catalog: "None").

Property change: add an oracle boundary: a page writing child nodes of a host that is removed and re-inserted in the same task (old setup kept) is not repaired (2 `<br>`, DOM unequal to render); the op alphabet must not write children.

## composition-defers-restyle-and-recovers

Resolved: none fully.

Remaining (catalog text):
- Does each engine always deliver `compositionend` on cancel, blur or disable? `(partial: Chromium with a CDP-driven IME delivers it on blur, disable, readonly, hide and cancel but not on element removal; Firefox and WebKit not probed, no IME driver there)`
- Is one undo step and one `input` per composition update (C3) intended? `(needs human input)`

Property change: none; C2 confirmed in Chromium (frame rewrite under composition when the queued edit changes markup, and a synchronous rewrite in the maxlength branch). C3 confirmed with a real CDP composition: 4 undo presses for one composition. Test note: the queued edit must change markup, or the frame is a no-op.

## composition-flag-never-stuck

Resolved:
- Is remove then re-insert the only healing path: yes (blur, disable, readonly stay stuck when the end event is dropped; re-insert heals).

Remaining (catalog text):
- Which exits should reset `composing`? `(needs human input)`
- Is `compositionend` delivered on cancel in Firefox and WebKit? `(partial: Chromium with a CDP-driven IME delivers it on blur, disable, readonly, hide and cancel, not on removal; Firefox and WebKit not probed)`

Property change: none to the invariant. Note for the workload: in real Chromium, blur, disable and readonly deliver `compositionend`, so abandonment by those exits needs a dropped event; removal is the real exit and it self-heals.

## highlighter-watcher-unsubscribe-during-notify

Resolved: none (D19 re-confirmed: B called once after A unsubscribes it).

Remaining (catalog text):
- Is "called once after unsubscribe" acceptable snapshot semantics or a defect? `(needs human input)`
- Should a throwing watcher stop later notifications? `(needs human input)` (observed: the throw propagates, later watchers are skipped, `currentHighlighter` is already set)

Property change: none.

## highlighter-seam-multi-host

Resolved:
- Notification count: one per listener per ready language (shared loader of 2 names -> 2 per listener); in the element they collapse into one frame.

Remaining (catalog text):
- Is "called once after unsubscribe" within the `watchHighlighter` contract (D19)? `(needs human input)`

Property change: the subscriber-count oracle must be read after a microtask. Same-task remove plus `useHighlighter(h2)` shows 3 subscribers for 2 connected hosts until the teardown microtask, then 2; the removed host's DOM is unchanged; `useHighlighter(null)` leaves zero. Browser effect of D19 is a self-healing transient.

## prism-load-failure-recovery

Resolved:
- Permanent failure after a transient error: documented as intended (README "A failed load is not retried"; `prism.ts` comment).
- N notifications for a loader shared by N names: explicit in code ("once per language that became available").
- `load()` never rejects and no unhandled rejection or notification for throw, reject, resolve-empty, wrong-key and non-promise loaders (Node probe).

Remaining (catalog text):
- Should a never-settling loader surface a timeout? `(needs human input)`

Property change: new finding for the oracle. `settle` tests `!!Prism.languages[name]`, which is true for inherited names, so a mapped name `constructor` whose loader registers nothing becomes `ready` (and `highlight` runs with `Object` as the grammar); `Object.hasOwn(languages, ...)` guards only the mapping. Either exclude such names from the generator or report it as a defect (C17 class); the catalog's `__proto__` and `constructor` names should be marked accordingly.

## restore-nbsp-terminates

Resolved: none fully. Probe confirmed C15: `'a <b b '` and `'a &amp b c'` never return and exhaust a 200 MB heap; well-formed HTML returns.

Remaining (catalog text):
- Is a malformed-HTML Prism setup realistic for adapter users? `(partial: unreachable with stock Prism core and the shipped grammar loaders, since Prism encodes angle brackets and ampersands in text; whether a third-party wrap hook or plugin can emit an unterminated one was not established)`
- Should the adapter return `html` unmodified when no terminator exists? `(needs human input)`

Property change: none; failure mode is a hang plus unbounded memory, so the child-process watchdog should also cap memory.

## Invalidated properties

None.
