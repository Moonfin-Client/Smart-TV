// Self-check that Minimalist's ratings follow the Rating Labels and Rating Badges switches as
// Modern's do: node src/pages/Details/minimalist/ratings.check.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { registerHooks } from 'node:module'

const stub = (src) => `data:text/javascript,${encodeURIComponent(src)}`
const STUBS = {
  text: stub("export const cssShift = () => 0; export const fontFor = () => 'roboto'; export const uiFont = () => 'roboto'"),
  measure: stub('export const textWidth = (s, size) => String(s).length * size * 0.5; export const wrapLines = (s) => [String(s)]; export const overviewBox = () => null; export const taglineBlock = () => null'),
  i18n: stub("export default (s) => s; export const currentLocale = () => 'en'"),
  detailMarks: stub('export const drawAnimePills = () => ({ w: 0, h: 0 })'),
}
registerHooks({
  resolve(spec, ctx, next) {
    const m = /\/(ui\/text|details\/measure|services\/i18n|detailMarks)(\.js)?$/.exec(spec)
    if (m) return { url: STUBS[m[1].split('/').pop()], shortCircuit: true }
    if (spec.startsWith('.') && !/\.m?js$/.test(spec)) spec += '.js'
    return next(spec, ctx)
  },
})
const { ratingRowStyle, ratingsRow } = await import('../modern/hero.js')

assert.deepEqual(ratingRowStyle({}), { labels: true, badges: true }, 'both switches default on')
assert.deepEqual(ratingRowStyle({ showRatingLabels: false, showRatingBadges: false }), { labels: false, badges: false })

const t = { accent: '#ff0000ff', onSurface: '#ffffffff', scrimA: () => '#00000073' }
const entries = [{ key: 'community', star: true, starColor: '#ffc107ff', value: '7.4', name: 'Community' }]
const draw = (style) => {
  const out = { rects: [], imgs: [], texts: [] }
  const h = ratingsRow(out, entries, 0, 0, 760, style, t)
  return { h, label: out.texts.some((x) => x.k === 'rcommunityn'), badge: out.rects.some((x) => x.k === 'rcommunityb') }
}
const on = draw(ratingRowStyle({ showRatingLabels: true, showRatingBadges: true }))
assert.ok(on.label && on.badge, 'switched on, a rating gets its label and its badge')
const off = draw(ratingRowStyle({ showRatingLabels: false, showRatingBadges: false }))
assert.ok(!off.label && !off.badge && off.h < on.h, 'switched off, neither, and the row is shorter')

// The page bag's ratingStyle is the personal rating style, a string, so it can't stand in for the switches.
const page = readFileSync(new URL('./Minimalist.jsx', import.meta.url), 'utf8')
const call = /ratingsRow\(([^\n]*)\)/.exec(page)
assert.ok(call && /ratingRowStyle\(s\)/.test(call[1]) && !/\.ratingStyle\b/.test(call[1]), 'Minimalist hands ratingsRow the switches, not the rating style string')
console.log('minimalist ratings ok')
