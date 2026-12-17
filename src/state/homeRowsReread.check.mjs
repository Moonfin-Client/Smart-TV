// Self-check for Home's rows read again: node src/state/homeRowsReread.check.mjs
import assert from 'node:assert/strict'
import { stubUnloadable } from '../../scripts/stubUnloadable.mjs'

stubUnloadable()
const store = {}
globalThis.localStorage = globalThis.localStorage || { getItem: (k) => store[k] ?? null, setItem: (k, v) => (store[k] = String(v)), removeItem: (k) => delete store[k] }
globalThis.window = globalThis.window || globalThis
const { api } = await import('../services/jellyfinApi.js')
const { forgetSharedReads, loadHomeSection, readHomeSection } = await import('./homeRows.js')

let answer = { Items: [{ Id: 'ep1' }, { Id: 'ep2' }], TotalRecordCount: 2 }
let reads = 0
api.getResumeItems = async () => {
  reads++
  if (answer instanceof Error) throw answer
  return answer
}
const ctx = { tried: true, hiddenCW: {}, hiddenNU: {}, s: {}, charts: [], libsReady: Promise.resolve() }
const ids = (rows) => rows.map((r) => r.items.map((it) => it.Id))

assert.deepEqual(ids(await loadHomeSection({ id: 'resume' }, ctx)), [['ep1', 'ep2']])
// Without forgetting, the sections share the read the load made, so a finished episode stays.
answer = { Items: [{ Id: 'ep2' }], TotalRecordCount: 1 }
assert.deepEqual(ids(await readHomeSection({ id: 'resume' }, ctx)), [['ep1', 'ep2']])
assert.equal(reads, 1)
// Forgotten, the server is asked again.
forgetSharedReads(ctx)
assert.deepEqual(ids(await readHomeSection({ id: 'resume' }, ctx)), [['ep2']])
assert.equal(reads, 2)
// The last card finished, so the read worked and the row is empty.
answer = { Items: [], TotalRecordCount: 0 }
forgetSharedReads(ctx)
assert.deepEqual(await readHomeSection({ id: 'resume' }, ctx), [])
// A failed reread fails the section, so Home keeps the row it has. A load shows no row.
answer = new Error('offline')
forgetSharedReads(ctx)
assert.equal(await readHomeSection({ id: 'resume' }, ctx), null)
forgetSharedReads(ctx)
assert.deepEqual(await loadHomeSection({ id: 'resume' }, ctx), [])
// Continue Watching read fine and came back empty while Next Up failed, so only the sections built on
// Next Up fail.
api.getResumeItems = async () => ({ Items: [], TotalRecordCount: 0 })
api.getNextUp = async () => {
  throw new Error('offline')
}
forgetSharedReads(ctx)
assert.deepEqual(await readHomeSection({ id: 'resume' }, ctx), [])
assert.equal(await readHomeSection({ id: 'nextup' }, ctx), null)
assert.equal(await readHomeSection({ id: 'continue-nextup' }, ctx), null)
// A read forgotten while it was out fails only its own section, not the read that replaced it.
forgetSharedReads(ctx)
let rejectOld
api.getResumeItems = () => new Promise((_, reject) => (rejectOld = reject))
const pending = readHomeSection({ id: 'resume' }, ctx)
// The section asks once the libraries are ready, a turn later.
await new Promise((resolve) => setTimeout(resolve, 0))
forgetSharedReads(ctx)
api.getResumeItems = async () => ({ Items: [], TotalRecordCount: 0 })
assert.deepEqual(await readHomeSection({ id: 'resume' }, ctx), [])
rejectOld(new Error('late'))
assert.equal(await pending, null)
assert.deepEqual(await readHomeSection({ id: 'resume' }, ctx), [])
// The first load shows whatever came back, so Next Up still lists while Continue Watching is down.
api.getResumeItems = async () => {
  throw new Error('offline')
}
api.getNextUp = async () => ({ Items: [{ Id: 'ep4' }], TotalRecordCount: 1 })
api.getItems = async () => ({ Items: [] })
const firstLoad = { ...ctx, resume: null, nextUp: null, reread: false }
assert.deepEqual(ids(await loadHomeSection({ id: 'nextup' }, firstLoad)), [['ep4']])
assert.deepEqual(ids(await loadHomeSection({ id: 'continue-nextup' }, firstLoad)), [['ep4']])
console.log('homeRowsReread ok')

// A hide on this device goes into ctx in place, and the read again leaves the card out.
api.getResumeItems = async () => ({ Items: [{ Id: 'ep2' }, { Id: 'ep3' }], TotalRecordCount: 2 })
ctx.hiddenCW = { ep2: new Date().toISOString() }
forgetSharedReads(ctx)
assert.deepEqual(ids(await readHomeSection({ id: 'resume' }, ctx)), [['ep3']])

console.log('homeRowsReread hide ok')
