// node --conditions=browser src/pages/Details/marquee/marquee.check.mjs
import assert from 'node:assert/strict'
import { stubUnloadable } from '../../../../scripts/stubUnloadable.mjs'

stubUnloadable()
const r = await import('./marqueeRules.js')

// Films, shows, collections, people, music, playlists and books draw here, and anything else goes to Modern.
assert.ok(['Movie', 'Series', 'Season', 'Episode', 'BoxSet', 'Video', 'MusicVideo', 'Person', 'MusicAlbum', 'MusicArtist', 'Playlist', 'Book', 'AudioBook'].every(r.drawsMarquee))
assert.ok(!r.drawsMarquee('Audio') && !r.drawsMarquee('Photo') && !r.drawsMarquee('Folder'))

// The tabs each type offers, and the ones for a title only in Seerr.
assert.deepEqual(r.marqueeTabsFor('Movie'), ['main', 'extras', 'similar', 'details'])
assert.deepEqual(r.marqueeTabsFor('BoxSet'), ['main', 'people', 'details'])
assert.deepEqual(r.marqueeTabsFor('Series'), ['main'])
assert.deepEqual(r.marqueeTabsFor('Movie', true), ['main', 'similar', 'details'])
assert.deepEqual(r.marqueeTabsFor('Person'), ['main', 'movies', 'shows', 'crew', 'musicVideos', 'details'])
assert.deepEqual(r.marqueeTabsFor('Person', true), ['main', 'movies', 'shows', 'crew', 'musicVideos', 'details'])
assert.deepEqual(r.marqueeTabsFor('MusicAlbum'), ['main', 'artist', 'details'])
assert.deepEqual(r.marqueeTabsFor('Playlist'), ['main', 'details'])
assert.deepEqual(r.marqueeTabsFor('AudioBook'), ['main', 'similar', 'details'])

// A tab shows once a part that's on has something, stays once seen, and goes when all its parts are off.
const seen = new Set()
const tabs = ['main', 'extras', 'similar', 'details']
assert.deepEqual(r.marqueeVisibleTabs(tabs, { extras: [{ on: true, has: false }], similar: [{ on: true, has: true }] }, seen), ['main', 'similar'])
assert.deepEqual(r.marqueeVisibleTabs(tabs, { extras: [{ on: true, has: true }], similar: [{ on: true, has: false }] }, seen), ['main', 'extras', 'similar'])
assert.deepEqual(r.marqueeVisibleTabs(tabs, { extras: [{ on: false, has: true }], similar: [{ on: true, has: false }] }, seen), ['main', 'similar'])

// Seasons the server says are empty get no tab, and a season's episodes match by id, else by number.
assert.deepEqual(r.marqueeSeasonTabs([{ Id: 'a', ChildCount: 0 }, { Id: 'b', ChildCount: 3 }, { Id: 'c' }]).map((s) => s.Id), ['b', 'c'])
const eps = [{ Id: '1', SeasonId: 's1' }, { Id: '2', ParentIndexNumber: 2 }, { Id: '3' }, { Id: '4', SeasonId: 's2', ParentIndexNumber: 1 }]
assert.deepEqual(r.marqueeSeasonEpisodes(eps, { Id: 's1', IndexNumber: 1 }).map((e) => e.Id), ['1'])
assert.deepEqual(r.marqueeSeasonEpisodes(eps, { Id: 's2', IndexNumber: 2 }).map((e) => e.Id), ['2', '4'])

// A season opens on the episode stopped part way, else the first unwatched, else the first.
const ep = (Id, Played, PlaybackPositionTicks = 0) => ({ Id, UserData: { Played, PlaybackPositionTicks } })
assert.equal(r.marqueeDefaultPick([ep('a', true), ep('b', false), ep('c', false, 10)]).Id, 'c')
assert.equal(r.marqueeDefaultPick([ep('a', true), ep('b', false)]).Id, 'b')
assert.equal(r.marqueeDefaultPick([ep('a', true), ep('b', true)]).Id, 'a')
assert.equal(r.marqueeDefaultPick([]), null)

// The ticket's stub shows an episode's number, a film's runtime, or the episode a show's Play starts.
// The stubbed strings come back as their English keys.
assert.equal(r.marqueeEpisodeTitle({ IndexNumber: 4, Name: 'Pilot' }), 'E4 · Pilot')
assert.equal(r.marqueeStub({ Type: 'Episode', ParentIndexNumber: 2, IndexNumber: 3 }), 'S2:E3')
assert.equal(r.marqueeStub({ Type: 'Episode' }, { runtime: '42m' }), '42m')
assert.equal(r.marqueeStub({ Type: 'Movie' }, { runtime: '1h 52m' }), '1h 52m')
assert.equal(r.marqueeStub({ Type: 'Series' }, { next: { ParentIndexNumber: 2, IndexNumber: 3 } }), 'S2:E3')
assert.equal(r.marqueeStub({ Type: 'Series' }), null)

