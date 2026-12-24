// Self-check for playbackClose.js: node src/state/playbackClose.check.mjs
import assert from 'node:assert/strict'
import { closePlayback, playbackClosing, resumePatch, WATCHED } from './playbackClose.js'

const held = () => {
  let settle
  const p = new Promise((resolve, reject) => (settle = { resolve, reject }))
  return Object.assign(p, settle)
}
const tick = () => new Promise((resolve) => setTimeout(resolve, 0))

assert.equal(playbackClosing(), null)
const first = held()
let told = 0
closePlayback(first).then(() => {
  assert.equal(playbackClosing(), null, 'the pages told about it can read at once')
  told++
})
assert.ok(playbackClosing(), 'the stop is on its way')
await tick()
assert.equal(told, 0, 'nobody is told before the server answers')
first.resolve()
await tick()
assert.equal(told, 1)

// A stop that fails lets the next player go on
const failed = held()
closePlayback(failed)
failed.reject(new Error('offline'))
await playbackClosing()
assert.equal(playbackClosing(), null)

// A second player closed before it had anything to stop doesn't cover for the first one's stop
const slow = held()
closePlayback(slow)
closePlayback(undefined)
await tick()
assert.ok(playbackClosing(), 'the first stop is still on its way')
slow.resolve()
await tick()
assert.equal(playbackClosing(), null)

const MIN = 60 * 10000000
assert.deepEqual(resumePatch(60 * MIN, 120 * MIN), { PlaybackPositionTicks: 60 * MIN, PlayedPercentage: 50 })
assert.deepEqual(resumePatch(2 * MIN, 120 * MIN), { PlaybackPositionTicks: 0, PlayedPercentage: null })
assert.equal(resumePatch(115 * MIN, 120 * MIN), null, 'near the end the server decides')
assert.equal(resumePatch(2 * MIN, 4 * MIN), null, 'so it does for a short video')
assert.equal(resumePatch(5 * MIN, undefined), null)
assert.equal(resumePatch(NaN, 120 * MIN), null)
assert.equal(resumePatch(120 * MIN, 120 * MIN, true), WATCHED, 'played to its end')
assert.equal(resumePatch(4 * MIN, 4 * MIN, true), WATCHED, 'so is a short video')
assert.deepEqual(resumePatch(60 * MIN, 120 * MIN, true), { PlaybackPositionTicks: 60 * MIN, PlayedPercentage: 50 }, "a stream cut off halfway isn't")
assert.equal(resumePatch(5 * MIN, undefined, true), null)
console.log('playbackClose ok')
