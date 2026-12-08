// Self-check that merged recent rows keep each server's order and date a show by its newest episode:
//   node --conditions=browser src/utils/mergeRecentRows.check.mjs
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

registerHooks({
  resolve(spec, ctx, next) {
    if (spec.startsWith('.') && !/\.m?js$/.test(spec)) spec += '.js'
    return next(spec, ctx)
  },
})
const { latestAddedDate, mergeRecentRows } = await import('./mergeRecentRows.js')

const iso = (date) => (date ? date.toISOString().slice(0, 10) : null)
assert.equal(iso(latestAddedDate({ DateCreated: '2023-02-01T00:00:00Z', DateLastMediaAdded: '2026-12-03T00:00:00Z' })), '2026-12-03', 'a show with a new season goes by its newest episode')
assert.equal(iso(latestAddedDate({ DateCreated: '2026-12-01T00:00:00Z', DateLastMediaAdded: '2026-11-01T00:00:00Z' })), '2026-12-01', 'an older last added date never pulls a card back')
assert.equal(iso(latestAddedDate({ DateCreated: '0001-01-01T00:00:00Z', DateLastMediaAdded: '2026-11-01T00:00:00Z' })), '2026-11-01', 'a missing created date falls back to the last added one')
assert.equal(latestAddedDate({}), null)

const card = (Id, DateCreated) => ({ Id, DateCreated })
const ids = (rows) => rows[0].items.map((item) => item.Id)
const tv = { CollectionType: 'tvshows' }

const shows = [card('season', '2026-09-13T00:00:00Z'), card('episode', '2026-11-30T00:00:00Z'), card('older', '2026-11-01T00:00:00Z')]
const anime = [card('newest', '2026-12-01T00:00:00Z'), card('middle', '2026-11-15T00:00:00Z')]
assert.deepEqual(
  ids(mergeRecentRows([{ lib: tv, items: shows }, { lib: tv, items: anime }], latestAddedDate)),
  ['newest', 'season', 'episode', 'middle', 'older'],
  'a season the server ranked first stays ahead of its own row'
)

assert.deepEqual(
  ids(mergeRecentRows([{ lib: tv, items: [card('a', '2026-11-01T00:00:00Z')] }, { lib: tv, items: [card('undated'), card('b', '2026-10-01T00:00:00Z'), card('last')] }], latestAddedDate)),
  ['a', 'undated', 'b', 'last'],
  'an undated card keeps its place in its row'
)

// Equal dates keep their order on any engine, and a title in two libraries shows once.
const same = Array.from({ length: 12 }, (_, i) => card('t' + i, '2026-11-01T00:00:00Z'))
assert.deepEqual(ids(mergeRecentRows([{ lib: tv, items: same }, { lib: tv, items: [card('t3', '2026-10-01T00:00:00Z')] }], latestAddedDate)), same.map((c) => c.Id))

// The newer copy of a title held twice is the one kept.
assert.equal(mergeRecentRows([{ lib: tv, items: [card('x', '2026-10-01T00:00:00Z')] }, { lib: tv, items: [{ ...card('x', '2026-11-01T00:00:00Z'), copy: 2 }] }], latestAddedDate)[0].items[0].copy, 2)

// Types stay apart, and a row holds at most 16.
const movies = Array.from({ length: 20 }, (_, i) => card('m' + i, `2026-11-${String(28 - i).padStart(2, '0')}T00:00:00Z`))
const rows = mergeRecentRows([{ lib: { CollectionType: 'movies' }, items: movies }, { lib: tv, items: anime }], latestAddedDate)
assert.deepEqual(rows.map((r) => [r.collectionType, r.items.length]), [['movies', 16], ['tvshows', 2]])

// Recently Released goes by premiere date.
const released = mergeRecentRows(
  [{ lib: tv, items: [{ Id: 'p1', PremiereDate: '2026-10-01T00:00:00Z' }] }, { lib: tv, items: [{ Id: 'p2', PremiereDate: '2026-11-01T00:00:00Z' }] }],
  (item) => (item.PremiereDate ? new Date(item.PremiereDate) : null)
)
assert.deepEqual(ids(released), ['p2', 'p1'])
console.log('merged recent rows ok')
