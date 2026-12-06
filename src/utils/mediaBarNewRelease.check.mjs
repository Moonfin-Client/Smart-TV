// Self-check that a new episodes label names the highest episode out on the newest day, and skips
// watched episodes while Home's Hide Watched is on:
// node src/utils/mediaBarNewRelease.check.mjs
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

registerHooks({
  resolve(spec, ctx, next) {
    if (spec.startsWith('.') && !/\.m?js$/.test(spec)) spec += '.js'
    return next(spec, ctx)
  },
})
const { NEW_EPISODES, loadNewReleases } = await import('./mediaBarNewRelease.js')

const day = new Date(Date.now() - 2 * 86400000).toISOString().slice(0, 10)
const ep = (number, time, played) => ({ ParentIndexNumber: 2, IndexNumber: number, PremiereDate: `${day}T${time}:00Z`, UserData: { Played: played } })
const asked = []
const api = {
  getItems: async ({ ParentId, Filters }) => {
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
assert.deepEqual(off.airing, { kind: NEW_EPISODES, season: 2, episode: 6 }, 'the higher of two episodes out the same day, whatever their times')
assert.ok(off.caughtUp, 'a watched series keeps its label while Hide Watched is off')
assert.deepEqual(asked, [null, null])

const on = await labels(true)
assert.equal(on.caughtUp, undefined, 'but loses it once Hide Watched is on')
assert.deepEqual(on.airing, off.airing)
assert.deepEqual(asked, ['IsUnplayed', 'IsUnplayed'], 'the server is asked for unwatched episodes only')
console.log('new release labels ok')
