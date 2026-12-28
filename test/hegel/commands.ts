/**
 * Hegel properties for the element's selection API and commands: the
 * selection setters, `setRangeText`, the formatting shortcuts, list
 * continuation on Enter, and `document.execCommand` routing.
 *
 * Browser suite. Every case builds its own hosts (unique ids) and twins
 * and removes them in `finally`, because Hegel reruns the body while it
 * shrinks and a thrown case must not leak into the next.
 *
 * Selection is document-global, so each case focuses the host under test
 * before it reads or writes a selection.
 */
import * as gs from '@hegeldev/hegel/generators'
import type * as hegel from '@hegeldev/hegel'
import 'microtags/render-support'
import '../../src/index.js'
import { tokenize, tokenizeNested, type Token } from '../../src/tokenizer.js'
import { propertyAsync, assert, assertEqual } from './_property.js'
import { line as mdLine, inlineText } from './_generators.js'
import { listsOf, itemPrefix, countItems } from './_lists.js'

type MdArea = HTMLElement&{
    value:string;
    selectionStart:number;
    selectionEnd:number;
    setSelectionRange(start:number, end:number):void;
    select():void;
    setRangeText(...args:unknown[]):void;
    activeFormats():string[];
}

interface Sel {
    start:number;
    end:number;
}

// Taken before any host wraps `execCommand` (the wrapper is installed on
// the first setup, and this module's import of src/index.js defines the
// element but creates no host).
const nativeExec = Document.prototype.execCommand

let counter = 0

function uid (prefix:string):string {
    counter++
    return `hegel-cmd-${prefix}-${counter}`
}

/** A connected host with a unique id. Setup runs on connect. */
function makeHost (parent:Node = document.body):MdArea {
    const el = document.createElement('markdown-area') as MdArea
    el.id = uid('host')
    parent.appendChild(el)
    if (typeof el.setSelectionRange !== 'function') {
        throw new Error('host was not set up on connect')
    }
    return el
}

function makeTwin ():HTMLTextAreaElement {
    const tw = document.createElement('textarea')
    tw.id = uid('twin')
    document.body.appendChild(tw)
    return tw
}

/** Wait one task, so a queued `selectionchange` is seen. */
function task ():Promise<void> {
    return new Promise(resolve => setTimeout(resolve, 0))
}

function selOf (el:{
    selectionStart:number|null;
    selectionEnd:number|null;
}):Sel {
    return { start:el.selectionStart ?? -1, end:el.selectionEnd ?? -1 }
}

/** Dispatch a cancelable keydown; returns whether it was prevented. */
function press (
    el:HTMLElement,
    key:string,
    mods:{ ctrlKey?:boolean; metaKey?:boolean; shiftKey?:boolean } = {}
):boolean {
    const ev = new KeyboardEvent('keydown', {
        key,
        ...mods,
        bubbles:true,
        cancelable:true,
    })
    el.dispatchEvent(ev)
    return ev.defaultPrevented
}

/** Count `input` events that reach the host's listeners. */
function countInputs (el:HTMLElement):{ n:number; stop():void } {
    const counter = {
        n:0,
        stop () { el.removeEventListener('input', onInput) },
    }
    function onInput () { counter.n++ }
    el.addEventListener('input', onInput)
    return counter
}

function sortedPair (a:number, b:number):[number, number] {
    return a <= b ? [a, b] : [b, a]
}

// ---------------------------------------------------------------------
// selection-range-clamping-parity
// ---------------------------------------------------------------------

/**
 * Offsets a page can pass: in and out of range integers, fractions,
 * NaN, the infinities and values past 2^32 (which a textarea wraps).
 */
function offsetGen (len:number):gs.PrintableGenerator<number> {
    return gs.oneOf(
        gs.integers({ minValue:-5, maxValue:len + 5 }),
        gs.floats({ minValue:-5, maxValue:len + 5 }),
        gs.sampledFrom([
            NaN, Infinity, -Infinity, -0, 2 ** 32, 2 ** 32 + 1,
            -(2 ** 32) + 1, Number.MAX_SAFE_INTEGER,
        ])
    )
}

/**
 * README: offsets "are clamped to the value length"; the clamp comment
 * in src/index.ts: NaN is 0 as Web IDL converts it, out of range is
 * clamped (not wrapped). In range, an offset is a textarea's offset, so
 * a fraction truncates as Web IDL `unsigned long` does.
 */
function clampModel (x:number, len:number):number {
    if (Number.isNaN(x)) return 0
    if (x < 0) return 0
    if (x > len) return len
    return Math.trunc(x)
}

type SelOp =
    | { op:'setSelectionRange'; a:number; b:number }
    | { op:'selectionStart'; a:number }
    | { op:'selectionEnd'; a:number }
    | { op:'select' }

function selOpGen (len:number):gs.PrintableGenerator<SelOp> {
    const off = offsetGen(len)
    return gs.oneOf<SelOp>(
        gs.tuples(off, off).map(([a, b]) => ({
            op:'setSelectionRange' as const, a, b,
        })),
        off.map(a => ({ op:'selectionStart' as const, a })),
        off.map(a => ({ op:'selectionEnd' as const, a })),
        gs.just({ op:'select' as const })
    )
}

/** Values with newlines, surrogate pairs and a final newline. */
const selectionValue = gs.oneOf(
    gs.text({ maxSize:30 }),
    gs.text({ alphabet:'ab \n*#-é\u{1F600}', maxSize:30 }),
    gs.arrays(mdLine, { maxSize:5 }).map(ls => ls.join('\n'))
)

