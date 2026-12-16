// The rows of cards Stage, Premiere, Quick Look and a theme's tree show: a collection's own titles, a
// row for each kind it holds, then the cast, chapters, extras, the collections the title belongs to,
// more like it, Seerr's parts and its two lists. Each comes back as the config StageRail.draw()
// takes, less the width, with `block` naming the tree block it goes in. Seerr's tags, facts and
// streaming aren't rows but `panel`s, which Stage and Premiere draw together as one Seerr block.
import $L from '../../../services/i18n.js'
import { castPhotoUrl } from '../detailsMedia.js'
import { spotlightItemImageUrl } from '../spotlight/spotlightImages.js'
import { nouveauCardImageUrl } from '../nouveau/nouveauCardImage.js'
import { detailBackdropUrls } from '../detailsBackdropCycle.js'
import { seerrBadgeStyle, statusDot } from '../../../ui/components/seerr/look.js'
import * as seerrApi from '../../../services/seerrApi.js'
import { MEDIA_STATUS } from '../../../utils/seerrStatus.js'
import { isSeerrOnlyItem } from '../../../utils/seerrTarget.js'
import { collectionGroups } from './stageRules.js'
import { ROW_TITLE_GAP } from '../rowSpacing.js'
import { seerrPersonCards } from '../seerrPersonCredits.js'
import { getImageUrl } from '../../../utils/helpers.js'
import { formatPlaybackDuration } from '../../../utils/playbackTimeLabels.js'

// Only the room above the cards that a focused card's ring reaches into: 8px past a poster or still,
// and none past a photo, whose ring stays inside its card.
const POSTER_ROOM = { gap: 36, clearance: 8, bleed: 30, titleGap: ROW_TITLE_GAP }
const CAST_ROOM = { gap: 27, clearance: 0, bleed: 10, titleGap: ROW_TITLE_GAP }
const EXTRAS_ROOM = { gap: 30, clearance: 8, bleed: 30, titleGap: ROW_TITLE_GAP }

const unownedStatus = (entry) => {
  const status = entry && entry._seerr && !entry._external && entry.mediaInfo ? entry.mediaInfo.status : null
  return status >= MEDIA_STATUS.PENDING && status <= MEDIA_STATUS.AVAILABLE ? status : null
}

export const poster = (server, s, seerrCard) => (entry, i) => {
  const ud = entry.UserData || {}
  const played = ud.PlayedPercentage
  const status = seerrCard && seerrBadgeStyle(s) === 'badge' && s.showSeerrAvailabilityBadges !== false ? unownedStatus(entry) : null
  return {
    k: `${entry.cardKey || entry.Id || i}`, raw: entry, title: entry.Name || '', img: spotlightItemImageUrl(server, entry) || '',
    fav: Boolean(ud.IsFavorite), played: Boolean(ud.Played), progress: played > 0 && played < 100 ? played / 100 : 0,
    missing: Boolean(entry._seerrMissing), dot: status ? statusDot(status, 37) : null,
  }
}

