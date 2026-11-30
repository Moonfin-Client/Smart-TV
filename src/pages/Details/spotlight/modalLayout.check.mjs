// Spotlight's section modal grids: node --conditions=browser src/pages/Details/spotlight/modalLayout.check.mjs
import assert from 'node:assert/strict'
import { stubUnloadable } from '../../../../scripts/stubUnloadable.mjs'

stubUnloadable()
const { layoutModal, BODY_W } = await import('./modalLayout.js')

const items = (n) => Array.from({ length: n }, (_, i) => ({ Id: `i${i}`, Name: `Title ${i}`, Type: 'Movie' }))
const cards = (aspect, kind = 'media') => layoutModal({ sections: [{ kind, aspect, items: items(12) }] }, {}, {}).cells.filter((c) => c.kind === 'card')
const perRow = (cells) => cells.filter((c) => c.row === cells[0].row).length

// Posters 24px apart take six columns across the body (five at their usual 240px), each 234px wide.
const posters = cards('portrait')
assert.equal(perRow(posters), 6)
assert.deepEqual([posters[0].cardW, posters[0].cardH], [234, 351])
// The line never runs past the body, and the Seerr grid (centered) gets the same columns.
const line = posters.filter((c) => c.row === posters[0].row)
assert.ok(line[line.length - 1].x + line[line.length - 1].w <= BODY_W)
assert.equal(perRow(cards('portrait', 'seerr')), 6)
// Wide stills go from three 384px columns to four 363px ones by the same rule.
const stills = cards('landscape')
assert.equal(perRow(stills), 4)
assert.deepEqual([stills[0].cardW, stills[0].cardH], [363, 204])
// Each cell carries its scale, so the card drawn in it (classic 240x360 / 384x216 by default) fills it exactly.
assert.deepEqual([Math.round(240 * posters[0].scale), Math.round(360 * posters[0].scale)], [234, 351])
assert.deepEqual([Math.round(384 * stills[0].scale), Math.round(216 * stills[0].scale)], [363, 204])
console.log('modalLayout ok')
