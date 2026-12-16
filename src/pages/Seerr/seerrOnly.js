// A title the library doesn't hold opens on the Details page as Seerr's details dressed up as an
// item, with the action row cut to Seerr's buttons and the trailer, one Request control for both
// quality tracks, and cast that opens as Seerr people. A title Seerr says the library holds opens as
// itself. Seerr's people and collections open the same way.
import * as seerrApi from '../../services/seerrApi.js'
import { api } from '../../services/jellyfinApi.js'
import { checkSeerr } from '../../state/seerr.js'
import { buildSeerrDetailItem } from '../../utils/seerrDetailItem.js'
import { discoverRegion } from '../../utils/seerrStreaming.js'
import { libraryIdOf } from '../../utils/seerrTarget.js'
import { loadRecord } from '../Details/load.js'
import { makeMissingCollectionItem } from '../Details/seerrMissingCollectionItems.js'
import { MEDIA_STATUS } from '../../utils/seerrStatus.js'

const HELD = [MEDIA_STATUS.AVAILABLE, MEDIA_STATUS.PARTIALLY_AVAILABLE]

// A person only Seerr knows, as a person item.
export const seerrPersonItem = (d) => ({
  Id: `seerr-person-${d.id}`,
  Name: d.name || '',
  Type: 'Person',
  Overview: d.biography || '',
  PremiereDate: d.birthday || null,
  EndDate: d.deathday || null,
  ProductionLocations: d.placeOfBirth ? [d.placeOfBirth] : [],
  ProviderIds: { Tmdb: String(d.id) },
  _externalPosterUrl: d.profilePath ? seerrApi.getImageUrl(d.profilePath, 'h632') : null,
  UserData: {},
  MediaSources: [],
  _seerrMediaId: Number(d.id),
  _seerrMediaType: 'person',
})

// The same person in the library, found by their TMDB id, so the page has their titles and Favorite.
// Seerr's biography and photo fill in where the library has none.
const libraryPerson = async (d) => {
  const found = await api.searchPeople(d.name || '', 20, 'ProviderIds').catch(() => null)
  const hit = ((found && found.Items) || []).find((p) => p.ProviderIds && String(p.ProviderIds.Tmdb) === String(d.id))
  const rec = hit ? await loadRecord(hit.Id, null) : null
  if (!rec || !rec.item) return null
  const seerr = seerrPersonItem(d)
  return { ...rec.item, Overview: rec.item.Overview || seerr.Overview, _externalPosterUrl: seerr._externalPosterUrl }
}

// A collection only Seerr knows, as a collection item whose titles are its parts. Every part shows
// whatever the missing titles setting says, and the ones the library holds don't read as missing.
export const seerrCollectionItem = (c) => {
  const parts = (c.parts || []).filter((p) => !(p.mediaInfo && p.mediaInfo.status === MEDIA_STATUS.BLOCKLISTED))
  const held = (p) => HELD.indexOf(p.mediaInfo && p.mediaInfo.status) >= 0
  return {
    Id: `seerr-collection-${c.id}`,
    Name: c.name || '',
    Type: 'BoxSet',
    Overview: c.overview || '',
    ChildCount: parts.length,
    ProviderIds: { Tmdb: String(c.id) },
    _externalPosterUrl: c.posterPath ? seerrApi.getImageUrl(c.posterPath, 'w500') : null,
    _externalBackdropUrl: c.backdropPath ? seerrApi.getImageUrl(c.backdropPath, 'w1280') : null,
    UserData: {},
    MediaSources: [],
    _seerrMediaId: Number(c.id),
    _seerrMediaType: 'collection',
    _seerrAvailable: { count: parts.filter(held).length, total: parts.length },
    _seerrParts: parts,
    _seerrTitles: parts.map((p) => ({ ...makeMissingCollectionItem(p), _seerrMissing: !held(p) })),
  }
}

// The record Details shows for /seerr/item/:mediatype/:id, where mediatype is movie, tv, person or
// collection. One Seerr has nothing to say about, such as when it isn't set up, shows as blocked,
// with no retry.
export const loadSeerrOnlyRecord = async (mediaType, mediaId) => {
  const seerr = await Promise.resolve(checkSeerr()).catch(() => null)
  if (!seerr || !seerr.available) return { blocked: true }
  if (mediaType === 'person') {
    const person = await seerrApi.getPerson(mediaId).catch((e) => console.error('[seerr] person failed', e))
    if (!person) return { blocked: true }
    return { item: (await libraryPerson(person)) || seerrPersonItem(person) }
  }
  if (mediaType === 'collection') {
    const collection = await seerrApi.getCollection(mediaId).catch((e) => console.error('[seerr] collection failed', e))
    return collection ? { item: seerrCollectionItem(collection) } : { blocked: true }
  }
  const type = mediaType === 'tv' ? 'tv' : 'movie'
  const [details, user, publicSettings] = await Promise.all([
    (type === 'tv' ? seerrApi.getTv(mediaId) : seerrApi.getMovie(mediaId)).catch(() => null),
    seerrApi.getUser().catch(() => null),
    seerrApi.getPublicSettings().catch(() => null),
  ])
  if (!details) return { blocked: true }
  const owned = libraryIdOf(details.mediaInfo)
  if (owned) return loadRecord(owned, null)
  const item = buildSeerrDetailItem(details, type, discoverRegion(user, publicSettings))
  return { item: { ...item, _seerrMediaId: Number(mediaId), _seerrMediaType: type } }
}

// The Seerr-only rules over the overlay pages/Details/seerr.js loads: with nothing owned one
// control covers both tracks (its sheet gets a quality switch when both are open), and it reads as
// the 4K request when only 4K is open.
export const seerrOnlyOverlay = (o) => {
  if (!o || !o.isActive) return o
  const hd = !!o.offersRequest
  const fourK = !!o.offersRequest4k
  return {
    ...o,
    seerrOnly: true,
    canRequestHd: hd,
    canRequest4k: fourK,
    offersRequest: hd || fourK,
    offersRequest4k: false,
    requestLabel: hd ? o.requestLabel : o.requestLabel4k,
    showsRequest: hd || fourK || !!o.canCancelHd,
    showsRequest4k: !!o.canCancel4k,
  }
}
