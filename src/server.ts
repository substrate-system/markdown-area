/**
 * The default entry's server build, for Node and Workers. The engine
 * module must be imported first, before the element module calls
 * `define()`. `index.ts` has the same contents (ADR-031).
 */
import './engine.js'

export * from './element.js'
// Takes the place of the element module's, which has no `render`
export { MarkdownArea } from './render-statics.js'
