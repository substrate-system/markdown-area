/**
 * The generic entry's client build: the same element as the default
 * entry, with no signal engine registered. The page registers its own
 * with microtags' `signals()` in a module it imports first.
 * `generic-server.ts` has the same contents (ADR-031).
 */
export * from './element.js'
// Takes the place of the element module's, which has no `render`
export { MarkdownArea } from './render-statics.js'
