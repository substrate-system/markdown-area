# composition-defers-restyle-and-recovers

Focus 2. Safety + liveness: while composing, no code path rewrites the host's
children; after `compositionend` (or any composition abort) the DOM converges
and edits/shortcuts work again.

## Code paths

- `composing` set at `compositionstart` (`src/index.ts:551`), cleared only at
  `compositionend` (:555-559: also sets `lastHostText`, `scheduleRestyle()`).
- `scheduleRestyle` (:212) returns early if `composing`, but the rAF callback
  (:215-220) does not check `composing`: a frame queued before
  `compositionstart` runs `applyPreview` under the IME (C2).
- `commitInput` maxlength branch (:663-692) calls `applyPreview` and
  `restoreCaret` regardless of `composing` (C2); `keepLineEnd` is skipped
  while composing (:655).
- Script handler returns `run()` unwrapped while composing (:612); Enter
  handler ignores composition (:928).
- Each `insertCompositionText` input is its own `'other'` commit (C3).
- No reset of `composing` on blur, removal, disable, `contenteditable`
  removal (C1). `edits` pending records grow during long compositions (C21).

## Failure scenario

Type a character (rAF queued), dispatch `compositionstart` in the same frame,
then the frame fires and rewrites spans around the composition node, breaking
the IME. With `maxlength`, a composition input past the limit triggers a sync
`applyPreview` mid-composition. If `compositionend` never arrives (blur,
`disabled`, remove), `composing` stays true: no re-style, no line-end `<br>`,
no list Enter, script edits unwrapped, forever.

## Key observations

- Synthetic composition events (`compositionstart/update/end` plus
  `execCommand('insertText')` through `userEdit`, or direct text-node
  mutation) cannot reproduce a real IME; the property is about the flag and
  scheduling, not IME fidelity (assumption from sut-analysis: all IME findings
  are code reading only).
- Op alphabet: type, compStart, compUpdate(text via text-node write + input
  event inputType insertCompositionText), compEnd, blur, setAttr(disabled),
  remove/insert, awaits (rAF between ops). Oracle: instrument via a
  MutationObserver on the host's children that records writes between
  compStart and compEnd -- assert only the browser's own composition node
  mutated (no span replaced) -- plus eventual `serializeNodes ===
  renderPreview` after the last op quiesces with `composing` ended.
- Stuck-flag liveness: after blur/disable without compEnd, an Enter in a list
  must still continue it (use as probe).

## Open questions

- Does each engine always deliver `compositionend` on cancel, blur or disable? `(partial: Chromium with a CDP-driven IME delivers it on blur, disable, readonly, hide and cancel but not on element removal; Firefox and WebKit not probed, no IME driver there)`
- Is one undo step and one `input` per composition update (C3) intended? `(needs human input)`

## Instrumentation status

Missing; no SDK assertions and no Bombadil composition action. Suggested
`Unreachable`/`Always(!composing)` at the top of the rAF body (missing).

## Evaluation refinements (2026-12-15)

Source: `evaluation/synthesis.md`. Applied to the catalog entry.

- Driver: Hegel-browser. Run mode: Antithesis.
- Priority P2 -> P1 (wildcard W4: composition is the main Android typing path, ticket 10).
- Controlled echo (`el.value = el.value` in a page `input` listener) added as a reported sub-case; the queued edit must change markup for the frame to matter. C3 moved to its own gap.

### Investigation Log

#### Does each engine always deliver compositionend on cancel, blur or disable?

- Examined: `oq3/ime2.cjs`, Chromium (Playwright + CDP `Input.imeSetComposition`, a real composition, not synthetic events): started a composition on the host, then blurred, set `disabled`, set `readonly`, hid it, and cancelled with an empty composition.
- Found: `compositionend` fired in each of those cases (before `blur` where blur applies). Removing the host mid-composition delivered no `compositionend`. The Escape key through `keyboard.press` did not cancel the composition in this harness.
- Not found: Firefox and WebKit behaviour (Playwright can launch them but offers no IME driver); real OS IMEs and mobile.
- Conclusion: `(partial: ...)`.

#### Is one undo step per composition update (C3) intended?

- Examined: `oq3/ime3.cjs` (CDP IME: three `imeSetComposition` updates, then `insertText` commit), `commitInput` ('other' kind for non-`insertText` input types), ADR-012, ADR-026, README (no mention of composition history).
- Found: C3 confirmed in Chromium: events `compositionstart, update, input, update, input, update, input, update, input, compositionend`; undo needed 4 presses to reach the empty value (first Ctrl+Z gave the intermediate string `にほん`).
- Not found: any document stating the intent.
- Conclusion: `(needs human input)`.

#### Not a question, recorded as property evidence (C2)

- Probe `oq3/comp2.js`: with `'x *a'` and a native `*` typed (frame queued), then `compositionstart` before the frame: the frame rewrote the host (childList 1 removed, then 2 added) under composition, confirmed. With `maxlength=5`, a composition-time insert past the limit caused a synchronous rewrite (childList removed then added) and the value cut to `abcde`. A frame whose markup already matches writes nothing (ADR-022), so a test must queue an edit that changes markup (typing the closing `*`).

Probe scripts: `/private/tmp/claude-501/s/109694201414/scratchpad/oq3/` (Chromium via Playwright; harness `run.cjs` + `page.js`).
