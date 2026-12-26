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
const { api, setServer, setAuth, setServerType } = await import('../../services/jellyfinApi.js')
const { getApiForItem } = await import('../../services/connectionPool.js')
const { getStore } = await import('../../state/store.js')
const { canDeleteItem, deleteAction } = await import('./itemDeletion.js')

// Both servers have the same username and item id. Neither proves account ownership.
const active = 'https://active.test'
const origin = 'https://origin.test/media'
const calls = []
let status = 204
globalThis.fetch = async (url, options) => {
  if (options.method === 'POST' && url.endsWith('/Sessions/Capabilities/Full')) return new Response(null, { status: 204 })
  assert.equal(options.redirect, 'error')
  calls.push([options.method, url, options.headers.Authorization.includes('origin-token')])
  return new Response(null, { status })
}
const store = getStore()
const signIn = (url, userId, token) => {
  setServer(url)
  setAuth(userId, token)
  store.authenticated = true
  store.userId = userId
  store.user = { Id: userId, Name: 'Viewer' }
}
signIn(active, 'viewer', 'active-token')
const item = { Id: 'shared-id', CanDelete: true, _serverId: 'other', _serverUrl: origin, _serverAccessToken: 'origin-token', _serverUserId: 'remote' }
const account = { serverId: 'other', url: origin, name: 'Other', username: 'Viewer', userId: 'remote', accessToken: 'origin-token' }
store.servers = [account]
const page = { api: getApiForItem(item), srv: origin, token: item._serverAccessToken, gen: 1 }
const local = { api, srv: active, token: 'active-token' }
const plain = { Id: item.Id, CanDelete: true }
const switches = []
const switchUser = (saved, id) => switches.push([saved.serverId, saved.userId, id])
let closed = 0
const onDeleted = () => closed++
assert.equal(deleteAction(page, { ...item, _serverUrl: active }), null)
assert.equal(deleteAction(page, { ...item, _serverAccessToken: 'another-token' }), null)
assert.equal(deleteAction(local, item), null)
assert.equal(deleteAction(page, { ...item, _serverType: 'plex' }), null)
assert.equal(deleteAction(page, { ...item, _serverType: 'silo' }), null)
const prompt = deleteAction(page, item, onDeleted, switchUser)
assert.equal(prompt.remove, undefined)
assert.equal(prompt.serverName, 'Other')
assert.equal(prompt.username, 'Viewer')
for (const accounts of [
  [],
  [{ ...account, serverId: 'different' }],
  [{ ...account, accessToken: 'rotated' }],
  [{ ...account, userId: 'other' }],
]) {
  store.servers = accounts
  assert.ok(!canDeleteItem(page, item))
  assert.throws(prompt.switchUser)
}
store.servers = [account]
setAuth('other-viewer', 'active-token')
assert.throws(prompt.switchUser)
setAuth('viewer', 'active-token')
assert.deepEqual(switches, [])

// The XHR polyfill cannot prevent a redirect. Plex has its own transport.
const nativeRequest = globalThis.Request
globalThis.Request = (await import('whatwg-fetch')).Request
assert.ok(!canDeleteItem(page, item))
assert.ok(!canDeleteItem(local, plain))
await assert.rejects(api.deleteItem(item.Id), /redirect/)
await assert.rejects(page.api.deleteItem(item.Id), /redirect/)
setServerType('plex')
for (const Type of ['Movie', 'Playlist', 'BoxSet']) {
  assert.ok(deleteAction(local, { ...plain, Type }).remove)
}
assert.ok(!canDeleteItem(page, item))
setServerType('jellyfin')
globalThis.Request = nativeRequest
assert.deepEqual(calls, [])

const removeLocal = deleteAction(local, plain, onDeleted).remove
await removeLocal()
assert.deepEqual(calls.splice(0), [['DELETE', active + '/Items/shared-id', false]])
assert.equal(closed, 1)

// Choosing Switch User never deletes, even if the switch succeeds.
prompt.switchUser()
assert.deepEqual(switches, [['other', 'remote', 'shared-id']])
signIn(origin, account.userId, account.accessToken)
assert.throws(prompt.switchUser)
await assert.rejects(removeLocal)
assert.deepEqual(calls, [])

// A fresh confirmation on the signed-in origin works for both tagged and reloaded items.
const expected = ['DELETE', origin + '/Items/shared-id', true]
const reloaded = { api, srv: origin, token: account.accessToken }
await deleteAction(reloaded, plain, onDeleted).remove()
assert.deepEqual(calls.splice(0), [expected])
const { remove } = deleteAction(page, item, onDeleted)
await remove()
assert.deepEqual(calls.splice(0), [expected])
assert.equal(closed, 3)
status = 404
await assert.rejects(remove, { status: 404 })
assert.deepEqual(calls.splice(0), [expected])
status = 204
const inFlight = remove()
page.gen++
await inFlight
assert.deepEqual(calls.splice(0), [expected])
const pick = deleteAction(page, item, onDeleted)
page.actTarget = { Id: 'new-pick' }
await pick.remove()
assert.deepEqual(calls.splice(0), [expected])
assert.equal(closed, 3)

setAuth('other-viewer', account.accessToken)
await assert.rejects(remove)
setAuth(account.userId, 'replacement-token')
await assert.rejects(remove)
setAuth(account.userId, account.accessToken)
setServer(active)
await assert.rejects(remove)
assert.equal(closed, 3)
assert.deepEqual(calls, [])
console.log('itemDeletion ok')
