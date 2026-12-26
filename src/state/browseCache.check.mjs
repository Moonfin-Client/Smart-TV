// Self-check for browseCache.js: node --conditions=browser src/state/browseCache.check.mjs
import assert from 'node:assert/strict'
import { stubUnloadable } from '../../scripts/stubUnloadable.mjs'

stubUnloadable()
const {
  CACHE_TTL_LIBRARIES,
  CACHE_TTL_VOLATILE,
  clearBrowseCache,
  clearMemoryCache,
  featuredConfigKey,
  hasDynamicRowConfig,
  rowConfigKey,
  isCacheValid,
  isEmptySection,
  loadBrowseCache,
  loadMediaBarCache,
  mediaBarCacheKey,
  memoryCache,
  resetEmptySections,
  saveBrowseCache,
  saveMediaBarCache,
  seedEmptySections,
  setCacheStorage,
  settleSections,
} = await import('./browseCache.js')
const settings = await import('./settings.js')

const store = {}
const writes = []
setCacheStorage({
  getFromStorage: async (k) => store[k] || null,
  saveToStorage: async (k, v) => {
    writes.push(k)
    store[k] = JSON.parse(JSON.stringify(v))
  },
  removeFromStorage: async (k) => {
    delete store[k]
  },
})

const fill = () => {
  memoryCache.rowData = [{ id: 'resume', items: [] }]
  memoryCache.libraries = [{ Id: 'lib1' }]
  memoryCache.timestamp = 1
  memoryCache.rowConfigKey = 'per-library'
  memoryCache.featuredItems = [{ Id: 'item1' }]
  memoryCache.featuredConfigKey = 'key'
  memoryCache.recentAt = 1
}

// A refresh throws the rows away and keeps the bar when asked, an account change takes both.
fill()
clearMemoryCache({ keepFeatured: true })
assert.equal(memoryCache.rowData, null)
assert.equal(memoryCache.libraries, null)
assert.equal(memoryCache.timestamp, null)
assert.equal(memoryCache.rowConfigKey, null)
assert.equal(memoryCache.recentAt, null)
assert.deepEqual(memoryCache.featuredItems, [{ Id: 'item1' }])
assert.equal(memoryCache.featuredConfigKey, 'key')
clearMemoryCache()
assert.equal(memoryCache.featuredItems, null)
assert.equal(memoryCache.featuredConfigKey, null)

assert.equal(CACHE_TTL_VOLATILE, 300000)
assert.equal(CACHE_TTL_LIBRARIES, 1800000)
assert.ok(isCacheValid(Date.now() - 1000, CACHE_TTL_VOLATILE))
assert.ok(!isCacheValid(Date.now() - CACHE_TTL_VOLATILE - 1, CACHE_TTL_VOLATILE))
assert.ok(!isCacheValid(null, CACHE_TTL_VOLATILE))

// Empty sections: a load that went through settles them, Latest counts any per-library row.
resetEmptySections()
settleSections(['resume', 'latest-media', 'nextup'], [{ id: 'resume', items: [{ Id: 'a' }] }, { id: 'latest-x', isLatestRow: true, items: [{ Id: 'b' }] }, { id: 'nextup', items: [] }])
assert.ok(!isEmptySection('resume'))
assert.ok(!isEmptySection('latest-media'))
assert.ok(isEmptySection('nextup'))
// Seeding happens once per account, from stored rows no older than three days, never for On Now.
resetEmptySections()
seedEmptySections(['resume', 'genres', 'onnow'], { timestamp: Date.now(), rowData: [{ id: 'resume', items: [{ Id: 'a' }] }] })
assert.ok(!isEmptySection('resume'))
assert.ok(isEmptySection('genres'))
assert.ok(!isEmptySection('onnow'))
seedEmptySections(['resume'], { timestamp: Date.now(), rowData: [{ id: 'x', items: [{ Id: 'a' }] }] })
assert.ok(!isEmptySection('resume'))
resetEmptySections()
seedEmptySections(['genres'], { timestamp: Date.now() - 4 * 24 * 3600 * 1000, rowData: [{ id: 'resume', items: [{ Id: 'a' }] }] })
assert.ok(!isEmptySection('genres'))
// A section that hadn't loaded when the rows were stored isn't known to be empty.
resetEmptySections()
seedEmptySections(['genres', 'nextup'], { timestamp: Date.now(), loadedSections: ['resume', 'nextup'], rowData: [{ id: 'resume', items: [{ Id: 'a' }] }] })
assert.deepEqual([isEmptySection('genres'), isEmptySection('nextup')], [false, true])

