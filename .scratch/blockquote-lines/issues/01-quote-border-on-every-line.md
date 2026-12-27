# A quote of several lines shows its border on the first line only

**Status:** done
**Blocked by:** None
**Touches:** `src/index.css` (the `.md-blockquote` rule)

Reported from `~/code/markdown-input` on 2026-12-26, against
`@substrate-system/markdown-area` 0.0.8.

Spec: `.scratch/blockquote-lines/spec.md`. It has the decisions, the
expected measurements per engine, how to verify, and what is out of
scope (nested quotes, the demo's block-level fenced code). Read it
first.

## What happens

Type a quote of three lines into a `<markdown-area>`:

```
> aaaaaaaa
> aaaaa
> bbbb
```

Only the first line gets the left border and the indent. The second and
third lines start at the editor's edge, with a `>` marker and no border.

## Cause

The preview renders the whole quote as one inline element. Its lines are
separated by newlines inside that element:

```html
<span class="md-blockquote"><span class="md-marker">&gt; </span>aaaaaaaa
<span class="md-marker">&gt; </span>aaaaa
<span class="md-marker">&gt; </span>bbbb</span>
```

`src/index.css` gives that span `border-left` and `padding-left`. An
inline box that breaks over several lines is cut into one fragment per
line, and the default `box-decoration-break: slice` draws the left border
and the left padding on the first fragment only.

Measured in headless Chromium: the computed `box-decoration-break` of the
span is `slice`, and `getClientRects()` returns three fragments. The
first is 11px wider than its text (3px border and 0.5em padding), and the
other two have no border or padding.

## Fix

Two declarations on the existing rule, in this order, and nothing else:

```css
& .md-blockquote {
    border-left: 3px solid var(--md-marker-color);
    padding-left: 0.5em;
    /* stylelint-disable-next-line property-no-vendor-prefix */
    -webkit-box-decoration-break: clone;
    box-decoration-break: clone;
}
```

Both are needed. Measured in the pinned Playwright's engines: WebKit
27.2 ignores the unprefixed property and applies the prefixed one,
Firefox 159 is the reverse, and Chromium 159 takes either. The
unprefixed property alone, which is what the reporter first tried in
headless Chromium, leaves Safari as it is today.

With both, every line of the quote has the border and the indent in all
three engines, and so has each visual line of a quote line that
soft-wraps. A blank line after the quote has no border, and neither has
the gap between two quotes.

## Safari and the lint (settled)

The prefix is written by hand, under the `stylelint-disable-next-line`
comment shown above. Do not add a `--targets` option to `build-css` or
`build-css:min`, and do not change `.stylelintrc.json`:

- `npx stylelint src/*.css` rejects `-webkit-box-decoration-break` with
  `property-no-vendor-prefix` unless that comment is on the line above.
- `lightningcss --nesting --targets 'safari 17'` would add the prefix by
  itself, but only in `dist/`: the demo and the browser suites import
  `src/index.css`. With that target it also flattens every nested rule
  in `dist/index.css`.
- With the current build commands, plain and minified, both
  declarations stay in the `.md-blockquote` rule. Checked on a scratch
  copy.

## Acceptance criteria

- [x] Every line of a quote of several lines has the left border and the
      indent, in Chromium, in Firefox and in WebKit.
- [x] A line that is not part of a quote has no border, including a
      blank line directly after a quote.
- [x] `npx stylelint src/*.css` passes.

These are checks of CSS, so verify them by eye or with a screenshot
and add no automated test for them.

## After the fix

`markdown-input` depends on `^0.0.8`, which matches that one version, and
has no lockfile. It gets the fix when the range in its `package.json`
moves to the new release.

## Comments

2026-12-26, triage: moved from `needs-triage` to `ready-for-agent`
once `spec.md` was written. The "Fix that was tried" section showed the
unprefixed property only and is now "Fix", with both declarations. The
"Open point: Safari" section is now settled, by measurement in WebKit.
The first acceptance criterion also names Firefox, which ignores the
prefixed property.
