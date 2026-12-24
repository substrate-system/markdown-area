/**
 * The default entry's hydrate build, for a page whose filled hosts are
 * all server-rendered: the client build without the render statics and
 * render support. An empty host still works, as setup writes the live
 * preview (ADR-031). The engine module must be imported first, before
 * the element module calls `define()`.
 */
import './engine.js'

export * from './element.js'
