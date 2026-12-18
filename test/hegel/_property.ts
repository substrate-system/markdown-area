/**
 * Shared runner for the Hegel property suites.
 *
 * Each property is its own tapzero test, so one failing property does not
 * stop the others. Hegel prints the shrunk counterexample and the
 * `reproduceFailure` blob to stderr (Node) or `console.error` (browser);
 * the TAP line carries the error message.
 *
 * Case counts: `HEGEL_CASES` (Node env) scales every property. A property
 * may ask for a multiple of the base with `weight`.
 */
import * as hegel from '@hegeldev/hegel'
import { test } from '@substrate-system/tapzero'

declare const process:{ env:Record<string, string|undefined> }|undefined

const envCases = typeof process === 'undefined' ?
    undefined :
    process.env.HEGEL_CASES

/** Base number of test cases per property. */
export const BASE_CASES = envCases ? Number(envCases) : 1000

export interface PropertyOptions {
    /** Multiplier on BASE_CASES (default 1). */
    weight?:number;
    settings?:hegel.Settings;
}

function describe (err:unknown):string {
    if (err instanceof Error) return err.message
    return String(err)
}

/** Register a synchronous Hegel property as a tapzero test. */
export function property (
    name:string,
    fn:(tc:hegel.TestCase) => void,
    opts:PropertyOptions = {}
):void {
    test(name, t => {
        const testCases = Math.max(1, Math.round(
            BASE_CASES * (opts.weight ?? 1)
        ))
        try {
            hegel.test(fn, { testCases, ...opts.settings })
            t.ok(true, `${name} (${testCases} cases)`)
        } catch (err) {
            t.fail(`${name}: ${describe(err)}`)
        }
    })
}

/** Register an async Hegel property as a tapzero test. */
export function propertyAsync (
    name:string,
    fn:(tc:hegel.TestCase) => Promise<void>,
    opts:PropertyOptions = {}
):void {
    test(name, async t => {
        const testCases = Math.max(1, Math.round(
            BASE_CASES * (opts.weight ?? 1)
        ))
        try {
            await hegel.testAsync(fn, { testCases, ...opts.settings })
            t.ok(true, `${name} (${testCases} cases)`)
        } catch (err) {
            t.fail(`${name}: ${describe(err)}`)
        }
    })
}

/** Throw with both values shown, for string and JSON comparisons. */
export function assertEqual<T> (actual:T, expected:T, what:string):void {
    const a = JSON.stringify(actual)
    const e = JSON.stringify(expected)
    if (a !== e) {
        throw new Error(`${what}: expected ${e}, got ${a}`)
    }
}

export function assert (cond:unknown, msg:string):asserts cond {
    if (!cond) throw new Error(msg)
}
