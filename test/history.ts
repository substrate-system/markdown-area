import { test } from '@substrate-system/tapzero'
import { UndoHistory } from '../src/history.js'

UndoHistory.groupTimeout = 20

test('crossesBoundary detects space inserted mid-string', t => {
    // Simulate: user typed 'helloworld' with cursor at pos 5,
    // then moves cursor to pos 5 and types a space.
    // prev.selStart=5 so detectCaretMove won't fire,
    // but crossesBoundary must catch the space.
    const history = new UndoHistory({
        value:'hell',
        selStart:4,
        selEnd:4,
    })

    // First typing push (starts the typing sequence)
    history.push({
        value:'helloworld',
        selStart:5,
        selEnd:5,
    }, 'typing')

    // Insert space at position 5 (mid-string).
    // Cursor was already at 5, so detectCaretMove returns false.
    // crossesBoundary should detect the space but the bug
    // checks next.slice(10) = 'd' instead of ' '.
    history.push({
        value:'hello world',
        selStart:6,
        selEnd:6,
    }, 'typing')

    const undone = history.undo()
    t.ok(undone, 'undo returned an entry')
    t.equal(
        undone!.value,
        'helloworld',
        'space mid-string broke the undo group'
    )
})

test('crossesBoundary detects newline inserted mid-string', t => {
    const history = new UndoHistory({
        value:'',
        selStart:0,
        selEnd:0,
    })

    // First typing push
    history.push({
        value:'ab',
        selStart:1,
        selEnd:1,
    }, 'typing')

    // Insert newline at position 1 (mid-string).
    // Cursor was at 1, so detectCaretMove returns false.
    history.push({
        value:'a\nb',
        selStart:2,
        selEnd:2,
    }, 'typing')

    const undone = history.undo()
    t.ok(undone, 'undo returned an entry')
    t.equal(
        undone!.value,
        'ab',
        'newline mid-string broke the undo group'
    )
})

/** Type `text` one character at a time from the end of `history`. */
function type (history:UndoHistory, text:string):void {
    for (const char of text) {
        const { value, selStart } = history.current()
        const next = value.slice(0, selStart) + char + value.slice(selStart)
        const caret = selStart + char.length
        history.push(
            { value:next, selStart:caret, selEnd:caret },
            'typing',
            { start:selStart, end:selStart },
        )
    }
}

test('push: an insert of several characters is its own undo step', t => {
    const history = new UndoHistory({ value:'', selStart:0, selEnd:0 })
    type(history, 'hello')
    history.push(
        { value:'helloworld', selStart:10, selEnd:10 },
        'typing',
        { start:5, end:5 },
    )
    t.equal(history.undo()!.value, 'hello', 'undo removes the insert')
    t.equal(history.undo()!.value, '', 'undo removes the typing')
})

test('push: typing after a bulk insert starts a new group', t => {
    const history = new UndoHistory({ value:'', selStart:0, selEnd:0 })
    history.push(
        { value:'abc', selStart:3, selEnd:3 },
        'typing',
        { start:0, end:0 },
    )
    type(history, 'd')
    t.equal(history.undo()!.value, 'abc', 'undo removes the typed char')
    t.equal(history.undo()!.value, '', 'undo removes the insert')
})

test('push: one emoji of several code points groups as one char', t => {
    const history = new UndoHistory({ value:'', selStart:0, selEnd:0 })
    type(history, 'a')
    type(history, '\u{1F1EB}\u{1F1F7}')
    t.equal(history.current().value, 'a\u{1F1EB}\u{1F1F7}', 'typed')
    t.equal(history.undo()!.value, '', 'one undo removes both')
})

