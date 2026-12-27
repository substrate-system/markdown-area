# Spec: a blockquote shows its border on every line

**Status:** ready-for-agent

Written on 2026-12-26 for
`.scratch/blockquote-lines/issues/01-quote-border-on-every-line.md`,
reported against `@substrate-system/markdown-area` 0.0.8. The ticket
left one point open (Safari) and one case unchecked (a quote line that
soft-wraps). Both were measured for this spec, in the three engines of
the pinned Playwright (1.65.2): Chromium 159.0.8154.6, Firefox 159.0
and WebKit 27.2 (build 2388). "Measured" below means in those three.

## Problem Statement

A page author puts a `<markdown-area>` on a page with the library
stylesheet. A user types a blockquote of several lines:

```
> aaaaaaaa
> aaaaa
> bbbb
```

Only the first line gets the left border and the indent. The other
lines start at the edge of the markdown area, with a dimmed `>` marker
and nothing else to show that they belong to the quote. A long quote
line that soft-wraps has the same fault: the wrapped part has no
border.

The live preview draws a blockquote as one inline span whose lines are
separated by newlines inside it. The stylesheet gives that span a left
border and left padding. An inline box that runs over several lines is
cut into one fragment per line, and by default only the first fragment
gets the left border and padding.

## Solution

Every line of a blockquote has the left border and the indent: each
line of the value, and each visual line of one that soft-wraps. Lines
outside the quote are unchanged. The page author does nothing; the fix
comes with the library stylesheet, in every browser the element runs
in.

## User Stories

1. As a user writing a blockquote of several lines, I want the border
   and the indent on every line, so that I can see where the quote
   starts and ends.
2. As a user writing a long quote line, I want the border to continue
   down the wrapped part, so that the quote reads as one block.
3. As a user, I want a blank line after a blockquote, and the line
   after that, to have no border, so that the end of the quote is
   clear.
4. As a user who has just pressed Enter at the end of a blockquote, I
   want the new empty line to have no border until I type a marker on
   it, so that the preview does not claim a line the value has not
   made part of the quote.
5. As a Safari user, I want the same blockquote as in Chrome and
   Firefox, so that the preview does not depend on my browser.
6. As a page author, I want to keep styling `.md-blockquote` and
   `--md-marker-color` as before, so that my theme needs no change.

## Implementation Decisions

- The change is to one rule, `.md-blockquote` in `src/index.css`. It
  gains two declarations, in this order:
  `-webkit-box-decoration-break: clone` and
  `box-decoration-break: clone`. Nothing else in the stylesheet
  changes, and no markup, tokenizer or element code changes.
- Both declarations are needed. Measured with `CSS.supports` and the
  computed style:

  | Engine | `box-decoration-break` | `-webkit-box-decoration-break` |
  | --- | --- | --- |
  | Chromium 159 | applies | applies |
  | Firefox 159 | applies | ignored |
  | WebKit 27.2 | ignored | applies |

  This answers the ticket's open point: the unprefixed property alone
  leaves Safari as it is today.
- The prefix is written by hand in the source, under a
  `/* stylelint-disable-next-line property-no-vendor-prefix */`
  comment. It is not produced by a `--targets` option on `build-css`
  and `build-css:min`. Reasons:
  - `example/index.ts` and the browser suites import `src/index.css`
    itself, so a prefix added only at build time would leave the demo
    wrong in Safari.
  - A Safari target makes `lightningcss` flatten every nested rule in
    `dist/index.css`, a change to the whole published stylesheet for
    one property.
- `.stylelintrc.json` is not changed. The disable comment covers one
  line.
- The comment and both declarations survive the build. Checked on a
  scratch copy with the current commands: `lightningcss --nesting`
  and `lightningcss --nesting --minify` both keep the prefixed and the
  unprefixed declaration in the `.md-blockquote` rule, and
  `stylelint` passes on the source (without the comment it fails with
  `property-no-vendor-prefix`).
