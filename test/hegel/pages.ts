/**
 * Hegel property for the element on a page that enforces Trusted Types:
 * a host there and its twin on a plain page show the same text.
 *
 * Browser only. Run alone with
 *   node test/hegel/build-browser.mjs test/hegel/pages.entry.ts |
 *       node ./scripts/tapout.mjs -t 3600000
 *
 * The hosts live on fixture pages (`test/_fixture-page.ts`), where the
 * element runs in the page's own realm and so under the page's policy.
 * This module does not import the element. The two pages are opened once
 * and stay open; every case removes its own hosts in a `finally`, because
 * Hegel reruns the body while shrinking.
 */
import {
    nextFrame,
    openPage,
    type FixturePage,
    type MdArea,
} from '../_fixture-page.js'
import { propertyAsync, assertEqual } from './_property.js'
import { markdown } from './_generators.js'

interface Pages {
    enforcing:FixturePage;
    plain:FixturePage;
}

let opened:Promise<Pages>|undefined

async function openBoth ():Promise<Pages> {
    const enforcing = await openPage({
        csp:"require-trusted-types-for 'script'"
    })
    const plain = await openPage()
    return { enforcing, plain }
}

/** The two pages, opened by the first case that asks for them. */
function bothPages ():Promise<Pages> {
    opened ??= openBoth()
    return opened
}

/** A connected host whose default value is `value`. */
function addHost (page:FixturePage, value:string):MdArea {
    const host = page.doc.createElement('markdown-area') as MdArea
    // Not `innerHTML`: that is a violation on the enforcing page.
    host.textContent = value
    page.doc.body.appendChild(host)
    return host
}

propertyAsync(
    'a host under Trusted Types has the value and text of its plain twin',
    async tc => {
        const value = tc.draw(markdown, 'value')
        const { enforcing, plain } = await bothPages()
        const hosts:MdArea[] = []

        try {
            const host = addHost(enforcing, value)
            hosts.push(host)
            const twin = addHost(plain, value)
            hosts.push(twin)
            await nextFrame()

            assertEqual(host.value, twin.value, 'value')
            assertEqual(host.textContent, twin.textContent, 'textContent')
            assertEqual(enforcing.errors, [], 'errors on the page')
            assertEqual(enforcing.violations, [], 'violations on the page')
        } finally {
            hosts.forEach(host => host.remove())
        }
    },
    { weight:0.2 }
)
