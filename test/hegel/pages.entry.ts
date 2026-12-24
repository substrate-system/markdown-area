/**
 * Standalone entry for the Trusted Types twin suite:
 *   node test/hegel/build-browser.mjs test/hegel/pages.entry.ts |
 *       node ./scripts/tapout.mjs -t 3600000
 */
import { GLOBAL_TEST_RUNNER } from '@substrate-system/tapzero'
import './pages.js'

declare global {
    interface Window {
        testsFinished:boolean;
    }
}

GLOBAL_TEST_RUNNER.onFinish(() => {
    window.testsFinished = true
})
