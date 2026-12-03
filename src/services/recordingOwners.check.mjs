// Self-check for recordingOwners.js: node --conditions=browser src/services/recordingOwners.check.mjs
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

const stub = (src) => `data:text/javascript,${encodeURIComponent(src)}`
const STUBS = {
  jellyfinApi: stub(`export const api = { getItems: (q) => globalThis.__items(q) }
export const getAuthHeader = () => 'MediaBrowser Token="t"'
export const getServerType = () => globalThis.__type || 'jellyfin'
export const getServerUrl = () => 'http://jf:8096'
export const getUserId = () => 'me-1'
export const getUserImageUrl = (s, id, tag) => s + '/u/' + id + (tag ? '?tag=' + tag : '')`),
  storage: stub('const m = {}; export const getFromStorage = async (k) => m[k]; export const saveToStorage = async (k, v) => { m[k] = v }'),
}
registerHooks({
  resolve(spec, ctx, next) {
    const m = /\/(jellyfinApi|storage)(\.js)?$/.exec(spec)
    if (m) return { url: STUBS[m[1]], shortCircuit: true }
    if (spec.startsWith('.') && !/\.m?js$/.test(spec)) spec += '.js'
    return next(spec, ctx)
  },
})

const calls = []
let routes = {}
globalThis.fetch = async (url, opts) => {
  const path = url.replace('http://jf:8096/Moonfin/LiveTv/Owners/', '')
  calls.push({ path, method: opts.method, body: opts.body ? JSON.parse(opts.body) : null })
  const answer = typeof routes[path] === 'function' ? await routes[path]() : routes[path]
  const [status, body] = answer || [404, '']
  const text = typeof body === 'string' ? body : JSON.stringify(body)
  return { ok: status >= 200 && status < 300, status, text: async () => text, json: async () => JSON.parse(text) }
}
const O = await import('./recordingOwners.js')

const me = { userId: 'me1', name: 'Me' }
const alex = { userId: 'a1', name: 'Alex' }
const sam = { userId: 's1', name: 'Sam', imageTag: 'tag' }
const jo = { userId: 'j1', name: 'Jo' }
const plain = []
const liveTvApi = {
  createLiveTvTimer: async (id) => plain.push(`timer ${id}`),
  createLiveTvSeriesTimer: async (id, flags) => plain.push(`series ${id} ${JSON.stringify(flags)}`),
}
const gone = (status, error) => [status, error == null ? '' : { error }]
let pings = 0
const on = () => O.configureRecordingOwners({ supported: true, reping: () => pings++ })

// Off: the plain calls, nothing asked of the plugin and no owners.
O.configureRecordingOwners({ supported: false })
await O.recordProgram(liveTvApi, 'p1')
await O.lookupOwners({ timerIds: ['t1'] })
assert.deepEqual(plain, ['timer p1'])
assert.equal(calls.length, 0)
assert.equal(O.isMine('timer', 't1'), null)
assert.deepEqual(await O.freshOtherOwners('timer', 't1'), [])
await assert.rejects(O.claimRecording('item', 'x'))
assert.equal(await O.readMine(), null)

// Which answers mean the endpoints are gone.
assert.equal(O.ownersEndpointGone({ status: 405 }), true)
assert.equal(O.ownersEndpointGone({ status: 501 }), true)
assert.equal(O.ownersEndpointGone({ status: 503 }), true)
assert.equal(O.ownersEndpointGone({ status: 404, body: '' }), true)
assert.equal(O.ownersEndpointGone({ status: 404, body: '{"error":"Recording owners are not available"}' }), true)
assert.equal(O.ownersEndpointGone({ status: 404, body: '{"error":"No guide program with that id"}' }), false)
assert.equal(O.ownersEndpointGone({ status: 500 }), false)
assert.equal(O.ownersEndpointGone(new Error('offline')), false)

// A lookup fills every asked id, empty when nobody owns it, and items match without dashes.
on()
routes = {
  Lookup: [200, { timers: { t1: [me, alex], t2: [alex] }, seriesTimers: { s2: [sam] }, items: { abcd: [sam] }, recordingItemIds: ['abcd'] }],
}
await O.lookupOwners({ timerIds: ['t1', 't2', 't1'], seriesTimerIds: ['s1', 's2'], itemIds: ['ab-cd', 'ffff'] })
assert.deepEqual(calls.pop().body, { timerIds: ['t1', 't2'], seriesTimerIds: ['s1', 's2'], itemIds: ['abcd', 'ffff'] })
assert.equal(O.isMine('timer', 't1'), true, 'me1 matches me-1')
assert.equal(O.isMine('timer', 't2'), false)
assert.equal(O.isMine('series', 's1'), false, 'known and unowned')
assert.equal(O.isMine('timer', 't9'), null, 'never asked')
assert.deepEqual(O.othersOf('timer', 't1'), [{ ...alex, imageTag: null }])
assert.equal(O.isRecordingItem('AB-CD'), true)
assert.equal(O.isRecordingItem('ffff'), false)
assert.equal(O.isRecordingItem('eeee'), null)

