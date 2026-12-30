// The media bar's slides.
// shortcut: one server only (no merged libraries). Add the merged reads when Home merges servers.
import { api, getServerUrl, getApiKey, getUserId } from '../../../services/jellyfinApi.js'
import { isPlexServer } from '../../../utils/plexUrls.js'
import { isSiloServer } from '../../../utils/siloUrls.js'
import * as seerrApi from '../../../services/seerrApi.js'
import { fetchTmdbDetails } from '../../../services/externalRowsApi.js'
import { tmdbDetailFields } from '../../../utils/tmdbDetails.js'
import { retainPermitted } from '../../../services/libraryScope.js'
import { bareId } from '../../../utils/libraryScopeRules.js'
import { getActiveParentalFilter, getBlockedRatings } from '../../../services/parentalControls.js'
import { IMDB_PRESETS, fetchCustomHomeRow, fetchExternalPresetRow } from '../../../utils/externalHomeRows.js'
import { withoutBlockedOrUnrated } from '../../../utils/parentalFilter.js'
import { isKidsMode } from '../../../utils/kidsMode.js'
import { DATED_SOURCES, newMovieOf, recentEpisodes } from '../../../utils/mediaBarNewRelease.js'
import { isWatchedForRecentRow } from '../../../utils/latestMediaRowNormalizer.js'
import { parseServerDate } from '../../../utils/serverDate.js'
import mapBounded from '../../../utils/mapBounded.js'
import { shuffled as shuffle } from '../../../utils/shuffled.js'
import { activeSyncProfile } from '../../../state/settingsSync.js'
import * as settings from '../../../state/settings.js'
import { resolveOverlayColor } from '../../../theme/overlayColors.js'
import { mediaBarTree } from '../../../state/themeTrees.js'

const POOL_SIZE = 40
const FIELDS = 'PrimaryImageAspectRatio,Overview,Genres,ProviderIds,RemoteTrailers,OfficialRating,ChildCount,Taglines,DateCreated,DateLastMediaAdded,PremiereDate'
const INCLUDE_TYPES = { movies: 'Movie', tv: 'Series' }

// The Media Bar Overlay Opacity setting as a fraction, 50% when it isn't set or isn't a number.
export const overlayOpacity = (saved) => {
  const opacity = Number(saved == null ? 50 : saved)
  return (isFinite(opacity) ? opacity : 50) / 100
}

// The info box takes the overlay color at three quarters of its opacity.
export const panelColor = (s) => {
  const hex = resolveOverlayColor(s.mediaBarOverlayColor)
  const a = Math.round(overlayOpacity(s.mediaBarOverlayOpacity) * 0.75 * 255)
  return hex + (a < 16 ? '0' : '') + a.toString(16)
}

// Kids Mode has no media bar, so Home leads with the My Shows, My Movies and My Games buttons.
export const barEnabled = () => settings.get('featuredBarStyle') !== 'off' && !isKidsMode(settings.all())

// The settings and blocked ratings that decide what the bar holds or how it draws. Home reloads the bar when one changes.
export const featuredKey = () => {
  const s = settings.all()
  return JSON.stringify([
    s.featuredBarStyle, s.useMoonfinPlugin === true, s.mediaBarSourceType || 'random', s.mediaBarSortOrder || 'default',
    s.featuredContentType, s.featuredItemCount,
    s.mediaBarNewReleaseDays, s.mediaBarNewMovieDays, s.recentlyReleasedSeriesType, s.hideWatchedInRecentRows === true,
    s.mediaBarLibraryIds || [], s.mediaBarCollectionIds || [], s.excludedGenres || [], s.mediaBarExternalLists || [],
    isKidsMode(s), s.syncProfile, s.hideHomeMediaDescription, s.mediaBarOverlayColor, s.mediaBarOverlayOpacity,
    s.mediaBarFollowedFirst === true, mediaBarTree(s), getBlockedRatings(),
  ])
}

const itemsOf = (res) => (Array.isArray(res) ? res : (res && res.Items) || [])

const matchesContentType = (item, contentType) => !INCLUDE_TYPES[contentType] || (item && item.Type === INCLUDE_TYPES[contentType])

// A series the user started or marked as a favorite. Started needs both counts, or a missing one
// would read as every episode watched.
export const isFollowedSeries = (item) => {
  const data = item && item.Type === 'Series' && item.UserData
  if (!data) return false
  const total = item.RecursiveItemCount
  const unplayed = data.UnplayedItemCount
  return data.IsFavorite === true || data.Played === true || data.LastPlayedDate != null ||
    (typeof total === 'number' && typeof unplayed === 'number' && unplayed < total)
}

