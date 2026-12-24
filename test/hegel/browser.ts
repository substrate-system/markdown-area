/**
 * Hegel property suites that run in the browser (the element).
 * Run with `npm run test:hegel:browser` (tapout, port 8123).
 */
import { GLOBAL_TEST_RUNNER } from '@substrate-system/tapzero'
import 'microtags/render-support'
import './restyle.js'
import './form.js'
import './commands.js'
import './lifecycle.js'
import './input.js'
import './machine.js'
import './robust.js'
import './pages.js'

declare global {
    interface Window {
        testsFinished:boolean;
    }
}

GLOBAL_TEST_RUNNER.onFinish(() => {
    window.testsFinished = true
})
