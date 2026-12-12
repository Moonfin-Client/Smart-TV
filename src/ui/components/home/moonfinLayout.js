// Where the Moonfin media bar puts its pieces. It has no imports, so barLooks.check.mjs can load it in
// node. FeaturedBar.jsx draws by it, and so does a theme's tree with the moonfin look (barLooks.js).

export const LOGO_W = 406
export const LOGO_H = 174
// The logo is an inline image, so its line keeps 6px of descent under it
export const LOGO_DESCENT = 6
export const RELEASE_GAP = 13
// The box's text sits 23px in from its border. The facts keep 9px under them, and the overview sits
// 12px under the ratings.
export const BOX_INSET = 23
export const FACTS_GAP = 9
export const DETAILS_GAP = 12
export const OVERVIEW_H = 84
const DETAILS_MAX = 200
export const DOTS_H = 32

export const logoSpot = (left) => (left ? { x: 186, y: 81 } : { x: 58, y: 130 })

// headH is the logo's height with its descent, or the title's
export const releaseTop = (logoY, headH) => logoY + headH + RELEASE_GAP

// The box's sides: 104 beside the sidebar, 36 under a top bar, 106 clear of the arrows with the peek
// row on, and back out when a trailer drops the box.
export const boxSide = (left, peek, dropped) => (peek > 0 && !dropped ? 106 : left ? 104 : 36)
export const boxPad = (active) => (active ? 9 : 17)
export const boxBottom = (bannerH, dropped) => (dropped ? 1028 : bannerH - 52)
// The details stop at 200px, so a ratings row that wraps cuts into the overview
export const detailsHeight = (ratingsH, overview) => Math.min(DETAILS_MAX, ratingsH + (overview ? DETAILS_GAP + OVERVIEW_H : 0))
export const boxHeight = (edge, pad, factsH, detailsH) => edge * 2 + pad * 2 + factsH + FACTS_GAP + detailsH

export const dotsWidth = (count) => (count ? 48 + (count - 1) * 24 : 0)
export const dotsSpot = (bannerH, w) => ({ x: 960 - w / 2, y: bannerH - 44 })

// The arrows halfway down a bar `h` tall, without the left one beside a sidebar
export const arrowSpots = (count, h, left) => {
  if (count < 2) return []
  const y = Math.round(h / 2) - 35
  const list = [{ x: 1830, y, icon: 'chevron_right' }]
  if (!left) list.unshift({ x: 20, y, icon: 'chevron_left' })
  return list
}

// Each piece's rect as the bar draws it, for a bar `bannerH` tall above the peek row with a card border
// `edge` wide. sizes holds each piece's [w, h]: the logo with its descent, and the facts with the 9px
// under them.
export const moonfinPieces = ({ left, peek, bannerH, edge, sizes }) => {
  const size = (id) => sizes[id] || [0, 0]
  const h = (id) => size(id)[1]
  const rect = (id, x, y) => ({ x, y, w: size(id)[0], h: h(id) })
  const spot = logoSpot(left)
  const side = boxSide(left, peek, false)
  const pad = boxPad(false)
  const boxH = boxHeight(edge, pad, h('info') - FACTS_GAP, detailsHeight(h('ratings'), h('overview') > 0))
  const boxY = boxBottom(bannerH, false) - boxH
  const inX = side + BOX_INSET + edge
  const infoY = boxY + edge + pad
  const ratingsY = infoY + h('info')
  const dots = dotsSpot(bannerH, size('dots')[0])
  return {
    logo: rect('logo', spot.x, spot.y),
    release: rect('release', spot.x, releaseTop(spot.y, h('logo'))),
    card: { x: side, y: boxY, w: 1920 - side * 2, h: boxH },
    info: rect('info', inX, infoY),
    ratings: rect('ratings', inX, ratingsY),
    overview: rect('overview', inX, ratingsY + h('ratings') + DETAILS_GAP),
    dots: rect('dots', dots.x, dots.y),
  }
}
