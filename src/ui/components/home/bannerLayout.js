// Where the Banner media bar puts its card and the pieces in it. It has no imports, so barLooks.check.mjs
// can load it in node. BannerBar.jsx draws by it, and so does a theme's tree with the banner look (barLooks.js).

const CARD_H = 543
const BORDER = 4
export const LOGO_W = 400
export const LOGO_H = 93
export const TITLE_LH = 48.3
export const META_LH = 33
const MAX_DOTS = 7
// The content sits 33px in from the art's left and 23px up from its bottom, and the dots 30px in from
// its right and 20px down
export const CONTENT = { x: 33, y: 23 }
export const DOTS = { x: 30, y: 20, h: 10 }
// The space over the release label and the facts line. The facts line keeps 5px under it, ratings or not.
const ABOVE = { release: 13, info: 10 }
export const META_BELOW = 5

// The card across the top, 543 tall or 13 short of the tree's own height, and the art's box inside its border
export const bannerCard = (left, height) => {
  const x = left ? 134 : 40
  const w = 1920 - x - 40
  const h = height ? height - 13 : CARD_H
  return { x, w, h, inner: { w: w - BORDER * 2, h: h - BORDER * 2 } }
}

export const bannerGap = (after) => ABOVE[after] || 0

// The content stacked up from the bottom: the ratings, the facts line, the release label, then the
// logo or title headH tall. metaH is 0 without a facts line.
export const bannerStack = (innerH, ratingsH, metaH, labelH, headH) => {
  let y = innerH - CONTENT.y
  const ratingsY = y - ratingsH
  y = ratingsY
  let metaY = y
  if (metaH) {
    metaY = y - META_BELOW - metaH
    y = metaY - ABOVE.info
  }
  let labelY = y
  if (labelH) {
    labelY = y - labelH
    y = labelY - ABOVE.release
  }
  return { ratingsY, metaY, labelY, headY: y - headH }
}

// A window of up to seven dots around the current one, keyed by slide, each placed from the strip's
// left. The current dot is 27 wide and the rest 10, 7 apart.
export const bannerDots = (n, cur) => {
  if (n < 2) return { keys: [], map: {}, w: 0 }
  const shown = Math.min(n, MAX_DOTS)
  const start = Math.max(0, Math.min(cur - Math.floor(shown / 2), n - shown))
  const keys = []
  const map = {}
  let x = 0
  for (let i = 0; i < shown; i++) {
    const on = start + i === cur
    const k = String(start + i)
    keys.push(k)
    map[k] = { x, w: on ? 27 : 10, on }
    x += (on ? 27 : 10) + 7
  }
  return { keys, map, w: x - 7 }
}

// Each piece's rect in the art's box, innerW by innerH, from sizes of [w, h]: the facts with the 5px
// under them, and the head as tall as the logo box or the title line
export const bannerPieces = ({ innerW, innerH, sizes }) => {
  const size = (id) => sizes[id] || [0, 0]
  const h = (id) => size(id)[1]
  const info = h('info')
  const at = bannerStack(innerH, h('ratings'), info ? info - META_BELOW : 0, h('release'), h('logo'))
  const rect = (id, y) => ({ x: CONTENT.x, y, w: size(id)[0], h: h(id) })
  return {
    logo: rect('logo', at.headY),
    release: rect('release', at.labelY),
    info: rect('info', at.metaY),
    ratings: rect('ratings', at.ratingsY),
    dots: { x: innerW - DOTS.x - size('dots')[0], y: DOTS.y, w: size('dots')[0], h: h('dots') },
  }
}
