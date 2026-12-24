/**
 * Bundle the fixture-page suite to stdout, for tapout.
 *
 *   node test/build-pages.mjs | node scripts/tapout.mjs -t 60000
 *
 * Two bundles: the element as a string (`test/_element-bundle.mjs`),
 * then the suite (`test/pages.ts`) with that string embedded as the
 * constant `ELEMENT_BUNDLE`. The fixture page loads the element as
 * a classic script inside the iframe, so the element runs in the page's
 * own realm. Modeled on `test/build-hydrate.mjs`.
 */
import * as esbuild from 'esbuild'
import { elementBundle } from './_element-bundle.mjs'

await esbuild.build({
    entryPoints: ['./test/pages.ts'],
    bundle: true,
    define: { ELEMENT_BUNDLE: JSON.stringify(await elementBundle()) },
    loader: { '.css': 'text' },
    logLevel: 'warning'
})