export const rowStops = (v) => {
  const s = v.settings
  const server = v.server
  const sr = v.seerr || {}
  const pieces = sr.pieces || {}
  const rows = []
  if ((v.cast || []).length) {
    rows.push({
      id: 'stage-cast', block: 'cast', title: $L('Cast'), kind: 'person', ...CAST_ROOM,
      entries: v.cast.map((p, i) => ({
        k: `${p.Id || p.Name}-${i}`, raw: p, title: p.Name || '', img: castPhotoUrl(p, server, 400) || '',
        subtitle: p.Role ? String(p.Role).split('\n').filter(Boolean).join(', ') : '',
      })),
    })
  }
  const chapters = chaptersStop(v)
  if (chapters) rows.push(chapters)
  if ((v.extras || []).length) {
    // An extra with no art of its own takes the first backdrop, which holds still while the page's backdrops change.
    const still = v.backdropUrl && (v.item._externalBackdropUrl || detailBackdropUrls(server, v.item)[0])
    rows.push({
      id: 'stage-extras', block: 'extras', title: $L('Extras'), kind: 'extra', ...EXTRAS_ROOM,
      entries: v.extras.map((x, i) => ({ k: `${x.Id || i}`, raw: x, title: x.Name || '', placeholder: x.Name || '', img: nouveauCardImageUrl(server, x, { fallbackUrl: still }) || '' })),
    })
  }
  ;(v.collectionSections || []).forEach((section, index) => {
    if (section.items.length) rows.push({ id: `stage-collection-${index}`, block: 'collections', title: section.name, kind: 'poster', ...POSTER_ROOM, entries: section.items.map(poster(server, s, false)), menu: true })
  })
  if ((v.similar || []).length) rows.push({ id: 'stage-similar', block: 'similar', title: $L('More Like This'), kind: 'poster', ...POSTER_ROOM, entries: v.similar.map(poster(server, s, false)), menu: true })
  if (pieces.chips) rows.push({ id: 'stage-seerr-tags', block: 'seerrTags', panel: 'chips' })
  if (pieces.facts) rows.push({ id: 'stage-seerr-facts', block: 'seerrFacts', panel: 'facts' })
  if (pieces.streaming) rows.push({ id: 'stage-seerr-streaming', block: 'streaming', panel: 'streaming' })
  if (pieces.recommendations) {
    rows.push({ id: 'stage-seerr-recommendations', block: 'seerrRows', title: `${sr.displayName} · ${$L('Recommendations')}`, kind: 'poster', ...POSTER_ROOM, entries: (sr.recommendationCards || []).map(poster(server, s, true)) })
  }
  if (pieces.similar) {
    rows.push({ id: 'stage-seerr-similar', block: 'seerrRows', title: `${sr.displayName} · ${$L('Similar')}`, kind: 'poster', ...POSTER_ROOM, entries: (sr.similarCards || []).map(poster(server, s, true)) })
  }
  return rows
}

export const CHAPTERS_ID = 'stage-chapters'

// The title's chapters, each with its number, name and start time. A single chapter is the whole
// title, so it takes two to make a row.
const chaptersStop = (v) => {
  const it = v.item
  const chapters = v.showsSection('chapters') && !isSeerrOnlyItem(it) ? it.Chapters || [] : []
  if (chapters.length < 2) return null
  return {
    id: CHAPTERS_ID, block: 'chapters', title: $L('Chapters'), kind: 'extra', ...EXTRAS_ROOM,
    entries: chapters.map((ch, i) => ({
      k: `ch${i}`, raw: ch, title: `${i + 1} · ${ch.Name || ''}`, placeholder: ch.Name || '',
      subtitle: formatPlaybackDuration((ch.StartPositionTicks || 0) / 10000000),
      img: ch.ImageTag ? getImageUrl(v.server, it.Id, `Chapter/${i}`, { maxWidth: 400, tag: ch.ImageTag }) : '',
    })),
  }
}

export const SEERR_COLLECTION_ID = 'stage-seerr-collection'

// The collection Seerr says the title is part of, as a row of one card that opens it.
export const seerrCollectionStop = (v) => {
  const sr = v.seerr || {}
  const col = sr.pieces && sr.pieces.collection && sr.details && sr.details.collection
  if (!col) return null
  return {
    id: SEERR_COLLECTION_ID, block: 'seerrCollection', title: $L('Part of'), kind: 'poster', ...POSTER_ROOM,
    entries: [{ k: `col${col.id}`, raw: { _seerrCollection: col }, title: col.name || '', placeholder: col.name || '', img: col.posterPath ? seerrApi.getImageUrl(col.posterPath, 'w342') : '' }],
  }
}

