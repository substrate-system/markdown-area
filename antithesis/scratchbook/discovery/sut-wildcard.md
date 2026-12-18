---
sut_path: /Users/nick/code/markdown-area
commit: 1b7145280df289b7b26187a1a52d00b72c340342
updated: 2026-12-15
external_references: []
---

# SUT discovery -- wildcard focus

Scope: everything in `src/`, read against `AGENTS.md`, `README.md`, the
ADRs and `.scratch/fix-batch-followups/issues/`. Claims below are marked
**confirmed** only where a throwaway probe exhibited the behavior (pure
modules bundled for Node, or the element bundled into headless Chromium
1.65 Playwright, page-local, no port 8123). Probe scripts live in
`/private/tmp/claude-501/s/109694201414/scratchpad/wc/` (`probe1..4.ts`,
`run.cjs`, `run2.cjs`, `run3.cjs`). No source or test file was changed.

## 0. The frame question: "value === textContent" is a tautology, not a guarantee

ADR-019 and the README (`README.md:251`, "always equal to the host's
`textContent`") present `value === textContent` as an invariant. In code it
is a definition: the getter returns `host.textContent`
(`src/index.ts:459-461`). Nothing checks that the DOM written by
`applyPreview()` (`src/index.ts:132-143`) has the text it was asked to
render. So every way the renderer, the parser, or the patcher loses or
adds a character shows up as a **silent change of `value`**, not as a broken
invariant.

What this means for the PBTs: an oracle that compares `el.value` with
`el.textContent` can never fail. The oracle must be an **external model** of
the value: a pure string model of the operations, or a `<textarea>` on the
same page that gets the same operations. The only real form of ADR-019 is
`text(renderPreview(v)) === v` for all `v` (pure, Node), plus "after
`el.value = v`, `el.value === normalize(v)`" (browser).

AGENTS.md calls the full render "the oracle" for the incremental render
(ADR-024). I checked that relationship and it holds: 60,000 random
single-edit differentials of `rerenderSegments` vs `renderSegments` (3
seeds, line-structured generator, `probe4.ts`) found **0** mismatches. The
weak link is the oracle itself (section 1). Effort should go to the full
render and to the DOM write path, not the incremental optimization.

## 1. The full render loses or adds text, and the element corrupts the value (confirmed)

`renderPreview` does not preserve text for a much wider class than AGENTS.md
lists ("reference links, some nested empty list items", "a nested
blockquote over two lines"). A line-structured generator (random container
prefix per line from `> `, `> > `, `- `, `1. `, `- [ ] `, indents, then 0-2
inline atoms) found 20 mismatches in 30,000 values for one seed
(`probe3.ts`). Shortest examples:

- `"> b*\n> > <!--\n> > "` -> text `"> b*\n> > <!--\n> > > "`
- `"2) a\n   *a\n  *a*\n> > \n> > "` -> adds a `>`
- `"> > http://x.y **b**\n> > \n* "` -> adds a `>`
- `"    \n<http://x> [x]\n> > [x]: /u\n..."` -> `"<http://x> [[ [x]"`
- `"2) ```\n>\n> > --> [x]: /u\n>![i](p) 😀"` -> the output holds a **lone
  high surrogate** `\ud83d` (the markup cut a surrogate pair in half).

A flat-atom generator with no line structure found **0** in 40,000
(`probe2.ts`). So a generator built from lines with container prefixes is
what finds these. Nested `> > ` across lines is the main trigger.

**Consequence in the element (confirmed, `run.cjs` j1/j2):**
`el.value = '> > a\n> > b'` then reading `el.value` gives
`'> > a\n> >> > b'`, so the setter itself corrupts the value. After one typed
character it is `'> > a\n> >> > > >> > bc'`. Rendering is not idempotent.
Feeding the text back in grows it exponentially (pure iteration of
`v -> text(renderPreview(v))`: 1, 3, 7, 15 copies of the `> ` run).
`applyPreview()` has no fallback (e.g. plain escaped text when the
rendered text differs from the value). Server render has the same problem:
`MarkdownArea.render({}, {children:'> > a\n> > b'})` writes the duplicated
markup, so a hydrated page starts with a corrupted value.

Oracle for PBT: `stripTags+unescape(renderPreview(v)) === v` (pure, cheap,
Node). In the browser: `el.value = v; el.value === v` (for `v` with no CR,
no leading `\n`, no NUL).

## 2. Every write path does its own bookkeeping, and they disagree (cross-cut)

Each path that changes the value updates a hand-picked subset of derived
state. Matrix from `src/index.ts`:

| Path (line) | form value | validity | history | `valueAtFocus` | `input` |
|---|---|---|---|---|---|
| `value` setter (462-474) | yes | yes | clear | yes | no |
| `setRangeText` (338-433) | yes | yes | **none** | **no** | no |
| `reset` (1203-1216) | yes | yes | clear | yes | no |
| `restore` (1221-1238) | yes | yes | clear | no | no |
| undo/redo `applyHistoryEntry` (192-210) | yes | **no** | move | no | yes |
| list Enter `applyListEdit` (778-805) | yes | yes | push | no | yes |
| format `executeFormat` (880-917) | yes | yes | push | no | yes |
| typed input `commitInput` (648-713) | yes | yes | push | no | yes |

Gaps this exposes, all **confirmed** in Chromium:

1. **Undo/redo never recomputes validity** (`applyHistoryEntry` has no
   `updateValidity()`, `src/index.ts:192-210`). A `required` host: type `x`,
   then Ctrl+Z. The value is `''`, but `validity.valueMissing === false` and
   `checkValidity() === true` (`run.cjs` a_*). The same applies to
   minlength and maxlength after undo or redo. Form submission lets an
   empty required field through.
2. **`setRangeText` is not cleared from history, and the next undo takes it
   away.** `'abc'`, `setRangeText('X',0,0)`, type `d` -> `'Xabcd'`, Ctrl+Z ->
   `'abc'` (`run.cjs` g_*). One undo removes both the keystroke and the
   script edit. README `:286-288` says script changes "are not added to the
   undo history". The history entry the next push builds on is still the
   value from before `setRangeText`, so undo jumps past it. The value
   setter clears history to avoid exactly this. `setRangeText` does not.
3. **`setRangeText` while focused, then blur, fires `change`** (1 event;
   textarea: 0), because `valueAtFocus` is not updated (`run2.cjs`
   srt_change). This contradicts README "Programmatic changes": "calling
   `setRangeText()` ... fire no `input` or `change` event".
4. **Setting the `name` attribute after setup leaves the field out of
   `FormData`.** `syncFormValue()` runs only on value changes and in the
   `name` property setter (`src/index.ts:490-500`). The attribute observer
   filter (`src/index.ts:1193-1199`) has no `name`. After
   `el.setAttribute('name','body')`, `new FormData(form)` has no entry
   (`run.cjs` c_formdata = `[]`). It stays missing until the next edit.
   Bombadil's `formValueInSync` (`test/bombadil.ts:123`) would catch this
   if its action set included attribute writes.

Suggested PBT: a single `consistent(el)` checker run after **every**
operation in a random op sequence:

- the validity flags equal a recomputation from (value, attributes)
- `FormData.getAll(name)` is `[value]` when the host is named and enabled
- `:state(empty)` is set exactly when `value === ''`
- the last child is a `<br>`
- `value` equals the model value

Add op kinds that cross paths: value set, `setRangeText`, typing via
`userEdit`, undo, redo, `setAttribute` on `name`/`required`/`maxlength`,
and reset. This one property finds 1, 2 and 4 above.

## 3. Re-entrancy: a page `input` listener that edits through execCommand (confirmed)

The capture `input` listener returns at once while `dispatching` is true
(`src/index.ts:592`). The script-edit handler only commits when
`scriptChanged` was set by that listener (`src/index.ts:610-641`, check at
624). So an `execCommand('insertText')` made **inside** a listener for the
element's own re-dispatched `input` event (a smart-dash or auto-pair
helper) has these effects:

