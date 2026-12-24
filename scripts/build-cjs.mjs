/**
 * Build the CommonJS files (ADR-007, ADR-031): the server entries and
 * the modules they share, from `src/` to `dist/*.cjs`. The client and
 * hydrate builds are ESM only, so their entries are left out.
 *
 * Each file `require`s its `.cjs` siblings, so there is one instance of
 * each module. `marked` is ESM-only and is bundled in.
 */
import { readdirSync } from 'node:fs'
import path from 'node:path'
import { build } from 'esbuild'

const from = path.resolve('src')

/** The entries of the client and hydrate builds. */
const esmOnly = [
    'index.ts',
    'generic.ts',
    'hydrate.ts',
    'generic-hydrate.ts'
]

/** Keep sibling imports as `require`s of the matching `.cjs` file. */
const cjsSiblings = {
    name: 'cjs-siblings',
    setup (builder) {
        builder.onResolve({ filter: /^\.\// }, args => {
            if (args.resolveDir !== from) return
            return {
                path: args.path.replace(/\.js$/, '.cjs'),
                external: true
            }
        })
    }
}

await build({
    entryPoints: readdirSync(from)
        .filter(name => name.endsWith('.ts'))
        .filter(name => !esmOnly.includes(name))
        .map(name => path.join(from, name)),
    bundle: true,
    format: 'cjs',
    platform: 'node',
    external: ['microtags', 'prismjs', '@preact/signals-core'],
    plugins: [cjsSiblings],
    outdir: 'dist',
    outExtension: { '.js': '.cjs' },
    tsconfig: 'tsconfig.build.json',
    keepNames: true,
    sourcemap: true,
    logLevel: 'warning'
})
