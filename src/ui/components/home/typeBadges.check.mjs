// Self-check for the MOVIE / SERIES pill on Home's cards for outside titles:
//   node --conditions=browser src/ui/components/home/typeBadges.check.mjs
import assert from 'node:assert/strict'
import { stubUnloadable } from '../../../../scripts/stubUnloadable.mjs'

stubUnloadable()
const { shapeRow, showsMediaTypeBadges } = await import('./cards.js')

const outside = (Id, type) => ({ Id, Name: Id, Type: type === 'tv' ? 'Series' : 'Movie', _seerr: true, _seerrType: 'item', _seerrMediaType: type })
const film = outside('film', 'movie')
const show = outside('show', 'tv')
const owned = { Id: 'owned', Name: 'Owned', Type: 'Series', ImageTags: { Primary: 'p' } }
const resolved = { ...outside('resolved', 'tv'), _resolvedFromExternal: true }
const genre = { Id: 'genre', Name: 'Drama', Type: 'Genre', _seerr: true, _seerrType: 'genre', _seerrMediaType: 'tv' }

// Always and Never don't look at the row.
assert.equal(showsMediaTypeBadges('always', [film]), true)
assert.equal(showsMediaTypeBadges(undefined, [film]), true)
assert.equal(showsMediaTypeBadges('never', [film, show]), false)
// Mixed rows only wants an outside movie and an outside show in the same row.
assert.equal(showsMediaTypeBadges('mixedRowsOnly', [film, show]), true)
assert.equal(showsMediaTypeBadges('mixedRowsOnly', [film, outside('film2', 'movie')]), false)
assert.equal(showsMediaTypeBadges('mixedRowsOnly', [show]), false)
assert.equal(showsMediaTypeBadges('mixedRowsOnly', []), false)
// A library series, a title found in the library or a genre tile doesn't make a row mixed.
assert.equal(showsMediaTypeBadges('mixedRowsOnly', [film, owned]), false)
assert.equal(showsMediaTypeBadges('mixedRowsOnly', [film, resolved]), false)
assert.equal(showsMediaTypeBadges('mixedRowsOnly', [film, genre]), false)

// Only the outside titles' cards carry the pill, in Classic and Modern rows alike.
const row = { id: 'trending', key: 'trending', type: 'portrait', items: [film, show, owned, resolved] }
const s = { homeRowsStyle: 'v1', homeRowsImageType: 'poster', homeRowsPosterSize: 'default' }
for (const style of ['classic', 'modern']) {
  const badges = (behavior) => shapeRow(row, { style }, { ...s, mediaTypeBadgeBehavior: behavior }).cards.map((c) => c.typeBadge && c.typeBadge.label)
  assert.deepEqual(badges('always'), ['MOVIE', 'SERIES', null, null])
  assert.deepEqual(badges('mixedRowsOnly'), ['MOVIE', 'SERIES', null, null])
  assert.deepEqual(badges('never'), [null, null, null, null])
}

console.log('typeBadges ok')