test('push: replacing a selection restores it on undo', t => {
    const history = new UndoHistory({
        value:'hello world',
        selStart:0,
        selEnd:0,
    })
    history.push(
        { value:'hello there', selStart:11, selEnd:11 },
        'typing',
        { start:6, end:11 },
    )
    type(history, '!')
    t.equal(history.undo()!.value, 'hello there', 'typing undone first')
    const undone = history.undo()!
    t.deepEqual(
        [undone.value, undone.selStart, undone.selEnd],
        ['hello world', 6, 11],
        'the value and the selection from before the edit'
    )
})

test('push: a caret move given as the selection starts a new group', t => {
    const history = new UndoHistory({ value:'', selStart:0, selEnd:0 })
    type(history, 'abc')
    history.push(
        { value:'Xabc', selStart:1, selEnd:1 },
        'typing',
        { start:0, end:0 },
    )
    const undone = history.undo()!
    t.deepEqual(
        [undone.value, undone.selStart],
        ['abc', 0],
        'undo goes back to the value before the move'
    )
})

function selectionOf (history:UndoHistory):[string, number, number] {
    const { value, selStart, selEnd } = history.current()
    return [value, selStart, selEnd]
}

test('redo after typing over a selection restores the caret', t => {
    const history = new UndoHistory({ value:'', selStart:0, selEnd:0 })
    type(history, 'abc')
    history.push(
        { value:'x', selStart:1, selEnd:1 },
        'typing',
        { start:0, end:3 },
    )
    history.undo()
    history.undo()
    history.redo()
    t.deepEqual(selectionOf(history), ['abc', 3, 3], 'caret after typing')
})

test('redo after a caret move restores the caret of each edit', t => {
    const history = new UndoHistory({ value:'', selStart:0, selEnd:0 })
    type(history, 'abcd')
    history.push(
        { value:'abXcd', selStart:3, selEnd:3 },
        'typing',
        { start:2, end:2 },
    )
    history.undo()
    history.undo()
    const redone = history.redo()!
    t.deepEqual(
        [redone.value, redone.selStart, redone.selEnd],
        ['abcd', 4, 4],
        'the caret after typing, not where the next edit was made'
    )
    history.redo()
    t.deepEqual(selectionOf(history), ['abXcd', 3, 3], 'and the last one')

    const undone = history.undo()!
    t.deepEqual(
        [undone.value, undone.selStart, undone.selEnd],
        ['abcd', 2, 2],
        'undo still gives the caret from before the edit'
    )
})

test('typing after undo starts a new step', t => {
    const history = new UndoHistory({ value:'', selStart:0, selEnd:0 })
    history.push({ value:'a', selStart:1, selEnd:1 }, 'typing')
    history.push({ value:'ab', selStart:2, selEnd:2 }, 'typing')
    // The space ends the group: steps are '', 'ab', 'ab '
    history.push({ value:'ab ', selStart:3, selEnd:3 }, 'typing')

    t.equal(history.undo()!.value, 'ab', 'undo to ab')
    history.push(
        { value:'abc', selStart:3, selEnd:3 },
        'typing',
        { start:2, end:2 },
    )

    t.equal(history.undo()!.value, 'ab', 'undoing c gives ab')
    t.equal(history.undo()!.value, '', 'then the start')
})

test('typing after redo to a middle step starts a new step', t => {
    const history = new UndoHistory({ value:'', selStart:0, selEnd:0 })
    history.push({ value:'a', selStart:1, selEnd:1 }, 'typing')
    // The space ends the group: steps are '', 'a', 'a '
    history.push({ value:'a ', selStart:2, selEnd:2 }, 'typing')
    history.undo()
    history.undo()
    t.equal(history.redo()!.value, 'a', 'redo to a')
    history.push(
        { value:'ax', selStart:2, selEnd:2 },
        'typing',
        { start:1, end:1 },
    )

    t.equal(history.undo()!.value, 'a', 'undoing x gives a')
})

/** Every value from the current one down to the bottom of the stack. */
function undoPath (history:UndoHistory):string[] {
    const path = [history.current().value]
    for (let r = history.undo(); r; r = history.undo()) path.push(r.value)
    return path
}

