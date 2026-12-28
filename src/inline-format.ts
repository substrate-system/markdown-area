import {
    activeFormats,
    endsText,
    runsAtCaret,
    spacesAround,
    type Run,
} from './active-formats.js'
import type { FormatCommand, Formatted } from './format.js'
import {
    tokenizeNested,
    type Range,
    type Token,
    type TokenKind,
} from './tokenizer.js'

/**
 * The token kind each inline command makes, and the markers it can write.
 * It writes the first one, unless only another one works where it goes.
 */
const INLINE = {
    bold:{ kind:'strong', markers:['**'] },
    italic:{ kind:'emphasis', markers:['*', '_'] },
    underline:{ kind:'underline-bold', markers:['__'] },
    code:{ kind:'inline-code', markers:['`', '``'] },
} as const

export type InlineCommand = FormatCommand&keyof typeof INLINE

/**
 * The order in which several pending formats are written, the outermost
 * first. Markers in code are plain text, so `code` is the innermost.
 */
const NESTING:InlineCommand[] = ['bold', 'italic', 'underline', 'code']

/** Tokens that can be split in two: their text between two markers. */
const SPLITTABLE = new Set<TokenKind>([
    'strong', 'emphasis', 'underline-bold', 'strikethrough',
])
/**
 * Tokens that a run holds as a whole, or not at all. A code span is a run
 * itself for the `code` command.
 */
const WHOLE = new Set<TokenKind>([
    'inline-code', 'autolink', 'image', 'comment',
])

/** An inline token that holds others: a run, or a link. */
interface Holder extends Range {
    kind:TokenKind;
    markers:Range[];
    text:Range;
    /** The first and the last of its text, without markers inside it. */
    content:Range;
}

/** The inline tokens of a value, and which of its characters are text. */
interface Inline {
    value:string;
    /** Outer ones come before the ones inside them. */
    holders:Holder[];
    /** The ranges of code spans, images and the like. */
    whole:(Range&{ kind:TokenKind; text:Range })[];
    /** The code of fenced and indented blocks. */
    code:Range[];
    /** Per character: whether it is text, not a marker or whitespace. */
    isText:boolean[];
    /** Per character: whether it is a marker of a block. */
    isBlockMarker:boolean[];
    /** Where a block starts or ends. No run goes over such a place. */
    edges:number[];
}

/** A new run: where its text is, and its marker. */
interface NewRun extends Range {
    marker:string;
    /** Holders with the same text that the run goes inside of. */
    inside?:Holder[];
    /** Holders that end at the run's own end, though it is in them. */
    split?:Holder[];
}

/** Text to put in the value, or a range to take out. */
interface Edits {
    cuts:Range[];
    /** Closing markers go before the opening ones at the same place. */
    closing:Map<number, string>;
    opening:Map<number, string>;
}

/**
 * Take the command's format off the selected text where all of it has
 * the format, else put the format on. The same text stays selected. The
 * selection is not empty, and the value has LF line ends.
 */
export function toggleInline (
    command:InlineCommand,
    value:string,
    start:number,
    end:number,
):Formatted {
    const active = activeFormats(value, start, end).includes(command)
    const inline = readInline(value, INLINE[command].kind)
    if (active) {
        // Of several runs, each one comes off: `a` and `b` of `**a** **b**`.
        const isOneRun = outermost(runsOf(inline, INLINE[command].kind)
            .filter(run => overlaps(run, { start, end }))).length < 2
        const exact = isOneRun ? unwrap(command, inline, start, end) : null
        return exact ?? takeOff(command, inline, start, end)
    }
    // Plain markers from the last press are not listed, but come off. The
    // ones around the selection can also be those of two runs.
    const { length } = INLINE[command].markers[0]
    const isPlain = !inline.holders.some(({ markers }) => {
        return markers.some(marker => {
            return overlaps(marker, { start:start - length, end:start }) ||
                overlaps(marker, { start:end, end:end + length })
        })
    })
    const plain = isPlain ? unwrap(command, inline, start, end) : null
    return plain ?? putOn(command, inline, start, end)
}

