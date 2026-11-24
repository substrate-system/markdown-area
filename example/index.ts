import '../src/index.css'
import { Example } from '../src/index.js'

if (import.meta.env.DEV || import.meta.env.MODE !== 'production') {
    localStorage.setItem('DEBUG', 'markdown-area')
} else {
    localStorage.removeItem('DEBUG')
}

document.body.insertAdjacentHTML(
    'beforeend',
    '<markdown-area example="hello from JS"></markdown-area>'
)

const el = document.querySelector('markdown-area')
if (el) {
    el.addEventListener(Example.TAG + ':click', () => {
        console.log('click event fired')
    })
}

await Promise.race([
    Promise.allSettled([
        customElements.whenDefined('markdown-area')
    ]),
    new Promise(resolve => {
        setTimeout(resolve, 2000)
    })
])

document.documentElement.classList.remove('reduce-fouce')
