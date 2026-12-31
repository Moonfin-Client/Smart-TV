// TZ=America/New_York node src/bridge/dates.check.mjs
import assert from 'node:assert/strict'
import { dateText, numberText, patchLocaleText, timeText } from './dates.js'

// Node has the real Intl, so every style the app asks for is held against it, over a year of days and hours.
const UTC = { timeZone: 'UTC' }
const DATES = [
  undefined,
  { month: 'short' },
  { month: 'long' },
  { weekday: 'short' },
  { weekday: 'long' },
  { month: 'short', day: 'numeric' },
  { month: 'long', day: 'numeric' },
  { month: 'long', year: 'numeric' },
  { weekday: 'short', month: 'short', day: 'numeric' },
  { year: 'numeric', month: 'short', day: 'numeric' },
  { year: 'numeric', month: 'long', day: 'numeric' },
  { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' },
  { month: '2-digit', day: '2-digit', year: 'numeric' },
]
const TIMES = [undefined, { hour: 'numeric', minute: '2-digit' }, { hour: '2-digit', minute: '2-digit' }]
// Intl puts a narrow space before AM and PM, which the app's font may not have.
const plain = (s) => s.replace(/\u202f/g, ' ')
let compared = 0
for (let i = 0; i < 366; i++) {
  const d = new Date(Date.UTC(2028, 0, 1 + i, (i * 7) % 24, (i * 13) % 60, (i * 17) % 60))
  for (const o of DATES) {
    assert.equal(dateText(d, o), d.toLocaleDateString('en-US', o))
    assert.equal(dateText(d, { ...o, ...UTC }), d.toLocaleDateString('en-US', { ...o, ...UTC }))
    compared += 2
  }
  for (const o of TIMES) {
    assert.equal(timeText(d, o), plain(d.toLocaleTimeString('en-US', o)))
    assert.equal(timeText(d, { ...o, ...UTC }), plain(d.toLocaleTimeString('en-US', { ...o, ...UTC })))
    compared += 2
  }
}
assert.equal(dateText(new Date(NaN)), 'Invalid Date')
assert.equal(timeText(new Date(NaN)), 'Invalid Date')

for (const n of [0, 7, 999, 1000, 1234.5, 12345.678, 999999, 1000000, 150000000, 2923706026, -1500, -0.25, 0.1 + 0.2, 1e15, Infinity, -Infinity, NaN]) {
  assert.equal(numberText(n), n.toLocaleString('en-US'))
}

// Only an engine without Intl gets them.
const own = {}
patchLocaleText(own, own, true)
assert.deepEqual(Object.keys(own), [])
class Bare extends Date {}
const num = {}
patchLocaleText(Bare.prototype, num, false)
assert.equal(num.toLocaleString.call(150000000), '150,000,000')
const b = new Bare(Date.UTC(2026, 10, 19, 3, 5))
assert.equal(b.toLocaleDateString('de-DE', { month: 'short', day: 'numeric', ...UTC }), 'Nov 19')
assert.equal(b.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', ...UTC }), '3:05 AM')
assert.equal(b.toLocaleString(), plain(new Date(+b).toLocaleString('en-US')))
console.log(`dates ok (${compared} compared)`)
