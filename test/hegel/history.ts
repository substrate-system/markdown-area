/**
 * Hegel property suite for `UndoHistory` (src/history.ts). Pure Node, no
 * DOM. `Date.now` is stubbed and `UndoHistory.groupTimeout` is restored
 * after every case.
 */
import * as hegel from '@hegeldev/hegel'
import * as gs from '@hegeldev/hegel/generators'
import {
    UndoHistory,
    type HistoryEntry,
    type Selection
} from '../../src/history.js'
import { property, assert, assertEqual } from './_property.js'

type Kind = 'typing'|'other'

interface Clock { now:number }

/** Run `fn` with a stubbed clock and a restored groupTimeout. */
function withClock<T> (timeout:number, fn:(clock:Clock) => T):T {
    const realNow = Date.now
    const realTimeout = UndoHistory.groupTimeout
    const clock:Clock = { now:1_000_000 }
    Date.now = () => clock.now
    UndoHistory.groupTimeout = timeout
    try {
        return fn(clock)
    } finally {
        Date.now = realNow
        UndoHistory.groupTimeout = realTimeout
    }
}

// ---------------------------------------------------------------------
// Independent model, written from the README / AGENTS.md semantics.
// ---------------------------------------------------------------------

interface MEntry {
    value:string;
    selStart:number;
    selEnd:number;
    before?:Selection;
}

type View = { value:string, selStart:number, selEnd:number }

function view (e:{ value:string, selStart:number, selEnd:number }):View {
    return { value:e.value, selStart:e.selStart, selEnd:e.selEnd }
}

class Model {
    entries:MEntry[]
    cur = 0
    lastKind:Kind = 'other'
    lastTime = 0

    constructor (initial:HistoryEntry) {
        this.entries = [{ ...initial }]
    }

    top ():MEntry { return this.entries[this.cur] }

    /**
     * A new undo step. The entry left remembers where the edit began.
     * A push of the current value is no edit: it adds no step and
     * changes nothing, and this returns false.
     */
    commit (e:HistoryEntry, before?:Selection):boolean {
        if (e.value === this.top().value) return false
        this.top().before = before
        this.entries.length = this.cur + 1
        this.entries.push({ ...e })
        this.cur++
        return true
    }

    /** Typing merged into the open group: the top entry is replaced. */
    overwrite (e:HistoryEntry):void {
        this.entries[this.cur] = { ...e }
        this.entries.length = this.cur + 1
    }

    undo ():View|null {
        if (this.cur <= 0) return null
        this.cur--
        this.lastKind = 'other'
        const e = this.top()
        return {
            value:e.value,
            selStart:e.before ? e.before.start : e.selStart,
            selEnd:e.before ? e.before.end : e.selEnd,
        }
    }

    redo ():View|null {
        if (this.cur >= this.entries.length - 1) return null
        this.cur++
        this.lastKind = 'other'
        return view(this.top())
    }

    clear (e:HistoryEntry):void {
        this.entries = [{ ...e }]
        this.cur = 0
        this.lastKind = 'other'
        this.lastTime = 0
    }

    /** Values reachable by undoing to the bottom, newest first. */
    undoPath ():string[] {
        return this.entries.slice(0, this.cur + 1)
            .map(e => e.value).reverse()
    }
}

// ---------------------------------------------------------------------
// Generators
// ---------------------------------------------------------------------

const entryGen = gs.composite(tc => ({
    value:tc.draw(gs.text({ maxSize:12 }), 'value'),
    selStart:tc.draw(gs.integers({ minValue:-5, maxValue:30 }), 'selStart'),
    selEnd:tc.draw(gs.integers({ minValue:-5, maxValue:30 }), 'selEnd'),
}) as HistoryEntry)

const selectionGen = gs.composite(tc => ({
    start:tc.draw(gs.integers({ minValue:-5, maxValue:30 }), 'start'),
    end:tc.draw(gs.integers({ minValue:-5, maxValue:30 }), 'end'),
}) as Selection)

/** `UndoHistory.groupTimeout`, a config knob, drawn per case. */
const timeoutGen = gs.integers({ minValue:1, maxValue:600 })

/** Elapsed times on and around every edge of a `t` ms idle window. */
function dtGen (t:number):gs.PrintableGenerator<number> {
    return gs.oneOf(
        gs.just(0),
        gs.integers({ minValue:0, maxValue:Math.max(0, t - 1) }),
        gs.just(Math.max(0, t - 1)),
        gs.just(t),
        gs.just(t + 1),
        gs.integers({ minValue:t + 2, maxValue:Math.max(t + 2, 100_000) })
    )
}

/** Draw `before`, or undefined. */
function maybeBefore (tc:hegel.TestCase):Selection|undefined {
    return tc.draw(gs.booleans(), 'hasBefore') ?
        tc.draw(selectionGen, 'before') :
        undefined
}

type Op =
    {
        op:'push',
        entry:HistoryEntry,
        kind:Kind,
        before?:Selection,
        dt:number
    }|
    { op:'undo' }|
    { op:'redo' }|
    { op:'clear', entry:HistoryEntry }

/**
 * Mixed operations for a `t` ms idle window, with clock steps on and
 * around its edges.
 */