// A show only Seerr knows, its seasons as every style's season cards take them, specials left out:
// { number, name, episodes, poster, airDate, status, season }. `status` is Seerr's marker for the
// season or null, and `season` the season as an item the season rows and grids can list, with
// Seerr's poster for the server's and `_seerrSeason`, which the page opens as that season's request.
export const seerrSeasonCards = (v) => {
  const sr = v.seerr || {}
  const type = v.item && v.item.Type
  if (!isSeerrOnlyItem(v.item) || (type !== 'Series' && type !== 'Season' && type !== 'Episode')) return []
  const markers = v.settings && v.settings.showSeerrAvailabilityBadges === false ? null : sr.seasonMarkers
  return ((sr.details && sr.details.seasons) || []).filter((season) => season.seasonNumber > 0).map((season) => {
    const number = season.seasonNumber
    const name = season.name || $L('Season {number}').replace('{number}', number)
    const episodes = season.episodeCount || 0
    const poster = season.posterPath ? seerrApi.getImageUrl(season.posterPath, 'w342') : ''
    return {
      number, name, episodes, poster, airDate: season.airDate, status: (markers && markers.get(number)) || null,
      season: { Id: `seerr-season-${number}`, Type: 'Season', IndexNumber: number, ChildCount: episodes, Name: name, _seerr: true, _seerrSeason: number, _externalPosterUrl: poster },
    }
  })
}

// A show only in Seerr, its seasons as cards that each open the request sheet on that season: its
// TMDB poster, or its name on a plain card, its episode count and its Seerr dot.
// shortcut: no banner on a season card with the Banner badge style, add it when StageRail draws banners.
export const seerrSeasonsStop = (v) => {
  const cards = seerrSeasonCards(v)
  if (!cards.length) return null
  const style = seerrBadgeStyle(v.settings)
  return {
    id: 'stage-seasons', block: 'episodes', title: $L('Seasons'), kind: 'poster', ...POSTER_ROOM, gap: 20,
    entries: cards.map((c) => ({
      k: `season-${c.number}`, raw: { seasonNumber: c.number }, title: c.name, placeholder: c.name,
      subtitle: c.episodes ? String(c.episodes) : '', img: c.poster, dot: style === 'badge' && c.status ? statusDot(c.status, 33) : null,
    })),
  }
}

// A collection's own titles, a row for each kind it holds. They load a page at a time. A title only
// in Seerr wears its Seerr status, as the ones a Seerr collection lists do.
export const collectionStops = (v) => collectionGroups(v.item, v.collectionItems || []).map((group) => ({
  id: `stage-collection-items-${group.id}`, block: 'collection', title: group.title, kind: 'poster', ...POSTER_ROOM,
  entries: group.items.map(poster(v.server, v.settings, true)), menu: true, nearEnd: true,
}))

// A person's titles: the library's a row for each kind, then what Seerr lists them acting in and
// working on. Each row goes in its person block.
export const personStops = (v) => {
  const film = v.filmography || {}
  const credits = v.seerrCredits || { cast: [], crew: [] }
  const shows = v.showsSection
  const row = (id, block, title, items, seerrCard) =>
    items && items.length ? { id, block, title, kind: 'poster', ...POSTER_ROOM, entries: items.map((x, i) => ({ ...poster(v.server, v.settings, seerrCard)(x, i), subtitle: x.Subtitle || x._seerrCredit || '' })), menu: !seerrCard } : null
  return [
    row('person-movies', 'filmography', $L('Movies'), film.movies, false),
    row('person-series', 'filmography', $L('TV Shows'), film.series, false),
    row('person-guest', 'filmography', $L('Guest Appearances'), film.guestAppearances, false),
    row('person-music-videos', 'filmography', $L('Music Videos'), film.musicVideos, false),
    row('person-appearances', 'appearances', $L('Appearances (Seerr)'), shows('seerrPersonAppearances') ? seerrPersonCards(credits.cast, false, v.settings) : [], true),
    row('person-crew', 'crew', $L('Crew Contributions (Seerr)'), shows('seerrPersonCrew') ? seerrPersonCards(credits.crew, true, v.settings) : [], true),
  ].filter(Boolean)
}
