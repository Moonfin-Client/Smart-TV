// node --conditions=browser src/pages/Details/itemDeletion.check.mjs
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

registerHooks({
  resolve(spec, ctx, next) {
    if (spec.startsWith('.') && !/\.(m?js|json)$/.test(spec)) spec += '.js'
    return next(spec, ctx)
  },
  load(url, ctx, next) {
    return next(url, url.endsWith('.json') ? { ...ctx, importAttributes: { type: 'json' } } : ctx)
  },
})
const { api, setServer, setAuth } = await import('../../services/jellyfinApi.js')
const { getApiForItem } = await import('../../services/connectionPool.js')
const { getStore } = await import('../../state/store.js')
const { all } = await import('../../state/settings.js')
const { canDeleteItem, deleteAction } = await import('./itemDeletion.js')

// Both servers have an item with the same id. A rejection must never retry on the signed-in server.
const active = 'https://active.test'
const origin = 'https://origin.test/media'
const calls = []
let status = 204
let pin = false
let onPinRead = () => {}
let pinReads = 0
globalThis.fetch = async (url, options) => {
  if (options.method === 'POST' && url.endsWith('/Sessions/Capabilities/Full')) return new Response(null, { status: 204 })
  if (url === origin + '/Moonfin/Pin' && options.method === 'GET') {
    pinReads++
    onPinRead()
    if (!options.headers.Authorization.includes('origin-token')) return new Response(null, { status: 401 })
    return typeof pin === 'number' ? new Response(null, { status: pin }) : Response.json({ enabled: pin })
  }
  assert.equal(options.redirect, 'error')
  calls.push([options.method, url, options.headers.Authorization.includes('origin-token')])
  return new Response(null, { status })
}
setAuth('viewer', 'active-token')
setServer(active)
const item = { Id: 'shared-id', CanDelete: true, _serverUrl: origin, _serverAccessToken: 'origin-token', _serverUserId: 'remote' }
const account = { url: origin, username: 'Viewer', userId: 'remote', accessToken: 'origin-token' }
const store = getStore()
store.authenticated = true
store.userId = 'viewer'
store.user = { Id: 'viewer', Name: 'viewer' }
store.servers = [account]
const page = { api: getApiForItem(item), srv: origin, token: item._serverAccessToken, gen: 1 }
let closed = 0
const onDeleted = () => closed++
await assert.rejects(deleteAction(page, { ...item, _serverUrl: active }))
await assert.rejects(deleteAction(page, { ...item, _serverAccessToken: 'another-token' }))
// A fallback user may have permission to delete even when the current viewer doesn't.
assert.ok(canDeleteItem(page, item))
const remove = deleteAction(page, item, onDeleted)
for (const accounts of [
  [],
  [{ ...account, username: 'Administrator' }],
  [account, { ...account, userId: 'another' }],
  [{ ...account, accessToken: 'rotated' }],
  [{ ...account, userId: 'other' }],
]) {
  store.servers = accounts
  assert.ok(!canDeleteItem(page, item))
  await assert.rejects(remove)
}
store.servers = [account]
const settings = all()
const previousPins = settings.userPins
settings.userPins = { remote: { enabled: true } }
await assert.rejects(remove)
settings.userPins = previousPins
assert.equal(pinReads, 0)
for (const reply of [true, 503]) {
  pin = reply
  await assert.rejects(remove)
}
pin = false
onPinRead = () => { store.servers = [] }
await assert.rejects(remove)
onPinRead = () => {}
store.servers = [account]
assert.deepEqual(calls, [])

// The legacy polyfill uses XHR, which cannot refuse a redirect before it happens.
const nativeRequest = globalThis.Request
globalThis.Request = (await import('whatwg-fetch')).Request
assert.ok(!canDeleteItem(page, item))
await assert.rejects(remove)
await assert.rejects(api.deleteItem(item.Id), /redirect/)
await assert.rejects(page.api.deleteItem(item.Id), /redirect/)
globalThis.Request = nativeRequest
assert.deepEqual(calls, [])
pin = 404 // Plain Jellyfin without Moonfin's PIN endpoint.
const expected = ['DELETE', origin + '/Items/shared-id', true]
await remove()
assert.deepEqual(calls.splice(0), [expected])
assert.equal(closed, 1)
pin = false
const remote = { ...page }
// Reusing the page while confirmation is open must not retarget the pending action.
page.api = api
page.srv = active
page.gen++
await remove()
assert.deepEqual(calls.splice(0), [expected])
assert.equal(closed, 1)
const pick = deleteAction(remote, item, onDeleted)
remote.actTarget = { Id: 'new-pick' }
await pick()
assert.deepEqual(calls.splice(0), [expected])
assert.equal(closed, 1)
status = 404
await assert.rejects(remove, { status: 404 })
assert.deepEqual(calls.splice(0), [expected])

status = 204
const local = { api, srv: active, token: 'active-token' }
const removeLocal = deleteAction(local, { Id: item.Id, CanDelete: true }, onDeleted)
await removeLocal()
assert.deepEqual(calls.splice(0), [['DELETE', active + '/Items/shared-id', false]])
await assert.rejects(deleteAction(local, { Id: item.Id, CanDelete: true, _serverUrl: origin }))
assert.equal(closed, 2)

// The captured origin client still has its original credentials when the active viewer changes.
const pending = deleteAction(remote, item, onDeleted)
setAuth('other-viewer', 'active-token')
await assert.rejects(pending)
setAuth('viewer', 'replacement-token')
await assert.rejects(pending)
setAuth('viewer', 'active-token')
setServer(origin)
await assert.rejects(pending)
await assert.rejects(removeLocal)
assert.equal(closed, 2)
assert.deepEqual(calls, [])
console.log('itemDeletion ok')