- the native `input` events of the inner edit reach page listeners
  unfiltered
- `scriptChanged` stays false, so nothing is committed: no form sync, no
  validity, no history push
- Chromium's multi-line split and trailing newline are not repaired

Probe (`run.cjs` b_*): a listener turns `--` into an em dash. The value is
`'a—'`, `FormData.get('re')` is `'a--'`, and undo goes to `'a-'`, so the
dash edit was never a history step. The same happens for listeners on
the `input` events that undo, list Enter and formatting dispatch.

PBT angle: random "page listener" behaviors (none, `value=`,
`setRangeText`, `execCommand insertText` and `delete`) attached to
`input`, interleaved with user edits. Then check `consistent(el)` from
section 2.

## 4. Selection is document-global, not per element (confirmed)

The element has no selection state of its own. `selectionStart` and
`selectionEnd` read `document.getSelection()` (`src/index.ts:158-167`,
`src/selection.ts:32-45`), and every selection setter writes it
(`restoreCaret`, `src/selection.ts:47-62`). Effects that differ from
`<textarea>`:

- With hosts A and B, `B.setSelectionRange(2,2)` makes
  `A.selectionStart/End` read `0,0` (A had `1,3`). Two textareas keep their
  own (`run.cjs` h).
- **`B.setSelectionRange()` moves focus to B.** With A focused, a script
  sets B's caret, then the user types `Q`. `Q` lands in B and
  `document.activeElement` is B (`run3.cjs`). `textarea.setSelectionRange`
  never moves focus. A page that restores caret positions of several
  editors (draft restore, autosave) takes the user's keystrokes.
