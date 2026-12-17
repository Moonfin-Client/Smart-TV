// The Home preview drawn from Home's own rows, in the order the settings being looked at give them.
// A setting that changes which rows Home has or what's in them puts the first row it changes on top,
// loaded with the value being tried, with the rows under it as on Home. One that changes how cards
// look starts from the first row that shows it, and the rest start from Home's first row.
import $L from '../../../services/i18n.js'
import { GROUPS, groupOf, offReason } from '../../../pages/Settings/rowOptionsBlocked.js'
import { homeRowsShown, homeSections, planHomeRows, readHomeSection } from '../../../state/homeRows.js'
import { getServerUrl, getUserId } from '../../../services/jellyfinApi.js'
import { isPickedRow } from '../../../utils/pickedRows.js'
import { showsWatchedCheck } from '../../../utils/playedState.js'
import { isUnownedSeerrTitle } from '../../../utils/tmdbThumb.js'
import { classicEpisodeArtwork, modernCardImageUrl, requestedArtwork } from '../home/cardArtwork.js'
import { isCarouselRow, isStaticLibraryCard } from '../home/modernCardLayout.js'
import { classicShape, rowCardType, rowImageType } from '../home/rowPeek.js'
import { labelsIdOf, showsMediaTypeBadges } from '../home/cards.js'
import { typeBadge } from '../seerr/look.js'
import { adaptItem } from './previewData.js'
import { rowSettings, rowTypeId, rowTypesOf, showsBand } from '../../../utils/homeRowTypes.js'

// When a row's group is off in Rows, the notice names the row or rows to turn on.
const singleRowOff = (name) => (on) => (on
  ? $L('The {row} row is turned off. To show it, go to Rows, open {group} under {disabled}, and turn it on.')
  : $L('To see the {row} row on Home, first turn on {setting}. Then go to Rows, open {group} under {disabled}, and turn it on.')
).replace('{row}', name())

// Each group's place on the Rows screen and what the notice says while its rows can't be on Home.
const NOTICES = {
  audio: {
    rowsGroup: () => $L('General'),
    offText: (on) => (on
      ? $L('Music Artists, Music Albums and Music Playlists are all turned off. To show one, go to Rows, open {group} under {disabled}, and turn it on.')
      : $L('To see Music Artists, Music Albums or Music Playlists on Home, first turn on {setting}. Then go to Rows, open {group} under {disabled}, and turn one on.')),
    empty: () => $L("There's no music to show, so Home leaves these rows out."),
  },
  collections: {
    rowsGroup: () => $L('Collections'),
    offText: (on) => (on
      ? $L('The Collections row is turned off. To show it, go to Rows, open {group} under {disabled}, and turn it on.')
      : $L('To see the Collections row on Home, first turn on {setting}. Then go to Rows, open {group} under {disabled}, and turn it on.')),
    empty: () => $L('There are no collections to show, so Home leaves this row out.'),
  },
  favorites: {
    rowsGroup: () => $L('Favorites'),
    offText: (on) => (on
      ? $L('The Favorites rows are all turned off. To show one, go to Rows, open {group} under {disabled}, and turn it on.')
      : $L('To see the Favorites rows on Home, first turn on {setting}. Then go to Rows, open {group} under {disabled}, and turn one on.')),
    empty: () => $L('There are no favorites to show, so Home leaves these rows out.'),
  },
  genres: { rowsGroup: () => $L('Genres and Studios'), offText: singleRowOff(() => $L('Genres')), empty: () => $L('There are no genres to show, so Home leaves this row out.') },
  playlists: { rowsGroup: () => $L('Playlists'), offText: singleRowOff(() => $L('Playlists')), empty: () => $L('There are no playlists to show, so Home leaves this row out.') },
  studios: { rowsGroup: () => $L('Genres and Studios'), offText: singleRowOff(() => $L('Studios')), empty: () => $L('There are no studios to show, so Home leaves this row out.') },
}

// The notice over the preview while the rows can't be on Home, naming the steps in the order the
// Rows screen needs them and the group of disabled rows to open there.
const offNotice = (group, reason, s) => {
  if (reason === 'unified') return $L("Home leaves these rows out while Multi-Server Libraries is on, so these settings don't change it.")
  if (reason === 'kids') return $L("Kids Mode keeps these rows off Home, so these settings don't change it.")
  return NOTICES[group].offText(Boolean(s[GROUPS[group].display]))
    .replace('{setting}', GROUPS[group].switchName())
    .replace('{group}', NOTICES[group].rowsGroup())
    .replace('{disabled}', $L('Disabled'))
}

