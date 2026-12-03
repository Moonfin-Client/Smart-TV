// Self-check for the Seerr regions and age rating: node src/utils/seerrStreaming.check.mjs
import assert from 'node:assert/strict'
import { discoverRegion, parentalRating } from './seerrStreaming.js'

assert.equal(discoverRegion({ settings: { discoverRegion: 'GB' } }, { discoverRegion: 'DE' }), 'GB')
assert.equal(discoverRegion({ settings: { discoverRegion: ' ' } }, { discoverRegion: 'DE' }), 'DE', 'a blank user setting counts as none')
assert.equal(discoverRegion(null, null), 'US')

// A movie takes the country's first release with a rating, skipping blank ones and other countries.
const movie = {
  releases: {
    results: [
      { iso_3166_1: 'GB', release_dates: [{ certification: '15' }] },
      { iso_3166_1: 'US', release_dates: [{ certification: '' }, { certification: ' PG-13 ' }, { certification: 'R' }] },
    ],
  },
}
assert.equal(parentalRating(movie, 'US'), 'PG-13')
assert.equal(parentalRating(movie, 'GB'), '15')
assert.equal(parentalRating(movie, 'FR'), null)

const show = { contentRatings: { results: [{ iso_3166_1: 'DE', rating: '' }, { iso_3166_1: 'US', rating: 'TV-MA' }] } }
assert.equal(parentalRating(show, 'US'), 'TV-MA')
assert.equal(parentalRating(show, 'DE'), null)

// Silo sends one rating and no regional lists.
assert.equal(parentalRating({ contentRating: 'TV-14' }, 'GB'), 'TV-14')
assert.equal(parentalRating({ contentRatings: { results: [{ iso_3166_1: 'US', rating: 'TV-PG' }] }, contentRating: 'TV-14' }, 'US'), 'TV-PG')
assert.equal(parentalRating(null, 'US'), null)

console.log('seerrStreaming checks passed')
