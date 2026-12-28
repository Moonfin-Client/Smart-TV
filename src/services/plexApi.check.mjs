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
globalThis.fetch = async (url) => {
  const { pathname, searchParams } = new URL(url)
  asked.push(pathname)
  const answer = answers[pathname]
  if (typeof answer === 'number') return new Response('', { status: answer })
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

// Plex lists a smart collection's items only under /library/collections, and no collection has leaves. A list pages the
// way Plex does, with a totalSize only when a page was asked for.
const paged = (metadata) => (query) => {
  if (!query.has('X-Plex-Container-Size')) return { size: metadata.length, Metadata: metadata }
  const start = Number(query.get('X-Plex-Container-Start'))
  const Metadata = metadata.slice(start, start + Number(query.get('X-Plex-Container-Size')))
  return { size: Metadata.length, totalSize: metadata.length, Metadata }
}
const entry = (type, ratingKey, title) => ({ ratingKey, type, title })
const nothing = paged([])
const itemRoutes = (id, children, leaves, members) => {
  answers[`/library/metadata/${id}/children`] = children
  answers[`/library/metadata/${id}/allLeaves`] = leaves
  answers[`/library/collections/${id}/children`] = members
}
const askedFor = async (query) => {
  asked.length = 0
  return plex.getItems(query)
}
const films = paged([entry('movie', '1', 'Alien'), entry('movie', '2', 'Brazil'), entry('movie', '3', 'Contact')])
itemRoutes('70', nothing, nothing, films)
const smart = await askedFor({ ParentId: '70', Limit: 2 })
assert.deepEqual([names(smart), smart.TotalRecordCount], [['Alien', 'Brazil'], 3], 'a smart collection lists its members')
assert.deepEqual(asked, ['/library/metadata/70/children', '/library/collections/70/children'])
assert.deepEqual(names(await askedFor({ ParentId: '70', StartIndex: 2, Limit: 2 })), ['Contact'])
assert.deepEqual(asked, ['/library/collections/70/children'], 'and is asked for as a collection from then on')
await apiFor('user-2').getItems({ ParentId: '70' })
assert.equal(asked[1], '/library/metadata/70/children', 'each account finds its own collections')

itemRoutes('69', nothing, nothing, films)
asked.length = 0
const switched = switching.getItems({ ParentId: '69' })
signedIn = 'user-1'
await switched
assert.deepEqual(asked, ['/library/metadata/69/children'], "a switch during the read doesn't send the id to the next server")

itemRoutes('71', films, nothing, films)
assert.deepEqual(names(await askedFor({ ParentId: '71' })), ['Alien', 'Brazil', 'Contact'])
assert.deepEqual(asked, ['/library/metadata/71/children'], 'a regular collection takes one request')
assert.deepEqual(names(await askedFor({ ParentId: '71', IncludeItemTypes: 'Episode,Movie', Recursive: true })), ['Alien', 'Brazil', 'Contact'])
assert.deepEqual(asked, ['/library/metadata/71/allLeaves', '/library/collections/71/children'])
await askedFor({ ParentId: '71', SortBy: 'SortName' })
assert.deepEqual(asked, ['/library/metadata/71/children'], 'its own list still goes where Plex sorts it')

const episodes = paged([entry('episode', '11', 'Pilot'), entry('episode', '12', 'Finale')])
itemRoutes('72', paged([entry('season', '13', 'Season 1')]), episodes, 404)
assert.deepEqual(names(await askedFor({ ParentId: '72' })), ['Season 1'])
assert.deepEqual(asked, ['/library/metadata/72/children'], 'a show takes one request')
assert.deepEqual(names(await askedFor({ ParentId: '72', IncludeItemTypes: 'Episode', Recursive: true })), ['Pilot', 'Finale'])
assert.deepEqual(asked, ['/library/metadata/72/allLeaves'])
const past = await askedFor({ ParentId: '72', StartIndex: 5, Limit: 2 })
assert.deepEqual([past.Items, past.TotalRecordCount, asked], [[], 1, ['/library/metadata/72/children']], 'a page past the end is just empty')

itemRoutes('73', nothing, nothing, 404)
const bare = await askedFor({ ParentId: '73', Limit: 2 })
assert.deepEqual([bare.Items, bare.TotalRecordCount], [[], 0], 'an empty item that is no collection stays empty')
assert.deepEqual(asked, ['/library/metadata/73/children', '/library/collections/73/children'])
itemRoutes('74', nothing, nothing, 500)
await assert.rejects(askedFor({ ParentId: '74' }), { status: 500 }, 'any other failure is reported')
// A collection deleted since is reported as missing each time.
itemRoutes('78', nothing, nothing, films)
await plex.getItems({ ParentId: '78' })
itemRoutes('78', 404, 404, 404)
await assert.rejects(askedFor({ ParentId: '78' }), { status: 404 })
assert.deepEqual(asked, ['/library/collections/78/children'])
await assert.rejects(askedFor({ ParentId: '78' }), { status: 404 })
assert.deepEqual(asked, ['/library/collections/78/children'])
// The collection's list ignores filters, so a filter that leaves nothing isn't answered with every member.
assert.deepEqual((await askedFor({ ParentId: '70', Years: '1950' })).Items, [])
assert.deepEqual(asked, ['/library/metadata/70/children'])

// Unplayed is told from the items themselves, so it works on a collection as long as it's the only filter.
itemRoutes('79', nothing, nothing, paged([
  { ...entry('movie', '1', 'Alien'), viewCount: 1 }, entry('movie', '2', 'Brazil'), { ...entry('show', '5', 'Lost'), leafCount: 2, viewedLeafCount: 2 },
  entry('movie', '3', 'Contact'), entry('movie', '4', 'Dune'),
]))
const unplayed = { ParentId: '79', Filters: 'IsUnplayed', StartIndex: 1, Limit: 1 }
for (const paths of [['/library/metadata/79/children', '/library/collections/79/children'], ['/library/collections/79/children']]) {
  if (paths.length === 1) await plex.getItems({ ParentId: '79' })
  const unseen = await askedFor(unplayed)
  assert.deepEqual([names(unseen), unseen.TotalRecordCount, unseen.StartIndex], [['Contact'], 3, 1], 'played items are left out before paging')
  assert.deepEqual(asked, paths)
}
assert.deepEqual((await askedFor({ ...unplayed, Years: '1950' })).Items, [])
// A regular collection with everything watched leaves nothing unplayed, and its own list still goes where Plex sorts it.
const seen = paged([{ ...entry('movie', '1', 'Alien'), viewCount: 1 }])
itemRoutes('84', (query) => (query.get('unwatched') === '1' ? nothing(query) : seen(query)), nothing, seen)
assert.deepEqual((await askedFor({ ParentId: '84', Filters: 'IsUnplayed' })).Items, [])
await askedFor({ ParentId: '84', SortBy: 'SortName' })
assert.deepEqual(asked, ['/library/metadata/84/children'])
assert.deepEqual((await askedFor({ ...unplayed, Filters: 'IsPlayed' })).Items, [])
assert.deepEqual(asked, ['/library/metadata/79/children'], 'any other filter stays with the item')

// Asked for episodes or tracks, a collection gives its own members of the types, and pages count those.
itemRoutes('80', nothing, nothing, paged([entry('movie', '1', 'Alien'), entry('show', '72', 'Lost'), entry('episode', '14', 'Special'), entry('movie', '2', 'Brazil')]))
const mixed = await askedFor({ ParentId: '80', IncludeItemTypes: 'Episode,Movie', Recursive: true, StartIndex: 1, Limit: 1 })
assert.deepEqual([names(mixed), mixed.TotalRecordCount, mixed.StartIndex], [['Special'], 3, 1])
assert.deepEqual(asked, ['/library/metadata/80/allLeaves', '/library/collections/80/children'], 'its shows are not opened')
itemRoutes('83', nothing, nothing, episodes)
const some = await askedFor({ ParentId: '83', IncludeItemTypes: 'Episode', Recursive: true, StartIndex: 1, Limit: 1 })
assert.deepEqual([names(some), some.TotalRecordCount, some.StartIndex], [['Finale'], 2, 1])
itemRoutes('81', nothing, nothing, paged([entry('show', '72', 'Lost'), entry('show', '82', 'Heroes')]))
const noEpisodes = await askedFor({ ParentId: '81', IncludeItemTypes: 'Episode', Recursive: true, Limit: 1 })
assert.deepEqual([noEpisodes.Items, noEpisodes.TotalRecordCount], [[], 0], "the shows aren't counted as episodes")

refuseSaves = true
await assert.rejects(plex.updateUserConfiguration({ MyMediaExcludes: [] }), 'a refused save is reported, not taken as kept')
assert.deepEqual((await plex.getUserConfiguration()).Configuration, config)
console.log('plexApi ok')
