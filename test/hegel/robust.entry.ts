/**
 * Standalone entry for the robustness suite:
 *
 *   node test/hegel/build-browser.mjs test/hegel/robust.entry.ts |
 *       node ./scripts/tapout.mjs -t 3600000
 */
import { GLOBAL_TEST_RUNNER } from '@substrate-system/tapzero'
import 'microtags/render-support'
import '../../src/index.js'
import './robust.js'

declare global {
    interface Window {
        testsFinished:boolean;
    }
}

GLOBAL_TEST_RUNNER.onFinish(() => {
    window.testsFinished = true
})
