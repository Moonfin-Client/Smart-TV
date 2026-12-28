// Exercise the lazy platform boundary as seen by the server picker. The
// adapter's own checks cover the LAN search. Here only the local name answers.
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

let missing = true
registerHooks({
  resolve(spec, ctx, next) {
    if (spec === '@moonfin/platform-vidaa/discovery') {
      if (missing) throw new Error('missing discovery chunk')
      return next('../platform/vidaa/discovery.js', ctx)
    }
    if (spec.startsWith('.') && !/\.m?js$/.test(spec)) spec += '.js'
    return next(spec, ctx)
  },
})

process.env.REACT_APP_PLATFORM = 'vidaa'
const calls = []
const info = { ProductName: 'Jellyfin Server', Id: 'home', LocalAddress: 'https://media.example.org' }
globalThis.window = {
  location: { protocol: 'file:' },
  AbortController,
  fetch: async (url, options) => {
    calls.push([url, options.credentials])
    return { status: 200, text: async () => JSON.stringify(info) }
  },
}
const { discoverLocalServers, checkDiscoveredAddress } = await import('./serverDiscovery.js')
const found = []
let done = 0
const options = { searchLan: false, onFound: (server) => found.push(server), onDone: () => done++ }

// A failed chunk load leaves the picker usable for manual entry and a retry.
await new Promise((resolve) => {
  discoverLocalServers({ ...options, onDone: resolve })
})
assert.equal(calls.length, 0)
missing = false

// Leaving before the import resolves must not launch a second search or
// finish the next one early.
const cancel = discoverLocalServers(options)
cancel()
await new Promise((resolve) => {
  discoverLocalServers({ ...options, onDone: resolve })
})
assert.equal(done, 0)
assert.equal(found.length, 1)
assert.equal(found[0].published, info.LocalAddress)
assert.deepEqual(calls, [['http://jellyfin.local:8096/System/Info/Public', 'omit']])
assert.deepEqual(await checkDiscoveredAddress(found[0].published), info)
assert.deepEqual(calls[1], ['https://media.example.org/System/Info/Public', 'omit'])

process.env.REACT_APP_PLATFORM = 'webos'
assert.equal(await checkDiscoveredAddress(info.LocalAddress), null)
assert.equal(calls.length, 2)
console.log('serverDiscovery ok')