/**
 * Take a bare caret out of the command's format. At the end of a run it
 * goes past the closing marker; spaces before the marker do not count.
 * Elsewhere the run loses its markers, and the caret keeps its place in
 * the text. Null where the caret does not have the format.
 */
export function leaveInline (
    command:InlineCommand,
    value:string,
    caret:number,
):Formatted|null {
    const { kind } = INLINE[command]
    const runs = runsAtCaret(value, caret).filter(run => run.kind === kind)
    if (!runs.length) return null

    const { text } = runs[0]
    const isAtEnd = text.start <= caret && caret <= text.end &&
        spacesAround(value, caret).end >= text.end
    const left = isAtEnd ?
        stepOut(value, runs[0], caret) :
        withoutMarkers(value, runs, caret)
    // What is left can read as another run of the same kind.
    return leaveInline(command, left.value, left.selStart) ?? left
}

/**
 * The caret behind a run that it is at the end of. Spaces before the
 * closing marker go behind it, unless the run needs them, as in
 * ``` `` a` `` ```.
 */
function stepOut (value:string, run:Run, caret:number):Formatted {
    const { kind, start, end, text } = run
    const textEnd = spacesAround(value, caret).start
    const marker = value.slice(text.end, end)
    if (text.start < textEnd && textEnd < text.end &&
        endsText(value, textEnd)) {
        const moved = value.slice(0, textEnd) + marker +
            value.slice(textEnd, text.end) + value.slice(end)
        const isRun = readInline(moved, kind).holders.some(it => {
            return it.kind === kind && it.start === start &&
                it.text.end === textEnd
        })
        const after = caret + marker.length
        if (isRun) return { value:moved, selStart:after, selEnd:after }
    }
    return { value, selStart:end, selEnd:end }
}

/** The value without the markers of `runs`, with the caret in the text. */
function withoutMarkers (
    value:string,
    runs:Run[],
    caret:number,
):Formatted {
    const cuts = runs.flatMap(run => run.markers)
    const edits = { cuts, closing:new Map(), opening:new Map() }
    return applyEdits(value, edits, caret, caret).formatted
}

// -- Pending formats --

/** `pending` with the command, or without it if it was there. */
export function togglePending (
    command:InlineCommand,
    pending:InlineCommand[],
):InlineCommand[] {
    return NESTING.filter(it => {
        return pending.includes(it) !== (it === command)
    })
}

/**
 * The value with `text` put in at a caret, inside the markers of the
 * pending formats. The caret is then after the text: before the closing
 * markers, or after the whitespace that ends the text, which stays
 * outside them. A run of the same kind next to the text takes it in.
 *
 * Text of only whitespace goes in plain, as no marker can stand against
 * it, and the formats are still pending. Text with a line break goes in
 * plain too, and ends them.
 */
export function insertPending (
    value:string,
    caret:number,
    text:string,
    pending:InlineCommand[],
):Formatted&{ pending:InlineCommand[] } {
    const isLine = !/[\r\n]/.test(text)
    const core = text.trim()
    if (!isLine || !core || !pending.length) {
        const after = caret + text.length
        return {
            value:value.slice(0, caret) + text + value.slice(caret),
            selStart:after,
            selEnd:after,
            pending:isLine && !core ? pending : [],
        }
    }

    const before = text.slice(0, text.indexOf(core))
    const after = text.slice(before.length + core.length)
    const start = caret + before.length
    const around = value.slice(0, caret) + before + after +
        value.slice(caret)

    // Each format goes inside the ones before it.
    const [first, ...others] = NESTING.filter(it => pending.includes(it))
    const kinds = [first, ...others].map(it => INLINE[it].kind)
    const joined = around.slice(0, start) + core + around.slice(start)
    const inserted = readInserted(around, start, core, kinds)
    const end = start + core.length
    let result = inserted ?
        putOn(first, inserted, start, end) :
        wrap(joined, start, end, INLINE[first].markers[0])
    // Markers that are plain text where they are can pair up with the
    // next ones, so those go right around the text then.
    const written = [first]
    const hasWritten = ({ value, selStart, selEnd }:Formatted) => {
        const formats = activeFormats(value, selStart, selEnd)
        return written.every(command => formats.includes(command))
    }
    for (const command of others) {
        const { value, selStart, selEnd } = result
        const { kind, markers } = INLINE[command]
        const next = hasWritten(result) ?
            putOn(command, readInline(value, kind), selStart, selEnd) :
            null
        result = next && hasWritten(next) ?
            next :
            wrap(value, selStart, selEnd, markers[0])
        written.push(command)
    }

    let caretAfter = result.selEnd
    if (after) {
        // Only closing markers are between the text and the whitespace.
        while (/\S/.test(result.value[caretAfter])) caretAfter++
        caretAfter += after.length
    }
    return {
        value:result.value,
        selStart:caretAfter,
        selEnd:caretAfter,
        pending:[],
    }
}