const RECENT_KEYS = ['mergeRecentRowsByType', 'hideWatchedInRecentRows']
// The settings each section outside the groups is read with. The since you watched rows share theirs.
const READ_WITH = {
  nextup: ['nextUpMaxDays'],
  'continue-nextup': ['nextUpMaxDays'],
  'latest-media': RECENT_KEYS,
  'recently-released': [...RECENT_KEYS, 'recentlyReleasedSeriesType'],
  rewatch: ['rewatchSortBy', 'rewatchIncludeMovies', 'rewatchIncludeShows', 'rewatchIncludeCollections'],
  sinceyouwatched: ['sinceYouWatchedSource', 'sinceYouWatchedSourceType', 'sinceYouWatchedSourceItem', 'sinceYouWatchedIncludeWatched'],
  seasonal: ['seasonalRowAllYear', 'seasonalRowCountry', 'seasonalRowHiddenHolidays'],
}
const readWith = (id) => READ_WITH[id.replace(/^sinceyouwatched\d+$/, 'sinceyouwatched')] || []
const WATCHING_ROWS = ['continue-nextup', 'resume', 'nextup']
// The sections a setting puts on Home or takes off it.
const CHANGED_ROWS = {
  mergeContinueWatchingNextUp: WATCHING_ROWS,
  displayRewatchRow: ['rewatch'],
  seasonalRow: ['seasonal'],
}
// Continue Watching stands in for the merged row, and the other way round, until the new one loads.
const STAND_INS = { 'continue-nextup': 'resume', resume: 'continue-nextup' }

// The sections among Home's [sections] that the setting [key], or the row [focusRowId] on Rows, changes.
const changedSections = (sections, key, group, focusRowId) => {
  if (group) {
    const rows = sections.filter((section) => GROUPS[group].rowIds.indexOf(section.id) >= 0)
    // The single collections, genres and playlists added in Rows are sorted the same way.
    return rows.length && key !== 'collectionsRowShowEpisodes'
      ? rows
      : sections.filter((section) => isPickedRow(section) && section.source === group).slice(0, ROWS_SHOWN)
  }
  const ids = focusRowId ? [focusRowId] : CHANGED_ROWS[key] || []
  return sections.filter(({ id }) => ids.indexOf(id) >= 0 || readWith(id).indexOf(key) >= 0 || (id === 'continue-nextup' && ids.some((x) => WATCHING_ROWS.indexOf(x) >= 0)))
}

// The settings a section's rows are read with, as one key. Rows read with other values are loaded again.
const readKey = (section, s) => {
  const group = isPickedRow(section) ? section.source : Object.keys(GROUPS).find((id) => GROUPS[id].rowIds.indexOf(section.id) >= 0)
  const keys = GROUPS[group] ? GROUPS[group].keys : readWith(section.id)
  return JSON.stringify(keys.map((name) => s[name]))
}

// What came back for each section and the settings it was read with, kept for a few minutes so
// scrubbing back to a choice draws it at once. A load that failed or timed out isn't kept, so the
// next look asks again.
const SAMPLE_TTL = 5 * 60 * 1000
const SAMPLE_TIMEOUT = 8000
// Wait this long after a choice changes before asking for it, so scrubbing through them only loads
// the one that's stopped on.
const SETTLE_MS = 150
// The focused row and up to this many below it, which is all the preview has room for.
const ROWS_SHOWN = 4
const samples = {}
// Counts the loads that came back, so one that only brought some of its sections still redraws.
let loads = 0

const cachedSample = (key) => {
  const entry = samples[key]
  return entry && entry.rows && Date.now() - entry.at <= SAMPLE_TTL ? entry.rows : undefined
}

const fetchSample = (key, load) => {
  const entry = samples[key]
  if (entry && entry.pending) return entry.pending
  let timer
  const timeout = new Promise((resolve) => {
    timer = setTimeout(() => resolve(null), SAMPLE_TIMEOUT)
  })
  const pending = Promise.race([load(), timeout]).then((rows) => {
    clearTimeout(timer)
    loads++
    if (rows) samples[key] = { rows, at: Date.now() }
    else delete samples[key]
  })
  samples[key] = { pending, at: Date.now() }
  return pending
}

