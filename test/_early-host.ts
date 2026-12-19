/**
 * A host already in the page when the main module is imported. Import
 * this before `../src/index.js`; ES module order runs it first.
 */
const host = document.createElement('markdown-area')
host.id = 'pr-early'
host.textContent = 'early'
document.body.appendChild(host)
