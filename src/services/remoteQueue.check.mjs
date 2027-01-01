// A queue sent from another client keeps its order and repeats, holds only music, and starts where
// the sender asked.
//   node --conditions=browser src/services/remoteQueue.check.mjs
import assert from 'node:assert/strict'
import { remoteQueue } from './remoteQueue.js'

const song = (Id) => ({ Id, MediaType: 'Audio' })
const film = (Id) => ({ Id, MediaType: 'Video' })

const q = remoteQueue(['a', 'b', 'a'], [song('b'), song('a')], 2)
assert.deepEqual(q.tracks.map((t) => t.Id), ['a', 'b', 'a'], 'the sender order, repeats kept')
assert.notEqual(q.tracks[0], q.tracks[2], 'a repeat is its own entry')
assert.equal(q.index, 2, 'starts on the repeat that was asked for')

assert.equal(remoteQueue(['m'], [film('m')]), null, 'a video is ignored')
const mixed = remoteQueue(['v', 'a', 'b'], [film('v'), song('a'), song('b')], 2)
assert.deepEqual(mixed.tracks.map((t) => t.Id), ['a', 'b'], 'only music is queued')
assert.equal(mixed.index, 1, 'the start follows its track once the video is gone')

assert.equal(remoteQueue(['x'], []), null, 'nothing found starts nothing')
assert.equal(remoteQueue(['a', 'b'], [song('a'), song('b')], 9).index, 1, 'a start past the end clamps')
console.log('remoteQueue ok')