- `setRangeText(r)` with no offsets while the document selection is
  elsewhere replaces at offset 0, because `getSelection()` falls back to
  `{0,0}` (`src/index.ts:162-166`). A textarea uses its own remembered
  selection.

Oracle: a textarea twin per host. "Operations on host B never change
A's `value`, `selectionStart/End`, or which element is focused."

## 5. Equivalent APIs disagree on input normalization

- **Non-string values throw.** `el.value = 5` -> `TypeError:
  value.replace is not a function`. `el.value = null` throws too, where a
  textarea gives `''` (`run.cjs` f_*). The prototype accessor used before
  setup does call `String(v)` (`src/index.ts:1303`). The host accessors
  after setup do not (`src/index.ts:463`, `:484`). `setRangeText` with a
  non-string `replacement` throws the same way (`:375`). So framework
  bindings that pass numbers work before upgrade and throw after.
- **U+0000 is dropped.** `el.value = 'a\0b'` -> `'ab'` (`run.cjs` d_nul).
  `escapeHtml` (`src/live-preview.ts:487-493`) passes NUL through, and the
  HTML parser drops it when `patchHost` parses the markup in a
  `<template>` (`src/patch.ts:239-240`). `patch.ts textLength()` still
  counts it (`src/patch.ts:167-173`), so DOM offsets after a NUL are one
  off. Other C0 controls survive (`\v`, `\x01`). The generator should
  include U+0000.
- **The leading-newline rule differs per path.** The value and defaultValue
  setters drop one leading `\n` (`normalizeAndTrim`, `src/index.ts:1448`).
  `setRangeText` and `restore` keep it. So `el.value = el.value` is not
  idempotent for values that start with `\n`. This is documented today
  (README:251) and slated to change (ticket
  `.scratch/fix-batch-followups/issues/01-setters-keep-leading-newline.md`).
  PBTs need a filter for it until then.
- **Documented divergences from textarea** (a textarea-oracle PBT must
  filter these):
  - reversed `setSelectionRange(5,2)` gives `[2,5]` (textarea `[2,2]`,
    `run.cjs` i; README:264 says "swapped")
  - negative offsets are clamped, not wrapped (`src/index.ts:299-306`)
  - script-set over-long values report `tooLong` (README:220; a textarea
    reports `tooLong` only after a user edit)
  - validity is single-flag by priority, not independent flags
    (`src/index.ts:236-294`)
  - `input` is a plain `Event` with no `inputType` (README:380)

## 6. Markup drops one leading newline twice (confirmed)

ADR-017 and README:174 say "one leading newline is dropped". That is
done a second time where the platform already dropped it once:

- **Fallback textarea:** in `<markdown-area><textarea>\n\nfoo</textarea>`
  the HTML parser already drops the first `\n`, so `defaultValue` is
  `'\nfoo'`. `extractDefault` then calls `normalizeAndTrim` again
  (`src/index.ts:1459-1462`). The value is `'foo'` (`run2.cjs` fallback).
  Without JS the same form submits `'\nfoo'`, with JS `'foo'`. This breaks
  the progressive-enhancement parity the README promises for the fallback
  textarea.
