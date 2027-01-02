// node --conditions=browser src/services/plexDeletion.check.mjs
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

registerHooks({
  resolve(spec, ctx, next) {
    if (spec.startsWith('@moonfin/platform-')) spec = new URL(spec.replace('@moonfin/platform-', '../platform/') + '.js', import.meta.url).href
    if (spec.startsWith('.') && !/\.(m?js|json)$/.test(spec)) spec += '.js'
    return next(spec, ctx)
  },
  load(url, ctx, next) {
    return next(url, url.endsWith('.json') ? { ...ctx, importAttributes: { type: 'json' } } : ctx)
  },
})
const { api, setServer, setServerType, setAuth } = await import('./jellyfinApi.js')
const { canDeleteItem, deleteAction } = await import('../pages/Details/itemDeletion.js')
const { corsFreeFetch } = await import('./secureFetch.js')

const srv = 'https://plex.test'
const token = 'test-user'
setServer(srv)
setServerType('plex')
setAuth('viewer', token)
const page = { api, srv, token }
const item = { Id: '42', CanDelete: true }
const calls = []
let webRequests = 0
globalThis.fetch = async () => {
  webRequests++
  throw new TypeError('Blocked by CORS')
}
let redirectOn
const listeners = {}
const postMessage = (raw) => {
  const { type, payload } = JSON.parse(raw)
  assert.equal(type, 'HTTP_REQUEST')
  const { id, url, method, redirect } = payload
  const target = new URL(url)
  assert.equal(target.origin, srv)
  calls.push([method, target.pathname, redirect])
  const blocked = method === redirectOn
  const status = blocked ? 307 : method === 'GET' ? 200 : 204
  const body = JSON.stringify({ MediaContainer: { Metadata: [{ type: 'movie' }] } })
  const answer = { id, status, body, headers: blocked ? { location: 'https://other.test/' } : {} }
  const event = window.__MOONFIN_XBOX__ ? 'moonfin:xbox' : 'moonfin:vega'
  listeners[event]({ detail: { v: 1, type: 'HTTP_RESPONSE', payload: answer } })
}
globalThis.window = {
  addEventListener: (event, listener) => { listeners[event] = listener },
  chrome: { webview: { postMessage } },
  ReactNativeWebView: { postMessage },
  __MOONFIN_XBOX__: { v: 1, rejectRedirects: true },
}
const read = ['GET', '/library/metadata/42', 'error']
const remove = ['DELETE', '/library/metadata/42', 'error']
const action = deleteAction(page, item, () => {})
await action.remove()
assert.deepEqual(calls.splice(0), [read, remove])
for (const method of ['GET', 'DELETE']) {
  redirectOn = method
  await assert.rejects(action.remove, { status: 307 })
  assert.deepEqual(calls.splice(0), method === 'GET' ? [read] : [read, remove])
}
redirectOn = null

// An older Xbox host and Vega's XHR relay still support ordinary browsing.
// Neither can be trusted to reject redirects before sending the next request.
delete window.__MOONFIN_XBOX__.rejectRedirects
for (const platform of ['xbox', 'vega']) {
  if (platform === 'vega') {
    delete window.__MOONFIN_XBOX__
    window.__MOONFIN_VEGA__ = { v: 1 }
  }
  assert.ok(!canDeleteItem(page, item))
  await assert.rejects(api.deleteItem(item.Id), /redirect/)
  await corsFreeFetch(srv + '/library/sections')
  assert.deepEqual(calls.splice(0), [['GET', '/library/sections', undefined]])
}
assert.equal(webRequests, 0)
console.log('plexDeletion ok')
