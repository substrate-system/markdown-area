<!-- redeye:entry ticket=blockquote-lines:1 attempt=1 outcome=done -->
## 2026-12-26 21:26 -- blockquote-lines/01 attempt 1 -- done

Effort: medium. Agent exit: 0. Subagents: 0. Cost: $0.93. Checked items: "Every line of a quote of several lines has the left border and the indent, in Chromium, in Firefox and in WebKit.", "A line that is not part of a quote has no border, including a blank line directly after a quote.", "`npx stylelint src/*.css` passes.".

### Agent notes
# 01-quote-border-on-every-line

Done. All three checklist items are met.

- `src/index.css`: `.md-blockquote` gained `-webkit-box-decoration-break`
  and `box-decoration-break`, both `clone`, with the one-line stylelint
  disable comment. Nothing else in the stylesheet changed.
- `AGENTS.md`: a note in "Theming and auto-growth".
- Ticket file: the three boxes are ticked.

No automated test was added: the spec and ticket forbid one for this CSS.
Red/green was a scratch Playwright script (deleted) that measured the left
edge of each line in Chromium 159, Firefox 159 and WebKit 27.2.
Before: only the first quote line at 11px, the others at 0. After: every
quote line at 11px, soft-wrapped and lazy lines included; plain lines at
0. Screenshots show no border on a blank line after a quote, between two
quotes, or on the empty last line after a final newline. The minified
build measured the same as the source.

`npx stylelint src/*.css`, `npm run lint` and `npm test` pass. AGENTS.md
and the ticket file were edited after the `npm test` run (docs only).

Not done, out of scope: nested quote border position, demo fenced code.
No blockers.

---