propertyAsync(
    'selection-range-clamping-parity: selection setters clamp like the ' +
        'model and agree with a textarea',
    async tc => {
        const raw = tc.draw(selectionValue, 'value')
        const el = makeHost()
        const tw = makeTwin()
        try {
            el.value = raw
            const text = el.value
            const len = text.length
            tw.value = text
            assertEqual(tw.value, text, 'twin holds the same text')

            const ops = tc.draw(gs.arrays(selOpGen(len), {
                minSize:1, maxSize:5,
            }), 'ops')

            // The twin runs each op with the model's converted offsets.
            // A reversed setSelectionRange is swapped (README), which a
            // textarea does not do, so the twin gets the sorted pair.
            const twinReads:Sel[] = []
            let model:Sel = { start:0, end:0 }
            const modelReads:Sel[] = []
            tw.setSelectionRange(0, 0)
            for (const o of ops) {
                if (o.op === 'setSelectionRange') {
                    const [s, e] = sortedPair(
                        clampModel(o.a, len), clampModel(o.b, len)
                    )
                    tw.setSelectionRange(s, e)
                    model = { start:s, end:e }
                } else if (o.op === 'selectionStart') {
                    const s = clampModel(o.a, len)
                    tw.selectionStart = s
                    model = { start:s, end:Math.max(s, model.end) }
                } else if (o.op === 'selectionEnd') {
                    const e = clampModel(o.a, len)
                    tw.selectionEnd = e
                    model = { start:Math.min(model.start, e), end:e }
                } else {
                    tw.select()
                    model = { start:0, end:len }
                }
                twinReads.push(selOf(tw))
                modelReads.push(model)
            }

            el.focus()
            el.setSelectionRange(0, 0)
            const reads:Sel[] = []
            for (const o of ops) {
                if (o.op === 'setSelectionRange') {
                    el.setSelectionRange(o.a, o.b)
                } else if (o.op === 'selectionStart') {
                    el.selectionStart = o.a
                } else if (o.op === 'selectionEnd') {
                    el.selectionEnd = o.a
                } else {
                    el.select()
                }
                reads.push(selOf(el))
            }
            tc.note(`text=${JSON.stringify(text)}`)
            assertEqual(twinReads, modelReads,
                'textarea twin agrees with the clamp model')
            assertEqual(reads, modelReads,
                'element selection readback after each op')
        } finally {
            el.remove()
            tw.remove()
        }
    },
    { weight:0.5 }
)

// ---------------------------------------------------------------------
// set-range-text-textarea-parity
// ---------------------------------------------------------------------

const MODES = ['select', 'start', 'end', 'preserve'] as const

/** Replacement text: markup, newlines of every kind, NUL, surrogates. */
const replacementGen = gs.oneOf(
    gs.text({ maxSize:10 }),
    gs.arrays(gs.sampledFrom([
        'a', 'b', ' ', '\n', '\r', '\r\n', '\0', '*', '**', '#', '- ',
        '> ', '```', '\u{1F600}', '\ud800', '<b>', '&amp;', ' ',
        '[x]: u', '](', '`',
    ]), { maxSize:6 }).map(p => p.join(''))
)

const rangeTextValue = gs.oneOf(
    gs.text({ maxSize:20 }),
    gs.arrays(mdLine, { maxSize:4 }).map(ls => ls.join('\n'))
)

type RangeCall =
    | { arity:1 }
    | { arity:3; start:number; end:number }
    | { arity:4; start:number; end:number; mode:string }

function rangeCallGen (len:number):gs.PrintableGenerator<RangeCall> {
    const off = gs.oneOf(
        gs.integers({ minValue:0, maxValue:len }),
        offsetGen(len)
    )
    return gs.oneOf<RangeCall>(
        gs.just({ arity:1 as const }),
        gs.tuples(off, off).map(([start, end]) => ({
            arity:3 as const, start, end,
        })),
        gs.tuples(off, off, gs.sampledFrom([...MODES]))
            .map(([start, end, mode]) => ({
                arity:4 as const, start, end, mode,
            }))
    )
}

function callRangeText (
    target:{ setRangeText(...args:any[]):void },
    repl:string,
    call:RangeCall
):string|null {
    try {
        if (call.arity === 1) {
            target.setRangeText(repl)
        } else if (call.arity === 3) {
            target.setRangeText(repl, call.start, call.end)
        } else {
            target.setRangeText(repl, call.start, call.end, call.mode)
        }
        return null
    } catch (err) {
        return err instanceof Error ? err.name : String(err)
    }
}

/**
 * One setRangeText call on the element and on a textarea that hold the
 * same text and selection. `focusAway` moves focus to another control
 * between the selection and the call.
 */
async function rangeTextCase (
    tc:hegel.TestCase,
    callGen:(len:number) => gs.PrintableGenerator<RangeCall>,
    focusAway:boolean
):Promise<void> {
    const raw = tc.draw(rangeTextValue, 'value')
    const el = makeHost()
    const tw = makeTwin()
    const decoy = focusAway ? makeTwin() : null
    try {
        el.value = raw
        const text = el.value
        tw.value = text
        const len = text.length
        const [a, b] = sortedPair(
            tc.draw(gs.integers({ minValue:0, maxValue:len }), 'selA'),
            tc.draw(gs.integers({ minValue:0, maxValue:len }), 'selB')
        )
        const repl = tc.draw(replacementGen, 'replacement')
        const call = tc.draw(callGen(len), 'call')

        tw.setSelectionRange(a, b)
        el.focus()
        el.setSelectionRange(a, b)
        await task()
        if (decoy) {
            decoy.focus()
            await task()
        }

        const twErr = callRangeText(tw, repl, call)
        const elErr = callRangeText(el, repl, call)
        tc.note(`text=${JSON.stringify(text)}`)
        assertEqual(elErr, twErr, 'exception thrown')
        assertEqual(el.value, tw.value, 'value')
        assertEqual(selOf(el), selOf(tw), 'selection')
    } finally {
        el.remove()
        tw.remove()
        decoy?.remove()
    }
}

