# Properties: Lifecycle Transitions (Focus 8) and Idempotency and Replay (Focus 9)

Evidence files are in `properties/{slug}.md`. SDK assertions do not exist in
`src/`; "Invariant" names the assertion type a workload or SUT check would
use, and every property here is intended to run first as a Hegel property
test. Node tests use `hegel.stateful.run` with a stubbed `Date.now` and
restore `UndoHistory.groupTimeout`. Browser tests run in tapout with unique
host ids and `el.remove()`.

Note: slugs `history-clock-grouping-model`, `formatting-shortcut-toggle-involution`,
`undo-redo-restores-value-and-selection`, `teardown-reinsert-microtask-race`
and `form-reset-restore-default-semantics` were written by other agents and
overlap this file. Merge at synthesis.

## UndoHistory (Node)

### history-undo-redo-roundtrip -- Undo^k then redo^k returns to the same entry

| | |
|---|---|
| **Type** | Safety |
| **Property** | After any op sequence, `k` successful undos followed by `k` redos return the recorded values in reverse order and leave `current()` equal (value, selStart, selEnd) to its pre-undo deep copy; a failed undo past the bottom does not change the cursor. |
| **Invariant** | `Always` (checked after each replay). Holds on every evaluation of a replay; no rare-path caveat. |
| **Antithesis Angle** | Clock jumps between pushes and undo/redo interleaved with typing groups explore grouping boundaries (`lastInputKind` reset by undo/redo). |
| **Why It Matters** | Broken replay means lost or duplicated user text on Ctrl+Z / Ctrl+Y (history cluster: 7b10522, 259246f, 0369abd). |

Confidence: high. Provenance: Focus 9. Test surface: Node `UndoHistory`.
Generator: ops `pushTyping`, `pushOther` (with and without `before`), `undo`,
`redo`, `clear`, `tick(ms)`. Oracle: metamorphic deep-copy snapshot.

**Open Questions:**

- Should `redo()` return the post-edit caret or the recorded `before`? Code: post-edit caret; README says only "restore the selection".

### history-model-agreement-stateful -- UndoHistory equals a reference stack model

| | |
|---|---|
| **Type** | Safety |
| **Property** | `UndoHistory` agrees with an independent array-and-cursor model after every rule: push truncates redo, `before` is stored on the entry left and undo returns it, redo returns the post-edit caret, `clear` resets, `undo`/`redo` return null at the ends. |
| **Invariant** | `Always` after each rule of a `hegel.stateful.run` machine. |
| **Antithesis Angle** | Not applicable to fault injection beyond clock stubbing; the state machine explores op orderings that example tests do not. |
| **Why It Matters** | The densest bug cluster after `index.ts`; no model-based test exists (`test/history.ts` is 11 example tests). |

Confidence: high. Provenance: Focus 9. Test surface: Node. Generator:
rule-based machine (`other` pushes and typing pushes with gap > `groupTimeout`
to keep the model grouping-free). Oracle: array model from README/AGENTS.md.

**Open Questions:**

- Is the unbounded stack (C21) intended? A cap changes the model. `(needs human input)`
- Is "first typed char at cursor 0 always starts a new entry" intended or only an artifact? `(partial: code requires `cursor > 0` to group, no doc)`

### history-grouping-clock-window -- Typing groups only inside a non-negative idle window

| | |
|---|---|
| **Type** | Safety |
| **Property** | Two single-grapheme typing pushes at a stable caret group iff `0 <= elapsed < groupTimeout`, no whitespace or newline inserted, no caret move, previous op typing; undo steps to the bottom equal the model count, including when `Date.now` steps backwards. |
| **Invariant** | `Always` per push sequence (count of undo steps equals the grouping model). |
| **Antithesis Angle** | Clock manipulation (the Antithesis fault catalog includes clock skew) directly drives this: a backwards step currently groups forever (C12). |
| **Why It Matters** | One giant undo step after a clock correction loses the user's ability to undo granularly. |

Confidence: medium (the negative-clock expectation is a product decision).
Provenance: Focus 9. Test surface: Node, stub `Date.now`. Generator: ops with
`dt` from negative, 0, below, at, above `T`, `T` in 1..600, emoji and ZWJ
graphemes. Oracle: independent grouping model.

**Open Questions:**

- Is clock-backwards grouping a defect? `(needs human input)`
- Is `groupTimeout = 0` a supported way to disable grouping?

### history-push-purity-noop-and-aliasing -- No-op pushes add no step; caller objects are not aliased