// The guide popup: owners named, a one-off joined on its own, an episode through its series.
assert.deepEqual(O.programOwners({ TimerId: 't1' }), { others: [{ ...alex, imageTag: null }], joinProgram: false, joinSeries: false })
assert.equal(O.programOwners({ TimerId: 't2' }).joinProgram, true)
const episode = O.programOwners({ TimerId: 't2', SeriesTimerId: 's2' })
assert.deepEqual([episode.joinProgram, episode.joinSeries, episode.others.map((o) => o.name)], [false, true, ['Alex', 'Sam']])
assert.deepEqual(O.programOwners({}), { others: [], joinProgram: false, joinSeries: false })

// One name, two names, then a count.
assert.equal(O.ownerLineText([]), '')
assert.equal(O.ownerLineText([alex]), 'Alex is recording this')
assert.equal(O.sharedCancelText([alex, sam]), 'Alex and Sam also have this in My Recordings. Canceling stops it for everyone.')
assert.equal(O.sharedDeleteText([alex, sam, jo]), '3 other users also have this in My Recordings. Deleting removes it for everyone.')

// Details offers the claim for a recording someone else owns, not for the user's own.
assert.equal(O.canClaimItem({ Id: 'abcd', Type: 'Episode' }, 'http://jf:8096/'), true)
assert.equal(O.canClaimItem({ Id: 'abcd', Type: 'Episode' }, 'http://other'), false, 'another server')
assert.equal(O.canClaimItem({ Id: 'ffff', Type: 'Episode' }), false, 'not a recording')
assert.equal(O.canClaimItem({ Id: 'zzzz', Type: 'Recording' }), false, 'owners not known yet')

// Scheduling goes through the plugin, and its answer fills the cache.
routes.Record = [200, { id: 't9', owners: [me], joined: false }]
await O.recordProgram(liveTvApi, 'p2')
assert.deepEqual(calls.pop(), { path: 'Record', method: 'POST', body: { programId: 'p2' } })
assert.equal(plain.length, 1)
assert.equal(O.isMine('timer', 't9'), true)
routes.RecordSeries = [200, { id: 's9', owners: [me, alex], joined: true }]
await O.recordSeries(liveTvApi, 'p3', { RecordNewOnly: true })
assert.deepEqual(calls.pop().body, { programId: 'p3', settings: { RecordNewOnly: true } })
assert.deepEqual(O.othersOf('series', 's9').map((o) => o.name), ['Alex'])
// "Not found" falls back to the plain call and leaves owners on, a conflict reaches the caller.
routes.Record = gone(404, 'No guide program with that id')
await O.recordProgram(liveTvApi, 'p4')
assert.equal(plain.pop(), 'timer p4')
assert.equal(O.ownersSupported(), true)
routes.Record = [409, { error: 'The server could not schedule the recording.' }]
await assert.rejects(O.recordProgram(liveTvApi, 'p5'), (e) => e.status === 409)
assert.equal(plain.length, 1)

// A claim sends item ids without dashes and marks the user as an owner.
routes.Claim = [200, { owners: [sam, me] }]
await O.claimRecording('item', 'ab-cd')
assert.deepEqual(calls.pop().body, { kind: 'item', id: 'abcd' })
assert.equal(O.isMine('item', 'abcd'), true)
assert.equal(O.canClaimItem({ Id: 'abcd', Type: 'Episode' }), false)

// The endpoints going away turn owners off, fall back, and ask the plugin again once.
let ownersChanged = 0
const off = O.onRecordingOwners(() => ownersChanged++)
routes.Record = gone(404, 'Recording owners are not available')
routes.RecordSeries = gone(503)
await Promise.all([O.recordProgram(liveTvApi, 'p6'), O.recordSeries(liveTvApi, 'p7', { RecordNewOnly: false })])
await new Promise((res) => setTimeout(res, 0))
assert.equal(O.ownersSupported(), false)
assert.deepEqual(plain.slice(-2).sort(), ['series p7 {"RecordNewOnly":false}', 'timer p6'])
assert.equal(pings, 1, 'one ping for failures together')
assert.equal(O.isMine('timer', 't1'), null, 'cache dropped')
assert.ok(ownersChanged >= 1)
off()
// A Lookup and a failed claim say the same.
on()
routes.Lookup = gone(405)
await O.lookupOwners({ timerIds: ['t1'] })
assert.equal(O.ownersSupported(), false)
on()
routes.Claim = gone(501)
await assert.rejects(O.claimRecording('timer', 't1'))
assert.equal(O.ownersSupported(), false)