// A collection counts its films, and says which one it's on once part way through.
const films = [ep('a', true), ep('b', false), ep('c', false)]
assert.equal(r.marqueeFilmStub(films, films[1]), '2 of 3')
assert.equal(r.marqueeFilmCount(1), '1 film')
assert.equal(r.marqueeFilmStub([ep('a', false), ep('b', false)], null), r.marqueeFilmCount(2))
assert.equal(r.marqueeFilmStub([], null), null)

// Coming soon shows only for a date still ahead.
assert.ok(r.marqueeComingSoon({ PremiereDate: '2999-01-01T00:00:00Z' }))
assert.ok(!r.marqueeComingSoon({ PremiereDate: '2001-01-01T00:00:00Z' }) && !r.marqueeComingSoon({}))

// A title only in Seerr puts its request's quality on the stub and a status line beside the strip.
const seerr = { details: { mediaInfo: { requests: [{ status: 2, is4k: true, createdAt: '2026-11-28T10:00:00Z' }] } } }
assert.equal(r.marqueeSeerrStub(seerr), '4K')
assert.equal(r.marqueeSeerrStub({ details: { mediaInfo: { requests: [{ status: 3 }] } } }), null)
const parts = r.marqueeSeerrStatusParts(seerr, { pills: false, status: 'Pending', date: () => 'Nov 28' })
assert.deepEqual(parts, ['Not in your library', 'Requested Nov 28', 'Pending'])
assert.equal(r.marqueeSeerrStatusParts(seerr, { pills: true, status: 'Pending', date: () => 'Nov 28' }).length, 1)

// The bulbs sit inside the pill, about 12px apart and never fewer than 8, the first on the top edge.
const pts = r.bulbPoints(144, 54, 27)
assert.ok(pts.length >= 8)
assert.ok(pts.every((p) => p.x >= 7.5 - 0.01 && p.x <= 144 - 7.5 + 0.01 && p.y >= 7.5 - 0.01 && p.y <= 54 - 7.5 + 0.01))
assert.equal(pts[0].y, 7.5)
assert.equal(r.bulbPoints(10, 10, 5).length, 0)
assert.ok(r.bulbPoints(144, 54, 0).every((p) => !isNaN(p.x) && !isNaN(p.y)))
// A chase lights its head and fades a tail over dim bulbs. The last lap leaves the passed bulbs lit.
assert.equal(r.bulbAlpha(5, 5.2, 30, true).head, true)
assert.equal(r.bulbAlpha(20, 5.2, 30, true).alpha, r.BULB_DIM)
assert.equal(r.bulbAlpha(2, 5.2, 30, false).alpha, r.BULB_LIT)
assert.equal(r.bulbAlpha(9, 5.2, 30, false).alpha, r.BULB_DIM)

// The kicker and its count, by type.
assert.equal(r.marqueeKicker({ Type: 'Book' }), 'Now reading')
assert.equal(r.marqueeKicker({ Type: 'MusicAlbum' }), 'Now Playing')
assert.equal(r.marqueeKicker({ Type: 'Person' }), '')
assert.equal(r.marqueeKicker({ Type: 'Movie', PremiereDate: '2999-01-01T00:00:00Z' }), 'Coming soon')
assert.equal(r.marqueeKickerNote('Person', { titles: 1 }), 'In 1 title')
assert.equal(r.marqueeKickerNote('Playlist', { items: 0 }), '')

// An album's stub shows the track it resumes on, else its track count, and a book's shows its percent.
const tracks = [ep('t1', true), ep('t2', false, 50), ep('t3', false)]
assert.equal(r.marqueeAlbumResumeIndex(tracks), 1)
assert.equal(r.marqueeMusicStub({ Type: 'MusicAlbum', UserData: { PlayedPercentage: 40 } }, { tracks }), 'Track {number}'.replace('{number}', 2))
assert.equal(r.marqueeMusicStub({ Type: 'MusicAlbum', UserData: {} }, { tracks }), '{count} tracks'.replace('{count}', 3))
assert.equal(r.marqueeMusicStub({ Type: 'MusicArtist' }, { albums: [] }), null)
assert.equal(r.marqueeAlbumCurrent({ UserData: { PlayedPercentage: 40 } }, tracks), 1)
assert.equal(r.marqueeAlbumCurrent({ UserData: {} }, tracks), -1)

