// Self-check for bleed.js: node src/ui/components/previews/bleed.check.mjs
import assert from 'node:assert/strict'
import { NO_BLEED, bled, edgeSlices, scaleBleed, stopOver, wholeScreen } from './bleed.js'

const b = { l: 600, t: 100, r: 0, b: 237.5 }
const full = { x: 0, y: 0, w: 960, h: 540 }
const near = (x, y, what) => assert.ok(Math.abs(x - y) < 1e-6, `${what}: ${x} vs ${y}`)

assert.deepEqual(bled(b, full), { x: -600, y: -100, w: 1560, h: 877.5 }, 'a full screen covers the display')
assert.deepEqual(bled(NO_BLEED, full), full, 'and stays put without a bleed')
assert.deepEqual(bled(b, { x: 40, y: 86, w: 194, h: 291 }), { x: 40, y: 86, w: 194, h: 291 }, 'a box inside the screen keeps its place')
assert.deepEqual(bled(b, { x: 480, y: 0, w: 480, h: 540 }), { x: 480, y: -100, w: 480, h: 877.5 }, 'a drawer on the right grows up and down')
assert.deepEqual(bled(scaleBleed(b, 2), { w: 1920, h: 96 }, 1920), { x: -1200, y: -200, w: 3120, h: 296 }, 'a bar at the TV size grows up and left')

const all = bled(b, full)
const whole = wholeScreen(b)
near(whole.scale * 960, all.w, 'the whole screen is as wide as the display')
near(whole.scale * 540, all.h, 'and as tall')

near(stopOver(0, 90, full, all), 600 / 1560, 'a wash to the right starts at the screen')
near(stopOver(1, 90, full, all), 1, 'and ends with it')
near(stopOver(0, 0, full, all), 237.5 / 877.5, 'one going up starts at the screen foot')
near(stopOver(0.5, 180, full, all), 370 / 877.5, 'one going down keeps its middle')
near(stopOver(0.3, 130, full, full), 0.3, 'a box the same size moves nothing')

assert.deepEqual(edgeSlices(NO_BLEED), [], 'a page that fills the display needs nothing around it')
const slices = edgeSlices(scaleBleed(b, 2))
assert.equal(slices.length, 5, 'a page on the right edge has three strips to its left, one over it and one under it')
near(slices.reduce((sum, r) => sum + r.w * r.h, 0), all.w * all.h * 4 - 1920 * 1080, 'which fill the display around it')
console.log('bleed ok')
