import assert from 'node:assert/strict'
import { resolveEpisodeCompletionTarget, exitToEpisodeCompletion } from './episodeCompletion.js'

const ep1 = { Id: 'ep-1', Type: 'Episode' }
const ep2 = { Id: 'ep-2', Type: 'Episode' }
const movie = { Id: 'mov-1', Type: 'Movie' }

// resolveEpisodeCompletionTarget
assert.equal(
  resolveEpisodeCompletionTarget({ autoPlay: false, behavior: 'nextEpisode', currentItem: ep1, nextItem: ep2 }),
  ep2
)
assert.equal(
  resolveEpisodeCompletionTarget({ autoPlay: true, behavior: 'nextEpisode', currentItem: ep1, nextItem: ep2 }),
  null
)
assert.equal(
  resolveEpisodeCompletionTarget({ autoPlay: false, behavior: 'episodeDetails', currentItem: ep1, nextItem: ep2 }),
  null
)
assert.equal(
  resolveEpisodeCompletionTarget({ autoPlay: false, behavior: 'nextEpisode', currentItem: movie, nextItem: ep2 }),
  null
)
assert.equal(
  resolveEpisodeCompletionTarget({ autoPlay: false, behavior: 'nextEpisode', currentItem: ep1, nextItem: movie }),
  null
)
assert.equal(
  resolveEpisodeCompletionTarget({ autoPlay: false, behavior: 'nextEpisode', currentItem: ep1, nextItem: ep1 }),
  null
)
for (const flag of [{ LocationType: 'Virtual' }, { IsVirtualItem: true }, { IsMissing: true }, { IsPlaceholder: true }]) {
  assert.equal(
    resolveEpisodeCompletionTarget({
      autoPlay: false,
      behavior: 'nextEpisode',
      currentItem: ep1,
      nextItem: { Id: 'ep-3', Type: 'Episode', ...flag },
    }),
    null
  )
}
const crossServerNext = { Id: 'ep-1', Type: 'Episode', _serverId: 'srv-2' }
assert.equal(
  resolveEpisodeCompletionTarget({
    autoPlay: false,
    behavior: 'nextEpisode',
    currentItem: { Id: 'ep-1', Type: 'Episode', _serverId: 'srv-1' },
    nextItem: crossServerNext,
  }),
  crossServerNext
)

// exitToEpisodeCompletion
const makeRouter = (initial) => {
  const stack = initial.map((e) => ({ options: { inHistory: true }, data: {}, ...e }))
  const calls = []
  return {
    calls,
    get stack() {
      return stack
    },
    get history() {
      return stack.slice(0, -1)
    },
    get currentRoute() {
      return stack[stack.length - 1] || null
    },
    back() {
      calls.push({ op: 'back' })
      if (stack.length > 1) stack.pop()
      return true
    },
    async to(path, data = {}, options = {}) {
      calls.push({ op: 'to', path, data, options })
      const top = stack[stack.length - 1]
      if (top && (top.options.inHistory === false || options.replace)) stack.pop()
      stack.push({ path, data, options: { inHistory: true, ...options } })
      return true
    },
  }
}

// 1. No nextItem simply goes back.
{
  const r = makeRouter([{ path: '/details/ep-1' }, { path: '/player/ep-1' }])
  await exitToEpisodeCompletion(r, { finishedItem: ep1, nextItem: null })
  assert.deepEqual(r.stack.map((e) => e.path), ['/details/ep-1'])
}

// 2. Replaces completed episode details page so Back returns to parent.
{
  const r = makeRouter([{ path: '/details/series-1' }, { path: '/details/ep-1' }, { path: '/player/ep-1' }])
  await exitToEpisodeCompletion(r, { finishedItem: ep1, nextItem: ep2 })
  assert.deepEqual(r.stack.map((e) => e.path), ['/details/series-1', '/details/ep-2'])
}

// 3. Preserves /home or series details underneath when player was not launched from ep-1 details.
{
  const r = makeRouter([{ path: '/home' }, { path: '/player/ep-1' }])
  await exitToEpisodeCompletion(r, { finishedItem: ep1, nextItem: ep2 })
  assert.deepEqual(r.stack.map((e) => e.path), ['/home', '/details/ep-2'])
}

// 4. Preserves server context and does not replace a different server's page with the same ID.
{
  const srvA = { _serverId: 'srv-a' }
  const srvB = { _serverId: 'srv-b' }
  const r = makeRouter([{ path: '/details/ep-1', data: { server: srvB } }, { path: '/player/ep-1' }])
  await exitToEpisodeCompletion(r, { finishedItem: ep1, nextItem: ep2, server: srvA })
  assert.deepEqual(r.stack.map((e) => e.path), ['/details/ep-1', '/details/ep-2'])
  assert.deepEqual(r.stack[1].data, { server: srvA })
}

// 5. Replaces launching episode page after manual Next (E1 -> E2 -> E3).
{
  const ep3 = { Id: 'ep-3', Type: 'Episode' }
  const r = makeRouter([{ path: '/details/series-1' }, { path: '/details/ep-1' }, { path: '/player/ep-1' }])
  await exitToEpisodeCompletion(r, { finishedItem: ep2, launchedItemId: 'ep-1', nextItem: ep3 })
  assert.deepEqual(r.stack.map((e) => e.path), ['/details/series-1', '/details/ep-3'])
}

// 6. Marquee style (v10) already on the series page hands off next season/episode selection and pops back.
{
  const nextInSeries = { Id: 'ep-2', Type: 'Episode', SeriesId: 'series-1', SeasonId: 'season-2' }
  const srv = { _serverId: 'srv-1' }
  let marqueeTarget = null
  const r = makeRouter([{ path: '/home' }, { path: '/details/series-1', data: { server: srv } }, { path: '/player/ep-1' }])
  await exitToEpisodeCompletion(r, {
    finishedItem: ep1,
    nextItem: nextInSeries,
    server: srv,
    detailScreenStyle: 'v10',
    onMarqueeReturn: (target) => {
      marqueeTarget = target
    },
  })
  assert.deepEqual(r.stack.map((e) => e.path), ['/home', '/details/series-1'])
  assert.deepEqual(marqueeTarget, { seriesId: 'series-1', seasonId: 'season-2', episodeId: 'ep-2', server: srv })
}

// 7. Marquee style (v10) falls back to navigating to the episode when SeasonId is absent.
{
  const nextNoSeason = { Id: 'ep-2', Type: 'Episode', SeriesId: 'series-1' }
  const r = makeRouter([{ path: '/home' }, { path: '/details/series-1' }, { path: '/player/ep-1' }])
  await exitToEpisodeCompletion(r, {
    finishedItem: ep1,
    nextItem: nextNoSeason,
    detailScreenStyle: 'v10',
  })
  assert.deepEqual(r.stack.map((e) => e.path), ['/home', '/details/series-1', '/details/ep-2'])
}

console.log('episodeCompletion.check.mjs: all assertions passed')
