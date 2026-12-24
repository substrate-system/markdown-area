/**
 * Bundle a Hegel browser suite into one ES module on stdout, for tapout.
 *
 *   node test/hegel/build-browser.mjs test/hegel/browser.ts |
 *       npx tapout -t 14400000
 *
 * tapout serves only the bundle, so the engine's `.wasm` file, which the
 * browser entry fetches from `new URL(..., import.meta.url)`, would 404.
 * This inlines it as a data URL. tapout loads the bundle as a module
 * script, so the entry's top-level await works.
 *
 * The bundle runs the suite in an iframe on tapout's page. tapout's page
 * listens for `window` errors and ends the run at the first one, even
 * one a suite cancels, because it listens first. In a frame the suites'
 * own traps see their injected faults and cancel them. An error nothing
 * cancels still fails the run, as a page error.
 *
 * The element is also embedded as the string `ELEMENT_BUNDLE`, for the
 * suites that open fixture pages (`test/_fixture-page.ts`).
 *
 * Pass `-t`: with it, tapout's console-silence auto-finish waits for 80%
 * of the timeout, so a long silent shrink does not end the run early.
 * Every entry still sets `window.testsFinished` when tapzero finishes.
 */
import fs from 'node:fs'
import path from 'node:path'
import * as esbuild from 'esbuild'
import { elementBundle } from '../_element-bundle.mjs'

const WASM = 'libhegel-wasm32-unknown-unknown.wasm'
const URL_EXPR = `new URL("./${WASM}", import.meta.url)`

const inlineHegelWasm = {
    name: 'inline-hegel-wasm',
    setup (build) {
        const filter = /@hegeldev[\\/]hegel[\\/]dist[\\/]browser[\\/]index\.js$/
        build.onLoad({ filter }, async args => {
            const dir = path.dirname(args.path)
            const src = await fs.promises.readFile(args.path, 'utf8')
            if (!src.includes(URL_EXPR)) {
                throw new Error('Hegel browser entry changed: no wasm URL')
            }
            const wasm = await fs.promises.readFile(path.join(dir, WASM))
            const dataUrl = 'data:application/wasm;base64,' +
                wasm.toString('base64')
            return {
                contents: src.replace(URL_EXPR, `new URL("${dataUrl}")`),
                loader: 'js',
                resolveDir: dir,
            }
        })
    }
}

/**
 * Runs in the page: evaluate `code` as a module in a frame whose console
 * and `testsFinished` are the page's.
 */
async function runInFrame (code) {
    const frame = document.createElement('iframe')
    frame.style.cssText = 'width:1280px;height:720px;border:0'
    frame.srcdoc = '<!doctype html><meta charset="utf-8"><body></body>'
    const loaded = new Promise(resolve => { frame.onload = resolve })
    document.body.appendChild(frame)
    await loaded

    const inner = frame.contentWindow
    for (const name of ['log', 'info', 'debug', 'warn', 'error']) {
        inner.console[name] = (...args) => console[name](...args)
    }
    Object.defineProperty(inner, 'testsFinished', {
        get: () => window.testsFinished,
        set (done) { window.testsFinished = done }
    })
    const url = URL.createObjectURL(
        new Blob([code], { type: 'text/javascript' }))
    const script = inner.document.createElement('script')
    script.textContent = `import(${JSON.stringify(url)}).catch(err => {
        console.error('Error loading the suite:', err)
        window.testsFinished = true
    })`
    frame.focus()
    inner.document.body.appendChild(script)
}

const entry = process.argv[2]
if (!entry) throw new Error('usage: build-browser.mjs <entry.ts>')

const result = await esbuild.build({
    entryPoints: [entry],
    bundle: true,
    format: 'esm',
    platform: 'browser',
    target: 'es2022',
    define: { ELEMENT_BUNDLE: JSON.stringify(await elementBundle()) },
    loader: { '.css': 'text' },
    plugins: [inlineHegelWasm],
    write: false,
    logLevel: 'warning',
})
const suite = JSON.stringify(result.outputFiles[0].text)
process.stdout.write(`${runInFrame}\nawait runInFrame(${suite})\n`)
