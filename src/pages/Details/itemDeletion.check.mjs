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
const { deleteAction } = await import('./itemDeletion.js')

// Both servers have an item with the same id. A rejection must never retry on the signed-in server.
const active = 'https://active.test'
const origin = 'https://origin.test/media'
const calls = []
let status = 204
globalThis.fetch = async (url, options) => {
  assert.equal(options.redirect, 'error')
  calls.push([options.method, url, options.headers.Authorization.includes('origin-token')])
  return new Response(null, { status })
}
setAuth('viewer', 'active-token')
setServer(active)
const item = { Id: 'shared-id', _serverUrl: origin, _serverAccessToken: 'origin-token', _serverUserId: 'viewer' }
const page = { api: getApiForItem(item), srv: origin, token: item._serverAccessToken }
await assert.rejects(deleteAction(page, { ...item, _serverUrl: active }))
await assert.rejects(deleteAction(page, { ...item, _serverAccessToken: 'another-token' }))
const remove = deleteAction(page, item)
// Reusing the page while confirmation is open must not retarget the pending action.
page.api = api
page.srv = active
const expected = ['DELETE', origin + '/Items/shared-id', true]
await remove()
assert.deepEqual(calls.splice(0), [expected])
status = 404
await assert.rejects(remove, { status: 404 })
assert.deepEqual(calls.splice(0), [expected])

status = 204
const local = { api, srv: active, token: 'active-token' }
const removeLocal = deleteAction(local, { Id: item.Id })
await removeLocal()
assert.deepEqual(calls.splice(0), [['DELETE', active + '/Items/shared-id', false]])
await assert.rejects(deleteAction(local, { Id: item.Id, _serverUrl: origin }))
setServer(origin)
await assert.rejects(removeLocal)
assert.deepEqual(calls, [])
console.log('itemDeletion ok')
