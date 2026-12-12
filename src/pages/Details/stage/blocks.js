// The title, info, poster and overview Stage and a theme's tree both draw, each as a display list
// from 0,0 in the width it gets, with the size it takes. Stage stacks the rest beside its poster and
// draws Seerr's tags, facts and streaming as one block, while the tree places each part in its own
// block, those three Seerr panels included.
import { overviewBox, taglineBlock, textWidth, wrapLines } from '../../../ui/components/details/measure.js'
import { fontFor } from '../../../ui/text.js'
import { OVERVIEW_W } from '../../../theme/screenLayout.js'
import { emptyList } from './Draw.js'
import { stageMetaLine, stagePieces, stageRatings, stageTechLine, txt } from './layout.js'
import { stagePoster, stageSubtitle } from './stageRules.js'
import { personDateLines } from '../../../utils/personCredits.js'
import { detailOriginalTitleSubtitle, eligibleOriginalTitle, formatInlineTitle } from '../../../utils/originalTitle.js'

export const POSTER_W = 388
export const OVERVIEW_LH = 35.1

const gapAfter = (y, gap) => (y > 0 ? y + gap : y)
const inkOf = (t) => (a, white) => (t && t.ob ? t.ob(a) : white)
const weightOf = (font) => (/bold/i.test(font) ? 'bold' : /medium/i.test(font) ? 'medium' : 'regular')

// How far right a display list draws, for a block that reports the width its text runs to.
const rightEdge = (list) => {
  let right = 0
  list.rects.concat(list.imgs).forEach((r) => (right = Math.max(right, r.x + r.w)))
  list.texts.forEach((tx) => {
    const w = textWidth(String(tx.text).replace(/\[\/?i\]/g, ''), tx.size, weightOf(tx.font))
    right = Math.max(right, tx.x + (tx.maxw ? Math.min(tx.maxw, w) : w))
  })
  return right
}

// A list's entries moved by dx and dy, added to out.
export const addAt = (out, list, dx, dy) => {
  const at = (e) => ({ ...e, x: e.x + dx, y: e.y + dy })
  list.rects.forEach((e) => out.rects.push(at(e)))
  list.imgs.forEach((e) => out.imgs.push(at(e)))
  list.texts.forEach((e) => out.texts.push(at(e)))
  return out
}

// The logo, or the title in up to two lines, then the original title and a season's or an episode's
// own line. `logo` is the probed {url, w, h}, with no width while it loads, or null without one.
export const titleBlock = (v, logo, W) => {
  const it = v.item
  const s = v.settings
  const ink = inkOf(v.tokens)
  const out = emptyList()
  const partOfShow = it.Type === 'Season' || it.Type === 'Episode'
  let y = 0
  let across = 0
  const name = (partOfShow && it.SeriesName) || it.Name || ''
  const origTitle = eligibleOriginalTitle(it)
  const origSub = detailOriginalTitleSubtitle(name, origTitle, s.detailOriginalTitleMode, Boolean(logo && logo.w))
  if (logo && logo.w) {
    const k = Math.min(1, Math.min(600, W) / logo.w, 173 / logo.h)
    out.imgs.push({ k: 'logo', x: 0, y, w: logo.w * k, h: logo.h * k, src: logo.url, fit: 'contain' })
    y += logo.h * k
    across = W
  } else if (!logo) {
    const lines = wrapLines(formatInlineTitle(name, origTitle, s.detailOriginalTitleMode), 63, 'bold', W, 2)
    lines.forEach((ln, i) => {
      txt(out, `title${i}`, 0, y + i * 69.3, ln, 63, 'bold', ink(1, '#ffffffff'), { lh: 69.3 })
      across = Math.max(across, textWidth(ln, 63, 'bold'))
    })
    y += lines.length * 69.3
  }
  if (origSub) {
    y += 6
    txt(out, 'origTitle', 0, y, origSub, 24, 'medium', ink(0.72, '#ffffffb8'), { lh: 30, maxw: W, maxlines: 1 })
    across = Math.max(across, textWidth(origSub, 24, 'medium'))
    y += 30
  }
  const subtitle = stageSubtitle(it)
  if (subtitle) {
    y += 13
    const lines = wrapLines(subtitle, 43, 'bold', W, 2)
    lines.forEach((ln, i) => {
      txt(out, `sub${i}`, 0, y + i * 47.3, ln, 43, 'bold', ink(1, '#ffffffff'), { lh: 47.3 })
      across = Math.max(across, textWidth(ln, 43, 'bold'))
    })
    y += lines.length * 47.3
  }
  return { list: out, size: [Math.min(W, across), y] }
}

