import type { Lexer } from 'marked'
import { lex } from './bounded-lex.js'
import { probeFence } from './fence-probe.js'
import {
    atxLikeHeading,
    fenceWindowEnd,
    interruptsAt,
    underlineAfter,
    underlineFollows
} from './fence-window.js'

export interface Range {
    start:number;
    end:number;
}

export type TokenKind =
    | 'emphasis'
    | 'strong'
    | 'underline-bold'
    | 'strikethrough'
    | 'inline-code'
    | 'link'
    | 'autolink'
    | 'image'
    | 'comment'
    | 'heading'
    | 'thematic-break'
    | 'fenced-code'
    | 'blockquote'
    | 'list-item'
    | 'task-list-item'

export interface Token {
    kind:TokenKind;
    markers:Range[];
    text:Range;
    url?:string;
    depth?:number;
    lang?:string;
    ordered?:boolean;
    checked?:boolean;
    children?:Token[];
    /**
     * Of a fenced code block in a container: the code, one range per
     * line, without the container's prefixes. The code is these ranges
     * joined with LF.
     */
    lines?:Range[];
}

/**
 * One top-level block of the `marked` lexer's output (a blank-line run is
 * a block too). `start` and `end` are offsets in the value as given. The
 * ranges of all blocks tile the value: each runs to the next one's start.
 * `tokenStart` is the block's start in the coordinates of `tokens`, which
 * count a CRLF as one character.
 */
export interface Block {
    start:number;
    end:number;
    tokenStart:number;
    tokens:Token[];
    shape?:BlockShape;
}

/**
 * What a block means for the text after it. No block at or above a
 * `closed` one can continue past it. A `list` can take in indented
 * lines past a blank line. `html` and a `table` end by rules of their
 * own, so neither is the same as another block with the same tokens.
 * `unlexed` marks every block of a value that `marked` threw on; none of
 * them can be kept by the next incremental lex.
 */
export type BlockShape = 'closed'|'list'|'html'|'table'|'unlexed'

function normalize (value:string):string {
    return value
        .replace(/\r\n/g, '\n')
        .replace(/\r/g, '\n')
}

interface LexedBlock {
    tokenStart:number;
    tokens:Token[];
    shape?:BlockShape;
}

export function tokenizeBlocks (_value:string):Block[] {
    return blocksOf(_value, false)
}

function blocksOf (_value:string, nested:boolean):Block[] {
    const value = normalize(_value)
    const found = lexBlocks(value, 0, value.length, nested)
    if (found.length === 0 && value) {
        found.push({ tokenStart:0, tokens:[] })
    }
    return toBlocks(_value, found)
}

/**
 * The blocks of a normalized value between two block boundaries. Token
 * offsets count from the start of the value. `nested` is passed down to
 * `processInline()`.
 */
function lexBlocks (
    value:string,
    from:number,
    to:number,
    nested = false,
):LexedBlock[] {
    const source = value.slice(from, to)
    const found:LexedBlock[] = []
    let offset = 0

    const { blocks, unlexed } = lexSource(source)
    for (const block of blocks) {
        const at = locate(source, block, offset)
        if (at === -1) continue
        const tokens:Token[] = []
        // Cut off at the block's end: an inline `raw` that differs from
        // the source must not be found in the text below.
        const upToBlock = value.slice(0, from + at + block.raw.length)
        processBlock(block, from + at, tokens, upToBlock, nested)
        const shape = unlexed ? 'unlexed' : shapeOf(block, tokens)
        found.push({
            tokenStart:from + at,
            tokens,
            ...(shape ? { shape } : {}),
        })
        offset = at + block.raw.length
    }

    return found
}

type MarkedBlock = ReturnType<typeof Lexer.lex>[number]

/**
 * Where `block` starts in `source`, at or after `offset`, or -1. At the
 * end of its input `marked` trims the trailing whitespace of a list or
 * HTML block and adds a newline (`- a ` gives `- a\n`), so such a raw
 * is found by its text up to that whitespace. It must then run to the
 * end of `source`, and its raw must fit there.
 */
function locate (source:string, block:MarkedBlock, offset:number):number {
    const at = source.indexOf(block.raw, offset)
    if (at !== -1) return at
    const text = block.raw.replace(/[ \t\n]+$/, '')
    if (!text) return -1
    const found = source.lastIndexOf(text)
    if (found < offset) return -1
    const rest = source.slice(found + text.length)
    const fits = found + block.raw.length <= source.length
    return fits && /^[ \t\n]*$/.test(rest) ? found : -1
}

/**
 * The blocks `marked` reads in `source`. If it throws, each run of lines
 * between blank lines is read alone, and a run it still throws on is one
 * block of plain text (ADR-027).
 */
function lexSource (
    source:string,
):{ blocks:MarkedBlock[]; unlexed:boolean } {
    try {
        return { blocks:lex(source), unlexed:false }
    } catch {
        // The captured blank lines are the odd parts.
        const parts = source.split(/(\n(?:[ \t]*\n)+)/)
        const blocks = parts.flatMap((raw, i):MarkedBlock[] => {
            if (!raw) return []
            if (i % 2) return [{ type:'space', raw }]
            try {
                return lex(raw)
            } catch {
                return [{ type:'unlexed', raw }]
            }
        })
        return { blocks, unlexed:true }
    }
}

