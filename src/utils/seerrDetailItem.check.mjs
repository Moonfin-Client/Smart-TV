// Self-check for buildSeerrDetailItem: node --conditions=browser src/utils/seerrDetailItem.check.mjs
import assert from 'node:assert/strict'
import { stubUnloadable } from '../../scripts/stubUnloadable.mjs'

stubUnloadable()
const { buildSeerrDetailItem } = await import('./seerrDetailItem.js')

const movie = buildSeerrDetailItem({
  id: 1, title: 'Film',
  credits: {
    cast: [{ id: 10, name: 'Lead', character: 'Hero' }],
    crew: [
      { id: 20, name: 'Dir', job: 'Director', department: 'Directing' },
      { id: 21, name: 'Pen', job: 'Screenplay', department: 'Writing' },
      { id: 21, name: 'Pen', job: 'Story', department: 'Writing' },
      { id: 22, name: 'Cam', job: 'Director of Photography', department: 'Camera' },
    ],
  },
  productionCompanies: [{ name: 'Studio A' }],
}, 'movie')
assert.deepEqual(movie.People.map((p) => [p.Name, p.Type]), [['Lead', 'Actor'], ['Dir', 'Director'], ['Pen', 'Writer']], 'Each crew member shows once per role')
assert.deepEqual(movie.Studios, [{ Name: 'Studio A' }])

const show = buildSeerrDetailItem({ id: 2, name: 'Show', networks: [{ name: 'Net' }], productionCompanies: [{ name: 'Maker' }] }, 'tv')
assert.deepEqual(show.Studios, [{ Name: 'Net' }], 'A show lists its networks')
console.log('seerrDetailItem ok')