export const followedFirst = (items, on) => (on ? items.filter(isFollowedSeries).concat(items.filter((item) => !isFollowedSeries(item))) : items)

// Recently Added with each episode or season swapped for its series, in the server's order. Only
// movies and series stay, or music albums would get through.
export const swapInSeries = (items, series, contentType) => {
  const byId = {}
  series.forEach((item) => (byId[item.Id] = item))
  const seen = {}
  const out = []
  items.forEach((item) => {
    const entry = item.Type === 'Series' ? byId[item.Id] : item.Type === 'Season' || item.Type === 'Episode' ? byId[item.SeriesId] : item
    if (!entry || seen[entry.Id] || (entry.Type !== 'Movie' && entry.Type !== 'Series') || !matchesContentType(entry, contentType)) return
    seen[entry.Id] = true
    out.push(entry)
  })
  return out
}

// An item with no genres is kept, since there is nothing to match it against.
const withoutExcludedGenres = (items, excludedGenres) => {
  const excluded = (Array.isArray(excludedGenres) ? excludedGenres : []).map((g) => String(g).trim().toLowerCase()).filter(Boolean)
  if (!excluded.length) return items
  return items.filter((item) => {
    const names = (item.Genres || []).concat((item.GenreItems || []).map((g) => g && g.Name).filter(Boolean)).map((n) => String(n).trim().toLowerCase())
    return !names.some((n) => excluded.indexOf(n) >= 0)
  })
}

const latestChildDates = (children, fields) => {
  const latest = new Map()
  children.forEach((child) => {
    const id = child.Type === 'Series' ? child.Id : child.SeriesId
    if (!id) return
    fields.forEach((field) => {
      const date = parseServerDate(child[field])
      if (date && !(latest.get(id) >= date)) latest.set(id, date)
    })
  })
  return latest
}

const dateAddedOf = (item) => {
  const effective = parseServerDate(item._effectiveDateCreated)
  const lastAdded = parseServerDate(item.DateLastMediaAdded)
  return (effective && !(lastAdded >= effective) ? effective : lastAdded) || parseServerDate(item.DateCreated)
}

const releaseDateOf = (item) => {
  const date = parseServerDate(item._effectivePremiereDate) || parseServerDate(item.PremiereDate)
  const year = Number(item.ProductionYear)
  return date || (year > 0 ? new Date(Date.UTC(year, 0, 1)) : null)
}

// Titles without the date go last either way.
const compareNullableDates = (a, b, descending) => {
  if (!a || !b) return (a ? -1 : 0) + (b ? 1 : 0)
  return descending ? b - a : a - b
}

// Each sort's date, the date that breaks its ties, and whether it runs newest first.
const DATE_SORTS = {
  dateAddedDesc: [dateAddedOf, releaseDateOf, true],
  dateAddedAsc: [dateAddedOf, releaseDateOf, false],
  releaseDateDesc: [releaseDateOf, dateAddedOf, true],
  releaseDateAsc: [releaseDateOf, dateAddedOf, false],
}

// Puts the slides the source picked in the Sort Order setting's order. Source Default keeps them as they are.
export const sortFeaturedItems = (items, sortOrder) => {
  if (sortOrder === 'random') return shuffle(items)
  const sort = DATE_SORTS[sortOrder]
  if (!sort) return items
  const [by, then, descending] = sort
  const name = (item) => String(item.Name || '').toLowerCase()
  const compare = (date, a, b) => compareNullableDates(date(a), date(b), descending)
  return [...items].sort((a, b) => compare(by, a, b) || compare(then, a, b) || name(a).localeCompare(name(b)))
}

// Reads the picked libraries or collections six at a time in a shuffled order, and skips the ones
// still waiting once there are twice as many usable titles as the bar shows.
const readFeaturedSources = async (sourceIds, fetchSource, isUsable, count) => {
  const items = []
  const seen = {}
  let usable = 0
  await mapBounded(shuffle(sourceIds), 6, async (sourceId) => {
    if (usable >= count * 2) return
    const result = await fetchSource(sourceId).catch(() => null)
    itemsOf(result).forEach((item) => {
      if (seen[item.Id]) return
      seen[item.Id] = true
      items.push(item)
      if (isUsable(item)) usable++
    })
  })
  return items
}

