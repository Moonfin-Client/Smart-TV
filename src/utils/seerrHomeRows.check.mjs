// Self-check for Seerr's Home and Discover rows: node --conditions=browser src/utils/seerrHomeRows.check.mjs
import assert from 'node:assert/strict'
import { stubUnloadable } from '../../scripts/stubUnloadable.mjs'

stubUnloadable()
const { default: seerrApi } = await import('../services/seerrApi.js')
const { fetchSeerrHomeRow, filterSeerrItems, seerrLogoUrl } = await import('./seerrHomeRows.js')

seerrApi.getImageUrl = (path, size) => `${size}${path}`
const ids = (items) => items.map((it) => it.Id)

// The discovery rows drop what's available or blocked, and every row drops adult titles.
const mixed = [
  { id: 1, title: 'Heat' },
  { id: 2, title: 'Owned', mediaInfo: { status: 5 } },
  { id: 3, title: 'Partly', mediaInfo: { status: 4 } },
  { id: 4, title: 'Blocked', mediaInfo: { status: 6 } },
  { id: 5, title: 'Night', overview: 'An erotic thriller' },
  { id: 6, title: 'Flagged', adult: true },
]
assert.deepEqual(filterSeerrItems(mixed).map((it) => it.id), [1])
assert.deepEqual(filterSeerrItems(mixed, true).map((it) => it.id), [1, 2, 3, 4])

// Trending reads one page first, and each later read adds whole pages, each sorted on its own.
const page = (n) => ({ totalPages: 4, results: Array.from({ length: 10 }, (_, i) => ({ id: n * 100 + i, mediaType: 'movie', title: `T${n}-${i}`, mediaInfo: { status: i === 0 ? 5 : 1 } })) })
const asked = []
seerrApi.trending = async (n) => {
  asked.push(n)
  return page(n)
}
const reversed = (items) => items.slice().reverse()
const got = await fetchSeerrHomeRow('trending', { sort: reversed })
assert.deepEqual(asked, [1])
assert.equal(got.items.length, 9)
assert.equal(got.result.hasMore, true)
assert.equal(got.items[0].Id, 'seerr-movie-109')
const more = await got.readHead(got.items.length + 15)
assert.deepEqual(asked, [1, 2, 3])
assert.equal(more.Items.length, 27)
assert.equal(more.Items[9].Id, 'seerr-movie-209')
assert.deepEqual(ids(more.Items.slice(0, 9)), ids(got.items))
const all = await got.readHead(more.Items.length + 15)
assert.deepEqual(asked, [1, 2, 3, 4])
assert.equal(all.Items.length, 36)
assert.equal(all.hasMore, false)

// A first page the filter empties reads on to the next.
asked.length = 0
const owned = { totalPages: 4, results: [{ id: 1, mediaType: 'movie', title: 'Owned', mediaInfo: { status: 5 } }] }
seerrApi.trending = async (n) => (asked.push(n), n === 1 ? owned : page(n))
assert.equal((await fetchSeerrHomeRow('trending')).items.length, 9)
assert.deepEqual(asked, [1, 2])

// Recent Requests: everyone's for an account allowed to see them, its own otherwise. Each request is
// its own card, and the row keeps what's available.
const reads = []
seerrApi.getRecentRequests = async (by, take, skip) => {
  reads.push([by, take, skip])
  const media = (tmdbId, status, overview = '') => ({ tmdbId, status, title: `M${tmdbId}`, posterPath: '/p.jpg', overview })
  return {
    pageInfo: { pages: 2 },
    results: [
      { id: 7, type: 'movie', media: media(50, 5) },
      { id: 8, type: 'movie', media: media(50, 5) },
      { id: 9, type: 'movie', media: media(51, 1, 'porn') },
    ],
  }
}
// A page that repeats an earlier one adds nothing.
const viewer = { id: 3, permissions: seerrApi.PERMISSIONS.REQUEST_VIEW }
const requests = await fetchSeerrHomeRow('myRequests', { user: async () => viewer })
assert.deepEqual(reads, [[null, 20, 0]])
assert.deepEqual(ids(requests.items), ['seerr-request-7', 'seerr-request-8'])
assert.equal(requests.items[0]._seerrRaw.mediaId, 50)
assert.equal(requests.result.hasMore, true)
const allRequests = await requests.readHead(20)
assert.deepEqual(reads, [[null, 20, 0], [null, 20, 20]])
assert.deepEqual(ids(allRequests.Items), ids(requests.items))
assert.equal(allRequests.hasMore, false)
reads.length = 0
await fetchSeerrHomeRow('myRequests', { user: async () => ({ id: 3, permissions: seerrApi.PERMISSIONS.REQUEST }) })
assert.deepEqual(reads[0], [3, 20, 0])
// An account that couldn't be read falls back to the one the status call knows.
reads.length = 0
await fetchSeerrHomeRow('myRequests', { userId: 12 })
assert.deepEqual(reads[0], [12, 20, 0])

// Recently Added needs Seerr's permission, and an account that couldn't be read keeps the row. It
// pages through Seerr's media list, keeps what's available, and stops once Seerr has no more pages.
const recentReads = []
seerrApi.getRecentlyAdded = async (take, skip) => {
  recentReads.push([take, skip])
  return { pageInfo: { pages: 2 }, results: Array.from({ length: take }, (_, i) => ({ id: skip + i, tmdbId: 60 + skip + i, mediaType: 'movie', status: 5 })) }
}
seerrApi.getMovie = async (id) => ({ title: `Movie ${id}`, posterPath: '/m.jpg' })
assert.deepEqual((await fetchSeerrHomeRow('recentlyAdded', { user: async () => ({ id: 3, permissions: seerrApi.PERMISSIONS.REQUEST }) })).items, [])
assert.equal(recentReads.length, 0)
const recent = await fetchSeerrHomeRow('recentlyAdded')
assert.deepEqual(recentReads, [[20, 0]])
assert.equal(recent.items.length, 20)
assert.equal(recent.items[0].Id, 'seerr-movie-60')
assert.equal(recent.items[0].Name, 'Movie 60')
assert.equal(recent.result.hasMore, true)
const recentMore = await recent.readHead(35)
assert.deepEqual(recentReads, [[20, 0], [20, 20]])
assert.equal(recentMore.Items.length, 40)
assert.equal(recentMore.hasMore, false)
await recent.readHead(50)
assert.equal(recentReads.length, 2)

// Discover's shortcuts leave out the Discover tile, Home's keep it.
seerrApi.trending = async () => ({ results: [] })
const tiles = async (withoutDiscover) => ids((await fetchSeerrHomeRow('shortcuts', { withoutDiscover })).items)
assert.ok((await tiles(false)).includes('seerr-shortcut-discover'))
assert.ok(!(await tiles(true)).includes('seerr-shortcut-discover'))

// Studio and network tiles use the tinted logos.
assert.equal(seerrLogoUrl('a.png'), 'w780_filter(duotone,ffffff,bababa)/a.png')
assert.equal((await fetchSeerrHomeRow('networks')).items[0]._externalLogoUrl, seerrLogoUrl('wwemzKWzjKYJFfCeiB57q3r4Bcm.png'))

console.log('seerrHomeRows ok')
