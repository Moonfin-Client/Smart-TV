// node src/pages/Details/modern/grid.check.mjs
import assert from 'node:assert/strict'
import { gridColumns } from './grid.js'

// Posters 24px apart take seven columns wherever Modern's content runs: without a side nav (1804),
// beside the reel or mosaic sidebar (1742) and beside the classic rail (1688).
assert.deepEqual(gridColumns(1804, 240, 24), { cols: 7, w: 237, scale: 237 / 240 })
assert.deepEqual(gridColumns(1742, 240, 24), { cols: 7, w: 228, scale: 228 / 240 })
assert.deepEqual(gridColumns(1688, 240, 24), { cols: 7, w: 220, scale: 220 / 240 })
// The row's cards and gaps never run past the width.
for (const width of [1688, 1742, 1804, 1000, 500]) {
  const { cols, w } = gridColumns(width, 240, 24)
  assert.ok(cols * w + (cols - 1) * 24 <= width, `width ${width}`)
}
// A card never grows past its usual width, however much room there is.
assert.deepEqual(gridColumns(400, 240, 24), { cols: 1, w: 240, scale: 1 })
// Wide stills keep their four columns at the usual size.
assert.deepEqual(gridColumns(1804, 384, 24), { cols: 4, w: 384, scale: 1 })
console.log('grid ok')
