/**
 * A host already in the page when the default entry is imported, on a
 * page that registered no signal engine. Import this before
 * `../src/index.js`; ES module order runs it first.
 */
document.body.appendChild(Object.assign(
    document.createElement('markdown-area'),
    { id:'ix-early', textContent:'early' }
))
