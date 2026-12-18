import { test } from '@substrate-system/tapzero'
import { fenceWindowEnd } from '../src/fence-window.js'

function ranges (parts:string[]):Array<{ start:number; end:number }> {
    let offset = 0
    return parts.map(part => {
        const start = offset
        offset += part.length
        return { start, end:offset }
    })
}

test('fenceWindowEnd: skips whitespace and ends after lookahead', t => {
    const parts = ['- item\n', '\n', 'heading\n', '\n', 'tail\n', 'end']
    const blocks = ranges(parts)
    t.equal(fenceWindowEnd(parts.join(''), blocks, 1), blocks[2].end)
})

test('fenceWindowEnd: skips mid-line ends and setext lookahead', t => {
    const parts = ['item\n', 'a', ' line\n', '===\n', 'text\n', 'end']
    const blocks = ranges(parts)
    t.equal(fenceWindowEnd(parts.join(''), blocks, 1), blocks[3].end)
})

test('fenceWindowEnd: uses the end of the value without lookahead', t => {
    const parts = ['- item\n', '\n']
    const value = parts.join('')
    const blocks = ranges(parts)
    t.equal(fenceWindowEnd(value, blocks, 1), value.length)
    t.equal(fenceWindowEnd(value, blocks, 2), value.length)
})