// Saving waits out the burst, keeps the keys the items were drawn for, strips the items, and
// skips a write that would store the same rows again.
const realSet = globalThis.setTimeout
const timers = []
globalThis.setTimeout = (fn) => timers.push(fn)
const realClear = globalThis.clearTimeout
const cleared = new Set()
globalThis.clearTimeout = (id) => cleared.add(id)
fill()
memoryCache.featuredConfigKey = 'bar-key'
memoryCache.rowConfigKey = 'merged-recent'
memoryCache.recentAt = 1234
const episode = { Id: 'e1', Type: 'Episode', SeriesId: 's1', SeriesPrimaryImageTag: 'tag', ParentPrimaryImageItemId: 'season1', ParentPrimaryImageTag: 'seasonTag' }
const rows = [{ id: 'resume', readHead: () => {}, hasMore: true, items: [{ Id: 'a', Name: 'A', UserData: { PlayedPercentage: 40, Rating: 9 }, MediaSources: [1] }, episode] }]
saveBrowseCache(rows, [{ Id: 'lib1' }], [{ Id: 'f' }], { serverUrl: 'http://s', userId: 'u' })
memoryCache.featuredConfigKey = 'later'
await timers.shift()()
const saved = store.browse_cache_v7
assert.equal(saved.featuredConfigKey, 'bar-key')
assert.equal(saved.rowConfigKey, 'merged-recent')
assert.equal(saved.recentAt, 1234)
assert.equal(saved.rowData[0].hasMore, false)
assert.equal(saved.rowData[0].items[0].MediaSources, undefined)
assert.deepEqual(saved.rowData[0].items[0].UserData, { PlayedPercentage: 40 })
// A poster row shows an episode's series poster, or its season's, so the cache keeps their fields.
const kept = saved.rowData[0].items[1]
assert.deepEqual([kept.SeriesPrimaryImageTag, kept.ParentPrimaryImageItemId, kept.ParentPrimaryImageTag], ['tag', 'season1', 'seasonTag'])
saveBrowseCache(rows, [{ Id: 'lib1' }], [], { serverUrl: 'http://s', userId: 'u' })
assert.equal(timers.length, 0)
// An episode's range changing is a new set of rows even when nothing else moved.
episode.IndexNumberEnd = 5
saveBrowseCache(rows, [{ Id: 'lib1' }], [], { serverUrl: 'http://s', userId: 'u' })
assert.equal(timers.length, 1)
await timers.shift()()
// Under new row settings the first rows to land are queued on their own, so the full set has to be
// saved after them even when it's the set already stored.
const full = [...rows, { id: 'latest-x', items: [{ Id: 'b' }] }]
const save = (r) => saveBrowseCache(r, [{ Id: 'lib1' }], [], { serverUrl: 'http://s', userId: 'u' })
save(full)
await timers.shift()()
memoryCache.rowConfigKey = 'other-rows'
save(rows)
save(full)
await timers.pop()()
assert.deepEqual([store.browse_cache_v7.rowConfigKey, store.browse_cache_v7.rowData.length], ['other-rows', 2])
// A partial set still waiting is dropped when the full one is back to what's stored.
save(rows)
const waiting = timers.length
save(full)
assert.equal(timers.length, waiting)
assert.ok(cleared.has(waiting))
// The sections the rows cover are stored with them, so one that never loaded isn't taken for empty.
memoryCache.loadedSections = ['resume', 'latest-media']
save(full)
await timers.pop()()
assert.deepEqual(store.browse_cache_v7.loadedSections, ['resume', 'latest-media'])
// A refresh clears the key while the settings stay, so the same rows don't replace a good copy with one that has none.
memoryCache.rowConfigKey = null
const before = timers.length
save(full)
assert.equal(timers.length, before)
assert.equal(store.browse_cache_v7.rowConfigKey, 'other-rows')
// Changed rows are saved without a key, and the next full load puts it back even when the rows are the same.
timers.length = 0
save(rows)
await timers.pop()()
memoryCache.rowConfigKey = 'other-rows'
save(rows)
await timers.pop()()
assert.deepEqual([store.browse_cache_v7.rowConfigKey, store.browse_cache_v7.rowData.length], ['other-rows', 1])
globalThis.clearTimeout = realClear
globalThis.setTimeout = realSet