// Whether an item wears a watched indicator: watch progress, the watched mark or a count of episodes left.
const hasIndicator = (item) => {
  const data = item.UserData || {}
  return data.PlayedPercentage > 0 || showsWatchedCheck(item) || data.UnplayedItemCount > 0
}

// The first of Home's rows whose cards show what [key] changes: one with watched indicators, with
// episodes, with shows or with outside titles. Null for a setting any row shows.
const rowShowing = (key) => {
  if (key === 'watchedIndicatorBehavior') return (row) => row.items.some(hasIndicator)
  if (key === 'hideHomeWatchProgress') return (row) => row.items.some((item) => (item.UserData || {}).PlayedPercentage > 0)
  if (key === 'hideHomeUnwatchedCount') return (row) => row.items.some((item) => (item.UserData || {}).UnplayedItemCount > 0)
  if (key === 'useSeriesThumbnails') return (row) => row.items.some((item) => item.Type === 'Episode')
  if (key === 'recentlyReleasedSeriesType') return (row) => row.items.some((item) => ['Series', 'Season', 'Episode'].indexOf(item.Type) >= 0)
  if (key === 'mediaTypeBadgeBehavior') return (row) => row.items.some(isUnownedSeerrTitle)
  return null
}

// An item with the artwork its card on Home picks: the modern card's at rest and focused, or the
// classic card's for the row's image type. A wide classic card without that art falls back to
// a thumb or backdrop, and a genre card draws on one of its own items.
const previewItem = (item, look) => {
  const adapted = adaptItem(item)
  const itemServerUrl = item._serverUrl || look.serverUrl
  if (look.modern) {
    const card = { itemServerUrl, isStaticMyMedia: look.isStaticMyMedia, useSeriesThumbnails: look.useSeriesThumbnails }
    return { ...adapted, cardUrl: modernCardImageUrl(item, false, card), focusUrl: modernCardImageUrl(item, true, card) }
  }
  const art = (item.Type === 'Genre' && item._representative) || item
  // A poster row takes the series poster for an episode, as Home's cards do.
  const seriesArt = look.useSeriesThumbnails || (look.imageType === 'poster' && look.shape === 'portrait')
  const episode = item.Type === 'Episode' && look.shape !== 'banner' ? classicEpisodeArtwork(item, itemServerUrl, look.imageType, look.shape, seriesArt) : null
  const wide = look.shape === 'landscape' ? requestedArtwork(art, 'thumb', itemServerUrl) || adapted.backdropUrl : null
  return {
    ...adapted,
    cardUrl: item._studioLogoUrl || (episode && episode.url) || requestedArtwork(art, look.imageType, itemServerUrl) || wide ||
      (art === item ? adapted : adaptItem(art)).posterUrl || modernCardImageUrl(item, false, { itemServerUrl }),
  }
}

// A row in its own type, details and image type, as Home draws it.
const previewRow = (row, saved, serverUrl) => {
  const rt = rowTypesOf(saved)
  const id = rowTypeId(row)
  const s = rowSettings(saved, rt, id)
  const imageType = rowImageType(row, s)
  const shape = classicShape(rowCardType(row, s), imageType)
  const modern = s.homeRowsStyle !== 'v1'
  const staticCards = modern && isStaticLibraryCard(row.id === 'library-tiles', s)
  const look = { modern, imageType, shape, serverUrl, useSeriesThumbnails: s.useSeriesThumbnails, isStaticMyMedia: staticCards }
  const typeBadges = showsMediaTypeBadges(s.mediaTypeBadgeBehavior, row.items)
  return {
    id: row.id,
    title: row.title,
    items: row.items.slice(0, 8).map((item) => ({
      ...previewItem(item, look),
      labeled: !row.isOnlineRecoRow && !row.isGenreRow && labelsIdOf(item, s, item._serverUrl || serverUrl) ? item : null,
      typeBadge: typeBadges && isUnownedSeerrTitle(item) ? typeBadge(item._seerrMediaType) : null,
    })),
    shape,
    staticCards,
    modern,
    carousel: isCarouselRow(row, s),
    details: s.homeRowOverlay,
    band: showsBand(rt, id),
  }
}

