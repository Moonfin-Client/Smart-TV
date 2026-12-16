// Rails keep their slots across layouts: node src/pages/Details/stage/railSlots.check.mjs
import assert from 'node:assert/strict'
import { anchoredScroll, railSlots } from './railSlots.js'

const rails = Array.from({ length: 6 }, () => ({}))
const pool = railSlots()
pool.begin()
assert.deepEqual(['similar', 'cast'].map(pool.slot), [0, 1])
assert.deepEqual(pool.rest(rails), [2, 3, 4, 5], 'The slots no rail used get cleared')

// A collection row lands above More Like This, which stays in its slot.
pool.begin()
assert.deepEqual(['collection', 'similar', 'cast'].map(pool.slot), [2, 0, 1])
assert.equal(pool.slot('similar'), 0, 'Asking twice in a pass gives the same slot')
assert.deepEqual(pool.rest(rails), [3, 4, 5])
const early = { similar: { y: 500 } }
const late = { collection: { y: 500 }, similar: { y: 1820 } }
assert.equal(anchoredScroll('similar', early, late, 200), 1520, 'Similar remains 300px below the top')
assert.equal(anchoredScroll('similar', late, early, 1520), 200)
assert.equal(anchoredScroll('collection', late, early, 200), 200, 'a row that goes away leaves scrolling to the fallback')

// A row that goes frees its slot for the next pass.
pool.begin()
assert.deepEqual(['similar', 'extras'].map(pool.slot), [0, 3])
assert.deepEqual(pool.rest(rails), [1, 2, 4, 5])
pool.begin()
assert.deepEqual(['reviews', 'similar'].map(pool.slot), [1, 0])
pool.rest(rails)

console.log('railSlots ok')
