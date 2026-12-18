/**
 * Checks on the built package. Run with `npm run test:dist`, which
 * builds `dist/` first. Each load runs in a fresh Node process.
 */
import { test } from '@substrate-system/tapzero'

declare const process:{
    cwd():string;
    execPath:string;
    getBuiltinModule(id:string):any;
}

const PKG = '@substrate-system/markdown-area'
const { execFileSync } = process.getBuiltinModule('node:child_process')
const fs = process.getBuiltinModule('node:fs')
const cwd = process.cwd()

type Condition = 'import'|'require'

/** Run an ES module script; return the error text, or ''. */
function run (code:string, flags:string[] = []):string {
    try {
        execFileSync(
            process.execPath,
            [...flags, '--input-type=module', '-e', code],
            { cwd, stdio:'pipe' }
        )
        return ''
    } catch (err) {
        const stderr = String((err as { stderr:unknown }).stderr)
        return stderr.split('\n').find(l => l.includes('Error')) ?? stderr
    }
}

function load (spec:string, how:Condition):string {
    if (how === 'import') return run(`await import('${spec}')`)
    // A CommonJS consumer on a Node without require(esm)
    return run(
        "import { createRequire } from 'node:module'\n" +
        "createRequire(process.cwd() + '/package.json')" +
        `('${spec}')`,
        ['--no-experimental-require-module']
    )
}

/** Every `import` and `require` target in the exports map. */
function exportTargets ():[string, Condition][] {
    const pkg = JSON.parse(fs.readFileSync(`${cwd}/package.json`, 'utf8'))
    const modules:string[] = fs.readdirSync(`${cwd}/src`)
        .filter((f:string) => f.endsWith('.ts'))
        .map((f:string) => f.slice(0, -3))

    return Object.entries(pkg.exports).flatMap(([key, value]) => {
        if (typeof value === 'string') return []
        const subpaths = key.includes('*') ?
            modules.map(m => key.replace('*', m)) :
            [key]
        return subpaths.flatMap(sub => {
            return Object.keys(value as object).map(how => {
                const spec = PKG + sub.slice(1)
                return [spec, how] as [string, Condition]
            })
        })
    })
}

test('every import and require target in the exports map loads', t => {
    const errors = exportTargets()
        .map(([spec, how]) => {
            const err = load(spec, how)
            return err && `${how} ${spec}: ${err}`
        })
        .filter(Boolean)

    t.equal(errors.join('\n'), '', 'every target loads')
})

test('no CommonJS file requires an ESM sibling', t => {
    const bad = fs.readdirSync(`${cwd}/dist`)
        .filter((f:string) => f.endsWith('.cjs'))
        .filter((f:string) => {
            const code = fs.readFileSync(`${cwd}/dist/${f}`, 'utf8')
            return /require\(["']\.[^"']*\.js["']\)/.test(code)
        })

    t.equal(bad.join(', '), '', 'no relative require of a .js file')
})

for (const how of ['import', 'require'] as Condition[]) {
    for (const min of ['', '/min']) {
        const label = `${how}${min || ' (not minified)'}`
        const root = `${PKG}${min ? `${min}/index` : ''}`
        const livePreview = `${PKG}${min}/live-preview`
        const loader = how === 'import' ?
            `const root = await import('${root}')\n` +
            `const lp = await import('${livePreview}')\n` :
            "import { createRequire } from 'node:module'\n" +
            'const req = createRequire(' +
            "process.cwd() + '/package.json')\n" +
            `const root = req('${root}')\n` +
            `const lp = req('${livePreview}')\n`

        test(`${label}: the entries share one highlighter`, t => {
            const err = run(loader +
                'let calls = 0\n' +
                'root.useHighlighter({\n' +
                '    highlight: () => { calls++; return null }\n' +
                '})\n' +
                "lp.renderPreview('```js\\nx\\n```\\n')\n" +
                "if (calls !== 1) throw new Error('Error: not used')\n")

            t.equal(err, '', 'the root highlighter reaches live-preview')
        })
    }
}

// Prism core sets the global `Prism` when it is evaluated.
test('the main entry loads no Prism code', t => {
    const probe = (entry:string, expected:string) => run(
        `await import('${PKG}${entry}')\n` +
        `if (typeof globalThis.Prism !== '${expected}') ` +
        "throw new Error('Error: Prism')\n"
    )

    for (const min of ['', '/min']) {
        t.equal(probe(min ? '/min/index' : '', 'undefined'), '',
            `no Prism after loading ${min || 'the root'} entry`)
        t.equal(probe(`${min}/prism`, 'object'), '',
            `control: ${min || 'the root'} prism entry does load it`)
    }
})
