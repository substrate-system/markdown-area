# 10: Theming and bounded auto-growth

**What to build:** Page authors can restyle the live preview with
ordinary CSS and three documented color properties, while the markdown
area grows naturally until the author's maximum height is reached.

**Blocked by:** 03 (Block live preview and container mapping).
**Touches:** `src/index.css`, `src/live-preview.ts` (styling hooks),
`test/index.ts`, `test/ssr.ts`.

**Status:** ready-for-agent

Follow ADR-003 and ADR-019. Finalize stable span class names as a
semver-covered styling API. Scope selectors under `markdown-area` and
use nested selectors. Expose custom properties only for marker color,
code background and link color. All CSS colors come from the global
color-variable set; do not add page-specific palettes or border radius.

Markers stay visible but dimmed. Token text receives its intended
typography, including underline-bold, larger headings and code fonts.
The language label remains visible and task markers remain plain text.

- [x] A long value grows the host until an author-supplied maximum
  height is reached, then scrolls inside it; reducing the value lets
  the host shrink while respecting the author's minimum height.
- [x] Editing and moving the caret through a capped-height value
  continue to work, preserving selection and the exact value.
- [x] Applying consumer styles through the styling hooks and custom
  properties leaves value, selection and decoded server-rendered text
  unchanged across the supported token kinds.
- [x] Empty values and terminal newlines remain editable without a
  sentinel character, extra break element or placeholder entering the
  value. Literal tabs and whitespace survive live preview rebuilding.

Use public value/selection APIs, observable sizing/scrolling behavior
and decoded SSR text. Do not assert exact classes, markup strings or
CSS in tests. Manually review each token kind, nested block decoration,
color overrides, focus styling and smooth typing with about 20KB of
value text. Record any unavailable device checks rather than claiming
they ran.