function opsGen (t:number):gs.PrintableGenerator<Op[]> {
    const op = gs.oneOf<Op>(
        gs.composite<Op>(tc => ({
            op:'push' as const,
            entry:tc.draw(entryGen, 'entry'),
            kind:tc.draw(
                gs.sampledFrom(['typing', 'other'] as Kind[]), 'kind'
            ),
            before:maybeBefore(tc),
            dt:tc.draw(dtGen(t), 'dt'),
        })),
        gs.just<Op>({ op:'undo' }),
        gs.just<Op>({ op:'undo' }),
        gs.just<Op>({ op:'redo' }),
        gs.composite<Op>(tc => ({
            op:'clear' as const,
            entry:tc.draw(entryGen, 'entry'),
        }))
    )
    return gs.arrays(op, { maxSize:25 })
}

function runOps (h:UndoHistory, clock:Clock, ops:Op[]):void {
    for (const o of ops) {
        if (o.op === 'push') {
            clock.now += o.dt
            h.push({ ...o.entry }, o.kind, o.before && { ...o.before })
        } else if (o.op === 'clear') {
            h.clear({ ...o.entry })
        } else if (o.op === 'undo') {
            h.undo()
        } else {
            h.redo()
        }
    }
}

/** current() then every undo() value down to the floor. Walks `h`. */
function undoValues (h:UndoHistory):string[] {
    const got:string[] = [h.current().value]
    for (let r = h.undo(); r; r = h.undo()) got.push(r.value)
    return got
}

// ---------------------------------------------------------------------
// history-model-agreement-stateful
// ---------------------------------------------------------------------

interface AgreeState {
    h:UndoHistory;
    model:Model;
    clock:Clock;
    timeout:number;
}

function expectView (
    actual:HistoryEntry|null,
    expected:View|null,
    what:string
):void {
    assertEqual(
        actual ? view(actual) : null,
        expected,
        what
    )
}

function pushBoth (
    tc:hegel.TestCase,
    s:AgreeState,
    kind:Kind
):void {
    const e = tc.draw(entryGen, 'entry')
    if (kind === 'typing') {
        // Past the idle window every time, so nothing groups and the
        // model needs no grouping rules (those have their own property).
        s.clock.now += s.timeout + tc.draw(
            gs.integers({ minValue:0, maxValue:1000 }), 'extraMs'
        )
    }
    const before = maybeBefore(tc)
    s.h.push({ ...e }, kind, before && { ...before })
    if (s.model.commit(e, before)) {
        s.model.lastKind = kind
        expectView(s.h.current(), view(e), 'current after push')
        assert(s.h.redo() === null, 'redo survived a push')
    } else {
        expectView(
            s.h.current(), view(s.model.top()), 'current after a no-op push'
        )
    }
}

const agreeMachine:hegel.stateful.StateMachine<AgreeState> = {
    rules:{
        pushOther:(tc, s) => pushBoth(tc, s, 'other'),
        pushTyping:(tc, s) => pushBoth(tc, s, 'typing'),
        undo:(_tc, s) => {
            expectView(s.h.undo(), s.model.undo(), 'undo()')
        },
        redo:(_tc, s) => {
            expectView(s.h.redo(), s.model.redo(), 'redo()')
        },
        clear:(tc, s) => {
            const e = tc.draw(entryGen, 'entry')
            s.h.clear({ ...e })
            s.model.clear(e)
            expectView(s.h.current(), view(e), 'current after clear')
            assert(s.h.undo() === null, 'undo after clear is not null')
            assert(s.h.redo() === null, 'redo after clear is not null')
        },
        undoRedoReplay:(tc, s) => {
            // k undos then k redos return to the starting entry, and a
            // failed undo past the bottom leaves the cursor intact.
            const k = tc.draw(
                gs.integers({ minValue:0, maxValue:60 }), 'k'
            )
            const start = view(s.h.current())
            const seen:View[] = []
            for (let i = 0; i < k; i++) {
                const got = s.h.undo()
                const want = s.model.undo()
                expectView(got, want, `undo ${i}`)
                if (!got) break
                seen.push(view(s.model.entries[s.model.cur]))
            }
            if (k > 0 && s.model.cur === 0) {
                assert(s.h.undo() === null, 'undo below the bottom')
            }
            for (let i = seen.length - 1; i >= 0; i--) {
                expectView(s.h.redo(), s.model.redo(), `redo ${i}`)
            }
            // Only valid when the walk ended where it started.
            if (seen.length > 0) {
                const back = s.model.entries[s.model.cur]
                assertEqual(
                    view(s.h.current()), view(back), 'current after replay'
                )
                assertEqual(
                    view(s.h.current()), start, 'replay returns to start'
                )
            }
        },
    },
    invariants:{
        currentAgrees:(_tc, s) => {
            expectView(
                s.h.current(), view(s.model.top()), 'current()'
            )
        },
    },
}

function agreementCase (tc:hegel.TestCase):void {
    const timeout = tc.draw(timeoutGen, 'groupTimeout')
    withClock(timeout, clock => {
        const initial = tc.draw(entryGen, 'initial')
        const state:AgreeState = {
            h:new UndoHistory({ ...initial }),
            model:new Model(initial),
            clock,
            timeout,
        }
        hegel.stateful.run(tc, agreeMachine, state)
        // Drain: undo count equals the model's, and terminates.
        const want = state.model.cur
        let n = 0
        while (state.h.undo()) {
            n++
            assert(n <= want + 1, 'undo did not terminate')
        }
        assertEqual(n, want, 'number of undo steps')
    })
}

property(
    'history-model-agreement-stateful: UndoHistory agrees with an ' +
    'array-and-cursor model after every rule',
    agreementCase
)