// Reads every picked source and takes their usable titles in turn, each source's newest first. A title
// two sources share goes to the one whose turn comes first, however fast each answered.
export const readDatedSources = async (sourceIds, fetchSource, isUsable) => {
  const batches = sourceIds.map(() => [])
  await mapBounded(sourceIds.map((id, i) => [id, i]), 6, async ([id, i]) => {
    batches[i] = itemsOf(await fetchSource(id).catch(() => null)).filter(isUsable)
  })
  const seen = new Set()
  const out = []
  const next = batches.map(() => 0)
  let added = true
  while (added) {
    added = false
    batches.forEach((batch, i) => {
      while (next[i] < batch.length && seen.has(batch[next[i]].Id)) next[i]++
      if (next[i] >= batch.length) return
      const item = batch[next[i]++]
      seen.add(item.Id)
      out.push(item)
      added = true
    })
  }
  return out
}

// The plugin's media bar cards leave out the provider ids, season count and dates, so one call fills them in.
const withBarFields = async (items) => {
  const res = await api.getItems({
    Ids: items.map((item) => item.Id).join(','),
    Fields: 'ProviderIds,ChildCount,DateCreated,DateLastMediaAdded,PremiereDate',
    EnableImages: false,
  }).catch(() => null)
  const byId = {}
  itemsOf(res).forEach((item) => (byId[item.Id] = item))
  return items.map((item) => {
    const { ProviderIds, ChildCount, DateCreated, DateLastMediaAdded, PremiereDate } = byId[item.Id] || {}
    return { ProviderIds, ChildCount, DateCreated, DateLastMediaAdded, PremiereDate, ...item }
  })
}

const seriesIdsOf = (children) => {
  const ids = []
  children.forEach((child) => {
    const id = child.Type === 'Series' ? child.Id : child.SeriesId
    if (id && ids.indexOf(id) < 0) ids.push(id)
  })
  return ids.slice(0, POOL_SIZE)
}

// A null parentId reads every library. New Releases asks for episodes, since a series' own date is its first season's.
const readDatedSource = async (sourceType, parentId, { contentType, days, movieDays, seriesType, count, hideWatched, fields }) => {
  const unwatched = (items) => (hideWatched ? items.filter((item) => !isWatchedForRecentRow(item)) : items)
  const now = new Date()
  const released = async (types, limit, opts = {}) =>
    itemsOf(
      await api.getItems({
        ParentId: parentId,
        IncludeItemTypes: types,
        Recursive: true,
        SortBy: 'PremiereDate',
        SortOrder: 'Descending',
        MaxPremiereDate: now.toISOString(),
        MinPremiereDate: opts.sinceDays ? new Date(now.getTime() - opts.sinceDays * 86400000).toISOString() : null,
        Filters: opts.unplayed ? 'IsUnplayed' : null,
        Limit: limit,
        Fields: fields,
        CollapseBoxSetItems: false,
        EnableTotalRecordCount: false,
      })
    )
  // A series takes the newest air and added dates of the episodes that brought it in, and keeps their order.
  const seriesOf = async (ids, children = []) => {
    if (!ids.length) return []
    const aired = latestChildDates(children, ['PremiereDate'])
    const added = latestChildDates(children, ['DateLastMediaAdded', 'DateCreated'])
    const rank = new Map(ids.map((id, i) => [id, i]))
    return itemsOf(await api.getItems({ Ids: ids.join(','), Fields: fields, EnableTotalRecordCount: false }))
      .map((item) => ({ ...item, _effectivePremiereDate: aired.get(item.Id), _effectiveDateCreated: added.get(item.Id) }))
      .sort((a, b) => rank.get(a.Id) - rank.get(b.Id))
  }
  const mergeByReleaseDate = (series, movies) =>
    series.concat(movies).sort((a, b) => compareNullableDates(releaseDateOf(a), releaseDateOf(b), true))

  if (sourceType === 'newReleases') {
    const [series, movies] = await Promise.all([
      contentType === 'movies' ? [] : recentEpisodes(api, parentId, days, 300, hideWatched).then((episodes) => seriesOf(seriesIdsOf(episodes), episodes)),
      contentType === 'tv' ? [] : released('Movie', POOL_SIZE, { sinceDays: movieDays, unplayed: hideWatched }),
    ])
    return mergeByReleaseDate(series, movies.filter((movie) => newMovieOf(movie, now, movieDays)))
  }
  if (sourceType === 'recentlyReleased') {
    const childType = contentType !== 'movies' && { season: 'Season', episode: 'Episode' }[seriesType]
    if (!childType) return unwatched(await released(INCLUDE_TYPES[contentType] || 'Movie,Series', POOL_SIZE, { unplayed: hideWatched }))
    const latestSeries = async () => {
      let children = await released(childType, POOL_SIZE * 4, { unplayed: hideWatched })
      if (!children.length) return released('Series', POOL_SIZE, { unplayed: hideWatched })
      let ids = seriesIdsOf(children)
      if (ids.length < count && children.length >= POOL_SIZE * 4) {
        children = await released(childType, 500, { unplayed: hideWatched }).catch(() => children)
        ids = seriesIdsOf(children)
      }
      return seriesOf(ids, children)
    }
    const [series, movies] = await Promise.all([latestSeries(), contentType === 'tv' ? [] : released('Movie', POOL_SIZE, { unplayed: hideWatched })])
    return unwatched(mergeByReleaseDate(series, movies))
  }
  // Jellyfin answers a Series filter here with nothing, so TV is read the way the Home row reads it.
  const tv = contentType !== 'movies'
  const latest = itemsOf(await api.getLatestItems({ ParentId: parentId, IncludeItemTypes: tv ? null : 'Movie', Limit: POOL_SIZE, Fields: fields }))
  return unwatched(tv ? swapInSeries(latest, await seriesOf(seriesIdsOf(latest), latest), contentType) : latest)
}

