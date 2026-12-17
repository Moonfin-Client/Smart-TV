// The shared facts line: node --conditions=browser src/utils/detailMetaLine.check.mjs
import assert from 'node:assert/strict'
import { stubUnloadable } from '../../scripts/stubUnloadable.mjs'

stubUnloadable()
const { detailMetaLine } = await import('./detailMetaLine.js')
const ids = (pieces) => pieces.map((p) => p.id).join(' ')

const movie = { item: { Type: 'Movie' }, year: 2020, officialRating: 'PG', runtime: '2h', endsAt: 'Ends at 21:34', genres: ['A', 'B', 'C', 'D'], seerr: true }
assert.equal(ids(detailMetaLine(movie)), 'year parentalRating runtime endsAt genres seerr', 'Every piece in the Metadata Row order by default')
assert.deepEqual(detailMetaLine(movie).find((p) => p.id === 'genres').genres, ['A', 'B', 'C'], 'Three genres at most')
assert.equal(ids(detailMetaLine({ ...movie, order: ['genres', 'year'], hidden: ['parentalRating', 'seerrAvailability'] })), 'genres year runtime endsAt', "The viewer's order and switches")

const series = detailMetaLine({ ...movie, item: { Type: 'Series', Status: 'Ended' }, seasonCount: 2 })
assert.equal(ids(series), 'year parentalRating seasons status genres seerr', 'A series counts its seasons and has no runtime')
assert.equal(series[2].count, 2)
const counted = (type, counts) => detailMetaLine({ item: { Type: type }, ...counts })[0].text
assert.equal([counted('Series', { seasonCount: 1 }), counted('Series', { seasonCount: 2 }), counted('Season', { episodeCount: 1 }), counted('Season', { episodeCount: 8 })].join(' | '), '1 Season | 2 Seasons | 1 Episode | 8 Episodes', 'One season or episode reads singular')
assert.equal(ids(detailMetaLine({ item: { Type: 'Season' }, episodeCount: 8, runtime: '45m' })), 'episodes runtime', 'A season counts its episodes')
const episode = detailMetaLine({ item: { Type: 'Episode', ParentIndexNumber: 1, IndexNumber: 2 }, episodeRating: '8.1' })
assert.equal(episode[0].text, 'S1:E2 · 8.1', "An episode's number carries its rating")
const playlist = detailMetaLine({ item: { Type: 'Playlist' }, itemCount: 1, runtime: '3m' })
assert.equal(playlist.map((p) => p.text).join(' | '), '1 Item | 3m', 'A playlist counts its entries')
assert.equal(detailMetaLine({ item: {}, seerr: [] }).length, 0, 'An empty Seerr list adds nothing')
assert.equal(detailMetaLine({ item: { Type: 'BoxSet', _seerrAvailable: { count: 1, total: 3 } } })[0].text, '1 of 3 available', 'A collection only Seerr knows says how much the library holds')
console.log('detailMetaLine ok')