// ---------------------------------------------------------------------
// history-grouping-clock-window
// ---------------------------------------------------------------------

/** Inserted text with the number of user-perceived characters. */
const TYPED:[string, number][] = [
    ['a', 1], ['b', 1], ['1', 1], ['.', 1], ['-', 1], ['e', 1],
    ['é', 1], ['é', 1], ['\u{1F600}', 1],
    ['\u{1F468}‍\u{1F469}‍\u{1F467}', 1],
    [' ', 1], ['\n', 1], ['\t', 1],
    ['ab', 2], ['a b', 3], ['\u{1F600}\u{1F600}', 2], ['\n\n', 2],
    ['xyz', 3],
]

interface GroupState {
    h:UndoHistory;
    model:Model;
    clock:Clock;
    timeout:number;
    value:string;
    caret:Selection;
}

/** Elapsed times around every edge of the idle window. */
function drawDt (tc:hegel.TestCase, s:GroupState):number {
    const t = s.timeout
    const kinds = ['zero', 'inside', 'justInside', 'exact', 'justPast',
        'far', 'backward']
    const kind = tc.draw(gs.sampledFrom(kinds), 'dtKind')
    switch (kind) {
        case 'zero': return 0
        case 'inside': return tc.draw(
            gs.integers({ minValue:0, maxValue:Math.max(0, t - 1) }), 'dt'
        )
        case 'justInside': return Math.max(0, t - 1)
        case 'exact': return t
        case 'justPast': return t + 1
        case 'far': return tc.draw(
            gs.integers({ minValue:t + 2, maxValue:100_000 }), 'dt'
        )
        default: return -tc.draw(
            gs.integers({ minValue:1, maxValue:100_000 }), 'dt'
        )
    }
}

/** The model's decision, from README / AGENTS.md rules only. */
function modelTyping (
    s:GroupState,
    entry:HistoryEntry,
    before:Selection|undefined,
    insertedGraphemes:number,
    inserted:string
):void {
    const m = s.model
    const prev = m.top()
    // A push of the current value is no edit (see Model.commit).
    if (entry.value === prev.value) return
    const moved = before ?
        before.start !== prev.selStart || before.end !== prev.selEnd :
        false
    const at = before ?? { start:prev.selStart, end:prev.selEnd }
    const bulk = at.start !== at.end || insertedGraphemes > 1
    const elapsed = s.clock.now - m.lastTime
    const open = m.lastKind === 'typing' &&
        elapsed >= 0 && elapsed < s.timeout
    const boundary = /\s/.test(inserted)
    const now = s.clock.now
    if (bulk) {
        m.commit(entry, before)
        m.lastKind = 'other'
    } else if (open && !moved && !boundary && m.cur > 0) {
        m.overwrite(entry)
        m.lastKind = 'typing'
    } else {
        m.commit(entry, before)
        m.lastKind = 'typing'
    }
    m.lastTime = now
}

function syncUser (s:GroupState, got:HistoryEntry|null):void {
    if (!got) return
    s.value = got.value
    s.caret = { start:got.selStart, end:got.selEnd }
}

function typeEdit (
    tc:hegel.TestCase,
    s:GroupState,
    insert:string,
    graphemes:number
):void {
    const { start, end } = s.caret
    const entry:HistoryEntry = {
        value:s.value.slice(0, start) + insert + s.value.slice(end),
        selStart:start + insert.length,
        selEnd:start + insert.length,
    }
    s.clock.now += drawDt(tc, s)
    const prev = s.model.top()
    const omit = start === end && prev.selStart === start &&
        prev.selEnd === end &&
        tc.draw(gs.booleans(), 'omitBefore')
    const before = omit ? undefined : { start, end }
    s.h.push({ ...entry }, 'typing', before && { ...before })
    modelTyping(s, entry, before, graphemes, insert)
    s.value = entry.value
    s.caret = { start:entry.selStart, end:entry.selEnd }
}

