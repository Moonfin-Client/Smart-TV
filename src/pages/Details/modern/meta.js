// What the hero's facts and ratings lines say.
import $L from '../../../services/i18n.js'
import { arrange } from '../../../utils/buttonLayout.js'
import { DETAIL_METADATA } from '../../../utils/detailMetadataLayout.js'
import { formatDuration } from '../../../utils/helpers.js'
import { isRatingSourceAllowed, isRatingSourceEnabled } from '../../../services/mdblistApi.js'
import { formatPersonalRatingBadge, personalRatingOf, ratingIntervalsOn } from '../../../utils/personalRating.js'
import { getServerType } from '../../../services/jellyfinApi.js'
import { seerrPill, seriesStatusPill, upcomingPill } from '../statusPill.js'
import { seasonEpisodeCode } from '../../../utils/episodeLabel.js'

// The facts line's pieces in the viewer's Metadata Row order, each {kind, text}, a status pill
// {kind: 'pill', pill} or Seerr's {kind: 'seerr', pills}.
export const metaPieces = ({ item, settings: s, year, officialRating, runtime, endsAt, seasonCount, genres, episodes, episodeRatings, playlistTracks, upcomingText, seerr }) => {
  const t = item.Type
  const ordered = arrange(DETAIL_METADATA, { order: s.detailMetadataOrderTv, hidden: s.hiddenDetailMetadataTv })
  const pieceFor = (id) => {
    switch (id) {
      case 'year':
        return year ? [{ kind: 'text', text: String(year) }] : []
      case 'parentalRating':
        return officialRating ? [{ kind: 'text', text: officialRating }] : []
      case 'runtimeAndSeasons': {
        if (t === 'Series') return seasonCount ? [{ kind: 'text', text: $L('{count} Seasons').replace('{count}', seasonCount) }] : []
        if (t === 'Playlist') {
          const count = playlistTracks.length
          const ticks = playlistTracks.reduce((sum, x) => sum + (x.RunTimeTicks || 0), 0)
          const parts = [{ kind: 'text', text: `${count} ${count !== 1 ? $L('Items') : $L('Item')}` }]
          if (ticks > 0) parts.push({ kind: 'runtime', text: formatDuration(ticks) })
          return parts
        }
        const parts = []
        if (t === 'Season' && episodes.length) parts.push({ kind: 'text', text: $L('{count} Episodes').replace('{count}', episodes.length) })
        if (t === 'Episode' && item.ParentIndexNumber != null && item.IndexNumber != null) {
          let label = seasonEpisodeCode(item)
          const rating = episodeRatings && episodeRatings[item.IndexNumber]
          if (s.tmdbEpisodeRatingsEnabled && isRatingSourceAllowed(s.mdblistRatingSources, 'tmdb') && rating) label += ` · ${rating}`
          parts.push({ kind: 'text', text: label })
        }
        if (runtime) parts.push({ kind: 'runtime', text: runtime })
        if (runtime && endsAt) parts.push({ kind: 'text', text: endsAt })
        return parts
      }
      case 'status': {
        const pill = t === 'Series' ? seriesStatusPill(item.Status) : null
        return pill ? [{ kind: 'pill', pill }] : []
      }
      case 'upcomingEpisodeDate':
        return upcomingText ? [{ kind: 'pill', pill: upcomingPill(upcomingText) }] : []
      case 'genres':
        return genres.length ? [{ kind: 'text', text: genres.slice(0, 3).join(' · ') }] : []
      case 'seerrAvailability':
        return seerr && seerr.isActive && seerr.statusPills.length
          ? [{ kind: 'seerr', pills: seerr.statusPills.map(seerrPill) }]
          : []
      default:
        return []
    }
  }
  return ordered.reduce((acc, def) => acc.concat(pieceFor(def.id)), [])
}

// The ratings line's own values: the viewer's score in their style, the community stars, and the
// server's critic score while the plugin has given nothing.
export const ratingValues = (item, s, pluginRatings) => {
  const personalValue = isRatingSourceEnabled(s, 'personal') ? personalRatingOf(item.UserData) : null
  const personal = personalValue === null ? null
    : formatPersonalRatingBadge(personalValue, s.personalRatingStyle, ratingIntervalsOn(getServerType(), s.personalRatingIntervals))
  const community = isRatingSourceEnabled(s, 'stars') && item.CommunityRating ? item.CommunityRating.toFixed(1) : null
  const critic = pluginRatings.length === 0 && item.CriticRating != null ? item.CriticRating : null
  const enabled = s.mdblistRatingSources
  const sel = (src) => (src === 'tmdb_episode' ? 'tmdb' : src)
  const plugin = Array.isArray(enabled)
    ? pluginRatings.filter((r) => enabled.indexOf(sel(r.source)) >= 0).sort((a, b) => enabled.indexOf(sel(a.source)) - enabled.indexOf(sel(b.source)))
    : pluginRatings
  return { personal, community, critic, plugin }
}