propertyAsync(
    'set-range-text-textarea-parity: value, selection and errors match ' +
        'a textarea in all four modes',
    tc => rangeTextCase(tc, rangeCallGen, false),
    { weight:0.5 }
)

// With focus on another control the host's selection is its own, as a
// textarea's is: a call without offsets replaces it, `preserve` keeps it.
propertyAsync(
    'set-range-text-textarea-parity (selection held elsewhere): ' +
        'value and selection match a textarea while another control ' +
        'has focus',
    tc => rangeTextCase(tc, rangeCallGen, true),
    { weight:0.2 }
)

type BadCall = { kind:'two-args' }|{ kind:'mode'; mode:string }

/**
 * Reject direction. A textarea's `setRangeText` throws a TypeError for an
 * arity it has no overload for (two arguments) and for a `selectMode`
 * outside the `SelectionMode` enum. README: "like `<textarea>`",
 * `selectMode` is one of four strings.
 */
async function rejectCase (
    tc:hegel.TestCase,
    badGen:gs.PrintableGenerator<BadCall>
):Promise<void> {
    const raw = tc.draw(rangeTextValue, 'value')
    const el = makeHost()
    const tw = makeTwin()
    try {
        el.value = raw
        const text = el.value
        tw.value = text
        const len = text.length
        const repl = tc.draw(replacementGen, 'replacement')
        const start = tc.draw(
            gs.integers({ minValue:0, maxValue:len }), 'start'
        )
        const end = tc.draw(
            gs.integers({ minValue:start, maxValue:len }), 'end'
        )
        const bad = tc.draw(badGen, 'invalid')
        el.focus()
        el.setSelectionRange(0, 0)
        tw.setSelectionRange(0, 0)
        const run = (t:{ setRangeText(...args:any[]):void }) => {
            try {
                if (bad.kind === 'two-args') {
                    t.setRangeText(repl, start)
                } else {
                    t.setRangeText(repl, start, end, bad.mode)
                }
                return null
            } catch (err) {
                return err instanceof Error ? err.name : String(err)
            }
        }
        const twErr = run(tw)
        const elErr = run(el)
        assert(twErr !== null, 'the textarea rejects the call')
        assertEqual(elErr, twErr, 'exception thrown')
        assertEqual(el.value, text, 'value unchanged after a rejection')
    } finally {
        el.remove()
        tw.remove()
    }
}

propertyAsync(
    'set-range-text-textarea-parity (two arguments): a start without ' +
        'an end is rejected as a textarea rejects it',
    tc => rejectCase(tc, gs.just<BadCall>({ kind:'two-args' })),
    { weight:0.1 }
)

propertyAsync(
    'set-range-text-textarea-parity (invalid selectMode): a mode ' +
        'outside the four is rejected as a textarea rejects it',
    tc => rejectCase(tc, gs.text({ maxSize:8 })
        .filter(m => !(MODES as readonly string[]).includes(m))
        .map(mode => ({ kind:'mode', mode }) as BadCall)),
    { weight:0.1 }
)

// ---------------------------------------------------------------------
// formatting-shortcut-toggle-involution
// ---------------------------------------------------------------------

const FORMAT_KEYS = [
    { key:'b', marker:'**', command:'bold' },
    { key:'B', marker:'**', command:'bold' },
    { key:'i', marker:'*', command:'italic' },
    { key:'I', marker:'*', command:'italic' },
    { key:'u', marker:'__', command:'underline' },
    { key:'U', marker:'__', command:'underline' },
] as const
type FormatKey = typeof FORMAT_KEYS[number]

interface Formatted {
    value:string;
    start:number;
    end:number;
}

/**
 * README: with nothing selected and the caret in a run, a shortcut steps
 * out past the closing marker when only spaces are before it, and else
 * takes the markers off. Neither changes the text or needs room, and the
 * command is then off.
 */
function checkCaretInRun (
    el:MdArea, { command, marker }:FormatKey, before:Formatted
):void {
    const after = stateOf(el)
    const { value, start } = before
    assertEqual(after.start, after.end, 'a caret stays a caret')
    assert(!el.activeFormats().includes(command), 'the format is off')
    assertEqual(bareText(after.value), bareText(value), 'the text')
    const spacesAndMarker = /^[^\S\n]*(?:[*_]+)/
    if (after.value === value) {
        assert(after.start > start &&
            spacesAndMarker.test(value.slice(start, after.start)),
        'a step out passes the closing marker')
        return
    }
    assertEqual(
        bareText(after.value.slice(0, after.start)),
        bareText(value.slice(0, start)),
        'the place of the caret in the text')
    if (after.value.length === value.length) {
        assert(spacesAndMarker.test(value.slice(start)),
            'spaces move out only at the end of a run')
        return
    }
    assert(after.value.length <= value.length - 2 * marker.length,
        'the run loses both its markers')
}

