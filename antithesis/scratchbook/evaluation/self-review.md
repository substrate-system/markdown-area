---
sut_path: /Users/nick/code/markdown-area
commit: 6303358f0869e3139974917eac4d78fa5091076b
updated: 2026-12-15
external_references: []
---

# Self-review of the antithesis-research run

## Summary

This is a fresh-context review against the "Self-Review" criteria in
`.claude/skills/antithesis-research/SKILL.md`. It covers all top-level
artifacts, all five evaluation files, and 30 of the 70 evidence files
(some in part). It also covers every evidence file whose catalog entry
carries a `(partial: ...)` or `(needs human input)` tag, checked by script
for a log and by reading for the 20 that lacked a standard log or had
tag-count drift. Of the 25 criteria, 21 pass, 3 pass partly and 1 cannot
be checked from the files. The main gaps are listed below. Three small mechanical defects
were fixed in place.

## Mechanical checks

- Slugs: 70 catalog headings (`### slug -- Name`) and 70 files in
  `properties/`, matched one to one, with no duplicates (`diff` of the two
  sorted lists is empty).
- `property-relationships.md`: every kebab-case slug-shaped token is a
  catalog slug. The only two non-matches are prose ("Out-of-range" at :62
  and "null-before-load" at :197). All 70 catalog slugs appear in at least
  one cluster.
- Provenance: all 10 top-level artifacts (`sut-analysis`,
  `existing-assertions`, `property-catalog`, `deployment-topology`,
  `property-relationships`, and `evaluation/{synthesis, antithesis-fit,
  coverage-balance, implementability, wildcard}`) have `sut_path`,
  `commit`, `updated` and `external_references: []`. The catalog and
  relationships files record `6303358`. The rest record `1b71452`, the
  commit they were written at. `git diff 1b71452 HEAD -- src test
  package.json` is empty, so all of them apply to HEAD.
- `grep -rn $'—\|→' antithesis/` returns nothing.
- Catalog self-counts agree with its Overview table: 43 CI-only, 22
  Antithesis (20 plain, 1 short CI leg, 1 counts in CI), 4 CI + Bombadil,
  1 CI + Antithesis; 68 Safety and 2 Reachability; 24 H-node, 43
  H-browser and 3 +SUT; P0 10, P1 35, P2 22, P3 3.

## Criteria

1. **sut-analysis covers architecture, state, concurrency and
   failure-prone areas.** PASS. The relevant sections are 2 (Architecture
   and data flow), 3 (State), 4 (Concurrency model), 6 (Defects, split
   into probe-confirmed 6a, code-reading 6b and documented 6c) and 9
   (Failure-prone areas ranked by risk).
2. **existing-assertions lists the SDK assertions or states there are
   none.** PASS. It says "The SUT (`src/`) contains **no Antithesis SDK
   assertions**", gives the scan command, and lists the three Bombadil
   `always` checks in `test/bombadil.ts:119,123,127` as related
   instrumentation that is only partly present.
