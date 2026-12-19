/**
 * The page's signal engine for the generic suite: alien-signals,
 * registered with microtags before the generic entry is imported.
 * Import this first in the suite.
 */
import * as alien from 'alien-signals'
import { signals } from 'microtags/signals/alien'

signals(alien)