// Rows saved before episodes kept their poster fields are dropped on load, so poster rows are fetched again.
store.browse_cache_v6 = { userId: 'u' }
await loadBrowseCache('http://s', 'u')
assert.equal(store.browse_cache_v6, undefined)
// Another server's or user's copy is no answer, and clearing drops it.
assert.equal(await loadBrowseCache('http://s', 'other'), null)
assert.equal((await loadBrowseCache('http://s', 'u')).userId, 'u')
await clearBrowseCache()
assert.equal(await loadBrowseCache('http://s', 'u'), null)
// The keys and the rows that skip the caches.
const keyWith = (patch) => {
  const before = settings.all()
  settings.update(patch)
  const key = rowConfigKey()
  settings.update(before)
  return key
}
const rowKey = rowConfigKey()
const turnedOn = (id) => settings.get('homeRows').map((row) => (row.id === id ? { ...row, enabled: true } : row))
// A row turned on in Settings, or anything else the rows are built from, changes the key, so the
// rows read before it aren't restored.
const rowChanges = [
  { homeRows: turnedOn('library-tiles') },
  { homeRows: turnedOn('librarybuttons') },
  { mergeRecentRowsByType: true },
  { recentlyReleasedSeriesType: 'episodes' },
  { hideWatchedInRecentRows: true },
  { hiddenContinueWatchingItems: '{"a":"2026-01-01T00:00:00.000Z"}' },
  { hiddenContinueWatchingItems: '{"a":"2026-01-01T00:00:00.000Z","b":"2026-01-02T00:00:00.000Z"}' },
  { hiddenNextUpSeries: '{"a":"2026-01-01T00:00:00.000Z"}' },
]
assert.equal(new Set([rowKey, ...rowChanges.map(keyWith)]).size, rowChanges.length + 1)
// The same settings read back from storage, and settings no row is built from, keep it.
assert.equal(keyWith(JSON.parse(JSON.stringify(settings.all()))), rowKey)
assert.equal(keyWith({ navbarPosition: 'left', featuredItemCount: 3, themeMusicEnabled: true, focusBorderColor: '#123456' }), rowKey)
assert.equal(featuredConfigKey({ featuredItemCount: 20 }), JSON.stringify([false, false, 'random', 'default', null, 20, null, null, null, false, [], [], [], [], false, false, null]))
assert.notEqual(featuredConfigKey({ mediaBarSortOrder: 'dateAddedDesc' }), featuredConfigKey({}))
assert.notEqual(featuredConfigKey({ mediaBarFollowedFirst: true }), featuredConfigKey({}))
assert.notEqual(featuredConfigKey({ syncProfile: 'global' }), featuredConfigKey({ syncProfile: 'tv' }))
assert.ok(!hasDynamicRowConfig({ homeRows: [{ id: 'resume', enabled: true }] }))
assert.ok(hasDynamicRowConfig({ displayGenresRows: true }))
assert.ok(hasDynamicRowConfig({ homeRows: [{ id: 'sinceyouwatched1', enabled: true }] }))
assert.ok(!hasDynamicRowConfig({ homeRows: [{ id: 'onnow', enabled: false }] }))

// The media bar's own store answers its key for three days. Another user, server, bar setting or
// parental block, an empty set and anything unreadable all miss.
const barKey = mediaBarCacheKey('cfg', { serverUrl: 'http://s', userId: 'u' }, ['R'])
assert.equal(barKey, JSON.stringify(['http://s', 'u', 'cfg', ['R']]))
assert.notEqual(mediaBarCacheKey('cfg', { serverUrl: 'http://s', userId: 'u' }, []), barKey)
await saveMediaBarCache(barKey, [])
assert.equal(store.media_bar_cache_v1, undefined)
await saveMediaBarCache(barKey, [{ Id: 'b1' }])
assert.deepEqual(await loadMediaBarCache(barKey), [{ Id: 'b1' }])
assert.equal(await loadMediaBarCache(mediaBarCacheKey('cfg', { serverUrl: 'http://s', userId: 'other' }, ['R'])), null)
assert.equal(await loadMediaBarCache(mediaBarCacheKey('other', { serverUrl: 'http://s', userId: 'u' }, ['R'])), null)
store.media_bar_cache_v1.savedAt = Date.now() - 3 * 24 * 3600 * 1000 + 60000
assert.deepEqual(await loadMediaBarCache(barKey), [{ Id: 'b1' }])
store.media_bar_cache_v1.savedAt = Date.now() - 3 * 24 * 3600 * 1000 - 60000
assert.equal(await loadMediaBarCache(barKey), null)
store.media_bar_cache_v1.savedAt = Date.now() + 60000
assert.equal(await loadMediaBarCache(barKey), null)
store.media_bar_cache_v1 = { key: barKey, savedAt: Date.now(), items: [] }
assert.equal(await loadMediaBarCache(barKey), null)
store.media_bar_cache_v1 = 'not a set'
assert.equal(await loadMediaBarCache(barKey), null)
// Writes land in the order they were made, even when the first is slow, and a failing storage
// never throws.
const landed = []
setCacheStorage({
  saveToStorage: (k, v) => new Promise((resolve) => setTimeout(() => resolve(landed.push(v.items[0].Id)), v.items[0].Id === 'slow' ? 20 : 0)),
  getFromStorage: async () => {
    throw new Error('gone')
  },
})
saveMediaBarCache(barKey, [{ Id: 'slow' }])
await saveMediaBarCache(barKey, [{ Id: 'fast' }])
assert.deepEqual(landed, ['slow', 'fast'])
assert.equal(await loadMediaBarCache(barKey), null)
console.log('browseCache ok')
// Leaves before settings.js's delayed save, which has no storage here.
process.exit(0)
