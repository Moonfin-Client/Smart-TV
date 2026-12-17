// A Silo series in a catalog list keeps the viewer's episode counts in user_state, which is what tells a started
// show apart from a new one.
//   node --conditions=browser src/services/siloSeriesCounts.check.mjs
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

registerHooks({
  resolve(spec, ctx, next) {
    if (spec.startsWith('.') && !/\.m?js$/.test(spec)) spec += '.js'
    return next(spec, ctx)
  },
})
const { siloItemToBaseItem } = await import('./siloMapper.js')
const images = { register: () => null, tagFor: () => null }

const series = (state) => siloItemToBaseItem({ content_id: 'series-tvdb-73871', type: 'series', title: 'Futurama', season_count: 8, user_state: state }, { type: 'series', images })
const started = series({ played: false, watched_count: 1, unplayed_count: 139 })
assert.equal(started.RecursiveItemCount, 140)
assert.equal(started.UserData.UnplayedItemCount, 139)
const fresh = series({ played: false, watched_count: 0, unplayed_count: 140 })
assert.equal(fresh.RecursiveItemCount, 140)
assert.equal(fresh.UserData.UnplayedItemCount, 140)
// Without counts nothing is made up.
assert.equal('RecursiveItemCount' in series({ played: false }), false)

// A show that hasn't aired yet reads Unreleased, as Jellyfin says it.
const status = (show_status) => siloItemToBaseItem({ content_id: 'series-tvdb-73871', type: 'series', title: 'Futurama', show_status }, { type: 'series', images }).Status
assert.deepEqual(['Returning Series', 'In Production', 'Planned', 'Pilot', 'Ended', 'Canceled'].map(status), ['Continuing', 'Unreleased', 'Unreleased', 'Unreleased', 'Ended', 'Ended'])
console.log('siloSeriesCounts ok')