test('push: the current value adds no undo step', t => {
    const history = new UndoHistory({ value:'', selStart:0, selEnd:0 })
    history.push({ value:'', selStart:0, selEnd:0 }, 'typing')
    type(history, 'a')
    history.push({ value:'a', selStart:0, selEnd:0 }, 'other')
    t.deepEqual(undoPath(history), ['a', ''], 'undo path')
})

test('entries passed in and handed back are not shared', t => {
    const initial = { value:'', selStart:0, selEnd:0 }
    const history = new UndoHistory(initial)
    initial.value = 'changed'
    t.equal(history.current().value, '', 'the initial entry is copied')

    const pushed = { value:'x', selStart:1, selEnd:1 }
    const before = { start:0, end:0 }
    history.push(pushed, 'other', before)
    pushed.value = 'changed'
    before.start = 9
    t.equal(history.current().value, 'x', 'a pushed entry is copied')

    history.current().value = 'changed'
    t.equal(history.current().value, 'x', 'current() hands out a copy')

    const undone = history.undo()!
    t.deepEqual(
        [undone.value, undone.selStart],
        ['', 0],
        'the selection passed as before is copied'
    )
    undone.value = 'changed'
    const redone = history.redo()!
    t.deepEqual(
        redone,
        { value:'x', selStart:1, selEnd:1 },
        'redo() gives a plain entry'
    )
    redone.value = 'changed'
    t.equal(history.current().value, 'x', 'redo() hands out a copy')
    t.equal(history.undo()!.value, '', 'undo() hands out a copy')

    const cleared = { value:'c', selStart:0, selEnd:0 }
    history.clear(cleared)
    cleared.value = 'changed'
    t.equal(history.current().value, 'c', 'a cleared entry is copied')
    t.deepEqual(
        initial,
        { value:'changed', selStart:0, selEnd:0 },
        'the history writes nothing to the objects it is given'
    )
})

test('push: a clock that steps back ends the typing group', t => {
    const realNow = Date.now
    const realTimeout = UndoHistory.groupTimeout
    let now = 1000
    Date.now = () => now
    UndoHistory.groupTimeout = 1
    try {
        const history = new UndoHistory({ value:'', selStart:0, selEnd:0 })
        type(history, 'a')
        now -= 1
        history.push(
            { value:'', selStart:0, selEnd:0 },
            'typing',
            { start:1, end:1 },
        )
        t.deepEqual(undoPath(history), ['', 'a', ''], 'undo path')
    } finally {
        Date.now = realNow
        UndoHistory.groupTimeout = realTimeout
    }
})

test('push: a deletion away from the caret starts a new step', t => {
    const history = new UndoHistory({ value:'', selStart:0, selEnd:0 })
    history.push({ value:'a', selStart:1, selEnd:1 }, 'typing')
    history.push({ value:'ab', selStart:2, selEnd:2 }, 'typing')
    // The caret is at 2, so no edit there can delete the "a".
    history.push({ value:'b', selStart:0, selEnd:0 }, 'typing')
    t.equal(history.undo()!.value, 'ab', 'first undo')
})

test('push: a deletion at the caret stays in the typing group', t => {
    const history = new UndoHistory({ value:'', selStart:0, selEnd:0 })
    history.push({ value:'a', selStart:1, selEnd:1 }, 'typing')
    history.push({ value:'ab', selStart:2, selEnd:2 }, 'typing')
    history.push({ value:'a', selStart:1, selEnd:1 }, 'typing')
    t.deepEqual(undoPath(history), ['a', ''], 'backspace')

    const forward = new UndoHistory({ value:'ab', selStart:0, selEnd:0 })
    forward.push({ value:'xab', selStart:1, selEnd:1 }, 'typing')
    forward.push({ value:'xb', selStart:1, selEnd:1 }, 'typing')
    t.deepEqual(undoPath(forward), ['xb', 'ab'], 'forward delete')
})