// The whole outside list goes in the pool. An id this TV has no list for comes back empty.
const fetchList = (id, customRows, language) => {
  const options = { language, limit: Infinity }
  const custom = customRows.find((row) => row.id === id)
  if (custom) return fetchCustomHomeRow(custom, options)
  const imdb = IMDB_PRESETS.find((preset) => preset.type === id)
  return fetchExternalPresetRow(imdb ? imdb.id : id, options)
}

const titleKey = (item) => {
  const ids = item.ProviderIds || {}
  const id = ids.Tmdb || ids.Imdb
  return id ? `${item.Type}:${id}` : null
}

// A list title dressed as a slide from what TMDB knows about it. Null when there is no backdrop.
const toExternalSlide = (item, details) => {
  const backdrop = details && details.backdropPath ? seerrApi.getImageUrl(details.backdropPath, 'w1280') : item._externalBackdropUrl
  if (!backdrop) return null
  return { ...item, ...tmdbDetailFields(details), _externalBackdropUrl: backdrop }
}

// Up to a bar's worth of list titles shuffled in with the library picks. Only the ones that make
// it on are looked up on TMDB.
const withExternalSlides = async (libraryItems, listIds, s, dated) => {
  const count = s.featuredItemCount
  const [lists, ping] = await Promise.all([
    Promise.all(listIds.map((id) => fetchList(id, s.customHomeRows || [], s.uiLanguage))),
    seerrApi.moonfinPing(getServerUrl(), getApiKey()).catch(() => null),
  ])
  const detailsSupported = !!(ping && ping.tmdbDetailsSupported === true)
  const seen = {}
  const pool = withoutBlockedOrUnrated(
    [].concat(...lists).filter((item) => {
      const key = titleKey(item)
      if (!key || seen[key]) return false
      seen[key] = true
      return matchesContentType(item, s.featuredContentType) && !!(item._externalBackdropUrl || detailsSupported)
    }),
    getActiveParentalFilter()
  )
  const picks = shuffle(pool).slice(0, count)
  // A dated source's titles keep their newest first order, with the list titles taking every other place.
  const mixed = dated
    ? libraryItems.flatMap((item, i) => (picks[i] ? [item, picks[i]] : [item])).concat(picks.slice(libraryItems.length))
    : shuffle(libraryItems.concat(picks))
  const chosen = followedFirst(mixed, s.mediaBarFollowedFirst === true).slice(0, count)
  const slides = await Promise.all(
    chosen.map(async (item) => {
      if (!item._external) return item
      const ids = item.ProviderIds || {}
      const details = detailsSupported ? await fetchTmdbDetails({ type: item._seerrMediaType, tmdbId: ids.Tmdb, imdbId: ids.Imdb }) : null
      return toExternalSlide(item, details)
    })
  )
  return slides.filter(Boolean)
}

export const missingFeaturedIds = async (items) => {
  const ids = (items || []).filter((item) => item && item.Id && (!item._external || item._resolvedFromExternal)).map((item) => item.Id)
  if (!ids.length) return []
  const session = () => `${getServerUrl()}|${getUserId()}`
  const asked = session()
  const res = await api.getItems({ Ids: ids.join(','), EnableImages: false, EnableTotalRecordCount: false }).catch((e) =>
    e && e.status === 404 && isPlexServer(getServerUrl()) ? { Items: [] } : null
  )
  if (session() !== asked || !res || !Array.isArray(res.Items)) return []
  const held = res.Items.map((item) => bareId(item.Id))
  const absent = ids.filter((id) => held.indexOf(bareId(id)) < 0)
  if (!absent.length || !(isSiloServer(getServerUrl()) || isPlexServer(getServerUrl()))) return absent
  const gone = []
  for (const id of absent) {
    if (await api.getItem(id).then(() => false, (e) => !!e && e.status === 404)) gone.push(id)
    if (session() !== asked) return []
  }
  return gone
}

