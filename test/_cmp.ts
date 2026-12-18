import * as orig from './_orig/live-preview.js'
import * as now from '../src/live-preview.js'

const pairs:[string, string][] = [
    ['\n<e>\n--\n- - \n\n', '|\n<e>\n--\n- - \n\n'],
    ['|\n<a>\n--\n<', '\n<a>\n--\n<'],
]
for (const [a, b] of pairs) {
    for (const [name, m] of [['orig', orig], ['now', now]] as const) {
        const inc = m.rerenderSegments(a, m.renderSegments(a), b)
        const full = m.renderSegments(b)
        console.log(name, JSON.stringify(b),
            JSON.stringify(inc) === JSON.stringify(full) ? 'same' : 'DIFFERS')
        if (name === 'now') {
            console.log(inc.map(s => s.html))
            console.log(full.map(s => s.html))
        }
    }
}
