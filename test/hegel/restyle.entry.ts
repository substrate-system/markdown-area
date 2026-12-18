/**
 * Standalone entry for the re-style suite:
 *   node test/hegel/build-browser.mjs test/hegel/restyle.entry.ts |
 *       node ./scripts/tapout.mjs -t 3600000
 */
import { GLOBAL_TEST_RUNNER } from '@substrate-system/tapzero'
import './restyle.js'

declare global {
    interface Window {
        testsFinished:boolean;
    }
}

GLOBAL_TEST_RUNNER.onFinish(() => {
    window.testsFinished = true
})
