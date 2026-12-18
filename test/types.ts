// Type-level test, checked by `npm run test:types` (tsc --noEmit) and
// never run. Each `@ts-expect-error` line must be an error, so this
// file fails to check if `MarkdownAreaElement` collapses to `any`.
import type { MarkdownAreaElement } from '../src/index.js'

export function fromQuery ():MarkdownAreaElement|null {
    const area = document.querySelector('markdown-area')
    if (!area) return null
    const value:string = area.value
    const start:number = area.selectionStart
    area.setSelectionRange(start, start + value.length)
    area.setRangeText('x')
    area.setRangeText('x', 0, 1, 'end')
    const form:HTMLFormElement|null = area.form
    const valid:boolean = area.checkValidity() && area.validity.valid
    area.setCustomValidity(valid && form ? '' : 'invalid')

    // @ts-expect-error value is a string
    area.value = 1
    // @ts-expect-error setSelectionRange takes offsets
    area.setSelectionRange('0', '1')
    // @ts-expect-error not a selection mode
    area.setRangeText('x', 0, 1, 'everything')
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
