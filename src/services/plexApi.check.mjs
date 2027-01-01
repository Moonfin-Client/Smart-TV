// Plex keeps no app settings for the user, so the hidden libraries and the library order are kept on the device, per
// server and user, and the library lists follow them.   node --conditions=browser src/services/plexApi.check.mjs
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

// The device storage is a plain object here, and a save can be refused the way a full TV storage refuses it.
const stored = {}
let refuseSaves = false
globalThis.plexCheckStorage = {
  initStorage: async () => true,
  getFromStorage: async (key) => stored[key] ?? null,
  saveToStorage: async (key, value) => (refuseSaves ? false : ((stored[key] = value), true)),
  removeFromStorage: async (key) => delete stored[key],
  clearAllStorage: async () => true,
}
registerHooks({
  resolve(spec, ctx, next) {
    if (spec.startsWith('.') && !/\.m?js$/.test(spec)) spec += '.js'
    return next(spec, ctx)
  },
  load(url, ctx, next) {
    if (url.endsWith('/src/services/storage.js')) {
      return {
        format: 'module',
        shortCircuit: true,
        source: 'export const {initStorage, getFromStorage, saveToStorage, removeFromStorage, clearAllStorage} = globalThis.plexCheckStorage',
      }
    }
    return next(url, ctx)
  },
})

const answers = {
  '/': { machineIdentifier: 'machine-1' },
  '/identity': { machineIdentifier: 'machine-1' },
  '/library/sections': {
    Directory: [
      { key: '1', type: 'movie', title: 'Movies' },
      { key: '2', type: 'show', title: 'TV Shows' },
      { key: '3', type: 'movie', title: 'Docs' },
    ],
  },
}
const asked = []
const requests = []
globalThis.fetch = async (url, init = {}) => {
  const { pathname, searchParams } = new URL(url)
  asked.push(pathname)
  requests.push({ method: (init.method || 'GET').toUpperCase(), pathname, title: searchParams.get('title') })
  const answer = answers[pathname]
  const body = { MediaContainer: (typeof answer === 'function' ? answer(searchParams) : answer) || {} }
  return new Response(JSON.stringify(body), { status: 200 })
}

const { createPlexApi } = await import('./plexApi.js')
const device = { appName: 'Moonfin', appVersion: '1', deviceName: 'TV', deviceId: 'dev-1' }
const apiFor = (userId) =>
  createPlexApi({ getBaseUrl: () => 'http://plex:32400', getToken: () => `tok-${userId}`, getUserId: () => userId, getDeviceInfo: () => device })
const names = (result) => result.Items.map((view) => view.Name)

const plex = apiFor('user-1')
assert.deepEqual((await plex.getUserConfiguration()).Configuration, {}, 'nothing kept yet')
assert.deepEqual(names(await plex.getLibraries()), ['Movies', 'TV Shows', 'Docs', 'Playlists', 'Live TV'], "Plex's own order to start")

const config = { MyMediaExcludes: ['section-3'], OrderedViews: ['section-2', 'section-3'] }
await plex.updateUserConfiguration(config)
assert.deepEqual(Object.keys(stored), ['plexUserConfiguration_machine-1_user-1'])
assert.deepEqual((await plex.getUserConfiguration()).Configuration, config)
assert.deepEqual(names(await plex.getLibraries()), ['TV Shows', 'Movies', 'Playlists', 'Live TV'], 'hidden left out, saved order, Live TV last')
assert.deepEqual(names(await plex.getAllLibraries()), ['TV Shows', 'Docs', 'Movies'], 'every library, in the saved order')

// The app opening again reads what was kept.
assert.deepEqual(names(await apiFor('user-1').getLibraries()), ['TV Shows', 'Movies', 'Playlists', 'Live TV'])
// Another user on the same server keeps their own.
assert.deepEqual(names(await apiFor('user-2').getLibraries()), ['Movies', 'TV Shows', 'Docs', 'Playlists', 'Live TV'])

// Switching to another account while the first one's read is still pending gives the new account its own.
let signedIn = 'user-1'
const switching = createPlexApi({ getBaseUrl: () => 'http://plex:32400', getToken: () => `tok-${signedIn}`, getUserId: () => signedIn, getDeviceInfo: () => device })
const firstRead = switching.getUserConfiguration()
signedIn = 'user-2'
const secondRead = switching.getUserConfiguration()
assert.equal((await firstRead).Id, 'user-1')
assert.deepEqual((await firstRead).Configuration, config)
assert.equal((await secondRead).Id, 'user-2')
assert.deepEqual((await secondRead).Configuration, {}, "the second account doesn't get the first one's settings")

// Playlists are a library of their own, browsed from /playlists, and anything else asked of it comes back empty.
answers['/playlists'] = { Metadata: [{ ratingKey: '50', type: 'playlist', title: 'Road Trip', playlistType: 'audio' }], totalSize: 1 }
assert.equal((await plex.getItem('plex-playlists')).CollectionType, 'playlists')
asked.length = 0
assert.deepEqual(names(await plex.getItems({ ParentId: 'plex-playlists', IncludeItemTypes: 'Playlist' })), ['Road Trip'])
assert.deepEqual(names(await plex.getItems({ ParentId: 'plex-playlists' })), ['Road Trip'])
assert.deepEqual(names(await plex.getItems({ ParentId: 'plex-playlists', IncludeItemTypes: 'Movie' })), [])
assert.deepEqual(asked, ['/playlists', '/playlists'], 'never reads /library/metadata/plex-playlists')

