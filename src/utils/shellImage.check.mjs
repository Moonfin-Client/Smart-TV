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

// Once settled it asks again next time, and a failed or non-image answer rejects.
globalThis.__shellAnswer = () => ({ status: 404, body: 'not found' })
await assert.rejects(shellImageSrc('http://silo.lan:8090/img/1'), /Image loading failed/)
globalThis.__shellAnswer = () => ({ status: 200, body: '<html>' })
await assert.rejects(shellImageSrc('http://silo.lan:8090/img/2'), /Image loading failed/)
assert.equal(globalThis.__shellCalls.length, 3)

console.log('shellImage: ok')