/** A value without the characters that inline markers are made of. */
function bareText (value:string):string {
    return value.replace(/[*_`~]/g, '')
}

function selectedText ({ value, start, end }:Formatted):string {
    return bareText(value.slice(start, end)).trim()
}

/**
 * README: a shortcut takes its format off the selected text where all of
 * it has the format, and else puts it on. `listed` is whether
 * `activeFormats()` had the command before the press. The text and what
 * is selected of it stay the same. After a removal the command is not
 * listed. Putting it on lists it, over several blocks too, but for two
 * cases: a selection with no text, which does not change, and one that no
 * run can hold where it is (in code, inside a word). That one gets plain
 * markers, and loses them again if it has them.
 *
 * At a bare caret outside a run, a press makes the format pending, and the
 * next one, with `pending`, drops it.
 */
async function checkToggle (
    el:MdArea,
    fk:FormatKey,
    before:Formatted,
    listed:boolean,
    pending:boolean,
    max:number|null,
):Promise<void> {
    const after = stateOf(el)
    const { value, start, end } = before
    if (start === end && listed && !pending) {
        checkCaretInRun(el, fk, before)
        return
    }
    if (start === end) {
        // It needs no room, so `maxlength` does not matter.
        assertEqual(after, before, 'a press at a caret changes no text')
        assertEqual(el.activeFormats().includes(fk.command), !pending,
            'the format is pending, or no longer')
        return
    }
    if (after.value === value) {
        assertEqual(after, before, 'the selection of a refused press')
        if (max === null) {
            assert(!listed, 'a format that is there comes off')
            return
        }
        // Without the limit, the press gives a longer value, or nothing.
        el.removeAttribute('maxlength')
        press(el, fk.key, { ctrlKey:true })
        const free = el.value
        if (free !== value) {
            assert(free.length > Math.max(max, value.length),
                'only a press over maxlength is refused')
            press(el, 'z', { ctrlKey:true })
        }
        el.setAttribute('maxlength', String(max))
        assertEqual(stateOf(el), before, 'undo of the free press')
        return
    }
    if (max !== null) {
        assert(after.value.length <= Math.max(max, value.length),
            'the value stays within maxlength')
    }
    assertEqual(bareText(after.value), bareText(value), 'the text')
    assertEqual(selectedText(after), selectedText(before),
        'the selected text')
    const lists = el.activeFormats().includes(fk.command)
    if (listed) {
        assert(!lists, 'the format is off')
    } else if (!lists) {
        const m = fk.marker
        const hasMarkers = (state:Formatted) => {
            return state.value.slice(0, state.start).endsWith(m) &&
                state.value.slice(state.end).startsWith(m)
        }
        const without = {
            value:value.slice(0, start - m.length) +
                value.slice(start, end) + value.slice(end + m.length),
            start:start - m.length,
            end:end - m.length,
        }
        const isOff = hasMarkers(before) && after.value === without.value
        if (isOff) {
            assertEqual(after, without, 'plain markers come off')
        } else {
            assert(hasMarkers(after), 'plain markers where no run can be')
        }
    }
}

function stateOf (el:MdArea):Formatted {
    return { value:el.value, start:el.selectionStart, end:el.selectionEnd }
}

const formatValue = gs.oneOf(
    gs.text({ alphabet:'ab*_ \nX', maxSize:16 }),
    gs.text({ maxSize:12 }),
    gs.arrays(mdLine, { maxSize:3 }).map(ls => ls.join('\n'))
)

const modGen = gs.sampledFrom([
    { ctrlKey:true },
    { metaKey:true },
])

/** Whether a selection touches two runs of a kind that are side by side. */
function holdsSeveralRuns (
    { value, start, end }:Formatted, kind:string
):boolean {
    const runs = (tokens:Token[]):Token[] => tokens.flatMap(token => {
        return token.kind === kind ? [token] : runs(token.children ?? [])
    })
    return runs(tokenizeNested(value)).filter(({ markers }) => {
        return markers[0].start < end && start < markers.at(-1)!.end
    }).length > 1
}

/**
 * Two presses of one shortcut, each checked against the toggle rule, then
 * one undo per press that changed the value. Where the first press only
 * put a run around the selection, the second one restores the start (the
 * involution).
 */
async function toggleCase (tc:hegel.TestCase):Promise<void> {
    const raw = tc.draw(formatValue, 'value')
    const el = makeHost()
    const inputs = countInputs(el)
    try {
        el.value = raw
        const v0 = el.value
        const len = v0.length
        const [s, e] = sortedPair(
            tc.draw(gs.integers({ minValue:0, maxValue:len }), 'selA'),
            tc.draw(gs.integers({ minValue:0, maxValue:len }), 'selB')
        )
        const fk = tc.draw(gs.sampledFrom([...FORMAT_KEYS]), 'key')
        const mods = tc.draw(modGen, 'mods')
        const max = tc.draw(gs.optional(
            gs.integers({ minValue:0, maxValue:len + 6 })
        ), 'maxlength')
        if (max !== null) el.setAttribute('maxlength', String(max))

        el.focus()
        el.setSelectionRange(s, e)
        await task()
        assertEqual(stateOf(el), { value:v0, start:s, end:e }, 'start state')

        const states = [stateOf(el)]
        // The state before each press that changed the value. A step out
        // of a run moves the caret alone, and is no history step.
        const undone:Formatted[] = []
        const listed:boolean[] = []
        let pending = false
        for (const nth of ['first', 'second']) {
            const before = stateOf(el)
            listed.push(el.activeFormats().includes(fk.command))
            const n = inputs.n
            press(el, fk.key, mods)
            const after = stateOf(el)
            tc.note(`${nth} press: ${JSON.stringify(after)}`)
            assertEqual(inputs.n - n, after.value === before.value ? 0 : 1,
                `input events after the ${nth} press`)
            await checkToggle(
                el, fk, before, listed.at(-1)!, pending, max)
            pending = s === e && !listed.at(-1)
            if (after.value !== before.value) {
                states.push(after)
                undone.push(before)
            }
            await task()
        }

        const [, wrapped] = states
        const m = fk.marker
        // Not where the selection had a marker of another run at its edge:
        // the new run does not hold that one, so it is not selected.
        // Nor where markers in the text pair up with the new ones: `a* *b`
        // gives the two runs `*a* *b*`, and each of them comes off.
        const isPlainRun = s !== e && !listed[0] && listed[1] &&
            !holdsSeveralRuns(wrapped, KIND_OF[m]) &&
            wrapped.value === v0.slice(0, s) + m + v0.slice(s, e) + m +
                v0.slice(e) &&
            wrapped.start === s + m.length && wrapped.end === e + m.length
        if (isPlainRun) {
            assertEqual(states[2], states[0], 'second press restores')
        }

        // Each press that changed the value is one history step: undo
        // walks back through them to the start, selection included.
        for (const before of undone.reverse()) {
            await task()
            press(el, 'z', mods)
            assertEqual(stateOf(el), before,
                'undo returns to the state before the press')
        }
    } finally {
        inputs.stop()
        el.remove()
    }
}

propertyAsync(
    'formatting-shortcut-toggle-involution: a wrap is undone by the ' +
        'same shortcut and by one undo',
    tc => toggleCase(tc),
    { weight:0.3 }
)

/** Words with a space between them, some of them in runs, two deep. */
const runWord = gs.sampledFrom(['a', 'bb', 'c d', 'eé'])
const runPart = gs.oneOf(
    runWord,
    gs.tuples(
        gs.sampledFrom(['**', '*', '__', '~~', '`']), runWord
    ).map(([m, word]) => m + word + m),
    gs.tuples(
        gs.sampledFrom([
            ['**', '*'], ['*', '**'], ['__', '*'], ['**', '__'],
        ] as const),
        runWord, runWord, runWord,
    ).map(([[outer, inner], a, b, c]) => {
        return `${outer}${a} ${inner}${b}${inner} ${c}${outer}`
    }),
    gs.just('[a b](u)'),
)

propertyAsync(
    'formatting-shortcut-toggle-involution (whole words of one block): ' +
        'each press shows the opposite state',
    async tc => {
        const prefix = tc.draw(
            gs.sampledFrom(['', '- ', '> ', '# ']), 'prefix')
        const parts = tc.draw(
            gs.arrays(runPart, { minSize:1, maxSize:4 }), 'parts')
        const fk = tc.draw(gs.sampledFrom([...FORMAT_KEYS]), 'key')
        const el = makeHost()
        try {
            el.value = prefix + parts.join(' ')
            const v0 = el.value
            // From the start of one word to the end of the same or a
            // later one, without the markers around them, and not in a URL
            const words = [...v0.matchAll(/[a-zé]+(?!\))/g)]
                .map(match => [match.index, match.index + match[0].length])
            const [from, to] = sortedPair(
                tc.draw(gs.integers({
                    minValue:0, maxValue:words.length - 1,
                }), 'from'),
                tc.draw(gs.integers({
                    minValue:0, maxValue:words.length - 1,
                }), 'to'),
            )
            el.focus()
            el.setSelectionRange(words[from][0], words[to][1])
            await task()
            // Inside code a shortcut writes plain text.
            const formats = el.activeFormats()
            const listed = formats.includes(fk.command)
            if (formats.includes('code') && !listed) return

            let was = listed
            for (const nth of ['first', 'second']) {
                const before = stateOf(el)
                press(el, fk.key, { ctrlKey:true })
                const after = stateOf(el)
                tc.note(`${nth} press: ${JSON.stringify(after)}`)
                assertEqual(bareText(after.value), bareText(v0), 'the text')
                assertEqual(selectedText(after), selectedText(before),
                    'the selected text')
                const is = el.activeFormats().includes(fk.command)
                assert(is !== was, `the ${nth} press toggles the command`)
                was = is
                await task()
            }
        } finally {
            el.remove()
        }
    },
    { weight:0.3 }
)