const groupMachine:hegel.stateful.StateMachine<GroupState> = {
    rules:{
        type:(tc, s) => {
            const [text, g] = tc.draw(gs.sampledFrom(TYPED), 'text')
            typeEdit(tc, s, text, g)
        },
        backspace:(tc, s) => {
            // README "Undo": deletion is an undo step of its own, and
            // the element pushes it as 'other'.
            const { start, end } = s.caret
            tc.assume(start !== end || start > 0)
            s.clock.now += drawDt(tc, s)
            const from = start === end ? start - 1 : start
            const entry:HistoryEntry = {
                value:s.value.slice(0, from) + s.value.slice(end),
                selStart:from,
                selEnd:from,
            }
            const before = { start, end }
            s.h.push({ ...entry }, 'other', { ...before })
            if (s.model.commit(entry, before)) {
                s.model.lastKind = 'other'
                s.model.lastTime = s.clock.now
            }
            s.value = entry.value
            s.caret = { start:from, end:from }
        },
        moveCaret:(tc, s) => {
            const len = s.value.length
            const a = tc.draw(gs.integers({ minValue:0, maxValue:len }))
            const b = tc.draw(gs.integers({ minValue:0, maxValue:len }))
            s.caret = tc.draw(gs.booleans(), 'range') ?
                { start:Math.min(a, b), end:Math.max(a, b) } :
                { start:a, end:a }
        },
        other:(tc, s) => {
            const value = tc.draw(gs.text({ maxSize:10 }), 'value')
            s.clock.now += drawDt(tc, s)
            const a = tc.draw(
                gs.integers({ minValue:0, maxValue:value.length })
            )
            const b = tc.draw(
                gs.integers({ minValue:0, maxValue:value.length })
            )
            const entry:HistoryEntry = {
                value, selStart:Math.min(a, b), selEnd:Math.max(a, b),
            }
            const before = tc.draw(gs.booleans(), 'withBefore') ?
                { ...s.caret } :
                undefined
            s.h.push({ ...entry }, 'other', before && { ...before })
            if (s.model.commit(entry, before)) {
                s.model.lastKind = 'other'
                s.model.lastTime = s.clock.now
            }
            s.value = value
            s.caret = { start:entry.selStart, end:entry.selEnd }
        },
        undo:(_tc, s) => {
            const got = s.h.undo()
            expectView(got, s.model.undo(), 'undo()')
            syncUser(s, got)
        },
        redo:(_tc, s) => {
            const got = s.h.redo()
            expectView(got, s.model.redo(), 'redo()')
            syncUser(s, got)
        },
        endTypingGroup:(_tc, s) => {
            // README "Undo": "Reinserting the editor starts a new typing
            // group"; setup calls endTypingGroup() on reuse (AGENTS.md
            // "Setup teardown in microtags"). The next typed character
            // is a step of its own; the stack is unchanged.
            s.h.endTypingGroup()
            s.model.lastKind = 'other'
        },
    },
    invariants:{
        currentValue:(_tc, s) => {
            assertEqual(
                s.h.current().value, s.model.top().value, 'current value'
            )
        },
    },
}

function groupingProperty (tc:hegel.TestCase):void {
    const timeout = tc.draw(timeoutGen, 'groupTimeout')
    withClock(timeout, clock => {
        const value = tc.draw(gs.text({ maxSize:6 }), 'initialValue')
        const at = tc.draw(
            gs.integers({ minValue:0, maxValue:value.length }), 'at'
        )
        const initial = { value, selStart:at, selEnd:at }
        const s:GroupState = {
            h:new UndoHistory({ ...initial }),
            model:new Model(initial),
            clock,
            timeout,
            value,
            caret:{ start:at, end:at },
        }
        hegel.stateful.run(tc, groupMachine, s)
        // The undo path must match the model, step for step.
        const got:string[] = [s.h.current().value]
        for (let r = s.h.undo(); r; r = s.h.undo()) got.push(r.value)
        assertEqual(got, s.model.undoPath(), 'values along the undo path')
    })
}

property(
    'history-grouping-clock-window: typing groups iff the idle window, ' +
    'caret, boundary and grapheme rules say so (any clock)',
    groupingProperty
)

// ---------------------------------------------------------------------
// history-push-purity-noop-and-aliasing
// ---------------------------------------------------------------------

property(
    'history-push-purity-noop-and-aliasing: pushing the current value ' +
    'adds no undo step',
    tc => {
        const timeout = tc.draw(timeoutGen, 'groupTimeout')
        withClock(timeout, clock => {
            // Two histories with the same past; one then gets pushes of
            // its current value, with any kind, caret, `before` and clock
            // step. Its undo path must not change.
            const initial = tc.draw(entryGen, 'initial')
            const ops = tc.draw(opsGen(timeout), 'ops')
            const h = new UndoHistory({ ...initial })
            const twin = new UndoHistory({ ...initial })
            const t0 = clock.now
            runOps(h, clock, ops)
            clock.now = t0
            runOps(twin, clock, ops)
            const repeats = tc.draw(gs.arrays(
                gs.tuples(
                    gs.sampledFrom(['typing', 'other'] as Kind[]),
                    gs.integers({ minValue:-5, maxValue:30 }),
                    gs.integers({ minValue:-5, maxValue:30 }),
                    dtGen(timeout)
                ),
                { minSize:1, maxSize:4 }
            ), 'repeats')
            for (const [kind, a, b, dt] of repeats) {
                clock.now += dt
                h.push(
                    { value:h.current().value, selStart:a, selEnd:b },
                    kind,
                    maybeBefore(tc)
                )
            }
            assertEqual(undoValues(h), undoValues(twin), 'undo path')
        })
    }
)

type AliasOp = [
    'push'|'undo'|'redo'|'clear', HistoryEntry, Kind, Selection|null
]

const aliasOps = gs.arrays(
    gs.tuples(
        gs.sampledFrom(['push', 'undo', 'redo', 'clear'] as const),
        entryGen,
        gs.sampledFrom(['typing', 'other'] as Kind[]),
        gs.optional(selectionGen)
    ),
    { maxSize:15 }
)

/**
 * Drive a history and a twin fed structured clones. `corrupt` mutates
 * what the caller keeps (`args`) or what the history hands back
 * (`returns`) after every operation; the twin is never touched, so any
 * difference in what `current()` and the undo/redo results say is an
 * aliasing leak.
 */
