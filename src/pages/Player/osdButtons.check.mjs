// The Playback queue button shows only for a playlist's queue. Its id is the one other clients use, so an order or a
// hidden list synced from another client places or hides it here too.   node --conditions=browser src/pages/Player/osdButtons.check.mjs
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

registerHooks({
  resolve(spec, ctx, next) {
    if (spec.startsWith('.') && !/\.m?js$/.test(spec)) spec += '.js'
    return next(spec, ctx)
  },
})
const { osdButtons } = await import('./osdButtons.js')

const ids = (f, s = {}) => osdButtons({ canBrowseEpisodes: true, chapterCount: 1, ...f }, s).bottom.map((b) => b.id)

assert.ok(!ids({}).includes('queue'), 'no queue without a playlist')
assert.deepEqual(ids({ canQueue: true }).slice(0, 3), ['chapters', 'episodes', 'queue'], 'after Episodes')
assert.equal(osdButtons({ canQueue: true }, {}).bottom.find((b) => b.id === 'queue').action, 'queue')
assert.equal(ids({ canQueue: true }, { osdButtonOrderTv: ['queue', 'chapters'] })[0], 'queue', 'a synced order moves it')
assert.ok(!ids({ canQueue: true }, { hiddenOsdButtonsTv: ['queue'] }).includes('queue'), 'a synced hidden list hides it')
console.log('osdButtons ok')
