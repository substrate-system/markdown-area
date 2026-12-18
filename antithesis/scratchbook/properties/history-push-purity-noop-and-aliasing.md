# history-push-purity-noop-and-aliasing

Provenance: Focus 9. Test surface: Node, `UndoHistory`.

## Code paths

- `src/history.ts:UndoHistory` constructor: `this.stack = [initial]` keeps the caller's object.
- `push` stores `entry` itself (`commitNew` / grouped overwrite) and `commitNew` mutates the previous entry (`this.stack[this.cursor].before = before`), so the constructor's `initial` object gains a `before` field.
- `redo()` returns the internal `StackEntry`; `current()` returns it too.
- No equality guard: a push whose `value` equals `current().value` still creates a step (D6).
- Element callers: normal `commitInput` path, `applyListEdit` and `executeFormat` do not guard no-ops (the maxlength path does).

## Property

Two sub-properties.

1. No-op push: pushing an entry whose value equals the current value (with `'typing'` or `'other'`) does not add an undo step. Observable: the number of `undo()` calls available is unchanged. Today `push({value:'a'}, 'other')` at value `'a'` creates a step whose undo returns the same value, a user-visible dead Ctrl+Z.
2. No aliasing: mutate the object passed to the constructor / `push`, and the object returned by `redo()` / `current()`, after each op. A twin `UndoHistory` fed deep-cloned arguments and never mutated must produce identical `undo`/`redo`/`current` observations.

## Failure scenario

Format shortcut toggling that yields the same text (for example Ctrl+I on a fixed point) pushes a no-op step. A caller that reuses its entry object (`history.push(e)` then `e.value = ...`) silently rewrites history.

## Key observations

- Aliasing is arguably a contract-by-convention issue; the element passes fresh object literals, so only `redo()`'s returned internal object is observable to the element (it passes it to `applyHistoryEntry`, which only reads).
- Sub-property 1 differs from the others: whether a no-op is a "step" is a product decision. Keep the two sub-properties as separate Hegel tests so a failure of one is not hidden by the other.

## Oracle

Twin history fed `structuredClone` of every argument (aliasing); counter of distinct consecutive values (no-op).

## Open questions

- Are no-op undo steps intentional?
  `(partial: reproduced at element level -- typing identical text over a selection leaves a dead Ctrl+Z step and fires input; no doc or comment says it is intended; native textarea undo behavior for the same edit was not compared)`

Resolved (see log): `UndoHistory` is internal; the aliasing half has no
user-visible consequence through the element.

## Instrumentation status

Missing.

## Evaluation refinements (2026-12-15)

Source: `evaluation/synthesis.md`. Applied to the catalog entry.

- Driver: Hegel-node. Run mode: CI-only.
- Why It Matters: the no-op half reaches users (element-level dead Ctrl+Z step); the aliasing half is an internal-contract check with no user-visible effect.

### Investigation Log

#### Are no-op undo steps intentional (for example to keep caret-only edits)?

- Examined: `src/history.ts` `push`/`commitNew` (no equal-value check), `src/index.ts` push sites (`commitInput` lines ~677 and ~700, `applyListEdit`, `executeFormat`, script-edit handler), README undo text, AGENTS.md. Element probe `oq4/p5.ts` (Chromium via Playwright).
- Found: the only equal-value guard is in `commitInput`'s maxlength branch (`trimmed !== prevText`). Element-level: value `abc`, select all, `insertText 'abc'` fires one `input` and pushes a step; Ctrl+Z then fires another `input` and the value stays `abc`, a second Ctrl+Z does nothing. The wrapped `document.execCommand('insertText')` path behaves the same. A textarea also fires `input` for same-text insertion.
- Not found: any comment, ADR or README line saying a no-op step is wanted (for example to keep a caret move), and no check of what Chromium's native undo stack does for the same edit.
- Conclusion: `(partial: ...)`; reproduced and observable, intent unknown.

#### Should `current()` and `redo()` return copies like `undo()` does?

- Examined: `src/index.ts` (`grep history\.`: only `push`, `undo`, `redo`, `clear` are called; `current()` is never called outside `history.ts`; `applyHistoryEntry` only reads fields), `src/index.ts` exports, `package.json` exports, README (no `UndoHistory` documentation). Node probe `oq4/h.ts`.
- Found: `UndoHistory` is not exported from the main entry and is undocumented; only the `"./*"` export map exposes `markdown-area/history`. Probes confirm D6: the constructor's `initial` gains a `before` field, mutating `redo()`'s result changes `current()`, mutating `current()`'s result rewrites the entry; `undo()` returns a copy. The element never mutates what it gets back and never passes a shared object to the constructor, so nothing is observable through the element.
- Not found: any contract statement for the module's return values.
- Conclusion: resolved as scope. The aliasing sub-checks are an internal-API contract of a pure module; a failure would be an internal hygiene fault, not a user-visible one. The property keeps its invariant but its "Why It Matters" should not imply user impact for the aliasing half.

#### Instrumentation cross-check

- `existing-assertions.md`: no SDK assertions; Bombadil has no history property. "Missing" is correct.
