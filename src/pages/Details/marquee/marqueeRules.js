// These are the Marquee rules that don't need drawing, kept apart so the check file can test them.
import $L from '../../../services/i18n.js'
import { MEDIA_STATUS, REQUEST_STATUS } from '../../../utils/seerrStatus.js'
import { authorOf, seriesLine } from '../../../ui/components/books/bookScreens.js'
import { episodeNumberText, seasonEpisodeCode } from '../../../utils/episodeLabel.js'
import { orderItemsByIds } from '../collectionPlaylist.js'
import { mergeMissingByReleaseOrder } from '../seerrMissingCollectionItems.js'
import { DEFAULT_SORT, SORT_RELEASE_ASCENDING } from '../nouveau/nouveauCollectionSort.js'

// Every other type (a track, a photo, a folder, a channel or a recording) opens on Modern, which
// lays those out already.
const MARQUEE_TYPES = ['Movie', 'Video', 'MusicVideo', 'Series', 'Season', 'Episode', 'BoxSet', 'Person', 'MusicAlbum', 'MusicArtist', 'Playlist', 'Book', 'AudioBook']
export const drawsMarquee = (type) => MARQUEE_TYPES.indexOf(type) >= 0

// The strip holds at most six buttons, counting the ticket and More. The viewer's own count can lower
// that but never lift it.
export const MARQUEE_BUTTON_CAP = 6

// The cast and crew sit on the first tab, except on a collection, whose first tab holds its films.
// A show's seasons are tabs of their own after these.
export const marqueeTabsFor = (type, seerrOnly) => {
  if (type === 'Person') return ['main', 'movies', 'shows', 'crew', 'musicVideos', 'details']
  if (seerrOnly) return ['main', 'similar', 'details']
  if (type === 'Movie' || type === 'Video' || type === 'MusicVideo') return ['main', 'extras', 'similar', 'details']
  if (type === 'BoxSet') return ['main', 'people', 'details']
  // A book's series and an audiobook's chapters sit on the first tab, and so do an artist's albums.
  if (type === 'Book' || type === 'AudioBook' || type === 'MusicArtist') return ['main', 'similar', 'details']
  if (type === 'MusicAlbum') return ['main', 'artist', 'details']
  if (type === 'Playlist') return ['main', 'details']
  return ['main']
}

// The first tab always shows. Another shows once a part of it that's on has something, and stays
// after that even if it empties, so tabs don't jump about. It goes only when every part is off.
// `parts` maps a tab to [{on, has}], and `seen` remembers the tabs that had something.
export const marqueeVisibleTabs = (tabs, parts, seen) =>
  tabs.filter((tab, i) => {
    if (i === 0) return true
    const own = parts[tab] || []
    if (own.some((p) => p.on && p.has)) seen.add(tab)
    return own.some((p) => p.on) && seen.has(tab)
  })

export const marqueeTabLabel = (tab, type) => {
  if (tab === 'main') {
    if (type === 'Movie') return $L('Movie')
    if (type === 'Video' || type === 'MusicVideo') return $L('Video')
    if (type === 'Series') return $L('Series')
    if (type === 'BoxSet') return $L('Collection')
    return { Book: $L('Book'), AudioBook: $L('Audiobook'), MusicAlbum: $L('Album'), MusicArtist: $L('Artist'), Playlist: $L('Playlist'), Person: $L('Person') }[type] || $L('Overview')
  }
  return {
    people: $L('Cast & Crew'), extras: $L('Extras'), similar: $L('Similar'), details: $L('Details'), artist: $L('Artist'), movies: $L('Movies'),
    shows: $L('Series'), crew: $L('Crew'), musicVideos: $L('Music Videos'),
  }[tab] || ''
}

// Books, music, playlists and people put a cover beside a big title in place of a logo.
export const marqueeHasCover = (type) => ['Book', 'AudioBook', 'MusicAlbum', 'MusicArtist', 'Playlist', 'Person'].indexOf(type) >= 0