- **Server render -> hydrate:** the server trims once
  (`src/index.ts:39`), so `children:'\n\n# T'` renders text `'\n# T'`. The
  test pins this: `test/ssr.ts:364-377`. On upgrade, `extractDefault`
  trims again: the hydrated `value` is `'# T'` (`run2.cjs` ssr). The server
  shows one value and the client edits another. No browser test hydrates a
  value that starts with a newline (`test/index.ts:7068-7100` uses one with
  none).

PBT: for random `s`, check that
`hydrate(MarkdownArea.render({}, {children:s})).value ===
normalizeAndTrim(s)`. Also that a host holding a fallback `<textarea>`
whose content is `s` has `value === textarea.defaultValue`.

## 7. Highlighter contract allows output the patcher miscounts (confirmed)

The `Highlighter` contract (`src/live-preview.ts:11-19`) only requires that
the returned HTML's text content equals `code`. `patchHost` measures
segment lengths with a regex, `textLength()` (`src/patch.ts:167-173`).
That regex counts every entity as **one** character. A numeric entity for
an astral code point (`&#128512;`, 2 UTF-16 units) is undercounted, and
named entities that expand to two code points would be too. With a
contract-conforming highlighter that encodes astral characters as `&#N;`,
`'```js\n😀😀\n```\n\nhello world'` plus one keystroke at the end becomes
`'```js\n😀😀\n```hello world!'`: the `\n\n` after the fence is
deleted (`run2.cjs` hl2). Later edits corrupt it further (hl3, hl4). Prism
never emits numeric entities (its encoder only touches `&`, `<`, NBSP), so
the shipped adapter is not affected. Third-party adapters (highlight.js
emits `&#x27;`, which is BMP and harmless) are a risk.

Also in `textLength`, the `<[^>]*>` tag stripper miscounts an attribute
value that holds `>`.

PBT: an adversarial highlighter generator that, for each character of
`code`, picks one of {raw if safe, named entity, decimal entity, hex
entity} and wraps random runs in `<span>` with random attributes (`>`
included). The property: after any edit sequence, `el.value` equals the
model.

## 8. Formatting toggles are not involutions (confirmed)

AGENTS.md calls `applyFormatting` "symmetric"
(`src/index.ts:807-855`). It only checks the marker right next to the
selection, so applying it twice is identity only when the first
application wraps:

- `***abc***` with `abc` selected, Ctrl+I twice: `**abc**`, then `*abc*`
  (`run2.cjs` fmt).
- `****` with the caret at 2, Ctrl+I twice: `**` at 1, then `''`.
- Ctrl+I on bold text strips one `*` from each side, so bold becomes
  italic.

A naive "toggle twice = identity" property fails. The real property is
narrower: if `f(x)` wraps, then `f(f(x)) === x`.

`executeFormat` refuses any result longer than `maxlength`, including an
**unwrap** that makes the value shorter, when the value is already over
the limit (`src/index.ts:888-894`). `'**abcdef**'` with `maxlength=3` and
Ctrl+B stays unchanged (`run2.cjs` unwrapOverMax).

## 9. Enter's list rules are not the tokenizer's list rules (confirmed)

`getListContinuation` (`src/index.ts:723-776`) uses regexes. Fenced code
is excluded with the lexer (`inFencedCode`), but nothing else is checked
against it:

- Indented code: `'para\n\n    - code'` + Enter -> `'...\n    - '` gets a
  list marker (`run2.cjs` enterIndented).
- An ordered marker with more than 9 digits is not a list item in
  CommonMark or marked, but `'1234567890. x'` + Enter -> `'1234567891. '`
  (enterBig). `parseInt` also loses precision past 2^53.
- No continuation inside a blockquote (`> - a`) because the regex is
  anchored at `^\s*`.

Oracle: "Enter inserts a list marker only if `marked` puts the caret's
line in a list item". That is the same trick `inFencedCode` uses: a
private-use marker character plus a lex.

## 10. Hypotheses not confirmed (no IME driver used)

- During IME composition each `insertCompositionText` input runs
  `commitInput('other')` (`src/index.ts:599-602`). So each intermediate
  composition string is its own undo step and its own `input` event.
- The maxlength path calls `applyPreview` even while `composing`
  (`src/index.ts:663-666`; only the line-end fix is guarded at `:655`). That
  rewrites the DOM under an active composition, which ADR text says to
  avoid. Both can be driven with CDP `Input.imeSetComposition`.
