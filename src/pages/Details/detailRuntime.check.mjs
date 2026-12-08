// Self-check for the details runtime and "Ends at":
// node src/pages/Details/detailRuntime.check.mjs
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

registerHooks({
  resolve(spec, ctx, next) {
    if (spec.startsWith('.') && !/\.m?js$/.test(spec)) spec += '.js'
    return next(spec, ctx)
  },
})
const { detailEndsAt, detailRuntimeTicks } = await import('./detailRuntime.js')

const MIN = 60 * 10000000
const item = ({ type = 'Movie', minutes, pct, played = false, at } = {}) => ({
  Type: type,
  ...(minutes != null ? { RunTimeTicks: minutes * MIN } : {}),
  UserData: { Played: played, ...(pct != null ? { PlayedPercentage: pct } : {}), ...(at != null ? { PlaybackPositionTicks: at * MIN } : {}) },
})

// The picked version's runtime wins, then the item's.
assert.equal(detailRuntimeTicks(item({ minutes: 100 }), { RunTimeTicks: 115 * MIN }), 115 * MIN)
assert.equal(detailRuntimeTicks(item({ minutes: 106 }), null), 106 * MIN)
assert.equal(detailRuntimeTicks(item({ minutes: 106 }), { RunTimeTicks: 0 }), 106 * MIN)
// A season's episodes added up beat its own runtime, which stays the fallback.
const eps = [item({ type: 'Episode', minutes: 42 }), item({ type: 'Episode', minutes: 0 }), item({ type: 'Episode', minutes: 48 })]
assert.equal(detailRuntimeTicks(item({ type: 'Season', minutes: 300 }), null, eps), 90 * MIN)
assert.equal(detailRuntimeTicks(item({ type: 'Season', minutes: 300 }), null, []), 300 * MIN)
// Nothing known gives 0.
assert.equal(detailRuntimeTicks(item(), null), 0)
assert.equal(detailRuntimeTicks(item({ minutes: 0 }), null), 0)

const now = new Date(2026, 11, 1, 19, 48).getTime()
Date.now = () => now
const h24 = { clockDisplay: '24-hour' }
assert.equal(detailEndsAt(item(), 106 * MIN, [], h24), 'Ends at 21:34')
assert.equal(detailEndsAt(item(), 106 * MIN, [], { clockDisplay: '12-hour' }), 'Ends at 9:34 PM')
// Part watched counts down from the resume point, and fully watched runs from the start.
assert.equal(detailEndsAt(item({ pct: 50 }), 100 * MIN, [], h24), 'Ends at 20:38')
assert.equal(detailEndsAt(item({ pct: 100 }), 60 * MIN, [], h24), 'Ends at 20:48')
// A season counts down by what's left of its unplayed episodes.
const left = [item({ type: 'Episode', minutes: 20, played: true }), item({ type: 'Episode', minutes: 60, at: 15 }), item({ type: 'Episode', minutes: 30 })]
assert.equal(detailEndsAt(item({ type: 'Season', pct: 50 }), 110 * MIN, left, h24), 'Ends at 21:03')
assert.equal(detailEndsAt(item({ type: 'Season', pct: 100 }), 20 * MIN, [item({ type: 'Episode', minutes: 20, played: true })], h24), 'Ends at 20:08')
console.log('detail runtime ok')
