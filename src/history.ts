export interface HistoryEntry {
    value:string;
    selStart:number;
    selEnd:number;
}

export interface Selection {
    start:number;
    end:number;
}

/**
 * `selStart` and `selEnd` are the caret after the edit that made the
 * entry, which redo restores. `before` is the selection the next edit
 * was made with, which undo restores.
 */
type StackEntry = HistoryEntry&{ before?:Selection }

/** The history shares no objects with its callers. */
function copy ({ value, selStart, selEnd }:HistoryEntry):HistoryEntry {
    return { value, selStart, selEnd }
}

const WORD_BOUNDARY = /\s/

const segmenter = typeof Intl !== 'undefined' && 'Segmenter' in Intl ?
    new Intl.Segmenter() :
    null

/** User-perceived characters: one emoji, flags and families too, is 1. */
function graphemes (text:string):number {
    if (!segmenter) return [...text].length
    let count = 0
    for (const _ of segmenter.segment(text)) count++
    return count
}

/**
 * Undo/redo stack for the editor. Re-styling replaces the host's
 * innerHTML on every input, which destroys the browser's native undo
 * stack (ADR-012), so the component keeps its own. Consecutive typing
 * is grouped into one entry until an idle timeout, a caret move, or a
 * word boundary. 'other' edits (lists, formatting) are always separate,
 * and so is typing that replaces a selection or inserts more than one
 * character at once, such as a page's `execCommand('insertText')`.
 */
export class UndoHistory {
    static groupTimeout = 500

    private stack:StackEntry[] = []
    private cursor = 0
    private lastPushTime = 0
    private lastInputKind:'typing'|'other' = 'other'

    constructor (initial:HistoryEntry) {
        this.stack = [copy(initial)]
        this.cursor = 0
    }

    current ():HistoryEntry {
        return copy(this.stack[this.cursor])
    }

    endTypingGroup ():void {
        this.lastInputKind = 'other'
    }

    /**
     * Record an edit. `before` is the selection the edit was made with,
     * when the caller knows it: a selection that differs from the
     * current entry's is a caret move, and undoing a new group restores
     * it. Without it, a caret move is inferred from the values.
     */
    push (
        entry:HistoryEntry,
        kind:'typing'|'other',
        before?:Selection,
    ):void {
        const now = Date.now()
        const prev = this.stack[this.cursor]
        // Not an edit: no step, and the open group and redo stack stay.
        if (entry.value === prev.value) return
        const next = copy(entry)
        const prior = before && { start:before.start, end:before.end }
        const caretMoved = before ?
            before.start !== prev.selStart || before.end !== prev.selEnd :
            this.detectCaretMove(prev, entry)
        // Where the edit was made is only known when the caret stayed.
        const at = before ?? (caretMoved ? null : {
            start:prev.selStart,
            end:prev.selEnd,
        })

        if (kind === 'other' || (at && isBulk(prev.value, at, entry.value))) {
            this.commitNew(next, prior)
            this.lastInputKind = 'other'
            this.lastPushTime = now
            return
        }

        const elapsed = now - this.lastPushTime
        const shouldGroup =
            this.lastInputKind === 'typing' &&
            !caretMoved &&
            elapsed >= 0 &&
            elapsed < UndoHistory.groupTimeout &&
            !this.crossesBoundary(prev, entry)

        if (shouldGroup && this.cursor > 0) {
            this.stack[this.cursor] = next
            this.stack.length = this.cursor + 1
        } else {
            this.commitNew(next, prior)
        }

        this.lastInputKind = 'typing'
        this.lastPushTime = now
    }

    undo ():HistoryEntry|null {
        if (this.cursor <= 0) return null
        this.cursor--
        // The entry undo lands on is not an open typing group: the
        // next keystroke must not overwrite it.
        this.endTypingGroup()
        const { value, selStart, selEnd, before } = this.stack[this.cursor]
        return {
            value,
            selStart:before?.start ?? selStart,
            selEnd:before?.end ?? selEnd,
        }
    }

    redo ():HistoryEntry|null {
        if (this.cursor >= this.stack.length - 1) return null
        this.cursor++
        this.endTypingGroup()
        return this.current()
    }

    clear (entry:HistoryEntry):void {
        this.stack = [copy(entry)]
        this.cursor = 0
        this.lastPushTime = 0
        this.endTypingGroup()
    }

    private commitNew (entry:HistoryEntry, before?:Selection):void {
        this.stack[this.cursor].before = before
        this.cursor++
        this.stack.length = this.cursor + 1
        this.stack[this.cursor] = entry
    }

    private detectCaretMove (prev:HistoryEntry, next:HistoryEntry):boolean {
        const pv = prev.value
        const nv = next.value
        const added = nv.length - pv.length
        if (added === 0) return false
        if (added < 0) {
            // A deleted selection is left to `isBulk`.
            if (prev.selStart !== prev.selEnd) return false
            // Backspace ends at the caret; forward delete starts there.
            const removedFrom = (at:number):boolean => at >= 0 &&
                nv === pv.slice(0, at) + pv.slice(at - added)
            return !removedFrom(prev.selStart + added) &&
                !removedFrom(prev.selStart)
        }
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

    private crossesBoundary (prev:HistoryEntry, next:HistoryEntry):boolean {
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

/**
 * Whether an edit made with `sel` replaced a selection or inserted more
 * than one grapheme, so that it is an undo step of its own.
 */
function isBulk (prev:string, sel:Selection, next:string):boolean {
    if (sel.start !== sel.end) return true
    const added = next.length - prev.length
    if (added <= 1) return false
    return graphemes(next.slice(sel.start, sel.start + added)) > 1
}
