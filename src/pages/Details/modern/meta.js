// What the hero's facts and ratings lines say.
import { detailMetaLine } from '../../../utils/detailMetaLine.js'
import { formatDuration } from '../../../utils/helpers.js'
import { isRatingSourceAllowed, isRatingSourceEnabled } from '../../../services/mdblistApi.js'
import { formatPersonalRatingBadge, personalRatingOf, ratingIntervalsOn } from '../../../utils/personalRating.js'
import { getServerType } from '../../../services/jellyfinApi.js'

// The facts line's pieces in the viewer's Metadata Row order, as detailMetaLine gives them. A playlist
// counts its entries and adds up their runtimes.
export const metaPieces = ({ item, settings: s, year, officialRating, runtime, endsAt, seasonCount, genres, episodes, episodeRatings, playlistTracks, upcomingText, seerr }) => {
  const playlist = item.Type === 'Playlist'
  const ticks = playlist ? playlistTracks.reduce((sum, x) => sum + (x.RunTimeTicks || 0), 0) : 0
  const rating = episodeRatings && episodeRatings[item.IndexNumber]
  return detailMetaLine({
    item, order: s.detailMetadataOrderTv, hidden: s.hiddenDetailMetadataTv, year, officialRating, seasonCount, genres, upcoming: upcomingText,
    runtime: playlist ? (ticks > 0 ? formatDuration(ticks) : '') : runtime,
    endsAt: playlist ? '' : endsAt,
    itemCount: playlist ? playlistTracks.length : null,
    episodeCount: episodes.length,
    episodeRating: s.tmdbEpisodeRatingsEnabled && isRatingSourceAllowed(s.mdblistRatingSources, 'tmdb') ? rating : '',
    seerr: seerr && seerr.isActive ? seerr.statusPills : null,
  })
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
