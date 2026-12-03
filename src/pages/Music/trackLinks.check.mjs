// Self-check for the Now Playing album and artist links: node src/pages/Music/trackLinks.check.mjs
import assert from 'node:assert/strict'
import { trackLinks } from './trackLinks.js'

const ids = (track) => trackLinks(track).map((l) => l.kind + ':' + l.id)

assert.deepEqual(trackLinks(null), [])
assert.deepEqual(
  ids({
    AlbumId: 'al1',
    Album: 'Blue',
    ArtistItems: [{ Id: 'ar2', Name: 'Guest' }, { Id: 'ar1', Name: 'Band' }],
    AlbumArtists: [{ Id: 'ar1', Name: 'Band' }],
  }),
  ['album:al1', 'artist:ar2', 'artist:ar1'],
  'album first, then the track artists, each artist once'
)
assert.equal(trackLinks({ AlbumId: 'al1', Album: 'Blue' })[0].name, 'Blue')

// Plex builds ids with String(), so a missing key turns into text.
assert.deepEqual(ids({ AlbumId: 'undefined', AlbumArtists: [{ Name: 'Band', Id: 'undefined' }] }), [])
assert.deepEqual(ids({ AlbumId: 'null', ArtistItems: [{ Id: '', Name: 'X' }, { Id: 'ar1', Name: '' }, null] }), [])
assert.deepEqual(ids({ AlbumId: 7 }), ['album:7'])

console.log('trackLinks checks passed')