// -- Taking a format off --

/**
 * Take off the markers right around the selection, as `wrap()` puts them.
 * `marked` can read the markers one character away from there: in
 * `**X***` with `X*` selected, the last star is the text. Null where the
 * command would not put them there again.
 */
function unwrap (
    command:InlineCommand,
    inline:Inline,
    start:number,
    end:number,
):Formatted|null {
    const { value } = inline
    // The markers of a code span are all the backticks at its ends.
    if (command === 'code') return null
    const { kind, markers:[marker] } = INLINE[command]
    const from = start - marker.length
    if (from < 0 || !value.startsWith(marker, from) ||
        !value.startsWith(marker, end)) return null

    const result = value.slice(0, from) + value.slice(start, end) +
        value.slice(end + marker.length)
    const selEnd = end - marker.length
    if (activeFormats(result, from, selEnd).includes(command)) return null
    const again = putOn(command, readInline(result, kind), from, selEnd)
    const isInverse = again.value === value &&
        again.selStart === start && again.selEnd === end
    return isInverse ? { value:result, selStart:from, selEnd } : null
}

function takeOff (
    command:InlineCommand,
    inline:Inline,
    start:number,
    end:number,
):Formatted {
    const { value } = inline
    const { kind, markers:[marker] } = INLINE[command]
    const off = touchedText(inline, start, end) ?? { start, end }
    const runs = outermost(runsOf(inline, kind)
        .filter(run => overlaps(run, off)))

    // What each run keeps, on either side of the selected text
    const rest = (own:boolean) => runs.flatMap(run => {
        return [
            { start:run.text.start, end:off.start },
            { start:off.end, end:run.text.end },
        ].flatMap(side => {
            const text = trimToText(inline, side)
            return text ? [{
                ...text,
                marker:own ? value.slice(run.start, run.text.start) : marker,
            }] : []
        })
    })
    const candidates = [rest(true), rest(false)].flatMap(kept => {
        return [true, false].map(splitHolders => {
            return rewrite(
                inline, kind, runs, kept, splitHolders, start, end)
        })
    })
    // Where no marker can stand at a cut, the whole run loses its format.
    const bare = rewrite(inline, kind, runs, [], true, start, end)
    return firstToggled(command, inline, candidates, false) ?? bare.formatted
}

// -- Putting a format on --

/**
 * One run over the text of each block, or plain markers where there can be
 * no run.
 */
function putOn (
    command:InlineCommand,
    inline:Inline,
    start:number,
    end:number,
):Formatted {
    const { kind, markers:[marker] } = INLINE[command]
    const run = makeRuns(command, inline, start, end)
    if (run) return run

    const text = touchedText(inline, start, end)
    const hasOwn = text && runsOf(inline, kind)
        .some(it => overlaps(it, text))
    if (!hasOwn) return wrap(inline.value, start, end, marker)
    // Plain markers around a run would be a second pair of its kind.
    const { value, selStart, selEnd } = takeOff(command, inline, start, end)
    return makeRuns(command, readInline(value, kind), selStart, selEnd) ??
        wrap(value, selStart, selEnd, marker)
}

