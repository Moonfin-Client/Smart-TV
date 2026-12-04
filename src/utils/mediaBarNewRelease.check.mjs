import assert from 'node:assert/strict'
import { NEW_EPISODES, NEW_MOVIE, NEW_SEASON, NEW_SERIES, loadNewReleases, newReleaseOf } from './mediaBarNewRelease.js'

const ep = (season, number, iso, extra = {}) => ({
  Type: 'Episode',
  ParentIndexNumber: season,
  IndexNumber: number,
  PremiereDate: iso,
  LocationType: 'FileSystem',
  ...extra,
})

// Ordinary single episode: episodeCount 1, no range.
const single = newReleaseOf([ep(4, 3, '2026-10-30T00:00:00Z')], null)
assert.equal(single.kind, NEW_EPISODES)
assert.equal(single.season, 4)
assert.equal(single.episode, 3)
assert.equal(single.firstEpisode, null)
assert.equal(single.episodeCount, 1)

// Contiguous multi-episode span produces a range.
const range = newReleaseOf([
  ep(4, 2, '2026-10-16T00:00:00Z'),
  ep(4, 3, '2026-10-23T00:00:00Z'),
  ep(4, 4, '2026-10-30T00:00:00Z'),
], null)
assert.equal(range.firstEpisode, 2)
assert.equal(range.episode, 4)
assert.equal(range.episodeCount, 3)

// Same UTC calendar day tie-breaks by IndexNumber even when timestamps differ.
const sameDay = newReleaseOf([
  ep(2, 6, '2026-10-30T08:00:00Z'),
  ep(2, 5, '2026-10-30T12:00:00Z'),
], null)
assert.equal(sameDay.firstEpisode, 5)
assert.equal(sameDay.episode, 6)
assert.equal(sameDay.episodeCount, 2)

// Nonconsecutive episodes omit the range so watched episodes in between aren't implied as new.
const sparse = newReleaseOf([
  ep(2, 2, '2026-10-20T00:00:00Z'),
  ep(2, 5, '2026-10-30T00:00:00Z'),
], null)
assert.equal(sparse.firstEpisode, null)
assert.equal(sparse.episode, 5)
assert.equal(sparse.episodeCount, 2)

// Out-of-order air dates with contiguous numbers (3, 5, 4) omit the range when latest !== max.
const outOfOrder = newReleaseOf([
  ep(2, 3, '2026-10-20T00:00:00Z'),
  ep(2, 5, '2026-10-25T00:00:00Z'),
  ep(2, 4, '2026-10-30T00:00:00Z'),
], null)
assert.equal(outOfOrder.firstEpisode, null)
assert.equal(outOfOrder.episode, 4)
assert.equal(outOfOrder.episodeCount, 3)

// Unstarted single-season show is labeled New Series; unstarted multi-season carries seasonCount.
const unstartedSingle = newReleaseOf([ep(1, 4, '2026-10-30T00:00:00Z')], null, {
  seriesStarted: false,
  seriesSeasonCount: 1,
})
assert.equal(unstartedSingle.kind, NEW_SERIES)
assert.equal(unstartedSingle.season, 1)

const unstartedMulti = newReleaseOf([ep(2, 10, '2026-10-30T00:00:00Z')], null, {
  seriesStarted: false,
  seriesSeasonCount: 2,
})
assert.equal(unstartedMulti.kind, NEW_EPISODES)
assert.equal(unstartedMulti.seasonCount, 2)
assert.equal(unstartedMulti.episode, null)
assert.equal(unstartedMulti.episodeCount, 1)

// Full-season same-day drop still classifies as New Season even when unstarted.
const drop = [
  ep(2, 1, '2026-10-30T00:00:00Z'),
  ep(2, 2, '2026-10-30T00:00:00Z'),
  ep(2, 3, '2026-10-30T00:00:00Z'),
]
assert.equal(newReleaseOf(drop, drop, { seriesStarted: false, seriesSeasonCount: 2 }).kind, NEW_SEASON)

// loadNewReleases respects hideWatched for both movies and series episodes.
const recentIso = new Date(Date.now() - 2 * 86400000).toISOString()
const fakeApi = {
  getItems: async ({ ParentId, Filters }) => {
    const all = ParentId === 'yj'
      ? [
          ep(4, 3, recentIso, { UserData: { Played: false } }),
          ep(4, 2, recentIso, { UserData: { Played: true } }),
        ]
      : [ep(2, 6, recentIso, { UserData: { Played: true } })]
    return { Items: Filters === 'IsUnplayed' ? all.filter((e) => !e.UserData.Played) : all }
  },
}
const slides = [
  { Id: 'm-seen', Type: 'Movie', PremiereDate: recentIso, Taglines: ['Seen'], UserData: { Played: true } },
  { Id: 'm-new', Type: 'Movie', PremiereDate: recentIso, Taglines: ['Fresh'], UserData: { Played: false } },
  { Id: 'yj', Type: 'Series', ChildCount: 4, RecursiveItemCount: 20, UserData: { Played: false, UnplayedItemCount: 1 } },
  { Id: 'sp', Type: 'Series', ChildCount: 2, RecursiveItemCount: 12, UserData: { Played: true, UnplayedItemCount: 0 } },
]
const hidden = await loadNewReleases(
  slides,
  { days: 30, movieDays: 120, kinds: [NEW_SERIES, NEW_SEASON, NEW_EPISODES, NEW_MOVIE], tagline: true, hideWatched: true },
  () => fakeApi
)
assert.equal(hidden['m-seen'], undefined)
assert.equal(hidden['m-new'].kind, NEW_MOVIE)
assert.equal(hidden['yj'].episode, 3)
assert.equal(hidden['yj'].episodeCount, 1)
assert.equal(hidden['sp'], undefined)

const shown = await loadNewReleases(
  slides,
  { days: 30, movieDays: 120, kinds: [NEW_SERIES, NEW_SEASON, NEW_EPISODES, NEW_MOVIE], tagline: true, hideWatched: false },
  () => fakeApi
)
assert.equal(shown['m-seen'].kind, NEW_MOVIE)
assert.equal(shown['sp'].episode, 6)

// Series with UserData but missing RecursiveItemCount / UnplayedItemCount is treated as unknown, not unstarted.
const unknownProgress = await loadNewReleases(
  [{ Id: 'yj', Type: 'Series', ChildCount: 4, UserData: { Played: false } }],
  { days: 30, movieDays: 120, kinds: [NEW_SERIES, NEW_SEASON, NEW_EPISODES, NEW_MOVIE], tagline: true, hideWatched: true },
  () => fakeApi
)
assert.equal(unknownProgress['yj'].kind, NEW_EPISODES)
assert.equal(unknownProgress['yj'].episode, 3)
assert.equal(unknownProgress['yj'].seasonCount, undefined)
