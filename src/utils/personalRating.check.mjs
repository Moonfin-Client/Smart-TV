import assert from 'node:assert/strict'
import {
  effectivePersonalRatingIntervals,
  formatPersonalRatingBadge,
  personalRatingMaxDecimals,
  ratingIntervalsOn,
  snapPersonalRatingToGrid,
  starRatingLabel,
  stepPersonalRating,
} from './personalRating.js'

// Each style keeps only the counts it offers, and anything else falls back to the default 11.
assert.deepEqual([6, 11, 21, 41, undefined].map((n) => effectivePersonalRatingIntervals('stars', n)), [6, 11, 21, 21, 11])
assert.deepEqual([6, 11, 21, 41, undefined].map((n) => effectivePersonalRatingIntervals('numeric', n)), [11, 11, 21, 41, 11])
assert.equal(effectivePersonalRatingIntervals('thumbs', 41), 11)

assert.equal(ratingIntervalsOn('jellyfin', 41), 41)
assert.equal(ratingIntervalsOn('emby', 21), 21)
assert.equal(ratingIntervalsOn('silo', 41), 11)
assert.equal(ratingIntervalsOn('plex', 6), 11)

assert.deepEqual([6, 11, 21].map((n) => personalRatingMaxDecimals('stars', n)), [0, 1, 2])
assert.deepEqual([11, 21, 41].map((n) => personalRatingMaxDecimals('numeric', n)), [0, 1, 2])

// The badge rounds to the nearest step, out of five for stars, with no trailing zeros.
assert.equal(formatPersonalRatingBadge(8, 'stars', 11), '4/5')
assert.equal(formatPersonalRatingBadge(7, 'stars', 11), '3.5/5')
assert.equal(formatPersonalRatingBadge(7.3, 'stars', 21), '3.75/5')
assert.equal(formatPersonalRatingBadge(9, 'stars', 6), '5/5')
assert.equal(formatPersonalRatingBadge(8.5, 'numeric', 11), '9')
assert.equal(formatPersonalRatingBadge(7.3, 'numeric', 21), '7.5')
assert.equal(formatPersonalRatingBadge(8.25, 'numeric', 41), '8.25')
assert.equal(formatPersonalRatingBadge(7.5, 'thumbs', 41), '8')
assert.equal(formatPersonalRatingBadge(12, 'numeric', 11), '10')

// The dialog opens on the nearest step and moves one step at a time inside 0 to 10.
assert.equal(snapPersonalRatingToGrid(null, 'stars', 21), 0)
assert.equal(snapPersonalRatingToGrid(7.3, 'stars', 21), 7.5)
assert.equal(stepPersonalRating(7, 'stars', 21, true), 7.5)
assert.equal(stepPersonalRating(7, 'stars', 21, false), 6.5)
assert.equal(stepPersonalRating(7, 'numeric', 41, true), 7.25)
assert.equal(stepPersonalRating(7.25, 'numeric', 11, false), 7)
assert.equal(stepPersonalRating(8, 'stars', 6, true), 10)
assert.equal(stepPersonalRating(10, 'stars', 6, true), 10)
assert.equal(stepPersonalRating(0, 'numeric', 41, false), 0)

// The star label shows the fraction the steps allow, and nothing for no stars.
assert.equal(starRatingLabel(7, 6), '★★★★')
assert.equal(starRatingLabel(7, 11), '★★★½')
assert.equal(starRatingLabel(6.5, 21), '★★★¼')
assert.equal(starRatingLabel(7.5, 21), '★★★¾')
assert.equal(starRatingLabel(0.4, 11), '')
