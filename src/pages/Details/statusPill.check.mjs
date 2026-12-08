// Self-check for the shared status pill:
// node --conditions=browser src/pages/Details/statusPill.check.mjs
import assert from 'node:assert/strict'
import { stubUnloadable } from '../../../scripts/stubUnloadable.mjs'

stubUnloadable()
const { drawStatusPill, drawStatusPills, seerrPill, seerrPillColor, seriesStatusOf, seriesStatusPill, statusPillH, statusPillsW, statusPillW, upcomingPill } = await import('./statusPill.js')
const { theme } = await import('../../ui/theme.js')

// It reads any case and TMDB's words too, and anything else that isn't blank is still airing.
assert.equal(seriesStatusOf('Ended'), 'ended')
assert.equal(seriesStatusOf(' ENDED '), 'ended')
assert.equal(seriesStatusOf('Canceled'), 'ended')
assert.deepEqual(['Unreleased', 'planned', 'In Production', 'Pilot'].map(seriesStatusOf), ['unreleased', 'unreleased', 'unreleased', 'unreleased'])
assert.equal(seriesStatusOf('Continuing'), 'continuing')
assert.equal(seriesStatusOf('Returning Series'), 'continuing')
assert.deepEqual([null, undefined, '', '   '].map(seriesStatusOf), [null, null, null, null])

// Continuing and Ended keep their colors on every theme, Unreleased takes the theme's pending.
assert.deepEqual(seriesStatusPill('continuing'), { text: 'Continuing', color: '#008080ff' })
assert.deepEqual(seriesStatusPill('Ended'), { text: 'Ended', color: '#708090ff' })
assert.deepEqual(seriesStatusPill('Planned'), { text: 'Unreleased', color: theme().status.pending })
assert.equal(seriesStatusPill(''), null)

// Seerr's pills go solid by status, and a track Seerr knows nothing about is gray.
const st = theme().status
assert.deepEqual(['green', 'purple', 'yellow', 'red', 'gray', undefined].map(seerrPillColor), [st.available, st.requested, st.pending, st.error, '#808080ff', '#808080ff'])
assert.deepEqual(seerrPill({ text: '4K · Requested', color: 'purple' }), { text: '4K · Requested', color: st.requested })
assert.equal(upcomingPill('Tomorrow').color, theme().accent)

// An 18px label sits on a 28.8px pill, 10.8px in from each side.
assert.ok(Math.abs(statusPillH() - 28.8) < 1e-9)
assert.ok(Math.abs(statusPillH(12) - 19.2) < 1e-9)
const pill = { text: 'Ended', color: '#708090ff' }
const out = { rects: [], imgs: [], texts: [] }
const w = drawStatusPill(out, 's', 100, 50, pill)
assert.equal(w, statusPillW(pill))
assert.deepEqual(out.rects.map((r) => [r.k, r.x, r.y, r.w, r.color]), [['sr', 100, 50, w, '#708090ff']])
assert.equal(out.imgs.length, 0)
assert.equal(out.texts[0].k, 's')
assert.ok(Math.abs(out.texts[0].x - 110.8) < 0.01)
assert.equal(out.texts[0].color, '#ffffffff')
assert.equal(out.texts[0].maxw, 0)

// The next episode's icon comes before its label, and a pill past its room is cut there.
const up = upcomingPill('Tomorrow')
const cut = { rects: [], imgs: [], texts: [] }
const full = statusPillW(up)
assert.equal(drawStatusPill(cut, 'u', 0, 0, up, { maxW: full - 20 }), full - 20)
assert.equal(cut.imgs[0].src, 'icons/d/calendar.webp')
assert.ok(cut.texts[0].x > cut.imgs[0].x + cut.imgs[0].w)
assert.ok(cut.texts[0].maxw > 0 && cut.texts[0].x + cut.texts[0].maxw <= full - 20)

// A row of pills sits 12px apart.
const row = { rects: [], imgs: [], texts: [] }
assert.equal(statusPillsW([pill, up]), statusPillW(pill) + 12 + statusPillW(up))
drawStatusPills(row, 'p', 10, 0, [pill, up])
assert.deepEqual(row.rects.map((r) => [r.k, r.x]), [['p0r', 10], ['p1r', 10 + statusPillW(pill) + 12]])
console.log('status pill ok')
