import { test } from '@substrate-system/tapzero'
import { UndoHistory } from '../src/history.js'

UndoHistory.groupTimeout = 20

test('crossesBoundary detects space inserted mid-string', t => {
    // Simulate: user typed 'helloworld' with cursor at pos 5,
    // then moves cursor to pos 5 and types a space.
    // prev.selStart=5 so detectCaretMove won't fire,
    // but crossesBoundary must catch the space.
    const history = new UndoHistory({
        value: 'hell',
        selStart: 4,
        selEnd: 4,
    })

    // First typing push (starts the typing sequence)
    history.push({
        value: 'helloworld',
        selStart: 5,
        selEnd: 5,
    }, 'typing')

    // Insert space at position 5 (mid-string).
    // Cursor was already at 5, so detectCaretMove returns false.
    // crossesBoundary should detect the space but the bug
    // checks next.slice(10) = 'd' instead of ' '.
    history.push({
        value: 'hello world',
        selStart: 6,
        selEnd: 6,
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
        value: '',
        selStart: 0,
        selEnd: 0,
    })

    // First typing push
    history.push({
        value: 'ab',
        selStart: 1,
        selEnd: 1,
    }, 'typing')

    // Insert newline at position 1 (mid-string).
    // Cursor was at 1, so detectCaretMove returns false.
    history.push({
        value: 'a\nb',
        selStart: 2,
        selEnd: 2,
    }, 'typing')

    const undone = history.undo()
    t.ok(undone, 'undo returned an entry')
    t.equal(
        undone!.value,
        'ab',
        'newline mid-string broke the undo group'
    )
})
