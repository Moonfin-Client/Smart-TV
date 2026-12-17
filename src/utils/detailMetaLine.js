// The facts line every details style and the media bars draw, as pieces in the Metadata Row's order
// and with its switches. Each piece is { id, kind, text }, where kind is text or runtime, a pill
// ({ kind: 'pill', pill }) or Seerr's status ({ kind: 'seerr', pills }). A style drops, restyles or
// joins the pieces it draws differently by id.
import $L from '../services/i18n.js'
import { DETAIL_METADATA, arrange } from './detailMetadataLayout.js'
import { seerrPill, seriesStatusPill, upcomingPill } from '../pages/Details/statusPill.js'
import { seasonEpisodeCode } from './episodeLabel.js'

// itemCount is a playlist's entry count, episodeRating trails an episode's number, and seerr is
// Seerr's status pills, or true for a style that draws them itself.
export const detailMetaLine = ({ item, order, hidden, year, officialRating, runtime, endsAt, seasonCount, episodeCount, itemCount, episodeRating, genres = [], upcoming, seerr }) => {
  const t = item.Type
  const pieceFor = (id) => {
    switch (id) {
      case 'year':
        return year ? [{ id, kind: 'text', text: String(year) }] : []
      case 'parentalRating':
        return officialRating ? [{ id, kind: 'text', text: officialRating }] : []
      case 'runtimeAndSeasons': {
        // A series runs for as long as it runs, so the runtime of one episode says nothing.
        if (t === 'Series') return seasonCount ? [{ id: 'seasons', kind: 'text', text: seasonCount === 1 ? $L('1 Season') : $L('{count} Seasons').replace('{count}', seasonCount), count: seasonCount }] : []
        const parts = []
        if (t === 'Playlist' && itemCount != null) parts.push({ id: 'items', kind: 'text', text: `${itemCount} ${itemCount !== 1 ? $L('Items') : $L('Item')}` })
        // A collection only Seerr knows says how much of it the library holds.
        const held = t === 'BoxSet' && item._seerrAvailable
        if (held) parts.push({ id: 'items', kind: 'text', text: $L('{count} of {total} available').replace('{count}', held.count).replace('{total}', held.total) })
        if (t === 'Season' && episodeCount) parts.push({ id: 'episodes', kind: 'text', text: episodeCount === 1 ? `1 ${$L('Episode')}` : $L('{count} Episodes').replace('{count}', episodeCount), count: episodeCount })
        if (t === 'Episode' && item.ParentIndexNumber != null && item.IndexNumber != null) {
          parts.push({ id: 'episode', kind: 'text', text: `${seasonEpisodeCode(item)}${episodeRating ? ` · ${episodeRating}` : ''}` })
        }
        if (runtime) parts.push({ id: 'runtime', kind: 'runtime', text: runtime })
        if (runtime && endsAt) parts.push({ id: 'endsAt', kind: 'text', text: endsAt })
        return parts
      }
      case 'status': {
        const pill = t === 'Series' ? seriesStatusPill(item.Status) : null
        return pill ? [{ id, kind: 'pill', pill }] : []
      }
      case 'upcomingEpisodeDate':
        return upcoming ? [{ id: 'upcoming', kind: 'pill', pill: upcomingPill(upcoming) }] : []
      case 'genres': {
        const shown = genres.slice(0, 3)
        return shown.length ? [{ id, kind: 'text', text: shown.join(' · '), genres: shown }] : []
      }
      case 'seerrAvailability':
        if (seerr === true) return [{ id: 'seerr', kind: 'seerr' }]
        return seerr && seerr.length ? [{ id: 'seerr', kind: 'seerr', pills: seerr.map(seerrPill) }] : []
      default:
        return []
    }
  }
  return arrange(DETAIL_METADATA, { order, hidden }).reduce((acc, def) => acc.concat(pieceFor(def.id)), [])
}
