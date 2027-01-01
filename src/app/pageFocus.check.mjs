// PageStack focuses a new page before a lazy one has loaded, so a lazy page has to ask for focus itself.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8')
const pages = [...read('../routes.js').matchAll(/import\('\.\/(pages\/[^']+)'\)/g)].map((m) => m[1])
assert.ok(pages.length, 'no lazy pages found in routes.js')
assert.deepEqual(pages.filter((page) => !read(`../${page}`).includes('.setFocus(')), [], 'these lazy pages never ask for focus')
