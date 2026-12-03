// node --conditions=browser src/pages/Details/seasonExtras.check.mjs
import assert from 'node:assert/strict'
import { stubUnloadable } from '../../../scripts/stubUnloadable.mjs'

stubUnloadable()
const { seasonWithExtras } = await import('./extraCategories.js')
const { showsExtrasButton } = await import('./minimalist/minimalistRules.js')

// Only a season the server counts extras for is asked, so seasons without any, or not loaded yet,
// come back as null and the page reads nothing.
const seasons = [
  { Id: 's1', IndexNumber: 1, SpecialFeatureCount: 2 },
  { Id: 's2', IndexNumber: 2, SpecialFeatureCount: 0 },
  { Id: 's3', IndexNumber: 3 },
]
assert.equal(seasonWithExtras(seasons, 1), 's1')
assert.equal(seasonWithExtras(seasons, 2), null)
assert.equal(seasonWithExtras(seasons, 3), null)
assert.equal(seasonWithExtras(seasons, 4), null)
assert.equal(seasonWithExtras([], 1), null)
assert.equal(seasonWithExtras(seasons, null), null)

// Minimalist shows its Extras button whenever there are extras, a show's page included, except in
// Kids Mode.
assert.equal(showsExtrasButton([{ Id: 'x' }], false), true)
assert.equal(showsExtrasButton([{ Id: 'x' }], true), false)
assert.equal(showsExtrasButton([], false), false)
console.log('season extras ok')
