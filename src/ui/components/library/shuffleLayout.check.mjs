import assert from 'node:assert/strict'
import { ALSO, BOX, GRID, MAIN, OPTS, PANEL, RAIL, alsoXs, barXs, gridCell, gridMove, gridScroll, railYs, rowXs, tileW } from './shuffleLayout.js'

// The panel is centered, the bars span the box, and the question column ends where the box does.
assert.equal(PANEL.x * 2 + PANEL.w, 1920)
assert.equal(PANEL.y * 2 + PANEL.h, 1080)
const bars = barXs(5)
assert.equal(bars[0].x, BOX.x)
assert.equal(bars[4].x + bars[4].w, BOX.x + BOX.w)
assert.equal(MAIN.x + MAIN.w, BOX.x + BOX.w)
// Four grid columns fill the padded column, four simple tiles the whole one.
assert.equal(GRID.x - MAIN.x, OPTS.pad)
assert.equal(gridCell(3, GRID.h).x + GRID.w, MAIN.w - 2 * OPTS.pad)
assert.equal(tileW(4) * 4 + 3 * 24, MAIN.w)
assert.deepEqual(gridCell(5, GRID.h), { x: GRID.w + GRID.gap, y: GRID.h + GRID.gap })
// Answered rail rows are taller.
assert.deepEqual(railYs([true, false, false]), [RAIL.y, RAIL.y + RAIL.doneH + RAIL.gap, RAIL.y + RAIL.doneH + RAIL.rowH + 2 * RAIL.gap])

// Arrows in a 10 tile grid: left from the first column and down from the last row leave it, down into a
// short last row lands on its last tile, right stops at the end.
assert.equal(gridMove(4, 'left', 10, 4), -1)
assert.equal(gridMove(5, 'left', 10, 4), 4)
assert.equal(gridMove(3, 'right', 10, 4), 3)
assert.equal(gridMove(9, 'right', 10, 4), 9)
assert.equal(gridMove(2, 'up', 10, 4), 2)
assert.equal(gridMove(6, 'up', 10, 4), 2)
assert.equal(gridMove(6, 'down', 10, 4), 9)
assert.equal(gridMove(7, 'down', 10, 4), 9)
assert.equal(gridMove(8, 'down', 10, 4), -1)
assert.equal(gridMove(1, 'down', 3, 3), -1)
assert.equal(gridMove(0, 'left', 3, 3), -1)
assert.equal(gridMove(1, 'right', 3, 3), 2)

// Scrolling keeps the focused row in the band.
const stride = GRID.h + GRID.gap
assert.equal(gridScroll(0, 0, GRID.h), 0)
assert.equal(gridScroll(12, 0, GRID.h), 3 * stride + GRID.h - OPTS.h)
assert.equal(gridScroll(4, 3 * stride, GRID.h), stride)
assert.deepEqual(rowXs([100, 50, 20], 96, 12), [96, 208, 270])
// Also fits ends at the right padding whatever its count.
assert.equal(alsoXs(4)[3] + ALSO.w, ALSO.right)
assert.equal(alsoXs(2)[1] + ALSO.w, ALSO.right)
assert.equal(alsoXs(4)[1] - alsoXs(4)[0], ALSO.w + ALSO.gap)
console.log('shuffleLayout ok')
