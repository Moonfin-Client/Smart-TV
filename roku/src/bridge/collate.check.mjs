// node src/bridge/collate.check.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compareText, patchCompare } from './collate.js'

// Node has the real Intl, so it's held against that.
const base = new Intl.Collator('en', { sensitivity: 'base' })
const full = new Intl.Collator('en')
const same = (a, b) => {
  assert.equal(compareText(a, b, { sensitivity: 'base' }), Math.sign(base.compare(a, b)), `${JSON.stringify(a)} and ${JSON.stringify(b)}`)
}

const titles = [
  'banana', 'Zebra', 'apple', 'Élite', 'Elf', 'elite', 'Emma', 'École', 'Amélie', 'Amelia', 'Ångström', 'Pokémon', 'Pokemon 2', 'Pokémon: The First Movie',
  '8 Mile', '50 First Dates', '101 Dalmatians', '¡Three Amigos!', '(500) Days of Summer', "Ocean's Eleven", 'Ocean’s Twelve', 'Oceans', '...And Justice for All', '…And More',
  'WALL-E', 'WALL·E', 'Wall', 'Spider-Man', 'Spider Man', 'Spiderman', 'Æon Flux', 'Aeon', 'Adventure', 'Straße', 'Strasse', 'Señorita', 'Sensei', 'Łódź', 'Lost', 'Über', 'Ultra', 'Žižek', 'Zoo', 'Şahsiyet', 'Shrek', '',
  'M*A*S*H', 'Mask', 'S.W.A.T.', 'Swat', '$9.99', '#Alive', '@home', 'A', 'a', 'B', 'b', '2026-01-02T03:04:05Z', '2026-01-02T03:04:05.123Z', '2025-12-31T00:00:00Z',
]
for (const a of titles) for (const b of titles) same(a, b)
assert.deepEqual(titles.slice().sort((a, b) => compareText(a, b)), titles.slice().sort(full.compare))
assert.deepEqual(['café', 'CAFE', 'Cafe', 'Café', 'cafe'].sort((a, b) => compareText(a, b)), ['cafe', 'Cafe', 'CAFE', 'café', 'Café'])

// Every mark and letter the table knows, but ı, ŋ and ŧ, which only stand near their letter. The two
// dashes are escapes in the table, so they're added here.
const source = readFileSync(new URL('./collate.js', import.meta.url), 'utf8')
const known = [...new Set([...source].filter((c) => (c > ' ' && c <= '~') || (c > '\u00a0' && !'ıŋŊŧŦ'.includes(c))))].concat(' ', '\u2013', '\u2014')
assert.ok(known.length > 350, `${known.length} characters`)
for (const a of known) for (const b of known) same(a, b)

// Random strings of them, from a fixed seed.
let seed = 7
const next = (n) => (seed = (seed * 48271) % 2147483647) % n
const word = () => Array.from({ length: 1 + next(6) }, () => known[next(known.length)]).join('')
for (let i = 0; i < 20000; i++) same(word(), word())

// An accent on its own after the letter counts as the letter with it.
assert.equal(compareText('Pokemon', 'Poke\u0301mon', { sensitivity: 'base' }), 0)

// Only an engine without Intl gets it.
const own = {}
patchCompare(own, true)
assert.deepEqual(Object.keys(own), [])
patchCompare(own, false)
assert.equal(own.localeCompare.call('Élite', 'Zebra'), -1)
assert.equal(own.localeCompare.call('Ann', 'ann', undefined, { sensitivity: 'base' }), 0)
console.log(`collate ok (${known.length} characters)`)
