// The remote's path through a theme's tree.   node --conditions=browser src/pages/Details/layout/treeFocus.check.mjs
import assert from 'node:assert/strict'
import { DETAILS_CATALOG, indexTree, prune, screenTree } from '../../../theme/screenLayout.js'
import { treeFocus } from './treeFocus.js'

// The poster beside the title and buttons, then the overview, then a collection's two rows, and a
// rail of the cast and similar titles that slides
const tree = screenTree(
  {
    details: {
      global: {
        type: 'column',
        children: [
          { type: 'row', children: ['poster', { type: 'column', children: ['title', 'actions'] }] },
          'overview',
          'collection',
          { type: 'rail', itemWidth: 0.6, children: ['cast', 'similar'] },
        ],
      },
    },
  },
  'details',
  DETAILS_CATALOG,
)
const root = prune(tree, { poster: true, title: true, actions: true, overview: true, collection: true, cast: true, similar: true })
const index = indexTree(root)
const rail = root.children[3]
const piece = (id, block, left, top, right, bottom) => ({ id, block, left, top, right, bottom })
const m = {
  blocks: index.blocks,
  parents: index.parents,
  memory: {},
  shift: {},
  boxes: { [rail.path]: 1760 },
  pieces: [
    piece('stage-overview', 'overview', 80, 800, 1000, 950),
    piece('movies', 'collection', 80, 1000, 1840, 1300),
    piece('series', 'collection', 80, 1350, 1840, 1650),
    piece('stage-cast', 'cast', 80, 1700, 1136, 1950),
    piece('stage-similar', 'similar', 1176, 1700, 2232, 1950),
  ],
  actionsRect: { left: 500, top: 400, right: 1200, bottom: 486 },
}
let zone = 'actions'
let slid = 0
const h = {
  zone: () => zone,
  canFocus: (id) => id === 'actions' || m.pieces.some((pc) => pc.id === id),
  focusStop: (id) => {
    zone = id
    tf.noteTreeFocus(tf.blockOf(id))
    return true
  },
  focusActions: () => {
    zone = 'actions'
    tf.noteTreeFocus('actions')
    return true
  },
  shifted: () => slid++,
}
const tf = treeFocus(m, h)

const steps = (delta, expected) =>
  expected.forEach((id) => {
    assert.ok(tf.treeStep(delta), `a step to ${id}`)
    assert.equal(zone, id)
  })
steps(1, ['stage-overview', 'movies', 'series'])
steps(-1, ['movies', 'stage-overview', 'actions'])
assert.equal(tf.treeSide('left'), false, 'The poster takes no focus, so nothing lies left of the buttons')
assert.equal(tf.treeSide('right'), false)

// Down into the rail lands on its first block, and right slides the rail to show the next one whole.
steps(1, ['stage-overview', 'movies', 'series', 'stage-cast'])
assert.equal(slid, 0)
assert.ok(tf.treeSide('right'))
assert.equal(zone, 'stage-similar')
assert.equal(slid, 1)
assert.ok(m.shift[rail.path] > 0, 'The rail slid towards its second block')
// Up out of the rail and back down returns to the block focus left it from.
steps(-1, ['series'])
steps(1, ['stage-similar'])
assert.ok(tf.treeSide('left'))
assert.equal(zone, 'stage-cast')
assert.equal(m.shift[rail.path], 0, 'Back at the first block, the rail slides home')
assert.equal(tf.treeStep(1), false, 'Nothing lies below the last row')

// A page with no buttons, like a person only Seerr knows, starts on the first part down the page.
m.root = prune(tree, { poster: true, title: true, overview: true, collection: true, cast: true, similar: true })
Object.assign(m, indexTree(m.root), { memory: {}, actionsRect: null })
zone = 'actions'
assert.ok(tf.treeFirst())
assert.equal(zone, 'stage-overview')

console.log('treeFocus ok')
