# Issue tracker: Local Markdown

Issues and specs for this repo live as markdown files in `.scratch/`.

## Conventions

- One feature per directory: `.scratch/<feature-slug>/`
- The spec is `.scratch/<feature-slug>/spec.md`
- Implementation issues are one file per ticket at
  `.scratch/<feature-slug>/issues/<NN>-<slug>.md`, numbered from `01`,
  never a single combined tickets file
- Triage state is recorded as a `**Status:**` line near the top of each
  issue file (see `triage-labels.md` for the role strings)
- Dependencies are recorded as a `**Blocked by:**` line near the top of
  each issue file, listing the numbers of the tickets that must complete
  first, or `None`. A ticket in another feature is `<feature> <NN>`,
  where `<feature>` is its `.scratch/<feature>/` directory name
  (a path such as `rollout/billing` for a nested feature),
  repeated before each of its numbers. List every number: `03-05`
  means 3 and 5, and a feature name before it applies to both. Notes
  in parentheses are ignored. The list may wrap onto the next lines
  and ends at a blank line, the next `**Field:**` line, a heading or
  a checklist item. Example:
  `**Blocked by:** 01, 02, newsletter-audit 16 (shares the import route)`
- A field marker counts only at the start of its line, after optional
  indentation or a `-` list marker, so a marker quoted inside other text
  is ignored
- Comments and conversation history append to the bottom of the file under
  a `## Comments` heading

## Ticket directories (`redeye --micro`)

The `microtickets` skill writes a ticket as a directory instead of a
file, for runs with `redeye --micro`:

```
.scratch/<feature-slug>/issues/
  01-parse-config/
    index.md
    01-read-file.md
    02-validate-fields.md
```

- The directory is named `<NN>-<slug>`, numbered from `01` like a
  ticket file
- `index.md` holds the ticket's `**Status:**`, `**Blocked by:**` and
  `**Touches:**` lines, then the context every item shares. It has no
  checkboxes. Blocking edges are written here only; items have none
- Each item is a file `<NN>-<slug>.md` in the same directory, numbered
  from `01`, with its own `**Status:**` line (`ready-for-agent` or
  `done`), a `**Touches:**` line, the one behaviour it builds, and its
  `- [ ]` acceptance criteria
- redeye runs the items in number order, one agent session each, and
  marks each item `done` on the ticket branch as it passes
- Ticket directories must be tracked in git: `redeye --micro` stops
  when they are gitignored

## When a skill says "publish to the issue tracker"

Create a new file under `.scratch/<feature-slug>/` (creating the directory
if needed).

## When a skill says "fetch the relevant ticket"

Read the file at the referenced path. The user will normally pass the path
or the issue number directly.

## Tickets are executed within hours, not weeks

Tickets in this tracker are run by an autonomous agent shortly
after they are written, with a fixed time budget and no
interview. This changes one upstream rule:

- Do include the file paths, module names, and exported symbols
  the ticket touches. Put them on a `**Touches:**` line directly
  under `**Blocked by:**`. The "avoid specific file paths" guidance
  in `to-tickets` exists for long-lived human trackers and does not
  apply here.
- Keep the `- [ ]` acceptance criteria phrased as observable
  behavior. The agent writes one failing test per criterion, so
  each criterion should be testable at a seam named in the spec's
  Testing Decisions.
