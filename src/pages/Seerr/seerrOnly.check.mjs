// Seerr's people and collections as the items Details draws.   node --conditions=browser src/pages/Seerr/seerrOnly.check.mjs
import assert from 'node:assert/strict'
import { stubUnloadable } from '../../../scripts/stubUnloadable.mjs'

stubUnloadable()
const { seerrCollectionItem, seerrPersonItem } = await import('./seerrOnly.js')
const { isSeerrOnlyItem } = await import('../../utils/seerrTarget.js')

const AVAILABLE = 5
const PENDING = 2
const BLOCKLISTED = 6
const collection = seerrCollectionItem({
  id: 10,
  name: 'Star Wars Collection',
  overview: 'A long time ago.',
  posterPath: '/p.jpg',
  backdropPath: '/b.jpg',
  parts: [
    { id: 11, title: 'A New Hope', releaseDate: '1977-05-25', mediaInfo: { status: AVAILABLE } },
    { id: 1891, title: 'The Empire Strikes Back', releaseDate: '1980-05-20', mediaInfo: { status: PENDING } },
    { id: 1892, title: 'Return of the Jedi', releaseDate: '1983-05-25' },
    { id: 99, title: 'Holiday Special', mediaInfo: { status: BLOCKLISTED } },
    { id: 98, title: 'Late Night Cut', adult: true },
  ],
})
assert.equal(collection.Type, 'BoxSet')
assert.equal(collection.Name, 'Star Wars Collection')
assert.equal(collection.Overview, 'A long time ago.')
assert.ok(isSeerrOnlyItem(collection), 'It opens as a title only Seerr knows')
assert.equal(collection._seerrMediaType, 'collection')
assert.ok(/\/b\.jpg$/.test(collection._externalBackdropUrl), 'Its backdrop is the backdrop')
assert.deepEqual(collection._seerrAvailable, { count: 1, total: 3 }, 'A blocklisted or adult part is left out of the count')
assert.deepEqual(collection._seerrParts.map((p) => p.id), [11, 1891, 1892], 'The request sheet gets every part but the blocklisted and adult ones')
const titles = collection._seerrTitles
assert.deepEqual(titles.map((t) => t.Name), ['A New Hope', 'The Empire Strikes Back', 'Return of the Jedi'])
assert.ok(titles.every((t) => t._seerr && t.Type === 'Movie'), 'Each part is a Seerr card that opens its movie')
assert.deepEqual(titles.map((t) => t._seerrMissing), [false, true, true], 'A part the library holds is not missing')
assert.equal(titles[1].mediaInfo.status, PENDING, 'Each part keeps its Seerr status for its dot')

const person = seerrPersonItem({ id: 4, name: 'Carrie Fisher', biography: 'Actor.', birthday: '1956-10-21', deathday: '2016-12-27', placeOfBirth: 'Beverly Hills', profilePath: '/c.jpg' })
assert.equal(person.Type, 'Person')
assert.ok(isSeerrOnlyItem(person))
assert.equal(person.ProviderIds.Tmdb, '4', 'Its Seerr credits load by its TMDB id')
assert.deepEqual([person.PremiereDate, person.EndDate, person.ProductionLocations[0]], ['1956-10-21', '2016-12-27', 'Beverly Hills'])
assert.ok(person._externalPosterUrl, 'Its photo comes from TMDB')

// A title the library holds isn't one only Seerr knows, even when a Seerr link opened it.
assert.ok(!isSeerrOnlyItem({ Id: 'f00d', Type: 'Movie', ProviderIds: { Tmdb: '11' }, UserData: {} }))

console.log('seerrOnly ok')
