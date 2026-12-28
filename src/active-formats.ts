import type { FormatCommand } from './format.js'
import {
    hasLineMarker,
    lineEnd,
    lineRange,
    lineStart,
    LINE_MARKERS,
} from './line-format.js'
import {
    localWindow,
    tokenizeNested,
    type FenceLexCache,
    type Range,
    type Token,
    type TokenKind,
} from './tokenizer.js'

/** The token kind that each inline command makes. */
const INLINE:[FormatCommand, TokenKind][] = [
    ['bold', 'strong'],
    ['italic', 'emphasis'],
    ['underline', 'underline-bold'],
    ['code', 'inline-code'],
    ['link', 'link'],
]
/** The kinds of the commands that put one marker on each side. */
const RUN_KINDS = new Set<TokenKind>(
    INLINE.map(([, kind]) => kind).filter(kind => kind !== 'link')
)
/** Tokens that are nothing but their text between two markers. */
const WRAPPERS = new Set<TokenKind>([...RUN_KINDS, 'strikethrough'])

/**
 * One inline token with its markers. `text` is the range between them. In
 * a quote it can end before the closing marker: at the end of a line,
 * where that marker comes right after the prefix of the next one.
 * `reach` is the run with the markers of the runs that it fills: all of
 * `***x***` for the bold inside the italic.
 */
export interface Run extends Range {
    kind:TokenKind;
    markers:Range[];
    text:Range;
    reach:Range;
}

/**
 * The commands whose format the selection has, in the order of the
 * `FormatCommand` type. The value has LF line ends. With the blocks of
 * the last render, only the part around the selection is lexed. A
 * `pending` format is active too.
 */
export function activeFormats (
    value:string,
    start:number,
    end:number,
    cached:FenceLexCache|null = null,
    pending:FormatCommand[] = [],
):FormatCommand[] {
    const tokens = tokensNear(value, start, end, cached)
    const runs = inlineRuns(tokens)
    const kinds = start === end ?
        new Set(caretRuns(value, start, runs, cached)
            .map(run => run.kind)) :
        kindsOfSelection(
            withoutBlockMarkers(value, tokens, start, end), start, end, runs)
    if (linkIn(tokens, start, end)) kinds.add('link')
    if (fenceAt(value, tokens, start, end)) kinds.add('inline-code')

    const inline = INLINE.filter(([command, kind]) => {
        return kinds.has(kind) || pending.includes(command)
    })
    const line = LINE_MARKERS.filter(([, marker]) => {
        return hasLineMarker(value, start, end, marker)
    })
    return [...inline, ...line].map(([command]) => command)
}

/**
 * The runs that a caret is in, outer ones first: the ones `marked` reads,
 * and the ones it only reads once there is text at the caret. The `reach`
 * of those last is not in the value's offsets.
 */
export function runsAtCaret (value:string, caret:number):Run[] {
    return caretRuns(value, caret, inlineRuns(tokenizeNested(value)), null)
}

function caretRuns (
    value:string,
    caret:number,
    runs:Run[],
    cached:FenceLexCache|null,
):Run[] {
    return [
        ...runs.filter(run => holdsCaret(run, caret)),
        ...openRuns(value, caret, runs, cached),
    ]
}

/**
 * The tokens of a block that is no code. No run can hold their markers.
 */
const BLOCKS = new Set<TokenKind>([
    'heading', 'thematic-break', 'blockquote', 'list-item',
    'task-list-item',
])

/**
 * The value with a space for each character of a block's marker in the
 * selection: a user sees `- **a**` as an item that is all bold.
 */
function withoutBlockMarkers (
    value:string,
    tokens:Token[],
    start:number,
    end:number,
):string {
    const markers = blockMarkers(tokens)
        .map(marker => ({
            start:Math.max(marker.start, start),
            end:Math.min(marker.end, end),
        }))
        .filter(marker => marker.start < marker.end)
        .sort((a, b) => a.start - b.start)
    let result = ''
    let done = 0
    for (const marker of markers) {
        const from = Math.max(done, marker.start)
        const to = Math.max(done, marker.end)
        result += value.slice(done, from) + ' '.repeat(to - from)
        done = to
    }
    return result + value.slice(done)
}