| | |
|---|---|
| **Type** | Safety |
| **Property** | (1) Pushing an entry with the current value does not add an undo step. (2) Mutating objects passed to the constructor or `push`, or returned by `redo()`/`current()`, never changes later history observations. |
| **Invariant** | `Always` per op sequence; twin history fed `structuredClone` of arguments is the oracle. |
| **Antithesis Angle** | None specific; pure logic. |
| **Why It Matters** | D6: dead Ctrl+Z steps; `initial` gains a `before` field; a caller reusing an entry object rewrites history. |

Confidence: medium for (1), medium-low for (2) (design stance unknown).
Provenance: Focus 9. Test surface: Node. Oracle: twin history, counter of
distinct consecutive values.

**Open Questions:**

- Are no-op steps intentional? `(needs human input)`
- Should `current()`/`redo()` return copies like `undo()`?

## Element lifecycle (browser, tapout)

### element-early-props-match-textarea -- Props set before setup behave like a textarea

| | |
|---|---|
| **Type** | Safety |
| **Property** | For any sequence of `value=`/`defaultValue=` writes before connect, then connect, then optional writes and `form.reset()`, the element's `value`, `defaultValue`, FormData entry and `textContent` equal those of a `<textarea>` twin; `value` read before connect equals value after connect. |
| **Invariant** | `Always` per case. |
| **Antithesis Angle** | Preact upgrade-order timing (props before insert) is the production trigger; generator varies the order. |
| **Why It Matters** | Preact SPAs lose or flip initial values (ticket 08 reported an `earlyProps` TDZ error; deleted tickets). |

Confidence: medium-high. Provenance: Focus 8. Test surface: browser. Oracle:
`<textarea>` twin, leading-newline cases excluded (documented divergence,
README:251; D15).

**Open Questions:**

- Pre-setup `String(null)` is `'null'`, post-setup throws (D13); is either a known divergence? `(partial: post-setup throw confirmed, pre-setup coercion read from code)`

### element-reinsert-state-equals-fresh -- A re-inserted element looks like a fresh one

| | |
|---|---|
| **Type** | Safety |
| **Property** | After remove, microtask settle, attribute edits while detached, and re-insert, `value`, `defaultValue`, validity flags, `contenteditable`, `tabindex`, line-end `<br>` and FormData equal those of a fresh element with the same attributes and value; undo history is rooted at the re-inserted value. |
| **Invariant** | `Always` after each re-insert. |
| **Antithesis Angle** | Controls the remove/insert/attribute-write ordering and the microtask gap, which determines whether teardown ran before re-setup. |
| **Why It Matters** | C5: a readonly host keeps `contenteditable` (editable), a leftover own `tabindex="0"` becomes the author's, custom validity state flips; framework re-mounting (keyed lists, portals) hits this. |

Confidence: medium-high (code-read mismatches are concrete). Provenance:
Focus 8. Test surface: browser. Oracle: fresh twin element.

**Open Questions:**

- Is tabindex/contenteditable state derived on each setup or sticky? `(needs human input)`
- Should a custom validity message survive re-insert, as in a textarea?

### element-reinsert-cycles-no-duplicate-listeners -- Remove/re-insert cycles neither leak nor duplicate setup

| | |
|---|---|
| **Type** | Safety |
| **Property** | After N cycles of remove, 0-2 microtask waits, re-insert (same or another form), one edit yields exactly one re-dispatched `input`, one history step, net `selectionchange` listener count at most one per live host, no frame scheduled after teardown, and `Document.prototype.execCommand` is wrapped once. |
| **Invariant** | `Always` per cycle (counters); `Unreachable` for "rAF scheduled on a torn-down host" if instrumented. |
| **Antithesis Angle** | Interleaves highlighter notifications, removal and the cleanup microtask (D19, C6, C7). |
| **Why It Matters** | Leaks degrade long-lived SPAs; duplicate listeners double-commit edits (two history steps, two events). |

Confidence: medium. Provenance: Focus 8. Test surface: browser with spies on
`document.add/removeEventListener` and `requestAnimationFrame`. Oracle:
counters and fresh element.

**Open Questions:**

- microtags source not read: are `connectedCallback`/`disconnectedCallback` both delivered on a move, and does the cleanup microtask check `isConnected`? `(partial: AGENTS.md states it, source unverified)`

### element-readonly-disabled-toggle-state-model -- Editability state follows a pure model

| | |
|---|---|
| **Type** | Safety |
| **Property** | Under random readonly/disabled/fieldset/tabindex-write/remove-insert ops, `contenteditable` is present iff not disabled and not readonly, an own `tabindex` exists iff readonly and not disabled and the page wrote none, an author tabindex is never touched, `checkValidity()` is true for disabled and readonly hosts. |
| **Invariant** | `Always` after settle. |
| **Antithesis Angle** | Attribute-write ordering against the MutationObserver microtask and form callbacks. |
| **Why It Matters** | Accessibility and focusability (22d5772 regression family); the disabled callback fires after setup on first connection. |

