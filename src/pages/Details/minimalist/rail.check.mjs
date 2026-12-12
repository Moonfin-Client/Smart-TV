// Self-check for the rail's scroll: node src/pages/Details/minimalist/rail.check.mjs
import assert from 'node:assert/strict'
import { cardText, railScroll, revealScroll } from './rail.js'

// An episode page: the second card of 266 + 20 opens 50px in, on a 1688 rail.
assert.equal(railScroll(1, 266, 20, 9, 1688), 236)
assert.equal(railScroll(0, 266, 20, 9, 1688), 0)
// A short rail never scrolls.
assert.equal(railScroll(2, 266, 20, 3, 1688), 0)
// Focus past the right edge scrolls the least that clears it by 50.
assert.equal(revealScroll(0, 6, 266, 20, 12, 1688, 1688), 6 * 286 + 266 - 1638)
// Back to the first card scrolls home.
assert.equal(revealScroll(236, 0, 266, 20, 9, 1688, 1688), 0)
// A card already in view leaves it alone.
assert.equal(revealScroll(236, 3, 266, 20, 9, 1688, 1688), 236)
// The margin on the right is room to show the last card in, 50px clear of the view's edge.
assert.equal(revealScroll(0, 9, 350, 34, 10, 1200, 1280), 9 * 384 + 350 - 1230)
// and the track never scrolls past the end of its cards.
assert.equal(revealScroll(5000, 9, 350, 34, 10, 1200, 1280), 10 * 384 - 34 - 1200)
// A card's text: a one-line title on a 150px still, a runtime line, then a two-line overview.
const mt = { titleTop: 8, title: 18, smallGap: 4, smallLh: 20, small: 15 }
const lines = (s) => (s.length > 20 ? 3 : 1)
const full = cardText('Pilot', '45m', 'A long enough overview to wrap', 150, mt, lines)
assert.deepEqual([full.runtimeY, full.overviewY, full.h], [150 + 8 + 22.5 + 4, 150 + 8 + 22.5 + 4 + 20 + 4, 150 + 8 + 22.5 + 4 + 20 + 4 + 40])
// Hide Description takes the overview, so the card ends at its runtime line.
assert.equal(cardText('Pilot', '45m', '', 150, mt, lines).h, 150 + 8 + 22.5 + 4 + 20)
// Minimalist with its details setting off passes neither, so the card ends at its title, which
// stops at two lines.
assert.equal(cardText('A title long enough to wrap', '', '', 150, mt, lines).h, 150 + 8 + 2 * 22.5)
// The card asks for no more than the two lines it shows, so a long overview isn't wrapped in full.
const asked = []
cardText('Pilot', '45m', 'A long enough overview to wrap', 150, mt, (s, size, weight, max) => (asked.push(max), 1))
assert.deepEqual(asked, [2, 2])
console.log('rail ok')
