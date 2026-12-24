/**
 * The generic entry's server build, for Node and Workers: no signal
 * engine registered. `generic.ts` has the same contents (ADR-031).
 */
export * from './element.js'
// Takes the place of the element module's, which has no `render`
export { MarkdownArea } from './render-statics.js'
