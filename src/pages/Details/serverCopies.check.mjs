// Self-check for the copies the Server button switches between: node --conditions=browser src/pages/Details/serverCopies.check.mjs
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

const stub = (src) => `data:text/javascript,${encodeURIComponent(src)}`
const STUBS = {
  'services/mergedTitleReads': stub('export const findCopiesOf = async (item, except) => { globalThis.__except = except; return globalThis.__found }'),
  'services/connectionPool': stub("export const serverTags = (s) => ({ _serverId: s.serverId, _serverName: s.name, _serverUrl: s.url, _serverAccessToken: 't' })"),
  'services/multiServerManager': stub("export const hasMultipleServers = async () => true; export const getActiveServer = async () => ({ serverId: 'a', name: 'Den', url: 'http://a' })"),
}
registerHooks({
  resolve(spec, ctx, next) {
    const m = /\/(services\/mergedTitleReads|services\/connectionPool|services\/multiServerManager)(\.js)?$/.exec(spec)
    if (m) return { url: STUBS[m[1]], shortCircuit: true }
    if (spec.startsWith('.') && !/\.m?js$/.test(spec)) spec += '.js'
    return next(spec, ctx)
  },
})
const { loadServerCopies } = await import('./serverCopies.js')
const { forgetOpenedCopies, openedCopiesOf } = await import('../../utils/mergedCopies.js')

const on = { unifiedLibraryMode: true, mergeLibrariesByType: true }
const live = () => true
const movie = (id, server, extra) => ({ Id: id, Type: 'Movie', Name: 'Heat', ProviderIds: { Tmdb: '949' }, ...(server ? { _serverId: server, _serverName: server.toUpperCase(), _serverUrl: `http://${server}`, _serverAccessToken: 't' } : {}), ...extra })
const servers = (got) => [got.card, ...got.card._mergedCopies].map((c) => c._serverId)

// Merged libraries off, a Seerr-only title or no ids to match on: no button and no search.
globalThis.__found = [movie('9', 'b')]
assert.equal(await loadServerCopies(movie('1'), null, {}, live), null)
assert.equal(await loadServerCopies(movie('1', null, { _seerrMediaId: 949 }), null, on, live), null)
assert.equal(await loadServerCopies(movie('1', null, { ProviderIds: {} }), null, on, live), null)

// The signed-in server's item is named for it, and a copy found on another server is remembered.
let got = await loadServerCopies(movie('1'), null, on, live)
assert.deepEqual(servers(got), ['a', 'b'])
assert.equal(got.self._serverName, 'Den')
assert.deepEqual(globalThis.__except, ['a'])
assert.equal(openedCopiesOf('b', '9').length, 2)

// A merged card's copies are kept, and only the servers it left out are searched.
forgetOpenedCopies()
globalThis.__found = []
const card = movie('5', 'b', { _mergedCopies: [movie('6', 'c')] })
got = await loadServerCopies(movie('5', 'b'), card, on, live)
assert.deepEqual(servers(got), ['b', 'c'])
assert.deepEqual(globalThis.__except.sort(), ['b', 'c'])

// A page that has gone remembers nothing, and copies on one server alone give no button.
forgetOpenedCopies()
globalThis.__found = [movie('9', 'b')]
assert.equal(await loadServerCopies(movie('1'), null, on, () => false), null)
assert.deepEqual(openedCopiesOf('a', '1'), [])
globalThis.__found = [movie('2', 'a')]
assert.equal(await loadServerCopies(movie('1', 'a'), null, on, live), null)

console.log('serverCopies ok')
