// node src/ui/components/modals/itemMenuActions.check.mjs
import assert from 'node:assert/strict'

const { itemMenuActions, mayManageCollections } = await import('./itemMenuActions.js')

const hides = (item, opts) => itemMenuActions(item, opts).some((a) => a.id === 'hideContinueWatching')
const rewatch = { Id: 'e1', Type: 'Episode', SeriesId: 's1', UserData: { Played: true, PlaybackPositionTicks: 5 } }
const inProgress = { ...rewatch, UserData: { Played: false, PlaybackPositionTicks: 5 } }

// A first watch in progress can be hidden on every server.
assert.equal(hides(inProgress, { isJellyfin: true }), true)
assert.equal(hides(inProgress, { isJellyfin: false }), true)

// A rewatch (Played with a position) can be hidden on every server. Where the server can't take it
// off resume and keep it watched, the hide on the device is all it gets.
assert.equal(hides(rewatch, { isSilo: true, isJellyfin: false }), true)
assert.equal(hides(rewatch, { isJellyfin: false }), true)
assert.equal(hides({ ...rewatch, Type: 'Audio' }, { isSilo: true, isJellyfin: false }), true)
assert.equal(hides(rewatch, { isJellyfin: true }), true)
assert.equal(hides({ ...rewatch, Type: 'Audio' }, { isJellyfin: false }), true)

// No position, nothing to hide.
assert.equal(hides({ ...rewatch, UserData: { Played: true } }, { isSilo: true, isJellyfin: false }), false)

// Restart only with a position. A rewatch can be marked watched and unwatched, a finished one
// only unwatched, a fresh one only watched.
const ids = (item, opts) => itemMenuActions(item, opts).map((a) => a.id)
const has = (item, id, opts) => ids(item, opts).indexOf(id) >= 0
assert.equal(has(rewatch, 'restart'), true)
assert.equal(has(rewatch, 'restart', { isContinueWatchingOrNextUp: true, playImmediately: true }), true)
assert.equal(has({ ...rewatch, UserData: { Played: true } }, 'restart'), false)
assert.equal(has(rewatch, 'markWatched'), true)
assert.equal(has(rewatch, 'markUnwatched'), true)
assert.equal(has({ ...rewatch, UserData: { Played: true } }, 'markWatched'), false)
assert.equal(has({ ...rewatch, UserData: { Played: true } }, 'markUnwatched'), true)
assert.equal(has(inProgress, 'markWatched'), true)
assert.equal(has(inProgress, 'markUnwatched'), false)
assert.deepEqual(ids(rewatch).slice(0, 4), ['play', 'restart', 'markWatched', 'markUnwatched'])

// An episode offers its season before its show, each only when the episode has its id.
const goTo = (item, opts) => ids(item, opts).filter((id) => id === 'goToSeason' || id === 'goToSeries')
assert.deepEqual(goTo({ ...rewatch, SeasonId: 'n1' }), ['goToSeason', 'goToSeries'])
assert.deepEqual(goTo(rewatch), ['goToSeries'])
assert.deepEqual(goTo({ ...rewatch, SeriesId: null, SeasonId: 'n1' }), ['goToSeason'])
// The page on screen isn't offered again.
assert.deepEqual(goTo({ ...rewatch, SeasonId: 'n1' }, { onScreen: '/details/n1' }), ['goToSeries'])
assert.deepEqual(goTo({ ...rewatch, SeasonId: 'n1' }, { onScreen: '/details/s1' }), ['goToSeason'])

// A server with no playlists, or no favorites for the item, drops the entry.
assert.equal(has(rewatch, 'addToPlaylist'), true)
assert.equal(has(rewatch, 'addToPlaylist', { hasPlaylists: false }), false)
assert.equal(has(rewatch, 'favorite'), true)
assert.equal(has(rewatch, 'favorite', { canFavorite: false }), false)

// Jellyfin and Plex ask for the collection permission, and only on the signed-in server.
assert.equal(mayManageCollections('jellyfin', true, { Policy: {} }), false)
assert.equal(mayManageCollections('plex', true, null), false)
assert.equal(mayManageCollections('jellyfin', true, { Policy: { EnableCollectionManagement: true } }), true)
assert.equal(mayManageCollections('jellyfin', true, { Policy: { IsAdministrator: true } }), true)
assert.equal(mayManageCollections('jellyfin', false, { Policy: {} }), true)
assert.equal(mayManageCollections('emby', true, { Policy: {} }), true)

console.log('itemMenuActions ok')
