# Gap-fill: caret across re-style, foreign DOM writes, setup and command faults

Gaps 3, 9, 10 of `evaluation/synthesis.md`. Probed in headless Chromium
through the former Playwright runner (scratch entries under the session
scratchpad `gap2/`). Evidence files are in `properties/{slug}.md`. All
four target the current working tree.

### caret-offsets-and-direction-survive-restyle -- Re-style keeps the selection, direction included

| | |
|---|---|
| **Type** | Safety |
| **Property** | A frame re-style, a `restyleAll` from a highlighter install or removal, and an `el.value = el.value` echo leave `selectionStart`, `selectionEnd` and the selection direction (anchor before or after focus) unchanged, for a collapsed, forward, backward, host-element and final-`<br>` selection, over LF, CRLF and NBSP values. |
| **Invariant** | `Always` after each re-style op: `(selectionStart, selectionEnd)` equals the pre-op pair and `anchorOffset` vs `focusOffset` order (via `Range.comparePoint` on the anchor and focus) equals the pre-op order. |
| **Antithesis Angle** | Highlighter notifications and frames land between a user's selection change and the next edit; a notified `restyleAll` is the only re-style the user did not cause, so the selection moves under them. |
| **Why It Matters** | `restoreCaret` builds a forward Range with `addRange`, so a backward selection flips on any re-style. After a Prism grammar loads, Shift+Arrow then grows the wrong end of the selection. Offsets were correct in every probe. |

Provenance: Gap-fill: gap 3. Priority: P1. Hegel test: browser, new file
`test/hegel/caret.ts` (not written). Driver: H-browser. Run mode: CI-only
(deterministic per input).

**Open Questions:**

- Is selection direction part of the contract? The element defines no `selectionDirection`, but the browser keeps one on the live selection. `(needs human input)`

### foreign-dom-write-converges-or-resyncs -- A write by a page script or extension is reconciled

| | |
|---|---|
| **Type** | Safety |
| **Property** | After a foreign write to the host's children (insert an element or Text node, set `data` of an inner Text node, remove a span, set `textContent`, including on a host removed and re-inserted in one task) and one frame, the host holds only spans, Text and one trailing `<br>`, and form value, validity and `:state(empty)` agree with `el.value` (the visible text). |
| **Invariant** | `Always` once a frame (two rAFs and a task) has passed with no further op: (1) no foreign element child, (2) last child is one `<br>`, (3) `FormData` equals `el.value`, (4) `required`/`minlength` validity equals the recomputation from `el.value`, (5) the next typed edit leaves `serializeNodes` equal to `renderPreview`. `Always`, not `Sometimes`: a stale state is unbounded, not delayed. |
| **Antithesis Angle** | Translation, spellcheck and framework patches arrive at arbitrary points between edits, frames and microtask teardown; the same-task re-insert keeps the old setup, so no setup runs to repair it. |
| **Why It Matters** | Probe: a `<b>` or `<font>` inserted into the host stays after the frame, and `el.value` reads `"a X**b** ..."` while `FormData` still holds the old text. `textContent = ''` on a `required` host leaves it valid with form value `"abc"`. Undo after the next edit drops the foreign text with no step of its own. `textContent = 'foo'` plus same-task re-insert leaves no `<br>`. Nothing schedules a re-style or a commit for a foreign write. |

Provenance: Gap-fill: gap 9 (C10, C4). Priority: P1. Hegel test: browser,
add to `test/hegel/restyle.ts` as a fault op. Driver: H-browser. Run mode:
Antithesis (op order with frames and teardown).

**Open Questions:**

- Does the owner support foreign writes at all, or is the contract "the page sets `value`"? If unsupported, only clause (5) (no corruption on the next edit) stays. `(needs human input)`
- Should a foreign write be adopted (observer commits it) or reverted? The check holds either way if stated as "form value equals `el.value`". 

### failed-setup-leaves-no-document-listeners -- A setup that throws midway releases what it registered

| | |
|---|---|
| **Type** | Safety |
| **Property** | When setup throws after registering the `selectionchange` listener and the observers (for example a highlighter whose `subscribe` throws), removing the host and waiting two microtasks leaves the same number of document `selectionchange` listeners and live `MutationObserver`s as before the host was inserted. |
| **Invariant** | `Always` after remove plus microtasks: counts (from wrapping `document.addEventListener`/`removeEventListener` and `MutationObserver` before the first setup) equal the baseline. `Always` because teardown must hold on every path. |
| **Antithesis Angle** | A fault op (throwing `subscribe`, `attachInternals`, `ctx.form` hook) at insertion, repeated insert and remove cycles; leaks scale with the cycle count. |
| **Why It Matters** | Probe: 3 failed setups then removal left 3 `selectionchange` listeners and 9 extra observers, each holding its host alive. `ctx.onCleanup` is registered only at the end of setup (`src/index.ts:1263`). |

Provenance: Gap-fill: gap 10 (C7). Priority: P2. Hegel test: browser,
add to `test/hegel/lifecycle.ts`. Driver: H-browser. Run mode: CI-only.

**Open Questions:**

- Is a throwing `highlighter.subscribe` in scope, or must the fault be one the library itself can cause? `(needs human input)`
- Which setup steps can throw without a page fault (`attachInternals` unsupported, `ctx.form` missing)? `(partial: only subscribe probed)`

### script-command-throw-keeps-host-and-page-consistent -- A throwing `execCommand` does not strand an edit

| | |
|---|---|
| **Type** | Safety |
| **Property** | If the command run by the wrapped `document.execCommand` throws after it changed the host, the host is not left with a changed DOM, a stale form value and no `input` event: the edit is committed once (one `input`, one history step, form value equal to the text) or the DOM is restored. `scriptEditing` is cleared and the next edit commits normally. |
| **Invariant** | `Always` after the throw and a frame: `FormData == el.value`, and `inputs.length >= 1` if `el.value` changed. The second clause is the failing one. |
| **Antithesis Angle** | An exception at the wrong point of a multi-event command, injected with a flaky `execCommand` installed before first setup. |
| **Why It Matters** | Probe: after the throw `el.value` was `"abcX"`, `FormData` held `"abc"` and the page's `input` listener never ran (the host swallows the command's own `input` events while `scriptEditing`). The next edit repaired it, and one undo then removed both edits. `scriptChanged` itself is reset at the start of each command, so only the lost commit is real. |

Provenance: Gap-fill: gap 10 (C9). Priority: P2. Hegel test: browser, new
op in `test/hegel/commands.ts`. Driver: H-browser. Run mode: CI-only.

**Open Questions:**

- Can the original `execCommand` throw after editing in a real browser, or only a page's own monkey patch? `(partial: probe used a stub that edits then throws)`
