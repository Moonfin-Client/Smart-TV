// Self-check for Seerr request body deadlines: node --conditions=browser src/services/seerrApi.check.mjs
import assert from 'node:assert/strict'
import { stubUnloadable } from '../../scripts/stubUnloadable.mjs'

stubUnloadable()
const { sendRequest } = await import('./seerrApi.js')

let now = 0
let nextId = 1
const timers = new Map()
globalThis.setTimeout = (fn, ms) => {
  const id = nextId++
  timers.set(id, { fn, ms, at: now + (ms || 0) })
  return id
}
globalThis.clearTimeout = (id) => {
  timers.delete(id)
}
Date.now = () => now
const advance = (ms) => {
  const target = now + ms
  for (;;) {
    const due = [...timers.entries()].filter(([, timer]) => timer.at <= target).sort((a, b) => a[1].at - b[1].at)[0]
    if (!due) break
    const [id, timer] = due
    timers.delete(id)
    now = Math.max(now, timer.at)
    timer.fn()
  }
  now = target
}
const tick = () => new Promise((resolve) => setImmediate(resolve))
const response = (text) => ({ status: 200, headers: { forEach: (fn) => fn('application/json', 'content-type') }, text })

const ok = await sendRequest({
  url: 'http://seerr/ok',
  timeout: 300,
  fetch: async () => response(async () => '{"ok":true}'),
})
assert.equal(ok.success, true)
assert.equal(ok.status, 200)
assert.equal(ok.headers['content-type'], 'application/json')
assert.equal(ok.body, '{"ok":true}')
assert.equal(timers.size, 0, 'a completed body clears its timer')

now = 0
const stalled = sendRequest({
  url: 'http://seerr/stalled',
  timeout: 300,
  fetch: async () => response(() => new Promise(() => {})),
})
await tick()
assert.equal(timers.size, 1)
assert.equal([...timers.values()][0].ms, 300)
advance(299)
let settled = false
stalled.then(() => (settled = true))
await tick()
assert.equal(settled, false, 'the body gets the full deadline')
advance(1)
assert.deepEqual(await stalled, { success: false, error: 'Request timed out' })
assert.equal(timers.size, 0, 'a stalled body leaves no timer')

now = 0
const slowHeaders = sendRequest({
  url: 'http://seerr/headers',
  timeout: 300,
  fetch: async () => {
    now += 250
    return response(() => new Promise(() => {}))
  },
})
await tick()
assert.equal(timers.size, 1)
assert.equal([...timers.values()][0].ms, 50, 'body time counts against the same request deadline')
advance(50)
assert.deepEqual(await slowHeaders, { success: false, error: 'Request timed out' })

now = 0
timers.clear()
const textFailure = new Error('body failed')
const failedBody = await sendRequest({
  url: 'http://seerr/reject',
  timeout: 300,
  fetch: async () => response(async () => {
    throw textFailure
  }),
})
assert.deepEqual(failedBody, { success: false, error: 'body failed' })
assert.equal(timers.size, 0, 'a body rejection clears its timer')

// A write that got 2xx headers has happened even when its body stalls.
for (const [method, status] of [['POST', 201], ['DELETE', 200]]) {
  now = 0
  timers.clear()
  const write = sendRequest({
    url: 'http://seerr/write',
    method,
    timeout: 300,
    fetch: async () => ({ ...response(() => new Promise(() => {})), status }),
  })
  await tick()
  advance(300)
  const done = await write
  assert.equal(done.success, true, `${method} ${status} keeps its success`)
  assert.equal(done.status, status)
  assert.equal(done.body, '')
  assert.equal(timers.size, 0)
}
now = 0
timers.clear()
const slowRead = sendRequest({
  url: 'http://seerr/read',
  method: 'GET',
  timeout: 300,
  fetch: async () => response(() => new Promise(() => {})),
})
await tick()
advance(300)
assert.deepEqual(await slowRead, { success: false, error: 'Request timed out' }, 'a read still reports its timeout')

now = 0
timers.clear()
const blockers = []
const blockingFetch = () => new Promise((resolve) => blockers.push(resolve))
for (let i = 0; i < 4; i++) {
  sendRequest({ url: `http://seerr/blocker-${i}`, timeout: 100000, fetch: blockingFetch })
}
let queuedAt = null
const queued = sendRequest({
  url: 'http://seerr/queued',
  timeout: 300,
  fetch: async () => {
    queuedAt = Date.now()
    return response(() => new Promise(() => {}))
  },
})
assert.equal(queuedAt, null, 'the fifth request waits for a queue slot')
now += 5000
blockers[0](response(async () => 'done'))
await tick()
await tick()
assert.equal(queuedAt, 5000, 'queue wait does not start the request deadline')
assert.equal([...timers.values()].some((timer) => timer.ms === 300), true, 'the queued request gets its full timeout')
advance(300)
assert.deepEqual(await queued, { success: false, error: 'Request timed out' })

console.log('seerrApi ok')