/** The markers around the selection, whatever is in it or around it. */
function wrap (
    value:string,
    start:number,
    end:number,
    marker:string,
):Formatted {
    return {
        value:value.slice(0, start) + marker + value.slice(start, end) +
            marker + value.slice(end),
        selStart:start + marker.length,
        selEnd:end + marker.length,
    }
}

/** Null where the markers would be plain text. */
function makeRuns (
    command:InlineCommand,
    inline:Inline,
    start:number,
    end:number,
):Formatted|null {
    const { kind, markers } = INLINE[command]
    const selection = { start, end }
    const isCode = [
        ...inline.code,
        ...inline.whole.filter(it => it.kind === 'inline-code')
            .map(it => it.text),
    ].some(text => contains(text, selection))
    if (isCode) return null

    const text = touchedText(inline, start, end)
    // Markers cannot stand against whitespace.
    if (!text) {
        return { value:inline.value, selStart:start, selEnd:end }
    }

    const touched = inline.holders.filter(it => touchesMarker(it, selection))
    // A link that the run is only partly in goes in as a whole.
    const links = touched.filter(it => it.kind === 'link')
        .map(it => it.content)
    const whole = union([text, ...links])
    const parts = textOfBlocks(inline, whole).map(part => {
        const { range, runs } = grow(inline, kind, part)
        const hasSameText = (it:Holder) => {
            return contains(range, it.content) && contains(it.content, range)
        }
        const run = {
            ...range,
            inside:inline.holders.filter(it => hasSameText(it) &&
                !touched.some(outer => hasSameText(outer) &&
                    contains(outer, it))),
            split:touched.filter(it => SPLITTABLE.has(it.kind) &&
                contains(it.content, range) && !hasSameText(it)),
        }
        return { run, runs }
    })
    const runs = parts.flatMap(part => part.runs)
    // A selection can end in a marker that the new run does not hold, as
    // in `|a *|b*`. Then only the text stays selected, with the markers of
    // blocks.
    const selectedText = touchedText(inline, start, end, true) ?? text
    const selected = [
        selection,
        {
            start:Math.max(start, selectedText.start),
            end:Math.min(end, selectedText.end),
        },
    ]
    const candidates = markers.flatMap(marker => {
        return [true, false].flatMap(splitHolders => {
            return selected.map(({ start, end }) => rewrite(
                inline, kind, runs,
                parts.map(({ run }) => ({ ...run, marker })),
                splitHolders, start, end
            ))
        })
    })
    return firstToggled(command, inline, candidates, true) ?? null
}

/**
 * The text of each block in a range, as a run cannot go from one to the
 * next. In one block, that is the range as it is.
 */
function textOfBlocks (inline:Inline, text:Range):Range[] {
    const { value, whole, edges, isBlockMarker } = inline
    const cuts = new Set(edges)
    // A blank line, with or without a quote's prefix, ends a paragraph.
    let isBlank = false
    for (let pos = text.start; pos < text.end; pos++) {
        if (value[pos] === '\n') {
            if (isBlank) cuts.add(pos)
            isBlank = true
        } else if (!isBlockMarker[pos] && /\S/.test(value[pos])) {
            isBlank = false
        }
    }
    const inner = [...cuts]
        .filter(cut => text.start < cut && cut < text.end &&
            !whole.some(it => it.start < cut && cut < it.end))
        .sort((a, b) => a - b)
    const parts = [text.start, ...inner].flatMap((start, i) => {
        const part = { start, end:inner[i] ?? text.end }
        return trimToText(inline, part) ?? []
    })
    return parts.length > 1 ? parts : [text]
}

/**
 * The text of the new run: `text`, the runs of the same kind that it
 * overlaps or is next to, and each link that it is only partly in.
 */
function grow (
    inline:Inline,
    kind:TokenKind,
    text:Range,
):{ range:Range; runs:Holder[] } {
    const links = inline.holders.filter(it => it.kind === 'link')
    const own = runsOf(inline, kind)
    let range = text
    for (;;) {
        const runs = own.filter(({ content }) => {
            return overlaps(content, range) ||
                isNextTo(inline, links, content, range) ||
                isNextTo(inline, links, range, content)
        })
        const crossed = links.filter(it => crosses(it.content, range))
        const next = union(
            [range, ...[...runs, ...crossed].map(it => it.content)])
        if (contains(range, next)) return { range, runs }
        range = next
    }
}