/**
 * Boundary sub-case reported apart from the main property (catalog
 * synthesis note): unwrapping is a shrinking edit, and README says only
 * that "user input beyond the limit is cut off"; a value set by script
 * over `maxlength` is kept. A shrinking edit is not input beyond the
 * limit, so it is expected to apply.
 */
propertyAsync(
    'formatting-shortcut-toggle-involution (unwrap over maxlength): an ' +
        'unwrap shrinks the value even when it is over the limit',
    async tc => {
        const fk = tc.draw(gs.sampledFrom([...FORMAT_KEYS]), 'key')
        // A run: no whitespace inside its markers, and none of them
        // inside a word.
        const inner = tc.draw(gs.tuples(
            gs.text({ alphabet:'abc', minSize:1, maxSize:4 }),
            gs.sampledFrom(['', ' b', '  b', '\nb', ' b\nc'])
        ).map(parts => parts.join('')), 'inner')
        const pre = tc.draw(gs.sampledFrom(['', ' ', 'x ', 'xy  ']), 'pre')
        const post = tc.draw(gs.sampledFrom(['', ' ', ' x', '  yx']), 'post')
        const el = makeHost()
        try {
            const m = fk.marker
            el.value = pre + m + inner + m + post
            const v0 = el.value
            const s = v0.indexOf(m) + m.length
            const e = s + inner.length
            const max = tc.draw(gs.integers({
                minValue:0, maxValue:v0.length - 1,
            }), 'maxlength')
            el.setAttribute('maxlength', String(max))
            el.focus()
            el.setSelectionRange(s, e)
            await task()
            press(el, fk.key, { ctrlKey:true })
            assertEqual(stateOf(el), {
                value:pre + inner + post,
                start:s - m.length,
                end:e - m.length,
            }, 'unwrapped')
        } finally {
            el.remove()
        }
    },
    { weight:0.1 }
)

// ---------------------------------------------------------------------
// format-shortcut-yields-recognized-token
// ---------------------------------------------------------------------

const KIND_OF:Record<string, Token['kind']> = {
    '**':'strong',
    '*':'emphasis',
    __:'underline-bold',
}

