// Details backdrop cycling: the backdrops a page shows, their order and timing, and a Silo series' backdrops
// learned from an episode.   node --conditions=browser src/pages/Details/detailsBackdropCycle.check.mjs
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

registerHooks({
  resolve(spec, ctx, next) {
    if (spec.startsWith('.') && !/\.(m?js|json)$/.test(spec)) spec += '.js'
    return next(spec, ctx)
  },
  load(url, ctx, next) {
    return next(url, url.endsWith('.json') ? { ...ctx, importAttributes: { type: 'json' } } : ctx)
  },
})
// URLs as a modern engine builds them. utils/jpegFormat.check.mjs covers the legacy ones.
globalThis.createImageBitmap = () => {}
const { backdropIntervalMs, borrowedBackdropUrl, createBackdropCycler, detailBackdropUrls, glassBackdropUrl } = await import('./detailsBackdropCycle.js')
const { siloItemToBaseItem } = await import('../../services/siloMapper.js')
const { registerSiloImage, registerSiloServer, siloImageTagFor } = await import('../../utils/siloUrls.js')

assert.equal(backdropIntervalMs(5000), 5000)
assert.equal(backdropIntervalMs('30000'), 30000)
assert.equal(backdropIntervalMs(999), 15000)
assert.equal(backdropIntervalMs(undefined), 15000)

// The item's own backdrops, else its parent's, each with its tag. The first is the address the page always used.
assert.deepEqual(detailBackdropUrls('http://jf', { Id: 'm', BackdropImageTags: ['t0', 't1'] }), [
  'http://jf/Items/m/Images/Backdrop?maxWidth=1920&quality=90&tag=t0',
  'http://jf/Items/m/Images/Backdrop/1?maxWidth=1920&quality=90&tag=t1',
])
assert.deepEqual(detailBackdropUrls('http://jf', { Id: 'e', BackdropImageTags: [], ParentBackdropItemId: 's', ParentBackdropImageTags: ['p0', 'p1'] }), [
  'http://jf/Items/s/Images/Backdrop?maxWidth=1920&quality=90&tag=p0',
  'http://jf/Items/s/Images/Backdrop/1?maxWidth=1920&quality=90&tag=p1',
])
assert.deepEqual(detailBackdropUrls('http://jf', { Id: 'x' }), [])

// A person borrows from a title that has one.
const titles = [{ Id: 'a' }, { Id: 'm', BackdropImageTags: ['t0', 't1'] }, { Id: 'b', BackdropImageTags: [] }]
assert.equal(borrowedBackdropUrl('http://jf', titles), detailBackdropUrls('http://jf', titles[1])[0])
assert.equal(borrowedBackdropUrl('http://jf', [titles[0]]), '')
assert.equal(
  glassBackdropUrl('http://jf/Items/m/Images/Backdrop/1?maxWidth=1920&quality=90&tag=t1'),
  'http://jf/Items/m/Images/Backdrop/1?maxWidth=640&quality=90&tag=t1&blur=3',
)

// The cycler, on a timer the check moves by hand.
let ticks = null
let intervalMs = null
globalThis.setInterval = (fn, ms) => ((ticks = fn), (intervalMs = ms), 1)
globalThis.clearInterval = () => (ticks = null)
let hidden = false
let changes = 0
const cycler = createBackdropCycler(() => changes++, () => hidden)
const urls = ['a', 'b', 'c', 'd']

// In the server's order, round and round.
assert.equal(cycler.sync(urls, false, 5000), 'a')
assert.equal(intervalMs, 5000)
const shown = []
for (let i = 0; i < 6; i++) {
  ticks()
  shown.push(cycler.sync(urls, false, 5000))
}
assert.deepEqual(shown, ['b', 'c', 'd', 'a', 'b', 'c'])
assert.equal(changes, 6)

// Out of sight, nothing moves.
hidden = true
ticks()
assert.equal(cycler.sync(urls, false, 5000), 'c')
assert.equal(changes, 6)
hidden = false

// Shuffled, the first stays first, every round shows each once, and a round never starts on the one just shown.
for (let run = 0; run < 50; run++) {
  assert.equal(cycler.sync(urls, true, 15000 + run), 'a')
  const seen = ['a']
  for (let i = 1; i < 40; i++) {
    ticks()
    seen.push(cycler.sync(urls, true, 15000 + run))
  }
  for (let i = 1; i < seen.length; i++) assert.notEqual(seen[i], seen[i - 1])
  for (let i = 0; i < seen.length; i += 4) assert.deepEqual(seen.slice(i, i + 4).sort(), urls)
}

// One backdrop, or none, starts no timer.
assert.equal(cycler.sync(['a'], true, 15000), 'a')
assert.equal(ticks, null)
assert.equal(cycler.sync([], true, 15000), '')
assert.equal(cycler.sync(urls, false, 5000), 'a')
cycler.stop()
assert.equal(ticks, null)

// A Silo episode carries its series' backdrops, which fill the series' empty slots, so its page shows them all.
const silo = 'http://silo'
registerSiloServer(silo)
const images = {
  register: (itemId, type, url, index = 0) => registerSiloImage(silo, itemId, type, url, index),
  tagFor: (itemId, type, index = 0) => siloImageTagFor(silo, itemId, type, index),
}
images.register('show', 'Backdrop', '/art/own.jpg', 0)
const episode = siloItemToBaseItem(
  { id: 'ep', content_id: 'ep', type: 'episode', title: 'Pilot', series_id: 'show', backdrop_urls: ['/art/b0.jpg', '/art/b1.jpg', '/art/b2.jpg'] },
  { images, type: 'episode' },
)
assert.deepEqual(episode.BackdropImageTags, [])
assert.deepEqual(detailBackdropUrls(silo, episode), ['http://silo/art/own.jpg', 'http://silo/art/b1.jpg', 'http://silo/art/b2.jpg'])

console.log('detailsBackdropCycle ok')
