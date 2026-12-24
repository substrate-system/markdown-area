/**
 * The package under its own name, for `test/hydrate.ts`. The real types
 * are in `dist/`, which a clean checkout does not have; `test/types.ts`
 * checks what the hydrate types declare.
 */
declare module '@substrate-system/markdown-area' {
    export const MarkdownArea:CustomElementConstructor
}
