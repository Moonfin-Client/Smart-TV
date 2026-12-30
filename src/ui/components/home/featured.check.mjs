import assert from 'node:assert/strict'
import { stubUnloadable } from '../../../../scripts/stubUnloadable.mjs'

stubUnloadable()
const { readDatedSources, sortFeaturedItems, swapInSeries, isFollowedSeries, followedFirst, missingFeaturedIds } = await import('./featured.js')

// Dated sources take turns in the order they were picked, and a shared title goes to the first turn.
const sources = {
  libA: { Items: [{ Id: 'a1' }, { Id: 'shared' }, { Id: 'a2' }] },
  libB: { Items: [{ Id: 'b1' }, { Id: 'shared' }, { Id: 'b2' }] },
}
const interleaved = await readDatedSources(['libA', 'libB'], async (id) => sources[id], () => true)
assert.deepEqual(interleaved.map((x) => x.Id), ['a1', 'b1', 'shared', 'b2', 'a2'])

// Sort Order puts the picked slides in date order, titles without the date last.
const items = [
  { Id: '1', Name: 'Old Added, New Release', DateCreated: '2024-01-01T00:00:00Z', PremiereDate: '2026-05-01T00:00:00Z' },
  { Id: '2', Name: 'New Added, Old Release', DateCreated: '2026-01-01T00:00:00Z', PremiereDate: '2020-01-01T00:00:00Z' },
  { Id: '3', Name: 'No Dates' },
]

assert.deepEqual(sortFeaturedItems(items, 'default').map((x) => x.Id), ['1', '2', '3'])
assert.deepEqual(sortFeaturedItems(items, 'dateAddedDesc').map((x) => x.Id), ['2', '1', '3'])
assert.deepEqual(sortFeaturedItems(items, 'dateAddedAsc').map((x) => x.Id), ['1', '2', '3'])
assert.deepEqual(sortFeaturedItems(items, 'releaseDateDesc').map((x) => x.Id), ['1', '2', '3'])
assert.deepEqual(sortFeaturedItems(items, 'releaseDateAsc').map((x) => x.Id), ['2', '1', '3'])
assert.deepEqual(sortFeaturedItems(items, 'random').map((x) => x.Id).sort(), ['1', '2', '3'])

// Recently Added TV swaps each episode or season for its series in the server's order, drops
// repeats and anything that isn't a movie or series, and a TV-only bar keeps only series.
const latest = [
  { Id: 'e1', Type: 'Episode', SeriesId: 's1' },
  { Id: 'm1', Type: 'Movie' },
  { Id: 'se1', Type: 'Season', SeriesId: 's1' },
  { Id: 'a1', Type: 'MusicAlbum' },
  { Id: 's2', Type: 'Series' },
  { Id: 'e9', Type: 'Episode', SeriesId: 'gone' },
]
const series = [{ Id: 's2', Type: 'Series' }, { Id: 's1', Type: 'Series' }]
assert.deepEqual(swapInSeries(latest, series, 'both').map((x) => x.Id), ['s1', 'm1', 's2'])
assert.deepEqual(swapInSeries(latest, series, 'tv').map((x) => x.Id), ['s1', 's2'])

// Followed needs a favorite, a play, or both counts showing a watched episode.
const show = (UserData, extra = {}) => ({ Id: String(Math.random()), Type: 'Series', UserData, ...extra })
assert.equal(isFollowedSeries(show({ IsFavorite: true })), true)
assert.equal(isFollowedSeries(show({ LastPlayedDate: '2026-01-01T00:00:00Z' })), true)
assert.equal(isFollowedSeries(show({ UnplayedItemCount: 3 }, { RecursiveItemCount: 5 })), true)
assert.equal(isFollowedSeries(show({ UnplayedItemCount: 5 }, { RecursiveItemCount: 5 })), false)
assert.equal(isFollowedSeries(show({ UnplayedItemCount: 3 })), false)
assert.equal(isFollowedSeries({ Id: 'm', Type: 'Movie', UserData: { IsFavorite: true } }), false)

// Followed Series First is a stable split, and off leaves the order alone.
const bar = [{ Id: 'a', Type: 'Movie' }, show({ IsFavorite: true }, { Id: 'f1' }), { Id: 'b', Type: 'Movie' }, show({ Played: true }, { Id: 'f2' })]
assert.deepEqual(followedFirst(bar, true).map((x) => x.Id), ['f1', 'f2', 'a', 'b'])
assert.deepEqual(followedFirst(bar, false).map((x) => x.Id), ['a', 'f1', 'b', 'f2'])

const { api } = await import('../../../services/jellyfinApi.js')
const asked = []
const answer = (reply) => {
  api.getItems = async (params) => {
    asked.push(params.Ids)
    return reply()
  }
}
const slides = [{ Id: 'aa-1' }, { Id: 'b2' }, { Id: 'tmdb-1', _external: true }, { Id: 'c3', _external: true, _resolvedFromExternal: true }]
answer(() => ({ Items: [{ Id: 'AA1' }, { Id: 'c3' }] }))
assert.deepEqual(await missingFeaturedIds(slides), ['b2'])
assert.deepEqual(asked, ['aa-1,b2,c3'])
answer(() => ({ Items: [] }))
assert.deepEqual(await missingFeaturedIds(slides), ['aa-1', 'b2', 'c3'])
answer(() => {
  throw new Error('offline')
})
assert.deepEqual(await missingFeaturedIds(slides), [])
answer(() => null)
assert.deepEqual(await missingFeaturedIds(slides), [])
asked.length = 0
assert.deepEqual(await missingFeaturedIds([slides[2]]), [])
assert.deepEqual(asked, [])

const { setServer } = await import('../../../services/jellyfinApi.js')
const { registerSiloServer } = await import('../../../utils/siloUrls.js')
setServer('http://silo')
registerSiloServer('http://silo')
answer(() => ({ Items: [{ Id: 'aa-1' }] }))
api.getItem = async (id) => {
  throw Object.assign(new Error(id), { status: id === 'b2' ? 404 : 0 })
}
assert.deepEqual(await missingFeaturedIds(slides), ['b2'])
const { registerPlexServer } = await import('../../../utils/plexUrls.js')
const failWith = (status) =>
  answer(() => {
    throw Object.assign(new Error('failed'), { status })
  })
setServer('http://plex')
registerPlexServer('http://plex')
failWith(404)
assert.deepEqual(await missingFeaturedIds(slides), ['b2'])
failWith(503)
assert.deepEqual(await missingFeaturedIds(slides), [])
failWith(404)
const readPlex = api.getItem
api.getItem = async (id) => {
  setServer('http://other')
  return readPlex(id)
}
assert.deepEqual(await missingFeaturedIds([slides[1]]), [])
api.getItem = readPlex
setServer('http://jellyfin')
failWith(404)
assert.deepEqual(await missingFeaturedIds(slides), [])
