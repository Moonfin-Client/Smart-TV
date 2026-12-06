import assert from 'node:assert/strict'
import { firstCardToDraw, cardsStartingBefore } from './rowWindow.js'

const posters = Array.from({ length: 6 }, (_, i) => ({ x: i * 177 }))
const width = () => 157
assert.equal(firstCardToDraw(posters, 5, 0, width), 0)
assert.equal(firstCardToDraw(posters, 5, 177 + 157, width), 1)
assert.equal(firstCardToDraw(posters, 2, 5000, width), 1)
assert.equal(firstCardToDraw(posters.slice(0, 2), 12, 5000, width), 1)
assert.equal(cardsStartingBefore(posters, 0), 0)
assert.equal(cardsStartingBefore(posters, 178), 2)
assert.equal(cardsStartingBefore(posters, 5000), 6)
console.log('rowWindow ok')
