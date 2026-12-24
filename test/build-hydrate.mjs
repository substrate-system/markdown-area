/**
 * Bundle the hydrate suite to stdout, for tapout. Needs a built `dist/`.
 *
 *   node test/build-hydrate.mjs | node scripts/tapout.mjs -t 60000
 *
 * Node resolves the package to its server build, which renders the
 * markup the page starts with. The suite's own import of the package
 * resolves with the `hydrate` condition, as in a consumer's bundler.
 */
import * as esbuild from 'esbuild'
import { MarkdownArea } from '@substrate-system/markdown-area'

const value = '# Hello\n\n**bold** & <b>\n\n- one\n- `two`\n\n' +
    '```js\nlet a\n```\n'
const markup = MarkdownArea.render({}, {
    attrs: { id: 'hy-server', name: 'body' },
    children: value
})

await esbuild.build({
    entryPoints: ['./test/hydrate.ts'],
    bundle: true,
    conditions: ['hydrate'],
    define: {
        SERVER_VALUE: JSON.stringify(value),
        SERVER_MARKUP: JSON.stringify(markup)
    },
    logLevel: 'warning'
})