// Folder View lists one level of a library's folders on disk, subfolders ahead of files. Types and paging apply on
// the device, and a later page of the same folder reuses its first read.
const DIRS = 'Folder,CollectionFolder,UserView,PhotoAlbum'
const listing = {
  Metadata: [
    { key: '/library/sections/2/folder?parent=571', title: 'Air' },
    { key: '/library/sections/2/folder?parent=572', title: 'Bay' },
    { ratingKey: '1715', type: 'movie', title: 'Cove' },
    { ratingKey: '1716', type: 'movie', title: 'Dune' },
  ],
}
answers['/library/sections/2/folder'] = (query) =>
  query.get('parent') === '571' ? { Metadata: [{ key: '/library/sections/2/folder?parent=590', title: 'Season 1' }] } : listing
asked.length = 0
const all = await plex.getItems({ ParentId: 'section-2', Recursive: false })
assert.equal(all.TotalRecordCount, 4)
assert.deepEqual(all.Items[0], { Id: 'folder-2-571', Name: 'Air', Type: 'Folder', IsFolder: true, ParentId: 'section-2', ImageTags: {} })
assert.deepEqual((await plex.getItems({ ParentId: 'section-2', Recursive: false, IncludeItemTypes: DIRS })).Items.map((i) => i.Id), ['folder-2-571', 'folder-2-572'])
const files = await plex.getItems({ ParentId: 'section-2', Recursive: false, ExcludeItemTypes: DIRS, StartIndex: 1, Limit: 1 })
assert.equal(files.TotalRecordCount, 2)
assert.equal(files.StartIndex, 1)
assert.deepEqual(names(files), ['Dune'])
assert.deepEqual(asked, ['/library/sections/2/folder', '/library/sections/2/folder'], 'the later page reused the read')
// Inside a folder, the list is its own level. A folder's name is only known from its parent's list, so getItem answers from those.
const inside = await plex.getItems({ ParentId: 'folder-2-571', SortBy: 'SortName' })
assert.deepEqual(inside.Items.map((i) => [i.Id, i.ParentId]), [['folder-2-590', 'folder-2-571']])
asked.length = 0
assert.equal((await plex.getItem('folder-2-590')).Name, 'Season 1')
assert.equal((await plex.getItem('folder-2-571')).ParentId, 'section-2')
const unlisted = await plex.getItem('folder-4-33806')
assert.deepEqual([unlisted.Type, unlisted.ParentId], ['Folder', 'section-4'], 'a folder not listed yet leads back to its library')
// Plex ignores filters on this route, so a filtered folder answers with nothing.
assert.deepEqual((await plex.getItems({ ParentId: 'section-2', Recursive: false, Filters: 'IsUnplayed' })).Items, [])
assert.deepEqual((await plex.getItems({ ParentId: 'folder-2-571', Genres: 'Drama' })).Items, [])
assert.deepEqual(asked, [], 'no folder is read by its id')
await plex.getItems({ ParentId: 'section-2' })
assert.deepEqual(asked, ['/library/sections/2/all'], 'a library browsed whole keeps its flat list')

// The player looks a live channel up by its id before it tunes, which has to answer from the tuner's lineup or the free one.
answers['/livetv/dvrs'] = { Dvr: [{ key: '2', epgIdentifier: 'tv.plex.providers.epg.xmltv:2' }] }
answers['/tv.plex.providers.epg.xmltv:2/lineups/dvr/channels'] = { Channel: [{ id: '1', vcn: '4.1', title: 'News' }, { id: '7-b', vcn: '7', title: 'Films' }] }
answers['/lineups/plex/channels'] = { Channel: [{ id: '5e20-ab', title: 'Free Films' }] }
asked.length = 0
const tuned = await plex.getItem('channel-2-7-b')
assert.deepEqual([tuned.Id, tuned.Type, tuned.Name, tuned.ChannelNumber], ['channel-2-7-b', 'TvChannel', 'Films', '7'])
assert.equal((await plex.getItem('channel-2-1')).Name, 'News')
assert.deepEqual(asked, ['/livetv/dvrs', '/tv.plex.providers.epg.xmltv:2/lineups/dvr/channels'], 'the next channel reuses the lineup')
assert.equal((await plex.getItem('channel-plex-5e20-ab')).Name, 'Free Films')
await assert.rejects(plex.getItem('channel-2-99'), (e) => e.status === 404)

refuseSaves = true
await assert.rejects(plex.updateUserConfiguration({ MyMediaExcludes: [] }), 'a refused save is reported, not taken as kept')
assert.deepEqual((await plex.getUserConfiguration()).Configuration, config)
refuseSaves = false

// Playlist rename and delete hit /playlists/{id} directly without a metadata round trip.
asked.length = 0
requests.length = 0
await plex.renamePlaylist('pl-42', 'Weekend Mix')
await plex.deletePlaylist('pl-42')
assert.deepEqual(requests, [
  { method: 'PUT', pathname: '/playlists/pl-42', title: 'Weekend Mix' },
  { method: 'DELETE', pathname: '/playlists/pl-42', title: null },
])
console.log('plexApi ok')
