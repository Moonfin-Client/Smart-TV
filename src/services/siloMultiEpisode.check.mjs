// A Silo multi-episode file (E03-E04) keeps its whole range: the season list folds it into the E03 row with
// episode_number_end, and the episode's own detail has the range only on its files.
//   node --conditions=browser src/services/siloMultiEpisode.check.mjs
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

registerHooks({
  resolve(spec, ctx, next) {
    if (spec.startsWith('.') && !/\.m?js$/.test(spec)) spec += '.js'
    return next(spec, ctx)
  },
})
const { siloItemToBaseItem } = await import('./siloMapper.js')
const { episodeNumberText, seasonEpisodeCode } = await import('../utils/episodeLabel.js')
const images = { register: () => null, tagFor: () => null }

const episode = (fields) =>
  siloItemToBaseItem({ content_id: 'episode-1', type: 'episode', title: 'Boxed In', series_id: 'series-imdb-tt20859904', season_number: 1, episode_number: 3, ...fields }, { type: 'episode', images })
const file = (start, end) => ({ file_id: `f${start}-${end}`, multi_episode_start: start, multi_episode_end: end })

// The season list's folded row.
assert.equal(episode({ episode_number_end: 4 }).IndexNumberEnd, 4)
// A single episode, or an end that isn't past the start, has no range.
assert.equal('IndexNumberEnd' in episode({}), false)
assert.equal('IndexNumberEnd' in episode({ episode_number_end: 3 }), false)
// The detail: every file starts here, so the shortest range is used.
assert.equal(episode({ versions: [file(3, 5), file(3, 4)] }).IndexNumberEnd, 4)
// One file that starts elsewhere or covers only this episode, and the range isn't trusted.
assert.equal('IndexNumberEnd' in episode({ versions: [file(3, 4), file(2, 3)] }), false)
assert.equal('IndexNumberEnd' in episode({ versions: [file(3, 4), { file_id: 'single' }] }), false)

// The season list names each episode the row covers; a part without a title leaves the name alone.
assert.equal(episode({ episode_number_end: 4, spanned_episodes: [{ episode_number: 4, title: 'Beekeepers' }] }).Name, 'Boxed In / Beekeepers')
assert.equal(episode({ episode_number_end: 4, spanned_episodes: [{ episode_number: 4 }] }).Name, 'Boxed In')
assert.equal(episode({ episode_number_end: 4, spanned_episodes: [] }).Name, 'Boxed In')
assert.equal(episode({ episode_number_end: 4, overview: 'First.', spanned_episodes: [{ episode_number: 4, title: 'Beekeepers', overview: 'Second.' }] }).Overview, 'First.')

// What the screens print.
const ranged = episode({ episode_number_end: 4 })
assert.equal(episodeNumberText(ranged), '3-4')
assert.equal(seasonEpisodeCode(ranged), 'S1:E3-4')
assert.equal(seasonEpisodeCode(ranged, ' '), 'S1 E3-4')
assert.equal(seasonEpisodeCode(episode({})), 'S1:E3')
assert.equal(seasonEpisodeCode({ IndexNumber: 3 }), '')
assert.equal(episodeNumberText({}), '')
// Jellyfin and Emby send the range as it is.
assert.equal(seasonEpisodeCode({ ParentIndexNumber: 2, IndexNumber: 1, IndexNumberEnd: 2 }), 'S2:E1-2')
// The player reads the episode's detail, which names only the first episode, so the name comes from its season-list
// row. The detail of a single episode reads no list.
const { createSiloItems } = await import('./siloItems.js')
const detail = (n, fields) => ({ content_id: `episode-imdb-tt20859904-1-${n}`, type: 'episode', title: n === 3 ? 'Boxed In' : 'Roof', series_id: 'series-imdb-tt20859904', season_number: 1, episode_number: n, ...fields })
const answers = {
  '/api/v2/catalog/items/episode-imdb-tt20859904-1-3': detail(3, { versions: [{ file_id: 1, multi_episode_start: 3, multi_episode_end: 4 }] }),
  '/api/v2/catalog/items/episode-imdb-tt20859904-1-5': detail(5, { versions: [{ file_id: 2 }] }),
  '/api/v2/catalog/items/season-imdb-tt20859904-1/episodes': { items: [detail(3, { episode_number_end: 4, spanned_episodes: [{ episode_number: 4, title: 'Beekeepers' }] }), detail(5)] },
}
const paths = []
const silo = createSiloItems({
  call: async (path) => (paths.push(path), answers[path] ?? { items: [] }),
  images, getConfiguration: async () => ({}), getUserId: () => 'p1', publishUserData: () => {},
})
const multi = await silo.getItem('episode-imdb-tt20859904-1-3')
assert.equal(multi.Name, 'Boxed In / Beekeepers')
assert.equal(seasonEpisodeCode(multi), 'S1:E3-4')
paths.length = 0
assert.equal((await silo.getItem('episode-imdb-tt20859904-1-5')).Name, 'Roof')
assert.equal(paths.some((p) => p.endsWith('/episodes')), false)

// A season list that never answers leaves the first episode's name instead of holding up the detail or playback.
const stuck = createSiloItems({
  call: (path) => (path.endsWith('/episodes') ? new Promise(() => {}) : Promise.resolve(answers[path])),
  images, getConfiguration: async () => ({}), getUserId: () => 'p1', publishUserData: () => {},
})
const startedAt = Date.now()
assert.equal((await stuck.getItem('episode-imdb-tt20859904-1-3')).Name, 'Boxed In')
assert.ok(Date.now() - startedAt < 4000)

console.log('siloMultiEpisode ok')
