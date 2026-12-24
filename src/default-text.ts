/**
 * The rules for a default value written as markup, shared by the element,
 * which reads one, and the server render, which writes one.
 */

// First child of server markup whose text starts with a newline: the
// render already dropped the markup's one, so this one is content.
export const TRIMMED_MARK = 'md-trimmed'

export function normalizeNewlines (value:string):string {
    return value.replace(/\r\n/g, '\n').replace(/\r/g, '\n')
}

/** As the HTML parser does for a textarea, drop one leading newline. */
export function normalizeAndTrim (value:string):string {
    return normalizeNewlines(value).replace(/^\n/, '')
}
