// Self-check for the Modern action row: node src/pages/Details/modern/actions.check.mjs
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

// The app's modules lean on Vite for imports without an extension. Classic's trailer search stands
// in for the server modules it reads.
const STUB = `data:text/javascript,${encodeURIComponent("export const getServerType = () => 'jellyfin'; export const searchesForTrailer = (it) => it.Type === 'Movie'")}`
registerHooks({
  resolve(spec, ctx, next) {
    if (/services\/(jellyfinApi|youtubeTrailer)(\.js)?$/.test(spec)) return { url: STUB, shortCircuit: true }
    if (spec.startsWith('.') && !/\.m?js$/.test(spec)) spec += '.js'
    return next(spec, ctx)
  },
})
const { actionRow } = await import('./actions.js')
const { classicActions } = await import('../classic/actions.js')
const { retainedIndex } = await import('../../../ui/components/details/keyed.js')

const idle = { showsRequest: false, showsRequest4k: false, showsWatchlist: false, showsReportIssue: false, showsManageSlot: false }
const movie = { Id: 'm', Type: 'Movie', MediaType: 'Video', UserData: {}, CanDelete: false }
const base = {
  item: movie, seerr: idle, serverUrl: 'http://x', hasMultipleVersions: false, hasMultipleAudio: true, supportsMediaSourceSelection: true,
  hasTrailer: true, inSyncPlayGroup: false, showsPersonalRating: true, ratingStyle: 'thumbs', canAddToCollection: true, canChangeArtwork: false,
  canIdentify: false, canKeepAsComplete: false, resumeTimeText: '', isReadableBook: false,
}
const ids = (row) => row.buttons.map((b) => b.id)

// Play leads, then the catalog in declaration order with nothing arranged.
let row = actionRow({ ...base, settings: {} })
assert.deepEqual(ids(row), ['play', 'audio', 'subtitles', 'trailer', 'watched', 'favorite', 'personalRating', 'playlist', 'collection'])
// A saved arrangement moves what it names, a button it doesn't name follows the one declared before
// it, and hidden buttons go.
row = actionRow({ ...base, settings: { detailButtonOrderTv: ['trailer', 'audio'], hiddenDetailButtonsTv: ['favorite'] } })
assert.deepEqual(ids(row), ['play', 'trailer', 'watched', 'personalRating', 'playlist', 'collection', 'audio', 'subtitles'])
assert.ok(ids(row).indexOf('favorite') < 0)

// Watch with group comes after Trailer, but never on a book, photo or person.
row = actionRow({ ...base, settings: {}, inSyncPlayGroup: true })
assert.deepEqual(ids(row), ['play', 'audio', 'subtitles', 'trailer', 'watchWithGroup', 'watched', 'favorite', 'personalRating', 'playlist', 'collection'])
for (const Type of ['Book', 'Photo', 'Person']) {
  row = actionRow({ ...base, settings: {}, inSyncPlayGroup: true, item: { ...movie, Type } })
  assert.ok(ids(row).indexOf('watchWithGroup') < 0, Type)
}
// A position on the item turns Play into Resume and Restart.
row = actionRow({ ...base, item: { ...movie, UserData: { PlaybackPositionTicks: 5 } }, resumeTimeText: '1m', settings: {} })
assert.deepEqual(ids(row).slice(0, 2), ['resume', 'play'])
assert.equal(row.buttons[1].label, 'Restart')
// Focus on Play moves to Resume once there's a position, and on Restart it stays there.
const unwatched = actionRow({ ...base, item: movie, settings: {} }).buttons
assert.equal(unwatched[0].id, 'play')
assert.equal(retainedIndex(row.buttons, unwatched, 0), 0, 'Play gives way to Resume')
assert.equal(retainedIndex(row.buttons, row.buttons, 1), 1, 'Restart keeps focus')
assert.equal(retainedIndex(unwatched, row.buttons, 0), 0, 'and Resume gives way to Play')
assert.equal(retainedIndex(unwatched, unwatched.slice(1), 0), 0, 'Play takes focus when it comes in late')
assert.equal(retainedIndex(unwatched, unwatched.slice(1), 1), 2, 'but not from a button the viewer moved to')
const asked = [{ id: 'seerrRequest' }, ...unwatched.slice(3)]
assert.equal(retainedIndex(asked, asked.slice(1), 0), 0, 'Request takes focus when it comes in late')
assert.equal(retainedIndex([{ id: 'seerrCancel' }, ...asked.slice(1)], asked.slice(1), 0), 0, 'and so does Cancel Request')
assert.equal(retainedIndex(asked, asked.slice(1), 1), 2, 'but not from a button the viewer moved to')
// A cap of three keeps three on screen and folds the rest behind More Actions.
row = actionRow({ ...base, settings: { detailButtonsMaxVisible: 3 } })
assert.deepEqual(ids(row), ['play', 'audio', 'subtitles', 'more'])
assert.equal(row.behind[0].id, 'trailer')
// A person has nothing to play.
const person = { ...base, item: { Id: 'p', Type: 'Person', UserData: {} }, hasMultipleAudio: false, supportsMediaSourceSelection: false, hasTrailer: false, canAddToCollection: false, showsPersonalRating: false, settings: {} }
row = actionRow(person)
assert.equal(ids(row)[0], 'favorite')
// One only Seerr knows keeps Display, with no heart.
assert.deepEqual(ids(actionRow({ ...person, seerrOnly: true })), ['personDisplay'])