// Each section's rows as last drawn, which stay up until the ones for a new choice are in.
let held = { owner: '', rows: {} }
let settle = null
let waiting = ''
let last = null
// The rows last drawn and what they were drawn from.
let drawn = { from: [], s: null, rows: null }

// What the Home preview draws for the setting [key] with [s], the saved settings with the value
// being tried laid over them, and [focusRowId] the row whose settings are open. [rows] are Home's
// rows to draw, the focused one first, or null to draw the sample rows, [notice] says why a Row
// Options setting's rows can't be on Home, and [caption] is a note under the preview. [onChange] is
// called when a sample it waits on comes in.
export const rowOptionsHome = ({ key, s, focusRowId = null, hasMultipleServers = false, libraries = [], onChange = null }) => {
  const group = groupOf(key)
  const owner = getServerUrl() + '|' + getUserId()
  const reason = group ? offReason(group, s, hasMultipleServers) : null
  const { sections } = homeSections(s)
  const wanted = reason ? [] : changedSections(sections, key, group, focusRowId)
  const shown = homeRowsShown()
  const own = shown.owner === owner ? shown : { rows: {}, readWith: {} }
  if (held.owner !== owner) held = { owner, rows: {} }
  const sampleKey = (section) => [owner, section.id, readKey(section, s)].join('|')
  // A section's rows as these settings read them, or undefined until they're loaded.
  const rowsOf = (section) => {
    const rows = own.rows[section.id]
    return rows && readKey(section, own.readWith[section.id]) === readKey(section, s) ? rows : cachedSample(sampleKey(section))
  }
  const missing = wanted.filter((section) => !rowsOf(section))
  const due = missing.map(sampleKey).join('|')
  // A load that failed isn't asked for again until something else has been looked at.
  if (waiting !== due) {
    clearTimeout(settle)
    waiting = due
    if (due) {
      settle = setTimeout(() => {
        const { ctx } = planHomeRows(libraries, s)
        Promise.all(missing.map((section) => fetchSample(sampleKey(section), () => readHomeSection(section, ctx)))).then(() => {
          if (waiting === due && onChange) onChange()
        })
      }, SETTLE_MS)
    }
  }

  const ready = missing.length === 0
  const memo = [key, s, focusRowId, hasMultipleServers, shown.version, loads, held, ready]
  if (last && last.memo.every((value, i) => value === memo[i])) return last.out

  const rows = []
  const showing = rowShowing(key)
  let firstWanted = -1
  sections.forEach((section) => {
    const got = rowsOf(section)
    if (got) held.rows[section.id] = got
    const list = got || held.rows[section.id] || own.rows[section.id] || own.rows[STAND_INS[section.id]] || []
    // Seerr's rows and Watching on MDBList draw cards of their own, so the preview leaves them out.
    list.forEach((row) => {
      if (!row || !row.items || !row.items.length || row.isSeerrRow || row.isWatchingNowRow) return
      if (firstWanted < 0 && wanted.indexOf(section) >= 0 && (!showing || showing(row))) firstWanted = rows.length
      rows.push(row)
    })
  })
  const focusedAt = firstWanted >= 0 ? firstWanted : Math.max(0, showing ? rows.findIndex(showing) : 0)
  // Most settings leave the rows as they are, and the same list back draws nothing again.
  const from = rows.slice(focusedAt, focusedAt + ROWS_SHOWN)
  if (drawn.s !== s || drawn.from.length !== from.length || from.some((row, i) => row !== drawn.from[i])) {
    const serverUrl = getServerUrl()
    drawn = { from, s, rows: from.length ? from.map((row) => previewRow(row, s, serverUrl)) : null }
  }

  let notice = null
  let caption = null
  if (reason) notice = offNotice(group, reason, s)
  else if (group) {
    if (key === 'collectionsRowShowEpisodes') caption = $L('This only changes rows for a single collection added in Rows. The Collections row looks the same.')
    // With the switch off Home goes without these rows, which is what it already shows.
    if (s[GROUPS[group].display]) {
      if (!sections.some((section) => GROUPS[group].rowIds.indexOf(section.id) >= 0)) {
        caption = $L('The Collections row is off, so this only changes the single collections added in Rows.')
      } else if (firstWanted < 0 && ready && wanted.length) notice = NOTICES[group].empty()
    }
  }
  const out = { rows: drawn.rows, notice, caption }
  last = { memo, out }
  return out
}
