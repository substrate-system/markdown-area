# restore-nbsp-terminates

Focus 5 (Resource Boundaries; unbounded loop). Node.

## What led here

`restoreNbsp(html, code)` in `src/prism.ts:35-58`:

```
if (ch === '<') { const end = html.indexOf('>', i) + 1; ...; i = end }
else if (ch === '&') { const end = html.indexOf(';', i) + 1; ...; i = end; pos++ }
```

`indexOf` returning -1 gives `end = 0`, so `i` is reset to 0 and the loop
restarts from the beginning forever, while `out` grows unbounded: an
infinite loop with unbounded memory growth, not just a hang. Triggers:
a `<` with no later `>`, or an `&` with no later `;`, in the HTML returned by
`Prism.highlight`, with `code` containing U+00A0 (the early return at `:36`
skips everything otherwise).

Unreachable today with unmodified Prism because it encodes `<` and `&` in
text (`util.encode`) and every `<` it emits closes. But `Prism.highlight` is
global and plugin-extensible (hooks such as `wrap`, custom grammar `alias`,
`Prism.hooks.add('after-tokenize')`), and a grammar that returns raw text from a
`inside` pattern has no such guarantee. C15 in sut-analysis.

Also note the entity branch counts one character per entity (`pos++`): an
astral entity or a literal `&` that is not an entity in `code` shifts `pos`
and puts NBSP back at the wrong spaces (value text corruption, not a hang).

## Test design hazard

The test must not hang the runner. Run the property in a child process or
Worker with a watchdog (kill after N ms) and report "did not terminate" as the
failure. Do not run it in the main Hegel process.

## Open questions

- Is a malformed-HTML Prism setup realistic for adapter users? `(partial: unreachable with stock Prism core and the shipped grammar loaders, since Prism encodes angle brackets and ampersands in text; whether a third-party wrap hook or plugin can emit an unterminated one was not established)`
- Should the adapter return `html` unmodified when no terminator exists? `(needs human input)`

## Instrumentation status

Missing. `restoreNbsp` is unexported; test it through `prism(...).highlight`
by replacing `Prism.highlight` on the (global) Prism object the adapter uses,
or by registering a hostile grammar. No SDK assertion covers it.

## Evaluation refinements (2026-12-15)

Source: `evaluation/synthesis.md`. Applied to the catalog entry.

- Driver: Hegel-node. Run mode: CI-only.
- Watchdog is out of process (child process with `--max-old-space-size`, or `vm` with `timeout`) and caps memory (implementability F7).

### Investigation Log

#### Is a malformed-HTML Prism setup realistic for adapter users?

- Examined: `src/prism.ts:35-58`; `node_modules/prismjs/components/prism-core.js` (`util.encode` escapes `&` and `<`; the `wrap` hook can change `env.content`); README and ADR-021 (adapter claims safety because Prism encodes input). Probe `oq3/nb.ts` in child processes with `timeout 4` and `--max-old-space-size=200`, replacing `Prism.highlight` and calling `highlight('a\u00a0b c', 't')`.
- Found: well-formed HTML (`'a b <span>c d</span>'`, `'a &amp; b'`) returns. `'a <b b '` (a `<` with no `>`) and `'a &amp b c'` (an `&` with no `;`) never return and exhaust the 200 MB heap (the output string grows without bound), so the failure is a hang plus memory growth, as C15 says.
- Not found: a documented grammar, plugin or hook in this repo that produces such output with stock Prism. Third-party Prism plugins were not inspected.
- Conclusion: `(partial: ...)`. Severity stays low and the property stays cheap; it must run in a child process with a kill timer.

#### Should the adapter return html unmodified when no terminator exists?

- Examined: the code and docs (no statement); the fallback would make the post-condition "text equals code or html unchanged".
- Conclusion: `(needs human input)`. Until then the oracle is termination (bounded output) for malformed HTML and text equality for well-formed HTML.

Probe scripts: `/private/tmp/claude-501/s/109694201414/scratchpad/oq3/` (Chromium via Playwright; harness `run.cjs` + `page.js`).