/** Give each lexed block its range in the value as given. */
function toBlocks (_value:string, found:LexedBlock[]):Block[] {
    // Both offsets only move forward, so one walk maps every block start.
    const crlf = _value.includes('\r')
    let original = 0
    let normalized = 0
    const starts = found.map(({ tokenStart }, i) => {
        // anything the lexer skipped at the front joins the first block
        const target = i === 0 ? 0 : tokenStart
        if (!crlf) return target
        while (normalized < target) {
            original += _value.startsWith('\r\n', original) ? 2 : 1
            normalized++
        }
        return original
    })

    return found.map(({ tokenStart, tokens, shape }, i) => ({
        start:starts[i],
        end:starts[i + 1] ?? _value.length,
        tokenStart,
        tokens,
        ...(shape ? { shape } : {}),
    }))
}

// A comment block that has its end
const WHOLE_COMMENT = /^ {0,3}<!--[\s\S]*?-->/

function shapeOf (
    block:ReturnType<typeof Lexer.lex>[number],
    tokens:Token[],
):BlockShape|undefined {
    if (block.type === 'list') return 'list'
    if (block.type === 'table') return 'table'
    const closed = block.type === 'heading' ||
        block.type === 'hr' ||
        // a fence with its closing line
        (block.type === 'code' && tokens[0]?.markers.length === 2 &&
            block.codeBlockStyle !== 'indented') ||
        (block.type === 'html' && WHOLE_COMMENT.test(block.raw))
    if (closed) return 'closed'
    return block.type === 'html' ? 'html' : undefined
}

/**
 * The result of an incremental tokenize: the blocks of the new value, of
 * which the first `head` are the old ones and the last `tail` are old
 * ones moved by the change in length. Only the rest were lexed.
 */
export interface Retokenized {
    blocks:Block[];
    head:number;
    tail:number;
}

/**
 * `tokenizeBlocks(value)`, lexing only the blocks that the change from
 * `previousValue` can affect (ADR-024). `previous` must be the blocks of
 * `previousValue`. A link reference definition can change links anywhere,
 * so a value that may hold one is lexed in full.
 */
export function retokenizeBlocks (
    previousValue:string,
    previous:Block[],
    _value:string,
):Retokenized {
    const oldValue = normalize(previousValue)
    const value = normalize(_value)
    const full = () => ({
        blocks:tokenizeBlocks(_value),
        head:0,
        tail:0,
    })
    if (
        !previous.length || previous[0].shape === 'unlexed' ||
        isNonLocal(oldValue) || isNonLocal(value)
    ) {
        return full()
    }

    const shortest = Math.min(oldValue.length, value.length)
    let prefix = 0
    while (prefix < shortest && oldValue[prefix] === value[prefix]) {
        prefix++
    }
    let suffix = 0
    while (
        suffix < shortest - prefix &&
        oldValue[oldValue.length - 1 - suffix] ===
            value[value.length - 1 - suffix]
    ) suffix++

    const head = startBlock(oldValue, previous, prefix)
    const from = head === 0 ? 0 : previous[head].tokenStart
    const delta = value.length - oldValue.length

    // One block of lookahead past the one where the edit ends.
    let last = lastBlockBefore(previous, oldValue.length - suffix + 1) + 1
    let step = 1
    let misses = 0
    // Every line down to this underline can be part of its heading
    let underline = -1
    while (last < previous.length - 1) {
        // A whitespace block confirms nothing: `marked` can split it
        // off at the end of its input, where with more text it would be
        // part of the block above.
        if (!textOfBlock(oldValue, previous, last).trim()) {
            last++
            continue
        }
        const to = previous[last + 1].tokenStart + delta
        // Rule a window end out before lexing to it, where possible
        if (previous[last].shape !== 'closed') {
            if (to > underline) underline = underlineAfter(value, to)
            if (to <= underline) {
                last++
                continue
            }
        }
        const found = lexBlocks(value, from, to)
        // Read run by run, so only the full lex agrees with itself
        if (found[0]?.shape === 'unlexed') return full()
        const expected = shiftBlock(previous[last], delta)
        // `marked` can end a block inside a line, and a slice cut there
        // would lex a part of that line by itself.
        const end = found[found.length - 1]
        if (
            (value[to - 1] === '\n' || value[to] === '\n') &&
            isSameBlock(end, expected) &&
            (end.shape === 'closed' || !underlineFollows(value, to))
        ) {
            return splice(
                _value,
                previous.slice(0, head),
                found,
                previous.slice(last + 1).map(b => shiftBlock(b, delta)),
            )
        }
        // One block at a time at first, then in doubling steps, so that
        // an edit that reaches the end costs no more than a few lexes.
        if (++misses > 3) step *= 2
        last += step
    }

    const found = lexBlocks(value, from, value.length)
    if (!found.length || found[0].shape === 'unlexed') return full()
    return splice(_value, previous.slice(0, head), found, [])
}

function splice (
    _value:string,
    head:LexedBlock[],
    lexed:LexedBlock[],
    tail:LexedBlock[],
):Retokenized {
    return {
        blocks:toBlocks(_value, [...head, ...lexed, ...tail]),
        head:head.length,
        tail:tail.length,
    }
}

// A list marker with nothing after it but whitespace or `>`
const EMPTY_ITEM =
    /^(?:[^\S\n]|>)*(?:[-*+]|\d{1,9}[.)])(?:[^\S\n]|>)*$/m

