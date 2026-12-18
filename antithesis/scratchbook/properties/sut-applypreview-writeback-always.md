# sut-applypreview-writeback-always

Gap-fill for Gap 6 of `evaluation/synthesis.md` (promote the SUT-side
suggestion of `restyle-never-changes-value` to an entry). ADR-019 makes the
host's `textContent` the value. `applyPreview` (`src/index.ts:132-143`) is
the only writer of the host's children and is called with the value it
must keep. If the markup it writes reads back as different text, the value
changed with no `input` event, no form sync, no validity update and no
history step: the D1 and D2 corruption, plus growth on every later
re-style.

## Site

`src/index.ts:142`, after `rendered = next` (and after `keepLineEnd`, so
the line-end `<br>`, which has no text, is in place):

`Always(host.textContent === value, "applyPreview: host text equals the
value it rendered")` with details `{ valueLength, textLength,
firstDiff, path }`, where `firstDiff` is the first differing index and
`path` is the caller (`setup`, `frame`, `value`, `history`, `script`,
`maxlength`, `list`, `format`, `reset`, `restore`, `setRangeText`),
passed as an extra argument.

All eleven callers (`index.ts:156, 198, 219, 385, 465, 633, 666, 787, 897,
1205, 1229`) go through this one function, so one site covers every write
path, including the frame path (`:219`) where `value` is the host's own
text and any change is growth.

## What it will report

- D1, D2 and the wider loss classes of `render-text-preserved` on every
  workload that types or sets such a value (`> > a\n> > b`, `1. *\n`,
  `[x]\n\n[x]: /u`, `> > \ta`).
- D16 under the adversarial highlighter: an astral numeric entity makes
  `textLength` miscount, and the patch drops the `\n` after a fence.
- D14 (NUL dropped) if NUL reaches the host.

These are known. The guard's value over the workload checks is that it
fires at the source, on any page (the demo under Bombadil included), with
the caller in the details, and without a model.

## Channel (implementability F1)

`applyPreview` runs only in the page. The JS SDK is not assumed to emit
from Chromium; fallback: push the entry to `window.__violations` and
`console.error('[antithesis] ' + message)`. The browser Hegel cases fail on
a new entry; Bombadil's `noConsoleErrors` (or an `always` extractor on
`window.__violations.length === 0`) reports it under Antithesis on the
harness or demo page; the Hegel driver relays entries to the Node SDK as
`Always` failures with the same message.

Workload-only fallback if `src/` stays untouched: a Bombadil `always` that
`renderPreview` text of `el.value` equals `el.value` approximates it but
needs `renderPreview` on `window` (harness page only) and cannot see a
write that is later overwritten in the same task.

## Why `Always`

It is checked on every write and must hold on each one; a single failure
is silent corruption. `AlwaysOrUnreachable` would be wrong: setup calls
`applyPreview` for every host, so the path is never unreached.

## Open questions with context

- Is a renderer gap a styling loss (then `applyPreview` should fall back
  to escaped text, and this guard becomes a pure regression check) or an
  accepted value change (then the guard needs an exclusion predicate for
  the accepted classes, or it fires on every gap value)? Same question as
  the catalog's first file-level question. `(needs human input)`
- Is reading `textContent` on every write acceptable in production, or
  only behind the instrumentation flag? It is O(n) per write on a path
  that is already O(n). `(partial: applyPreview already reads
  host.textContent once per write, at src/index.ts:137; behind the
  optional global hook the guard costs nothing when no hook is installed)`

### Investigation Log

#### Is a renderer gap a styling loss or an accepted value change? (2026-12-15)

- Examined: the catalog's first file-level question and its logs in
  `render-text-preserved.md` and `restyle-never-changes-value.md`; ADR-019,
  ADR-022, ADR-023; README `value` row ("always equal to the host's
  `textContent`"); AGENTS.md "Blocks and segments" and "Live preview
  re-styling" (`renderPreview()` "does not preserve the text of every
  value (reference links, some nested empty list items)"); the fault
  reports for the gap classes (`nested-blockquote-child-ranges-duplicate-text.md`,
  `nested-empty-list-item-marker-overruns-item.md`,
  `reference-link-negative-offsets-duplicate-text.md`,
  `nul-dropped-from-value.md`).
- Found: AGENTS.md records the gaps as current facts that tests must
  skip, not as a contract; the README promises the value is the text, and
  that a value set by script is rendered, which a gap breaks silently.
  The combined machine masks the gap classes (`gap` id) and resets the
  value, which shows how often a generator reaches them (71 masked hits in
  300 cases).
- Not found: a decision between "fall back to escaped text" and "accept
  the change".
- Conclusion: `(needs human input)` (the catalog's first file-level
  question).

#### Is a `textContent` read per write acceptable in production? (2026-12-15)

- Examined: `src/index.ts:132-143` (`applyPreview`), `:137`
  (`edits.touched(host.textContent === value)`), the build scripts in
  `package.json`, the hook design in `sut-path-reachability-anchors.md`.
- Found: `applyPreview` already computes `host.textContent` once per call,
  before the patch. The guard needs one more read after the patch (the
  text changes). Behind an optional global hook
  (`globalThis.__markdownAreaReport?.(...)`, checked before reading) the
  extra read happens only when a test installs the hook.
- Not found: an owner statement on production cost or on test hooks.
- Conclusion: `(partial: ...)`; whether to ship the check unguarded is the
  owner's.