function aliasing (
    tc:hegel.TestCase,
    corrupt:'args'|'returns'
):void {
    withClock(50, clock => {
        const initial = tc.draw(entryGen, 'initial')
        const ops = tc.draw(aliasOps, 'ops') as AliasOp[]
        const h = new UndoHistory(initial)
        const twin = new UndoHistory(structuredClone(initial))
        const smash = (e:Record<string, unknown>|null|undefined):void => {
            if (!e) return
            e.value = 'SMASHED'
            e.selStart = -99
            e.selEnd = -99
            e.before = { start:-99, end:-99 }
        }
        if (corrupt === 'args') {
            smash(initial as unknown as Record<string, unknown>)
        }
        const same = (what:string):void => {
            assertEqual(
                view(h.current()), view(twin.current()), `current ${what}`
            )
        }
        same('after construct')
        for (const [op, entry, kind, before] of ops) {
            clock.now += 1000
            if (op === 'push') {
                const b = before ?? undefined
                const mine = { ...entry }
                const myBefore = b && { ...b }
                h.push(mine, kind, myBefore)
                twin.push(
                    structuredClone(entry), kind, b && { ...b }
                )
                if (corrupt === 'args') {
                    smash(mine as unknown as Record<string, unknown>)
                    smash(myBefore as unknown as
                        Record<string, unknown>|undefined)
                }
            } else if (op === 'clear') {
                const mine = { ...entry }
                h.clear(mine)
                twin.clear(structuredClone(entry))
                if (corrupt === 'args') {
                    smash(mine as unknown as Record<string, unknown>)
                }
            } else {
                const got = op === 'undo' ? h.undo() : h.redo()
                const want = op === 'undo' ? twin.undo() : twin.redo()
                assertEqual(
                    got && view(got), want && view(want), `${op} result`
                )
                if (corrupt === 'returns') {
                    smash(got as unknown as Record<string, unknown>|null)
                }
            }
            if (corrupt === 'returns') {
                smash(h.current() as unknown as Record<string, unknown>)
            }
            same(`after ${op}`)
        }
    })
}

property(
    'history-push-purity-noop-and-aliasing: entries and selections the ' +
    'caller passes are not retained by reference',
    tc => aliasing(tc, 'args')
)

property(
    'history-push-purity-noop-and-aliasing: entries returned by ' +
    'current() and redo() are not the internal stack objects',
    tc => aliasing(tc, 'returns')
)

// ---------------------------------------------------------------------
// Adversarial review (A2-A10). Each property below names the catalog
// slug it refines.
// ---------------------------------------------------------------------

/** Keys (with undefined-valued ones) and values of an object. */
function shape (obj:object):string {
    return JSON.stringify([Object.keys(obj).sort(), obj])
}

property(
    'history-model-agreement-stateful (floor): undoing to the bottom ' +
    'lands on the constructor or last clear value, then returns null',
    tc => {
        const timeout = tc.draw(timeoutGen, 'groupTimeout')
        withClock(timeout, clock => {
            const initial = tc.draw(entryGen, 'initial')
            const ops = tc.draw(opsGen(timeout), 'ops')
            const h = new UndoHistory({ ...initial })
            runOps(h, clock, ops)
            const clears = ops.filter(o => o.op === 'clear')
            const floor = clears.length ?
                (clears[clears.length - 1] as { entry:HistoryEntry }).entry :
                initial
            let n = 0
            while (h.undo()) {
                n++
                assert(n < 1000, 'undo did not terminate')
            }
            assertEqual(h.current().value, floor.value, 'value at the floor')
            assert(h.undo() === null, 'undo below the floor is not null')
            assertEqual(h.current().value, floor.value, 'floor after null')
        })
    }
)

property(
    'history-model-agreement-stateful (roundtrip): undo() then redo() ' +
    'returns the value and selection current() had before the undo',
    tc => {
        const timeout = tc.draw(timeoutGen, 'groupTimeout')
        withClock(timeout, clock => {
            const h = new UndoHistory(tc.draw(entryGen, 'initial'))
            runOps(h, clock, tc.draw(opsGen(timeout), 'ops'))
            const before = view(h.current())
            // Many op lists leave nothing to undo; rejecting them with
            // assume() trips Hegel's FilterTooMuch health check, so a
            // failed undo is checked to leave current() alone instead.
            if (h.undo() === null) {
                assertEqual(view(h.current()), before, 'current after null')
                return
            }
            const again = h.redo()
            assert(again !== null, 'redo after a successful undo is null')
            assertEqual(view(again), before, 'redo after undo')
            assertEqual(view(h.current()), before, 'current after both')
        })
    }
)

property(
    'history-model-agreement-stateful (roundtrip): redo() then undo() ' +
    'returns the value current() had before the redo',
    tc => {
        const timeout = tc.draw(timeoutGen, 'groupTimeout')
        withClock(timeout, clock => {
            const h = new UndoHistory(tc.draw(entryGen, 'initial'))
            runOps(h, clock, tc.draw(opsGen(timeout), 'ops'))
            // One more step, then undo some, so there is a redo.
            clock.now += timeout + 1
            h.push(tc.draw(entryGen, 'last'), 'other')
            const back = tc.draw(
                gs.integers({ minValue:1, maxValue:30 }), 'undos'
            )
            let undone = 0
            while (undone < back && h.undo()) undone++
            // A push of the current value may leave nothing to undo.
            tc.assume(undone > 0)
            const before = h.current().value
            assert(h.redo() !== null, 'nothing to redo after an undo')
            const again = h.undo()
            assert(again !== null, 'undo after a successful redo is null')
            assertEqual(again.value, before, 'undo after redo')
        })
    }
)