// The kicker is the word over the title. A person has none.
export const marqueeKicker = (item, now) => {
  const t = item && item.Type
  if (t === 'Person') return ''
  if (t === 'Book') return $L('Now reading')
  if (t === 'AudioBook' || t === 'MusicAlbum' || t === 'MusicArtist' || t === 'Playlist') return $L('Now Playing')
  return marqueeComingSoon(item, now) ? $L('Coming soon') : $L('Now showing')
}

const counted = (n, one, many) => (n === 1 ? $L(one) : $L(many).replace('{count}', n))

// The count after the kicker, like a collection's films or the titles a person is in. It's empty when
// there's nothing to count.
export const marqueeKickerNote = (type, { films = 0, albums = 0, items = 0, titles = 0 } = {}) => {
  if (type === 'BoxSet' && films) return marqueeFilmCount(films)
  if (type === 'MusicArtist' && albums) return counted(albums, '1 album', '{count} albums')
  if (type === 'Playlist' && items) return counted(items, '1 item', '{count} items')
  if (type === 'Person' && titles) return counted(titles, 'In 1 title', 'In {count} titles')
  return ''
}

// Every season the server lists gets a tab, except those it says hold no episodes.
export const marqueeSeasonTabs = (seasons) => (seasons || []).filter((s) => s.ChildCount !== 0)

// Picks a season's episodes out of the whole show's, matching by season id, or by season number for
// an episode filed without one. An episode with neither goes in no season.
export const marqueeSeasonEpisodes = (all, season) =>
  (all || []).filter((e) => (e.SeasonId ? e.SeasonId === season.Id : e.ParentIndexNumber != null && e.ParentIndexNumber === season.IndexNumber))

const played = (e) => Boolean(e.UserData && e.UserData.Played)
const started = (e) => Boolean(e.UserData && e.UserData.PlaybackPositionTicks > 0)

// A season opens on the episode stopped part way, else the first one not watched, else the first,
// which then reads Replay.
export const marqueeDefaultPick = (episodes) => {
  if (!episodes || !episodes.length) return null
  return episodes.find((e) => !played(e) && started(e)) || episodes.find((e) => !played(e)) || episodes[0]
}

// An episode card's title reads "E3 · Name".
export const marqueeEpisodeTitle = (e) => (e.IndexNumber != null ? `${$L('E{episode}').replace('{episode}', episodeNumberText(e))} · ${e.Name || ''}` : e.Name || '')

// The ticket's stub shows a film's runtime, an episode's number, or for a show or season the episode
// Play starts. `runtime` is the item's runtime already formatted.
export const marqueeStub = (item, { next, runtime } = {}) => {
  const t = item && item.Type
  if (t === 'Episode') return seasonEpisodeCode(item) || runtime || null
  if (t === 'Movie' || t === 'Video' || t === 'MusicVideo' || t === 'AudioBook') return runtime || null
  if (t === 'Series' || t === 'Season') return seasonEpisodeCode(next) || null
  if (t === 'Book') {
    const pct = (item.UserData && item.UserData.PlayedPercentage) || 0
    // Rounding never reads 0% or 100% on a book still being read.
    return pct > 0 && pct < 100 ? `${Math.min(99, Math.max(1, Math.round(pct)))}%` : null
  }
  return null
}

// An album's Play resumes on the first track that's started and not finished, or -1 when there's none.
export const marqueeAlbumResumeIndex = (tracks) =>
  (tracks || []).findIndex((x) => !played(x) && (started(x) || ((x.UserData && x.UserData.PlayedPercentage) || 0) > 0))

// The line under a playlist entry's title: a film's year, an episode's show and number, a track's
// artist and album.
export const marqueeEntryLine = (item) => {
  const t = item && item.Type
  const year = item && item.ProductionYear ? String(item.ProductionYear) : ''
  let parts
  if (t === 'Movie') parts = [$L('Movie'), year]
  else if (t === 'Episode') parts = [item.SeriesName || '', seasonEpisodeCode(item) || (item.IndexNumber != null ? $L('E{episode}').replace('{episode}', episodeNumberText(item)) : '')]
  else if (t === 'Audio') parts = [(marqueeAlbumArtist(item) || {}).name || '', item.Album || '']
  else parts = [year]
  return parts.filter(Boolean).join(' · ')
}

