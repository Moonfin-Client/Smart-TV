// Self-check for how a Moonbase room moves on to the next episode, against a room faked here:
//   node --conditions=browser src/services/siloWatchParty.check.mjs
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { stubUnloadable } from '../../scripts/stubUnloadable.mjs'

const room = { room_id: 'r', phase: 'playing', self_role: 'host', selected_content_id: 'e1', selection_revision: 1, generation: 1 }
const t = (globalThis.__t = { calls: [], autoPlay: true, lookup: null, push: null })
t.fetch = async (url, { method, body }) => {
  const path = url.split('/WatchParty')[1].split('?')[0]
  const data = body ? JSON.parse(body) : {}
  const answer = (json) => ({ ok: true, status: 200, text: async () => JSON.stringify(json) })
  if (path === '/Rooms') return answer({ room, token: 'k' })
  if (path.endsWith('/Events')) return new Promise((resolve) => (t.push = (next) => resolve(answer({ messages: [{ type: 'snapshot', room: Object.assign(room, next) }] }))))
  if (method === 'POST' && !path.endsWith('/Messages')) {
    const name = path.split('/').pop()
    t.calls.push(data.content_id ? `${name} ${data.content_id}` : name)
    room.generation++
    if (name === 'Stage') room.selected_content_id = data.content_id
    if (name === 'Start') Object.assign(room, { phase: 'playing', selection_revision: room.selection_revision + 1 })
    if (name === 'Stop') room.phase = 'lobby'
  }
  return answer({ room })
}
const EPISODES = ['e1', 'e2', 'e3'].map((Id, i) => ({ Id, Type: 'Episode', SeriesId: 's', ParentIndexNumber: 1, IndexNumber: i + 1 }))
t.api = {
  getItem: async (id) => EPISODES.find((e) => e.Id === id) || { Id: id, Type: 'Movie' },
  getEpisodes: async () => (await t.lookup, { Items: EPISODES }),
}
const STUBS = {
  './jellyfinApi': `export const api = __t.api, getApiKey = () => 'k', getServerType = () => 'jellyfin', getServerUrl = () => 'http://s', getUserId = () => 'u', createApiForServer = () => null`,
  './syncPlay': 'export const feedRoomMessage = () => {}, setRoomDriver = () => {}, getPlayer = () => null, setServerTimeOffset = () => {}',
  './moonbaseEndpoint': `export const isSiloLogin = () => false, moonbaseEndpoint = async () => ({ base: 'http://s', fetch: __t.fetch })`,
  '../state/settings.js': 'export const get = () => __t.autoPlay',
}
stubUnloadable()
registerHooks({
  resolve: (spec, ctx, next) =>
    STUBS[spec] ? { url: `data:text/javascript,${encodeURIComponent(STUBS[spec])}`, shortCircuit: true } : next(spec, ctx),
})
const { watchParty } = await import('./siloWatchParty.js')
const settle = () => new Promise((resolve) => setTimeout(resolve, 20))

// Puts the host in a room playing e1, runs `act` and returns what the room was asked for.
const run = async (act, { autoPlay = true, role = 'host', at = 'e1' } = {}) => {
  Object.assign(room, { phase: 'playing', self_role: role, selected_content_id: at })
  Object.assign(t, { autoPlay, lookup: null })
  await watchParty.create()
  await settle()
  t.calls.length = 0
  await act()
  await settle()
  return t.calls.slice()
}
const end = () => t.push({ phase: 'lobby', generation: room.generation + 1 })
// Holds the episode lookup back until something else has happened.
const during = (act) => async () => {
  let done
  t.lookup = new Promise((resolve) => (done = resolve))
  watchParty.playNext()
  await act()
  await settle()
  done()
}
const next = () => watchParty.playNext()

assert.deepEqual(await run(next), ['Stage e2', 'Start'])
assert.deepEqual(await run(() => (next(), next())), ['Stage e2', 'Start'], 'two presses move it once')
assert.deepEqual(await run(next, { role: 'member' }), [], 'a guest moves nobody')
assert.deepEqual(await run(next, { at: 'e3' }), [], 'nothing follows the last episode')
assert.deepEqual(await run(end), ['Stage e2', 'Start'], 'autoplay on plays the next one')
assert.deepEqual(await run(end, { autoPlay: false }), ['Stage e2'], 'autoplay off only stages it')
assert.deepEqual(await run(during(end), { autoPlay: false }), ['Stage e2', 'Start'], 'a Next pressed at the end still plays')
assert.deepEqual(await run(during(() => watchParty.stopPlayback())), ['Stop'], 'a stop drops a pending Next')
assert.deepEqual(await run(during(() => watchParty.pick({ Id: 'm1', Type: 'Movie' }))), ['Stage m1', 'Start'], 'and so does a pick')
console.log('siloWatchParty ok')
process.exit(0)