property(
    'history-push-purity-noop-and-aliasing (no writes): the constructor, ' +
    'push and clear leave the objects they are given unchanged',
    tc => {
        const timeout = tc.draw(timeoutGen, 'groupTimeout')
        withClock(timeout, clock => {
            const initial = tc.draw(entryGen, 'initial')
            const ops = tc.draw(opsGen(timeout), 'ops')
            const given:object[] = []
            const snapshot:string[] = []
            const keep = (obj:object):void => {
                given.push(obj)
                snapshot.push(shape(obj))
            }
            keep(initial)
            const h = new UndoHistory(initial)
            for (const o of ops) {
                if (o.op === 'push') {
                    clock.now += o.dt
                    keep(o.entry)
                    if (o.before) keep(o.before)
                    h.push(o.entry, o.kind, o.before)
                } else if (o.op === 'clear') {
                    keep(o.entry)
                    h.clear(o.entry)
                } else if (o.op === 'undo') {
                    h.undo()
                } else {
                    h.redo()
                }
            }
            // Keep using the history: later calls must not write either.
            h.push({ value:'zz', selStart:0, selEnd:0 }, 'other',
                { start:0, end:0 })
            while (h.undo()) { /* walk to the floor */ }
            while (h.redo()) { /* and back */ }
            given.forEach((obj, i) => {
                assertEqual(shape(obj), snapshot[i], `argument ${i}`)
            })
        })
    }
)

/**
 * Pushes, then k undos, then redo until null: each redo returns the
 * value and caret of the entry pushed there. A push of the current
 * value is no step (Model.commit).
 */
function plainResults (tc:hegel.TestCase):void {
    withClock(500, clock => {
        const initial = tc.draw(entryGen, 'initial')
        const h = new UndoHistory({ ...initial })
        const pushes = tc.draw(gs.arrays(
            gs.tuples(entryGen, gs.optional(selectionGen)),
            { minSize:1, maxSize:6 }
        ), 'pushes')
        const steps:HistoryEntry[] = []
        let last = initial.value
        for (const [e, b] of pushes) {
            clock.now += 1000
            h.push({ ...e }, 'other', b ? { ...b } : undefined)
            if (e.value !== last) steps.push(e)
            last = e.value
        }
        const k = tc.draw(
            gs.integers({ minValue:1, maxValue:pushes.length }), 'k'
        )
        let undone = 0
        while (undone < k && h.undo()) undone++
        const got:View[] = []
        for (let r = h.redo(); r; r = h.redo()) {
            got.push(view(r))
            assert(got.length <= pushes.length, 'redo did not terminate')
        }
        assertEqual(
            got,
            steps.slice(steps.length - Math.min(k, steps.length)).map(view),
            'redo() results'
        )
    })
}

property(
    'history-push-purity-noop-and-aliasing (plain results): redo() ' +
    'returns the value and caret of each entry that was pushed',
    plainResults
)

// A5: the grouping rules with time out of the picture.

/** Typed units and their user-perceived length (hand counted, UAX 29). */
const UNITS:[string, number][] = [
    ['a', 1], ['b', 1], ['1', 1], ['.', 1], ['_', 1],
    [' ', 1], ['\u00a0', 1], ['\n', 1], ['\r', 1], ['\t', 1],
    ['\u2028', 1], ['\u3000', 1], ['\ufeff', 1], ['\u200b', 1],
    ['\u{1F600}', 1], ['\u{1F1FA}\u{1F1F8}', 1],
    ['\u{1F468}\u200d\u{1F469}\u200d\u{1F467}', 1],
    ['\u0301', 1], ['e\u0301', 1], ['1\ufe0f\u20e3', 1],
    ['\u{1F44D}\u{1F3FD}', 1], ['\r\n', 1], ['\u1100\u1161\u11a8', 1],
    ['ab', 2], ['a b', 3], ['x\n', 2], ['\u{1F600}\u{1F600}', 2],
    ['\u{1F1FA}\u{1F1F8}\u{1F1EB}\u{1F1F7}', 2],
]

interface NoClock {
    h:UndoHistory;
    model:Model;
    value:string;
    caret:Selection;
}

/** The review's A5 rule: one decision per typed push. */
function modelTypedPush (
    s:NoClock,
    entry:HistoryEntry,
    before:Selection,
    text:string,
    graphemeCount:number
):void {
    const m = s.model
    const prev = m.top()
    // A push of the current value is no edit (see Model.commit).
    if (entry.value === prev.value) return
    const moved = before.start !== prev.selStart ||
        before.end !== prev.selEnd
    const bulk = before.start !== before.end || graphemeCount > 1
    if (bulk) {
        m.commit(entry, before)
        m.lastKind = 'other'
    } else if (m.lastKind === 'typing' && !moved && !/\s/.test(text) &&
        m.cur > 0) {
        m.overwrite(entry)
    } else {
        m.commit(entry, before)
        m.lastKind = 'typing'
    }
}