// The shape of a playlist entry's thumbnail, width over height.
export const marqueeEntryAspect = (item) => {
  const t = item && item.Type
  if (t === 'Movie' || t === 'Series' || t === 'BoxSet') return 2 / 3
  if (t === 'Episode' || t === 'Video' || t === 'MusicVideo' || t === 'TvChannel') return 16 / 9
  return 1
}

// The track an album that's been started resumes on, marked in its list, or -1.
export const marqueeAlbumCurrent = (album, tracks) => {
  const ud = (album && album.UserData) || {}
  return ud.PlaybackPositionTicks > 0 || ud.PlayedPercentage > 0 ? marqueeAlbumResumeIndex(tracks) : -1
}

// On a music or playlist page the stub shows the track an album resumes on or its track count, an
// artist's album count, or a playlist's item count.
export const marqueeMusicStub = (item, { tracks = [], albums = [] } = {}) => {
  const t = item && item.Type
  if (t === 'MusicAlbum') {
    if (!tracks.length) return null
    const at = marqueeAlbumCurrent(item, tracks)
    return at >= 0 ? $L('Track {number}').replace('{number}', at + 1) : counted(tracks.length, '1 track', '{count} tracks')
  }
  if (t === 'MusicArtist') return albums.length ? counted(albums.length, '1 album', '{count} albums') : null
  if (t === 'Playlist') return tracks.length ? counted(tracks.length, '1 item', '{count} items') : null
  return null
}

// Counts what a playlist holds by kind, films then episodes then tracks.
export const marqueePlaylistKinds = (items) => {
  const n = (type) => (items || []).filter((x) => x.Type === type).length
  const films = n('Movie')
  const episodes = n('Episode')
  const tracks = n('Audio')
  return [films ? marqueeFilmCount(films) : '', episodes ? counted(episodes, '1 episode', '{count} episodes') : '', tracks ? counted(tracks, '1 track', '{count} tracks') : ''].filter(Boolean)
}

// An album's or a track's artist is its first album artist, else its first artist.
export const marqueeAlbumArtist = (item) => {
  const lists = [item.AlbumArtists, item.ArtistItems]
  for (let i = 0; i < lists.length; i++) {
    const found = (lists[i] || []).find((a) => a && String(a.Name || '').trim())
    if (found) return { id: found.Id || null, name: String(found.Name).trim() }
  }
  const named = String(item.AlbumArtist || (item.Artists || [])[0] || '').trim()
  return named ? { id: null, name: named } : null
}

const yearOf = (date) => {
  const at = date ? new Date(date) : null
  return at && !isNaN(at.getTime()) ? at.getUTCFullYear() : null
}

// Where an artist is from and the years they were active.
export const marqueeArtistLine = (artist) => {
  const start = yearOf(artist.PremiereDate) || artist.ProductionYear || null
  const end = yearOf(artist.EndDate)
  const years = start ? (end && end !== start ? `${start}–${end}` : String(start)) : ''
  return [(artist.ProductionLocations || [])[0] || '', years].filter(Boolean).join(' · ')
}

// The line under a cover's title shows an album's artist, an artist's line, or a book's author and series.
export const marqueeByline = (item) => {
  const t = item.Type
  if (t === 'MusicAlbum') return (marqueeAlbumArtist(item) || {}).name || ''
  if (t === 'MusicArtist') return marqueeArtistLine(item)
  if (t === 'Playlist') return $L('Playlist')
  if (t === 'Book' || t === 'AudioBook') return [authorOf(item), t === 'Book' ? seriesLine(item) : ''].filter(Boolean).join(' · ')
  return ''
}

// The line under a person's name shows when they were born, when they died or their age, and where
// they were born. `date` formats a date.
export const marqueePersonLine = (person, { birthplace, date, now = new Date() }) => {
  const birth = person.PremiereDate ? new Date(person.PremiereDate) : null
  const death = person.EndDate ? new Date(person.EndDate) : null
  const born = birth && !isNaN(birth.getTime()) ? birth : null
  const died = death && !isNaN(death.getTime()) ? death : null
  let age = 0
  if (born && !died) {
    age = now.getUTCFullYear() - born.getUTCFullYear()
    if (now.getUTCMonth() < born.getUTCMonth() || (now.getUTCMonth() === born.getUTCMonth() && now.getUTCDate() < born.getUTCDate())) age--
  }
  const place = birthplace ? String((person.ProductionLocations || [])[0] || '').trim() : ''
  return [
    born ? $L('Born {date}').replace('{date}', date(born)) : '',
    died ? $L('Died {date}').replace('{date}', date(died)) : '',
    age > 0 ? $L('Age {age}').replace('{age}', age) : '',
    place,
  ].filter(Boolean).join(' · ')
}

