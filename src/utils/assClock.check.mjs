// The clock ASS subtitles are drawn at: even between the player's steps, never back while it plays,
// and worked out in the worker as each frame is drawn.
//   node --conditions=browser src/utils/assClock.check.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import { createSmoothClock, followAssClock, holdAssTime, keepShownTime } from './assRenderer.js'

// A clock read every 40 ms that moves in 200 ms steps, stalls for a second at 4 s, and seeks back at 8 s.
const smooth = createSmoothClock(0)
const player = (wall) => (wall < 4 ? wall : wall < 5 ? 4 : wall < 8 ? wall - 1 : wall - 7)
let previous = 0
for (let i = 0; i <= 250; i++) {
  const wall = i / 25
  const { seconds, jumped } = smooth(Math.floor(player(wall) * 5 + 1e-6) / 5, wall)
  assert.equal(jumped, i === 200, `a jump only at the seek, at ${wall}`)
  if (i === 200) assert.equal(seconds, 1, 'a seek back is followed at once')
  else {
    assert.ok(seconds >= previous, `never back while it plays, at ${wall}`)
    assert.ok(Math.abs(seconds - player(wall)) <= 0.3 + 1e-6, `close to the player at ${wall}`)
  }
  if (wall > 1 && wall < 4) assert.ok(seconds > previous, `moves between the steps, at ${wall}`)
  if (wall > 7 && wall < 8) assert.ok(seconds - player(wall) < 0.1, 'the lead from the stall is gone')
  previous = seconds
}

// AVPlay reports about every 500 ms, which the lead has to cover for the clock to keep moving.
const avplay = createSmoothClock(0)
let before = -1
for (let i = 0; i <= 250; i++) {
  const wall = i / 25
  const { seconds } = avplay(Math.floor(wall * 2 + 1e-6) / 2, wall)
  if (wall > 1) assert.ok(seconds > before && Math.abs(seconds - wall) < 0.1, `even through long steps, at ${wall}`)
  before = seconds
}
assert.equal(keepShownTime(30.5, 30), 30.5, 'nor does a pause between them go back')
const quick = createSmoothClock(0)
quick(0, 0)
quick(0.5, 0.5)
quick(0.5, 1.1)
const shrunk = quick(0.7, 1.1)
assert.ok(shrunk.seconds > 1 && shrunk.until >= shrunk.seconds, 'a lead that shrinks takes nothing back')

// Xbox's clock runs on from its last report and goes back to a late one.
const xbox = createSmoothClock(10.25)
const drawn = [[10.25, 0], [10.292, 0.042], [10.25, 0.084], [10.285, 0.126]].map(([reading, wall]) => xbox(reading, wall))
assert.ok(drawn.every((point, i) => !point.jumped && (!i || point.seconds >= drawn[i - 1].seconds)), 'a late report never takes it back')
assert.equal(xbox(10.1, 0.2, true).seconds, 10.1, 'a short seek back does')

// Pausing or playing on from a line that was drawn a little ahead of the player keeps that line.
assert.equal(keepShownTime(30.2, 30), 30.2)
assert.equal(keepShownTime(30.2, 20), 20, 'a seek back')
assert.equal(keepShownTime(30.2, 31), 31)
assert.equal(keepShownTime(null, 31), 31)
const resumed = createSmoothClock(30.2)
assert.deepEqual([resumed(30, 100).seconds, resumed(30, 100).jumped], [30.2, false])
assert.equal(createSmoothClock(30.2)(20, 100).seconds, 20)

// The app's side.
let send = null
globalThis.setInterval = (fn) => {
  send = fn
  return 1
}
globalThis.clearInterval = () => (send = null)
const sent = []
const renderer = {
  worker: { postMessage: (message) => sent.push(message) },
  setIsPaused: (isPaused, currentTime) => sent.push({ target: 'video', isPaused, currentTime }),
}
let position = null
const stop = followAssClock(renderer, () => position, 30)
assert.deepEqual(sent.map((m) => m.target), ['player-clock', 'video'], 'the clock is there before the first frame')
assert.equal(sent[0].seconds, 30)
assert.equal(sent[0].rate, 0, 'held until the player has a position')
send()
assert.equal(sent.length, 2, 'nothing to say without a position')
position = 12
send()
assert.equal(sent.pop().seconds, 12)
position = null
send()
position = 11.8
send()
assert.equal(sent.pop().seconds, 11.8, 'a short seek back, which has no position on its way')
position = null
send()
position = -0.5
send()
const early = sent.pop()
assert.ok(early.seconds < 0 && early.until <= 0, 'a delay leaves the clock short of the first line')
renderer.worker = null
send()
const left = stop()
assert.ok(left >= 0 && left <= 0.3, 'the time on screen as it stops')
assert.equal(send, null)
assert.doesNotThrow(followAssClock(null, () => 0, 0), 'no renderer, nothing to follow')

