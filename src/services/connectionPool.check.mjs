// Self-check for the account each server is read with in merged libraries:
//   node --conditions=browser src/services/connectionPool.check.mjs
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const src = join(dirname(fileURLToPath(import.meta.url)), '..')
const STUBS = {
  'services/multiServerManager.js': 'export const getAllServersArray = async () => []; export const getActiveServer = async () => null',
  'services/jellyfinApi.js': 'export const createApiForServer = () => ({})',
  'services/parentalControls.js': 'export const withoutBlockedItems = (items) => items',
  'services/siloSession.js': 'export const profileProof = () => null; export const siloSessionOfAccount = () => null',
  'utils/mediaDedup.js': 'export const deduplicateMediaItems = (items) => items',
  'utils/mergedCopies.js': 'export const foldCopies = (items) => items',
  'utils/searchGroups.js': 'export const searchLibrary = () => []',
  'utils/shuffled.js': 'export const shuffled = (items) => items',
}
registerHooks({
  resolve(spec, ctx, next) {
    if ((spec.startsWith('.') || spec.startsWith('file:')) && !/\.(m?js|json)$/.test(spec)) spec += '.js'
    return next(spec, ctx)
  },
  load(url, ctx, next) {
    const rel = url.startsWith('file:') ? fileURLToPath(url).slice(src.length + 1) : ''
    if (STUBS[rel]) return { format: 'module', shortCircuit: true, source: STUBS[rel] }
    return next(url, ctx)
  },
})
const { oneAccountPerServer } = await import('./connectionPool.js')

const account = (serverId, userId, username, extra = {}) => ({ serverId, userId, username, accessToken: 't-' + userId, serverType: 'jellyfin', name: serverId, ...extra })
const active = account('a', 'kid', 'Kid')
const servers = [
  account('a', 'parent', 'Parent'), active,
  account('b', 'parent-b', 'Parent'), account('b', 'kid-b', 'KID'),
  account('c', 'only', 'Someone'),
  account('d', 'kid-d1', 'kid'), account('d', 'kid-d2', 'Kid'),
  account('e', 'kid-e', 'Kid', { accessToken: '' }), account('e', 'other-e', 'Other'),
  account('p', 'plex1', 'Plex', { serverType: 'plex' }), account('p', 'kid-p', 'Kid', { serverType: 'plex' }),
]
const picked = Object.fromEntries(oneAccountPerServer(servers, active).map((entry) => [entry.serverId, entry.userId]))
assert.equal(picked.a, 'kid', 'the active server reads as the signed-in account')
assert.equal(picked.b, 'kid-b', 'another Jellyfin server reads as the account with the viewer name, case ignored')
assert.equal(picked.c, 'only', 'no name match keeps the first saved account')
assert.equal(picked.d, 'kid-d1', 'two name matches keep the first saved account')
assert.equal(picked.e, 'other-e', 'a name match without a token keeps the first usable account')
assert.equal(picked.p, 'plex1', 'Plex keeps the first saved account')
console.log('connectionPool ok')
