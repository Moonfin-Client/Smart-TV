// Self-check for an outside title's TMDB details: which cards get them, how the plugin's answer maps
// onto a card, and the shared read. node --conditions=browser src/utils/tmdbDetails.check.mjs
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const src = join(dirname(fileURLToPath(import.meta.url)), '..')
const STUBS = {
  'services/jellyfinApi.js':
    'export const createApiForServer = () => ({}); export const getApiKey = () => "key"; export const getServerType = () => "jellyfin"; export const getServerUrl = () => "http://jf"; export const getTokenParam = () => ""',
  'services/seerrApi.js': 'export const moonfinPing = (...a) => globalThis.__ping(...a); export const getImageUrl = (path, size) => `${size}${path}`',
  'services/externalRowsApi.js': 'export const fetchTmdbDetails = (...a) => globalThis.__fetch(...a)',
  'services/moonbaseEndpoint.js': 'export const knownPlexMoonbase = () => null; export const knownSiloMoonbase = () => null; export const moonbaseAssetUrl = () => ""',
  'utils/perfTier.js': 'export const getPerfTier = () => "high"',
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
const { tmdbDetailFields, withTmdbDetails } = await import('./tmdbDetails.js')
const { keptTitleDetails, outsideTitleDetails } = await import('../services/mediaPreviewSource.js')
const { outsideTitleIds } = await import('./tmdbThumb.js')

// The plugin's answer, field by field, with what TMDB lacks left out and the logo always set.
const details = { overview: 'TMDB overview', rating: 7.5, genres: ['Drama', 'Crime', 'Mystery', 'War'], runTimeTicks: 72000000000, logoPath: '/logo.png' }
assert.deepEqual(tmdbDetailFields(details), {
  LogoUrl: 'w500/logo.png',
  Overview: 'TMDB overview',
  CommunityRating: 7.5,
  Genres: ['Drama', 'Crime', 'Mystery', 'War'],
  RunTimeTicks: 72000000000,
})
assert.deepEqual(tmdbDetailFields(null), { LogoUrl: null })
assert.deepEqual(tmdbDetailFields({ genres: [], overview: '' }), { LogoUrl: null })

// A card keeps its own title, year, rating and overview, and takes TMDB's overview only without one.
const card = { Id: 'seerr-movie-5', Name: 'Card', ProductionYear: 2020, CommunityRating: 6.1, Overview: 'Card overview' }
const merged = withTmdbDetails(card, details)
assert.equal(merged.Name, 'Card')
assert.equal(merged.ProductionYear, 2020)
assert.equal(merged.CommunityRating, 6.1)
assert.equal(merged.Overview, 'Card overview')
assert.equal(merged.LogoUrl, 'w500/logo.png')
assert.deepEqual(merged.Genres, details.genres)
assert.equal(merged.RunTimeTicks, 72000000000)
assert.equal(withTmdbDetails({ ...card, Overview: '' }, details).Overview, 'TMDB overview')
assert.equal(withTmdbDetails({ ...card, CommunityRating: undefined }, details).CommunityRating, undefined)

// Seerr cards, list titles and calendar titles are outside titles. Tiles, owned titles, library
// titles and titles without an id aren't.
const seerr = { _seerr: true, _seerrType: 'item', _seerrMediaType: 'movie', _seerrRaw: { mediaId: 5, mediaType: 'movie' } }
assert.deepEqual(outsideTitleIds(seerr), { type: 'movie', tmdbId: 5, imdbId: undefined })
const listByImdb = { _seerr: true, _external: true, _seerrType: 'item', _seerrMediaType: 'tv', _seerrRaw: { imdbId: 'tt1', mediaType: 'tv' }, ProviderIds: { Imdb: 'tt1' } }
assert.deepEqual(outsideTitleIds(listByImdb), { type: 'tv', tmdbId: undefined, imdbId: 'tt1' })
const calendar = { _seerr: true, _external: true, _seerrType: 'item', _seerrMediaType: 'tv', _calendarDate: '2026-12-12', ProviderIds: { Tmdb: '9' }, _seerrRaw: { mediaId: 9, mediaType: 'tv' } }
assert.equal(outsideTitleIds(calendar).tmdbId, 9)
for (const notTitle of [
  { _seerr: true, _seerrType: 'genre', _seerrMediaType: 'movie', _seerrRaw: { genreId: 1 } },
  { _seerr: true, _seerrType: 'studio', _seerrRaw: { studioId: 2 } },
  { _seerr: true, _seerrType: 'shortcut', _seerrRaw: { shortcut: 'movies' } },
  { ...seerr, _resolvedFromExternal: true },
  { Id: 'lib', Type: 'Movie', ProviderIds: { Tmdb: '5' } },
  { _seerr: true, _seerrType: 'item', _seerrMediaType: 'movie', _seerrRaw: {} },
  null,
]) {
  assert.equal(outsideTitleIds(notTitle), null)
}

// A preview and the info area asking at once share one read, and the answer is kept.
const fetches = []
globalThis.__ping = async () => ({ tmdbDetailsSupported: true })
globalThis.__fetch = async (ids) => (fetches.push(ids), ids.tmdbId === 404 ? null : { ...details, id: ids.tmdbId })
const [a, b] = await Promise.all([outsideTitleDetails(seerr), outsideTitleDetails({ ...seerr })])
assert.equal(fetches.length, 1)
assert.deepEqual(fetches[0], { type: 'movie', tmdbId: 5, imdbId: undefined })
assert.equal(a, b)
assert.equal(keptTitleDetails(seerr), a)
await outsideTitleDetails(seerr)
assert.equal(fetches.length, 1)

// A title TMDB has nothing for is asked about again, and a tile is never asked about.
const missing = { ...seerr, _seerrRaw: { mediaId: 404 } }
assert.equal(await outsideTitleDetails(missing), null)
assert.equal(await outsideTitleDetails(missing), null)
assert.equal(fetches.length, 3)
assert.equal(keptTitleDetails(missing), null)
assert.equal(await outsideTitleDetails({ _seerr: true, _seerrType: 'genre' }), null)
assert.equal(fetches.length, 3)

// Each server's plugin is asked once whether it has TMDB details, and nothing is read without them.
// A failed ping gives nothing and is asked again.
let pings = 0
globalThis.__ping = async () => (pings++, { tmdbDetailsSupported: false })
const old = { ...seerr, _serverUrl: 'http://old', _seerrRaw: { mediaId: 6 } }
assert.equal(await outsideTitleDetails(old), null)
assert.equal(await outsideTitleDetails(old), null)
assert.equal(pings, 1)
globalThis.__ping = async () => {
  pings++
  throw new Error('offline')
}
const down = { ...seerr, _serverUrl: 'http://down', _seerrRaw: { mediaId: 7 } }
assert.equal(await outsideTitleDetails(down), null)
assert.equal(fetches.length, 3)
globalThis.__ping = async () => (pings++, { tmdbDetailsSupported: true })
assert.equal((await outsideTitleDetails(down)).id, 7)
assert.equal(pings, 3)
assert.equal(fetches.length, 4)

// The kept answers are bounded, the oldest going first.
globalThis.__ping = async () => ({ tmdbDetailsSupported: true })
for (let id = 1000; id < 1045; id++) await outsideTitleDetails({ ...seerr, _seerrRaw: { mediaId: id } })
assert.equal(keptTitleDetails(seerr), null)
assert.ok(keptTitleDetails({ ...seerr, _seerrRaw: { mediaId: 1044 } }))

console.log('tmdbDetails ok')
