// Self-check for the request queue's screen order and slots: node --conditions=browser src/utils/requestQueue.check.mjs
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

registerHooks({
  resolve(spec, ctx, next) {
    if (spec.startsWith('.') && !/\.m?js$/.test(spec)) spec += '.js'
    return next(spec, ctx)
  },
})
const { createRequestQueue } = await import('./requestQueue.js')

const tick = () => new Promise((r) => setTimeout(r, 0))
let top = 'home'
const q = createRequestQueue(2, () => top)
const started = []
const finish = {}
const ask = (name) => q.run(() => new Promise((r) => {
  started.push(name)
  finish[name] = () => r(name)
}))

// Home fills both slots and queues three more.
const home = ['h1', 'h2', 'h3', 'h4', 'h5'].map(ask)
assert.deepEqual(started, ['h1', 'h2'])

// Details opens on top: one request gets the extra slot at once, the next waits.
top = 'details'
ask('d1')
ask('d2')
assert.deepEqual(started, ['h1', 'h2', 'd1'])
assert.equal(q.inFlight(), 3)

// A freed slot goes to Details ahead of Home's older requests, and Details stays within the limit.
finish.h1(); await tick()
assert.deepEqual(started, ['h1', 'h2', 'd1', 'd2'])
finish.h2(); await tick()
assert.equal(q.inFlight(), 2)
assert.deepEqual(started.slice(4), [])

// Back to Home: its leftovers lead again in order, with the extra slot while Details holds one.
top = 'home'
finish.d1(); await tick()
assert.deepEqual(started.slice(4), ['h3', 'h4'])
finish.d2(); await tick()
assert.deepEqual(started.slice(4), ['h3', 'h4'])
finish.h3(); await tick()
assert.deepEqual(started.slice(4), ['h3', 'h4', 'h5'])
finish.h4(); finish.h5(); await tick()
assert.deepEqual(await Promise.all(home), ['h1', 'h2', 'h3', 'h4', 'h5'])
assert.equal(q.inFlight(), 0)
assert.equal(q.pending(), 0)

// A task that throws hands its slot back.
const one = createRequestQueue(1)
await assert.rejects(one.run(() => { throw new Error('boom') }), /boom/)
assert.equal(await one.run(() => 'next'), 'next')
await tick()
assert.equal(one.inFlight(), 0)

// The media server's queue follows the page on top, and asking from inside an effect doesn't tie the
// effect to page changes.
const { createEffect, createRoot } = await import('solid-js')
const { defineRoutes, router } = await import('../app/router.js')
const { mediaServerQueue } = await import('./requestQueue.js')
defineRoutes([{ path: '/a', component: () => null }, { path: '/b', component: () => null }])
await router.to('/a')
let runs = 0
createRoot(() => createEffect(() => {
  runs++
  mediaServerQueue.run(() => null)
}))
await router.to('/b')
assert.equal(runs, 1)

console.log('requestQueue ok')