function blockMarkers (tokens:Token[]):Range[] {
    return tokens.flatMap(({ kind, markers, children = [] }) => {
        if (!BLOCKS.has(kind)) return []
        return [...markers, ...blockMarkers(children)]
    })
}

/**
 * The kinds whose runs hold every character of the selection that is not
 * whitespace. The value is without the markers of its blocks. A selection
 * of only whitespace must be inside one run.
 */
function kindsOfSelection (
    value:string,
    start:number,
    end:number,
    runs:Run[],
):Set<TokenKind> {
    const selected = value.slice(start, end)
    const blank = !selected.trim()
    const kinds = [...RUN_KINDS].filter(kind => {
        // Over a line break the command makes a fenced block.
        if (kind === 'inline-code' && selected.includes('\n')) return false

        const own = runs.filter(run => run.kind === kind)
            .map(run => run.reach)
        if (blank) {
            return own.some(run => run.start <= start && end <= run.end)
        }
        // In order, and an outer run comes before the ones inside it.
        let covered = start
        for (const run of own) {
            if (run.start >= end) break
            if (value.slice(covered, run.start).trim()) return false
            covered = Math.max(covered, run.end)
        }
        return !value.slice(covered, end).trim()
    })
    return new Set(kinds)
}

/** Whether a caret is past the run's first character, not its last. */
function holdsCaret (run:Range, caret:number):boolean {
    return run.start < caret && caret < run.end
}

/** The spaces on both sides of a caret, up to a line break. */
export function spacesAround (value:string, caret:number):Range {
    const isSpace = (pos:number) => /[^\S\n]/.test(value[pos] ?? '')
    let start = caret
    let end = caret
    while (start > 0 && isSpace(start - 1)) start--
    while (end < value.length && isSpace(end)) end++
    return { start, end }
}

/**
 * Whether the text of a run ends before `pos`, on the same line. If not,
 * there is only the prefix of a later line in a quote or list item.
 */
export function endsText (value:string, pos:number):boolean {
    return !/^[\s>]*$/.test(value.slice(lineStart(value, pos), pos))
}

/**
 * The runs around a caret that are no token until there is text at the
 * caret: an empty pair, such as `**|**`, and a run with spaces before its
 * closing marker, such as `**a |**`. To `marked` those are plain text, or
 * a thematic break. So a letter is put before the marker, and the runs
 * that then end with it are taken. That also leaves out markers that are
 * plain text where they are, as in code.
 */
