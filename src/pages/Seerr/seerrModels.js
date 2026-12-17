// Seerr titles mapped into what SeerrPosterCard draws, and where picking one goes.
import $L from '../../services/i18n.js'
import { getImageUrl, search } from '../../services/seerrApi.js'
import { bestSearchMatch, libraryIdOf } from '../../utils/seerrTarget.js'
import { toast } from '../../state/store.js'
import { fontFor } from '../../ui/text.js'
import { posterMarks } from '../../ui/components/seerr/look.js'

const seerrMediaType = (item) => item.mediaType || item.media_type || (item.title ? 'movie' : 'tv')

const seerrYear = (item) =>
  String(item.releaseDate || item.release_date || item.firstAirDate || item.first_air_date || '').slice(0, 4)

// What SeerrPosterCard draws for a Seerr title: its w342 poster, type badge, status mark, title and
// the line under it (the year unless subtitle says otherwise). artW sizes a banner's label.
export const posterModel = (item, index, { subtitle, artW = 240, mediaType } = {}) => {
  const title = item.title || item.name || ''
  const sub = subtitle != null ? subtitle : seerrYear(item)
  const poster = item.posterPath || item.poster_path
  const type = item.media_type || item.mediaType || mediaType
  return {
    key: `${type || 'x'}-${item.id}-${index}`,
    idx: index,
    id: item.id,
    title,
    subtitle: sub,
    initial: title.charAt(0),
    titleFont: fontFor(title, 'bold'),
    subtitleFont: fontFor(sub),
    image: (poster && getImageUrl(poster, 'w342')) || '',
    marks: posterMarks(type, item.mediaInfo && item.mediaInfo.status, artW),
    raw: item,
  }
}

// A title the library already holds opens as itself, since the Seerr screen has nothing to play.
export const openSeerrItem = (router, item) => {
  const libraryId = libraryIdOf(item.mediaInfo)
  if (libraryId) router.to(`/details/${libraryId}`)
  else router.to(`/seerr/item/${seerrMediaType(item)}/${item.id}`)
}

// The Seerr shortcuts row, shared by Home and Discover.
const openSeerrShortcut = (router, key) => {
  if (key === 'discover') router.to('/seerr')
  else if (key === 'movies') router.to('/seerr/browse/all/movie/0', { name: $L('Movies') })
  else if (key === 'series') router.to('/seerr/browse/all/tv/0', { name: $L('Series') })
  else if (key === 'requests' || key === 'issues') router.to('/seerr/requests', { tab: key })
}

// A Seerr card on Home's rows or Discover's, or an outside list's title the library doesn't hold.
// A list title known only by its IMDb id is found through a Seerr search.
export const openSeerrCard = async (router, it) => {
  const raw = it._seerrRaw || {}
  const type = it._seerrType
  if (type === 'shortcut') return openSeerrShortcut(router, raw.shortcut)
  if (type === 'genre') return router.to(`/seerr/browse/genre/${raw.mediaType}/${raw.genreId}`, { name: raw.genreName })
  if (type === 'studio') return router.to(`/seerr/browse/studio/movie/${raw.studioId}`, { name: raw.studioName })
  if (type === 'network') return router.to(`/seerr/browse/network/tv/${raw.networkId}`, { name: raw.networkName })
  if (it._seerrLibraryId) return router.to(`/details/${it._seerrLibraryId}`)
  const mediaType = raw.mediaType || it._seerrMediaType
  if (raw.mediaId) return router.to(`/seerr/item/${mediaType}/${raw.mediaId}`)
  let found = raw.imdbId ? await search(raw.imdbId).catch(() => null) : null
  if (!(found && found.results && found.results.length) && raw.title) found = await search(raw.title).catch(() => null)
  const match = bestSearchMatch((found && found.results) || [], mediaType)
  // shortcut: a title Seerr can't find shows a toast rather than a page of its own.
  if (!match) return toast($L('Not Available'))
  router.to(`/seerr/item/${match.mediaType === 'tv' || match.mediaType === 'movie' ? match.mediaType : mediaType}/${match.id}`)
}
