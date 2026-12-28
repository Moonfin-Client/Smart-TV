// The media bar previews' pure layout, importing only what runs in node so mediaBarMath.check.mjs can
// test it.
import $L from '../../../services/i18n.js'
import { NEW_EPISODES, NEW_MOVIE, NEW_SEASON, NEW_SERIES, newReleaseKindsOf } from '../../../utils/mediaBarNewRelease.js'

// The slides a bar previews with, { items, releases }: the sample titles over again up to Item Count,
// and the release labels by title. The bar only labels a title when something came out lately, so while
// the banner is on the first series or movie goes to the front with a sample of the first label picked.
// Show Tagline draws the one label it changes.
const SAMPLE_RELEASES = [
  { kind: NEW_SEASON, season: 2 },
  { kind: NEW_SERIES, season: 1 },
  { kind: NEW_EPISODES, season: 2, episode: 5 },
  { kind: NEW_MOVIE },
]
export const sampleSlides = (raw, s, focusKey = null) => {
  let list = raw
  const releases = {}
  const picked = s.mediaBarNewReleaseBanner ? newReleaseKindsOf(s.mediaBarNewReleaseKinds) : []
  const label = SAMPLE_RELEASES.find(({ kind }) => picked.indexOf(kind) >= 0 && (focusKey !== 'mediaBarNewMovieDetail' || kind === NEW_MOVIE))
  const lead = label && raw.find((item) => item.Type === (label.kind === NEW_MOVIE ? 'Movie' : 'Series'))
  if (lead) {
    const tagline = label.kind === NEW_MOVIE && s.mediaBarNewMovieDetail !== false ? (lead.Taglines || [])[0] || $L('Tagline') : ''
    releases[lead.Id] = { ...label, tagline }
    list = [lead].concat(raw.filter((item) => item !== lead))
  }
  const items = []
  const count = list.length ? s.featuredItemCount || 10 : 0
  while (items.length < count) items.push(list[items.length % list.length])
  return { items, releases }
}

// The stand-in bar drawn while the sample items load, on its 320 by 140 box: { x, y, w, h, r, c, a }
// boxes, with grad set on the accent to surface backdrops.
export const fallbackShapes = (mode, t) => {
  const strong = t.onSurfaceA(0.78)
  const weak = t.onSurfaceA(0.3)
  const poster = t.onSurfaceA(0.16)
  // The renderer's rounding eats a 2px tall pill under the stand in's 3x scale, so those stay square.
  const bar = (x, y, w, h, c, r = h > 2 ? h / 2 : 0) => ({ x, y, w, h, r, c, a: 1 })
  const post = (x, y, w, a = 1) => ({ x, y, w, h: w * 1.5, r: 3, c: poster, a })
  const back = (x, y, w, h, r = 0) => ({ x, y, w, h, r, c: '#ffffffff', a: 1, grad: true })
  // Moonfin and Aya run past the box and clip.
  if (mode === 'moonfin') return [back(0, 0, 336, 156), bar(8, 137, 46, 4, strong), bar(8, 144, 28, 4, weak)]
  if (mode === 'makd') {
    return [back(0, 0, 320, 140), bar(12.8, 5, 34, 6, strong), bar(12.8, 15, 24, 3, weak), bar(12.8, 22, 6, 6, weak, 3), bar(21.8, 22, 14, 6, strong), bar(38.8, 22, 6, 6, weak, 3)]
  }
  if (mode === 'bookshelf') return [0, 1, 2, 3, 4].map((i) => post(103 + i * 24, 56.5, 18))
  if (mode === 'gallery') {
    let x = 109
    return [14, 14, 22, 14, 14].map((w, i) => {
      const p = post(x, (140 - w * 1.5) / 2, w, i === 2 ? 1 : 0.5)
      x += w + 6
      return p
    })
  }
  if (mode === 'aya') {
    return [back(6, 6, 320, 140, 6), bar(14, 14, 42, 5, strong), bar(298, 12, 8, 2, strong), bar(308, 12, 5, 2, weak), bar(315, 12, 5, 2, weak)]
  }
  return [back(0, 0, 320, 140), { x: 11.2, y: 39.2, w: 297.6, h: 61.6, r: 5, c: t.onSurfaceA(0.12), a: 1 }, bar(19.2, 68, 38, 4, strong)]
}

// CSS "to bottom right" across a w by h box, as a CSS angle.
export const toBottomRight = (w, h) => 180 - (Math.atan(h / w) * 180) / Math.PI
