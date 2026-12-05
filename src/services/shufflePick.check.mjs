import assert from 'node:assert/strict'
import { alsoFits, clientFits, exactCount, librariesFor, nextRelax, nextStep, queryFor, stepsFor, surprised, withAnswer } from './shufflePick.js'

// A movie gets five questions, a show skips time and asks about progress, one library drops that question.
assert.deepEqual(stepsFor({ type: 'movie' }, 3), ['type', 'library', 'genre', 'time', 'seen'])
assert.deepEqual(stepsFor({ type: 'show' }, 1), ['type', 'genre', 'progress'])
assert.deepEqual(stepsFor({}, 0), ['type', 'genre', 'seen'])

// Answering walks to the first open question, and a new type clears the rest.
const a = { type: 'movie', library: 'L1', genre: 'Drama', time: 'short' }
assert.equal(nextStep(stepsFor(a, 3), a), 'seen')
assert.equal(nextStep(stepsFor(a, 3), { ...a, seen: 'new' }), null)
assert.deepEqual(withAnswer(a, 'type', 'show'), { type: 'show' })
assert.deepEqual(withAnswer(a, 'type', 'movie'), a)
assert.deepEqual(surprised({ type: 'movie' }, stepsFor({ type: 'movie' }, 2)),
  { type: 'movie', library: 'all', genre: 'any', time: 'any', seen: 'either' })

// Open answers send nothing, set ones become server filters, time stays on the client.
const q = queryFor({ type: 'movie', library: 'L1', genre: 'Drama', time: 'long', seen: 'rewatch' }, {}, 'Genres')
assert.equal(q.IncludeItemTypes, 'Movie')
assert.equal(q.ParentId, 'L1')
assert.equal(q.Genres, 'Drama')
assert.equal(q.Filters, 'IsPlayed')
assert.equal('ParentId' in queryFor({ type: 'either', library: 'all', genre: 'any' }, {}, ''), false)
assert.equal('Filters' in queryFor({ type: 'movie', seen: 'rewatch' }, { seen: true }, ''), false)
assert.equal('Filters' in queryFor({ type: 'show', progress: 'started' }, {}, ''), false)
assert.equal('Filters' in queryFor({ type: 'show', progress: 'new' }, {}, ''), false)
// Started shows come newest played first, everything else at random.
assert.equal(queryFor({ type: 'show', progress: 'started' }, {}, '').SortBy, 'DatePlayed,SeriesDatePlayed')
assert.equal(queryFor({ type: 'show', progress: 'new' }, {}, '').SortBy, 'Random')
assert.equal(queryFor({ type: 'show', progress: 'started' }, { progress: true }, '').SortBy, 'Random')

// One counted list serves every type: a movies library only for movies, a mixed one for both.
const libs = [
  { Id: 'm', _movies: 10, _shows: 0 },
  { Id: 's', _movies: 0, _shows: 4 },
  { Id: 'x', _movies: 2, _shows: 3, _mixed: true },
  { Id: 'g', _movies: 0, _shows: 0, _mixed: true },
  { Id: 'u', _movies: null, _shows: 0 },
]
assert.deepEqual(librariesFor(libs, 'movie').map((l) => l.Id + l._count), ['m10', 'x2', 'unull'])
assert.deepEqual(librariesFor(libs, 'show').map((l) => l.Id + l._count), ['s4', 'x3'])
assert.deepEqual(librariesFor(libs, 'either').map((l) => l.Id + l._count), ['m10', 's4', 'x5', 'unull'])

// Lengths: short is up to 90 minutes, normal 91 to 140, long over 140, unknown fails a set length.
const movie = (min) => ({ Type: 'Movie', RunTimeTicks: min * 600000000 })
assert.equal(clientFits(movie(90), { time: 'short' }, {}), true)
assert.equal(clientFits(movie(91), { time: 'short' }, {}), false)
assert.equal(clientFits(movie(91), { time: 'normal' }, {}), true)
assert.equal(clientFits(movie(141), { time: 'normal' }, {}), false)
assert.equal(clientFits(movie(141), { time: 'long' }, {}), true)
assert.equal(clientFits({ Type: 'Movie' }, { time: 'long' }, {}), false)
assert.equal(clientFits({ Type: 'Movie' }, { time: 'any' }, {}), true)
assert.equal(clientFits(movie(200), { time: 'short' }, { time: true }), true)

// A show is started when part of it is played.
const show = (u) => ({ Type: 'Series', UserData: u })
assert.equal(clientFits(show({ PlayedPercentage: 12 }), { progress: 'started' }, {}), true)
assert.equal(clientFits(show({}), { progress: 'started' }, {}), false)
assert.equal(clientFits(show({}), { progress: 'new' }, {}), true)
assert.equal(clientFits(show({ PlayedPercentage: 12 }), { progress: 'new' }, {}), false)
assert.equal(clientFits(show({ Played: true }), { progress: 'new' }, {}), false)
// Emby and Plex give only the unplayed count.
const counted = (unplayed) => ({ Type: 'Series', RecursiveItemCount: 40, UserData: { UnplayedItemCount: unplayed } })
assert.equal(clientFits(counted(36), { progress: 'started' }, {}), true)
assert.equal(clientFits(counted(40), { progress: 'started' }, {}), false)
assert.equal(clientFits(counted(40), { progress: 'new' }, {}), true)
assert.equal(clientFits(counted(36), { progress: 'new' }, {}), false)
// A show in Next Up is started even with no progress on it.
assert.equal(clientFits({ Id: 'b', Type: 'Series', UserData: {} }, { progress: 'started' }, {}, { b: true }), true)
assert.equal(clientFits({ Id: 'b', Type: 'Series', UserData: {} }, { progress: 'new' }, {}, { b: true }), false)

// Answers drop in a fixed order, skipping open and already dropped ones.
const r = { type: 'movie', library: 'L1', genre: 'Horror', time: 'any', seen: 'rewatch' }
assert.equal(nextRelax(r, {}), 'seen')
assert.equal(nextRelax(r, { seen: true }), 'genre')
assert.equal(nextRelax(r, { seen: true, genre: true }), 'library')
assert.equal(nextRelax(r, { seen: true, genre: true, library: true }), null)

// The count line only shows a number it's sure of.
assert.equal(exactCount({ type: 'movie' }, {}, { total: 618, fetched: 100 }, 100, false), 618)
assert.equal(exactCount({ type: 'movie', time: 'short' }, {}, { total: 618, fetched: 100 }, 31, false), null)
assert.equal(exactCount({ type: 'movie', time: 'short' }, {}, { total: 40, fetched: 40 }, 12, false), 12)
assert.equal(exactCount({ type: 'movie' }, {}, { total: 300, fetched: 100 }, 100, true), null)

// Also fits: up to four after the current pick, wrapping.
assert.deepEqual(alsoFits(10, 0), [1, 2, 3, 4])
assert.deepEqual(alsoFits(3, 2), [0, 1])
assert.deepEqual(alsoFits(1, 0), [])
console.log('shufflePick ok')
