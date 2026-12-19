/**
 * The page's `execCommand`, as the browser suite needs it. Import this
 * first: a host in the page before the entry (`_early-default-host`) sets
 * up during the import and wraps `execCommand`.
 */

/**
 * Taken before the first host wraps `execCommand`, so a command run with
 * it is a plain browser edit with a native `input` event, as a keystroke
 * is, and not a page's script edit.
 */
export const nativeExec = Document.prototype.execCommand
export const userEdit = nativeExec.bind(document)

// A page's own `execCommand` patch that throws after the command ran. It
// must be installed before the first host, so the element wraps it.
let throwAfterCommand = false
const unpatchedExec = Document.prototype.execCommand
Document.prototype.execCommand = function (
    this:Document,
    ...args:Parameters<Document['execCommand']>
):boolean {
    const result = unpatchedExec.apply(this, args)
    if (!throwAfterCommand) return result
    throwAfterCommand = false
    throw new Error('page fault after the edit')
}

/** Make the page's patch throw once, after the next command it runs. */
export function throwAfterNextCommand ():void {
    throwAfterCommand = true
}
