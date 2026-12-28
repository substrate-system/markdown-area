// Deterministic reproductions of the findings of ./real-input.mjs.
// Each case is an explicit op list run through real Chromium input on
// a <markdown-area> and on a <textarea>, then checked. A case that
// prints "not ok" is an open finding.
//
//   npm run prop:real-input:repro
//   ONLY=BUG-IME-UNDO npm run prop:real-input:repro
//   VERBOSE=1 prints both traces.
//
// BUG-*: contract violations. QUIRK-*: Chromium contenteditable
// behavior the component does not (and arguably need not) correct; the
// case documents it and passes while the quirk is present.
import {
    openBrowser, runBoth, check, printTraces,
} from './real-input.mjs'

const last = trace => trace[trace.length - 1]

const sameValue = (md, ta) => last(md).value === last(ta).value ?
    null :
    `markdown-area ${JSON.stringify(last(md).value)}, textarea ` +
        JSON.stringify(last(ta).value)

const cases = [
    {
        id: 'BUG-MAX-TAIL',
        about: 'maxlength drops the end of the value, not the excess ' +
            'of the input',
        kase: {
            initial: 'ab',
            maxlength: 3,
            ops: [{ t: 'range', s: 0, e: 0 }, { t: 'type', text: 'xy' }],
        },
        // textarea: "xab" (the "y" is refused)
        expect: sameValue,
    },
    {
        id: 'BUG-MAX-IME',
        about: 'maxlength truncates a composition in progress and ' +
            'leaves the IME wedged',
        kase: {
            initial: 'ab',
            maxlength: 3,
            ops: [
                {
                    t: 'ime',
                    steps: ['k', 'ka'],
                    end: 'commit',
                    commit: 'か'
                },
                { t: 'type', text: 'z' },
            ],
        },
        expect: (md, ta) => sameValue(md, ta) ??
            (last(md).composing ? 'composition never ended' : null),
    },
    {
        id: 'BUG-IME-UNDO',
        about: 'one composition is several undo steps, and undo shows ' +
            'preedit text',
        kase: {
            initial: 'ab',
            maxlength: null,
            ops: [
                {
                    t: 'ime',
                    steps: ['k', 'ka'],
                    end: 'commit',
                    commit: 'か'
                },
                { t: 'undo' },
            ],
        },
        // textarea: undo gives "ab"
        expect: (md, ta) => sameValue(md, ta),
    },
    {
        id: 'BUG-IME-DUP-STEP',
        about: 'a repeated preedit pushes an equal undo step: undo ' +
            'fires input and changes nothing',
        kase: {
            initial: 'a',
            maxlength: null,
            ops: [
                {
                    t: 'ime',
                    steps: ['n', 'n'],
                    end: 'commit',
                    commit: 'か'
                },
                { t: 'undo' }, { t: 'undo' }, { t: 'undo' },
            ],
        },
        expect: (md, ta, kase) => {
            const f = check(kase, md, ta).find(x =>
                x.kind.startsWith('input-no-change'))
            return f ? `op ${f.op}: ${f.msg}` : null
        },
    },
    {
        id: 'BUG-IME-ENTER',
        about: 'Enter right after a composition commit at the end ' +
            'inserts two newlines (line-end <br> restored late)',
        kase: {
            initial: '',
            maxlength: null,
            ops: [{
                t: 'seq',
                ops: [
                    { t: 'ime', steps: ['k'], end: 'commit', commit: 'か' },
                    { t: 'key', key: 'Enter' },
                ]
            }],
        },
        // textarea: "か\n"
        expect: sameValue,
    },
    {
        id: 'BUG-RESTYLE-IN-COMPOSITION',
        about: 'a re-style already scheduled runs during the next ' +
            'composition and breaks it',
        kase: {
            initial: '**b** c',
            maxlength: null,
            ops: [
                { t: 'range', s: 2, e: 2 },
                {
                    t: 'seq',
                    ops: [
                        { t: 'key', key: 'Enter' },
                        // The pause lets the frame the Enter scheduled run
                        // while the composition is open.
                        {
                            t: 'ime',
                            steps: ['k'],
                            pause: 60,
                            end: 'commit',
                            commit: 'か'
                        },
                    ]
                },
            ],
        },
        // textarea: "**\nかb** c"
        expect: sameValue,
    },
    {
        id: 'BUG-INSERTTEXT-NEWLINE',
        about: 'a multi-line Input.insertText (IME commit, dictation) ' +
            'loses its newlines and fires duplicate input events',
        kase: {
            initial: 'ab',
            maxlength: null,
            ops: [{ t: 'insert', text: 'x\ny' }],
        },
        // textarea: "abx\ny"
        expect: sameValue,
    },
    {
        id: 'QUIRK-WORD-MOVE',
        about: 'Alt+ArrowLeft stops at a different word boundary than ' +
            'in a textarea',
        quirk: true,
        kase: {
            initial: 'a\n',
            maxlength: null,
            ops: [
                { t: 'type', text: '+' },
                { t: 'key', key: 'Alt+ArrowLeft' },
                { t: 'key', key: 'Alt+ArrowLeft' },
            ],
        },
        expect: (md, ta) => last(md).selStart === last(ta).selStart ?
            null :
            `markdown-area caret ${last(md).selStart}, textarea ` +
                last(ta).selStart,
    },
    {
        id: 'QUIRK-FONT-IN-COMPOSITION',
        about: 'composing over a selection of styled spans makes ' +
            'Chromium insert <font> until the composition ends',
        quirk: true,
        kase: {
            initial: '`c` d',
            maxlength: null,
            ops: [
                { t: 'key', key: 'Meta+KeyA' },
                { t: 'ime', steps: ['k'], end: 'open' },
            ],
        },
        expect: md => (last(md).health ?? []).join('; ') || null,
    },
]

const h = await openBrowser()
let failed = 0
try {
    for (const c of cases) {
        if (process.env.ONLY && process.env.ONLY !== c.id) continue
        const { md, ta } = await runBoth(h, c.kase)
        if (process.env.VERBOSE) printTraces(c.kase, md, ta)
        const problem = c.expect(md, ta, c.kase)
        if (c.quirk) {
            console.log(`ok - ${c.id}: ${c.about}` +
                (problem ? ` (present: ${problem})` : ' (not present)'))
            continue
        }
        if (problem) {
            failed++
            console.log(`not ok - ${c.id}: ${c.about}\n    ${problem}`)
        } else {
            console.log(`ok - ${c.id}: ${c.about}`)
        }
    }
} finally {
    await h.browser.close()
}
console.log(`\n${failed} open finding(s)`)
process.exitCode = failed ? 1 : 0
