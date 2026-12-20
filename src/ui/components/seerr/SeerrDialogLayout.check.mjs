// Self-check that moving focus in a Seerr dialog only moves its ring:
// node src/ui/components/seerr/SeerrDialogLayout.check.mjs
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

// The app's modules lean on Vite for imports without an extension.
registerHooks({
  resolve(spec, ctx, next) {
    if (spec.startsWith('.') && !/\.m?js$/.test(spec)) spec += '.js'
    return next(spec, ctx)
  },
})
const { requestDialog } = await import('./SeerrDialogLayout.js')
const { alphaHex } = await import('../../themeColor.js')

const t = {
  surface: '#1e1e1eff', onSurface: '#ffffffff', os: (a) => '#ffffff' + alphaHex(a),
  accent: '#00a4dcff', accentA: (a) => '#00a4dc' + alphaHex(a), onAccent: '#000000ff', focus: '#00a4dcff',
  navFocusFill: '#ffffffff', navFocusInk: '#000000eb', inputBackground: '#2a2a2aff',
  status: { available: '#4caf50ff' }, fontFamily: 'roboto',
}
const chips = [1, 2, 3].map((n) => ({ id: `s${n}`, label: `S${n}` }))
const s = { title: 'Request Series', isTv: true, allSeasons: false, chips, canSubmit: true }
const keysOf = (d) => d.rects.map((r) => r.k).join(' ')

// The renderer keeps one node per key, so the fills must keep their keys while the ring moves.
const first = requestDialog({ t, s, focusId: 's1' })
for (const focusId of ['s2', 's3', 'cancel', 'submit']) {
  const d = requestDialog({ t, s, focusId })
  assert.equal(keysOf(d), keysOf(first), `fills keep their keys with focus on ${focusId}`)
  assert.equal(d.rings.length, 1, `one ring with focus on ${focusId}`)
  // And the ring sits on the focused control.
  const { x, y, w, h } = d.focusables.find((f) => f.id === focusId)
  const ring = d.rings[0]
  assert.deepEqual([ring.x, ring.y, ring.w, ring.h], [x, y, w, h], `ring on ${focusId}`)
}
console.log('dialog focus ok')
