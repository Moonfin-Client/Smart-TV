// node --conditions=browser src/pages/Details/frost/frost.check.mjs
import assert from 'node:assert/strict'
import { stubUnloadable } from '../../../../scripts/stubUnloadable.mjs'

stubUnloadable()
globalThis.window = globalThis.window || { innerWidth: 1920 }
const { BTN, TAG_H, tagFor, toolbarLayout } = await import('./toolbar.js')
const { tmdbSoft } = await import('./softArt.js')
const { frostSeason, frostSeasonNumbers, frostTabs } = await import('./frostRules.js')

// Play runs 6px over the pane's 12px padding at its 312px floor, and every icon after it sits 9px
// from the one before, Play included.
const laid = toolbarLayout([{ id: 'play', label: 'Play' }, { id: 'a', label: 'A' }, { id: 'b', label: 'B' }])
assert.deepEqual(laid.placed.map((p) => [p.x, p.y, p.w, p.h]), [[6, 6, 312, 102], [321, 12, BTN, BTN], [420, 12, BTN, BTN]])
assert.equal(laid.w, 522)
assert.equal(laid.h, 114)
// The label chip floats 24px over a focused icon, and Play has none.
assert.equal(tagFor(laid.placed[1]).y, 12 - 24 - TAG_H)
assert.equal(tagFor(laid.placed[0]), null)
// TMDB art of any size comes back at its 45px copy, and anything else isn't TMDB's to shrink.
assert.equal(tmdbSoft('https://image.tmdb.org/t/p/w1280/abc.jpg'), 'https://image.tmdb.org/t/p/w45/abc.jpg')
assert.equal(tmdbSoft('https://image.tmdb.org/t/p/original/abc.jpg'), 'https://image.tmdb.org/t/p/w45/abc.jpg')
assert.equal(tmdbSoft('http://server/Items/1/Images/Backdrop'), '')
// Before the Episodes tab loads the episodes, the show's seasons (in number order, unnumbered left
// out) pick the shown season, so the first that isn't Specials still wins.
const seasons = [{ IndexNumber: 2 }, { IndexNumber: 0 }, { IndexNumber: null }, { IndexNumber: 1 }]
assert.deepEqual(frostSeasonNumbers([], seasons), [0, 1, 2])
assert.equal(frostSeason(frostSeasonNumbers([], seasons), null, null, null), 1)
assert.equal(frostSeason(frostSeasonNumbers([], seasons), null, null, 2), 2)
assert.equal(frostSeason(frostSeasonNumbers([], []), null, null, null), null)
// Once the episodes are in, their seasons are what count.
assert.deepEqual(frostSeasonNumbers([3, 4], seasons), [3, 4])
// Chapters get a tab of their own before the extras, and a title without them has none.
const shows = () => true
assert.deepEqual(frostTabs({ Type: 'Movie' }, { showsSection: shows, cast: 2, chapters: 9, extras: 3 }), ['overview', 'cast', 'chapters', 'extras', 'details'])
assert.deepEqual(frostTabs({ Type: 'Episode' }, { showsSection: shows, chapters: 0, extras: 1 }), ['overview', 'episodes', 'extras', 'details'])
// A show keeps its cast beside its episodes, or its seasons when only Seerr has it.
assert.deepEqual(frostTabs({ Type: 'Series' }, { showsSection: shows, cast: 4, extras: 1 }), ['overview', 'episodes', 'cast', 'extras', 'details'])
assert.deepEqual(frostTabs({ Type: 'Season' }, { showsSection: shows, cast: 4 }), ['overview', 'episodes', 'cast', 'details'])
assert.deepEqual(frostTabs({ Type: 'Episode' }, { showsSection: () => false, cast: 2 }), ['overview', 'cast', 'details'])
assert.deepEqual(frostTabs({ Type: 'Series' }, { seerrOnly: true, showsSection: shows, seasons: 3, cast: 5, related: 2 }), ['overview', 'seasons', 'cast', 'related', 'details'])
assert.deepEqual(frostTabs({ Type: 'Series' }, { showsSection: shows, cast: 0 }), ['overview', 'episodes', 'details'])
// The collections a title is in follow More Like This, and a title only in Seerr has none.
assert.deepEqual(frostTabs({ Type: 'Movie' }, { showsSection: shows, related: 4, collections: 3, seerr: 2 }), ['overview', 'related', 'collections', 'seerr', 'details'])
assert.deepEqual(frostTabs({ Type: 'Movie' }, { seerrOnly: true, showsSection: shows, related: 2, collections: 3 }), ['overview', 'related', 'details'])
// A season and an episode name their show over the title, an episode with its number.
const { episodesTab, showLine } = await import('./layout.js')
assert.equal(showLine({ Type: 'Season', SeriesName: 'The Office' }), 'The Office')
assert.equal(showLine({ Type: 'Episode', SeriesName: 'The Office', ParentIndexNumber: 2, IndexNumber: 5 }), 'The Office · S2:E5')
assert.equal(showLine({ Type: 'Episode', SeriesName: 'The Office', ParentIndexNumber: 2, IndexNumber: 5, IndexNumberEnd: 6 }), 'The Office · S2:E5-6')
assert.equal(showLine({ Type: 'Movie', SeriesName: 'x' }), '')
// An episode's still gives way to its show's art with Use Series Thumbnails on, or when it has none.
const ep = { Id: 'e1', Name: 'Pilot', SeriesId: 'show', ParentThumbItemId: 'show', ParentThumbImageTag: 'st' }
const stillOf = (e, settings) => episodesTab([e], 1200, 'http://jf', { surface: () => '', ink: () => '', line: () => '' }, settings).zoom[0].src
assert.match(stillOf({ ...ep, ImageTags: { Primary: 'own' } }, {}), /Items\/e1\/Images\/Primary/)
assert.match(stillOf({ ...ep, ImageTags: { Primary: 'own' } }, { detailUseSeriesThumbnails: true }), /Items\/show\/Images\/Thumb/)
assert.match(stillOf(ep, {}), /Items\/show\/Images\/Thumb/)
console.log('frost ok')