const OPEN_A_TAG = /<a /i
const ATX_LIKE_LINE = /^#{1,6}[^# \t\n]/m
const SETEXT_UNDERLINE = /^ {0,3}(?:=+|-+)[ \t]*$/m

/**
 * Whether a block of the value can change how blocks far from it are
 * read. It may hold:
 *
 *   - a link reference definition
 *   - an empty list item, which `marked` may or may not end at a blank
 *     line depending on what comes much later
 *   - an inline `<a ` tag, after which `marked` links no bare URL until
 *     a `</a>`, in this block or any later one
 *   - a setext heading starting with `#word`, which our ATX processing
 *     can map onto inline text much later in the document
 */
function isNonLocal (value:string):boolean {
    return value.includes(']:') ||
        EMPTY_ITEM.test(value) ||
        OPEN_A_TAG.test(value) ||
        // the regexes only spare most values the walk over their lines
        (ATX_LIKE_LINE.test(value) && SETEXT_UNDERLINE.test(value) &&
            atxLikeHeading(value))
}

/** The index of the last block that starts before `offset`, or 0. */
function lastBlockBefore (blocks:Block[], offset:number):number {
    let low = 0
    let high = blocks.length - 1
    while (low < high) {
        const middle = Math.ceil((low + high) / 2)
        if (blocks[middle].tokenStart < offset) low = middle
        else high = middle - 1
    }
    return low
}

/**
 * Where to start lexing for an edit at `edit`: at least one block back,
 * and then at the start of the value or at a block that nothing above can
 * join. That is a line after a closed block, or a block after a blank
 * line which starts with a non-whitespace character or has no list above
 * it (an indented or NBSP line can join a list).
 */
function startBlock (value:string, blocks:Block[], edit:number):number {
    const edited = lastBlockBefore(blocks, edit)
    let i = Math.max(edited - 1, 0)
    // The nearest block above the blank one. It only ever moves up.
    let above = i
    while (i > 0) {
        const at = blocks[i].tokenStart
        if (value[at - 1] === '\n' && (
            blocks[i - 1].shape === 'closed' ||
            (endsTwoLines(value, at, edit) && interruptsAt(value, at))
        )) break
        if (isBlankBlock(value, blocks, i - 1)) {
            if (/^\S/.test(textOfBlock(value, blocks, i))) break
            above = Math.min(above, i - 2)
            while (above >= 0 && !textOfBlock(value, blocks, above).trim()) {
                above--
            }
            if (blocks[above]?.shape !== 'list') break
        }
        i--
    }
    return i
}

/** Whether the line at `at` and the one below it end before `edit`. */
function endsTwoLines (value:string, at:number, edit:number):boolean {
    const first = value.indexOf('\n', at)
    const second = first === -1 ? -1 : value.indexOf('\n', first + 1)
    return second !== -1 && second < edit
}

/**
 * Whether a block is nothing but whitespace and holds a whole blank line.
 * `marked` can also make a block of the whitespace that ends a line.
 */
function isBlankBlock (value:string, blocks:Block[], i:number):boolean {
    const text = textOfBlock(value, blocks, i)
    const at = blocks[i].tokenStart
    const startsLine = at === 0 || value[at - 1] === '\n'
    return /^[ \t\n]*$/.test(text) &&
        /\n[ \t]*\n/.test(startsLine ? '\n' + text : text)
}

function textOfBlock (value:string, blocks:Block[], i:number):string {
    return value.slice(blocks[i].tokenStart, blocks[i + 1]?.tokenStart)
}

function isSameBlock (
    found:LexedBlock|undefined,
    expected:LexedBlock,
):boolean {
    return !!found &&
        found.tokenStart === expected.tokenStart &&
        found.shape === expected.shape &&
        JSON.stringify(found.tokens) === JSON.stringify(expected.tokens)
}

function shiftBlock (block:LexedBlock, delta:number):LexedBlock {
    return {
        ...block,
        tokenStart:block.tokenStart + delta,
        tokens:delta ?
            block.tokens.map(tk => shiftToken(tk, delta)) :
            block.tokens,
    }
}

function shiftToken (token:Token, delta:number):Token {
    return mapToken(token, ({ start, end }) => {
        return { start:start + delta, end:end + delta }
    })
}

/**
 * `token` and its children, with `map` applied to every range.
 */
function mapToken (token:Token, map:(range:Range) => Range):Token {
    const mapped:Token = {
        ...token,
        markers:token.markers.map(map),
        text:map(token.text),
    }
    if (token.lines) mapped.lines = token.lines.map(map)
    if (token.children) {
        mapped.children = token.children.map(tk => mapToken(tk, map))
    }
    return mapped
}

export function tokenize (value:string):Token[] {
    return tokenizeBlocks(value).flatMap(block => block.tokens)
}

/**
 * `tokenize()`, with the inline tokens inside each emphasis, bold,
 * underline, strikethrough and link token as its `children`. The live
 * preview styles the outer token only, so it must not be given these.
 */
export function tokenizeNested (value:string):Token[] {
    return blocksOf(value, true).flatMap(block => block.tokens)
}

export interface FenceLexCache {
    value:string;
    blocks:Block[];
}

/** Screen a render once, so that its block boundaries can be reused. */
export function cacheFenceBlocks (
    value:string, blocks:Block[],
):FenceLexCache|null {
    if (
        !blocks.length || blocks[0].shape === 'unlexed' ||
        value.includes('\r') || isNonLocal(value)
    ) {
        return null
    }
    return { value, blocks }
}

