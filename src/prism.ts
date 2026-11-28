import type PrismType from 'prismjs'
// Prism core only -- the `prismjs` main file bundles several grammars.
import PrismCore from 'prismjs/components/prism-core.js'
import type { Highlighter } from './live-preview.js'

/**
 * A function that loads one Prism grammar (and its dependencies) into
 * the global `Prism`, usually with a dynamic `import()`.
 */
export type LanguageLoader = () => Promise<unknown>

export interface PrismHighlighter extends Highlighter {
    subscribe(listener:() => void):() => void;
    /**
     * Load a language ahead of time. Resolves once it is available or
     * has failed. Never rejects.
     */
    load(lang:string):Promise<void>;
}

const Prism = PrismCore as typeof PrismType

// Never scan the host page. The automatic highlight runs after the
// current task, so setting this synchronously is in time.
Prism.manual = true
// Prism v1 component files write into a global `Prism`.
;(globalThis as { Prism?:typeof PrismType }).Prism = Prism

/**
 * Prism's `encode` turns every U+00A0 into a plain space, so its HTML
 * text would differ from `code` (ADR-019). Put each one back: the HTML
 * text maps 1:1 onto `code`, counting an entity (`&amp;`, `&lt;`) as one
 * character and skipping tags.
 */
function restoreNbsp (html:string, code:string):string {
    if (!code.includes('\u00a0')) return html
    let out = ''
    let pos = 0
    let i = 0
    while (i < html.length) {
        const ch = html[i]
        if (ch === '<') {
            const end = html.indexOf('>', i) + 1
            out += html.slice(i, end)
            i = end
        } else if (ch === '&') {
            const end = html.indexOf(';', i) + 1
            out += html.slice(i, end)
            i = end
            pos++
        } else {
            out += (ch === ' ' && code[pos] === '\u00a0') ? '\u00a0' : ch
            i++
            pos++
        }
    }
    return out
}

/**
 * Create a highlighter backed by Prism. `languages` maps a fence name
 * to the loader for its grammar. A grammar loads the first time a block
 * in that language is highlighted, or on `load(lang)`.
 */
export function prism (
    languages:Record<string, LanguageLoader>
):PrismHighlighter {
    const listeners = new Set<() => void>()
    // One load per loader function. Settling it settles every name that
    // uses that loader.
    const loads = new Map<LanguageLoader, Promise<void>>()
    // Only names with status 'ready' are highlighted. A failed name stays
    // failed for the life of the page.
    const status = new Map<string, 'ready'|'failed'>()

    function settle (loader:LanguageLoader, ok:boolean):void {
        const names = Object.keys(languages)
            .filter(name => languages[name] === loader)
        const ready:string[] = []
        for (const name of names) {
            const available = ok && !!Prism.languages[name]
            status.set(name, available ? 'ready' : 'failed')
            if (available) ready.push(name)
        }
        // once per language that became available
        for (const _name of ready) {
            for (const listener of [...listeners]) listener()
        }
    }

    function startLoad (lang:string):Promise<void> {
        const loader = languages[lang]
        const existing = loads.get(loader)
        if (existing) return existing

        let pending:Promise<unknown>
        try {
            pending = Promise.resolve(loader())
        } catch (err) {
            pending = Promise.reject(err)
        }
        const done = pending.then(
            () => settle(loader, true),
            () => settle(loader, false)
        )
        loads.set(loader, done)
        return done
    }

    return {
        highlight (code:string, lang:string):string|null {
            if (!Object.hasOwn(languages, lang)) return null
            if (status.get(lang) !== 'ready') {
                startLoad(lang)
                return null
            }
            const html = Prism.highlight(code, Prism.languages[lang], lang)
            return restoreNbsp(html, code)
        },

        subscribe (listener:() => void):() => void {
            listeners.add(listener)
            return () => { listeners.delete(listener) }
        },

        load (lang:string):Promise<void> {
            if (!Object.hasOwn(languages, lang)) return Promise.resolve()
            return startLoad(lang)
        },
    }
}