// The other styles' options. Stage's cap of five with the track pickers left out keeps Play, three
// circles and More.
row = actionRow({ ...base, settings: {} }, { omitTrackButtons: true, buttonCap: 5, overflowAsMenu: true })
assert.deepEqual(ids(row), ['play', 'trailer', 'watched', 'favorite', 'more'])
assert.deepEqual(row.behind.map((b) => b.id), ['personalRating', 'playlist', 'collection'])
const late = actionRow({ ...base, settings: {}, seerr: { ...idle, showsRequest: true, offersRequest: true } }, { omitTrackButtons: true, buttonCap: 5, overflowAsMenu: true })
assert.equal(late.buttons[1].id, 'seerrRequest')
assert.equal(late.buttons[retainedIndex(late.buttons, row.buttons, 1)].id, 'trailer')
assert.equal(retainedIndex(row.buttons, late.buttons, 2), 1, 'the trailer stays focused when Request goes away')
assert.equal(retainedIndex(row.buttons.slice(0, 2), row.buttons, 4), 1, 'a removed control falls back to the closest slot')
// The viewer's own count lowers a cap but never lifts it.
row = actionRow({ ...base, settings: { detailButtonsMaxVisible: 2 } }, { omitTrackButtons: true, buttonCap: 5 })
assert.deepEqual(ids(row), ['play', 'trailer', 'more'])
row = actionRow({ ...base, settings: { detailButtonsMaxVisible: 9 } }, { omitTrackButtons: true, buttonCap: 5 })
assert.equal(ids(row).length, 5)
// Minimalist's Extras and collection buttons follow Play, ahead of the arrangement.
row = actionRow({ ...base, settings: {} }, { maxVisibleButtons: 5, overflowAsMenu: true, extras: true, collectionItems: 'Movies' })
assert.deepEqual(ids(row), ['play', 'extras', 'collectionItems', 'audio', 'more'])
assert.equal(row.buttons[2].label, 'Movies')
// Stage, Premiere and Frost spell the resume position out on the button.
row = actionRow({ ...base, item: { ...movie, UserData: { PlaybackPositionTicks: 5 } }, resumeTimeText: '1m', settings: {} }, { longLabels: true })
assert.equal(row.buttons[0].label, 'Resume from 1m')
// Another server's copy adds the Server button after Version, named for the open copy's server, and
// the track pickers left out of a style don't take it with them. A Seerr-only title never has it.
row = actionRow({ ...base, hasMultipleVersions: true, serverName: 'Basement', settings: {} })
assert.deepEqual(ids(row).slice(0, 4), ['play', 'version', 'server', 'audio'])
assert.equal(row.buttons[2].label, 'Basement')
row = actionRow({ ...base, serverName: 'Basement', settings: {} }, { omitTrackButtons: true, buttonCap: 5, overflowAsMenu: true })
assert.deepEqual(ids(row).slice(0, 2), ['play', 'server'])
assert.ok(ids(actionRow({ ...base, seerrOnly: true, serverName: 'Basement', settings: {} })).indexOf('server') < 0)

// Classic draws the same catalog, with each picker's setting and the watched and favorite marks,
// the page's trailer rule and no Change Artwork.
const stream = (Type, DisplayTitle) => ({ Type, DisplayTitle })
const sourced = { ...movie, LocalTrailerCount: 0, UserData: { Played: true }, MediaSources: [{ Name: '4K', MediaStreams: [stream('Audio', 'English'), stream('Audio', 'French'), stream('Subtitle', 'Danish')] }] }
const classic = classicActions({ ...base, item: sourced, hasMultipleVersions: true, canChangeArtwork: true, settings: {} }, { version: 0, audio: 1, subtitle: -1 })
assert.deepEqual(ids(classic), ['play', 'version', 'audio', 'subtitles', 'trailer', 'watched', 'favorite', 'personalRating', 'playlist', 'collection'])
assert.deepEqual(classic.buttons.slice(1, 4).map((b) => b.detail), ['4K', 'French', 'Off'])
assert.equal(classic.buttons[5].state, 'watched')
assert.ok(ids(classicActions({ ...base, item: { ...sourced, Type: 'Series' }, settings: {} }, { version: 0, audio: 0, subtitle: 0 })).indexOf('trailer') >= 0)
assert.ok(ids(classicActions({ ...base, hasTrailer: false, item: sourced, settings: {} }, { version: 0, audio: 0, subtitle: 0 })).indexOf('trailer') < 0)

// Silo has no playlists and keeps no favorites for people, so neither is offered there.
const { registerSiloServer } = await import('../../../utils/siloUrls.js')
registerSiloServer('http://silo')
row = actionRow({ ...base, serverUrl: 'http://silo', settings: {} })
assert.ok(ids(row).indexOf('playlist') < 0)
assert.ok(ids(actionRow({ ...base, item: { ...movie, Type: 'Person' }, settings: {} })).indexOf('favorite') >= 0)
assert.ok(ids(actionRow({ ...base, serverUrl: 'http://silo', item: { ...movie, Type: 'Person' }, settings: {} })).indexOf('favorite') < 0)

// Silo keeps favorites on films, shows and episodes, and ratings on films and shows only.
const siloRow = (Type) => ids(actionRow({ ...base, showsPersonalRating: true, serverUrl: 'http://silo', item: { ...movie, Type }, settings: {} }))
for (const Type of ['Movie', 'Series', 'Episode']) assert.ok(siloRow(Type).indexOf('favorite') >= 0, Type)
for (const Type of ['Season', 'BoxSet']) assert.ok(siloRow(Type).indexOf('favorite') < 0, Type)
for (const Type of ['Movie', 'Series']) assert.ok(siloRow(Type).indexOf('personalRating') >= 0, Type)
for (const Type of ['Season', 'Episode', 'BoxSet']) assert.ok(siloRow(Type).indexOf('personalRating') < 0, Type)
assert.ok(ids(actionRow({ ...base, showsPersonalRating: true, item: { ...movie, Type: 'Season' }, settings: {} })).indexOf('personalRating') >= 0)

console.log('actions ok')
