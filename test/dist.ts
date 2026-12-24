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

function load (spec:string, how:Condition, flags:string[] = []):string {
    if (how === 'import') return run(`await import('${spec}')`, flags)
    // A CommonJS consumer on a Node without require(esm)
    return run(
        "import { createRequire } from 'node:module'\n" +
        "createRequire(process.cwd() + '/package.json')" +
        `('${spec}')`,
        ['--no-experimental-require-module', ...flags]
    )
}

type Target = string|{ [condition:string]:Target }

/** The server build is not minified (ADR-031). */
const SERVER_ENTRIES = ['server', 'generic-server']

/**
 * Every way to load a subpath in the exports map: a specifier, how it is
 * loaded, and the condition Node is given for it. A pattern does not
 * cover a subpath that has a key of its own.
 */
function exportTargets ():{ spec:string, how:Condition, flags:string[] }[] {
    const pkg = JSON.parse(fs.readFileSync(`${cwd}/package.json`, 'utf8'))
    const modules:string[] = fs.readdirSync(`${cwd}/src`)
        .filter((f:string) => f.endsWith('.ts'))
        .map((f:string) => f.slice(0, -3))

    return Object.entries(pkg.exports as Record<string, Target>)
        .filter(([, value]) => typeof value !== 'string')
        .flatMap(([key, value]) => {
            const subpaths = key.includes('*') ?
                modules
                    .filter(m => {
                        return key !== './min/*' ||
                            !SERVER_ENTRIES.includes(m)
                    })
                    .map(m => key.replace('*', m))
                    .filter(sub => !(sub in pkg.exports)) :
                [key]
            const loads = Object.entries(value).flatMap(([name, target]) => {
                if (name === 'types') return []
                if (name === 'import' || name === 'require') {
                    return [{ how:name as Condition, flags:[] as string[] }]
                }
                const flags = name === 'node' ? [] : [`--conditions=${name}`]
                const hows = typeof target === 'object' &&
                    'require' in target ?
                    ['import', 'require'] :
                    ['import']
                return hows.map(how => ({ how:how as Condition, flags }))
            })
            return subpaths.flatMap(sub => loads.map(entry => {
                return { spec:PKG + sub.slice(1), ...entry }
            }))
        })
}

test('every import and require target in the exports map loads', t => {
    const errors = exportTargets()
        .map(({ spec, how, flags }) => {
            const err = load(spec, how, flags)
            return err && `${how} ${spec} ${flags.join(' ')}: ${err}`
        })
        .filter(Boolean)

    t.equal(errors.join('\n'), '', 'every target loads')
})

/**
 * The errors TypeScript gives for a file of this package's consumer, and
 * for the declarations it takes from here. The file is not on disk.
 */
function typeErrors (name:string, code:string, customConditions:string[]) {
    const { createRequire } = process.getBuiltinModule('node:module')
    const ts = createRequire(`${cwd}/package.json`)('typescript')
    const file = `${cwd}/${name}`
    const options = {
        module:ts.ModuleKind.Node16,
        target:ts.ScriptTarget.ES2022,
        lib:['lib.es2022.d.ts', 'lib.dom.d.ts', 'lib.dom.iterable.d.ts'],
        types:[],
        strict:true,
        noEmit:true,
        customConditions,
    }
    const host = ts.createCompilerHost(options)
    const { fileExists, readFile, getSourceFile } = host
    host.fileExists = (path:string) => path === file || fileExists(path)
    host.readFile = (path:string) => path === file ? code : readFile(path)
    host.getSourceFile = (path:string, ...rest:unknown[]) => {
        return path === file ?
            ts.createSourceFile(path, code, rest[0]) :
            getSourceFile(path, ...rest)
    }
    const program = ts.createProgram([file], options, host)
    return ts.getPreEmitDiagnostics(program)
        .filter((d:any) => !d.file?.fileName.includes('/node_modules/'))
        .map((d:any) => {
            const text = ts.flattenDiagnosticMessageText(d.messageText, ' ')
            return `${d.file?.fileName ?? ''} TS${d.code}: ${text}`
        })
        .join('\n')
}