/** Whether there are only markers of formats from `left` to `right`. */
function isNextTo (
    { value, isText }:Inline,
    links:Holder[],
    left:Range,
    right:Range,
):boolean {
    const gap = { start:left.end, end:right.start }
    if (gap.start > gap.end) return false
    for (let pos = gap.start; pos < gap.end; pos++) {
        if (isText[pos] || /\s/.test(value[pos])) return false
    }
    return !links.some(link => touchesMarker(link, gap))
}

// -- Choosing a result --

interface Candidate {
    formatted:Formatted;
    /** Where each offset of the old value is in the new one. */
    moved:(offset:number) => number;
    kept:NewRun[];
    runs:Range[];
}

/**
 * The first candidate that `marked` reads as meant. Markers can be plain
 * text for what is next to them (`x**"a"**y`), so no rule here is enough.
 * One that only shows the new state comes after one that also leaves the
 * other formats as they were.
 */
function firstToggled (
    command:InlineCommand,
    inline:Inline,
    candidates:Candidate[],
    listed:boolean,
):Formatted|undefined {
    let toggled:Formatted|undefined
    for (const candidate of candidates) {
        const { value, selStart, selEnd } = candidate.formatted
        const formats = activeFormats(value, selStart, selEnd)
        if (formats.includes(command) !== listed) continue
        if (isAsMeant(command, inline, candidate)) return candidate.formatted
        toggled ??= candidate.formatted
    }
    return toggled
}

/** Whether each character of text has the formats it should have. */
function isAsMeant (
    command:InlineCommand,
    inline:Inline,
    { formatted, moved, kept, runs }:Candidate,
):boolean {
    const { kind } = INLINE[command]
    const before = kindsOfText(inline)
    const after = kindsOfText(readInline(formatted.value, kind))
    const covered = (ranges:Range[]) => {
        const mask = new Array<boolean>(inline.value.length).fill(false)
        for (const { start, end } of ranges) mask.fill(true, start, end)
        return mask
    }
    const isKept = covered(kept)
    const wasRun = covered(runs)
    return inline.isText.every((isText, pos) => {
        if (!isText) return true
        const now = after[moved(pos)]
        // Markers are plain text in code, so it has no other format.
        if (isKept[pos] && kind === 'inline-code') return now.has(kind)

        const meant = new Set(before[pos])
        if (isKept[pos]) meant.add(kind)
        else if (wasRun[pos]) meant.delete(kind)
        return now.size === meant.size && [...meant].every(it => now.has(it))
    })
}

/** The kinds of the tokens that each character of a value is in. */
function kindsOfText (
    { value, holders, whole }:Inline,
):Set<TokenKind>[] {
    const kinds = Array.from({ length:value.length }, () => {
        return new Set<TokenKind>()
    })
    for (const { kind, text } of [...holders, ...whole]) {
        for (let pos = text.start; pos < text.end; pos++) {
            kinds[pos].add(kind)
        }
    }
    return kinds
}

// -- Writing the runs --

/**
 * The value with the markers of `runs` gone and those of `kept` written.
 * A run that starts or ends inside another format splits one of the two:
 * the other format with `splitHolders`, else itself.
 */
function rewrite (
    inline:Inline,
    kind:TokenKind,
    runs:Holder[],
    kept:NewRun[],
    splitHolders:boolean,
    start:number,
    end:number,
):Candidate {
    const gone = runsOf(inline, kind).filter(run => {
        return runs.some(outer => contains(outer, run))
    })
    const holders = inline.holders.filter(it => !gone.includes(it))
    const edits:Edits = {
        // Not all from the text to the end: a quote's prefix can be there.
        cuts:gone.flatMap(run => run.markers),
        closing:new Map(),
        opening:new Map(),
    }
    const pieces = kept.flatMap(run => {
        const whole = splitHolders ? run : { ...run, split:[] }
        return cutAtHolders(inline, holders, whole, splitHolders)
    })
    for (const run of pieces) {
        writeRun(inline, kind, holders, run, edits)
    }
    return { ...applyEdits(inline.value, edits, start, end), kept, runs }
}

