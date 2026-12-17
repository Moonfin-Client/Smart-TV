// Self-check for Spotlight's summary cards: node src/pages/Details/spotlight/cards.check.mjs
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

// The app's modules lean on Vite for imports without an extension.
registerHooks({
  resolve(spec, ctx, next) {
    // These pull in the server API and the locale, which need Vite, and the cards only ask them for urls.
    if (/services\/seerrApi(\.js)?$/.test(spec)) return { url: 'data:text/javascript,export const getImageUrl = (p) => p; export default { getImageUrl }', shortCircuit: true }
    else if (/utils\/helpers(\.js)?$/.test(spec)) return { url: 'data:text/javascript,export const getImageUrl = (s, id, type) => `${s}/${id}/${type}`', shortCircuit: true }
    else if (/utils\/kidsMode(\.js)?$/.test(spec)) return { url: 'data:text/javascript,export const isKidsMode = () => false', shortCircuit: true }
    else if (spec.startsWith('.') && !/\.m?js$/.test(spec)) spec += '.js'
    return next(spec, ctx)
  },
})
const { spotlightCardsFor, spotlightCardFor, spotlightRuntimeLabel, dedupePeople, spotlightMetaPieces } = await import('./cards.js')

const state = (over) => ({ item: { Id: 'item-1', Type: 'Movie', Name: 'Thing' }, serverUrl: 'https://tv.example', settings: {}, ...over })
const child = (Id, Type = 'Movie', over = {}) => ({ Id, Name: Id, Type, ...over })
const ids = (cards) => cards.map((c) => c.id)

assert.equal(spotlightRuntimeLabel(7200 * 10000000), '2h')
assert.equal(spotlightRuntimeLabel(5520 * 10000000), '1h 32m')
assert.equal(spotlightRuntimeLabel(2880 * 10000000), '48m')

const people = dedupePeople([{ Id: 'p1', Name: 'A', Role: 'Self' }, { Id: 'p1', Name: 'A', Role: 'Narrator' }])
assert.equal(people.length, 1)
assert.equal(people[0].Role, 'Self · Narrator')

assert.deepEqual(spotlightCardsFor(state()), [])
assert.deepEqual(ids(spotlightCardsFor(state({
  cast: [child('p1')], item: { Id: 'item-1', Type: 'Movie', Chapters: [{ Name: 'One' }] }, extras: [child('e1', 'Video')], similar: [child('s1')],
}))), ['people', 'chapters_extras', 'similar'])
const person = { Id: 'p1', Name: 'A' }
assert.equal(spotlightCardsFor(state({ cast: [person], crew: [person] }))[0].subtitle, '1 person')

// A person or a collection only Seerr knows gets its own kind's cards, not a Seerr title's.
const seerrPerson = spotlightCardsFor(state({ seerrOnly: true, item: { Id: 'seerr-person-1', Type: 'Person' }, seerrAppearances: [child('a1')], seerr: { recommendations: [child('r1')] } }))
assert.deepEqual(ids(seerrPerson), ['appearances'])
const seerrSet = spotlightCardsFor(state({ seerrOnly: true, item: { Id: 'seerr-collection-1', Type: 'BoxSet' }, collectionItems: [child('m1')], seerr: { recommendations: [child('r1')] }, showsSection: (id) => id !== 'playlistOrder' }))
assert.deepEqual(ids(seerrSet), ['boxset_items'])

// A series leads with its seasons, named for the show once open.
const series = spotlightCardsFor(state({ item: { Id: 'item-1', Type: 'Series', Name: 'Deadwood' }, seasons: [child('season-1', 'Season')] }))
assert.equal(series[0].id, 'seasons')
assert.equal(series[0].modalTitle, 'Deadwood')

// An episode's run folds into a section per season, only the one being watched open.
const ep = (Id, season, n) => child(Id, 'Episode', { ParentIndexNumber: season, IndexNumber: n })
const more = spotlightCardFor('episodes', state({
  item: { Id: 'e2', Type: 'Episode', ParentIndexNumber: 2, IndexNumber: 1 },
  seriesEpisodes: [ep('e1', 1, 1), ep('e2', 2, 1), ep('e3', 2, 2)],
}))
assert.deepEqual(more.sections.map((s) => [s.title, s.expanded, s.count]), [['Season 1', false, 1], ['Season 2', true, 2]])
assert.equal(more.subtitle, '2 seasons · 3 episodes')

// A collection's titles split into movies and shows, and its play order carries the sort.
const box = spotlightCardsFor(state({
  item: { Id: 'b', Type: 'BoxSet' }, collectionItems: [child('m1'), child('s1', 'Series')], playlistItems: [child('m1')],
  playlistSort: { label: 'Server Order', loading: false },
}))
assert.deepEqual(ids(box), ['boxset_items', 'playlist_order'])
assert.deepEqual(box[0].sections.map((s) => s.title), ['Movies', 'TV Shows'])
assert.equal(box[1].headerAction.label, 'Server Order')

// Seerr's facts stay on a library title with every list hidden, a Seerr title with only streaming
// services still gets its card, and the collection it's part of is a poster that opens it.
const factsOnly = spotlightCardsFor(state({ seerr: { chipCount: 0, factCount: 2, streamingCount: 1 } }))
assert.deepEqual(ids(factsOnly), ['similar'])
assert.equal(factsOnly[0].title, 'Details')
assert.equal(factsOnly[0].subtitle, '2 facts')
const streamingOnly = spotlightCardsFor(state({ seerrOnly: true, seerr: { streamingCount: 3 } }))
assert.deepEqual(ids(streamingOnly), ['seerr_details'])
assert.equal(streamingOnly[0].subtitle, 'Streaming')
const partOf = spotlightCardsFor(state({ seerrOnly: true, seerr: { collection: { id: 7, name: 'Saga', posterPath: '/p.jpg' } } }))
assert.equal(partOf[0].sections[0].kind, 'seerr')
assert.equal(partOf[0].sections[0].items[0]._seerrCollection.id, 7)

// The facts line has a status pill on a series, and a runtime with when it would end on the rest.
const meta = spotlightMetaPieces({ item: { Type: 'Series', Status: 'Ended', RunTimeTicks: 1 }, year: 2001, seasonCount: 3, runtimeTicks: 1, endsAt: 'Ends at 21:34', genres: ['A', 'B'] })
assert.deepEqual(meta.map((p) => p.kind), ['text', 'text', 'pill', 'text'])
assert.equal(meta[2].pill.text, 'Ended')
const movie = spotlightMetaPieces({ item: { Type: 'Movie' }, runtimeTicks: 5520 * 10000000, endsAt: 'Ends at 21:34' })
assert.deepEqual(movie.map((p) => p.text), ['1h 32m', 'Ends at 21:34'])
console.log('spotlight cards ok')