// The facts line, the file's chips, a recording's incomplete line, the ratings and the tagline, one
// under another. A person's line is when they lived and where they were born.
export const infoBlock = (v, W) => {
  const t = v.tokens
  const ink = inkOf(t)
  const out = emptyList()
  const it = v.item
  const pieces =
    it.Type === 'Person'
      ? personDateLines(it.PremiereDate, it.EndDate)
          .concat(v.birthPlace ? [v.birthPlace] : [])
          .map((text) => ({ kind: 'text', text }))
      : stagePieces(v)
  let y = stageMetaLine(out, pieces, 0, 0, W, t)
  if (v.techChips.length) {
    y = gapAfter(y, 10)
    y += stageTechLine(out, v.techChips, 0, y, W, t)
  }
  if (v.incomplete) {
    y = gapAfter(y, 8)
    txt(out, 'incomplete', 0, y, v.incomplete, 20, 'bold', '#e0a33cff', { lh: 33, maxw: W, maxlines: 1 })
    y += 33
  }
  const ratingsY = gapAfter(y, 17)
  const ratingsH = it.Type === 'Person' ? 0 : stageRatings(out, v, 0, ratingsY, W, t)
  if (ratingsH) y = ratingsY + ratingsH
  if (v.tagline) {
    y = gapAfter(y, 20)
    y += taglineBlock(v.tagline, 27, 40.5, Math.min(W, OVERVIEW_W)).draw(out, 0, y, ink(0.82, '#ffffffd1'))
  }
  return { list: out, size: [Math.min(W, rightEdge(out)), y] }
}

// The poster as wide as its cell up to 388px, its picture in one list, and its favorite and watched
// marks and progress in another that draws over it.
export const posterBlock = (v, W) => {
  const it = v.item
  const t = v.tokens
  const poster = stagePoster(v.server, it, v.settings)
  const k = Math.min(1, W / POSTER_W)
  const pw = POSTER_W * k
  const ph = (poster.wide ? 218 : 582) * k
  const pic = emptyList()
  const marks = emptyList()
  pic.rects.push({ k: 'posterBg', x: 0, y: 0, w: pw, h: ph, r: 13, color: '#ffffff0f' })
  if (poster.url) pic.imgs.push({ k: 'poster', x: 0, y: 0, w: pw, h: ph, src: poster.url, r: 13 })
  else pic.imgs.push({ k: 'posterIcon', x: pw / 2 - 32, y: ph / 2 - 32, w: 64, h: 64, src: it.Type === 'Person' ? 'icons/d/core_person.webp' : 'icons/d/series.webp', color: '#ffffff4d', fit: 'contain' })
  const ud = it.UserData || {}
  const onBadge = t.onBadge || '#ffffffff'
  if (ud.IsFavorite) {
    marks.rects.push({ k: 'fav', x: 10, y: 10, w: 43, h: 43, r: 21.5, color: '#f44336ff', bw: 1.5, bc: '#ffffffff' })
    marks.imgs.push({ k: 'favI', x: 19, y: 19, w: 25, h: 25, src: 'icons/d/favorite.webp', color: onBadge })
  }
  if (ud.Played) {
    marks.rects.push({ k: 'seen', x: pw - 53, y: 10, w: 43, h: 43, r: 21.5, color: t.badgeWatched || '#00a4dce6', bw: 1.5, bc: onBadge })
    marks.imgs.push({ k: 'seenI', x: pw - 44.5, y: 18.5, w: 26, h: 26, src: 'icons/d/watched.webp', color: onBadge })
  }
  const progress = ud.PlayedPercentage || 0
  if (progress > 0 && progress < 100) {
    marks.rects.push({ k: 'track', x: 10, y: ph - 20, w: pw - 20, h: 10, r: 5, color: '#0000008a' })
    marks.rects.push({ k: 'fill', x: 10, y: ph - 20, w: ((pw - 20) * progress) / 100, h: 10, r: 5, color: t.accent || '#00a4dcff' })
  }
  return { pic, marks, size: [pw, ph] }
}

// The overview in W, up to the widest it runs. Past four lines it shows four and opens up on a
// press, and only then takes focus.
export const overviewBlock = (text, W, expanded) => {
  const box = overviewBox(text, 23.4, Math.min(W, OVERVIEW_W), 4, expanded)
  const h = !box.canToggle ? box.lines * OVERVIEW_LH : expanded ? Math.min(319, 36 + box.lines * OVERVIEW_LH + 12 + 33) : 36 + 4 * OVERVIEW_LH + 12 + 33
  return { text, font: fontFor(text), box, h }
}
