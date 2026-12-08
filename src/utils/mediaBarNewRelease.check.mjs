// Self-check that a new episodes label names the highest episode out on the newest day, and skips
// watched episodes while Home's Hide Watched is on. Also checks ranges, counts, early drops and
// unstarted shows:
// node src/utils/mediaBarNewRelease.check.mjs
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

registerHooks({
  resolve(spec, ctx, next) {
    if (spec.startsWith('.') && !/\.m?js$/.test(spec)) spec += '.js'
    return next(spec, ctx)
  },
})
const { NEW_EPISODES, isRecentlyAiredEpisode, loadNewReleases, newReleaseOf } = await import('./mediaBarNewRelease.js')

const day = new Date(Date.now() - 2 * 86400000).toISOString().slice(0, 10)
const ep = (number, time, played) => ({ ParentIndexNumber: 2, IndexNumber: number, PremiereDate: `${day}T${time}:00Z`, UserData: { Played: played } })
const asked = []
const api = {
  getItems: async ({ ParentId, Filters, Ids }) => {
    if (Ids) return { Items: [] }
    asked.push(Filters)
    const all = [ep(5, '12:00', ParentId === 'caughtUp'), ep(6, '08:00', ParentId === 'caughtUp')]
    return { Items: Filters === 'IsUnplayed' ? all.filter((episode) => !episode.UserData.Played) : all }
  },
}
const labels = (hideWatched) => {
  asked.length = 0
  const series = [{ Id: 'airing', Type: 'Series' }, { Id: 'caughtUp', Type: 'Series' }]
  return loadNewReleases(series, { days: 30, movieDays: 120, kinds: [NEW_EPISODES], tagline: false, hideWatched }, () => api)
}

const off = await labels(false)
assert.deepEqual(off.airing, { kind: NEW_EPISODES, season: 2, episode: 6, firstEpisode: 5, episodeCount: 2 }, 'the higher of two episodes out the same day, whatever their times')
assert.ok(off.caughtUp, 'a watched series keeps its label while Hide Watched is off')
assert.deepEqual(asked, [null, null])

const on = await labels(true)
assert.equal(on.caughtUp, undefined, 'but loses it once Hide Watched is on')
assert.deepEqual(on.airing, off.airing)
assert.deepEqual(asked, ['IsUnplayed', 'IsUnplayed'], 'the server is asked for unwatched episodes only')

// Episodes on disk up to a week before their air date count, as long as they're really there.
const now = new Date()
const inDays = (d) => ({ PremiereDate: new Date(now.getTime() + d * 86400000).toISOString() })
assert.ok(isRecentlyAiredEpisode(inDays(6), now, 30), 'an early streaming drop')
assert.ok(!isRecentlyAiredEpisode(inDays(8), now, 30), 'but not one more than a week out')
assert.ok(!isRecentlyAiredEpisode({ ...inDays(1), LocationType: 'Virtual' }, now, 30), 'nor one only known from metadata')
assert.ok(!isRecentlyAiredEpisode(inDays(-31), now, 30))

// Only a run without gaps that ends on the latest gets a range, and the count covers the newest season's episodes.
const aired = (season, number, date) => ({ ParentIndexNumber: season, IndexNumber: number, PremiereDate: `${date}T12:00:00Z` })
assert.deepEqual(newReleaseOf([aired(3, 4, '2026-11-02')]), { kind: NEW_EPISODES, season: 3, episode: 4, firstEpisode: null, episodeCount: 1 })
assert.equal(newReleaseOf([aired(3, 1, '2026-11-01'), aired(3, 2, '2026-11-08'), aired(3, 3, '2026-11-15')]).firstEpisode, 1)
assert.equal(newReleaseOf([aired(3, 3, '2026-11-01'), aired(3, 5, '2026-11-08'), aired(3, 6, '2026-11-15')]).firstEpisode, null, 'a gap')
assert.equal(newReleaseOf([aired(3, 6, '2026-11-01'), aired(3, 5, '2026-11-08')]).firstEpisode, null, "out of order, the latest isn't the highest")
const mixed = newReleaseOf([aired(2, 9, '2026-11-01'), aired(3, 1, '2026-11-08')])
assert.deepEqual([mixed.season, mixed.episode, mixed.firstEpisode, mixed.episodeCount], [3, 1, null, 1], 'only the newest season counts')

// Multi-season shows with new episodes are asked about once per server, and only a show that's
// surely unstarted gets its seasons counted. A failed read leaves the labels alone.
const recentDay = new Date(now.getTime() - 86400000).toISOString().slice(0, 10)
const shows = {
  fresh: { RecursiveItemCount: 20, UserData: { UnplayedItemCount: 20 } },
  watching: { RecursiveItemCount: 20, UserData: { UnplayedItemCount: 18 } },
  noCount: { RecursiveItemCount: 20, UserData: {} },
  lastPlayed: { RecursiveItemCount: 20, UserData: { UnplayedItemCount: 20, LastPlayedDate: '2026-01-01T00:00:00Z' } },
}
const idsAsked = []
const unstartedApi = (fail) => ({
  getItems: async ({ ParentId, Ids, Fields }) => {
    if (Ids) {
      idsAsked.push([Ids, Fields])
      if (fail) throw new Error('down')
      return { Items: Ids.split(',').map((id) => ({ Id: id, ...shows[id] })) }
    }
    const season = ParentId === 'firstSeason' ? 1 : 2
    return { Items: [aired(season, 3, recentDay), aired(season, 4, recentDay)] }
  },
})
const opts = { days: 30, movieDays: 120, kinds: [NEW_EPISODES], tagline: false, hideWatched: false }
const series = ['fresh', 'watching', 'noCount', 'lastPlayed', 'firstSeason'].map((Id) => ({ Id, Type: 'Series' }))
const marked = await loadNewReleases(series, opts, () => unstartedApi(false))
assert.deepEqual(idsAsked, [['fresh,watching,noCount,lastPlayed', 'RecursiveItemCount,UserData']])
assert.equal(marked.fresh.unstarted, true)
assert.deepEqual([marked.watching.unstarted, marked.noCount.unstarted, marked.lastPlayed.unstarted, marked.firstSeason.unstarted], [undefined, undefined, undefined, undefined])
const kept = await loadNewReleases(series.slice(0, 1), opts, () => unstartedApi(true))
assert.deepEqual(kept.fresh, { kind: NEW_EPISODES, season: 2, episode: 4, firstEpisode: 3, episodeCount: 2 })
console.log('new release labels ok')