/** Whether the caret is in fenced code, using nearby blocks if cached. */
export function inFencedCode (
    value:string, pos:number, cached:FenceLexCache|null = null,
):boolean {
    if (pos < 0 || pos > value.length) return false
    const local = localWindow(value, pos, pos, cached)
    if (!local) return inFencedCodeFull(value, pos)
    return probeFence(value.slice(local.from, local.to), pos - local.from) ??
        inFencedCodeFull(value, pos)
}

/**
 * The part of `value` that lexes on its own the way it does in the whole
 * value, around the lines from `start` to `end`. Null when the cached
 * blocks cannot tell, and the whole value must be lexed.
 */
export function localWindow (
    value:string, start:number, end:number,
    cached:FenceLexCache|null = null,
):{ from:number; to:number }|null {
    if (!cached || start < 0 || end < start || end > value.length) {
        return null
    }
    let blocks = cached.blocks
    if (cached.value !== value) {
        if (value.includes('\r') || isNonLocal(value)) return null
        try {
            blocks = retokenizeBlocks(cached.value, blocks, value).blocks
        } catch {
            return null
        }
    }
    if (!blocks.length || blocks[0].shape === 'unlexed') return null

    const from = blocks[startBlock(value, blocks, start)].start
    const newline = value.indexOf('\n', end)
    const lineEnd = newline === -1 ? value.length : newline + 1
    const next = lastBlockBefore(blocks, lineEnd) + 1
    return { from, to:fenceWindowEnd(value, blocks, next) }
}

/**
 * Whether `pos` is in a fenced code block of `value`, by `marked`'s
 * rules: a fence opened in a list item or a blockquote counts, and a
 * fence-like line indented four spaces (indented code) neither opens nor
 * closes one. The tokenizer gives no tokens inside containers, so this
 * puts a private-use character at `pos` and asks the lexer which block
 * holds it. The opening fence line counts once its fence is complete.
 */
export function inFencedCodeFull (value:string, pos:number):boolean {
    if (pos < 0 || pos > value.length) return false
    return probeFence(value, pos) ?? false
}

function processBlock (
    block:ReturnType<typeof Lexer.lex>[number],
    blockStart:number,
    result:Token[],
    value:string,
    nested:boolean,
):void {
    const blockEnd = blockStart + block.raw.length

    if (
        block.type === 'heading' &&
        block.raw.startsWith('#')
    ) {
        processHeading(block, blockStart, result, value, nested)
    } else if (block.type === 'hr') {
        result.push({
            kind:'thematic-break',
            markers:[{ start:blockStart, end:blockEnd }],
            text:{ start:blockStart, end:blockStart },
        })
    } else if (block.type === 'code') {
        processCode(block, blockStart, result, value)
    } else if (block.type === 'blockquote') {
        processBlockquote(block, blockStart, result, nested)
    } else if (block.type === 'list') {
        processList(block, blockStart, result, value, nested)
    } else if (block.type === 'html') {
        const comment = commentToken(block.raw, i => blockStart + i)
        if (comment) result.push(comment)
    } else if (
        'tokens' in block &&
        Array.isArray(block.tokens)
    ) {
        processInline(
            block.tokens,
            blockStart,
            result,
            value,
            nested,
        )
    }
}

function processHeading (
    block:any,
    blockStart:number,
    result:Token[],
    value:string,
    nested:boolean,
):void {
    const depth:number = block.depth ?? 1
    const raw:string = block.raw
    const blockEnd = blockStart + raw.length
    // The `#` run and the one space after it. An empty heading (`#` at
    // the end of the value or of its line) has no space.
    const prefixLen = raw[depth] === ' ' || raw[depth] === '\t' ?
        depth + 1 :
        depth
    const prefixEnd = Math.min(blockStart + prefixLen, blockEnd)

    const children:Token[] = []
    if (
        'tokens' in block &&
        Array.isArray(block.tokens)
    ) {
        processInline(
            block.tokens,
            prefixEnd,
            children,
            value,
            nested,
        )
    }

    result.push({
        kind:'heading',
        depth,
        markers:[{ start:blockStart, end:prefixEnd }],
        text:{ start:prefixEnd, end:blockEnd },
        children,
    })
}

