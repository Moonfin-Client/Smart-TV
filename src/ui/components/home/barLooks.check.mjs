// Self-check for the media bar looks: node src/ui/components/home/barLooks.check.mjs
// Each look's preset tree from the fixtures lays out every piece where the built-in bar draws it,
// beside the sidebar, under the top nav and over a peeking row.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { MEDIA_BAR_CATALOG, parse } from '../../../theme/screenLayout.js'
import { placeBar } from './barTree.js'
import { lookOf } from './barLooks.js'
import { BOX_INSET, dotsWidth, moonfinPieces } from './moonfinLayout.js'
import { BUTTON_H, CONTENT_W, makdButtons, makdPieces } from './makdLayout.js'
import { ayaBarsWidth, ayaFrame, ayaPieces } from './ayaLayout.js'
import { bannerCard, bannerDots, bannerPieces } from './bannerLayout.js'

const fixtures = fileURLToPath(new URL('../../../theme/fixtures/good/', import.meta.url))
const treeOf = (look) => {
  const raw = JSON.parse(readFileSync(`${fixtures}looks_${look}.theme.json`, 'utf8')).screens.mediaBar.global
  const { root, errors } = parse(raw, MEDIA_BAR_CATALOG, 'screens.mediaBar.global')
  assert.ok(root, `looks_${look} parses (${errors.join('; ')})`)
  assert.equal(root.look, look, `looks_${look} keeps its look`)
  return root
}

const CASES = [
  { name: 'beside the sidebar', left: true, peek: 0 },
  { name: 'under the top nav', left: false, peek: 0 },
  { name: 'over a peeking row', left: false, peek: 230 },
]

const lay = (root, w, h, look, sizes) =>
  placeBar(root, { width: w, height: h, look, pair: false, measure: (id, room) => (id === 'overview' && sizes.overview[0] < 0 ? [room, sizes.overview[1]] : sizes[id] || [0, 0]) })

const same = (laid, built, what) => {
  const ids = Object.keys(laid.blocks).sort()
  assert.deepEqual(ids, Object.keys(built).filter((id) => id !== 'card').sort(), `${what}: the tree places the bar's pieces`)
  ids.forEach((id) => {
    const a = laid.blocks[id]
    const b = built[id]
    const near = (x, y) => Math.abs(x - y) < 1e-9
    assert.ok(near(a.x, b.x) && near(a.y, b.y) && near(a.w, b.w) && near(a.h, b.h) && a.scale === 1, `${what}: ${id} at ${[a.x, a.y, a.w, a.h]} is the bar's ${[b.x, b.y, b.w, b.h]}`)
  })
  assert.ok(laid.fills.backdrop && laid.fills.arrows, `${what}: the art and the edge arrows are the bar's own`)
}

const moonfin = treeOf('moonfin')
CASES.forEach((c) => {
  const edge = 2
  const bannerH = 1080 - c.peek
  const sizes = { logo: [312, 140 + 6], release: [420, 73.6], info: [516, 37 + 9], ratings: [610, 44], overview: [-1, 84], dots: [dotsWidth(6), 32] }
  const laid = lay(moonfin, 1920, 1080, lookOf('moonfin', { left: c.left, peek: c.peek, barH: 1080, edge }), sizes)
  const card = laid.cards[0]
  const built = moonfinPieces({ left: c.left, peek: c.peek, bannerH, edge, sizes: { ...sizes, overview: [card.w - (BOX_INSET + edge) * 2, 84] } })
  same(laid, built, `Moonfin ${c.name}`)
  assert.deepEqual([card.x, card.y, card.w, card.h], [built.card.x, built.card.y, built.card.w, built.card.h], `Moonfin ${c.name}: the card is the info box`)
})
// Without ratings or an overview the box still keeps the 9px under the facts
const bare = lay(moonfin, 1920, 1080, lookOf('moonfin', { left: false, peek: 0, barH: 1080, edge: 0 }), { logo: [1, 7], info: [300, 33 + 9], overview: [0, 0], dots: [0, 0] })
assert.equal(bare.cards[0].h, moonfinPieces({ left: false, peek: 0, bannerH: 1080, edge: 0, sizes: { info: [300, 42], dots: [0, 0] } }).card.h, 'A Moonfin box with only facts is as tall as the bar draws it')

const makd = treeOf('makd')
CASES.forEach((c) => {
  const sizes = { logo: [420, 180], release: [380, 73.6], info: [700, 27 + 33], overview: [CONTENT_W, 81], buttons: [makdButtons(0, 96, false).w, BUTTON_H], dots: [5 * 20, 10] }
  const laid = lay(makd, 1920, 1080, lookOf('makd', { left: c.left, peek: c.peek, barH: 1080 }), sizes)
  same(laid, makdPieces({ left: c.left, barH: 1080 - c.peek, sizes }), `MakD ${c.name}`)
})

const aya = treeOf('aya')
CASES.forEach((c) => {
  const frame = ayaFrame(c.left, c.peek)
  const sizes = { logo: [300, 100], release: [380, 73.6], dots: [ayaBarsWidth(6), 2] }
  const laid = lay(aya, frame.w, frame.h, lookOf('aya', { frame }), sizes)
  same(laid, ayaPieces({ frameW: frame.w, sizes }), `Aya ${c.name}`)
})

const banner = treeOf('banner')
CASES.forEach((c) => {
  const { inner } = bannerCard(c.left)
  const sizes = { logo: [350, 93], release: [380, 73.6], info: [400, 33 + 5], ratings: [500, 40], dots: [bannerDots(9, 4).w, 10] }
  const laid = lay(banner, inner.w, inner.h, lookOf('banner', { frame: inner }), sizes)
  same(laid, bannerPieces({ innerW: inner.w, innerH: inner.h, sizes }), `Banner ${c.name}`)
})

console.log('barLooks ok')