/** The parts of a run on either side of each edge that it cannot cross. */
function cutAtHolders (
    inline:Inline,
    holders:Holder[],
    run:NewRun,
    splitHolders:boolean,
):NewRun[] {
    const holder = holders.find(it => {
        return crosses(it.content, run) &&
            !(splitHolders && SPLITTABLE.has(it.kind))
    })
    if (!holder) return [run]
    const edge = holder.start < run.start ? holder.end : holder.start
    return [
        { start:run.start, end:edge },
        { start:edge, end:run.end },
    ].flatMap(side => {
        const text = trimToText(inline, side)
        if (!text) return []
        const part = { ...text, marker:run.marker }
        return cutAtHolders(inline, holders, part, splitHolders)
    })
}

/** Add the markers of a run, and split each format that it crosses. */
function writeRun (
    { value, isBlockMarker }:Inline,
    kind:TokenKind,
    holders:Holder[],
    run:NewRun,
    { cuts, closing, opening }:Edits,
):void {
    const { inside = [], split = [] } = run
    let { start, end } = run
    for (const holder of holders) {
        if (inside.includes(holder)) continue
        if (contains(run, holder.content)) {
            start = Math.min(start, holder.start)
            end = Math.max(end, holder.end)
        } else if (split.includes(holder)) {
            if (holder.content.start === run.start) {
                start = Math.min(start, holder.start)
            }
            if (holder.content.end === run.end) {
                end = Math.max(end, holder.end)
            }
        }
    }
    const crossed = holders.filter(it => {
        return crosses(it.content, run) || split.includes(it)
    })
    // Markers are plain text in code, so the other format stops there.
    const isCode = kind === 'inline-code'
    const open = (list:Holder[]) => list
        .map(it => value.slice(it.start, it.text.start)).join('')
    const close = (list:Holder[]) => list
        .map(it => value.slice(it.text.end, it.end)).reverse().join('')
    const add = (map:Map<number, string>, pos:number, text:string) => {
        map.set(pos, (map.get(pos) ?? '') + text)
    }
    const isGap = (pos:number) => {
        return isBlockMarker[pos] || /\s/.test(value[pos] ?? '')
    }

    const atStart = crossed.filter(it => it.start < start)
    let before = start
    if (atStart.length) while (isGap(before - 1)) before--
    add(closing, before, close(atStart))
    add(opening, start, run.marker + (isCode ? '' : open(atStart)))

    const atEnd = crossed.filter(it => it.end > end)
    let after = end
    if (atEnd.length) while (isGap(after)) after++
    add(closing, end, (isCode ? '' : close(atEnd)) + run.marker)
    add(opening, after, open(atEnd))
    if (isCode) {
        cuts.push(
            ...atStart.map(it => ({ start:it.text.end, end:it.end })),
            ...atEnd.map(it => ({ start:it.start, end:it.text.start })),
        )
    }
}

/** The value after the edits, with the same text selected. */
function applyEdits (
    value:string,
    { cuts, closing, opening }:Edits,
    start:number,
    end:number,
):{ formatted:Formatted; moved:(offset:number) => number } {
    const isCut = new Set<number>()
    for (const cut of cuts) {
        for (let pos = cut.start; pos < cut.end; pos++) isCut.add(pos)
    }
    let result = ''
    // Where each offset is, before and after what is added there
    const ends:number[] = []
    const starts:number[] = []
    for (let pos = 0; pos <= value.length; pos++) {
        ends.push(result.length)
        result += (closing.get(pos) ?? '') + (opening.get(pos) ?? '')
        starts.push(result.length)
        if (pos < value.length && !isCut.has(pos)) result += value[pos]
    }
    // An end next to a removed marker goes to the text behind it.
    let from = start
    let to = end
    while (from < end && isCut.has(from)) from++
    while (to > start && isCut.has(to - 1)) to--
    const selStart = starts[from]
    return {
        formatted:{
            value:result,
            selStart,
            selEnd:Math.max(selStart, ends[to]),
        },
        moved:offset => starts[offset],
    }
}

