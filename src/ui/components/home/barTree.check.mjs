// Self-check for the media bar tree's placing: node src/ui/components/home/barTree.check.mjs
import assert from 'node:assert/strict'
import { MEDIA_BAR_CATALOG, parse } from '../../../theme/screenLayout.js'
import { placeBar } from './barTree.js'

const sizes = { logo: [406, 174], info: [300, 33], overview: [900, 84], dots: [120, 32], buttons: [260, 80] }
const measure = (id, width) => {
  const size = sizes[id] || [0, 0]
  return [Math.min(width, size[0]), size[1]]
}
const opts = (root) => ({ width: 1920, height: root.height * 1080, insets: { left: 107, right: 107, top: 130, bottom: 0 }, arrowSpan: { x: 20, y: 130, w: 1880, h: 734 }, pair: false, measure })

const tree = parse({ type: 'overlay', height: 0.8, gap: 'medium', children: [
  { block: 'backdrop', options: { scrim: 'bottom' } },
  { type: 'column', align: 'bottomStart', gap: 'small', children: ['logo', 'info', 'overview'] },
  { block: 'dots', align: 'bottom' },
  'arrows',
] }, MEDIA_BAR_CATALOG).root
const laid = placeBar(tree, opts(tree))
assert.deepEqual([laid.fills.backdrop.x, laid.fills.backdrop.w, laid.fills.backdrop.h], [0, 1920, 864], 'The backdrop under the top overlay runs the whole bar')
assert.deepEqual([laid.fills.arrows.x, laid.fills.arrows.y, laid.fills.arrows.w], [20, 130, 1880], 'and so do edge arrows, clear of the chrome')
const logo = laid.blocks.logo
assert.deepEqual([logo.x, logo.y], [107 + 27, 864 - 27 - (174 + 13 + 33 + 13 + 84)], 'A column sits by its alignment inside the insets and the gap')
assert.equal(laid.blocks.overview.y, 864 - 27 - 84, 'and stacks what it holds')
assert.equal(laid.blocks.dots.x, 107 + 27 + (1920 - 2 * 107 - 54 - 120) / 2, 'The dots sit in the middle along the bottom')

const crowded = parse({ type: 'overlay', height: 0.3, gap: 'none', children: [{ type: 'column', children: ['logo', 'info', 'overview'] }] }, MEDIA_BAR_CATALOG).root
const shrunk = placeBar(crowded, { ...opts(crowded), insets: { left: 0, right: 0, top: 0, bottom: 0 } }).blocks
const room = 0.3 * 1080
const scale = room / (174 + 27 + 33 + 27 + 84)
assert.ok(Math.abs(shrunk.logo.scale - scale) < 1e-9 && Math.abs(shrunk.overview.y + shrunk.overview.h - room) < 1e-6, 'A column too tall for its overlay shrinks to fit from its top corner')

const carded = parse({ type: 'overlay', height: 1, children: [{ type: 'column', surface: 'card', align: 'start', children: ['logo'] }] }, MEDIA_BAR_CATALOG).root
const card = placeBar(carded, opts(carded)).cards[0]
assert.deepEqual([card.w, card.h], [1920 - 2 * 107 - 54, 174 + 40], 'A card wraps its padded content and is as wide as its space')

const pairTree = parse({ type: 'overlay', height: 1, children: ['logo', { block: 'arrows', align: 'topEnd', options: { style: 'pair' } }] }, MEDIA_BAR_CATALOG).root
const pairLaid = placeBar(pairTree, { ...opts(pairTree), pair: true, measure: (id) => (id === 'arrows' ? [155, 70] : [0, 0]) })
assert.ok(pairLaid.blocks.arrows && !pairLaid.fills.arrows, 'A pair of arrows is a block the tree places')

console.log('barTree ok')
