/**
 * Adds the server render, the `render` and `renderParts` statics, to
 * `MarkdownArea`. Importing it also registers microtags' render support,
 * so a page that only hydrates should not load this module.
 */
import { renderHost, renderParts } from 'microtags/render-support'
import type {
    MicrotagElementClass,
    StaticRenderFn,
    StaticRenderPartsFn,
} from 'microtags/generic'
import { MarkdownArea as MarkdownAreaHost } from './element.js'
import { normalizeAndTrim, TRIMMED_MARK } from './default-text.js'
import { renderPreview } from './live-preview.js'

const renderRecord:Parameters<typeof renderHost>[0] = {
    t:'markdown-area',
    m:{},
    r:{},
    f:({ children }) => {
        if (!children) return ''
        const value = normalizeAndTrim(children)
        const mark = value.startsWith('\n') ? `<!--${TRIMMED_MARK}-->` : ''
        // The parser drops a raw U+0000 from text but reads `&#0;` as
        // U+FFFD, as a <textarea> reads a raw one (ADR-028).
        return mark + renderPreview(value).replace(/\0/g, '&#0;')
    },
}

type RenderableClass = MicrotagElementClass<Record<never, never>>

export const MarkdownArea:RenderableClass = Object.assign(MarkdownAreaHost, {
    render:((props, options) => {
        return renderHost(renderRecord, props, options)
    }) as StaticRenderFn<Record<never, never>>,
    renderParts:((props, options) => {
        return renderParts(renderRecord, props, options)
    }) as StaticRenderPartsFn<Record<never, never>>,
})

// microtags reads `this.constructor.renderParts` as a host connects, and
// would fill a blank one with it. Give hosts a constructor without one.
Object.defineProperty(MarkdownArea.prototype, 'constructor', {
    // `HTMLElement` in the browser; Node has no such global
    value:Object.getPrototypeOf(MarkdownAreaHost),
    configurable:true,
    writable:true,
})
