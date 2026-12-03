// node --conditions=browser src/utils/longPress.check.mjs
import assert from 'node:assert/strict'
import { createRoot } from 'solid-js'

// A clock the check moves by hand.
const timers = new Map()
let nextId = 1
globalThis.setTimeout = (fn) => (timers.set(nextId, fn), nextId++)
globalThis.clearTimeout = (id) => timers.delete(id)
const fire = () => [...timers.entries()].forEach(([id, fn]) => (timers.delete(id), fn()))

const { holdPress, heldPaging, HOLD_BEFORE_PAGING_MS, HELD_PAGE_EVERY_MS } = await import('./longPress.js')
const seen = []
const short = (t) => seen.push(['short', t])
const long = (t) => seen.push(['long', t])

createRoot((dispose) => {
  const hold = holdPress()
  assert.equal(hold.end(short), false, 'a release with nothing held goes on')

  hold.start('a', long)
  hold.start('b', long)
  assert.equal(timers.size, 1, 'the hold ignores its repeats')
  assert.equal(hold.end(short), true)
  assert.deepEqual(seen.splice(0), [['short', 'a']])
  assert.equal(timers.size, 0)

  hold.start('c', long)
  fire()
  assert.deepEqual(seen.splice(0), [['long', 'c']])
  assert.equal(hold.end(short), true, 'the release after a long hold is still taken')
  assert.deepEqual(seen, [], 'and does nothing')

  hold.start('d', long)
  hold.cancel()
  assert.equal(timers.size, 0)
  assert.equal(hold.end(short), false)

  hold.start('e', long)
  dispose()
  assert.equal(timers.size, 0, 'the timer stops with the component')
})

{
  const pager = heldPaging()
  const down = { keyCode: 40 }
  const up = { keyCode: 38 }
  assert.equal(pager.step(down, 1, 0), 0, 'a press moves one row')
  assert.equal(pager.step(down, 1, 100), 0, 'repeats move a row until the hold builds up')
  assert.equal(pager.step(down, 1, HOLD_BEFORE_PAGING_MS - 1), 0)
  assert.equal(pager.step(down, 1, HOLD_BEFORE_PAGING_MS), 1, 'then a repeat pages')
  assert.equal(pager.step(down, 1, HOLD_BEFORE_PAGING_MS + 50), null, 'repeats while the page settles are dropped')
  assert.equal(pager.step(down, 1, HOLD_BEFORE_PAGING_MS + HELD_PAGE_EVERY_MS - 1), null)
  assert.equal(pager.step(down, 1, HOLD_BEFORE_PAGING_MS + HELD_PAGE_EVERY_MS), 1, 'one page per interval')
  pager.release(up)
  assert.equal(pager.step(down, 1, 5000), 1, 'releasing another key keeps the hold')
  pager.release(down)
  assert.equal(pager.step(down, 1, 5100), 0, 'a press after the release starts over')
  assert.equal(pager.step(down, 1, 5200), 0)
  assert.equal(pager.step(up, -1, 5300), 0, 'switching keys starts over')
  assert.equal(pager.step({ keyCode: 38, repeat: true }, -1, 5300 + HOLD_BEFORE_PAGING_MS), -1, 'an engine repeat flag counts too')
}
console.log('longPress ok')
