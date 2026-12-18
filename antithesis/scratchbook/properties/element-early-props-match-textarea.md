# element-early-props-match-textarea

Provenance: Focus 8 (lifecycle). Test surface: browser (tapout), real `<markdown-area>` vs `<textarea>` twin.

## Code paths

- `src/index.ts` prototype accessors for `value`/`defaultValue` (~:1285-1309): hold values in `earlyProps` WeakMap, `String(v)` then `normalizeAndTrim`.
- `takeEarlyProps` (~:1311) and setup (~:103-117): `storedDefault = early.defaultValue ?? oldDefault?.() ?? fromChildren`; `initial = early.value ?? (oldDefault ? host.textContent : storedDefault)`.
- Preact path: `test/preact.ts` (sets props before insert). Ticket 08 (deleted in 70de78a) mentioned an `earlyProps` TDZ error.

## Property

For a random sequence of pre-connect writes (`value=`, `defaultValue=`, `setAttribute`-free), then `appendChild` to a form, then optional post-connect `value=`/`defaultValue=`/`form.reset()`, the element's observable `value`, `defaultValue`, FormData entry and `textContent` equal those of a `<textarea>` that received the same sequence. Reading `value` before connection returns the same string as after connection (no value flip on first connect).

## Failure scenario

Wrong precedence (a later `defaultValue` overriding an earlier explicit `value`, or `value` following the default after being set), a value lost across upgrade, `String(v)` vs non-string mismatch (D13: post-setup `el.value = 5` throws while pre-setup coerces), double newline trimming (D15).

## Key observations

- Documented textarea divergences must be excluded from the generator: a leading `\n` is dropped by the element setters (README:251, followup 01), CRLF handled as LF in both.
- Non-string writes (`5`, `null`) are a separate generator branch; the textarea twin gives `'5'` and `''`. Before setup the accessor coerces with `String(v)` (so `null` -> `'null'`, differing from textarea `''`). Record both.
- Hegel browser run must create elements with unique ids and `el.remove()`; use `document.createElement` (upgrade path) not parser-created, plus a parser-created variant via `innerHTML` with children text.
- The `earlyProps` entry is deleted at setup, so a second connect after removal must not resurrect it.

## Oracle

`<textarea>` twin driven by the identical op list (skipping the leading-newline cases).

## Open questions (after investigation)

- Pre-connect `value` follows a later `defaultValue` write until `value` is set (as a textarea does), but after setup it does not (README: "Setting it does not change `value`"). Is the pre-connect behavior intended? `(needs human input)`

## Instrumentation status

Missing. `test/preact.ts` has example tests only.

## Evaluation refinements (2026-12-15)

Source: `evaluation/synthesis.md`. Applied to the catalog entry.

- Driver: Hegel-browser. Run mode: CI-only.
- Generator uses strings only; pristine-host default changes after setup excluded as documented.

### Investigation Log

#### Does `defaultValue` set before connect, with a `value` also set before connect, follow textarea precedence?

- Examined: `src/index.ts:1285-1315` (prototype accessors, `early.value ?? early.defaultValue ?? text`), setup's use of `takeEarlyProps`, README:251-252, probe `oq5/p3.ts` (F).
- Found: pre-connect, `defaultValue='dv'; value='vv'; defaultValue='dv2'` gives `['vv','dv2']` on both element and textarea, and the same after connect. A default-only host's `value` follows the default on both before connect. After setup the element's `value` stays at the old default when `defaultValue` is later changed (`d1` vs textarea `d2`); README documents that ("Setting it does not change `value`"), and after `value` is set both agree (`v`).
- Not found: a statement on why the pre-connect getter follows the default.
- Conclusion: pre-connect precedence matches. The post-connect divergence is documented, so the oracle excludes "default change on a pristine host after setup". The remaining question is the pre/post inconsistency (tagged above).

#### Is `null` -> `'null'` (pre-setup) vs throw (post-setup) a known divergence?

- Examined: README (no mention), ADRs (none), `git log --grep=coerc`, probe.
- Found: pre-setup `value = null` gives `'null'` (textarea `''`); `defaultValue = null` gives `'null'` on both; post-setup `value = null` throws TypeError. The public type is `value:string`, so non-strings are out of the typed contract. Neither behavior is documented; sut-analysis D13 lists only the post-setup throw.
- Conclusion: resolved for the property: the generator draws strings only. The two untyped divergences are recorded here, not as catalog questions.

Checked against `existing-assertions.md`: no Antithesis SDK assertions exist in `src/`; the only related instrumentation is Bombadil's `maxlengthHolds`, `formValueInSync` and `lineEndBreak` in `test/bombadil.ts:119-127`, none of which covers this property. Status stays Missing. Probes for this log ran as throwaway Chromium (Playwright) bundles of `src/index.ts` in the scratchpad `oq5/` folder; none touched `src/` or `test/`.
