import assert from 'node:assert/strict'
import { createSubtitleRaster, retainSubtitlePixels } from './subtitleRaster.js'

let allocations = 0
let resizes = 0
let clears = 0
let region = null
let maxArea = 0
const raster = createSubtitleRaster(() => {
  allocations++
  const isScratch = allocations === 1
  let width = 300
  let height = 150
  const ctx = { clearRect: (...args) => { clears++; region = args } }
  return {
    get width() { return width },
    set width(v) { resizes++; width = v; if (isScratch) maxArea = Math.max(maxArea, width * height) },
    get height() { return height },
    set height(v) { resizes++; height = v; if (isScratch) maxArea = Math.max(maxArea, width * height) },
    getContext: () => ctx,
  }
})
const first = raster.prepare(800, 120)
assert.equal(first.temporary, false)
for (let i = 0; i < 10000; i++) {
  const surface = raster.prepare(400 + i % 400, 100)
  assert.equal(surface.canvas, first.canvas)
}
assert.equal(allocations, 1)
assert.equal(resizes, 1)
assert.equal(clears, 10001)
assert.deepEqual(region, [0, 0, 799, 100])
const wide = raster.prepare(1900, 120)
const tall = raster.prepare(500, 900)
assert.equal(wide.canvas, tall.canvas)
assert.ok(tall.canvas.width * tall.canvas.height <= 1024 * 1024)
const oversized = raster.prepare(1920, 1080)
assert.equal(oversized.temporary, true)
assert.notEqual(oversized.canvas, tall.canvas)
assert.equal(raster.measureCanvas(), tall.canvas)
assert.ok(maxArea <= 1024 * 1024, 'no intermediate canvas size exceeded the pixel cap')

// Tall cue followed by a wide cue: both pictures fit the cap, but resizing
// width first would leave the backing store at 1406x839 on the way through.
let probeMaxArea = 0
const probe = createSubtitleRaster(() => {
  let width = 300
  let height = 150
  const ctx = { clearRect: () => {} }
  return {
    get width() { return width },
    set width(v) { width = v; probeMaxArea = Math.max(probeMaxArea, width * height) },
    get height() { return height },
    set height(v) { height = v; probeMaxArea = Math.max(probeMaxArea, width * height) },
    getContext: () => ctx,
  }
})
probe.prepare(400, 839)
probe.prepare(1406, 100)
assert.ok(probeMaxArea <= 1024 * 1024, 'tall-to-wide resize stayed within the pixel cap')
probe.dispose()
raster.dispose()
assert.equal(tall.canvas.width, 0)
assert.equal(tall.canvas.height, 0)
assert.notEqual(raster.measureCanvas(), tall.canvas)

const pixels = { width: 800, height: 120 }
const source = retainSubtitlePixels(pixels, true)
source.loaded()
assert.equal(source.read(), pixels, 'the current cue can be uploaded again after eviction')
source.release()
assert.equal(source.read(), null, 'replacement and teardown release the pixels')
const large = retainSubtitlePixels({ width: 1920, height: 1080 }, true)
large.loaded()
assert.equal(large.read(), null)
const otherPlatform = retainSubtitlePixels(pixels, false)
otherPlatform.loaded()
assert.equal(otherPlatform.read(), null)
console.log('subtitle raster ok')
