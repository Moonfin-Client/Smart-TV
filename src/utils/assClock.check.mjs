// The ASS renderer on the player's clock: only times the player gave, for as long as it plays.
//   node --conditions=browser src/utils/assClock.check.mjs
import assert from 'node:assert/strict'
import { followAssClock } from './assRenderer.js'

let send = null
globalThis.setInterval = (fn) => {
  send = fn
  return 1
}
globalThis.clearInterval = () => (send = null)

const sent = []
let rate = 1
const renderer = { setRate: (value) => (rate = value), setIsPaused: (paused, seconds) => sent.push([paused, seconds]) }

let position = null
const stop = followAssClock(renderer, () => position, 30)
assert.ok(rate > 0 && rate < 0.001, 'the worker adds next to nothing of its own, and 0 would be ignored')
assert.deepEqual(sent.pop(), [false, 30], 'the start time until the player has a position')
position = 31
send()
assert.deepEqual(sent.pop(), [false, 31])
send()
assert.deepEqual(sent.pop(), [false, 31], 'a stalled player holds the time, and is still sent so the worker stays awake')
position = null
send()
assert.deepEqual(sent.pop(), [false, 31], 'the last time while the player has none')
position = -0.5
send()
assert.deepEqual(sent.pop(), [false, 0], 'a delay never asks for a time before the start')
stop()
assert.equal(send, null)
assert.doesNotThrow(followAssClock(null, () => 0, 0), 'no renderer, nothing to follow')
console.log('ass clock ok')
