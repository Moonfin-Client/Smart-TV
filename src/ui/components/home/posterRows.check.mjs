// A Poster image type on Continue Watching or Next Up, set on the row or on All rows, turns their cards
// into posters, and an episode on Home's poster card shows its series poster, as Core does.
//   node --conditions=browser src/ui/components/home/posterRows.check.mjs
import assert from 'node:assert/strict'
import { stubUnloadable } from '../../../../scripts/stubUnloadable.mjs'

stubUnloadable()
const { rowCardType, rowPeekHeight } = await import('./rowPeek.js')
const { classicCard, shapeRow } = await import('./cards.js')
const { episodeArtwork } = await import('./cardArtwork.js')

const classic = { homeRowsStyle: 'v1', homeRowsImageType: 'poster', homeRowsPosterSize: 'default' }
const continueRow = { id: 'continue-nextup', type: 'landscape' }

// A Poster set on the row itself, on either half of the merged row, or on All rows makes the cards posters.
assert.equal(rowCardType({ id: 'resume', type: 'landscape' }, { ...classic, homeRowImageTypes: { resume: 'poster' } }), 'portrait')
assert.equal(rowCardType({ id: 'nextup', type: 'landscape' }, { ...classic, homeRowImageTypes: { nextup: 'poster' } }), 'portrait')
assert.equal(rowCardType(continueRow, { ...classic, homeRowImageTypes: { nextup: 'poster' } }), 'portrait')
assert.equal(rowCardType(continueRow, classic), 'portrait')
assert.equal(rowCardType(continueRow, { ...classic, homeRowsImageType: undefined }), 'portrait')
assert.equal(rowCardType({ id: 'resume', type: 'landscape' }, classic), 'portrait')
// The rows stay wide under another image type, on All rows or the row, or in Modern rows.
assert.equal(rowCardType(continueRow, { ...classic, homeRowsImageType: 'thumb' }), 'landscape')
assert.equal(rowCardType({ id: 'nextup', type: 'landscape' }, { ...classic, homeRowImageTypes: { nextup: 'backdrop' } }), 'landscape')
assert.equal(rowCardType(continueRow, { ...classic, homeRowImageTypes: { resume: 'thumb', nextup: 'poster' } }), 'landscape')
assert.equal(rowCardType(continueRow, { ...classic, homeRowsStyle: 'v2', homeRowImageTypes: { resume: 'poster' } }), 'landscape')
assert.equal(rowCardType(continueRow, { ...classic, homeRowsStyle: 'v2' }), 'landscape')
// Other rows keep their own type.
assert.equal(rowCardType({ id: 'favoriteEpisodes', type: 'landscape' }, { ...classic, homeRowImageTypes: { favoriteEpisodes: 'poster' } }), 'landscape')
assert.equal(rowCardType({ id: 'latest-movies', isLatestRow: true, type: 'portrait' }, classic), 'portrait')
// The media bar's peek shows half of a poster card: 69 + 360 / 2.
const peek = { ...classic, mediaBarRowPeek: true, featuredBarStyle: 'fullscreen' }
assert.equal(rowPeekHeight({ ...peek, homeRowImageTypes: { resume: 'poster' } }, { id: 'resume', type: 'landscape' }), 249)
assert.equal(rowPeekHeight(peek, { id: 'resume', type: 'landscape' }), 249)
assert.equal(rowPeekHeight({ ...peek, homeRowsImageType: 'thumb' }, { id: 'resume', type: 'landscape' }), 177)

const movie = { _serverUrl: 'http://server', Id: 'm1', Type: 'Movie', Name: 'Film', ImageTags: { Primary: 'p' } }
const look = { style: 'classic' }
const cardsOf = (s) => shapeRow({ id: 'resume', key: 'resume', type: 'landscape', items: [movie] }, look, s).cards
const posterCard = cardsOf({ ...classic, homeRowImageTypes: { resume: 'poster' } })[0]
assert.ok(posterCard.h > posterCard.w, `poster card is ${posterCard.w}x${posterCard.h}`)
const allPosterCard = cardsOf(classic)[0]
assert.ok(allPosterCard.h > allPosterCard.w, `All rows poster card is ${allPosterCard.w}x${allPosterCard.h}`)
const wideCard = cardsOf({ ...classic, homeRowsImageType: 'thumb' })[0]
assert.ok(wideCard.w > wideCard.h, `wide card is ${wideCard.w}x${wideCard.h}`)

