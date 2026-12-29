// What the Kids Mode screens show, with blocked ratings left out. The picks come from a server admin
// through the plugin (kidsModeShowIds and the others), and none means everything the account can see.
import { api } from './jellyfinApi.js'
import * as gamesApi from './gamesApi.js'
import * as settings from '../state/settings.js'
import { withoutBlockedItems } from './parentalControls.js'
import { gameHeadline } from '../utils/gameArt.js'
import { mostPlayedFirst, mostWatchedFirst } from '../utils/kidsMode.js'

// The ids go in the URL, and a few hundred of them run past the longest request line a server takes.
const IDS_PER_REQUEST = 100

const nameKey = (it) => String(it.SortName || it.Name || '').toLowerCase()
const byName = (a, b) => (nameKey(a) < nameKey(b) ? -1 : nameKey(a) > nameKey(b) ? 1 : 0)

const readPicked = async (ids, type, query) => {
  const batches = []
  for (let i = 0; i < ids.length; i += IDS_PER_REQUEST) batches.push(ids.slice(i, i + IDS_PER_REQUEST))
  if (!batches.length) batches.push(null)
  const pages = await Promise.all(
    batches.map((batch) =>
      api.getItems({ IncludeItemTypes: type, Recursive: true, ImageTypeLimit: 1, EnableTotalRecordCount: false, ...query, ...(batch ? { Ids: batch.join(',') } : null) }),
    ),
  )
  return withoutBlockedItems([].concat(...pages.map((p) => (p && p.Items) || [])))
}

// With nothing picked, anything past 500 titles is left out.
const readWall = (ids, type) => readPicked(ids, type, { SortBy: 'SortName', SortOrder: 'Ascending', Limit: 500, Fields: 'SortName' }).then((items) => items.sort(byName))

// My Shows, the most watched first.
export const loadKidsShows = async (ids) => {
  const shows = await readWall(ids, 'Series')
  if (shows.length < 2) return shows
  const played = await api
    .getItems({ IncludeItemTypes: 'Episode', Recursive: true, Filters: 'IsPlayed', SortBy: 'DatePlayed', SortOrder: 'Descending', Limit: 300, EnableTotalRecordCount: false })
    .catch(() => null)
  return played ? mostWatchedFirst(shows, played.Items || []) : shows
}

// My Movies, the most played first.
export const loadKidsMovies = async (ids) => mostPlayedFirst(await readWall(ids, 'Movie'))

// The two newest movies the child can see, for Kids Home.
export const loadNewKidsMovies = async (ids) => {
  const movies = await readPicked(ids, 'Movie', { SortBy: 'DateCreated', SortOrder: 'Descending', Limit: 24, Fields: 'DateCreated' })
  return movies.sort((a, b) => String(b.DateCreated || '').localeCompare(String(a.DateCreated || ''))).slice(0, 2)
}

// What Kids Home's big card plays: of everything part way through and each show's next episode, the
// one played last. A next episode carries the date its show was last played.
export const loadKeepWatching = async () => {
  const [resume, next] = await Promise.all([api.getResumeItems(12).catch(() => null), api.getNextUp(12, null, 0, null, settings.get('enableRewatchingNextUp')).catch(() => null)])
  const seen = {}
  const all = withoutBlockedItems(
    [].concat((resume && resume.Items) || [], (next && next.Items) || []).filter((it) => !seen[it.Id] && (seen[it.Id] = true)),
  )
  const played = (it) => (it.UserData && it.UserData.LastPlayedDate) || ''
  return all.reduce((a, b) => (!a || played(b) > played(a) ? b : a), null)
}

// My Games: the picked games, or every game in the game libraries the account can open, by title.
// Each comes as { Name, id, lib, game }.
export const loadKidsGames = async (ids) => {
  const libraries = await gamesApi.getLibraries().catch(() => [])
  const perLibrary = await Promise.all(
    (libraries || []).map((lib) =>
      gamesApi
        .getGames(lib.id)
        .then((games) => (games || []).filter((g) => !ids.length || ids.indexOf(g.id) >= 0).map((g) => ({ Name: gameHeadline(g.title, g.fileName), id: g.id, lib: lib.id, game: g })))
        .catch(() => []),
    ),
  )
  return [].concat(...perLibrary).sort(byName)
}

// Whether My Games shows: only when the account can reach a game library.
export const kidsHaveGames = () =>
  gamesApi.getLibraries().then(
    (libraries) => Array.isArray(libraries) && libraries.length > 0,
    () => false,
  )