assert.equal(r.marqueeEntryLine({ Type: 'Movie', ProductionYear: 2001 }), 'Movie · 2001')
assert.equal(r.marqueeEntryLine({ Type: 'Episode', SeriesName: 'Bluey', ParentIndexNumber: 2, IndexNumber: 5 }), 'Bluey · S2:E5')
assert.equal(r.marqueeEntryLine({ Type: 'Episode', SeriesName: 'Bluey', IndexNumber: 5 }), 'Bluey · E5')
assert.equal(r.marqueeEntryLine({ Type: 'Audio', AlbumArtist: 'Low', Album: 'Things We Lost' }), 'Low · Things We Lost')
assert.equal(r.marqueeEntryLine({ Type: 'Audio' }), '')
assert.equal(r.marqueeEntryAspect({ Type: 'Movie' }), 2 / 3)
assert.equal(r.marqueeEntryAspect({ Type: 'Episode' }), 16 / 9)
assert.equal(r.marqueeEntryAspect({ Type: 'Audio' }), 1)
assert.equal(r.marqueeStub({ Type: 'Book', UserData: { PlayedPercentage: 99.7 } }), '99%')
assert.equal(r.marqueeStub({ Type: 'Book', UserData: { PlayedPercentage: 100 } }), null)
assert.deepEqual(r.marqueePlaylistKinds([{ Type: 'Movie' }, { Type: 'Audio' }, { Type: 'Audio' }]), ['1 film', '{count} tracks'.replace('{count}', 2)])

// The lines under a cover's title.
assert.deepEqual(r.marqueeAlbumArtist({ AlbumArtists: [{ Id: 'a', Name: ' Low ' }] }), { id: 'a', name: 'Low' })
assert.equal(r.marqueeAlbumArtist({ Artists: ['Low'] }).id, null)
assert.equal(r.marqueeArtistLine({ ProductionLocations: ['Duluth'], PremiereDate: '1993-06-01T00:00:00Z', EndDate: '2022-01-01T00:00:00Z' }), 'Duluth · 1993–2022')
const person = { PremiereDate: '1956-07-09T00:00:00Z', ProductionLocations: ['Concord'] }
const line = r.marqueePersonLine(person, { birthplace: true, date: () => 'Jul 9, 1956', now: new Date('2026-07-08T00:00:00Z') })
assert.equal(line, 'Born {date}'.replace('{date}', 'Jul 9, 1956') + ' · ' + 'Age {age}'.replace('{age}', 69) + ' · Concord')
const credits = [{ Type: 'Movie' }, { Type: 'Episode', SeriesId: 's' }, { Type: 'MusicVideo' }]
assert.equal(r.marqueePersonTitles(credits, false).length, 1)
assert.equal(r.marqueePersonTitleCount(credits, [{ SeriesId: 's' }, { SeriesId: 's' }], true), 3)
const seerrCards = [
  { Id: 'a', _seerrMediaType: 'movie', mediaInfo: { status: 5 } },
  { Id: 'b', _seerrMediaType: 'movie', mediaInfo: {} },
  { Id: 'c', _seerrMediaType: 'tv', mediaInfo: { status: 3 } },
]
assert.deepEqual(r.marqueeSeerrCredits(seerrCards, 'movie').map((c) => c.Id), ['b'])
assert.deepEqual(r.marqueeSeerrCredits(seerrCards, 'tv').map((c) => c.Id), ['c'])

// A collection's row goes in Play's order, with a show at its first episode there.
const film = (Id, ProductionYear) => ({ Id, ProductionYear })
const inBox = [film('m1', 2001), film('show', 2005), film('m2', 1999)]
const play = { followsPlay: true, sort: 'custom', index: ['m2', 'e2', 'm1', 'e1'], entries: [{ id: 'm1' }, { id: 'm2' }, { id: 'e1', seriesId: 'show' }, { id: 'e2', seriesId: 'show' }] }
const filmIds = (missing, opts) => r.marqueeCollectionFilms(inBox, missing, opts).map((f) => f.Id)
assert.deepEqual(filmIds([], play), ['m2', 'show', 'm1'])
assert.deepEqual(filmIds([], { ...play, followsPlay: false }), ['m1', 'show', 'm2'])
// The missing titles go last, or in by release date while the row is in release order.
assert.deepEqual(filmIds([film('new', 2000)], play), ['m2', 'show', 'm1', 'new'])
assert.deepEqual(filmIds([film('new', 2000)], { ...play, sort: 'releaseAscending', index: ['m2', 'm1', 'e1'] }), ['m2', 'new', 'm1', 'show'])
assert.deepEqual(filmIds([film('new', 2000)], { followsPlay: false, sort: 'custom' }), ['new', 'm1', 'show', 'm2'])

// A show's page takes where to open once, and only its own.
r.setMarqueeOpenOn({ seriesId: 'show', seasonId: 's2', episodeId: 'e5' })
assert.equal(r.takeMarqueeOpenOn('other'), null)
assert.equal(r.takeMarqueeOpenOn('show').episodeId, 'e5')
assert.equal(r.takeMarqueeOpenOn('show'), null)
console.log('marquee ok')
