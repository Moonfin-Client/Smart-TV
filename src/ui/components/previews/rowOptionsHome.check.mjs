// Self-check for the Row Options preview: node src/ui/components/previews/rowOptionsHome.check.mjs
import assert from 'node:assert/strict'
import { stubUnloadable } from '../../../../scripts/stubUnloadable.mjs'

stubUnloadable()
const store = {}
globalThis.localStorage = globalThis.localStorage || { getItem: (k) => store[k] ?? null, setItem: (k, v) => (store[k] = String(v)), removeItem: (k) => delete store[k] }
globalThis.window = globalThis.window || globalThis
const { rowOptionsHome } = await import('./rowOptionsHome.js')
const { homeSections, noteHomeRows } = await import('../../../state/homeRows.js')

const config = [
  { id: 'resume', order: 0, enabled: true },
  { id: 'nextup', order: 1, enabled: true },
  { id: 'genres', order: 2, enabled: true },
  { id: 'latest-media', order: 3, enabled: true },
  { id: 'favoriteMovies', order: 4, enabled: false },
]
const on = { displayGenresRows: true, displayFavoritesRows: true }
const ids = (s) => homeSections({ homeRows: config, ...s }).sections.map((section) => section.id).filter((id) => config.some((row) => row.id === id) || id === 'continue-nextup')
// The rows go where Rows orders them, the merged Continue Watching first, and a row whose Display
// switch is tried off leaves.
assert.deepEqual(ids({ ...on, mergeContinueWatchingNextUp: true }), ['continue-nextup', 'genres', 'latest-media'])
assert.deepEqual(ids({ ...on, mergeContinueWatchingNextUp: false }), ['resume', 'nextup', 'genres', 'latest-media'])
assert.deepEqual(ids({ displayGenresRows: false, mergeContinueWatchingNextUp: false }), ['resume', 'nextup', 'latest-media'])

// A group switched off, or on with every row off in Rows, says what to turn on.
const off = rowOptionsHome({ key: 'favoritesRowSortBy', s: { homeRows: config, displayFavoritesRows: false } })
assert.match(off.notice, /first turn on Display Favorites Rows/)
assert.match(off.notice, /open Favorites under Disabled/)
const rowsOff = rowOptionsHome({ key: 'favoritesRowSortBy', s: { homeRows: config, displayFavoritesRows: true } })
assert.match(rowsOff.notice, /The Favorites rows are all turned off/)
// Kids Mode and Multi-Server Libraries keep the rows off whatever Rows says.
assert.match(rowOptionsHome({ key: 'genresRowSortBy', s: { ...on, homeRows: config, unifiedLibraryMode: true }, hasMultipleServers: true }).notice, /Multi-Server Libraries/)
// The Collections episodes switch only changes picked collections, so it says so under the frame.
const picked = rowOptionsHome({ key: 'collectionsRowShowEpisodes', s: { homeRows: [{ id: 'pluginDynamic:collections:x', source: 'collections', itemId: 'x', enabled: true, order: 0 }], displayCollectionsRows: true } })
assert.equal(picked.notice, null)
assert.match(picked.caption, /single collections added in Rows/)
// A Home look setting draws Home's rows (none loaded here) with no notice.
assert.deepEqual(rowOptionsHome({ key: 'watchedIndicatorBehavior', s: on }), { rows: null, notice: null, caption: null })

// The first row a setting changes is drawn on top, and the old rows stay up until the new ones load.
const saved = { homeRows: config, homeRowsStyle: 'v2', mergeContinueWatchingNextUp: false, hideWatchedInRecentRows: false }
const film = (id) => ({ Id: id, Name: id, Type: 'Movie', UserData: {} })
noteHomeRows('resume', [{ id: 'resume', title: 'Continue Watching', items: [film('a')] }], saved)
noteHomeRows('latest-media', [{ id: 'latest-x', isLatestRow: true, title: 'Recently Added', items: [film('b')] }], saved)
const rowIds = (key, s, more) => rowOptionsHome({ key, s: { ...saved, ...s }, ...more }).rows.map((row) => row.id)
assert.deepEqual(rowIds('fullScreenRows'), ['resume', 'latest-x'])
// Moving between settings that leave the rows alone hands back the same ones, which draws nothing again.
assert.equal(rowOptionsHome({ key: 'navbarColor', s: saved }).rows, rowOptionsHome({ key: 'uiScale', s: saved }).rows)
assert.deepEqual(rowIds('hideWatchedInRecentRows', { hideWatchedInRecentRows: true }), ['latest-x'])
assert.deepEqual(rowIds('mergeContinueWatchingNextUp', { mergeContinueWatchingNextUp: true }), ['resume', 'latest-x'])
assert.deepEqual(rowIds('homeRows', {}, { focusRowId: 'latest-media' }), ['latest-x'])
assert.deepEqual(rowIds('homeRows', { homeRows: config.map((row) => (row.id === 'latest-media' ? { ...row, order: -1 } : row)) }), ['latest-x', 'resume'])
noteHomeRows('nextup', [{ id: 'nextup', title: 'Next Up', items: [{ ...film('c'), _seerr: true, _seerrMediaType: 'movie' }] }], saved)
assert.deepEqual(rowIds('nextUpMaxDays', { nextUpMaxDays: 30 }), ['nextup', 'latest-x'])
// Recently Released Series Sort By passes the movies for the shows.
const released = { homeRows: [{ id: 'recently-released', enabled: true, order: 0 }] }
noteHomeRows('recently-released', [{ id: 'rr-movies', items: [film('d')] }, { id: 'rr-shows', items: [{ ...film('e'), Type: 'Series' }] }], { ...saved, ...released })
assert.deepEqual(rowIds('recentlyReleasedSeriesType', released), ['rr-shows'])
// Media Type Badges draws the first row holding a title the server doesn't have.
const pill = (mediaTypeBadgeBehavior) => rowOptionsHome({ key: 'mediaTypeBadgeBehavior', s: { ...saved, mediaTypeBadgeBehavior } }).rows[0].items[0].typeBadge
assert.equal(pill('always').label, 'MOVIE')
assert.equal(pill('mixedRowsOnly'), null)
console.log('rowOptionsHome ok')
// The loads those asked for have no server to answer them.
process.exit(0)