// A person's first tab holds their titles except guest episodes, and music videos only when that
// section is on.
export const marqueePersonTitles = (filmography, musicVideos) =>
  (filmography || []).filter((x) => x.Type !== 'Episode' && (x.Type !== 'MusicVideo' || musicVideos))

// The kicker's "In N titles" counts the first tab's titles plus each show they only guest on, once.
export const marqueePersonTitleCount = (filmography, guests, musicVideos) =>
  marqueePersonTitles(filmography, musicVideos).length + new Set((guests || []).map((e) => e.SeriesId || e.Id)).size

// Keeps a person's Seerr cards of one kind ('movie' or 'tv') that the library doesn't have yet.
export const marqueeSeerrCredits = (cards, mediaType) =>
  (cards || []).filter((c) => c._seerrMediaType === mediaType && !(c.mediaInfo && c.mediaInfo.status === MEDIA_STATUS.AVAILABLE))

// A collection's titles for its row. The library's go in the order Play takes them, a show at its first
// episode, while `followsPlay` is on. The missing ones slot in by release date when the row is in release
// order, and go last otherwise.
export const marqueeCollectionFilms = (owned, missing, { followsPlay, sort, index = [], entries = [] }) => {
  let films = owned
  if (followsPlay && index.length) {
    const seriesOf = {}
    entries.forEach((e) => (seriesOf[e.id] = e.seriesId))
    const placed = {}
    const ids = []
    index.forEach((id) => {
      const series = seriesOf[id]
      if (series && !placed[series]) {
        placed[series] = true
        ids.push(series)
      }
      ids.push(id)
    })
    films = orderItemsByIds(owned, ids)
  }
  return !followsPlay || sort === DEFAULT_SORT || sort === SORT_RELEASE_ASCENDING ? mergeMissingByReleaseOrder(films, missing) : films.concat(missing)
}

// A collection's stub reads "2 of 5" while part way through it, else how many films it holds.
export const marqueeFilmStub = (owned, next) => {
  if (!owned.length) return null
  const allWatched = owned.every(played) && !owned.some(started)
  const noneStarted = owned.every((f) => !played(f) && !started(f))
  const at = next ? owned.findIndex((f) => f.Id === next.Id) : -1
  if (!allWatched && !noneStarted && at >= 0) return $L('{position} of {count}').replace('{position}', at + 1).replace('{count}', owned.length)
  return marqueeFilmCount(owned.length)
}

export const marqueeFilmCount = (n) => (n === 1 ? $L('1 film') : $L('{count} films').replace('{count}', n))

// Whether a title isn't out yet, so its kicker says Coming soon.
export const marqueeComingSoon = (item, now = Date.now()) => {
  const at = item && item.PremiereDate ? Date.parse(item.PremiereDate) : NaN
  return !isNaN(at) && at > now
}

// A title only in Seerr follows its active request, else its first one. A 4K request counts when it's
// the only one asked for.
const isActive = (r) => r.status === REQUEST_STATUS.PENDING || r.status === REQUEST_STATUS.APPROVED
const requestOf = (seerr) => {
  const requests = (seerr && seerr.details && seerr.details.mediaInfo && seerr.details.mediaInfo.requests) || []
  return requests.filter(isActive)[0] || requests[0] || null
}

// On a title only in Seerr the stub shows the quality asked for once it's requested.
export const marqueeSeerrStub = (seerr) => {
  const request = requestOf(seerr)
  if (!request || !isActive(request)) return null
  return request.is4k ? $L('4K') : $L('HD')
}

