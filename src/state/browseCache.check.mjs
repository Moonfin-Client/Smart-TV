// Self-check for browseCache.js: node --conditions=browser src/state/browseCache.check.mjs
import assert from 'node:assert/strict'
import {
  CACHE_TTL_LIBRARIES,
  CACHE_TTL_VOLATILE,
  clearBrowseCache,
  dropStoredFeatured,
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
} from './browseCache.js'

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

// Saving waits out the burst, keeps the keys the items were drawn for, strips the items, and
// skips a write that would store the same rows again.
const realSet = globalThis.setTimeout
const timers = []
globalThis.setTimeout = (fn) => timers.push(fn)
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
saveBrowseCache(rows, [{ Id: 'lib1' }], [{ Id: 'f' }, { Id: 'gone' }], { serverUrl: 'http://s', userId: 'u' })
await dropStoredFeatured(['gone'], { serverUrl: 'http://s', userId: 'u' })
await timers.pop()()
assert.deepEqual(store.browse_cache_v7.featuredItems, [{ Id: 'f' }])
episode.IndexNumberEnd = 6
saveBrowseCache(rows, [{ Id: 'lib1' }], [], { serverUrl: 'http://s', userId: 'u' })
await Promise.all([timers.pop()(), clearBrowseCache()])
assert.equal(store.browse_cache_v7, undefined)
saveBrowseCache(rows, [{ Id: 'lib1' }], [{ Id: 'f' }], { serverUrl: 'http://s', userId: 'u' })
await timers.pop()()
assert.deepEqual(store.browse_cache_v7.featuredItems, [{ Id: 'f' }])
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
assert.equal(rowConfigKey({}), 'per-library')
assert.equal(rowConfigKey({ mergeRecentRowsByType: true, recentlyReleasedSeriesType: 'episodes', hideWatchedInRecentRows: true }), 'merged-recent:episodes:hide-watched')
assert.equal(rowConfigKey({ recentlyReleasedSeriesType: 'series' }), 'per-library')
// A card hidden on this device changes the key, so the rows read before the hide aren't restored.
const hiddenOne = rowConfigKey({ hiddenContinueWatchingItems: '{"a":"2026-01-01T00:00:00.000Z"}' })
assert.ok(hiddenOne.startsWith('per-library:hidden-'))
assert.notEqual(hiddenOne, rowConfigKey({ hiddenContinueWatchingItems: '{"a":"2026-01-01T00:00:00.000Z","b":"2026-01-02T00:00:00.000Z"}' }))
assert.notEqual(hiddenOne, rowConfigKey({ hiddenNextUpSeries: '{"a":"2026-01-01T00:00:00.000Z"}' }))
assert.equal(rowConfigKey({ hiddenContinueWatchingItems: { a: '2026-01-01T00:00:00.000Z' } }), hiddenOne)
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
const barStore = JSON.parse(JSON.stringify(store.media_bar_cache_v1))
store.media_bar_cache_v1.items = [{ Id: 'b1' }, { Id: 'gone' }]
store.browse_cache_v7 = { rowData: [{ id: 'resume' }], featuredItems: [{ Id: 'gone' }, { Id: 'b2' }], timestamp: 5, serverUrl: 'http://s', userId: 'u' }
await dropStoredFeatured(['gone'], { serverUrl: 'http://s', userId: 'u' })
assert.deepEqual(store.media_bar_cache_v1, barStore)
assert.deepEqual(store.browse_cache_v7, { rowData: [{ id: 'resume' }], featuredItems: [{ Id: 'b2' }], timestamp: 5, serverUrl: 'http://s', userId: 'u' })
const writesBefore = writes.length
await dropStoredFeatured(['gone'], { serverUrl: 'http://s', userId: 'u' })
assert.equal(writes.length, writesBefore)
await dropStoredFeatured(['b1', 'b2'], { serverUrl: 'http://other', userId: 'u' })
await dropStoredFeatured(['b1', 'b2'], { serverUrl: 'http://s', userId: 'other' })
assert.equal(writes.length, writesBefore)
const pruning = dropStoredFeatured(['b2'], { serverUrl: 'http://s', userId: 'u' })
await Promise.all([pruning, clearBrowseCache()])
assert.equal(store.browse_cache_v7, undefined)
delete store.browse_cache_v7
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