function findToken (
    tokens:Token[], kind:string, start:number, end:number
):boolean {
    return tokens.some(tk => (
        tk.kind === kind && tk.text.start === start &&
            tk.text.end === end
    ) || (tk.children ? findToken(tk.children, kind, start, end) : false))
}

/**
 * Words CommonMark can emphasize: a letter or digit at both ends, no
 * marker characters, on one line.
 */
const emphWord = gs.fromRegex(
    '[A-Za-z0-9éü]([A-Za-z0-9é .,]{0,6}[A-Za-z0-9])?',
    { fullmatch:true }
)

const CONTEXTS = [
    '', '- ', '* ', '+ ', '1. ', '2) ', '# ', '## ', '> ', '- [ ] ',
    '- [x] ', 'text ', '| a | ', '  - ', '> - ', '> 1. ', '- > ',
]

const SUFFIXES = [
    '', ' tail', '.', ' ', '  ', '!', ')', ',', ' and more',
]
const AFTERS = ['', '\nmore', '\n\n- y', '\n\npara']
/** Text after the word and the lines after its line. */
const ENDS = SUFFIXES.flatMap(s => AFTERS.map(a => [s, a] as const))

const tokenDocGen = (
    contexts:string[],
    ends:(readonly [string, string])[]
) => gs.record({
    before:gs.sampledFrom([
        '', '', 'para\n', 'para\n\n', '- x\n', '1. x\n', '# h\n\n',
        '> q\n', '- [ ] t\n',
    ]),
    context:gs.sampledFrom(contexts),
    word:emphWord,
    end:gs.sampledFrom(ends),
}).map(({ end, ...rest }) => ({ ...rest, suffix:end[0], after:end[1] }))

async function tokenCase (
    tc:hegel.TestCase,
    contexts:string[],
):Promise<void> {
    const doc = tc.draw(tokenDocGen(contexts, ENDS), 'doc')
    const fk = tc.draw(gs.sampledFrom([...FORMAT_KEYS]), 'key')
    const el = makeHost()
    try {
        const value = doc.before + doc.context + doc.word +
            doc.suffix + doc.after
        el.value = value
        assertEqual(el.value, value, 'value set as given')
        const s = doc.before.length + doc.context.length
        const e = s + doc.word.length
        el.focus()
        el.setSelectionRange(s, e)
        await task()
        press(el, fk.key, { ctrlKey:true })
        const after = stateOf(el)
        const m = fk.marker
        assertEqual(after.value,
            value.slice(0, s) + m + doc.word + m + value.slice(e),
            'wrapped')
        const kind = KIND_OF[m]
        const tokens = tokenize(after.value)
        tc.note(`tokens=${JSON.stringify(tokens)}`)
        assert(findToken(tokens, kind, after.start, after.end),
            `a ${kind} token over [${after.start}, ${after.end}) ` +
                `in ${JSON.stringify(after.value)}`)
    } finally {
        el.remove()
    }
}

propertyAsync(
    'format-shortcut-yields-recognized-token: a wrap gives a token of ' +
        'its kind over the new selection',
    tc => tokenCase(tc, CONTEXTS),
    { weight:0.3 }
)

// ---------------------------------------------------------------------
// list-enter-continuation-matches-marked
// ---------------------------------------------------------------------

const LIST_PREFIX = [
    '- ', '* ', '+ ', '1. ', '2) ', '10. ', '9. ', '- [ ] ', '- [x] ',
    '* [X] ', '  - ', '    - ', '   1. ', '> - ', '- > ', '1234567890. ',
    '\t- ', '-\t', '1.',
] as const

const CONTEXT_LINE = [
    'para', '', '<div>', '```', '~~~', '    code', '---', '===', '> quote',
    '* * *', '- - -', '# h', 'text',
] as const

const listLine = gs.oneOf(
    gs.tuples(gs.sampledFrom([...LIST_PREFIX]), inlineText)
        .map(([p, t]) => p + t),
    gs.sampledFrom([...LIST_PREFIX]),
    gs.sampledFrom([...CONTEXT_LINE]),
    mdLine
)

const listDoc = gs.arrays(listLine, { minSize:1, maxSize:6 })
    .map(ls => ls.join('\n'))

/** The line of `value` that holds offset `at`, and where it starts. */
function lineAt (value:string, at:number):{ start:number; text:string } {
    const start = value.lastIndexOf('\n', at - 1) + 1
    const nl = value.indexOf('\n', start)
    return { start, text:value.slice(start, nl === -1 ? value.length : nl) }
}

