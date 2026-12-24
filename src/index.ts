/**
 * The default entry's client build: runs on Preact signals. The engine
 * module must be imported first, before the element module calls
 * `define()`. `server.ts` has the same contents (ADR-031).
 */
import './engine.js'

export * from './element.js'
// Takes the place of the element module's, which has no `render`
export { MarkdownArea } from './render-statics.js'
