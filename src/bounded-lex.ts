import { Lexer, Tokenizer } from 'marked'

/**
 * How deep containers (lists and quotes, counted together) or emphasis
 * and strikethrough can nest. `marked` recurses once per level and
 * overflows the stack on a few thousand (ADR-027).
 */
export const MAX_NESTING = 100

/**
 * `Lexer.lex()` with marked's quadratic rules bounded. A rule, or part of
 * one, is skipped only where it cannot match, so the tokens are marked's.
 * Nesting past `MAX_NESTING` is left unread.
 */
export function lex (source:string):ReturnType<typeof Lexer.lex> {
    const tokenizer = new BoundedTokenizer(
        source.includes('@'),
        // A setext underline line, in any container, ends like this.
        // marked trims the end of a list item, no-break spaces included.
        /[=-][^\S\n]*$/m.test(source)
    )
    return Lexer.lex(source, { gfm:true, tokenizer })
}

/**
 * A container past the cap: one token of no known type, which takes the
 * rest of the container it is in and has no tokens of its own.
 */
function tooDeep (src:string, rule:RegExp):any {
    return rule.test(src) ?
        { type:'too-deep', raw:src, text:src } :
        undefined
}

/** The delimiter runs of one character in an inline source. */
interface Runs {
    starts:number[];
    /** Closer lengths minus opener lengths, summed before each run. */
    before:number[];
    /** The highest such sum just after any closer from this run on. */
    best:number[];
}

/** The email lookahead in marked's inline text rule. */
const EMAIL_AHEAD = "(?=[a-zA-Z0-9.!#$%&'*+\\/=?_`{\\|}~-]+@)"

const SPACE = /\s/u
const PUNCTUATION = /[\p{P}\p{S}]/u

/**
 * A run counts as a closer wherever marked might take it for one, and
 * as an opener only where marked certainly does.
 */
function delimiterRuns (masked:string, char:'*'|'_'):Runs {
    const pattern = char === '*' ? /\*+/g : /_+/g
    const starts:number[] = []
    const before:number[] = []
    const best:number[] = []
    let sum = 0

    for (let run = pattern.exec(masked); run; run = pattern.exec(masked)) {
        const length = run[0].length
        const prev = masked[run.index - 1] ?? '\n'
        const code = masked.codePointAt(run.index + length)
        const next = code === undefined ? '\n' : String.fromCodePoint(code)
        const nextIsWord = !SPACE.test(next) && !PUNCTUATION.test(next)
        const closes = !SPACE.test(prev) &&
            (!PUNCTUATION.test(prev) || prev === '~' || !nextIsWord)
        const opens = nextIsWord && (SPACE.test(prev) ||
            (PUNCTUATION.test(prev) && prev !== '~'))

        starts.push(run.index)
        before.push(sum)
        sum += closes ? length : opens ? -length : 0
        best.push(closes ? sum : -Infinity)
    }

    for (let i = best.length - 2; i >= 0; i--) {
        best[i] = Math.max(best[i], best[i + 1])
    }

    return { starts, before, best }
}

/**
 * Whether the closers from `from` on could ever outnumber the openers
 * met on the way there.
 */
function canClose (runs:Runs, from:number):boolean {
    let low = 0
    let high = runs.starts.length
    while (low < high) {
        const middle = (low + high) >> 1
        if (runs.starts[middle] < from) low = middle + 1
        else high = middle
    }

    // Zero, not one: marked can pass over a single opener that sits
    // inside a run of the other delimiter, as in `__a * b__`.
    return low < runs.starts.length && runs.best[low] >= runs.before[low]
}

class BoundedTokenizer extends Tokenizer {
    private runs = { '*':new Map<string, Runs>(), _:new Map<string, Runs>() }
    private underline = { text:'', fromEnd:0 }
    private textBounded = false
    // Block and inline lexing do not overlap, so each has its own count
    private containers = 0
    private spans = 0

    /**
     * Both are asked of the whole source, once: the strings marked passes
     * on only ever drop characters from it.
     */
    constructor (private hasAt:boolean, private hasUnderline:boolean) {
        super()
    }

    blockquote (src:string) {
        if (this.containers >= MAX_NESTING) {
            return tooDeep(src, this.rules.block.blockquote)
        }
        this.containers++
        try {
            return super.blockquote(src)
        } finally {
            this.containers--
        }
    }

    list (src:string) {
        if (this.containers >= MAX_NESTING) {
            return tooDeep(src, this.rules.block.list)
        }
        this.containers++
        try {
            return super.list(src)
        } finally {
            this.containers--
        }
    }