const noClockMachine:hegel.stateful.StateMachine<NoClock> = {
    rules:{
        type:(tc, s) => {
            const [text, g] = tc.draw(gs.sampledFrom(UNITS), 'unit')
            const { start, end } = s.caret
            const entry:HistoryEntry = {
                value:s.value.slice(0, start) + text + s.value.slice(end),
                selStart:start + text.length,
                selEnd:start + text.length,
            }
            s.h.push({ ...entry }, 'typing', { start, end })
            modelTypedPush(s, entry, { start, end }, text, g)
            s.value = entry.value
            s.caret = { start:entry.selStart, end:entry.selStart }
        },
        select:(tc, s) => {
            const a = tc.draw(
                gs.integers({ minValue:0, maxValue:s.value.length }), 'a'
            )
            const b = tc.draw(
                gs.integers({ minValue:0, maxValue:s.value.length }), 'b'
            )
            s.caret = { start:Math.min(a, b), end:Math.max(a, b) }
        },
        other:(tc, s) => {
            const value = tc.draw(gs.text({ maxSize:6 }), 'value')
            const entry = {
                value, selStart:value.length, selEnd:value.length,
            }
            s.h.push({ ...entry }, 'other', { ...s.caret })
            if (s.model.commit(entry, { ...s.caret })) {
                s.model.lastKind = 'other'
            }
            s.value = value
            s.caret = { start:value.length, end:value.length }
        },
        undo:(_tc, s) => {
            const got = s.h.undo()
            expectView(got, s.model.undo(), 'undo()')
            if (got) {
                s.value = got.value
                s.caret = { start:got.selStart, end:got.selEnd }
            }
        },
        redo:(_tc, s) => {
            const got = s.h.redo()
            expectView(got, s.model.redo(), 'redo()')
            if (got) {
                s.value = got.value
                s.caret = { start:got.selStart, end:got.selEnd }
            }
        },
    },
    invariants:{
        value:(_tc, s) => {
            assertEqual(s.h.current().value, s.model.top().value, 'current')
        },
    },
}

function noClockCase (tc:hegel.TestCase):void {
    withClock(1e9, () => {
        const value = tc.draw(gs.text({ maxSize:4 }), 'initialValue')
        const at = tc.draw(
            gs.integers({ minValue:0, maxValue:value.length }), 'at'
        )
        const initial = { value, selStart:at, selEnd:at }
        const s:NoClock = {
            h:new UndoHistory({ ...initial }),
            model:new Model(initial),
            value,
            caret:{ start:at, end:at },
        }
        hegel.stateful.run(tc, noClockMachine, s)
        assertEqual(
            undoValues(s.h), s.model.undoPath(), 'values along the undo path'
        )
    })
}

property(
    'history-grouping-clock-window (no idle break): typed units group ' +
    'unless whitespace, a selection, several graphemes, a caret move, ' +
    'an other edit, undo or redo comes between',
    noClockCase
)

// A6: one grapheme cluster groups with typing, several do not.

const COMBINING = gs.integers({ minValue:0x300, maxValue:0x36f })
    .map(c => String.fromCodePoint(c))
const REGIONAL = gs.integers({ minValue:0x1f1e6, maxValue:0x1f1ff })
    .map(c => String.fromCodePoint(c))
const PICTO = gs.sampledFrom([
    '\u{1F468}', '\u{1F469}', '\u{1F467}', '\u{1F466}', '\u2764',
    '\u{1F525}', '\u{1F600}', '\u{1F3F3}',
])

/** One user-perceived character of two or more code units. */
const cluster = gs.oneOf(
    gs.tuples(gs.sampledFrom(['a', 'e', 'o', 'z', 'n']),
        gs.arrays(COMBINING, { minSize:1, maxSize:3 }))
        .map(([b, ms]) => b + ms.join('')),
    gs.tuples(REGIONAL, REGIONAL).map(([a, b]) => a + b),
    gs.tuples(PICTO, gs.integers({ minValue:0x1f3fb, maxValue:0x1f3ff }))
        .map(([p, t]) => p + String.fromCodePoint(t)),
    gs.arrays(PICTO, { minSize:2, maxSize:4 })
        .map(ps => ps.join('\u200d')),
    gs.sampledFrom(['0', '1', '9', '#', '*'])
        .map(d => d + '\ufe0f\u20e3'),
    gs.just('\u1100\u1161\u11a8'),
    gs.just('\u{1F600}')
)

property(
    'history-grouping-clock-window (grapheme rule): a typed cluster that ' +
    'is one grapheme groups with typing; two or more are a step of ' +
    'their own and so is the next character',
    tc => {
        withClock(1e9, () => {
            const word = tc.draw(gs.sampledFrom(['a', 'ab', 'abc']), 'word')
            const parts = tc.draw(
                gs.arrays(cluster, { minSize:1, maxSize:3 }), 'clusters'
            )
            const ins = parts.join('')
            const useBefore = tc.draw(gs.booleans(), 'withBefore')
            const h = new UndoHistory({ value:'', selStart:0, selEnd:0 })
            let v = ''
            for (const ch of word) {
                const at = v.length
                v += ch
                h.push(
                    { value:v, selStart:v.length, selEnd:v.length },
                    'typing',
                    { start:at, end:at }
                )
            }
            const at = v.length
            v += ins
            h.push(
                { value:v, selStart:v.length, selEnd:v.length },
                'typing',
                useBefore ? { start:at, end:at } : undefined
            )
            const after = v.length
            v += 'q'
            h.push(
                { value:v, selStart:v.length, selEnd:v.length },
                'typing',
                useBefore ? { start:after, end:after } : undefined
            )
            const got:string[] = [h.current().value]
            for (let r = h.undo(); r; r = h.undo()) got.push(r.value)
            const want = parts.length === 1 ?
                [v, ''] :
                [v, word + ins, word, '']
            assertEqual(got, want, 'undo path')
        })
    }
)

