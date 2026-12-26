// Silo's font bundle turned into blob URLs, and no fonts when it can't be read.
//   node --conditions=browser src/services/siloSubtitleFonts.check.mjs
import assert from 'node:assert/strict'
import { stubUnloadable } from '../../scripts/stubUnloadable.mjs'

stubUnloadable()
const { loadSiloFontUrls, releaseFontUrls } = await import('./siloSubtitleFonts.js')

const made = new Map()
URL.createObjectURL = (blob) => {
  const url = `blob:${made.size + 1}`
  made.set(url, blob)
  return url
}
URL.revokeObjectURL = (url) => made.delete(url)
const answer = (body, status = 200) => (globalThis.fetch = async () => new Response(JSON.stringify(body), { status }))
console.warn = () => {}

const bytes = Uint8Array.from([0, 1, 127, 128, 255])
const data = Buffer.from(bytes).toString('base64')
answer({ items: [{ name: 'a.ttf', data }, { name: 'b.otf', data: '' }] })
const urls = await loadSiloFontUrls('http://silo/fonts')
assert.equal(urls.length, 2)
assert.deepEqual(new Uint8Array(await made.get(urls[0]).arrayBuffer()), bytes)
releaseFontUrls(urls)
assert.equal(made.size, 0)

answer({}, 500)
assert.deepEqual(await loadSiloFontUrls('http://silo/fonts'), [])
answer({ items: [{ name: 'a.ttf', data }, { name: 'b.ttf', data: '%' }] })
assert.deepEqual(await loadSiloFontUrls('http://silo/fonts'), [])
assert.equal(made.size, 0, 'the fonts before a broken one are given back')
console.log('silo subtitle fonts ok')
process.exit(0)
