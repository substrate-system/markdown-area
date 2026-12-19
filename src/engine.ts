/**
 * Registers Preact signals as the page's signal engine. The main entry
 * imports this before the element module, so the engine is in place
 * when `define()` upgrades hosts already in the page.
 */
import * as preact from '@preact/signals-core'
import { signals } from 'microtags/signals/preact'

signals(preact)