propertyAsync(
    'list-enter-continuation-matches-marked: Enter continues a list ' +
        'only where marked sees an item, and adds exactly one item',
    async tc => {
        const raw = tc.draw(listDoc, 'value')
        const el = makeHost()
        try {
            el.value = raw
            const old = el.value
            const len = old.length
            const caret = tc.draw(
                gs.integers({ minValue:0, maxValue:len }), 'caret'
            )
            const collapsed = tc.draw(gs.weightedBooleans(0.8), 'collapsed')
            const [start, end] = collapsed ?
                [caret, caret] :
                sortedPair(caret, tc.draw(
                    gs.integers({ minValue:0, maxValue:len }), 'selEnd'
                ))
            el.focus()
            el.setSelectionRange(start, end)
            await task()
            const sel = selOf(el)
            assertEqual(sel, { start, end }, 'selection set')

            const handled = press(el, 'Enter')
            const now = el.value
            tc.note(`old=${JSON.stringify(old)}`)
            tc.note(`new=${JSON.stringify(now)}`)
            if (!handled) {
                // A dispatched keydown has no default action of its own.
                assertEqual(now, old, 'value after an Enter left alone')
                return
            }
            // README: a handled Enter continues the list or, on an empty
            // item, ends it. Either way the value changes.
            assert(now !== old, 'a handled Enter changes the value')
            const head = old.slice(0, start)
            const tail = old.slice(end)
            const line = lineAt(old, start)
            const exited = now === old.slice(0, line.start) + tail
            const continued = !exited &&
                now.startsWith(head + '\n') &&
                now.endsWith(tail) &&
                now.length >= head.length + 1 + tail.length
            assert(exited || continued, 'a handled Enter either inserts ' +
                'a newline and a marker at the selection or removes the ' +
                'empty item\'s marker')

            const oldLists = listsOf(old)
            const newLists = listsOf(now)

            // Soundness: the caret line was a marked list item.
            const oldLine = line.text.trim()
            const item = oldLists.flat()
                .find(it => it.firstLine === oldLine)
            assert(item, `caret line ${JSON.stringify(oldLine)} is a ` +
                'marked list item')
            const prefix = itemPrefix(item)

            if (exited) {
                // README: "on an empty item, end the list". The item
                // has no text after its marker, and it is gone.
                assert(prefix &&
                    item.firstLine.slice(prefix.length).trim() === '',
                `the item ${JSON.stringify(item.firstLine)} that Enter ` +
                    'ended is empty')
                assertEqual(countItems(newLists) - countItems(oldLists), -1,
                    'marked list_item count after ending a list rises by')
                return
            }

            const marker = now.slice(head.length + 1,
                now.length - tail.length)

            // Structure: exactly one item more.
            assertEqual(countItems(newLists) - countItems(oldLists), 1,
                'marked list_item count rises by')

            // The text before the caret and the new line (marker + text
            // after the selection) are neighbouring items of one list.
            const aLine = head.slice(line.start).trimStart()
            const restEnd = tail.indexOf('\n')
            const bLine = (marker +
                (restEnd === -1 ? tail : tail.slice(0, restEnd)))
                .trimStart()
            const pair = newLists.some(list => list.some((it, i) =>
                it.firstLine === aLine.trim() &&
                    list[i + 1]?.firstLine === bLine.trim()))
            assert(pair, `new item ${JSON.stringify(bLine)} follows ` +
                `${JSON.stringify(aLine)} in one marked list`)

            // Marker: with the caret in the item's text (past its marker),
            // the new marker is the item's own, numbers plus one, a task
            // box unchecked.
            if (prefix && aLine.length >= prefix.length) {
                assertEqual(marker.trimStart(), prefix.next,
                    'inserted marker')
            }
        } finally {
            el.remove()
        }
    },
    { weight:0.5 }
)

/**
 * Carets where README says Enter continues a list: in the text of a
 * `marked` list item that has text, past its marker, on a line no other
 * line repeats (so the line is that item's first line), and not on a
 * fence opener (README: nothing happens inside a fenced code block).
 */
