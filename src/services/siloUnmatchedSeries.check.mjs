// A series Silo hasn't matched (a local-… id) gets plain number ids for its seasons and episodes, the same shape as
// library and person ids. Those still open as titles, and its episodes find their season.
//   node --conditions=browser src/services/siloUnmatchedSeries.check.mjs
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

registerHooks({
  resolve(spec, ctx, next) {
    if (spec.startsWith('.') && !/\.m?js$/.test(spec)) spec += '.js'
    return next(spec, ctx)
  },
})
const { createSiloItems } = await import('./siloItems.js')

const SERIES = 'local-5c537c165649efd375ddf5123226'
const SEASON = '148682296394827267'
const EPISODE = '148682296394892803'
const missing = () => Object.assign(new Error('not found'), { status: 404 })
const setup = (over = {}) => {
  const routes = {
    '/api/v2/user/libraries': { items: [{ id: 1, name: 'Shows', type: 'series' }] },
    [`/api/v2/catalog/people/${SEASON}`]: missing,
    [`/api/v2/catalog/people/${EPISODE}`]: missing,
    [`/api/v2/catalog/items/${SEASON}`]: { content_id: SEASON, type: 'season', title: 'Season 1', series_id: SERIES, series_title: 'Veggie Tales', season_number: 1 },
    [`/api/v2/catalog/items/${EPISODE}`]: { content_id: EPISODE, type: 'episode', title: 'Episode 1', series_id: SERIES, season_number: 1, episode_number: 1, versions: [] },
    [`/api/v2/catalog/series/${SERIES}/seasons`]: { items: [{ content_id: '148682296394827299', season_number: 0 }, { content_id: SEASON, season_number: 1 }] },
    [`/api/v2/catalog/items/${SEASON}/episodes`]: { items: [{ content_id: EPISODE, season_number: 1, episode_number: 1, title: 'Episode 1' }] },
    ...over,
  }
  const call = async (path) => {
    const answer = routes[path]
    if (typeof answer === 'function') throw answer()
    if (!answer) throw missing()
    return answer
  }
  const images = { register: () => null, tagFor: () => null }
  return { items: createSiloItems({ call, images, getConfiguration: async () => ({}), getUserId: () => 'p1', mediaSources: () => [] }) }
}

// A season's number id is neither a library nor a person, so it opens as the title it is.
const season = await setup().items.getItem(SEASON)
assert.deepEqual([season.Type, season.SeriesId, season.IndexNumber], ['Season', SERIES, 1])

// An episode finds its season by number in the series' season list.
const episode = await setup().items.getItem(EPISODE)
assert.deepEqual([episode.Type, episode.SeasonId, episode.ParentId], ['Episode', SEASON, SEASON])

// Without that list it still opens, only without a season.
const listless = await setup({ [`/api/v2/catalog/series/${SERIES}/seasons`]: () => Object.assign(new Error('down'), { status: 503 }) }).items.getItem(EPISODE)
assert.equal(listless.Type, 'Episode')
assert.equal(listless.SeasonId, undefined)

// A season's episode list names the season it was read from.
const listed = (await setup().items.getEpisodes(SERIES, SEASON)).Items
assert.deepEqual(listed.map((e) => [e.Id, e.SeasonId, e.ParentId]), [[EPISODE, SEASON, SEASON]])

// A person still opens as one, and anything but a 404 on the person read is an error.
const person = await setup({ '/api/v2/catalog/people/77': { id: 77, name: 'Phil Vischer' } }).items.getItem('77')
assert.equal(person.Type, 'Person')
await assert.rejects(setup({ '/api/v2/catalog/people/77': () => Object.assign(new Error('down'), { status: 500 }) }).items.getItem('77'), (e) => e.status === 500)
console.log('siloUnmatchedSeries ok')
