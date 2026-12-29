// Which settings the preview's card says aren't shown: node src/pages/Settings/previewSkips.check.mjs
import assert from 'node:assert/strict'
import { stubUnloadable } from '../../../scripts/stubUnloadable.mjs'

stubUnloadable()
const kept = {}
globalThis.localStorage = globalThis.localStorage || { getItem: (k) => kept[k] ?? null, setItem: (k, v) => (kept[k] = String(v)), removeItem: (k) => delete kept[k] }
globalThis.window = globalThis.window || globalThis
const { previewSkips } = await import('./previewSkips.js')

const store = { settingsVersion: 0, libraries: [{ Id: 'a', Name: 'Movies', CollectionType: 'movies' }, { Id: 'b', Name: 'Shows', CollectionType: 'tvshows' }] }
const base = { visualTheme: 'moonfin', navbarPosition: 'top', topNavbarStyle: 'classic', sidebarStyle: 'classic', navbarOpacity: 50, featuredBarStyle: 'moonfin', mediaBarNewReleaseBanner: true, mediaBarNewReleaseKinds: 'newMovie' }
const skips = (key, s) => previewSkips(key, { ...base, ...s }, store)

for (const key of ['navbarColor', 'navbarOpacity', 'navbarAlwaysExpanded', 'showClock', 'showGenresButton', 'showServerMessagesButton', 'featuredItemCount']) assert.equal(skips(key), false, key)
// Tabline has no fill and Atlas no labels.
assert.equal(skips('navbarColor', { topNavbarStyle: 'tabline' }), true)
assert.equal(skips('navbarAlwaysExpanded', { topNavbarStyle: 'atlas' }), true)
assert.equal(skips('showServerMessagesButton', { topNavbarStyle: 'atlas' }), false)
assert.equal(skips('navbarColor', { topNavbarStyle: 'atlas' }), false)
// Reel and Mosaic only show their one button, but picking them still shows.
for (const sidebarStyle of ['reel', 'mosaic']) {
  assert.equal(skips('showGenresButton', { navbarPosition: 'left', sidebarStyle }), true)
  assert.equal(skips('sidebarStyle', { navbarPosition: 'left', sidebarStyle }), false)
}
// A button with nothing behind it changes nothing.
assert.equal(skips('showLiveTvButton'), true)
assert.equal(skips('showSyncPlayButton', { syncplayEnabled: false }), true)
assert.equal(skips('showSyncPlayButton', { syncplayEnabled: true }), false)
// The media bar: Off shows only its style, Bookshelf labels nothing, and Show Tagline needs New Movie.
assert.equal(skips('mediaBarRowPeek', { featuredBarStyle: 'off' }), true)
assert.equal(skips('featuredBarStyle', { featuredBarStyle: 'off' }), false)
assert.equal(skips('mediaBarNewReleaseBanner', { featuredBarStyle: 'bookshelf' }), true)
assert.equal(skips('mediaBarNewMovieDetail'), false)
assert.equal(skips('mediaBarNewMovieDetail', { mediaBarNewReleaseKinds: 'newSeason' }), true)
assert.equal(skips('featuredItemCount', { featuredBarStyle: 'makd' }), true)
// Only Classic's cards grow, and Expanded Rows needs padding to take away.
assert.equal(skips('cardFocusZoom', { homeRowsStyle: 'carousel' }), true)
assert.equal(skips('cardFocusZoom', { homeRowsStyle: 'v1' }), false)
assert.equal(skips('fullScreenRows', { homeRowsStyle: 'carousel', modernHomeRowsPadding: 360 }), true)
assert.equal(skips('fullScreenRows', { homeRowsStyle: 'carousel', modernHomeRowsPadding: 480 }), false)
// The music and book styles need a library of theirs to draw.
assert.equal(skips('musicLibraryStyle'), true)
assert.equal(previewSkips('musicLibraryStyle', base, { ...store, libraries: [{ Id: 'c', Name: 'Music', CollectionType: 'music' }] }), false)
assert.equal(previewSkips('bookLibraryStyle', base, { ...store, libraries: [{ Id: 'd', Name: 'Audiobooks', CollectionType: 'audiobooks' }] }), false)
// Requests need titles that aren't monitored.
assert.equal(skips('calendarRequestButton', { calendarIncludeUnmonitored: false }), true)
assert.equal(skips('calendarRequestButton', { calendarIncludeUnmonitored: true }), false)
// With every rating source off there's nothing to badge or name, except the server's own score.
const noSources = { useMoonfinPlugin: true, mdblistRatingSources: [], mediaBarMdblistRatingSources: [], homeRowsMdblistRatingSources: ['imdb'] }
assert.equal(skips('showRatingLabels', noSources), true)
assert.equal(skips('mediaBarShowRatingBadges', noSources), true)
assert.equal(skips('homeRowsShowRatingBadges', noSources), false)
assert.equal(skips('mdblistEnabled', noSources), false)
assert.equal(skips('showRatingLabels', { ...noSources, mdblistEnabled: false }), false)
// What each details style leaves out.
assert.deepEqual(['v5', 'v6', 'v8', 'v9', 'v10'].map((detailScreenStyle) => ['detailShowTechnicalDetails', 'detailShowFullDate', 'hideDetailsMediaDescriptionShow', 'backdropBlurDetail', 'showRatingLabels', 'showRatingBadges'].map((key) => +skips(key, { detailScreenStyle })).join('')), ['111000', '000000', '000110', '000111', '100000'])
// A setting no rule covers is shown.
assert.equal(skips('homeRowsStyle'), false)

// The calendar preview opens on an entry the setting shows on.
const { leadEntries } = await import('../../ui/components/calendar/calendarData.js')
const entries = [{ key: 'plain', monitored: true, tmdbId: 1 }, { key: 'finale', monitored: true, badge: 'seasonFinale' }, { key: 'missing', monitored: false, tmdbId: 2 }]
assert.deepEqual(['calendarShowBadges', 'calendarRequestButton', 'calendarColorBy', null].map((key) => leadEntries(key, entries).map((e) => e.key).join()), ['finale', 'missing', '', ''])

console.log('previewSkips ok')
process.exit(0)
