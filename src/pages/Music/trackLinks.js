// Mappers that build an id out of a missing value leave '', 'null' or 'undefined' behind.
const linkId = (value) => {
  const id = value == null ? '' : String(value)
  return id && id !== 'null' && id !== 'undefined' ? id : null
}

// What Now Playing can open for a track: its album first, then each artist once, the track's own
// artists before the album's. Entries without an id are left out.
export const trackLinks = (track) => {
  if (!track) return []
  const links = []
  const album = linkId(track.AlbumId)
  if (album) links.push({ kind: 'album', id: album, name: track.Album || '' })
  const seen = {}
  ;(track.ArtistItems || []).concat(track.AlbumArtists || []).forEach((artist) => {
    const id = linkId(artist && artist.Id)
    if (!id || !artist.Name || seen[id]) return
    seen[id] = true
    links.push({ kind: 'artist', id, name: artist.Name })
  })
  return links
}