// An answer from before a new sign in is dropped.
on()
let release
routes.Lookup = () => new Promise((res) => (release = () => res([200, { timers: { t1: [me] } }])))
const pending = O.lookupOwners({ timerIds: ['t1'] })
await new Promise((res) => setTimeout(res, 0))
on()
release()
await pending
assert.equal(O.isMine('timer', 't1'), null)

// Mine comes back normalized, and a failed read is null.
routes.Mine = [200, { timerIds: ['T-1'], seriesTimerIds: ['s2'], itemIds: ['ab-cd'] }]
const mine = await O.readMine()
assert.deepEqual(mine, { timerIds: ['t1'], seriesTimerIds: ['s2'], itemIds: ['abcd'] })
routes.Mine = [500, '']
assert.equal(await O.readMine(), null)

// The Mine view keeps only what the user owns and splits recordings like the server does.
const items = [
  { Id: 'a', Type: 'Episode' }, { Id: 'b', Type: 'Movie', Genres: ['Family'] }, { Id: 'c', Type: 'Video', IsSports: true },
]
const view = O.mineView(mine, items, [{ Id: 't1' }, { Id: 't2' }], [{ Id: 's1' }, { Id: 's2' }])
assert.deepEqual(Object.keys(view.rows).map((k) => view.rows[k].map((i) => i.Id).join('')), ['abc', 'a', 'b', 'c', 'b'])
assert.deepEqual([view.timers.map((t) => t.Id), view.seriesTimers.map((s) => s.Id)], [['t1'], ['s2']])
assert.equal(O.ownsAnything({ timerIds: ['gone'], seriesTimerIds: [], itemIds: [] }, [{ Id: 't1' }], []), false, 'stale ids')
assert.equal(O.ownsAnything({ timerIds: ['t1'], seriesTimerIds: [], itemIds: [] }, [{ Id: 'T-1' }], []), true)

// The badge: the user's own picture first and ringed, two pictures at most, then +N.
const badge = O.ownerBadge([alex, sam, me], { me: true })
assert.deepEqual(badge.badge.map((b) => b.k), ['me1', 'a1', 'more'])
assert.deepEqual(badge.badge.map((b) => b.ring || false), [true, false, false])
assert.equal(badge.badge[2].plus, '+1')
assert.equal(badge.width, 60 + 42 * 2)
assert.equal(badge.badge[1].url, '', 'no picture without a tag')
assert.equal(O.ownerBadge([sam]).badge[0].url, 'http://jf:8096/u/s1?tag=tag')
globalThis.__type = 'emby'
assert.equal(O.ownerBadge([alex]).badge[0].url, 'http://jf:8096/u/a1', 'Emby has no tags')
globalThis.__type = 'jellyfin'
assert.deepEqual(O.ownerBadge([]), { badge: [], width: 0 })

// Own recordings are read 50 ids at a time and come back newest first.
const asked = []
globalThis.__items = async (q) => {
  asked.push(q.Ids.split(',').length)
  return { Items: q.Ids.split(',').slice(0, 1).map((id) => ({ Id: id, DateCreated: id === 'i0' ? '2026-11-01T00:00:00.0000000Z' : '2026-11-20T00:00:00Z' })) }
}
const own = await O.readOwnItems(Array.from({ length: 60 }, (_, i) => `i${i}`))
assert.deepEqual(asked, [50, 10])
assert.deepEqual(own.map((i) => i.Id), ['i50', 'i0'])
globalThis.__items = async () => {
  throw new Error('offline')
}
assert.deepEqual(await O.readOwnItems(['x']), [])

// Mine or Everyone is kept per server and user.
assert.equal(await O.loadRecordingsScope(), '')
await O.saveRecordingsScope('mine')
assert.equal(await O.loadRecordingsScope(), 'mine')

assert.equal(O.ownersCoverServer(undefined), true)
assert.equal(O.ownersCoverServer('HTTP://JF:8096'), true)
console.log('recordingOwners ok')
