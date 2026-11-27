export interface HistoryEntry {
    value:string;
    selStart:number;
    selEnd:number;
}

const WORD_BOUNDARY = /\s/

export class UndoHistory {
    static groupTimeout = 500

    private stack:HistoryEntry[] = []
    private cursor = 0
    private lastPushTime = 0
    private lastInputKind:'typing'|'other' = 'other'

    constructor (initial:HistoryEntry) {
        this.stack = [initial]
        this.cursor = 0
    }

    current ():HistoryEntry {
        return this.stack[this.cursor]
    }

    // Record the selection that is active on the current (pre-edit)
    // entry, so that undoing a subsequent edit restores the selection
    // the user had before that edit rather than the selection stored
    // when the entry was first created.
    updateCurrentSel (
        selStart:number,
        selEnd:number,
    ):void {
        this.stack[this.cursor].selStart = selStart
        this.stack[this.cursor].selEnd = selEnd
    }

    push (
        entry:HistoryEntry,
        kind:'typing'|'other',
    ):void {
        const now = Date.now()
        const prev = this.current()

        if (kind === 'other') {
            this.commitNew(entry)
            this.lastInputKind = 'other'
            this.lastPushTime = now
            return
        }

        const elapsed = now - this.lastPushTime
        const caretMoved = this.detectCaretMove(
            prev, entry
        )
        const shouldGroup =
            this.lastInputKind === 'typing' &&
            !caretMoved &&
            elapsed < UndoHistory.groupTimeout &&
            !this.crossesBoundary(prev, entry)

        if (shouldGroup && this.cursor > 0) {
            this.stack[this.cursor] = entry
            this.stack.length = this.cursor + 1
        } else {
            this.commitNew(entry)
        }

        this.lastInputKind = 'typing'
        this.lastPushTime = now
    }

    undo ():HistoryEntry|null {
        if (this.cursor <= 0) return null
        this.cursor--
        return this.stack[this.cursor]
    }

    redo ():HistoryEntry|null {
        if (this.cursor >= this.stack.length - 1) return null
        this.cursor++
        return this.stack[this.cursor]
    }

    clear (entry:HistoryEntry):void {
        this.stack = [entry]
        this.cursor = 0
        this.lastPushTime = 0
        this.lastInputKind = 'other'
    }

    private commitNew (entry:HistoryEntry):void {
        this.cursor++
        this.stack.length = this.cursor + 1
        this.stack[this.cursor] = entry
    }

    private detectCaretMove (
        prev:HistoryEntry,
        next:HistoryEntry,
    ):boolean {
        const pv = prev.value
        const nv = next.value
        const added = nv.length - pv.length
        if (added <= 0) return false
        const insertAt = prev.selStart
        const before = pv.slice(0, insertAt)
        const after = pv.slice(insertAt)
        if (
            nv.slice(0, insertAt) === before &&
            nv.slice(insertAt + added) === after
        ) {
            return false
        }
        return true
    }

    private crossesBoundary (
        prev:HistoryEntry,
        next:HistoryEntry,
    ):boolean {
        const pv = prev.value
        const nv = next.value
        if (nv.length <= pv.length) return false
        const added = nv.length - pv.length
        const insertAt = prev.selStart
        const inserted = nv.slice(insertAt, insertAt + added)
        if (inserted.includes('\n')) return true
        for (let i = 0; i < inserted.length; i++) {
            if (WORD_BOUNDARY.test(inserted[i])) return true
        }
        return false
    }
}