// An episode on a Home poster card shows its series poster, or the season poster the server named, else its still.
const episode = { _serverUrl: 'http://server', Id: 'e1', Type: 'Episode', Name: 'Pilot', SeriesId: 's1', SeriesPrimaryImageTag: 'tag', ImageTags: { Primary: 'still' } }
const image = (it, opts = {}) => classicCard(it, 0, { s: classic, cardType: 'portrait', imageType: 'poster', ...opts }).image
assert.match(image(episode), /\/Items\/s1\/Images\/Primary/)
const noSeriesPoster = { ...episode, SeriesPrimaryImageTag: undefined }
assert.match(image({ ...noSeriesPoster, ParentPrimaryImageItemId: 'season1', ParentPrimaryImageTag: 'st' }), /\/Items\/season1\/Images\/Primary\?.*tag=st/)
assert.match(image(noSeriesPoster), /\/Items\/e1\/Images\/Primary/)
// With Display Series Thumbnails on, a Continue Watching episode under All rows' Poster gets a poster card for its
// series poster, never a wide card that stretches it.
const seriesThumbs = { ...classic, useSeriesThumbnails: true }
const resumeEpisode = shapeRow({ id: 'resume', key: 'resume', type: 'landscape', items: [episode] }, look, seriesThumbs).cards[0]
assert.ok(resumeEpisode.h > resumeEpisode.w, `episode card is ${resumeEpisode.w}x${resumeEpisode.h}`)
assert.match(resumeEpisode.image, /\/Items\/s1\/Images\/Primary/)
// A row that stays wide under Poster shows the series' wide art there instead of stretching its poster.
const favEpisode = shapeRow({ id: 'favoriteEpisodes', key: 'favoriteEpisodes', type: 'landscape', items: [{ ...episode, ParentBackdropItemId: 's1', ParentBackdropImageTags: ['bd'] }] }, look, seriesThumbs).cards[0]
assert.ok(favEpisode.w > favEpisode.h, `favorite episode card is ${favEpisode.w}x${favEpisode.h}`)
assert.match(favEpisode.image, /\/Items\/s1\/Images\/Backdrop/)
// With no other art it still takes the season poster the server named.
const seasonOnly = { ...noSeriesPoster, ImageTags: {}, ParentPrimaryImageItemId: 'season1', ParentPrimaryImageTag: 'st' }
assert.match(image(seasonOnly, { cardType: 'landscape' }), /\/Items\/season1\/Images\/Primary/)
// A wide card and a poster card off Home keep the episode still.
assert.match(image(episode, { cardType: 'landscape', imageType: 'thumb' }), /\/Items\/e1\/Images\/Primary/)
assert.match(image(episode, { plain: true }), /\/Items\/e1\/Images\/Primary/)
// A season poster isn't guessed for a wide row.
assert.equal(episodeArtwork({ ...noSeriesPoster, ImageTags: {}, ParentPrimaryImageItemId: 'season1', ParentPrimaryImageTag: 'st' }, 'http://server', 'thumb', true), null)

// A guide program takes the shape of its picture: the servers call it Program, and a wide picture is drawn whole on a
// Modern card.
const program = (ratio) => ({ _serverUrl: 'http://server', Id: 'p1', Type: 'Program', ChannelId: 'c1', Name: 'Show', ImageTags: { Primary: 'p' }, PrimaryImageAspectRatio: ratio })
const programCard = (ratio, style) => shapeRow({ id: 'onnow', key: 'onnow', type: 'landscape', items: [program(ratio)] }, { style }, { ...classic, homeRowsStyle: style === 'classic' ? 'v1' : 'v2' }).cards[0]
assert.ok(programCard(1.78, 'classic').w > programCard(1.78, 'classic').h)
assert.ok(programCard(0.67, 'classic').h > programCard(0.67, 'classic').w)
assert.equal(programCard(1.78, 'modern').fit, true)
assert.equal(programCard(0.67, 'modern').fit, false)

console.log('posterRows ok')