- The keydown redo check is `e.key === 'z' && e.shiftKey`
  (`src/index.ts:1027-1031`). On Windows and Linux Ctrl+Shift+Z reports
  `key === 'Z'`, so it falls through to the native `beforeinput
  historyRedo` path, which probably saves it.
- If `renderSegments` throws (marked's "Infinite loop on byte" error),
  nothing catches it. Then setup, the value setter and the rAF restyle
  throw. Only `inFencedCode` catches (`src/tokenizer.ts:356-362`). No
  trigger input was found.
- `lexBlocks` silently skips a block whose `raw` is not found in the source
  (`src/tokenizer.ts:82`). Where that happens, segment text and value can
  diverge.
- A host inside a shadow root: `document.activeElement` is the shadow host,
  so `onScriptEdit` routing (`src/script-edit.ts:48-50`) never finds the
  handler. A multi-line insert still produced the right value in one probe
  (`run.cjs` e_*), but the per-line `input` events and history entries
  were not checked.

## Productive generators and oracles (summary for Hegel)

1. A line-structured markdown generator (container-prefix stack plus inline
   atoms, NUL and astral characters included). It drives the pure
   text-preservation oracle and SSR round-trip.
2. A `<textarea>` twin on the same page. It is the oracle for value,
   selection, focus, events and validity, with filters for the documented
   divergences (section 5).
3. A derived-state checker `consistent(el)` after every op (section 2).
4. An adversarial but contract-conforming highlighter (section 7).
5. Page-listener behaviors as part of the op alphabet (section 3).
6. Multi-host op sequences for isolation (section 4).

## Areas examined

- `src/index.ts` (whole file)
- `src/live-preview.ts`, `src/patch.ts`, `src/selection.ts`,
  `src/serialize.ts`, `src/history.ts`, `src/script-edit.ts`,
  `src/prism.ts` (whole files)
- `src/tokenizer.ts`: entry points, `lexBlocks`, `toBlocks`,
  `inFencedCode`
- `README.md` (default value, attributes, properties, methods,
  programmatic changes, events)
- ADR-011, ADR-015, ADR-017 (claims), `AGENTS.md`
- `.scratch/fix-batch-followups/issues/01-04`
- `test/ssr.ts` (leading-newline tests), `test/index.ts` hydration tests
  (grep)
- `antithesis/scratchbook/existing-assertions.md`
- marked's throw sites (grep in `node_modules/marked/lib/marked.esm.js`)

Probes (all page-local or Node, outside the repo):

- pure text-preservation fuzz, flat and line-structured
- incremental vs full render differential, 60k cases
- 3 Chromium probe runs covering sections 1-9

## Assumptions

- Headless Chromium from Playwright 1.65 behaves like the tapout runner's
  Chromium for selection, focus and `execCommand`. Firefox and WebKit were
  not probed.
- Synthetic `KeyboardEvent` keydown for Ctrl+Z, Ctrl+I, Ctrl+B and Enter
  goes through the same handler as real keys (`src/index.ts:919`). Real
  keystrokes were used only in `run3.cjs`.
- The probes bundled the source from `src/` at the commit above, not
  `dist/`.
- "Textarea semantics" means Chromium's `<textarea>` on the same page, as
  the existing tests and ticket 01 use it.

## Open questions

- Is the double leading-newline drop for the fallback textarea intended?
  README:199 says "with one leading newline dropped", which can be read
  either as the parser's drop or as an extra one.
- Is the SSR-then-hydrate loss of a second leading newline known? Ticket 01
  keeps markup trimming "unchanged" and does not mention hydration.
- Should `setRangeText` clear history like the value setter, or should it
  be recorded? README says only that it is "not added".
- Should `applyPreview` fall back to plain escaped text when the rendered
  text differs from the value? This is a design choice for the owner. It
  would turn every renderer gap (section 1) from data corruption into a
  styling loss.
- Is the Highlighter contract meant to allow numeric entities? If not,
  the contract text in `src/live-preview.ts:11-19` should say so.
  Otherwise `textLength` must parse entities.
- Which inputs make marked throw, and what should the element do then?
- What happens under IME composition (section 10)? This needs a CDP-driven
  probe.
