// Self-check for partyColors.js: node src/ui/components/party/partyColors.check.mjs
import assert from 'node:assert/strict'
import { playerPartyColors, rowPartyColors, alertPartyColors } from './partyColors.js'

const a2 = (a) => Math.round(a * 255).toString(16).padStart(2, '0')
const tokens = (c) => ({
  ...c,
  os: (a) => c.onSurface.slice(0, 7) + a2(a),
})

// Moonfin's colors: the party chip lands within a few steps of the old fixed blue chip.
const moonfin = tokens({ accent: '#00a4dcff', onAccent: '#ffffffff', surface: '#1e1e1ef7', surfaceVariant: '#2a2a2aff', onSurface: '#ffffffff', focus: '#ffffffff' })
const near = (got, want, what) => {
  const ch = (c, i) => parseInt(c.slice(1 + i * 2, 3 + i * 2), 16)
  for (let i = 0; i < 3; i++) assert.ok(Math.abs(ch(got, i) - ch(want, i)) <= 14, `${what}: ${got} vs ${want}`)
}
const row = rowPartyColors(moonfin)
near(row.party.fill, '#0b3a4c', 'party chip fill')
near(row.party.ink, '#8fdcf7', 'party chip ink')
near(playerPartyColors(moonfin).name, '#9fd0ff', 'chat name')
assert.equal(row.ring.color, 0xffffffff, 'the ring is the Focus Color')

// A Neon Pulse-like theme: nothing keeps Moonfin's blue, and the panel and text follow the theme.
const neon = tokens({ accent: '#ff2bd6ff', onAccent: '#1a0033ff', surface: '#2a0f4dd9', surfaceVariant: '#3b1766ff', onSurface: '#00f0ffff', focus: '#ff00aaff' })
const all = JSON.stringify([playerPartyColors(neon), rowPartyColors(neon), alertPartyColors(neon)])
for (const old of ['00a4dc', '0b3a4c', '8fdcf7', '9fd0ff', '1e1e1e', '222222']) assert.ok(!all.includes(old), `no ${old} on Neon`)
const alert = alertPartyColors(neon)
assert.equal(alert.panel, '#2a0f4dff', 'the alert panel is the surface, opaque')
assert.equal(alert.head, '#00f0ffff')
assert.equal(alert.bar, '#ff2bd6ff')
const player = playerPartyColors(neon)
assert.equal(player.keyFocus, '#ff2bd6ff')
assert.equal(player.keyFocusInk, '#1a0033ff')
assert.equal(player.countRing.color, 0xff2bd6ff)
assert.equal(player.typeRing.color, 0xff00aaff, 'the Type ring is the Focus Color')
assert.equal(rowPartyColors(neon).ring.color, 0xff00aaff)

// One object per theme, so a redraw doesn't fire the layer's signal.
assert.equal(playerPartyColors(neon), player)
assert.notEqual(playerPartyColors(moonfin), player)

console.log('partyColors.check: ok')
