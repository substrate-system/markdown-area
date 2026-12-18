/**
 * Run tapout on the test bundle read from stdin, sharing its port.
 *
 * tapout always serves on port 8123, so a run started while another
 * worktree's run holds the port dies with EADDRINUSE before any test
 * runs. This waits while something answers on the port, then starts
 * tapout, and starts it again if another run took the port first. A
 * test failure is never retried. The arguments are tapout's.
 *
 *   esbuild ./test/index.ts --bundle | node scripts/tapout.mjs -t 60000
 */
import { spawn } from 'node:child_process'
import { connect } from 'node:net'
import { constants } from 'node:os'
import { fileURLToPath } from 'node:url'
import { setTimeout as sleep } from 'node:timers/promises'

const PORT = 8123
const POLL_MS = 2000
/** How long to wait for the port in all, before failing. */
const MAX_WAIT_MS = 30 * 60 * 1000
/** What node prints when tapout's server cannot listen. */
const PORT_TAKEN = new RegExp(`listen EADDRINUSE.*:${PORT}\\b`)

const cli = fileURLToPath(
    import.meta.resolve('@substrate-system/tapout/cli')
)

/** Whether something accepts connections on the port. */
function portInUse () {
    return new Promise(resolve => {
        const socket = connect({ port: PORT, host: 'localhost' })
        socket.setTimeout(1000, () => {
            socket.destroy()
            resolve(false)
        })
        socket.once('connect', () => {
            socket.destroy()
            resolve(true)
        })
        socket.once('error', () => resolve(false))
    })
}

let child = null

for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
    process.once(signal, () => {
        child?.kill(signal)
        process.exit(128 + constants.signals[signal])
    })
}

/**
 * One tapout run. Its stdout is this process's; its stderr is copied
 * through, and the start of it is kept to see why the run ended.
 */
function run (bundle) {
    return new Promise(resolve => {
        child = spawn(process.execPath, [cli, ...process.argv.slice(2)], {
            stdio: ['pipe', 'inherit', 'pipe']
        })
        let head = ''
        child.stderr.on('data', chunk => {
            if (head.length < 16384) head += chunk
            process.stderr.write(chunk)
        })
        // tapout can exit before it reads all of its input
        child.stdin.on('error', () => {})
        child.stdin.end(bundle)
        child.on('close', code => {
            child = null
            resolve({
                code: code ?? 1,
                portTaken: code !== 0 && PORT_TAKEN.test(head)
            })
        })
    })
}

function giveUp () {
    console.error(`# port ${PORT} was still in use after ` +
        `${MAX_WAIT_MS / 60000} minutes`)
    process.exit(1)
}

const chunks = []
for await (const chunk of process.stdin) chunks.push(chunk)
const bundle = Buffer.concat(chunks)
// A failed build gives no bundle; tapout would fail it after the wait.
if (!bundle.toString().trim()) {
    console.error('No test code provided via stdin')
    process.exit(1)
}
const deadline = Date.now() + MAX_WAIT_MS

for (;;) {
    let noted = false
    while (await portInUse()) {
        if (Date.now() > deadline) giveUp()
        if (!noted) {
            console.error(`# port ${PORT} is in use, waiting for it`)
            noted = true
        }
        await sleep(POLL_MS)
    }

    const { code, portTaken } = await run(bundle)
    if (!portTaken) {
        process.exitCode = code
        break
    }
    if (Date.now() > deadline) giveUp()
    console.error(`# another run took port ${PORT} first, trying again`)
    await sleep(POLL_MS)
}
