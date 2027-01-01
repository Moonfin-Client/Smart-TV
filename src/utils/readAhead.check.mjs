// Checks reads sent ahead.
//   node src/utils/readAhead.check.mjs
import assert from 'node:assert/strict'
import { readAhead, takeAhead } from './readAhead.js'

let reads = 0
const read = (answer) => () => (reads++, answer instanceof Error ? Promise.reject(answer) : Promise.resolve(answer))
let t = 0
const now = () => t

readAhead('a', read('early'), now)
assert.equal(await takeAhead('a', read('late'), now), 'early', 'the first caller takes the read sent ahead')
assert.equal(await takeAhead('a', read('late'), now), 'late', 'and the next one reads again')
readAhead('b', read(new Error('down')), now)
assert.equal(await takeAhead('b', read('again'), now), 'again', 'a failed read is tried again')
readAhead('c', read('old'), now)
t = 10000
assert.equal(await takeAhead('c', read('new'), now), 'new', 'too old to take')
assert.equal(reads, 6, "a read taken over is never sent twice")
console.log('readAhead ok')