// The line beside the strip of a title only in Seerr, like "Not in your library · Requested Nov 28 ·
// Pending". With `pills` the Seerr pill already says where it stands, so only the date stays. `status`
// is the title's status in words, and `date` formats a request's date.
export const marqueeSeerrStatusParts = (seerr, { pills, status, date }) => {
  const request = requestOf(seerr)
  const asked = request && request.createdAt ? new Date(request.createdAt) : null
  const out = []
  if (!pills) out.push($L('Not in your library'))
  if (asked && !isNaN(asked.getTime())) out.push($L('Requested {date}').replace('{date}', date(asked)))
  if (!pills && status && status !== $L('Not Requested')) out.push(status)
  return out
}

// Places bulbs just inside the edge of a `w` by `h` pill with corner radius `r`. Their centers go
// clockwise from where the top left corner ends, about `spacing` apart and never fewer than 8.
export const bulbPoints = (w, h, r, { inset = 7.5, spacing = 12 } = {}) => {
  const x0 = inset
  const y0 = inset
  const iw = w - 2 * inset
  const ih = h - 2 * inset
  if (iw <= 0 || ih <= 0) return []
  const rr = Math.max(0, Math.min(r - inset, iw / 2, ih / 2))
  const sx = iw - 2 * rr
  const sy = ih - 2 * rr
  const arc = (Math.PI / 2) * rr
  const corner = (cx, cy, a) => [cx + rr * Math.cos(a), cy + rr * Math.sin(a)]
  // The track is split into straight runs and quarter arcs, going clockwise from the top edge.
  const segs = [
    { len: sx, at: (d) => [x0 + rr + d, y0] },
    { len: arc, at: (d) => corner(x0 + iw - rr, y0 + rr, -Math.PI / 2 + d / rr) },
    { len: sy, at: (d) => [x0 + iw, y0 + rr + d] },
    { len: arc, at: (d) => corner(x0 + iw - rr, y0 + ih - rr, d / rr) },
    { len: sx, at: (d) => [x0 + iw - rr - d, y0 + ih] },
    { len: arc, at: (d) => corner(x0 + rr, y0 + ih - rr, Math.PI / 2 + d / rr) },
    { len: sy, at: (d) => [x0, y0 + ih - rr - d] },
    { len: arc, at: (d) => corner(x0 + rr, y0 + rr, Math.PI + d / rr) },
  ]
  const total = segs.reduce((sum, s) => sum + s.len, 0)
  const count = Math.max(8, Math.round(total / spacing))
  const step = total / count
  const out = []
  for (let i = 0; i < count; i++) {
    let d = i * step
    let seg = 0
    while (seg < segs.length - 1 && d > segs[seg].len) {
      d -= segs[seg].len
      seg++
    }
    const [x, y] = segs[seg].at(Math.min(d, segs[seg].len))
    out.push({ x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100 })
  }
  return out
}

// Works out how bright each bulb is when the head is `head` bulbs into a lap. A chase runs a lit head
// with a fading tail over dim bulbs, and the last lap lights each bulb as the head passes it.
export const BULB_DIM = 0.22
export const BULB_LIT = 0.82
const TAIL = 4
export const bulbAlpha = (i, head, count, chasing) => {
  const behind = head - i
  if (chasing) {
    const distance = ((behind % count) + count) % count
    return { alpha: distance < TAIL ? 1 - ((1 - BULB_DIM) * distance) / TAIL : BULB_DIM, head: distance < 1 }
  }
  const isHead = behind >= 0 && behind < 1
  return { alpha: behind < 0 ? BULB_DIM : isHead ? 1 : BULB_LIT, head: isHead }
}

// A season or episode page opens as its show's page, on its season with it picked. Where to open
// is kept here rather than in the route, and the show's page takes it once.
const marqueeServerKey = (server) => (server && (server._serverId || server._serverUrl || server.serverId || server.serverUrl)) || ''
let pendingOpen = null
export const setMarqueeOpenOn = (on) => {
  pendingOpen = on ? { ...on, serverKey: marqueeServerKey(on.server) } : null
}
export const takeMarqueeOpenOn = (seriesId, server) => {
  const on = pendingOpen
  if (!on || on.seriesId !== seriesId || on.serverKey !== marqueeServerKey(server)) return null
  pendingOpen = null
  return on
}
