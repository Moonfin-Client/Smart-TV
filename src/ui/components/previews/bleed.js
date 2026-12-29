import { createContext, useContext } from 'solid-js'

// A stage can fit a scene's screen into the part of the display its own controls leave free. The
// bleed { l, t, r, b } is how much display is left past each edge of that screen, in the scene's
// units, and the scene's scenery (backdrops, washes, bars that run to an edge) covers it, so the
// picture fills the display while everything a setting changes stays in the free part.
export const NO_BLEED = { l: 0, t: 0, r: 0, b: 0 }
export const BleedContext = createContext(() => NO_BLEED)
export const useBleed = () => useContext(BleedContext)

export const scaleBleed = (b, k) => ({ l: b.l * k, t: b.t * k, r: b.r * k, b: b.b * k })

// [box] with each side that sits on the edge of a [sw] wide screen run out to the display's.
export const bled = (b, { x = 0, y = 0, w, h }, sw = 960) => {
  const l = x <= 0 ? b.l : 0
  const t = y <= 0 ? b.t : 0
  return { x: x - l, y: y - t, w: w + l + (x + w >= sw ? b.r : 0), h: h + t + (y + h >= (sw * 9) / 16 ? b.b : 0) }
}

// Where the display sits for a 960 by 540 group drawn over all of it, { x, y, scale }.
export const wholeScreen = (b) => ({ x: -b.l, y: -b.t, scale: (960 + b.l + b.r) / 960 })

// The gradient stop at [p] of the box [from], as a stop of the larger box [to] around it, so a wash
// keeps its strength where the text is. [angle] is CSS's: 90 runs right, 180 down and 0 up.
export const stopOver = (p, angle, from, to) => {
  const a = (angle * Math.PI) / 180
  const dx = Math.sin(a)
  const dy = -Math.cos(a)
  const len = (r) => Math.abs(r.w * dx) + Math.abs(r.h * dy)
  const mid = (r) => (r.x + r.w / 2) * dx + (r.y + r.h / 2) * dy
  return Math.min(1, Math.max(0, ((p - 0.5) * len(from) + mid(from) - mid(to)) / len(to) + 0.5))
}

// The boxes around a 1920 by 1080 page out to the display's edges, each with the strip of the page's
// [iw] by [ih] scrim image that touches it, to stretch over it. None where there's no bleed.
export const edgeSlices = (b, iw = 240, ih = 135) => {
  const cols = [{ x: -b.l, w: b.l, sx: 0, sw: 1 }, { x: 0, w: 1920, sx: 0, sw: iw }, { x: 1920, w: b.r, sx: iw - 1, sw: 1 }]
  const rows = [{ y: -b.t, h: b.t, sy: 0, sh: 1 }, { y: 0, h: 1080, sy: 0, sh: ih }, { y: 1080, h: b.b, sy: ih - 1, sh: 1 }]
  const out = []
  rows.forEach((r, i) => cols.forEach((c, j) => (i !== 1 || j !== 1) && c.w > 0 && r.h > 0 && out.push({ ...c, ...r })))
  return out
}

// Set over a page a preview draws, whose button rows then open with their first button lit, the way
// the page itself opens, without holding the focus.
export const LitContext = createContext(false)
export const useLit = () => useContext(LitContext)