property(
    'history-model-agreement-stateful (group caret): undoing a typing ' +
    'group restores the selection from before its first key',
    tc => {
        withClock(1e9, () => {
            const value = tc.draw(gs.text({ minSize:1, maxSize:8 }), 'value')
            const s0 = tc.draw(
                gs.integers({ minValue:0, maxValue:value.length }), 's0'
            )
            const s1 = tc.draw(
                gs.integers({ minValue:0, maxValue:value.length }), 's1'
            )
            const k = tc.draw(
                gs.integers({ minValue:0, maxValue:value.length }), 'k'
            )
            const word = tc.draw(gs.text({
                minSize:1, maxSize:5, alphabet:'abcxyz',
            }), 'word')
            const h = new UndoHistory({
                value, selStart:Math.min(s0, s1), selEnd:Math.max(s0, s1),
            })
            let v = value
            let c = k
            for (const ch of word) {
                const b = c
                v = v.slice(0, c) + ch + v.slice(c)
                c++
                h.push(
                    { value:v, selStart:c, selEnd:c },
                    'typing',
                    { start:b, end:b }
                )
            }
            const got = h.undo()
            assertEqual(
                got && view(got),
                { value, selStart:k, selEnd:k },
                'undo of the group'
            )
            assert(h.undo() === null, 'the group took more than one step')
        })
    }
)

property(
    'history-grouping-clock-window (inferred caret move): without ' +
    '`before`, a typing push that no edit at the caret can produce ' +
    'starts a new step',
    tc => {
        withClock(1e9, () => {
            const word = tc.draw(gs.text({
                minSize:2, maxSize:8, alphabet:'abcxyz',
            }), 'word')
            const h = new UndoHistory({ value:'', selStart:0, selEnd:0 })
            let v = ''
            for (const ch of word) {
                v += ch
                h.push(
                    { value:v, selStart:v.length, selEnd:v.length },
                    'typing'
                )
            }
            // The caret is at the end. Delete a range that ends at least
            // one character before it, or insert away from it.
            const kind = tc.draw(gs.sampledFrom(['delete', 'insert']), 'kind')
            let next:string
            let caret:number
            if (kind === 'delete') {
                const j = tc.draw(
                    gs.integers({ minValue:1, maxValue:v.length - 1 }), 'j'
                )
                const i = tc.draw(
                    gs.integers({ minValue:0, maxValue:j - 1 }), 'i'
                )
                next = v.slice(0, i) + v.slice(j)
                caret = i
                // With the caret at the end, a deletion there leaves a
                // prefix of the value.
                tc.assume(!v.startsWith(next))
            } else {
                const i = tc.draw(
                    gs.integers({ minValue:0, maxValue:v.length - 1 }), 'i'
                )
                // A letter no neighbour has, so no edit at the end gives it.
                next = v.slice(0, i) + 'Q' + v.slice(i)
                caret = i + 1
            }
            h.push({ value:next, selStart:caret, selEnd:caret }, 'typing')
            const got = h.undo()
            assertEqual(got && got.value, v, 'first undo')
        })
    }
)

property(
    'history-grouping-clock-window (before wins): a `before` that ' +
    'differs from the current caret starts a step even when the value ' +
    'and timing would group',
    tc => {
        withClock(1e9, () => {
            const ch = tc.draw(gs.sampledFrom(['a', 'b', 'x']), 'char')
            const n = tc.draw(gs.integers({ minValue:1, maxValue:6 }), 'n')
            const h = new UndoHistory({ value:'', selStart:0, selEnd:0 })
            let v = ''
            for (let i = 0; i < n; i++) {
                const at = v.length
                v += ch
                h.push(
                    { value:v, selStart:v.length, selEnd:v.length },
                    'typing',
                    { start:at, end:at }
                )
            }
            // A run of one character: typing it anywhere in the run gives
            // the same value as typing it at the end.
            const k = tc.draw(
                gs.integers({ minValue:0, maxValue:n - 1 }), 'k'
            )
            h.push(
                { value:v + ch, selStart:k + 1, selEnd:k + 1 },
                'typing',
                { start:k, end:k }
            )
            const got = h.undo()
            assertEqual(
                got && view(got),
                { value:v, selStart:k, selEnd:k },
                'first undo'
            )
        })
    }
)

property(
    'history-model-agreement-stateful (clear): clear(e) leaves e current, ' +
    'nothing to undo or redo, and the next typed character is its own ' +
    'step',
    tc => {
        const timeout = tc.draw(timeoutGen, 'groupTimeout')
        withClock(timeout, clock => {
            const h = new UndoHistory(tc.draw(entryGen, 'initial'))
            runOps(h, clock, tc.draw(opsGen(timeout), 'ops'))
            const e = tc.draw(entryGen, 'cleared')
            // A collapsed caret in the value, so the first key below is
            // typed at the caret and could join an open typing group.
            const at = Math.max(0, Math.min(e.selStart, e.value.length))
            const cleared = { ...e, selStart:at, selEnd:at }
            h.clear({ ...cleared })
            assertEqual(view(h.current()), view(cleared), 'current after clear')
            assert(h.undo() === null, 'undo after clear')
            assert(h.redo() === null, 'redo after clear')
            clock.now += tc.draw(dtGen(timeout), 'dt')
            const next = e.value.slice(0, at) + 'k' + e.value.slice(at)
            h.push(
                { value:next, selStart:at + 1, selEnd:at + 1 },
                'typing',
                { start:at, end:at }
            )
            const got = h.undo()
            assertEqual(got && got.value, e.value, 'undo of the first key')
        })
    }
)
