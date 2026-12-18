# aria-mirrors-and-empty-state-track-attributes -- evidence

Gap-fill: gap 12 (G-E-9). Probe: /private/tmp/claude-501/s/109694201414/scratchpad/gap3/probe.entry.ts (section D), Chromium,
internals read through an `attachInternals` wrapper like `hostWithInternals`.

Code: `syncPlaceholder`, `syncRequired`, `syncReadOnly` run at setup and from
one MutationObserver (`index.ts:1135-1197`); `syncEmpty()` runs in
`applyPreview` and `commitInput`.

Oracle: after settle (one task), ariaPlaceholder equals
`getAttribute('placeholder') || null`, ariaRequired equals
`hasAttribute('required') ? 'true' : 'false'`, ariaReadOnly likewise for
`readonly`, and `:state(empty)` iff `el.value === ''`, across attribute churn,
all write paths and lifecycle ops.

## Open questions

- None.

### Investigation Log

#### Do the mirrors and `:state(empty)` follow the attributes and the value?

- Examined: `src/index.ts:148` (`syncEmpty`), `:1135-1197` (mirror sync
  and the attribute observer). Probe section D (one pass, not generated).
- Found: no counterexample. Init `ariaPlaceholder 'p'`, `ariaRequired
  'true'`, `ariaReadOnly 'false'`, `:state(empty)` true. Empty placeholder
  gives null; removal gives null; `readonly` + `placeholder` set in one
  task are both mirrored; `required` removal gives `'false'`;
  `:state(empty)` flipped correctly after `value=`, `execCommand('delete')`,
  `setRangeText`, remove/re-insert, and an attribute removed while the host
  was detached (the observer persists while detached, `contenteditable`
  restored).
- Not found: in the probe, undo to empty (its value-set cleared history),
  re-insert after a form move, teardown ordering.
- Conclusion: kept as a model check. Second pass (2026-12-15): the Hegel
  property in `test/hegel/input.ts` has an undo op and form moves and
  passes 100 cases (`scratchpad/input/full1.log`), which covers the probe's
  gaps; no fault report names this property.
