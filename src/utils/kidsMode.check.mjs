// Self-check for kidsMode.js: node --conditions=browser src/utils/kidsMode.check.mjs
import assert from 'node:assert/strict'
import { kidsGrownUpNames, kidsGrownUpTitles, kidsPickedIds, kidsSpellMatches, mostPlayedFirst, mostWatchedFirst } from './kidsMode.js'

const names = (items) => items.map((it) => it.Name)
const shows = ['Bluey', 'Clifford the Big Red Dog', "Blue's Clues", 'Spider-Man', 'Pokémon'].map((Name, i) => ({ Id: 's' + i, Name }))

assert.deepEqual(names(kidsSpellMatches(shows, 'B')), ['Bluey', 'Clifford the Big Red Dog', "Blue's Clues"])
assert.deepEqual(names(kidsSpellMatches(shows, 'BLUES')), ["Blue's Clues"])
assert.deepEqual(names(kidsSpellMatches(shows, 'SPIDERMAN')), ['Spider-Man'])
assert.deepEqual(names(kidsSpellMatches(shows, 'SPIDER M')), ['Spider-Man'])
assert.deepEqual(names(kidsSpellMatches(shows, 'POKE')), ['Pokémon'])
assert.deepEqual(names(kidsSpellMatches(shows, 'RED')), ['Clifford the Big Red Dog'])
assert.deepEqual(kidsSpellMatches(shows, ''), shows)
assert.deepEqual(kidsSpellMatches(shows, 'XQ'), [])

// Plays of the recent episodes rank the shows, and a show with none keeps its place after them.
const played = [
  { SeriesId: 's3', UserData: { PlayCount: 1 } },
  { SeriesId: 's1', UserData: { PlayCount: 4 } },
  { SeriesId: 's3', UserData: {} },
  { SeriesId: '' },
]
assert.deepEqual(names(mostWatchedFirst(shows, played)), ['Clifford the Big Red Dog', 'Spider-Man', 'Bluey', "Blue's Clues", 'Pokémon'])

const movies = [{ Id: 'a', Name: 'A' }, { Id: 'b', Name: 'B', UserData: { PlayCount: 2 } }, { Id: 'c', Name: 'C', UserData: { PlayCount: 5 } }]
assert.deepEqual(names(mostPlayedFirst(movies)), ['C', 'B', 'A'])

assert.deepEqual(kidsPickedIds(['a', '', 3, 'b']), ['a', 'b'])
assert.deepEqual(kidsPickedIds(null), [])
assert.deepEqual(kidsGrownUpTitles([{ userId: '1', title: ' Mom ' }, { userId: '2', title: '' }, null, { userId: '3', title: 'Dad' }]), ['Mom', 'Dad'])

const or = '{first} or {last}'
assert.equal(kidsGrownUpNames([], or), '')
assert.equal(kidsGrownUpNames(['Mom'], or), 'Mom')
assert.equal(kidsGrownUpNames(['Mom', 'Dad'], or), 'Mom or Dad')
assert.equal(kidsGrownUpNames(['Mom', 'Dad', 'Tio $&'], or), 'Mom, Dad or Tio $&')

console.log('kidsMode ok')
