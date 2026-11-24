# package name here
![tests](https://github.com/substrate-system/markdown-area/actions/workflows/nodejs.yml/badge.svg)
[![types](https://img.shields.io/npm/types/@substrate-system/markdown-area?style=flat-square)](README.md)
[![module](https://img.shields.io/badge/module-ESM%2FCJS-blue?style=flat-square)](README.md)
[![install size](https://flat.badgen.net/packagephobia/install/@substrate-system/markdown-area?cache-control=no-cache)](https://packagephobia.com/result?p=@substrate-system/markdown-area)
[![GZip size](https://flat.badgen.net/bundlephobia/minzip/@substrate-system/markdown-area)](https://bundlephobia.com/package/@substrate-system/markdown-area)
[![semantic versioning](https://img.shields.io/badge/semver-2.0.0-blue?logo=semver&style=flat-square)](https://semver.org/)
[![Common Changelog](https://nichoth.github.io/badge/common-changelog.svg)](./CHANGELOG.md)
[![license](https://img.shields.io/badge/license-Big_Time-blue?style=flat-square)](LICENSE)


Web component Markdown input, `markdown-area`.

[See a live demo](https://substrate-system.github.io/markdown-area/)

<details><summary><h2>Contents</h2></summary>
<!-- toc -->
</details>

## Install

Installation instructions

```sh
npm i -S @substrate-system/markdown-area
```

## Example

```ts
import '@substrate-system/markdown-area'
```

## API

This exposes ESM and common JS via
[package.json `exports` field](https://nodejs.org/api/packages.html#exports).

### ESM
```js
import '@substrate-system/markdown-area'
```

### Common JS
```js
require('@substrate-system/markdown-area')
```

### Props

#### `example`

A string prop. Attribute changes flow into the prop signal; prop writes
do not go back to the attribute.

### Events

#### `markdown-area:click`

Fired when the host element is clicked. Listen with:

```ts
import { Example } from '@substrate-system/markdown-area'

el.addEventListener(Example.TAG + ':click', ev => {
    // ...
})
```

## Server rendering

Import `microtags/render-support` once, then call `Example.render()`:

```ts
import 'microtags/render-support'
import { Example } from '@substrate-system/markdown-area'

const html = Example.render({ example: 'hello' })
```

The returned string is host markup that takes on its behavior in the
browser without being re-rendered.

Pass children as a string via the options object:

```ts
const html = Example.render(
    { example: 'hello' },
    { children: '<span>extra content</span>' }
)
```

## CSS

### Import CSS

```js
import '@substrate-system/markdown-area/css'
```

Or minified:
```js
import '@substrate-system/markdown-area/min/css'
```

### Customize CSS via some variables

```css
markdown-area {
    --example: pink;
}
```

### Avoid a flash of undefined content

The stylesheet hides `markdown-area` until the browser has defined
it, so you do not see unstyled markup while the JS loads.

That only covers this one element. If your page uses several custom
elements, hide the whole page until they are all ready, and reveal it
once:

```html
<html class="reduce-fouce">
```

```css
html.reduce-fouce { opacity: 0; }
```

```js
await Promise.race([
    Promise.allSettled([
        customElements.whenDefined('markdown-area')
    ]),
    // reveal anyway after two seconds
    new Promise(resolve => { setTimeout(resolve, 2000) })
])

document.documentElement.classList.remove('reduce-fouce')
```

Keep the timeout, and add a `<noscript>` override. Without both, a
component that fails to define leaves the page blank:

```html
<noscript>
    <style>html.reduce-fouce { opacity: 1 !important; }</style>
</noscript>
```

## Use
This calls the global function `customElements.define`. Just import, then use
the tag in your HTML.

### JS
```js
import '@substrate-system/markdown-area'
```

### HTML
```html
<div>
    <markdown-area></markdown-area>
</div>
```

### pre-built

This package exposes minified JS and CSS files too. Copy them to a location that is
accessible to your web server, then link to them in HTML.

#### copy
```sh
cp ./node_modules/@substrate-system/markdown-area/dist/index.min.js ./public/markdown-area.min.js
cp ./node_modules/@substrate-system/markdown-area/dist/index.min.css ./public/markdown-area.css
```

#### HTML
```html
<head>
    <link rel="stylesheet" href="./markdown-area.css">
</head>
<body>
    <!-- ... -->
    <script type="module" src="./markdown-area.min.js"></script>
</body>
```