function processCode (
    block:any,
    blockStart:number,
    result:Token[],
    _value:string,
):void {
    const raw:string = block.raw
    const lines = raw.split('\n')
    const openFence = lines[0]

    let lastNonEmpty = ''
    for (let i = lines.length - 1; i > 0; i--) {
        if (lines[i].trim().length > 0) {
            lastNonEmpty = lines[i]
            break
        }
    }

    const openEnd = blockStart + openFence.length
    const blockEnd = blockStart + raw.length

    // An indented code block has no fence: all of it is code.
    const fence = openFence.match(/^ {0,3}(`{3,}|~{3,})/)?.[1]
    if (!fence) {
        result.push({
            kind:'fenced-code',
            markers:[],
            text:{ start:blockStart, end:blockEnd },
        })
        return
    }

    const markers:Range[] = [
        { start:blockStart, end:openEnd },
    ]

    // marked's rule: the closing fence starts with the opening one.
    const isCloseFence =
        new RegExp(`^ {0,3}${fence}${fence[0]}*[ \\t]*$`)
            .test(lastNonEmpty)

    if (isCloseFence) {
        const closeIdx = raw.lastIndexOf(lastNonEmpty)
        const closeStart = blockStart + closeIdx
        const closeEnd = closeStart + lastNonEmpty.length
        markers.push({ start:closeStart, end:closeEnd })
    }

    // An unclosed fence runs to the end of its block. Otherwise the text
    // stops before the newline that ends it.
    const unclosed = !isCloseFence
    // A fence that is only its open line has no newline to step over.
    const textStart = unclosed ?
        Math.min(openEnd + 1, blockEnd) :
        openEnd + 1
    const closeMarkerStart = markers.length > 1 ?
        markers[1].start :
        blockEnd
    const textEnd = unclosed ?
        blockEnd :
        Math.max(closeMarkerStart - 1, textStart)

    result.push({
        kind:'fenced-code',
        markers,
        text:{ start:textStart, end:textEnd },
        lang:block.lang || undefined,
    })
}

/**
 * Where each line of a container's stripped text is in the value.
 * `columns` gives, for each character of the stripped line, its offset in
 * the original line.
 */
type LineMap = Array<{
    strippedStart:number;
    originalLineStart:number;
    originalLength:number;
    columns:number[];
}>

/**
 * `stripped` is `line` less a container prefix, but `marked` can expand a
 * tab to as many as four spaces, add indentation and trim the end. So the
 * two are aligned character by character, from the end.
 */
function alignLine (line:string, stripped:string):number[] {
    const columns = new Array<number>(stripped.length)
    let i = line.length - 1
    let j = stripped.length - 1

    while (j >= 0) {
        if (i < 0) {
            columns[j--] = 0
        } else if (line[i] === stripped[j]) {
            columns[j--] = i--
        } else if (stripped[j] !== ' ') {
            i--
        } else if (line[i] === '\t') {
            for (let n = 0; n < 4 && stripped[j] === ' '; n++) {
                columns[j--] = i
            }
            i--
        } else {
            columns[j--] = i + 1
        }
    }

    return columns
}

function buildLineMap (
    originalRaw:string,
    strippedText:string,
    rawStart:number,
):LineMap {
    const origLines = originalRaw.split('\n')
    const strippedLines = strippedText.split('\n')
    const map:LineMap = []

    let origOffset = rawStart
    let strippedOffset = 0

    const lineCount = Math.min(
        origLines.length,
        strippedLines.length,
    )

    for (let i = 0; i < lineCount; i++) {
        const origLine = origLines[i]
        const strippedLine = strippedLines[i]
        map.push({
            strippedStart:strippedOffset,
            originalLineStart:origOffset,
            originalLength:origLine.length,
            columns:alignLine(origLine, strippedLine),
        })
        origOffset += origLine.length + 1
        strippedOffset += strippedLine.length + 1
    }

    return map
}

function mapStrippedOffset (
    offset:number,
    lineMap:LineMap,
):number {
    // Every child of a long list item looks up two offsets, so search by
    // halves: the last line starting at or before the offset.
    let low = 0
    let high = lineMap.length - 1
    while (low < high) {
        const middle = Math.ceil((low + high) / 2)
        if (lineMap[middle].strippedStart <= offset) low = middle
        else high = middle - 1
    }
    const line = lineMap[low]
    const column = line.columns[offset - line.strippedStart]
    return line.originalLineStart + (column ?? line.originalLength)
}

/**
 * A range of the stripped text as a range of the value. The end follows
 * the last character, so it stops short of the next line's prefix.
 */
function mapStrippedRange (
    { start, end }:Range,
    lineMap:LineMap,
):Range {
    const from = mapStrippedOffset(start, lineMap)
    return {
        start:from,
        end:end > start ? mapStrippedOffset(end - 1, lineMap) + 1 : from,
    }
}

/** A container's stripped text and where its lines are. */
interface Stripped {
    text:string;
    lineMap:LineMap;
}

/**
 * The tokens of the blocks inside a container. They are read from its
 * stripped text, as a value of its own, then every range is mapped to
 * the value the container is in. So each level of nesting maps once.
 *
 * `marked` can rewrite the lines of a quote inside a quote, so that the
 * inner `raw` is not in the text. The lines of that `raw` are then
 * aligned with the lines of the container, `raw` at `rawStart`.
 */
function processContainer (
    blocks:any[],
    stripped:Stripped,
    raw:string,
    rawStart:number,
    nested:boolean,
):Token[] {
    const result:Token[] = []
    const starts = childStarts(blocks, stripped.text)
    const lines = raw.split('\n')
    // The line of the last inner block, where it starts in the text and
    // in `raw`. Blocks come in order, so each is counted once.
    let line = 0
    let counted = 0
    let offset = 0

    for (const [i, child] of blocks.entries()) {
        let source = stripped
        let start = starts[i]

        if (child.type === 'blockquote' || child.type === 'list') {
            let newline = source.text.indexOf('\n', counted)
            while (newline !== -1 && newline < start) {
                offset += (lines[line]?.length ?? 0) + 1
                line++
                newline = source.text.indexOf('\n', newline + 1)
            }
            counted = start
            // `marked` can also add lines, to the text or to this block,
            // and then it has no place at all.
            if (!areLinesOf(child.raw, lines, line)) continue
            const trimmed = child.raw.replace(/\n+$/, '')
            if (!source.text.startsWith(trimmed, start)) {
                const inner = child.raw.split('\n').length
                source = {
                    text:child.raw,
                    lineMap:buildLineMap(
                        lines.slice(line, line + inner).join('\n'),
                        child.raw,
                        rawStart + offset,
                    ),
                }
                start = 0
            }
        }

        result.push(...processChild(child, start, source, nested))
    }

    return result
}

/** Whether each line of `inner` ends the line of `lines` it is on. */
function areLinesOf (inner:string, lines:string[], from:number):boolean {
    return inner.replace(/\n$/, '').split('\n').every((line, i) => {
        const outer = lines[from + i]
        if (outer === undefined) return false
        const content = line.trim()
        return content ?
            outer.trimEnd().endsWith(content) :
            /^[ \t>]*$/.test(outer)
    })
}

function processChild (
    child:any,
    start:number,
    { text, lineMap }:Stripped,
    nested:boolean,
):Token[] {
    const inner:Token[] = []

    if (child.type === 'blockquote') {
        processBlockquote(child, start, inner, nested)
    } else if (child.type === 'list') {
        processList(child, start, inner, text, nested)
    } else if (child.type === 'html') {
        processInline([child], start, inner, text, nested)
    } else if (child.type === 'code') {
        processNestedCode(child, start, inner, text)
    } else if (child.type !== 'checkbox' && Array.isArray(child.tokens)) {
        // Cut off at the block's end, when known: an inline `raw` that
        // differs from the text must not be found in a later block.
        const known = text.startsWith(child.raw.replace(/\n+$/, ''), start)
        processInline(
            child.tokens, start, inner,
            known ? text.slice(0, start + child.raw.length) : text,
            nested,
        )
    }

    // Over a line break an image would hold the next line's container
    // prefix, a marker of its parent.
    const spansLines = (tk:Token) => tk.kind === 'image' && text
        .slice(tk.markers[0].start, tk.markers[tk.markers.length - 1].end)
        .includes('\n')

    return inner
        .filter(tk => !spansLines(tk))
        .map(tk => mapToken(tk, range => mapStrippedRange(range, lineMap)))
}

/**
 * A fenced code block in a container's stripped text. Its code is the
 * text range cut at each line, so that the container prefixes the lines
 * take in once mapped stay out of it. Indented code stays plain.
 */
function processNestedCode (
    child:any,
    start:number,
    result:Token[],
    text:string,
):void {
    if (child.codeBlockStyle === 'indented') return
    // The text can lack the newlines that end the block.
    const raw = text.slice(start, start + child.raw.length)
    if (!raw || !child.raw.startsWith(raw)) return

    const found:Token[] = []
    processCode({ ...child, raw }, start, found, text)
    for (const tk of found) {
        const lines:Range[] = []
        let from = tk.text.start
        for (;;) {
            const newline = text.indexOf('\n', from)
            if (newline === -1 || newline >= tk.text.end) break
            lines.push({ start:from, end:newline })
            from = newline + 1
        }
        lines.push({ start:from, end:tk.text.end })
        result.push({ ...tk, lines })
    }
}

/**
 * Where each child of a container starts in its stripped text, so that
 * nothing in it is found at an earlier copy of itself. A checkbox is not
 * part of that text.
 */
function childStarts (
    children:MarkedInlineToken[],
    strippedText:string,
):number[] {
    let cursor = 0
    return children.map(child => {
        if (child.type === 'checkbox') return cursor
        const at = strippedText.indexOf(
            // The text can lack the newline that ends its last block.
            child.raw.replace(/\n+$/, '') || child.raw, cursor,
        )
        if (at === -1) {
            const start = cursor
            // The next child is as many lines on as this one is long.
            const lines = child.raw.replace(/\n$/, '').split('\n')
            for (let n = lines.length; n > 0; n--) {
                cursor = strippedText.indexOf('\n', cursor) + 1 ||
                    strippedText.length
            }
            return start
        }
        cursor = at + child.raw.length
        return at
    })
}

function processBlockquote (
    block:any,
    blockStart:number,
    result:Token[],
    nested:boolean,
):void {
    const raw:string = block.raw
    const blockEnd = blockStart + raw.length
    const text:string = block.text ?? ''
    const lineMap = buildLineMap(raw, text, blockStart)

    const markers:Range[] = []
    const origLines = raw.split('\n')
    let origOffset = blockStart
    for (let i = 0; i < origLines.length; i++) {
        const line = origLines[i]
        const match = line.match(/^( {0,3})(>\s?)/)
        if (match) {
            const start = origOffset + match[1].length
            markers.push({ start, end:start + match[2].length })
        }
        origOffset += line.length + 1
    }

    const children = processContainer(
        block.tokens ?? [], { text, lineMap }, raw, blockStart, nested,
    )

    result.push({
        kind:'blockquote',
        markers,
        text:{ start:blockStart, end:blockEnd },
        children:children.map(child => cutFromComments(child, markers)),
    })
}

/**
 * A comment over a line break runs across the prefixes of its later
 * lines. Those are the blockquote's markers, so its own go around them.
 * `quoted` is in order.
 */
function cutFromComments (token:Token, quoted:Range[]):Token {
    if (token.kind === 'comment') {
        const markers = token.markers.flatMap(m => between(m, quoted))
        return { ...token, markers }
    }
    if (!token.children) return token
    return {
        ...token,
        children:token.children.map(c => cutFromComments(c, quoted)),
    }
}

/** The parts of `range` outside `holes`, which are in order. */
function between ({ start, end }:Range, holes:Range[]):Range[] {
    // A quote can hold many comments, so search for the first hole.
    let low = 0
    let high = holes.length
    while (low < high) {
        const middle = (low + high) >> 1
        if (holes[middle].end <= start) low = middle + 1
        else high = middle
    }

    const pieces:Range[] = []
    let from = start
    for (let i = low; i < holes.length && holes[i].start < end; i++) {
        if (holes[i].start > from) {
            pieces.push({ start:from, end:holes[i].start })
        }
        from = holes[i].end
    }
    if (from < end) pieces.push({ start:from, end })
    return pieces
}

function processList (
    block:any,
    blockStart:number,
    result:Token[],
    value:string,
    nested:boolean,
):void {
    const items:any[] = block.items ?? []
    let itemOffset = blockStart

    for (const item of items) {
        const itemStart = value.indexOf(
            item.raw, itemOffset,
        )
        if (itemStart === -1) continue

        processListItem(
            item, itemStart, block.ordered ?? false, result, nested,
        )

        itemOffset = itemStart + item.raw.length
    }
}

function processListItem (
    item:any,
    itemStart:number,
    ordered:boolean,
    result:Token[],
    nested:boolean,
):void {
    const raw:string = item.raw
    const strippedText:string = item.text ?? ''
    const itemEnd = itemStart + raw.length

    const lineMap = buildLineMap(
        raw, strippedText, itemStart,
    )

    const firstLine = raw.split('\n')[0]
    const markerMatch = ordered ?
        firstLine.match(/^(\d+[.)]\s)/) :
        firstLine.match(/^([-*+]\s)/)
    // A marker never runs past its line: an item can be a bare `-`.
    const markerLen = markerMatch ?
        markerMatch[1].length :
        Math.min(2, firstLine.length)

    const markers:Range[] = [
        { start:itemStart, end:itemStart + markerLen },
    ]

    const isTask = item.task === true
    const kind:TokenKind = isTask ?
        'task-list-item' :
        'list-item'

    for (const child of item.tokens ?? []) {
        if (child.type !== 'checkbox') continue
        const checkboxRaw:string = child.raw
        const cbStart = raw.indexOf(checkboxRaw, markerLen)
        if (cbStart !== -1) {
            const origCbStart = itemStart + cbStart
            markers.push({
                start:origCbStart,
                end:origCbStart + checkboxRaw.length,
            })
        }
    }

    const children = processContainer(
        item.tokens ?? [], { text:strippedText, lineMap }, raw, itemStart,
        nested,
    )

    const token:Token = {
        kind,
        markers,
        text:{ start:itemStart, end:itemEnd },
        ordered,
        children,
    }

    if (isTask) {
        token.checked = item.checked ?? false
    }

    result.push(token)
}

interface MarkedInlineToken {
    type:string;
    raw:string;
    text?:string;
    href?:string;
    tokens?:MarkedInlineToken[];
}

// Inline tokens of `marked` that always give a token here, whose text
// can hold more of them. An image's alt text is plain.
const HOLDS_INLINE = new Set(['em', 'strong', 'del', 'link'])

/**
 * The tokens of a run of inline text. Only the outermost ones, unless
 * `nested` is set: the ones inside each are then its `children`.
 */
function processInline (
    tokens:MarkedInlineToken[],
    baseOffset:number,
    result:Token[],
    value:string,
    nested:boolean,
):void {
    let offset = baseOffset

    for (const tk of tokens) {
        const start = value.indexOf(tk.raw, offset)
        if (start === -1) continue
        const end = start + tk.raw.length

        switch (tk.type) {
            case 'em': {
                result.push({
                    kind:'emphasis',
                    markers:[
                        { start, end:start + 1 },
                        { start:end - 1, end },
                    ],
                    text:{
                        start:start + 1,
                        end:end - 1,
                    },
                })
                break
            }

            case 'strong': {
                const isUnderline = tk.raw.startsWith('__')
                const kind:TokenKind = isUnderline ?
                    'underline-bold' :
                    'strong'
                result.push({
                    kind,
                    markers:[
                        { start, end:start + 2 },
                        { start:end - 2, end },
                    ],
                    text:{
                        start:start + 2,
                        end:end - 2,
                    },
                })
                break
            }

            case 'del': {
                const w = delMarkerWidth(tk.raw)
                result.push({
                    kind:'strikethrough',
                    markers:[
                        { start, end:start + w },
                        { start:end - w, end },
                    ],
                    text:{
                        start:start + w,
                        end:end - w,
                    },
                })
                break
            }

            case 'codespan': {
                // Not where the text starts: `marked` drops a padding
                // space or line break, which is no part of a marker.
                const backtickLen = /^`*/.exec(tk.raw)![0].length
                const openEnd = start + backtickLen
                const closeStart = end - backtickLen
                result.push({
                    kind:'inline-code',
                    markers:[
                        { start, end:openEnd },
                        { start:closeStart, end },
                    ],
                    text:{
                        start:openEnd,
                        end:closeStart,
                    },
                })
                break
            }

            case 'link': {
                const raw = tk.raw
                if (raw.startsWith('<') && raw.endsWith('>')) {
                    result.push({
                        kind:'autolink',
                        markers:[
                            { start, end:start + 1 },
                            { start:end - 1, end },
                        ],
                        text:{
                            start:start + 1,
                            end:end - 1,
                        },
                        url:tk.href,
                    })
                } else if (raw.startsWith('[') && !raw.includes('](')) {
                    // A reference link (`[x]`, `[x][]`, `[x][y]`): the
                    // closing bracket of its text and the label after
                    // it are one marker.
                    const close = altEnd(raw, 1)
                    const textEnd = close === -1 ? end - 1 : start + close
                    result.push({
                        kind:'link',
                        markers:[
                            { start, end:start + 1 },
                            { start:textEnd, end },
                        ],
                        text:{ start:start + 1, end:textEnd },
                        url:tk.href,
                    })
                } else if (raw.startsWith('[')) {
                    const bracketClose =
                        raw.indexOf('](')
                    const textEnd =
                        start + bracketClose
                    const urlStart = textEnd + 2
                    result.push({
                        kind:'link',
                        markers:[
                            { start, end:start + 1 },
                            {
                                start:textEnd,
                                end:urlStart,
                            },
                            { start:end - 1, end },
                        ],
                        text:{
                            start:start + 1,
                            end:textEnd,
                        },
                        url:tk.href,
                    })
                } else {
                    result.push({
                        kind:'autolink',
                        markers:[],
                        text:{ start, end },
                        url:tk.href,
                    })
                }
                break
            }

            case 'image': {
                const image = imageToken(tk.raw, tk.href, i => start + i)
                if (image) result.push(image)
                break
            }

            case 'html': {
                const comment = commentToken(tk.raw, i => start + i)
                if (comment) result.push(comment)
                break
            }

            default:
                break
        }

        const holder = nested && HOLDS_INLINE.has(tk.type) ?
            result.at(-1) :
            undefined
        // An autolink's text is its URL.
        if (holder && holder.kind !== 'autolink') {
            if (holder.kind === 'link') {
                const close = start + linkTextEnd(tk.raw, tk.text ?? '')
                holder.text = { start:start + 1, end:close }
                holder.markers = [holder.markers[0], { start:close, end }]
            }
            holder.children = []
            processInline(
                tk.tokens ?? [], holder.text.start, holder.children,
                value.slice(0, end), nested,
            )
        }

        offset = end
    }
}

