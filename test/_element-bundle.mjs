/**
 * The element (`src/index.ts`) as one classic script, for the constant
 * `ELEMENT_BUNDLE` that `test/_fixture-page.ts` loads in each fixture
 * page. A build script embeds it with esbuild's `define`.
 */
import * as esbuild from 'esbuild'

/** Bundle the element, and resolve to the code as a string. */
export async function elementBundle () {
    const result = await esbuild.build({
        entryPoints: ['./src/index.ts'],
        bundle: true,
        format: 'iife',
        write: false,
        loader: { '.css': 'text' },
        logLevel: 'warning'
    })
    return result.outputFiles[0].text
}
