// Silo artwork on Fire TV comes through the shell as a data URL; everything else loads as before.
//   node --conditions=browser src/utils/shellImage.check.mjs
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

const stub = (src) => `data:text/javascript,${encodeURIComponent(src)}`
globalThis.__vega = true
globalThis.__shellCalls = []
globalThis.__shellAnswer = null
registerHooks({
  resolve(spec, ctx, next) {
    if (/\/platform(\.js)?$/.test(spec)) return { url: stub('export const isVega = () => globalThis.__vega'), shortCircuit: true }
    if (spec === '@moonfin/platform-vega/bridge')
      return {
        url: stub(
          'export const requestThroughShell = async (url, opts) => { globalThis.__shellCalls.push([url, opts]); return globalThis.__shellAnswer(url) }'
        ),
        shortCircuit: true,
      }
    if (spec.startsWith('.') && !/\.m?js$/.test(spec)) spec += '.js'
    return next(spec, ctx)
  },
})
const { registerSiloServer, isOnSiloServer } = await import('./siloUrls.js')
const { shellImageSrc } = await import('./shellImage.js')

registerSiloServer('http://silo.lan:8090/')

// Only addresses under a registered Silo server count, not a look-alike host or a bare prefix.
assert.equal(isOnSiloServer('http://silo.lan:8090/api/v2/images/1?sig=x'), true)
assert.equal(isOnSiloServer('http://silo.lan:8090'), false)
assert.equal(isOnSiloServer('http://silo.lan:80901/img'), false)
assert.equal(isOnSiloServer('http://emby.lan:8096/Items/1/Images/Primary'), false)
assert.equal(isOnSiloServer(null), false)

// Anything the page can load itself answers null and never reaches the shell.
assert.equal(shellImageSrc('http://emby.lan:8096/Items/1/Images/Primary'), null)
globalThis.__vega = false
assert.equal(shellImageSrc('http://silo.lan:8090/img/1'), null)
globalThis.__vega = true
assert.equal(globalThis.__shellCalls.length, 0)

// A Silo picture is fetched as binary, once for callers asking at the same time.
globalThis.__shellAnswer = () => ({ status: 200, body: 'data:image/jpeg;base64,AAAA' })
const a = shellImageSrc('http://silo.lan:8090/img/1')
const b = shellImageSrc('http://silo.lan:8090/img/1')
assert.equal(a, b)
assert.equal(await a, 'data:image/jpeg;base64,AAAA')
assert.deepEqual(globalThis.__shellCalls, [['http://silo.lan:8090/img/1', { binary: true }]])

// A kept picture and trickplay tiles of the same sheet don't go back to the shell.
assert.equal(await shellImageSrc('http://silo.lan:8090/img/1'), 'data:image/jpeg;base64,AAAA')
assert.equal(await shellImageSrc('http://silo.lan:8090/img/1#320,180'), 'data:image/jpeg;base64,AAAA')
assert.equal(globalThis.__shellCalls.length, 1)

// Only the last four are kept.
for (const n of [2, 3, 4, 5]) await shellImageSrc(`http://silo.lan:8090/img/${n}`)
assert.equal(globalThis.__shellCalls.length, 5)
await shellImageSrc('http://silo.lan:8090/img/1')
assert.equal(globalThis.__shellCalls.length, 6)

// A failed answer, or one that isn't a picture (a proxy's HTML page), rejects and isn't kept.
globalThis.__shellAnswer = () => ({ status: 404, body: '' })
await assert.rejects(shellImageSrc('http://silo.lan:8090/img/6'), /Image loading failed/)
globalThis.__shellAnswer = () => ({ status: 200, body: 'data:text/html;base64,PGh0bWw+' })
await assert.rejects(shellImageSrc('http://silo.lan:8090/img/6'), /Image loading failed/)
globalThis.__shellAnswer = () => ({ status: 200, body: 'data:application/json;base64,e30=' })
await assert.rejects(shellImageSrc('http://silo.lan:8090/img/6'), /Image loading failed/)
assert.equal(globalThis.__shellCalls.length, 9)

// Untyped art still counts as a picture.
globalThis.__shellAnswer = () => ({ status: 200, body: 'data:application/octet-stream;base64,AAAA' })
assert.equal(await shellImageSrc('http://silo.lan:8090/img/7'), 'data:application/octet-stream;base64,AAAA')

console.log('shellImage: ok')