function continuationCarets (
    value:string
):{ at:number; indent:string; next:string }[] {
    const items = listsOf(value).flat()
    const lines = value.split('\n')
    const out:{ at:number; indent:string; next:string }[] = []
    let offset = 0
    for (const text of lines) {
        const trimmed = text.trim()
        const unique = lines.filter(l => l.trim() === trimmed).length === 1
        const item = unique ?
            items.find(it => it.firstLine === trimmed) :
            undefined
        const prefix = item ? itemPrefix(item) : null
        if (item && prefix) {
            const body = item.firstLine.slice(prefix.length)
            if (body.trim() !== '' && !/^\s*(```|~~~)/.test(body)) {
                const indent = text.slice(0, text.length -
                    text.trimStart().length)
                const from = offset + indent.length + prefix.length
                for (let at = from; at <= offset + text.length; at++) {
                    out.push({ at, indent, next:prefix.next })
                }
            }
        }
        offset += text.length + 1
    }
    return out
}

async function completenessCase (tc:hegel.TestCase):Promise<void> {
    const raw = tc.draw(listDoc, 'value')
    const el = makeHost()
    try {
        el.value = raw
        const old = el.value
        const carets = continuationCarets(old)
        tc.assume(carets.length > 0)
        const c = carets[tc.draw(gs.integers({
            minValue:0, maxValue:carets.length - 1,
        }), 'caretIndex')]
        tc.note(`old=${JSON.stringify(old)} caret=${c.at}`)
        const expected = old.slice(0, c.at) + '\n' + c.indent + c.next +
            old.slice(c.at)
        // The continuation must add an item, as the soundness property
        // above requires. With the caret just after the marker the new
        // item is empty, and after a paragraph an empty item reads as a
        // setext underline (`para\n- \n- x`), so no edit satisfies both.
        tc.assume(countItems(listsOf(expected)) ===
            countItems(listsOf(old)) + 1)
        el.focus()
        el.setSelectionRange(c.at, c.at)
        await task()
        assertEqual(selOf(el), { start:c.at, end:c.at }, 'selection set')
        const handled = press(el, 'Enter')
        // README: continue the list with the item's marker (number
        // plus one, a task unchecked), keeping the indentation.
        assertEqual({ handled, value:el.value }, {
            handled:true,
            value:expected,
        }, 'Enter in a list item')
    } finally {
        el.remove()
    }
}

propertyAsync(
    'list-enter-continuation-matches-marked (completeness): Enter in ' +
        'the text of a marked list item continues the list',
    tc => completenessCase(tc),
    { weight:0.3 }
)

// ---------------------------------------------------------------------
// script-edit-routing-by-active-element
// ---------------------------------------------------------------------

interface HostRig {
    el:MdArea;
    form:HTMLFormElement;
    shadowHost:HTMLElement|null;
    name:string;
}

function makeRig (inShadow:boolean):HostRig {
    const form = document.createElement('form')
    form.id = uid('form')
    document.body.appendChild(form)
    let parent:Node = form
    let shadowHost:HTMLElement|null = null
    if (inShadow) {
        // A form-associated element in a shadow root is not in the light
        // form, so FormData is read from a form inside the shadow root.
        shadowHost = document.createElement('div')
        shadowHost.id = uid('shadow')
        form.appendChild(shadowHost)
        const root = shadowHost.attachShadow({ mode:'open' })
        const innerForm = document.createElement('form')
        root.appendChild(innerForm)
        parent = innerForm
    }
    const name = uid('field')
    const el = document.createElement('markdown-area') as MdArea
    el.id = uid('host')
    el.setAttribute('name', name)
    parent.appendChild(el)
    return { el, form, shadowHost, name }
}

function formValue (rig:HostRig):unknown {
    const f = rig.el.closest('form')
    return f ? new FormData(f).get(rig.name) : null
}

const scriptText = gs.oneOf(
    gs.text({ maxSize:12 }),
    gs.arrays(gs.sampledFrom([
        'a', 'b', ' ', '\n', '\n\n', '- ', '**', '# ', '```', '\u{1F600}',
        '> ', '\t', '\r', '\r\n', '\0', '\u00a0',
    ]), { minSize:1, maxSize:8 }).map(p => p.join(''))
)

const routingValue = gs.oneOf(
    gs.text({ alphabet:'ab \n*-#', maxSize:16 }),
    gs.arrays(mdLine, { maxSize:3 }).map(ls => ls.join('\n'))
)

/** One host may sit in a shadow root. */
async function routingCase (tc:hegel.TestCase):Promise<void> {
    const n = tc.draw(gs.integers({ minValue:2, maxValue:3 }), 'hosts')
    const shadowIndex = tc.draw(
        gs.integers({ minValue:-1, maxValue:n - 1 }), 'shadowAt')
    const rigs:HostRig[] = []
    const tw = makeTwin()
    try {
        for (let i = 0; i < n; i++) rigs.push(makeRig(i === shadowIndex))
        for (const [i, r] of rigs.entries()) {
            r.el.value = tc.draw(routingValue, `value${i}`)
        }
        const ai = tc.draw(gs.integers({ minValue:0, maxValue:n - 1 }),
            'active')
        const a = rigs[ai].el
        const reinsert = tc.draw(gs.sampledFrom(
            ['none', 'same-tick', 'after-teardown'] as const
        ), 'reinsert')
        if (reinsert !== 'none') {
            const parent = a.parentNode!
            a.remove()
            if (reinsert === 'after-teardown') await task()
            parent.appendChild(a)
        }

        const before = a.value
        const len = before.length
        const [s, e] = sortedPair(
            tc.draw(gs.integers({ minValue:0, maxValue:len }), 'selA'),
            tc.draw(gs.integers({ minValue:0, maxValue:len }), 'selB')
        )
        const command = tc.draw(gs.sampledFrom(
            ['insertText', 'delete'] as const
        ), 'command')
        const text = command === 'insertText' ?
            tc.draw(scriptText, 'text') :
            undefined
        // The twin: the same command on a focused textarea.
        tw.value = before
        assertEqual(tw.value, before, 'twin holds the same text')
        tw.focus()
        tw.setSelectionRange(s, e)
        const twInputs = countInputs(tw)
        nativeExec.call(document, command, false, text)
        twInputs.stop()
        const expected = {
            value:tw.value,
            start:tw.selectionStart,
            end:tw.selectionEnd
        }

        const others = rigs.filter((_, i) => i !== ai).map(r => ({
            rig:r,
            value:r.el.value,
            form:formValue(r),
            inputs:countInputs(r.el),
        }))
        a.focus()
        a.setSelectionRange(s, e)
        await task()
        assertEqual(selOf(a), { start:s, end:e }, 'selection on A')
        const inputs = countInputs(a)
        document.execCommand(command, false, text)
        const got = stateOf(a)
        tc.note(`before=${JSON.stringify(before)}`)
        tc.note(`twin=${JSON.stringify(expected)}`)
        assertEqual(got, expected, 'A matches the textarea twin')
        // README: one `input` event per page edit. A textarea fires none
        // for a command that changes nothing (and, in Chromium, one per
        // line of a multi-line insert, so only whether it fired counts).
        assertEqual(inputs.n, twInputs.n > 0 ? 1 : 0, 'input events on A')
        assertEqual(formValue(rigs[ai]), got.value, 'A form value')
        for (const o of others) {
            assertEqual(o.rig.el.value, o.value, 'other host value')
            assertEqual(formValue(o.rig), o.form, 'other host form value')
            assertEqual(o.inputs.n, 0, 'other host input events')
            o.inputs.stop()
        }
        if (twInputs.n > 0) {
            // One edit is one undo step back to the old value and
            // selection (README "Programmatic changes").
            await task()
            press(a, 'z', { ctrlKey:true })
            // AGENTS.md "Undo history module": a push of the history's
            // current value is no step. Text put over the same text fires
            // `input` and leaves nothing to undo, so the host stays as
            // the edit left it.
            const restored = got.value === before ?
                got :
                { value:before, start:s, end:e }
            assertEqual(stateOf(a), restored, 'one undo restores')
        }
        inputs.stop()
    } finally {
        for (const r of rigs) {
            r.el.remove()
            r.form.remove()
        }
        tw.remove()
    }
}

propertyAsync(
    'script-edit-routing-by-active-element: execCommand edits only the ' +
        'focused host, once, like a textarea',
    tc => routingCase(tc),
    { weight:0.3 }
)