// `module: node16` lets no CommonJS file import an ES module's types.
test('the types of each format compile under `module: node16`', t => {
    const use = 'const html:string = MarkdownArea.render({})\n' +
        "const command:FormatCommand = 'bold'\n" +
        'export { html, command }\n'
    const named = (spec:string) => 'import { MarkdownArea, ' +
        `type FormatCommand } from '${spec}'\n` + use
    const required = (spec:string) => `import m = require('${spec}')\n` +
        'export const html:string = m.MarkdownArea.render({})\n' +
        "export const command:m.FormatCommand = 'bold'\n"

    for (const spec of [PKG, `${PKG}/generic`]) {
        for (const conditions of [[], ['workerd']]) {
            const label = `${spec} ${conditions.join()}`
            t.equal(typeErrors('_consumer.mts', named(spec), conditions), '',
                `${label}: an ES module imports it`)
            t.equal(typeErrors('_consumer.cts', named(spec), conditions), '',
                `${label}: a CommonJS file imports it`)
            t.equal(
                typeErrors('_consumer.cts', required(spec), conditions), '',
                `${label}: a CommonJS file requires it`
            )
        }
    }
})

test('every CommonJS file has CommonJS types', t => {
    const specs = exportTargets()
        .filter(({ how, flags }) => how === 'require' && !flags.length)
        .map(({ spec }) => spec)
    const code = specs
        .map((spec, i) => `import m${i} = require('${spec}')\n` +
            `export type T${i} = keyof typeof m${i}\n`)
        .join('')

    t.ok(specs.length > 2, 'control: there are some')
    t.equal(typeErrors('_consumer.cts', code, []), '', 'they all compile')
})

const NOT_EXPORTED = 'ERR_PACKAGE_PATH_NOT_EXPORTED'

test('the minified files are ESM only', t => {
    for (const name of ['index', 'generic', 'hydrate', 'generic-hydrate']) {
        const spec = `${PKG}/min/${name}`
        t.equal(load(spec, 'import'), '', `${spec} can be imported`)
        t.ok(load(spec, 'require').includes(NOT_EXPORTED),
            `${spec} has no CommonJS file to require`)
    }
})

