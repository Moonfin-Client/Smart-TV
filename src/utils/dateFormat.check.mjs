import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

// West of UTC, so a date read in local time would land on the day before.
process.env.TZ = 'America/New_York'

const stub = (src) => `data:text/javascript,${encodeURIComponent(src)}`
registerHooks({
  resolve(spec, ctx, next) {
    if (/\/uiLocale(\.js)?$/.test(spec)) return { url: stub('export const uiLocale = () => "en-US"'), shortCircuit: true }
    if (spec.startsWith('.') && !/\.m?js$/.test(spec)) spec += '.js'
    return next(spec, ctx)
  },
})

const { formatDetailReleaseDate } = await import('./dateFormat.js')

const item = { ProductionYear: 2024, PremiereDate: '2024-03-15T00:00:00.0000000Z' }
assert.equal(formatDetailReleaseDate(item, { showFullDate: false, dateFormat: 'monthDay' }), '2024')
assert.equal(formatDetailReleaseDate(item, { showFullDate: true, dateFormat: 'monthDay' }), 'Mar 15, 2024')
assert.equal(formatDetailReleaseDate(item, { showFullDate: true, dateFormat: 'dayMonth' }), '15 Mar 2024')
assert.equal(formatDetailReleaseDate(item, { showFullDate: true, dateFormat: 'system' }), 'Mar 15, 2024')

// A missing, unreadable or .NET minimum date falls back to the year.
assert.equal(formatDetailReleaseDate({ ProductionYear: 1999 }, { showFullDate: true, dateFormat: 'monthDay' }), '1999')
assert.equal(formatDetailReleaseDate({ ProductionYear: 1999, PremiereDate: 'not-a-date' }, { showFullDate: true, dateFormat: 'monthDay' }), '1999')
assert.equal(formatDetailReleaseDate({ ProductionYear: 1999, PremiereDate: '0001-01-01T00:00:00.0000000Z' }, { showFullDate: true, dateFormat: 'monthDay' }), '1999')
assert.equal(formatDetailReleaseDate({}, { showFullDate: true, dateFormat: 'monthDay' }), '')

// Seerr gives a bare day, whatever the time zone.
const { formatDate } = await import('./seerrBadges.js')
assert.equal(formatDate('2023-08-22'), 'August 22, 2023')
assert.equal(formatDate(''), null)

console.log('dateFormat ok')