// Paused: only a move the player really made is drawn.
const drawnAt = []
const held = { worker: {}, setIsPaused: (paused, seconds) => drawnAt.push(seconds), setCurrentTime: (seconds) => drawnAt.push(seconds) }
position = null
const release = holdAssTime(held, () => position, 40.1)
assert.deepEqual(drawnAt.splice(0), [40.1, 40.1], 'sent again once paused, since the first is not drawn')
send()
position = 40
send()
assert.deepEqual(drawnAt, [], 'a time just behind does not bring back the line before')
position = 25
send()
assert.deepEqual(drawnAt, [25], 'a seek that landed late does')
assert.equal(release(), 25)
// Held where a seek landed, which the TV then corrects a little.
position = 20
const releaseLanded = holdAssTime(held, () => position, 20)
drawnAt.length = 0
position = 19.8
send()
assert.deepEqual(drawnAt, [19.8], 'a small correction back after a seek is followed')
releaseLanded()

// The worker's side.
let now = 1000
const passed = []
const cleared = []
const worker = {
  Date: { now: () => now },
  Math,
  clearTimeout: (id) => cleared.push(id),
  getCurrentTime: () => -1,
  onmessage: (message) => passed.push(message.data.target),
  _isPaused: false,
  rafId: 7,
  calledMain: true,
  messageResenderTimeout: null,
}
for (const name of ['render', 'blendRender', 'lossyRender']) worker[name] = () => passed.push(name)
worker.self = worker
vm.runInNewContext(readFileSync(new URL('../../scripts/ass-worker-clock.js', import.meta.url), 'utf8'), worker)
const clock = (fields) => worker.onmessage({ data: { target: 'player-clock', at: now, seconds: 10, rate: 1, until: 10.3, jumped: false, ...fields } })
assert.equal(worker.getCurrentTime(), -1, "the worker's own time until the app sends one")
clock({ at: 900, jumped: true })
assert.equal(worker.getCurrentTime(), 10.1, 'a message that waited 100 ms is not late')
clock({ seconds: 10.05 })
assert.equal(worker.getCurrentTime(), 10.1, 'never back')
now += 5000
assert.equal(worker.getCurrentTime(), 10.3, 'no further than the limit')
clock({ seconds: 2, until: 2.3, jumped: true })
assert.equal(worker.getCurrentTime(), 2, 'back when the player went back')
assert.deepEqual(passed, [], "the clock is not libass's to handle")
clock({ seconds: -5, until: -4.7, jumped: true })
assert.equal(worker.getCurrentTime(), 0, 'held at the start until a delay is over')
worker.blendRender()
assert.deepEqual(cleared, [7], 'a draw in between leaves one loop')
worker.onmessage({ data: { target: 'video', isPaused: true, currentTime: 2 } })
assert.equal(worker.getCurrentTime(), -1, 'a pause goes back to the time it was sent')
assert.deepEqual(passed, ['blendRender', 'video'])
// What the library kept while it started goes first.
worker.messageResenderTimeout = 9
worker.messageResender = () => {
  worker.messageResenderTimeout = null
  passed.push('kept')
}
worker.getRenderMethod = () => worker.render
worker.postMessage = (message) => passed.push(message.drawn)
worker.onmessage({ data: { target: 'draw-now', id: 5 } })
assert.deepEqual(passed.slice(-3), ['kept', 'render', 5])
worker.calledMain = false
clock({ seconds: 50, until: 50.3, jumped: true })
assert.equal(passed.at(-1), 'player-clock', 'the library keeps it until the track is loaded')
console.log('ass clock ok')
