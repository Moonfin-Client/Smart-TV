// Self-check that every media bar source goes through the blocked ratings:
//   node --conditions=browser src/ui/components/home/featuredParental.check.mjs
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const src = join(dirname(fileURLToPath(import.meta.url)), '../../..')
const STUBS = {
  'services/jellyfinApi.js': 'export const api = new Proxy({}, { get: (_, k) => globalThis.__api[k] }); export const getServerUrl = () => "http://jf"; export const getApiKey = () => "key"; export const getUserId = () => "u"',
  'services/seerrApi.js': 'export const getMoonfinMediaBar = async () => globalThis.__plugin; export const moonfinPing = async () => ({}); export const getImageUrl = (p) => p',
  'services/externalRowsApi.js': 'export const fetchTmdbDetails = async () => null',
  'services/libraryScope.js': 'export const retainPermitted = async (api, ids) => ids',
  'services/parentalControls.js': 'export const getActiveParentalFilter = () => globalThis.__filter; export const getBlockedRatings = () => []',
  'utils/externalHomeRows.js': 'export const IMDB_PRESETS = []; export const fetchCustomHomeRow = async () => []; export const fetchExternalPresetRow = async (id) => globalThis.__lists[id] || []',
  'utils/kidsMode.js': 'export const isKidsMode = () => false',
  'utils/mediaBarNewRelease.js': 'export const DATED_SOURCES = ["recentlyAdded", "recentlyReleased", "newReleases"]; export const newMovieOf = () => true; export const recentEpisodes = async () => []',
  'utils/shuffled.js': 'export const shuffled = (items) => items',
  'state/settingsSync.js': 'export const activeSyncProfile = () => "tv"',
  'state/settings.js': 'export const all = () => globalThis.__s; export const get = (k) => globalThis.__s[k]',
  'theme/overlayColors.js': 'export const resolveOverlayColor = () => "#000000"',
  'state/themeTrees.js': 'export const mediaBarTree = () => globalThis.__tree || null',
}
registerHooks({
  resolve(spec, ctx, next) {
    if ((spec.startsWith('.') || spec.startsWith('file:')) && !/\.(m?js|json)$/.test(spec)) spec += '.js'
    return next(spec, ctx)
  },
  load(url, ctx, next) {
    const rel = url.startsWith('file:') ? fileURLToPath(url).slice(src.length + 1) : ''
    if (STUBS[rel]) return { format: 'module', shortCircuit: true, source: STUBS[rel] }
    return next(url, ctx)
  },
})
const { loadFeaturedItems } = await import('./featured.js')
const { parentalFilterFromRatings, NO_PARENTAL_FILTER, withoutBlockedOrUnrated } = await import('../../../utils/parentalFilter.js')

const title = (Id, OfficialRating, extra = {}) => ({ Id, Name: Id, Type: 'Movie', BackdropImageTags: ['b'], OfficialRating, ...extra })
const pool = () => [title('pg', 'PG'), title('r', 'R'), title('tvma', 'TV-MA'), title('unrated'), title('nr', 'NR'), title('notrated', 'Not Rated')]
const listTitle = (Id, OfficialRating) => title(Id, OfficialRating, { _external: true, ProviderIds: { Tmdb: Id }, _externalBackdropUrl: '/b.jpg' })
globalThis.__api = {
  getLibraries: async () => ({ Items: [{ Id: 'lib' }] }),
  getRandomItems: async () => ({ Items: pool() }),
  getCollectionItems: async () => ({ Items: pool() }),
  getItems: async () => ({ Items: [] }),
}
globalThis.__plugin = { Items: pool() }
globalThis.__lists = { list: [listTitle('pg', 'PG'), listTitle('r', 'R'), listTitle('unrated')] }
const base = { featuredItemCount: 10, mediaBarSourceType: 'random', mediaBarSortOrder: 'default', featuredContentType: 'both' }
const ids = async (s) => {
  globalThis.__s = { ...base, ...s }
  return (await loadFeaturedItems()).map((item) => item.Id).sort()
}

// With R blocked, each source keeps only the rated titles below it.
globalThis.__filter = parentalFilterFromRatings(['R'])
assert.deepEqual(await ids({}), ['pg'])
assert.deepEqual(await ids({ mediaBarLibraryIds: ['lib'] }), ['pg'])
assert.deepEqual(await ids({ useMoonfinPlugin: true }), ['pg'])
assert.deepEqual(await ids({ useMoonfinPlugin: true, mediaBarExternalLists: ['list'] }), ['pg'])
assert.deepEqual(await ids({ mediaBarCollectionIds: ['col'] }), ['pg'])
// A plugin set with nothing left after the filter falls back to the random draw.
globalThis.__plugin = { Items: [title('r2', 'R')] }
assert.deepEqual(await ids({ useMoonfinPlugin: true }), ['pg'])
globalThis.__plugin = { Items: pool() }

// With nothing blocked, every source keeps everything.
globalThis.__filter = NO_PARENTAL_FILTER
assert.deepEqual(await ids({ mediaBarLibraryIds: ['lib'] }), ['notrated', 'nr', 'pg', 'r', 'tvma', 'unrated'])
assert.deepEqual(await ids({ useMoonfinPlugin: true }), ['notrated', 'nr', 'pg', 'r', 'tvma', 'unrated'])
assert.deepEqual(await ids({ useMoonfinPlugin: true, mediaBarExternalLists: ['list'] }), ['pg', 'r', 'unrated'])
assert.deepEqual(await ids({ mediaBarCollectionIds: ['col'] }), ['notrated', 'nr', 'pg', 'r', 'tvma', 'unrated'])

// Rows that let unrated titles through still hide NR when NR itself is ticked.
const loose = withoutBlockedOrUnrated([title('nr', 'NR'), title('blank')], parentalFilterFromRatings(['NR']), false)
assert.deepEqual(loose.map((item) => item.Id), ['blank'])

// A theme's tree bar takes a title with only a thumb, and the picked style still needs a backdrop.
globalThis.__api.getRandomItems = async () => ({ Items: [title('pg', 'PG'), title('thumb', 'PG', { BackdropImageTags: [], ImageTags: { Thumb: 't' } })] })
assert.deepEqual(await ids({}), ['pg'])
globalThis.__tree = { type: 'overlay' }
assert.deepEqual(await ids({}), ['pg', 'thumb'])
globalThis.__tree = null