// -- Reading the value --

/** Read a value for a command that makes tokens of `kind`. */
function readInline (value:string, kind:TokenKind):Inline {
    const inline:Inline = {
        value,
        holders:[],
        whole:[],
        code:[],
        isText:Array.from({ length:value.length }, (_, pos) => {
            return !/\s/.test(value[pos])
        }),
        isBlockMarker:new Array<boolean>(value.length).fill(false),
        edges:[],
    }
    readTokens(tokenizeNested(value), kind, inline)
    trimHolders(inline)
    return inline
}

/** Read a value as if there were text at the caret, which ends a run. */
function readApart (value:string, caret:number, kind:TokenKind):Inline {
    const apart = readInline(
        value.slice(0, caret) + '.' + value.slice(caret), kind)
    const back = ({ start, end }:Range):Range => ({
        start:start > caret ? start - 1 : start,
        end:end > caret ? end - 1 : end,
    })
    const without = (list:boolean[]) => list.filter((_, at) => at !== caret)
    return {
        value,
        holders:apart.holders.map(it => {
            return {
                ...it,
                ...back(it),
                markers:it.markers.map(back),
                text:back(it.text),
            }
        }),
        whole:apart.whole.map(it => {
            return { ...it, ...back(it), text:back(it.text) }
        }),
        code:apart.code.map(back),
        isText:without(apart.isText),
        isBlockMarker:without(apart.isBlockMarker),
        edges:apart.edges.map(edge => edge > caret ? edge - 1 : edge),
    }
}

function spliced (list:boolean[], at:number, added:boolean[]):boolean[] {
    return [...list.slice(0, at), ...added, ...list.slice(at)]
}

function trimHolders (inline:Inline):void {
    for (const holder of inline.holders) {
        holder.content = trimToText(inline, holder.text) ?? holder.text
    }
}

/**
 * Read a value with `text` put in at a caret. The tokens are the ones
 * from before, grown by the text where they hold the caret, and those of
 * the text alone: a letter right after `**a.**` or `_a_` would keep
 * `marked` from reading the run that the text is to join. Null where the
 * caret is inside a marker, a link's URL or an image.
 */
function readInserted (
    value:string,
    caret:number,
    text:string,
    kinds:TokenKind[],
):Inline|null {
    const [kind] = kinds
    const joined = value.slice(0, caret) + text + value.slice(caret)
    const holds = ({ start, end }:Range) => start < caret && caret < end
    let old = readInline(value, kind)
    // The caret has none of the pending formats, so a run of theirs that
    // holds it is two: `marked` reads `**a****b**` as one.
    if (old.holders.some(it => kinds.includes(it.kind) && holds(it))) {
        old = readApart(value, caret, kind)
    }
    // Text in a marker or a URL is no text of a run.
    const isBroken = old.whole.some(holds) || old.holders.some(it => {
        return holds(it) && (caret < it.text.start || it.text.end < caret)
    })
    if (isBroken) return null

    const by = text.length
    /** With `grows`, a range that only touches the caret holds the text. */
    const moved = ({ start, end }:Range, grows:boolean):Range => ({
        start:start > caret || (start === caret && !grows) ?
            start + by :
            start,
        end:end > caret || (end === caret && grows) ? end + by : end,
    })
    const added = readInline(text, kind)
    const shifted = ({ start, end }:Range):Range => {
        return { start:start + caret, end:end + caret }
    }
    const inline:Inline = {
        value:joined,
        holders:[
            ...old.holders.map(it => ({
                ...it,
                ...moved(it, false),
                markers:it.markers.map(marker => moved(marker, false)),
                text:moved(it.text, holds(it)),
            })),
            ...added.holders.map(it => ({
                ...it,
                ...shifted(it),
                markers:it.markers.map(shifted),
                text:shifted(it.text),
            })),
        ],
        whole:[
            ...old.whole.map(it => ({
                ...it,
                ...moved(it, false),
                text:moved(it.text, false),
            })),
            ...added.whole.map(it => ({
                ...it,
                ...shifted(it),
                text:shifted(it.text),
            })),
        ],
        code:old.code.map(it => moved(it, true)),
        isText:spliced(old.isText, caret, added.isText),
        isBlockMarker:spliced(old.isBlockMarker, caret,
            added.isBlockMarker.fill(false)),
        // The text is in one block, on one line.
        edges:old.edges.map(edge => edge > caret ? edge + by : edge),
    }
    trimHolders(inline)
    return inline
}

