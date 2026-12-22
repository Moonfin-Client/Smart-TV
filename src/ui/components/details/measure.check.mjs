// Self-check for capped wrapping: node src/ui/components/details/measure.check.mjs
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

// Each character is 10px wide, and every width asked for is counted.
globalThis.measured = []
const TEXT = "export const fontFor = () => 'roboto'; export const cssShift = () => 0; " + 'export const textReady = () => Promise.resolve(); export const textWidth = (s, size) => (globalThis.measured.push(s), String(s).length * 10)'
registerHooks({
  resolve(spec, ctx, next) {
    if (/\/text(\.js)?$/.test(spec)) return { url: `data:text/javascript,${encodeURIComponent(TEXT)}`, shortCircuit: true }
    if (/services\/i18n(\.js)?$/.test(spec)) return { url: 'data:text/javascript,export default (s) => s', shortCircuit: true }
    if (spec.startsWith('.') && !/\.m?js$/.test(spec)) spec += '.js'
    return next(spec, ctx)
  },
})
const { overviewBox, taglineBlock, textWidth, wrapLines } = await import('./measure.js')

assert.equal(textWidth('שלום', 20, 'regular', 4), 40, 'RTL text ignores letter spacing')
assert.equal(textWidth('abcd', 20, 'regular', 4), 56, 'Latin text keeps letter spacing')

const long = 'aaa bbb ccc ddd eee fff ggg hhh iii jjj kkk lll'
assert.deepEqual(wrapLines(long, 20, 'regular', 70), ['aaa bbb', 'ccc ddd', 'eee fff', 'ggg hhh', 'iii jjj', 'kkk lll'])
globalThis.measured = []
assert.deepEqual(wrapLines(long, 20, 'regular', 70, 2), ['aaa bbb', 'ccc ddd'], 'the cap keeps the first lines')
assert.ok(globalThis.measured.length <= 4, `text past the cap isn't measured (${globalThis.measured.length} widths)`)
assert.ok(!globalThis.measured.some((s) => s.indexOf('fff') >= 0), 'only the word that ends the last line is measured past it')
assert.deepEqual(wrapLines('aaa bbb', 20, 'regular', 70, 2), ['aaa bbb'], 'text shorter than the cap keeps its one line')
assert.deepEqual(wrapLines('aaa\nbbb\nccc', 20, 'regular', 70, 2), ['aaa', 'bbb'], 'hard breaks count toward the cap')
assert.deepEqual(wrapLines('', 20, 'regular', 70, 2), [''])
// The overview box wraps cap+1 lines while shut, and the whole text only once it opens.
globalThis.measured = []
let box = overviewBox(long, 20, 70, 4, false)
assert.deepEqual(box, { canToggle: true, textW: 34, lines: 5, width: 70 }, 'past four lines it toggles, 36px narrower')
assert.ok(!globalThis.measured.some((s) => s.indexOf('lll') >= 0), 'a shut box never measures past its fifth line')
box = overviewBox(long, 20, 70, 4, true)
assert.equal(box.lines, 12, 'an open box counts every line at the narrower width')
assert.deepEqual(overviewBox('aaa bbb ccc ddd eee fff ggg hhh', 20, 70, 4, false), { canToggle: false, textW: 70, lines: 4, width: 70 }, 'exactly four lines stays plain')
assert.deepEqual(overviewBox('aaa', 20, 70, 3, true), { canToggle: false, textW: 70, lines: 1, width: 70 }, 'short copy stays plain when asked open')
assert.equal(overviewBox('aaa bbb ccc ddd eee fff ggg hhh', 18, 70, 3, false).canToggle, true, 'Nouveau and Marquee shut at three')

// The tagline keeps two lines, and the second ends in an ellipsis that fits.
globalThis.measured = []
let tag = taglineBlock('aaa bbb ccc ddd eee fff ggg hhh', 20, 28, 70)
assert.deepEqual(tag.lines, ['aaa bbb', 'ccc dd…'])
assert.equal(tag.h, 56)
assert.ok(!globalThis.measured.some((s) => s.indexOf('hhh') >= 0), 'it never measures past its third line')
const out = { texts: [] }
assert.equal(tag.draw(out, 10, 100, '#fff', { ls: 0.6 }), 56)
assert.deepEqual(out.texts.map((t) => [t.k, t.x, t.y, t.text, t.rich, t.lh, t.ls, t.font]), [
  ['tag0', 10, 100, '[i]aaa bbb [/i]', true, 28, 0.6, 'roboto-web'],
  ['tag1', 10, 128, '[i]ccc dd… [/i]', true, 28, 0.6, 'roboto-web'],
])
assert.equal(taglineBlock('aaa', 20, 33, 70, 'medium').lines.length, 1)
const med = { texts: [] }
taglineBlock('a [b]', 20, 33, 70, 'medium').draw(med, 0, 0, '#fff')
assert.equal(med.texts[0].font, 'roboto-medium-web', 'Modern keeps its medium italic face')
assert.equal(med.texts[0].text, '[i]a (b] [/i]', 'a bracket in the text cannot open a tag')
tag = taglineBlock('', 20, 28, 70)
assert.equal(tag.h + tag.draw(out, 0, 0, '#fff'), 0, 'no tagline takes no room')
console.log('measure ok')
