// node --conditions=browser src/ui/slots.check.mjs
import assert from 'node:assert/strict'
import { assignSlots } from './slots.js'

const win = (...keys) => keys.map((key) => ({ key, sort: key === 'tiles' ? 'tiles' : 'cards' }))
const show = (slots) => slots.map((s) => s.key + s.id).join(' ')
const opts = { keep: 1, spare: 1 }

let s = assignSlots([], win('a', 'b', 'c'), opts)
assert.equal(show(s), 'a0 b1 c2')
// The first to leave is parked, and from then on each key coming in takes the longest parked slot.
s = assignSlots(s, win('b', 'c', 'd'), opts)
assert.equal(show(s), 'b1 c2 d3 a0')
s = assignSlots(s, win('c', 'd', 'e'), opts)
assert.equal(show(s), 'c2 d3 e0 b1')
// Going back finds the parked one as it was left.
s = assignSlots(s, win('b', 'c', 'd'), opts)
assert.equal(show(s), 'b1 c2 d3 e0')
// Another sort never takes a slot, and what's past the spares is dropped.
assert.equal(show(assignSlots(s, win('tiles'), opts)), 'tiles4 b1')
// A focused row's slot and a missing row's are never handed on, and the missing one is dropped.
assert.equal(show(assignSlots(s, win('c', 'd', 'x'), { held: (k) => k === 'b' })), 'c2 d3 x0')
assert.equal(show(assignSlots(s, win('c', 'd', 'x'), { held: () => true })), 'c2 d3 x4')
assert.equal(show(assignSlots(s, win('c', 'd'), { keep: 2, gone: (k) => k === 'b' })), 'c2 d3 e0')
// With none to leave alone, what's parked is handed on at once and the rest is kept.
assert.equal(show(assignSlots(s, win('c', 'x'), { keep: 4 })), 'c2 x0 b1 d3')
// A key whose row changed kind keeps its slot under the new sort.
assert.equal(assignSlots(s, [{ key: 'b', sort: 'other' }], opts)[0].sort, 'other')
console.log('slots ok')
