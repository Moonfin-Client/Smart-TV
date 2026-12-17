// Where the Aya media bar puts its frame and the pieces in it. It has no imports, so barLooks.check.mjs
// can load it in node. AyaBar.jsx draws by it, and so does a theme's tree with the aya look (barLooks.js).

export const LOGO_W = 340
export const LOGO_H = 100
export const TITLE_W = 440
export const RELEASE_GAP = 13
// The logo's corner in the frame, and the slide bars' top right one
export const CONTENT = { x: 44, y: 40 }
export const BARS = { top: 22, right: 24, h: 2 }

// The frame: 702 tall, or what the peek row or the tree's own height leaves, ending 32 above the rows
export const ayaFrame = (left, peek, height) => {
  const x = left ? 88 : 80
  const y = left ? 32 : 122
  const h = height ? height - peek - y - 32 : peek ? 1080 - peek - y - 32 : 702
  return { x, y, w: 1920 - x - (left ? 32 : 80), h }
}

// headH is the logo box's height, or the title's
export const releaseTop = (headH) => CONTENT.y + headH + RELEASE_GAP

// The slide bars from x: the current one 16 wide, the rest 10, 5 apart
export const ayaBarsWidth = (n) => (n < 2 ? 0 : n * 15 + 1)
export const ayaBars = (n, cur, x) => {
  const out = []
  if (n < 2) return out
  for (let i = 0; i < n; i++) {
    const on = i === cur
    out.push({ x, w: on ? 16 : 10, on })
    x += (on ? 16 : 10) + 5
  }
  return out
}

// Each piece's rect in a frame frameW wide, from sizes of [w, h]
export const ayaPieces = ({ frameW, sizes }) => {
  const size = (id) => sizes[id] || [0, 0]
  const rect = (id, x, y) => ({ x, y, w: size(id)[0], h: size(id)[1] })
  return {
    logo: rect('logo', CONTENT.x, CONTENT.y),
    release: rect('release', CONTENT.x, releaseTop(size('logo')[1])),
    dots: rect('dots', frameW - BARS.right - size('dots')[0], BARS.top),
  }
}