export const loadFeaturedItems = async () => {
  const s = settings.all()
  const count = s.featuredItemCount || 10
  const parental = getActiveParentalFilter()
  const sourceType = s.mediaBarSourceType || 'random'
  // The saved picks sync across servers, so only what this server still offers and allows is trusted.
  const picked = s.mediaBarLibraryIds || []
  const views = picked.length ? itemsOf(await api.getLibraries().catch(() => null)) : null
  const libraryIds = await retainPermitted(api, picked.filter((id) => !views || views.some((view) => bareId(view.Id) === bareId(id))))
  const collectionIds = s.mediaBarCollectionIds || []
  const sourceIds = libraryIds.concat(collectionIds)
  const hasSourceFilter = sourceIds.length > 0
  const externalIds = s.useMoonfinPlugin && !isKidsMode(s) ? s.mediaBarExternalLists || [] : []
  const followed = s.mediaBarFollowedFirst === true
  // The server only says how much of a series was watched when asked for its episode count.
  const fields = followed ? FIELDS + ',RecursiveItemCount' : FIELDS
  // A theme's tree bar falls back to the thumb, so a title with only a thumb can go on it. A look draws
  // its bar's own art, so it takes the same titles that bar does.
  const tree = mediaBarTree(s)
  const thumbs = Boolean(tree && !tree.look)
  const hasArt = (item) => !!(item.BackdropImageTags && item.BackdropImageTags.length) || (thumbs && !!(item.ImageTags && item.ImageTags.Thumb))

  const isUsable = (item) =>
    item.Type !== 'BoxSet' &&
    hasArt(item) &&
    matchesContentType(item, s.featuredContentType) &&
    withoutExcludedGenres([item], s.excludedGenres).length > 0 &&
    withoutBlockedOrUnrated([item], parental).length > 0
  const pickFrom = (pool) => followedFirst(shuffle(pool.filter(isUsable)), followed).slice(0, count)

  let items = []
  // Lists picked on their own fill the bar alone, and fall back to the default draw when empty.
  if (externalIds.length && !hasSourceFilter) items = await withExternalSlides([], externalIds, s)

  const dated = DATED_SOURCES.indexOf(sourceType) >= 0
  if (!items.length && s.useMoonfinPlugin && !dated) {
    // The plugin answers from the synced picks of the profile this TV syncs with. It takes no count, so
    // a set the blocked ratings leave empty falls back to the draws below.
    const res = await seerrApi.getMoonfinMediaBar(getServerUrl(), getApiKey(), activeSyncProfile(s.syncProfile)).catch(() => null)
    const allowed = withoutBlockedOrUnrated(itemsOf(res), parental)
    if (allowed.length) items = await withBarFields(allowed)
  }

  if (!items.length && dated) {
    const options = {
      contentType: s.featuredContentType,
      days: s.mediaBarNewReleaseDays,
      movieDays: s.mediaBarNewMovieDays,
      seriesType: s.recentlyReleasedSeriesType,
      count,
      hideWatched: s.hideWatchedInRecentRows === true,
      fields,
    }
    const readSource = async (parentId) => ({ Items: await readDatedSource(sourceType, parentId, options) })
    items = followedFirst(await readDatedSources(hasSourceFilter ? sourceIds : [null], readSource, isUsable), followed).slice(0, count)
  }

  // A dated source with nothing in its window shows random titles instead.
  if (!items.length) {
    if (hasSourceFilter) {
      const readSource = (id) => (collectionIds.indexOf(id) >= 0 ? api.getCollectionItems(id, 50) : api.getRandomItems(s.featuredContentType, count * 2, id, null, fields))
      items = pickFrom(await readFeaturedSources(sourceIds, readSource, isUsable, count))
    } else {
      // Enough titles that the blocked ratings and the other filters still leave a full bar.
      items = pickFrom(itemsOf(await api.getRandomItems(s.featuredContentType, Math.max(POOL_SIZE, count * 2), null, null, fields)))
    }
  }

  if (externalIds.length && hasSourceFilter) items = await withExternalSlides(items, externalIds, s, dated)

  const kept = items.filter((item) => item.Type !== 'BoxSet' && matchesContentType(item, s.featuredContentType))
  return followedFirst(sortFeaturedItems(withoutExcludedGenres(kept, s.excludedGenres), s.mediaBarSortOrder), followed)
}
