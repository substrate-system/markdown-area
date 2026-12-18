---
sut_path: /Users/nick/code/markdown-area
commit: 1b7145280df289b7b26187a1a52d00b72c340342
updated: 2026-12-15
external_references: []
---

# Existing Antithesis Assertions

## Summary

The SUT (`src/`) contains **no Antithesis SDK assertions**. No source file
imports an Antithesis SDK (`@antithesishq/*`) and none calls
`assertAlways`, `assertSometimes`, `assertReachable`, `assertUnreachable` or
their equivalents.

Scan: `grep -rniE "antithesis|assert_(always|sometimes|reachable|unreachable)|
assertAlways|assertSometimes|assertReachable|assertUnreachable" src test
example` at the commit above.

## Related instrumentation (not SDK assertions)

`test/bombadil.ts` is a Bombadil (Antithesis's browser property tester,
`@antithesishq/bombadil`) specification for the demo page. It is workload-side,
runs in a real browser against `npm start`, and defines three `always`
properties plus Bombadil's default page properties:

| File:line | Kind | Name | What it checks |
|---|---|---|---|
| test/bombadil.ts:119 | `always` | `maxlengthHolds` | No defined host has `textContent.length > maxlength` |
| test/bombadil.ts:123 | `always` | `formValueInSync` | For named, enabled hosts in a form, `FormData.getAll(name)` is exactly `[textContent]` |
| test/bombadil.ts:127 | `always` | `lineEndBreak` | Every defined host's last child is a `<br>` (ADR-026) |
| test/bombadil.ts:28-33 | default properties | `noConsoleErrors`, `noHttpErrorCodes`, `noUncaughtExceptions`, `noUnhandledPromiseRejections` | Page-level health |

Evidence files treat these three as **partially present** coverage: they run
only under Bombadil against the demo page, not in the SUT and not in the
unit or browser test suites.

## Assumptions

- `test/_orig/` holds older copies of test files and was excluded as
  non-authoritative.

## Open Questions

- None.