function readTokens (
    tokens:Token[],
    own:TokenKind,
    inline:Inline,
):void {
    const { holders, whole, code, isText, isBlockMarker, edges } = inline
    for (const { kind, markers, text, children = [] } of tokens) {
        const isHolder = SPLITTABLE.has(kind) || kind === 'link' ||
            kind === own
        const start = markers[0]?.start ?? text.start
        const end = Math.max(text.end, markers.at(-1)?.end ?? 0)
        const isWhole = isHolder ?
            text.start === text.end :
            WHOLE.has(kind)
        if (isWhole) {
            whole.push({ kind, start, end, text })
            isText.fill(true, start, end)
        } else if (isHolder) {
            holders.push({
                kind, markers, start, end, text, content:text,
            })
            isText.fill(false, start, text.start)
            isText.fill(false, text.end, end)
        } else {
            for (const marker of markers) {
                isBlockMarker.fill(true, marker.start, marker.end)
            }
            if (kind === 'fenced-code') code.push(text)
            edges.push(start, end)
        }
        readTokens(children, own, inline)
    }
}

function runsOf ({ holders }:Inline, kind:TokenKind):Holder[] {
    return holders.filter(run => run.kind === kind)
}

function outermost (runs:Holder[]):Holder[] {
    return runs.filter(run => {
        return !runs.some(outer => outer !== run && contains(outer, run))
    })
}

/**
 * The text that a selection touches. A part of a code span or an image
 * stands for all of it, and so do the markers of a token where the
 * selection has nothing else, and then those of a block. Null where it has
 * whitespace only.
 */
function touchedText (
    inline:Inline,
    start:number,
    end:number,
    blockMarkers = false,
):Range|null {
    const selection = { start, end }
    const text = trimToText(inline, selection, blockMarkers)
    const parts:Range[] = inline.whole
        .filter(it => overlaps(it, selection))
    if (text) parts.push(text)
    if (!parts.length) {
        parts.push(...inline.holders
            .filter(it => touchesMarker(it, selection))
            .map(it => it.content))
    }
    if (parts.length) return union(parts)
    // `0.` is an empty list item, and its number can be all that is there.
    return trimToText(inline, selection, true)
}

/** A range without the whitespace and the markers at its ends. */
function trimToText (
    { isText, isBlockMarker }:Inline,
    { start, end }:Range,
    blockMarkers = false,
):Range|null {
    const skips = (pos:number) => {
        return !isText[pos] || (!blockMarkers && isBlockMarker[pos])
    }
    while (start < end && skips(start)) start++
    while (start < end && skips(end - 1)) end--
    return start < end ? { start, end } : null
}

function union (ranges:Range[]):Range {
    return {
        start:Math.min(...ranges.map(range => range.start)),
        end:Math.max(...ranges.map(range => range.end)),
    }
}

function contains (outer:Range, inner:Range):boolean {
    return outer.start <= inner.start && inner.end <= outer.end
}

function overlaps (a:Range, b:Range):boolean {
    return a.start < b.end && b.start < a.end
}

/** Whether two ranges overlap and neither holds the other. */
function crosses (a:Range, b:Range):boolean {
    return overlaps(a, b) && !contains(a, b) && !contains(b, a)
}

/** Whether a range has a part of the marker at either end of a holder. */
function touchesMarker ({ start, end, text }:Holder, range:Range):boolean {
    return overlaps({ start, end:text.start }, range) ||
        overlaps({ start:text.end, end }, range)
}
