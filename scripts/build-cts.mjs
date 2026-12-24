/**
 * Write the types of the CommonJS files (ADR-031): a `.d.cts` next to
 * each `dist/*.cjs`, made from the `.d.ts` that `tsc` wrote. The package
 * is `"type": "module"`, so TypeScript reads a `.d.ts` as an ES module,
 * which `module: node16` does not let a CommonJS file import.
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'

const dist = path.resolve('dist')

/**
 * Point sibling imports at the `.cjs` files. The types of the
 * dependencies are ES modules, which a CommonJS declaration can import
 * only as types and with a resolution mode.
 */
function toCommonJS (types) {
    return types
        .replace(/^((?:import|export)\b.*'\.\/[^']+)\.js';$/gm, "$1.cjs';")
        .replace(
            /^import (?:type )?(.+ from '[^.'][^']*');$/gm,
            "import type $1 with { 'resolution-mode': 'import' };"
        )
}

for (const file of readdirSync(dist).filter(f => f.endsWith('.cjs'))) {
    const name = path.join(dist, file.slice(0, -'.cjs'.length))
    writeFileSync(
        `${name}.d.cts`,
        toCommonJS(readFileSync(`${name}.d.ts`, 'utf8'))
    )
}
