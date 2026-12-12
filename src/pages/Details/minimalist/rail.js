// Where an episode rail's track sits, in pixels scrolled from its start. `w` is the rail's own width and
// `view` that plus the margin it runs on into on the right, which is padding at the track's end, so
// the track can scroll until its last card meets the edge of `w`.
const CLEARANCE = 50

const clamp = (s, n, cw, gap, w) => Math.max(0, Math.min(s, n * (cw + gap) - gap - w))

// A rail that opens on a later card is scrolled to show it 50px in from the left.
export const railScroll = (start, cw, gap, n, w) => (start > 0 ? clamp(start * (cw + gap) - CLEARANCE, n, cw, gap, w) : 0)

// The least scroll that keeps the focused card 50px clear of either edge of the view.
export const revealScroll = (scroll, i, cw, gap, n, w, view) => {
  const left = i * (cw + gap) - scroll
  let s = scroll
  if (left < CLEARANCE) s -= CLEARANCE - left
  else if (left + cw > view - CLEARANCE) s += left + cw - (view - CLEARANCE)
  return clamp(s, n, cw, gap, w)
}

// Where a card's text sits under its still: the title, then the runtime and overview when it has
// them, and `h`, the bottom of the last. `lines(text, size, weight, max)` counts the lines text wraps
// to at the card's width, up to `max`, and the title and overview stop at two.
export const cardText = (title, runtime, overview, ih, mt, lines) => {
  let y = ih + mt.titleTop + Math.min(2, lines(title, mt.title, 'bold', 2)) * mt.title * 1.25
  const runtimeY = y + mt.smallGap
  if (runtime) y = runtimeY + mt.smallLh
  const overviewY = y + mt.smallGap
  if (overview) y = overviewY + Math.min(2, lines(overview, mt.small, 'regular', 2)) * mt.smallLh
  return { runtime, runtimeY, overview, overviewY, h: y }
}