3. **Evidence separates existing, partial and missing instrumentation and
   never re-adds an existing assertion.** PASS. 56 evidence files carry an
   instrumentation note. The Bombadil checks are always called partial,
   for example `element-line-end-br-after-lifecycle.md:36` ("Partial:
   Bombadil `lineEndBreak` ... Missing: count of `<br>`...") and
   `form-value-tracks-value-all-paths.md:88`. Where a property builds on
   an existing check, it extends it instead of adding it again:
   `maxlength-never-exceeded-no-split.md:14` ("`maxlengthHolds` plus
   `isWellFormed()`") and `element-line-end-br-after-lifecycle.md:42`
   ("extend `lineEndBreak`").
4. **The catalog exists, has provenance, and its properties are concrete
   and testable.** PASS. Every entry states the checked expression and a
   Hegel test shape, for example `render-text-preserved`:
   `decode(stripTags(renderPreview(v))) === v`.
5. **Every top-level artifact has provenance frontmatter.** PASS. See the
   mechanical checks.
6. **`external_references` reflects the scope answer.** PASS. Every
   artifact has `[]`, and `sut-analysis.md` Assumptions says "Scope is this
   directory only (`external_references: []`)". No external entry exists
   that would need a `why` note.
7. **The scope question was asked and passed to every sub-agent.** PASS,
   on the caller's word. The artifacts agree with it, but the `discovery/`
   files do not each record the hand-off, and 10 of 23 never mention
   scope.
8. **Kebab-case slugs as canonical IDs.** PASS.
9. **Each property has a priority and a reason for its assertion type.**
   PASS. Every Invariant row gives the reason after the type, for example
   "`Always` because every violation is silent value corruption". The
   non-`Always` entries have their own sections: "Why `Sometimes`" in
   `workload-interleaving-anchors.md`, and "Why `Reachable`" and "Why
   `Unreachable`" in the `sut-*` files.
10. **SUT-side instrumentation points are named where needed.** PASS.
    Category 11 has `sut-path-reachability-anchors` (named sites S1 to S9),
    `sut-guard-assertions-node`, `sut-applypreview-writeback-always` and
    `sut-page-unreachable-guards`, and `+SUT` marks in the Driver column.
    The page channel (`window.__violations` and `window.__reached`) is
    stated as an assumption (implementability F1, unverified).
11. **The deployment topology is minimal and every container is
    justified.** PASS. There is one `workload` container, and splitting the
    server from the browser is rejected with a reason. Note: it states "Hegel's
    `Backend.Urandom` / `workload` profile draws entropy from Antithesis",
    but the catalog's last file-level question and `synthesis.md:292` list
    exactly that as unverifiable. The topology also describes the demo
    page as option (a), while the catalog's working assumption is a
    purpose-built harness page. These need a semantic edit, so they were
    not fixed here.
12. **Every property has an evidence file with a trail, code paths and
    observations.** PASS. All 30 files sampled cite `file:line` code paths
    and probe inputs with results (for example `blocks-tile-value.md`: a
    30,000-value CRLF tiling probe and an 80,000-value C14 miss census).
13. **Catalog Open Questions mirror the evidence files.** PASS after two
    fixes (below). For the 50 original properties, the tags live in each
    `### Investigation Log` conclusion rather than in the older per-focus
    "Open questions" sections. Each catalog tag matches a conclusion (for
    example `list-enter-continuation-matches-marked.md:147,153,159` and
    `ssr-markup-matches-client.md:138,145`).
14. **Every `(partial)` or `(needs human input)` tag is backed by an
    investigation log.** PARTIAL. All 39 original properties with tags
    have a `### Investigation Log`. Of the 20 gap-fill properties:
    - Four have real logs under a non-standard `## Investigation log`
      heading: `caret-offsets-and-direction-survive-restyle`,
      `foreign-dom-write-converges-or-resyncs`,
      `script-command-throw-keeps-host-and-page-consistent` and
      `failed-setup-leaves-no-document-listeners`.
    - Four record probes with results in prose but have no log heading:
      `composition-one-undo-step-per-commit`,
      `native-undo-events-coalesce-per-task`,
      `readonly-disabled-block-history-commands` and
      `adopted-host-keeps-working-across-documents`.
    - Four tag owner-policy questions (`(needs human input)`) with no log
      at all: `sut-path-reachability-anchors`, `sut-guard-assertions-node`,
      `sut-applypreview-writeback-always` and `sut-page-unreachable-guards`.
      Most of these questions mirror file-level ones, but nothing records
      that the repo was searched for the policy.
    - Five tagged questions have no log entry of their own:
      `in-fenced-code-agrees-with-marked` (2 tags, 1 log entry on a
      different question), `combined-machine-consistent` (mask and CDP
      IME questions), `long-run-history-retention-bounded` (C3) and
      `long-run-host-resources-bounded` (the DOM-bound partial, whose
      evidence is the probe section rather than a log entry).

    Owner questions do appear in the catalog's file-level Open Questions
    (12 `(needs human input)` items), so they are not buried.
15. **Properties invalidated by investigation are marked with the
    reason.** PASS. No property was invalidated. Closed candidates are
    marked in Targets, for example `incremental-chain-equals-full` ("C13
    closed for marked 18.3.0") and the C9 stale flag disproved in
    `script-command-throw-keeps-host-and-page-consistent.md`.
16. **property-relationships has clusters with notes.** PASS. It has 22
    clusters with dominance notes, for example "`render-text-preserved`
    dominates the rest for preserved values".
17. **Every relationships slug is in the catalog.** PASS.
18. **Properties focus on timing, concurrency and partial failure.**
    PARTIAL. 43 of 70 are CI-only and deterministic. This matches a
    single-threaded library whose "faults" are event orderings, and the
    run is open about it: Bias B1 in `synthesis.md:231-249` puts it to the
    human, and Category 11 plus `combined-machine-consistent` hold the
    interleaving search.
19. **Claimed guarantees become properties and are not stated as fact.**
    PASS. `sut-analysis.md` section 5 says "Each guarantee below is phrased
    as a claim. None is stated to hold; a property should check it." The
    catalog cites ADR and JSDoc claims as the thing each property checks.
20. **Defect claims from bug reports cite primary evidence.** PASS. 6a
    entries name the probe input and output (D1 at `sut-analysis.md:651`).
    Ticket-sourced claims are re-checked: ticket 09 is reproduced with
    synthetic `historyUndo` events, the code path is cited
    (`native-undo-events-coalesce-per-task.md`, `index.ts:570-580`), and
    the file states that Chromium cannot reproduce the native path. Ticket
    10 is reproduced in `composition-one-undo-step-per-commit.md`.
21. **Evaluation ran and synthesis has categorized findings.** PASS. It
    records 27 Refinements, 13 Gaps and 3 Biases, and every finding is
    sourced to a lens id.
22. **Evaluation refinements were applied to the catalog.** PASS. R-1 to
    R-25 are applied. R-26 and R-27 were not, with reasons, and R-27 was
    later applied in `sut-analysis.md:124` (cites `9d0b0d5^`).
23. **Gaps were filled, and the new properties have evidence files.**
    PASS. All 13 gaps are marked "**Filled by**", 20 properties were added
    and all have evidence files. However, `synthesis.md:298-302` itself
    says the gap-fill "warrants re-evaluation" (a new Category 11 and 20
    properties), and no second evaluation pass ran: every lens file still
    describes the 50-property catalog.
24. **Biases were presented to the user with evidence.** CANNOT VERIFY
    from the artifacts. B1 to B3 are written with evidence and a
    "Judgment needed" paragraph under "Biases for the human". The caller
    must confirm they reached the user in conversation.
25. **The outputs are concrete enough for `/antithesis workload` and
    `/antithesis properties`.** PARTIAL. Each property has a Driver, Run
    mode, Hegel test shape and assertion messages, and the test template
    names its commands. Still open: the page-to-SDK channel, listed
    as an open question and not resolvable from the repo. The exit code of
    a `singleton_driver_*` command is a documentation lookup, and the run
    may target the demo page or a harness page.

## Fixed in this review

- `properties/in-fenced-code-agrees-with-marked.md`: the second Open
  Question now carries the `(needs human input)` tag and the
  closing-fence question that the catalog entry already had.
- `properties/combined-machine-consistent.md`: the CDP IME question now
  carries `(needs human input)`, matching the catalog.
- `sut-analysis.md` Assumptions: added a dated note that HEAD is
  `6303358`, `src/` is unchanged and clean, and `src/fence-window.ts` does
  not exist. The earlier text still said "HEAD has since moved to
  `70de78a`" and described uncommitted `src/` edits.

## Remaining

- Add standard `### Investigation Log` entries to the 12 gap-fill
  evidence files listed under criterion 14, and to the per-question
  entries that are missing. This needs content judgment, not a mechanical
  edit.
- Run a second evaluation pass over the 20 gap-fill properties
  (criterion 23).
- Reword `deployment-topology.md` on Hegel entropy and on the demo page
  versus the harness page, to match the catalog (criterion 11).
- Confirm that biases B1 to B3 were presented to the user (criterion 24).

## Open Questions

- None beyond those in the catalog and `synthesis.md`.
