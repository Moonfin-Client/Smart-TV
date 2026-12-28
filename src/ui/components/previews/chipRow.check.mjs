import assert from 'node:assert/strict'
import { chipRowLayout, wholeItems } from './chipRow.js'

// Chips that fit end at the column's right edge.
const fit = chipRowLayout([{ w: 100 }, { w: 50 }], 1000, 10)
assert.equal(fit.boxW, 170)
assert.equal(fit.boxX, 830)
assert.equal(fit.boxX + fit.items[1].off + fit.items[1].w, 1000)
assert.equal(fit.max, 0)
// Chips that don't fit start at the left and scroll by what's left over.
const over = chipRowLayout([{ w: 600 }, { w: 600 }], 1000, 10)
assert.equal(over.boxX, 0)
assert.equal(over.items[0].off, 10)
assert.equal(over.max, 220)
// A row that only shows whole items stays put until the chosen one is past an end.
const row = [0, 110, 220, 330, 440].map((x) => ({ x, w: 100 }))
assert.deepEqual(wholeItems(row, 0, 0, 325), { first: 0, last: 2 })
assert.deepEqual(wholeItems(row, 0, 2, 325), { first: 0, last: 2 })
assert.deepEqual(wholeItems(row, 0, 3, 325), { first: 1, last: 3 })
assert.deepEqual(wholeItems(row, 2, 3, 325), { first: 2, last: 4 })
assert.deepEqual(wholeItems(row, 2, 1, 325), { first: 1, last: 3 })
assert.deepEqual(wholeItems(row, 4, 4, 325), { first: 2, last: 4 })
// One wider than the room still shows, and a shorter list brings the row back.
assert.deepEqual(wholeItems([{ x: 0, w: 50 }, { x: 60, w: 900 }], 0, 1, 325), { first: 1, last: 1 })
assert.deepEqual(wholeItems([{ x: 0, w: 100 }], 3, 0, 325), { first: 0, last: 0 })
console.log('chipRow ok')
