/**
 * Build the CommonJS files (ADR-007).
 *
 * `node scripts/build-cjs.mjs` compiles `src/` to `dist/*.cjs`.
 * With `--min` it converts the minified ESM files, so it must run after
 * `build-esm:min`; both then share the same split between files.
 *
 * Each file `require`s its `.cjs` siblings, so there is one instance of
 * each module. `marked` is ESM-only and is bundled in.
 */
import { readdirSync } from 'node:fs'
import path from 'node:path'
import { build } from 'esbuild'

const min = process.argv.includes('--min')
const from = path.resolve(min ? 'dist' : 'src')
const suffix = min ? '.min.js' : '.ts'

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
        .filter(name => name.endsWith(suffix))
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
    minify: min,
    sourcemap: true,
    logLevel: 'warning'
})
