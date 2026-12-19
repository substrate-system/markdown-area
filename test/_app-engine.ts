/**
 * The app's own signal engine, registered the way a Preact SPA does it:
 * `@preact/signals` handed to microtags before any component module is
 * imported. Import this first in the suite.
 */
import * as preactSignals from '@preact/signals'
import { signals } from 'microtags/signals/preact'

export const appSignals = signals(preactSignals)