- No new custom property and no new class. `--md-marker-color` still
  colors the border, so the styling API in the README is unchanged and
  the README needs no edit.
- No ADR is needed or contradicted. The value and the preview markup
  are untouched; only how one span's box is drawn changes.
- This is a patch release. The reporter's project depends on `^0.0.8`,
  which on a `0.0.x` version matches that one version only, so it gets
  the fix when it moves its range.

## Testing Decisions

- No automated test is added. The behavior is the look of one CSS
  rule, and this repo does not write tests that check CSS. The ticket
  says the same.
- The automated checks are the ones that exist: `npx stylelint
  src/*.css` passes, and `npm test` passes unchanged. Some browser
  tests inject `src/index.css` for sizing and scrolling
  (`test/index.ts`), so a failure there after this change is a real
  one.
- The acceptance criteria are verified by screenshot and by
  measurement, in Chromium, Firefox and WebKit. The pinned Playwright
  launches all three from the local cache. Do it from a scratch script
  kept outside the repo: load `src/index.css` into a page, put the
  markup of `renderPreview()` (from `dist/live-preview.js`, after a
  build) plus the line end `<br>` into a `<markdown-area>` of fixed
  width, and screenshot it. For numbers, compare the left edge of the
  first character of each line with the host's left edge, and read
  `getClientRects()` of the `.md-blockquote` span.
- What a correct result looks like, measured with both declarations
  at a 16px font. Expect the same in all three engines:
  - `> aaaaaaaa\n> aaaaa\n> bbbb\n\nplain after`: every quote line
    starts 11px in (3px border and 0.5em padding); the blank line and
    `plain after` start at 0. Before the fix only the first line is at
    11px.
  - A quote line long enough to wrap: every visual line has the
    border, and each fragment after the first is 11px wider than
    before the fix.
  - A lazy continuation line (`> first\nlazy line`): the lazy line has
    the border too. It is part of the quote token.
  - Two quotes with a blank line between: no border on the blank line.
  - `> a\n> b\n`, the value just after Enter at the end of a quote:
    the span has two fragments, and the empty last line has no border,
    although the final newline is inside the span.
- Editing is unchanged. Checked per engine by typing the same keys
  into a `contenteditable` host that carries the stylesheet (not the
  defined element), with and without each declaration: the text is
  the same. No test is added for this either; the existing editing
  suites cover the element, so run `npm test`.

## Out of Scope

- The position of the border in a nested blockquote and in a
  blockquote inside a list item. A child token that runs over lines
  holds the container's prefix on its later lines (the outer `> `
  marker, the list indent), so its border sits further left there than
  on its first line: measured at 25px then 11px for a quote in a
  quote, and 9px then 0 for a quote in a list item. The token text
  lines up on every line, which it did not before, so this change is
  an improvement there. A straight border would need a change to the
  preview markup, which is a separate decision.
- The demo's own `display: block` on `.md-fenced-code`
  (`example/style.css`). A block inside the inline quote span splits
  it: the code block has no quote border, and the empty line the
  block leaves after itself gets a short border stub. The empty line
  is there today; only the stub is new. The library stylesheet keeps
  fenced code inline and is not affected.
- Any change to the border's width, color or padding, or to other
  tokens.
- A `--targets` or `--browserslist` option for the CSS build.
- Moving the range in `~/code/markdown-input`.

## Further Notes

- The ticket's `**Touches:**` line is right as written: `src/index.css`
  only.
- The ticket's second criterion, "a blank line directly after a quote
  has no border", holds in both shapes: where the newline that ends
  the quote is outside the span, and where the value ends with it
  inside the span.
- `box-decoration-break: clone` also repeats a background, a
  `border-radius` and the other borders on each fragment. The rule has
  none of those, but a page author who adds a background to
  `.md-blockquote` now gets it per line with the padding on each,
  where before only the first line had the padding.

## Comments
