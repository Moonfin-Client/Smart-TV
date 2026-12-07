// The party UI's theme colors outside the Watch Party dialog, importing only what runs in node so its
// check does. `t` is theme().
//
// Over the video (toasts, chat, countdown, chat bar) the fills stay dark and the text white, so they
// read over any picture, as in Core; only the accents follow the theme. On Home (the Watch Parties
// row and the alert) the cards and panel follow the theme. The state dots and avatar colors are
// fixed on both.
import { hex } from '../../themeColor.js'
import { over } from '../home/barMath.js'

const opaque = (c) => c.slice(0, 7) + 'ff'

// theme() hands back the same object until the settings change, so each set is built once per theme
// and a redraw that asks again gets the same object (no signal fires for it).
const perTheme = (build) => {
  const seen = new WeakMap()
  return (t) => {
    let v = seen.get(t)
    if (!v) seen.set(t, (v = build(t)))
    return v
  }
}

// The in-player layer: the countdown ring, the chat sender's name, and the chat bar's focused key:
// an accent fill, as in Core, or the Focus Color ring round the Type field.
export const playerPartyColors = perTheme((t) => ({
  countRing: { width: 6, color: hex(opaque(t.accent)) },
  name: over('#ffffff', t.accent, 0.38),
  keyFocus: opaque(t.accent),
  keyFocusInk: opaque(t.onAccent),
  typeRing: { width: 3, color: hex(t.focus) },
}))

// The Watch Parties row on Home. The party chip is the accent darkened under light ink, as the
// Moonfin blue chip was. The chips sit on the art like the dark line pill, so the PIN chip keeps its
// fixed dark grey; the card under missing art takes the surface variant.
export const rowPartyColors = perTheme((t) => ({
  card: t.variantOnPage || opaque(t.surfaceVariant),
  party: {
    fill: over('#101010', t.accent, 0.3),
    ink: over('#ffffff', t.accent, 0.44),
    edge: { width: 1, color: hex(over('#101010', t.accent, 0.55)) },
  },
  pin: { fill: '#2e2e2eff', ink: '#e6e6e6ff', edge: { width: 1, color: 0x6a6a6aff } },
  startDash: t.os(0.3),
  startInk: t.os(0.84),
  ring: { width: 4, color: hex(t.focus) },
}))

// The alert for a party that just started.
export const alertPartyColors = perTheme((t) => ({
  panel: opaque(t.surface),
  edge: { width: 1, color: hex(t.os(0.12)) },
  head: t.onSurface,
  line: t.os(0.84),
  note: t.os(0.66),
  track: t.os(0.12),
  bar: opaque(t.accent),
}))