    del (src:string, maskedSrc:string, prevChar = '') {
        if (this.spans >= MAX_NESTING) return undefined
        this.spans++
        try {
            return super.del(src, maskedSrc, prevChar)
        } finally {
            this.spans--
        }
    }

    /**
     * The text rule reads to the end of a run with no spaces to look for
     * an `@`, from every token in the run.
     */
    inlineText (src:string) {
        if (!this.hasAt && !this.textBounded) {
            const { text } = this.rules.inline
            // If marked rewrites the rule, nothing is replaced.
            const source = text.source.split(EMAIL_AHEAD).join('(?!)')
            this.rules = {
                ...this.rules,
                inline:{
                    ...this.rules.inline,
                    text:new RegExp(source, text.flags)
                }
            }
            this.textBounded = true
        }

        return super.inlineText(src)
    }

    /**
     * marked scans from each opener to the last possible closer, which
     * is quadratic when the openers in between use up every closer.
     */
    emStrong (src:string, maskedSrc:string, prevChar = '') {
        const char = src[0]
        if (char === '*' || char === '_') {
            let runs = this.runs[char].get(maskedSrc)
            if (!runs) {
                runs = delimiterRuns(maskedSrc, char)
                this.runs[char].set(maskedSrc, runs)
            }

            // Runs are whole, so this skips the opener's own.
            const after = maskedSrc.length - src.length + 1
            if (!canClose(runs, after)) return undefined
        }

        if (this.spans >= MAX_NESTING) return undefined
        this.spans++
        try {
            return super.emStrong(src, maskedSrc, prevChar)
        } finally {
            this.spans--
        }
    }

    /**
     * In a tight list item marked tries a setext heading at every line,
     * and each try reads to the end of the paragraph. It cannot match
     * without an underline line.
     */
    lheading (src:string) {
        // At the top level marked takes a paragraph whole. Checking the
        // text there would itself read the rest of the value per block.
        if (this.lexer.state.top) return super.lheading(src)
        if (!this.underlineAhead(src)) return undefined

        return super.lheading(src)
    }

    /**
     * In a list item marked takes one text line per pass and adds it to
     * the token of the line before, which reads that token's whole text
     * (`endsWith` on a string built by `+=`). So a run of lines that can
     * only be text is taken at once.
     */
    text (src:string) {
        const token = super.text(src)
        if (!token || this.lexer.state.top) return token
        // A setext heading can start on any line above its underline.
        if (this.underlineAhead(src)) return token

        const end = this.textLinesEnd(src, token.raw.length)
        if (end > token.raw.length) {
            // What marked's own merge of each line would add.
            const lines = src.slice(token.raw.length, end)
            token.raw += lines
            token.text += lines
            const queued = this.lexer.inlineQueue.at(-1)
            if (queued) queued.src = token.text
        }

        return token
    }

    /** Whether a setext underline line comes later in `src`. */
    private underlineAhead (src:string):boolean {
        if (!this.hasUnderline) return false

        // Successive lines pass successive suffixes of the same text.
        // `===` on a slice is far quicker than `endsWith` in V8.
        if (this.underline.text.slice(-src.length) !== src) {
            const pattern = /\n {0,3}(?:=+|-+)[ \t]*(?=\n|$)/g
            let fromEnd = 0
            while (pattern.exec(src)) {
                fromEnd = src.length - pattern.lastIndex + 1
            }
            this.underline = { text:src, fromEnd }
        }

        const { fromEnd } = this.underline
        return fromEnd !== 0 && src.length >= fromEnd
    }

    /**
     * Where the text lines that follow offset `from` (a line end) stop:
     * each one is a line no block rule of marked's can start on, which
     * marked's text rule would take alone. Every rule but `text` returns
     * nothing where its pattern does not match, so the patterns decide.
     */
    private textLinesEnd (src:string, from:number):number {
        const { block, other } = this.rules
        const starts = [
            block.newline, block.code, block.fences, block.heading,
            block.hr, block.blockquote, block.list, block.html, block.def,
            block.table,
        ]
        let end = from

        while (src[end] === '\n' && end + 1 < src.length) {
            const rest = src.slice(end + 1)
            if (starts.some(rule => rule.test(rest))) break
            const newline = src.indexOf('\n', end + 1)
            const lineEnd = newline < 0 ? src.length : newline
            // marked's text rule takes indented lines with the line above
            // them, and strips their indent.
            if (other.textIndentedContinuation.test(src.slice(lineEnd))) {
                break
            }
            end = lineEnd
        }

        return end
    }
}
