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
assert.equal(page.api.deleteItem, undefined)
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

// The XHR polyfill cannot prevent a redirect, including on Plex.
const nativeRequest = globalThis.Request
globalThis.Request = (await import('whatwg-fetch')).Request
assert.ok(!canDeleteItem(page, item))
assert.ok(!canDeleteItem(local, plain))
await assert.rejects(api.deleteItem(item.Id), /redirect/)
setServerType('plex')
assert.ok(!canDeleteItem(local, plain))
await assert.rejects(api.deleteItem(item.Id), /redirect/)
assert.deepEqual(calls, [])

// On older LG TVs the bundled proxy returns a redirect without following it.
const proxy = []
globalThis.window = {
  PalmServiceBridge: class {
    cancel() {}
    call(uri, payload) {
      const { method, url } = JSON.parse(payload)
      proxy.push([method, new URL(url).pathname])
      const body = JSON.stringify({ MediaContainer: { Metadata: [{ type: 'movie' }] } })
      this.onservicecallback(JSON.stringify({ returnValue: true, status: method === 'GET' ? 200 : 307, body }))
    }
  },
}
await assert.rejects(deleteAction(local, plain, onDeleted).remove, { status: 307 })
assert.deepEqual(proxy, [['GET', '/library/metadata/shared-id'], ['DELETE', '/library/metadata/shared-id']])
assert.deepEqual(calls, [])
// Native fetch reports a blocked redirect as a network error. Never retry it through the proxy.
globalThis.Request = nativeRequest
const jellyfinFetch = globalThis.fetch
globalThis.fetch = async () => { throw new TypeError('Failed to fetch') }
await assert.rejects(api.deleteItem(plain.Id))
assert.equal(proxy.length, 2)
delete globalThis.window

// The Plex metadata lookup must not let a change of account retarget the DELETE.
let plexType = 'movie'
let switchDuringRead
globalThis.fetch = async (url, options) => {
  const { origin, pathname, searchParams } = new URL(url)
  assert.equal(origin, active)
  assert.equal(searchParams.get('X-Plex-Token'), 'active-token')
  assert.equal(options.redirect, 'error')
  calls.push([options.method, pathname])
  if (options.method === 'GET') {
    if (switchDuringRead) switchDuringRead()
    return Response.json({ MediaContainer: { Metadata: [{ type: plexType }] } })
  }
  return new Response(null, { status: 204 })
}
const lookup = ['GET', '/library/metadata/shared-id']
for (const change of [
  () => setServer('https://other.test'),
  () => setAuth('other-viewer', 'active-token'),
  () => setAuth('viewer', 'other-token'),
]) {
  switchDuringRead = change
  await assert.rejects(deleteAction(local, plain, onDeleted).remove, /account changed/)
  assert.deepEqual(calls.splice(0), [lookup])
  signIn(active, 'viewer', 'active-token')
}
switchDuringRead = null
// A tagged Plex item can still be deleted by its signed-in owner, never by the browsing client.
const tagged = { ...plain, _serverType: 'plex', _serverUrl: active, _serverUserId: 'viewer', _serverAccessToken: local.token }
const plexPage = { ...local, api: getApiForItem(tagged) }
assert.equal(plexPage.api.deleteItem, undefined)
assert.equal(deleteAction(plexPage, { ...tagged, _serverUserId: 'other' }), null)
await deleteAction(plexPage, tagged, () => {}).remove()
assert.deepEqual(calls.splice(0), [lookup, ['DELETE', '/library/metadata/shared-id']])
for (const [kind, path] of [['movie', '/library/metadata'], ['playlist', '/playlists'], ['collection', '/library/collections']]) {
  plexType = kind
  await deleteAction(local, plain, () => {}).remove()
  assert.deepEqual(calls.splice(0), [lookup, ['DELETE', path + '/shared-id']])
}
globalThis.fetch = jellyfinFetch
setServerType('jellyfin')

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

// Marquee must reconcile the deleted episode, never the next selection.
page.actTarget = item
const deleted = []
const pendingPick = deleteAction(page, item, (id) => deleted.push(id)).remove()
page.actTarget = { Id: 'next-pick' }
await pendingPick
assert.deepEqual(calls.splice(0), [expected])
assert.deepEqual(deleted, [item.Id])
assert.equal(page.actTarget.Id, 'next-pick')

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
