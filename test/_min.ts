import { test } from '@substrate-system/tapzero'
import {
    renderPreview,
    renderSegments,
    rerenderSegments,
    useHighlighter
} from '../src/live-preview.js'
import { tokenizeBlocks } from '../src/tokenizer.js'

function textOf (html:string):string {
    const div = (
        typeof document !== 'undefined' ?
            document.createElement('div') :
            null
    )
    if (!div) {
        return html
            .replace(/<[^>]+>/g, '')
            .replace(/&amp;/g, '&')
            .replace(/&lt;/g, '<')
            .replace(/&gt;/g, '>')
            .replace(/&quot;/g, '"')
    }
    div.innerHTML = html
    return div.textContent ?? ''
}

// -- Checklist item 3: formatting preserves complete value --

// -- Differential: incremental against full --

/** mulberry32: a seeded generator of numbers in [0, 1). */
function seeded (seed:number):() => number {
    let state = seed
    return () => {
        state = (state + 0x6d2b79f5) | 0
        let t = Math.imul(state ^ (state >>> 15), 1 | state)
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
}

const FRAGMENTS = [
    'www.a.com', '[a](/u)', '#', '#', '#', '#[a](/u)\n=', '#x\n---', '\n=\n', '#**b**\n-\n',
    'word', 'two words', ' ', ' ', '\n', '\n', '\n\n', '\n\n', '\n\n\n',
    '# ', '## head', '\n---\n', '\n===\n', '---', '***', '*', '**', '_',
    '~~', '`', '[', ']', '(', ')', '[a](/u)', '<http://a.b>',
    '- ', '- item', '\n- item', '1. ', '\n2. next', '\n\n- loose',
    '- [ ] ', '- [x] done', '  ', '    ', '\t', '> ', '> > ', '\n> quote',
    'lazy\nline', '```', '```\n', '```js\n', '\n```\n', '~~~\n',
    '| a | b |\n| - | - |\n| 1 | 2 |', '|', '<div>', '<!--', '-->',
    '<pre>', '</pre>', ' ', '&amp;', '\\',
]
// Rare on their own: each one forces a full lex, or misaligns markup.
const DEFINITIONS = [
    '[a]: /url\n', '\n\n[two words]: <x>\n', '[a]', '<a href=x>', '</a>',
]
const NEWLINES = ['\r\n', '\r']

// Whole blocks, so that many values stay clear of the full-lex cases
const BLOCKS = [
    '#[a](/u)\n=', '#x *e*\ny\n---',
    'para *em*', 'two\nlines **b**', '# head `c`', 'title\n===',
    '- a\n- b', '- a\n\n- loose', '1. one\n2. two', '- [x] done',
    '> quote\nlazy', '> > nested', '```js\nx < y\n```', '```\nbare\n```',
    '| a | b |\n| - | - |\n| 1 | 2 |', '    indented', '---',
    '<http://a.b> [a](/u)', 'a\u00a0b ~~del~~', '\u00a0', 'www.a.com',
    '<a href=x> y',
]
const SEPARATORS = ['\n\n', '\n\n', '\n\n', '\n', '\n\n\n']

function pick<T> (random:() => number, list:T[]):T {
    return list[Math.floor(random() * list.length)]
}

function fragments (random:() => number, count:number):string {
    let value = ''
    for (let i = 0; i < count; i++) {
        const roll = random()
        const list = roll < 0.01 ? DEFINITIONS :
            roll < 0.015 ? NEWLINES :
                FRAGMENTS
        value += pick(random, list)
    }
    return value
}

/** A value to start editing from. */
function generate (random:() => number):string {
    const count = Math.floor(random() * 40)
    if (random() < 0.3) return fragments(random, count)
    let value = ''
    for (let i = 0; i < count / 3; i++) {
        value += pick(random, BLOCKS) + pick(random, SEPARATORS)
    }
    return value
}

/** An insert, delete or replacement, often at the edge of a segment. */
function edit (
    random:() => number,
    value:string,
    segments:Array<{ start:number }>,
):string {
    let at = Math.floor(random() * (value.length + 1))
    if (segments.length && random() < 0.6) {
        const nudge = Math.floor(random() * 5) - 2
        at = pick(random, segments).start + nudge
        at = Math.max(0, Math.min(at, value.length))
    }
    const kind = random()
    const removed = kind < 0.4 ? 0 :
        1 + Math.floor(random() * (random() < 0.9 ? 4 : 40))
    const inserted = kind >= 0.4 && kind < 0.65 ? '' :
        fragments(random, random() < 0.85 ? 1 : 8)
    return value.slice(0, at) + inserted + value.slice(at + removed)
}

/**
 * Edit generated values over and over, each render built on the last
 * incremental one, and return the first edit that differs from a full
 * render.
 */
function differential (
    seed:number,
    values:number,
    edits:number,
):[string, string]|null {
    const random = seeded(seed)
    for (let i = 0; i < values; i++) {
        let value = generate(random)
        let segments = renderSegments(value)
        for (let j = 0; j < edits; j++) {
            const next = edit(random, value, segments)
            const actual = rerenderSegments(value, segments, next)
            const expected = renderSegments(next)
            const joined = actual.map(s => s.html).join('')
            if (
                JSON.stringify(actual) !== JSON.stringify(expected) ||
                joined !== renderPreview(next)
            ) return [value, next]
            value = next
            segments = actual
        }
    }
    return null
}



import * as orig from './_orig/live-preview.js'

type M = Pick<typeof orig, 'renderSegments'|'rerenderSegments'>
function ok (m:M, a:string, b:string):boolean {
    return JSON.stringify(m.rerenderSegments(a, m.renderSegments(a), b)) ===
        JSON.stringify(m.renderSegments(b))
}

const now = { renderSegments, rerenderSegments }
const start = Date.now()
let total = 0
let both = 0
let fixed = 0
let regressed = 0
for (let seed = 200; Date.now() - start < 240000; seed++) {
    const random = seeded(seed)
    let value = generate(random)
    for (let j = 0; j < 25; j++) {
        try {
            const next = edit(random, value, renderSegments(value))
            const n = ok(now, value, next)
            const o = ok(orig, value, next)
            total++
            if (!n && !o) both++
            if (n && !o) fixed++
            if (!n && o && regressed++ < 5) {
                console.log('REGRESSED', JSON.stringify([value, next]))
            }
            value = next
        } catch { value = generate(random) }
    }
}
console.log({ total, both, fixed, regressed })