/**
 * The token of an HTML comment, block or inline: one marker from `<!--`
 * through `-->`, or to the end of `raw` (less trailing newlines) when
 * the comment is unclosed. A blockquote later splits the marker around
 * its prefixes. A block's `raw` can go on after `-->` to the
 * end of the line; that text is not part of the token. `at` maps an
 * offset in `raw` to one in the value. Other HTML has no token.
 */
function commentToken (
    raw:string,
    at:(offset:number) => number,
):Token|null {
    const open = /^ {0,3}<!--/.exec(raw)
    if (!open) return null
    const from = open[0].length - 4
    // `<!-->` and `<!--->` are whole comments.
    const close = raw.indexOf('-->', from + 2)
    const to = close === -1 ?
        raw.replace(/\n+$/, '').length :
        close + 3
    return {
        kind:'comment',
        markers:[{ start:at(from), end:at(to) }],
        text:{ start:at(from), end:at(from) },
    }
}

/**
 * The token of an inline image, `![alt](destination)`. Its markers are
 * `![`, `](`, the destination (the URL and any title) and `)`, and its
 * text is the alt text. `at` maps an offset in `raw` to one in the
 * value. A reference image (`![alt][ref]`) has no token.
 */
function imageToken (
    raw:string,
    href:string|undefined,
    at:(offset:number) => number,
):Token|null {
    if (!raw.startsWith('![') || !raw.endsWith(')')) return null
    const close = altEnd(raw)
    // A reference image can end in `)` too, inside its label.
    if (close === -1 || raw[close + 1] !== '(') return null
    const last = raw.length - 1
    const markers:Range[] = [
        { start:at(0), end:at(2) },
        { start:at(close), end:at(close + 2) },
    ]
    if (close + 2 < last) {
        markers.push({ start:at(close + 2), end:at(last) })
    }
    markers.push({ start:at(last), end:at(raw.length) })
    return {
        kind:'image',
        markers,
        text:{ start:at(2), end:at(close) },
        url:href,
    }
}