function openRuns (
    value:string,
    caret:number,
    runs:Run[],
    cached:FenceLexCache|null,
):Run[] {
    const spaces = spacesAround(value, caret)
    const at = spaces.end
    const next = value[at]
    if (!next || !'*_`'.includes(next)) return []
    const isPair = spaces.start === at
    const canBeOpen = isPair ?
        value[at - 1] === next :
        endsText(value, spaces.start)
    if (!canBeOpen) return []
    // A marker of a run that has text belongs to that run.
    const taken = runs.some(({ start, end, text }) => {
        const inOpen = start <= at && at <= text.start
        const inClose = text.end <= at && at <= end
        return inOpen || inClose
    })
    if (taken) return []

    const filled = value.slice(0, at) + 'x' + value.slice(at)
    const content = isPair ? /^[*_`]*x[*_`]*$/ : /^x[*_`]*$/
    return inlineRuns(tokensNear(filled, at, at + 1, cached))
        .filter(run => holdsCaret(run, at) &&
            content.test(filled.slice(
                isPair ? run.text.start : at, run.text.end)))
        .map(run => withoutLetter(run, at))
        .filter(run => !runs.some(({ kind, start }) => {
            return kind === run.kind && start === run.start
        }))
}

/** A run of a value with a letter put in at `at`, without that letter. */
function withoutLetter (run:Run, at:number):Run {
    const back = (offset:number) => offset > at ? offset - 1 : offset
    return {
        ...run,
        start:back(run.start),
        end:back(run.end),
        markers:run.markers.map(({ start, end }) => {
            return { start:back(start), end:back(end) }
        }),
        text:{ start:back(run.text.start), end:back(run.text.end) },
    }
}

/** A link with its markers. `text` is the range between the brackets. */
export interface Link extends Range {
    text:Range;
}

/** The link that the `link` command takes off, or null. */
export function linkAt (
    value:string,
    start:number,
    end:number,
):Link|null {
    return linkIn(tokenizeNested(value), start, end)
}

/**
 * The link that holds the caret, or all of the selection, in its text or
 * its URL part. Links are never inside each other.
 */
function linkIn (tokens:Token[], start:number, end:number):Link|null {
    for (const { kind, markers, text, children = [] } of tokens) {
        if (kind !== 'link') {
            const link = linkIn(children, start, end)
            if (link) return link
            continue
        }
        const link = {
            start:markers[0].start,
            end:markers[markers.length - 1].end,
            text,
        }
        const holds = start === end ?
            holdsCaret(link, start) :
            link.start <= start && end <= link.end
        if (holds) return link
    }
    return null
}

/** A fenced block's whole lines. `code` is the range between the fences. */
export interface Fence extends Range {
    code:Range;
}

/**
 * The fenced block that the `code` command takes the fences off, or null:
 * the block whose code holds the caret or all of the selection, or whose
 * lines are the selected ones. `tokens` are those of the value, and only
 * the top level counts, as fences in a container are part of its text.
 */
export function fenceAt (
    value:string,
    tokens:Token[],
    start:number,
    end:number,
):Fence|null {
    const lines = lineRange(value, start, end)
    for (const token of tokens) {
        const fence = closedFence(value, token)
        if (!fence) continue
        const { code } = fence
        // The newline that ends the code can be selected with it.
        const codeEnd = end > start ? code.end + 1 : code.end
        const isInCode = code.start <= start && end <= codeEnd
        if (isInCode || isSameRange(lines, fence)) return fence
    }
    return null
}

/** The block of a token that has two fences, on lines of their own. */
export function closedFence (value:string, token:Token):Fence|null {
    if (token.kind !== 'fenced-code') return null
    const [open, close] = token.markers
    if (!close) return null
    const start = lineStart(value, open.start)
    // A list marker or quote prefix before a fence is not ours.
    if (value.slice(start, open.start).trim()) return null
    return {
        start,
        end:lineEnd(value, close.start),
        // Without a line between the fences, the end is before the start,
        // so no caret is in the code.
        code:{ start:open.end + 1, end:lineStart(value, close.start) - 1 },
    }
}

export function isSameRange (a:Range, b:Range):boolean {
    return a.start === b.start && a.end === b.end
}

/** Every run of an inline command's kind, the nested ones too. */
function inlineRuns (tokens:Token[]):Run[] {
    return runsIn(tokens)
        .filter(run => RUN_KINDS.has(run.kind))
}

/**
 * The tokens of the value, nested ones as `children`, around the lines
 * from `start` to `end`: all of the value's where no cached blocks tell
 * which part of it lexes on its own.
 */
function tokensNear (
    value:string,
    start:number,
    end:number,
    cached:FenceLexCache|null,
):Token[] {
    const window = localWindow(value, start, end, cached)
    if (!window) return tokenizeNested(value)
    const { from, to } = window
    return tokenizeNested(value.slice(from, to))
        .map(token => shifted(token, from))
}

/** A token with its ranges, and those inside it, moved by `by`. */
function shifted (token:Token, by:number):Token {
    const shift = ({ start, end }:Range):Range => {
        return { start:start + by, end:end + by }
    }
    return {
        ...token,
        markers:token.markers.map(shift),
        text:shift(token.text),
        lines:token.lines?.map(shift),
        children:token.children?.map(child => shifted(child, by)),
    }
}

/** The runs of `tokens` and of all inside them, in order. */
function runsIn (tokens:Token[], parent?:Run):Run[] {
    return tokens.flatMap(({ kind, markers, text, children = [] }) => {
        if (!WRAPPERS.has(kind)) return runsIn(children)

        const start = markers[0].start
        const end = markers[markers.length - 1].end
        const fills = parent?.text.start === start && parent.text.end === end
        const reach = fills ? parent.reach : { start, end }
        const run = { kind, markers, start, end, text, reach }
        return [run, ...runsIn(children, run)]
    })
}
