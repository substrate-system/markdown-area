import { test } from '@substrate-system/tapzero'
import { probeFence } from '../src/fence-probe.js'

test('probeFence: finds a fenced code block at any nesting depth', t => {
    for (const value of ['```\n- code', '> ~~~\n> - code',
        '- ```\n  - code']) {
        t.equal(probeFence(value, value.length), true, value)
    }
})

test('probeFence: rejects indented code and text outside a fence', t => {
    for (const value of ['    ```', '- item', '```\na\n```\n\n- item']) {
        t.equal(probeFence(value, value.length), false, value)
    }
})

test('probeFence: ignores private-use characters already in the text', t => {
    const value = '```\n\ue000\ue001\n```\n\n- item'
    t.equal(probeFence(value, value.indexOf('\ue000')), true, 'inside')
    t.equal(probeFence(value, value.length), false, 'outside')
})