Confidence: medium-high. Provenance: Focus 8. Test surface: browser. Oracle:
pure transition model, `<textarea>` twin for validity.

**Open Questions:**

- Is a transient `contenteditable` on an initially disabled host before the callback acceptable? `(partial: ordering visible in code, unprobed)`

### element-line-end-br-after-lifecycle -- One trailing `<br>` after every lifecycle step

| | |
|---|---|
| **Type** | Safety |
| **Property** | After every lifecycle op (create, set value, insert, remove, re-insert, move between forms, reset, restore, toggles, undo/redo, typing) plus rAF settle, the host's last child is exactly one `<br>`, there are no other `<br>`s, DOM equals `renderPreview(value)` serialized, and `:state(empty)` iff the value is empty. |
| **Invariant** | `Always` (Bombadil `lineEndBreak` is the existing partial form). |
| **Antithesis Angle** | Op ordering across lifecycle boundaries. |
| **Why It Matters** | A missing `<br>` makes Chromium double or drop a final Enter (ADR-026); a duplicate shows an extra line. |

Confidence: medium. Provenance: Focus 8. Test surface: browser. Oracle:
`renderPreview(value)` via `serializeNodes` (not `textContent === value`,
which is tautological).

**Open Questions:**

- Does re-setup over previously rendered children (cache `null`) leave exactly one `<br>`? `(needs probing)`

## Idempotency and replay (browser)

### element-undo-redo-replay-roundtrip -- Element undo^n then redo^n restores value and caret

| | |
|---|---|
| **Type** | Safety |
| **Property** | With `UndoHistory.groupTimeout = 0`, after random edits (typing, script insert, list Enter, Ctrl+B/I/U) undo^k reaches the recorded snapshot `S(n-k)` and redo^k returns to `Sn` with its caret; a new edit after undo truncates redo; each step fires exactly one `input` and DOM equals `renderPreview(value)`. |
| **Invariant** | `Always`. |
| **Antithesis Angle** | Selection-lag ordering (`selectionchange` queued) between a caret move and the next edit. |
| **Why It Matters** | Wrong undo caret and lost steps are the repeat historical regression (d799734, c700e86, c9654be). |

Confidence: medium-high. Provenance: Focus 9. Test surface: browser. Oracle:
recorded snapshots; validity after undo excluded (D7 belongs elsewhere).

**Open Questions:**

- Redo caret after a script edit: post-edit caret per code; docs vague. `(partial)`

### element-idempotent-value-and-reset -- Re-applying the same value or reset is a DOM no-op

| | |
|---|---|
| **Type** | Safety |
| **Property** | For preservation-safe values, `el.value = v` twice leaves the same child node objects and records no mutations the second time; `el.value = el.value` is the identity (leading `\n` excepted); a same-output restyle writes nothing; `form.reset()` twice equals once and matches a textarea twin (value, no events, history cleared, `<br>` present). |
| **Invariant** | `Always`. |
| **Antithesis Angle** | Interleaves page writes to `textContent` with a re-set of the same text (stale `rendered` cache). |
| **Why It Matters** | ADR-022 promises no unneeded DOM writes (caret and IME safety); a replaced node resets the caret. |

Confidence: medium. Provenance: Focus 9. Test surface: browser (render half
also in Node). Oracle: fresh element, node identity and MutationObserver
records, `<textarea>` twin for reset.

**Open Questions:**

- Is a zero-mutation expectation right when `patchHost` rewrites an equal range? `(partial: ADR-022 text clear, unprobed)`

### element-format-toggle-involution -- Wrap then unwrap restores value and selection

| | |
|---|---|
| **Type** | Safety |
| **Property** | If a Ctrl+B/I/U press wraps (value grows), the second press restores the exact value and selection and one Ctrl+Z after the first restores both; each press is one history step and one `input`. Not claimed from an unwrap-first state. |
| **Invariant** | `Always` over wrap-first inputs. |
| **Antithesis Angle** | None specific. |
| **Why It Matters** | AGENTS.md calls formatting symmetric; D17 shows `***abc***` breaks it from an unwrap-first state, and unwrap is refused over `maxlength`. |

Confidence: medium (scope deliberately narrowed). Provenance: Focus 9. Test
surface: browser. Oracle: string model of the documented toggle rule.

**Open Questions:**

- Does "symmetric" mean an involution on all inputs? `(needs human input)`
- Should shrinking edits be allowed when the value is over `maxlength`?
