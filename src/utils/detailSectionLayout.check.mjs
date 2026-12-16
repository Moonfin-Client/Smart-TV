// Self-check that a style's Details section switches match what it draws:
// node src/utils/detailSectionLayout.check.mjs
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

registerHooks({
  resolve(spec, ctx, next) {
    if (spec.startsWith('.') && !/\.m?js$/.test(spec)) spec += '.js'
    return next(spec, ctx)
  },
})
const { offeredSections } = await import('./detailSectionLayout.js')

const offers = (style, id, tree = false) => offeredSections(style, true, tree).some((s) => s.id === id)
const stylesWith = (id, tree = false) => ['v1', 'v2', 'v3', 'v4', 'v5', 'v6', 'v7', 'v8', 'v9', 'v10'].filter((st) => offers(st, id, tree))

// Stage, Premiere, Frost and the tree draw chapters, so they get the switch.
assert.deepEqual(stylesWith('chapters'), ['v1', 'v2', 'v3', 'v4', 'v5', 'v6', 'v7', 'v8', 'v9', 'v10'])

// Marquee's Details tab and Stage draw reviews, and Minimalist draws its own movies and shows without
// them. The tree follows Stage's settings.
assert.deepEqual(stylesWith('reviews'), ['v1', 'v2', 'v3', 'v4', 'v6', 'v8', 'v10'])
assert.ok(offers('v6', 'reviews', true) && !offers('v7', 'reviews'), 'Stage and the tree have Reviews, and Premiere doesn\'t')

// Seerr's collection banner: Classic, Modern, Spotlight, Marquee and the tree, with Quick Look through
// its Modern page. Minimalist draws its own movies, so it never shows the banner.
assert.deepEqual(stylesWith('seerrCollection'), ['v1', 'v2', 'v3', 'v8', 'v10'])
assert.ok(offers('v6', 'seerrCollection', true), 'the tree adds it to Stage\'s list')
assert.ok(!offeredSections('v6', false, true).some((s) => s.id === 'seerrCollection'), 'a server without Seerr lists no Seerr switch, tree or not')

assert.deepEqual(stylesWith('playlistOrder'), ['v2', 'v3', 'v4', 'v8', 'v10'])

// Modern draws the version badge too, and Spotlight's person page has no music videos to switch off.
assert.deepEqual(stylesWith('versionBadge'), ['v2', 'v3', 'v5', 'v8', 'v10'])
assert.deepEqual(stylesWith('musicVideos'), ['v1', 'v2', 'v4', 'v6', 'v7', 'v8', 'v9', 'v10'])
assert.ok(offers('v3', 'birthplace') && offers('v3', 'guestAppearances'))

// With the tree on, the picked style still draws playlists, so Modern keeps Playlist order next to Stage's list.
assert.ok(offers('v2', 'playlistOrder', true) && offers('v2', 'reviews', true) && offers('v2', 'chapters', true))
assert.ok(!offers('v6', 'playlistOrder', true), 'and Stage picked lists only what the tree and Stage draw')

// Minimalist keeps only the Spotlight sections of the pages it hands over, and More episodes switches its own rail.
assert.deepEqual(offeredSections('v3', true).filter((s) => !offers('v5', s.id)).map((s) => s.id), ['reviews', 'seerrGenresTags', 'seerrStats', 'seerrStreaming', 'seerrRecommendations', 'seerrSimilar', 'seerrCollection', 'playlistOrder'])
assert.ok(offers('v5', 'moreEpisodes') && !offers('v4', 'moreEpisodes'))
assert.ok(offers('v5', 'versionBadge') && offers('v5', 'logo') && !offers('v5', 'poster'))

// Stage, Premiere and Frost hand people, music and books to Modern, which draws the logo and media info.
for (const style of ['v6', 'v7', 'v9']) assert.ok(['mediaInfo', 'logo', 'collections'].every((id) => offers(style, id)), style)

// Every style draws the collections a title is in, Minimalist behind its button and Frost in a tab.
assert.deepEqual(stylesWith('collections'), ['v1', 'v2', 'v3', 'v4', 'v5', 'v6', 'v7', 'v8', 'v9', 'v10'])
console.log('detail sections ok')