// The root and `/generic` paths have a CommonJS file, the server build's.
test('the client and hydrate builds are ESM only', t => {
    for (const name of ['index', 'hydrate', 'generic-hydrate']) {
        const spec = `${PKG}/${name}`
        t.equal(load(spec, 'import'), '', `${spec} can be imported`)
        t.ok(load(spec, 'require').includes(NOT_EXPORTED),
            `${spec} has no CommonJS file to require`)
    }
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
    // The minified files are ESM only.
    for (const min of how === 'import' ? ['', '/min'] : ['']) {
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

// microtags throws when a page registers a second, different engine.
// The `/min` files bundle their own copy, so only the others can share.
test('the main entry runs on Preact signals', t => {
    t.equal(run(
        `await import('${PKG}')\n` +
        "const { signals } = await import('microtags/signals/preact')\n" +
        "signals(await import('@preact/signals-core'))\n"
    ), '', 'the ES module entry shares the page\'s Preact signals')

    t.equal(run(
        "import { createRequire } from 'node:module'\n" +
        "const req = createRequire(process.cwd() + '/package.json')\n" +
        `req('${PKG}')\n` +
        "req('microtags/signals/preact')" +
        ".signals(req('@preact/signals-core'))\n",
        ['--no-experimental-require-module']
    ), '', 'the CommonJS entry shares the page\'s Preact signals')
})

const ALIEN_ESM =
    "const { signals } = await import('microtags/signals/alien')\n" +
    "signals(await import('alien-signals'))\n"

/** Run an ES module script; return what it prints. */
function output (code:string, flags:string[] = []):string {
    return String(execFileSync(
        process.execPath,
        [...flags, '--input-type=module', '-e', code],
        { cwd, stdio:'pipe' }
    )).trim()
}

const printNames = (entry:string) => `const m = await import('${entry}')\n` +
    'console.log(JSON.stringify(Object.keys(m).sort()))\n'

// A page on alien-signals cannot take the default entry, which registers
// Preact signals; `/generic` registers nothing and runs on the page's.
test('a page on alien-signals uses the generic entry', t => {
    t.ok(run(ALIEN_ESM + `await import('${PKG}')\n`),
        'the default entry fails to load after alien-signals')

    t.equal(run(ALIEN_ESM + `await import('${PKG}/generic')\n`), '',
        'the ES module generic entry loads after alien-signals')

    t.equal(run(
        "import { createRequire } from 'node:module'\n" +
        "const req = createRequire(process.cwd() + '/package.json')\n" +
        "req('microtags/signals/alien').signals(req('alien-signals'))\n" +
        `req('${PKG}/generic')\n`,
        ['--no-experimental-require-module']
    ), '', 'the CommonJS generic entry loads after alien-signals')

    const names = output(printNames(PKG))
    t.ok(JSON.parse(names).includes('MarkdownArea'),
        'control: the default entry exports the element')
    t.equal(output(ALIEN_ESM + printNames(`${PKG}/generic`)), names,
        'the generic entry exports the same names')
})

// Export conditions pick a build. Node adds `node` and either `import` or
// `require` to the ones it is given.
const BUILDS:Record<string, string[]> = {
    'no condition':[],
    workerd:['--conditions=workerd'],
    browser:['--conditions=browser'],
    hydrate:['--conditions=hydrate'],
}
const RENDER_BUILDS = ['no condition', 'workerd', 'browser']
const SERVER_BUILDS = ['no condition', 'workerd']
const NO_REQUIRE_ESM = '--no-experimental-require-module'
const REQUIRE = "import { createRequire } from 'node:module'\n" +
    "const req = createRequire(process.cwd() + '/package.json')\n"

/** Renders with both statics, and nothing but the entry imported. */
const PRINT_RENDERED =
    "const options = { attrs:{ name:'a' }, children:'hi **you**' }\n" +
    'const html = MarkdownArea.render({}, options)\n' +
    'const parts = MarkdownArea.renderParts({}, options)\n' +
    'console.log(JSON.stringify([\n' +
    "    html.replace(/<[^>]+>/g, ''), html.startsWith('<markdown-area '),\n" +
    "    parts.tag, parts.attrs.name, parts.html.replace(/<[^>]+>/g, '')\n" +
    ']))\n'
const RENDERED = JSON.stringify(
    ['hi **you**', true, 'markdown-area', 'a', 'hi **you**']
)

for (const name of RENDER_BUILDS) {
    test(`${name}: the entries render with no other import`, t => {
        for (const entry of [PKG, `${PKG}/generic`]) {
            t.equal(output(
                `const { MarkdownArea } = await import('${entry}')\n` +
                PRINT_RENDERED,
                BUILDS[name]
            ), RENDERED, `${entry} renders`)
        }
    })
}

for (const [name, flags] of Object.entries(BUILDS)) {
    test(`${name}: only the default entry registers an engine`, t => {
        t.equal(run(
            `await import('${PKG}')\n` +
            "const { signals } = await import('microtags/signals/preact')\n" +
            "signals(await import('@preact/signals-core'))\n",
            flags
        ), '', 'the default entry runs on Preact signals')
        t.ok(run(`await import('${PKG}')\n` + ALIEN_ESM, flags)
            .includes('two signal engines'),
        'the default entry has registered an engine')
        t.equal(run(`await import('${PKG}/generic')\n` + ALIEN_ESM, flags),
            '', 'the generic entry has registered none')
    })
}

for (const name of SERVER_BUILDS) {
    test(`${name}: requiring the entries works`, t => {
        for (const entry of [PKG, `${PKG}/generic`]) {
            t.equal(output(
                REQUIRE +
                `const { MarkdownArea } = req('${entry}')\n` +
                PRINT_RENDERED,
                [NO_REQUIRE_ESM, ...BUILDS[name]]
            ), RENDERED, `${entry} renders`)
        }
    })
}

test('Workers and Node get the server build, browsers the client', t => {
    for (const entry of [PKG, `${PKG}/generic`]) {
        const resolved = (...conditions:string[]) => output(
            `console.log(import.meta.resolve('${entry}'))`,
            conditions.map(name => `--conditions=${name}`)
        )
        const server = resolved()
        t.notEqual(resolved('browser'), server,
            `${entry}: a browser gets a build of its own`)
        t.equal(resolved('workerd'), server,
            `${entry}: a Worker gets the server build`)
        // Wrangler resolves with both.
        t.equal(resolved('workerd', 'browser'), server,
            `${entry}: \`workerd\` wins over \`browser\``)
        t.equal(resolved('hydrate', 'browser'), resolved('hydrate'),
            `${entry}: \`hydrate\` wins over \`browser\``)
        t.equal(resolved('workerd', 'hydrate'), server,
            `${entry}: \`workerd\` wins over \`hydrate\``)
    }
})

/** Prints whether an entry brought any server render code along. */
const printRenderCode = (entry:string) =>
    `const { MarkdownArea } = await import('${entry}')\n` +
    'console.log(JSON.stringify([\n' +
    "    'render' in MarkdownArea, 'renderParts' in MarkdownArea,\n" +
    "    Symbol.for('microtags.render') in globalThis,\n" +
    "    Symbol.for('microtags.renderParts') in globalThis\n" +
    ']))\n'
const NO_RENDER_CODE = JSON.stringify([false, false, false, false])

test('the element module carries no server render code', t => {
    t.equal(output(printRenderCode(`${PKG}/element`)), NO_RENDER_CODE,
        'no statics and no render support registered')
})

test('hydrate: the entries carry no server render code', t => {
    for (const entry of [PKG, `${PKG}/generic`]) {
        t.equal(output(printRenderCode(entry)),
            JSON.stringify([true, true, true, true]),
            `control: the server build of ${entry} does`)
        t.equal(output(printRenderCode(entry), BUILDS.hydrate),
            NO_RENDER_CODE,
            `${entry} has no statics and registers no render support`)
        t.equal(output(printNames(entry), BUILDS.hydrate),
            output(printNames(entry)),
            `${entry} exports the same names as the server build`)
    }
})

/**
 * A script that loads `spec` and prints the Preact runtime files that it
 * runs: those loaded from the `preact` package, and those bundled into a
 * loaded file, which its source map lists.
 */
function printPreactFiles (spec:string, how:Condition):string {
    return "import { createRequire, registerHooks } from 'node:module'\n" +
        "import { existsSync, readFileSync } from 'node:fs'\n" +
        "import { fileURLToPath } from 'node:url'\n" +
        'const files = []\n' +
        'registerHooks({ load (url, context, next) {\n' +
        "    if (url.startsWith('file:')) files.push(fileURLToPath(url))\n" +
        '    return next(url, context)\n' +
        '} })\n' +
        (how === 'import' ?
            `await import('${spec}')\n` :
            "createRequire(process.cwd() + '/package.json')" +
                `('${spec}')\n`) +
        "const bundled = files.map(file => file + '.map')\n" +
        '    .filter(map => existsSync(map))\n' +
        "    .flatMap(map => JSON.parse(readFileSync(map, 'utf8')).sources)\n" +
        'console.log([...files, ...bundled]\n' +
        "    .filter(file => file.includes('node_modules/preact/'))\n" +
        "    .join('\\n'))\n"
}

// `@preact/signals` needs the Preact runtime, `@preact/signals-core`
// does not (ADR-029).
test('importing the main entry does not load the Preact runtime', t => {
    t.ok(output(printPreactFiles('@preact/signals', 'import')),
        'control: `@preact/signals` does load it')
    t.equal(output(printPreactFiles(PKG, 'import')), '',
        'no Preact after importing the root entry')
    t.equal(output(printPreactFiles(`${PKG}/min/index`, 'import')), '',
        'no Preact after importing the minified entry')
})

test('requiring the main entry does not load the Preact runtime', t => {
    t.ok(output(printPreactFiles('@preact/signals', 'require')),
        'control: `@preact/signals` does load it')
    t.equal(output(printPreactFiles(PKG, 'require')), '',
        'no Preact after requiring the root entry')
})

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
