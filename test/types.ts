// Type-level test, checked by `npm run test:types` (tsc --noEmit) and
// never run. Each `@ts-expect-error` line must be an error, so this
// file fails to check if `MarkdownAreaElement` collapses to `any`.
import type {
    FormatCommand,
    MarkdownArea,
    MarkdownAreaElement,
} from '../src/index.js'
import type { MarkdownArea as ServerArea } from '../src/server.js'
import type { MarkdownArea as ElementOnly } from '../src/element.js'
import type { MarkdownArea as HydrateArea } from '../src/hydrate.js'
import type {
    MarkdownArea as GenericHydrateArea,
} from '../src/generic-hydrate.js'

export function fromQuery ():MarkdownAreaElement|null {
    const area = document.querySelector('markdown-area')
    if (!area) return null
    const value:string = area.value
    const start:number = area.selectionStart
    area.setSelectionRange(start, start + value.length)
    area.setRangeText('x')
    area.setRangeText('x', 0, 1, 'end')
    const command:FormatCommand = 'task-list'
    const changed:boolean = area.format(command)
    if (changed) area.format('bold')
    const active:FormatCommand[] = area.activeFormats()
    if (active.includes('bold')) area.format('bold')
    const form:HTMLFormElement|null = area.form
    const valid:boolean = area.checkValidity() && area.validity.valid
    area.setCustomValidity(valid && form ? '' : 'invalid')

    // @ts-expect-error value is a string
    area.value = 1
    // @ts-expect-error setSelectionRange takes offsets
    area.setSelectionRange('0', '1')
    // @ts-expect-error not a selection mode
    area.setRangeText('x', 0, 1, 'everything')
    // @ts-expect-error not a format command
    area.format('blink')
    // @ts-expect-error activeFormats takes no argument
    area.activeFormats('bold')
    // @ts-expect-error form is read-only
    area.form = null

    return area
}

export function fromCreate ():MarkdownAreaElement {
    const area = document.createElement('markdown-area')
    area.value = '# Hello'
    area.defaultValue = area.value
    area.name = 'body'
    const start:number = area.selectionStart
    const end:number = area.selectionEnd
    area.select()
    area.setSelectionRange(start, end)
    const labels:NodeList = area.labels
    let text:string = area.value
    // @ts-expect-error selectionEnd is a number
    text = area.selectionEnd
    if (labels.length && text) area.reportValidity()
    return area
}

export function hears (element:HTMLElement):void {
    element.addEventListener('markdown-area:formatchange', event => {
        const type:string = event.type
        // @ts-expect-error the event carries no detail
        return [type, event.detail]
    })
}

// A misspelt name falls back to the listener for any event, so the map
// itself is checked too.
export type FormatChange =
    HTMLElementEventMap['markdown-area:formatchange']

export function renders (
    client:typeof MarkdownArea,
    server:typeof ServerArea,
    element:typeof ElementOnly
):string[] {
    // @ts-expect-error the element module has no server render
    element.render({})
    return [client.render({}), server.renderParts({}).html]
}

export function hydrates (
    hydrate:typeof HydrateArea,
    generic:typeof GenericHydrateArea
):CustomElementConstructor[] {
    // @ts-expect-error the hydrate build has no server render
    hydrate.render({})
    // @ts-expect-error the hydrate build has no server render
    hydrate.renderParts({})
    // @ts-expect-error the generic hydrate build has none either
    generic.render({})
    // @ts-expect-error the generic hydrate build has none either
    generic.renderParts({})
    return [hydrate, generic]
}
