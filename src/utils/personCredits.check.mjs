// Self-check for the person helpers: node --conditions=browser src/utils/personCredits.check.mjs
import assert from 'node:assert/strict'
import { stubUnloadable } from '../../scripts/stubUnloadable.mjs'

stubUnloadable()
// West of UTC, where a birthday read in local time lands on the day before.
process.env.TZ = 'America/New_York'
const { personDateLines, splitFilmography } = await import('./personCredits.js')

const items = [
  { Id: 'm', Name: 'A Movie', Type: 'Movie' },
  { Id: 's', Name: 'B Show', Type: 'Series' },
  { Id: 'e1', Name: 'C Billed', Type: 'Episode', SeriesId: 's' },
  { Id: 'e2', Name: 'D Guest', Type: 'Episode', SeriesId: 'other' },
  { Id: 'v', Name: 'E Video', Type: 'MusicVideo' },
]
const all = splitFilmography(items)
assert.deepEqual(all.guestAppearances.map((i) => i.Id), ['e2'], "An episode of a billed show isn't a guest spot")
assert.deepEqual(all.musicVideos.map((i) => i.Id), ['v'])
assert.deepEqual(all.appearances.map((i) => i.Id), ['m', 's', 'e1', 'e2', 'v'])

// The fallback never brings back a kind whose switch is off.
const hidden = splitFilmography(items, (id) => id !== 'guestAppearances' && id !== 'musicVideos')
assert.deepEqual([hidden.guestAppearances, hidden.musicVideos], [[], []])
assert.deepEqual(hidden.appearances.map((i) => i.Id), ['m', 's', 'e1'])

assert.deepEqual(personDateLines('1949-10-08T00:00:00.0000000Z', '2020-02-03T00:00:00.0000000Z'), ['Born October 8, 1949', 'Died February 3, 2020'])
assert.deepEqual(personDateLines(null, null), [])
console.log('personCredits ok')
