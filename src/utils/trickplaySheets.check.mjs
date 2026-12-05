// A tile's crop on a sheet Fire TV's WebView decoded smaller.
//   node src/utils/trickplaySheets.check.mjs
import assert from 'node:assert/strict'
import { scaleTile, trickplayTile } from './trickplaySheets.js'

const info = { Width: 300, Height: 168, TileWidth: 10, TileHeight: 8, ThumbnailCount: 200, Interval: 1000 }
const tile = trickplayTile(info, 57000)
assert.deepEqual([tile.x, tile.y], [2100, 840])
assert.equal(scaleTile(tile, 1), tile)
// 3000x1344 decodes as 2625x1176, so tiles are 262.5x147 there.
assert.deepEqual(scaleTile(tile, 2625 / tile.sheetWidth), { x: 1838, y: 735, width: 262, height: 147 })
// The last column stays on the sheet.
const last = scaleTile(trickplayTile(info, 79000), 7 / 8)
assert.ok(last.x + last.width <= 2625 && last.y + last.height <= 1176)
console.log('trickplaySheets ok')