/**
 * The index of the `]` that closes the alt text in an image's `raw`, or
 * -1. The alt text can hold `](`: brackets in it pair up, and escaped
 * ones and those in a code span do not count. `from` is where the text
 * starts: 2 after `![`, 1 after a link's `[`.
 */
function altEnd (raw:string, from = 2):number {
    // An escape, a code span, or a bracket.
    const piece = /\\[\s\S]|(`+)(?!`)[\s\S]*?(?<!`)\1(?!`)|[[\]]/g
    piece.lastIndex = from
    let depth = 0
    let match:RegExpExecArray|null

    while ((match = piece.exec(raw))) {
        if (match[0] === '[') {
            depth++
        } else if (match[0] === ']') {
            if (depth === 0) return match.index
            depth--
        }
    }
    return -1
}

/**
 * The index of the `]` that closes the text of a link in its `raw`.
 * `marked` gives that text with the backslash before a bracket left out,
 * though not in code. So this follows the text through `raw`.
 */
function linkTextEnd (raw:string, text:string):number {
    let at = 1
    for (let i = 0; i < text.length; i++) {
        if (raw[at] !== text[i]) at++
        at++
    }
    return at
}

/**
 * GFM strikethrough takes one or two tildes on each side (`~a~` or
 * `~~a~~`), so the marker width comes from the token's raw text.
 */
function delMarkerWidth (raw:string):number {
    return raw.startsWith('~~') ? 2 : 1
}
