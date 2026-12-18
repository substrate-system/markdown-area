/**
 * Markdown generators shared by the Hegel suites.
 *
 * Flat random text rarely builds the structures where the tokenizer and
 * renderer go wrong (container prefixes, fences, reference definitions,
 * setext underlines). These generators build values line by line from
 * markdown fragments, and mix in arbitrary text so the full string domain
 * stays reachable.
 */
import * as gs from '@hegeldev/hegel/generators'

/** Inline fragments: markers, words, escapes, odd characters. */
export const INLINE = [
    '**', '__', '*', '_', '~~', '`', '``', '[', ']', '](', ')', '![',
    '<', '>', '&', '&amp;', '\\', '\\*', 'a', 'b', 'word', ' ', '  ',
    '\t', ' ', '\u{1F600}', 'é', 'é', 'https://x.y',
    '<b>', '</b>', '<a href="x">', '</a>', '<!--', '-->', '#', '|',
    '[x]', '[ ]', ':', '1.', '-', '+', '=', '~',
] as const

/** Line prefixes: containers, headings, list markers, indentation. */
export const PREFIX = [
    '', '', '', '> ', '>', '> > ', '- ', '* ', '+ ', '1. ', '2) ',
    '10. ', '- [ ] ', '- [x] ', '# ', '## ', '###### ', '#', '    ',
    '  ', '\t', '> - ', '- > ', '  - ', '    - ', ' ',
] as const

/** Whole lines that start or end block structures. */
export const BLOCK_LINE = [
    '', '```', '```js', '~~~', '````', '---', '***', '* * *', '===',
    '- - -', '[x]: https://x.y', '[a]: <u> "t"', '<div>', '</div>',
    '<a href="u">', '| a | b |', '| --- | --- |', '-', '1.', '- ',
    '>', '#', '# h', '    code', '<!-- c -->',
] as const

export const inlineFragment = gs.oneOf(
    gs.sampledFrom([...INLINE]),
    gs.text({ maxSize:4 })
)

/** One line of inline content, with no line break in it. */
export const inlineText = gs.arrays(inlineFragment, { maxSize:8 })
    .map(parts => parts.join('').replace(/[\r\n]/g, ''))

/** One markdown line, without its line break. */
export const line = gs.oneOf(
    gs.sampledFrom([...BLOCK_LINE]),
    gs.tuples(gs.sampledFrom([...PREFIX]), inlineText)
        .map(([p, t]) => p + t)
)

/** Line separator: mostly LF, sometimes CRLF or a bare CR. */
export const newline = gs.oneOf(
    gs.just('\n'),
    gs.just('\n'),
    gs.just('\n'),
    gs.just('\r\n'),
    gs.just('\r')
)

/** Markdown documents built from lines. LF line endings only. */
export const markdownLF = gs.arrays(line, { maxSize:12 })
    .map(lines => lines.join('\n'))

/** Markdown documents with mixed line endings (CRLF and CR too). */
export const markdownMixed = gs.arrays(
    gs.tuples(line, newline),
    { maxSize:12 }
).map(pairs => pairs.map(([l, nl]) => l + nl).join(''))

/** Any string at all, including control characters and lone CRs. */
export const anyText = gs.text({ maxSize:60 })

/** The widest markdown generator: structured, mixed, or arbitrary. */
export const markdown = gs.oneOf(markdownLF, markdownMixed, anyText)

/**
 * Markdown free of the triggers that force a full lex in
 * `retokenizeBlocks` (`]:`, `<a `). Used where a test wants the
 * incremental path itself exercised rather than its full-lex fallback.
 * The unrestricted generators above still cover the fallback.
 */
export const markdownIncremental = markdownLF.filter(
    v => !v.includes(']:') && !/<a /i.test(v)
)
