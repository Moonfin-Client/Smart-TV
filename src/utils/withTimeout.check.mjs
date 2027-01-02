// Self-check for withTimeout: node src/utils/withTimeout.check.mjs
import assert from 'node:assert/strict'

const timers = new Map()
let nextId = 1
globalThis.setTimeout = (fn, ms) => {
  const id = nextId++
  timers.set(id, { fn, ms })
  return id
}
globalThis.clearTimeout = (id) => {
  timers.delete(id)
}
const fire = () => {
  for (const [id, timer] of [...timers]) {
    timers.delete(id)
    timer.fn()
  }
}
const macro = () => new Promise((resolve) => setImmediate(resolve))

const { withTimeout } = await import('./withTimeout.js')

// A resolved promise passes its value through and clears the timer.
let resolve
const pending = new Promise((r) => (resolve = r))
const p = withTimeout(pending, 500)
assert.equal(timers.size, 1)
assert.equal([...timers.values()][0].ms, 500)
resolve('value')
assert.equal(await p, 'value')
assert.equal(timers.size, 0, 'a settled promise clears its timer')

// A rejected promise keeps its own error and clears the timer.
let reject
const pendingError = new Promise((_, r) => (reject = r))
const failure = new Error('failed')
const failed = withTimeout(pendingError, 500)
reject(failure)
await failed.then(
  () => assert.fail('expected a rejection'),
  (err) => assert.equal(err, failure, 'the original error is forwarded'),
)
assert.equal(timers.size, 0, 'a rejection clears its timer')

// A promise that never settles rejects at the deadline.
const stalled = withTimeout(new Promise(() => {}), 250)
assert.equal([...timers.values()][0].ms, 250)
fire()
await assert.rejects(stalled, /Timed out/)
assert.equal(timers.size, 0, 'a timeout leaves no timer')

// A custom error factory controls the timeout error.
const custom = withTimeout(new Promise(() => {}), 100, () => new TypeError('advanced details timed out'))
fire()
await assert.rejects(custom, { name: 'TypeError', message: 'advanced details timed out' })
assert.equal(timers.size, 0)

// Values and failures arriving after the timeout are ignored and stay handled.
let unhandled = null
const onUnhandled = (err) => (unhandled = err)
process.on('unhandledRejection', onUnhandled)
let lateResolve
const lateValue = withTimeout(new Promise((r) => (lateResolve = r)), 50)
let lateReject
const lateError = withTimeout(new Promise((_, r) => (lateReject = r)), 50)
fire()
await assert.rejects(lateValue, /Timed out/)
await assert.rejects(lateError, /Timed out/)
lateResolve('too late')
lateReject(new Error('too late'))
await macro()
await macro()
process.removeListener('unhandledRejection', onUnhandled)
assert.equal(unhandled, null, 'late settle does not surface as an unhandled rejection')

console.log('withTimeout ok')
