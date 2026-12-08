// The lines Stage, Premiere and Quick Look share: the facts line, the codec chips and the ratings,
// laid out as display lists. `center` lines each wrapped line up in the middle, for Premiere.
import { cssShift, fontFor, themeSpacing } from '../../../ui/text.js'
import { textWidth } from '../../../ui/components/details/measure.js'
import { formatDetailReleaseDate } from '../../../utils/dateFormat.js'
import { metaPieces, ratingValues } from '../modern/meta.js'
import { ratingEntries, ratingsRow } from '../modern/hero.js'
import { drawStatusPill, drawStatusPills, statusPillH, statusPillsW, statusPillW } from '../statusPill.js'

// A Seerr title's TMDB art has no server blur, so a small size of it stands in for one.
// shortcut: w300 stretched is softer than sharp but not a 20px blur, draw a real blur if it reads too crisp.
export const softExternal = (url, blur) => (blur > 0 && /image\.tmdb\.org|\/t\/p\/w\d+\//.test(url) ? url.replace(/\/w\d+\//, '/w300/') : url)

// A width with the element's own letter spacing `ls`, which replaces the Neon Pulse body's 0.6px
// that textWidth counts in that face. No `ls` keeps the inherited spacing.
const spacedW = (str, size, weight, ls) => {
  const s = String(str)
  const inherit = /^neon-/.test(fontFor(s, weight)) ? themeSpacing() : 0
  return textWidth(s, size, weight) + (ls ? (ls - inherit) * s.length : 0)
}

export const txt = (out, k, x, y, str, size, weight, color, extra) => {
  out.texts.push({ k, x: Math.round(x * 100) / 100, y: y + cssShift(size), text: str, size, font: fontFor(str, weight), color, lh: 0, ...extra })
}

// Wraps items into lines, then hands each one its place. `items` carry w and h.
const flow = (items, maxW, gapX, center) => {
  const lines = []
  let line = []
  let x = 0
  items.forEach((it) => {
    if (line.length && x + gapX + it.lead + it.w > maxW) {
      lines.push({ items: line, w: x })
      line = []
      x = 0
    }
    // A wrapped line starts with its piece, not a bullet.
    const gap = line.length ? gapX : 0
    const lead = line.length ? it.lead : 0
    line.push({ ...it, lead, x: x + gap })
    x += gap + lead + it.w
  })
  if (line.length) lines.push({ items: line, w: x })
  return lines.map((ln) => ({ ...ln, shift: center ? (maxW - ln.w) / 2 : 0, h: Math.max(...ln.items.map((it) => it.h)) }))
}

const BULLET = '•'
// The theme's onBackground at alpha `a`, which Core's Stage writes its facts in, or white without tokens.
const ink = (t, a, white) => (t && t.ob ? t.ob(a) : white)

// Stage's facts: no episode number, genres split by bullets, the file size trailing, a bullet
// before every piece but the first, the parental rating on a tinted badge.
export const stagePieces = (v) => {
  const it = v.item
  const L = v.lists
  const pieces = metaPieces({
    item: it.Type === 'Episode' ? { ...it, ParentIndexNumber: null } : it, settings: v.settings, year: formatDetailReleaseDate(it, { showFullDate: Boolean(v.settings?.detailShowFullDate), dateFormat: v.settings?.dateFormat }),
    officialRating: it.OfficialRating || '', runtime: v.runtime, endsAt: v.endsAt, seasonCount: it.ChildCount || L.seasons.length || 0,
    genres: it.Genres || [], episodes: L.episodes, episodeRatings: L.episodeRatings, playlistTracks: v.playlistTracks || [],
    upcomingText: v.upcoming, seerr: v.seerr,
  })
  const genres = (it.Genres || []).slice(0, 3)
  const out = pieces.map((p) => {
    if (p.kind === 'text' && genres.length && p.text === genres.join(' · ')) return { ...p, text: genres.join(' • ') }
    if (p.kind === 'text' && it.OfficialRating && p.text === it.OfficialRating) return { ...p, rating: true }
    return p
  })
  if (v.techSize) out.push({ kind: 'text', text: v.techSize })
  return out
}

// The facts line's text shadow, which the status pills turn off.
const META_SHADOW = { color: '#00000080', x: 0, y: 1, blur: 4 }

// The facts line at 20px bold on a 32px line. Returns its height.
export const stageMetaLine = (out, pieces, x0, y0, maxW, t, { center = false, k = 'm', ls = 0 } = {}) => {
  const tw = (str, size, weight) => spacedW(str, size, weight, ls)
  const bulletW = 10 + tw(BULLET, 20) + 10
  const items = pieces.map((p, i) => {
    let w
    if (p.kind === 'seerr') w = 10 + statusPillsW(p.pills)
    else if (p.kind === 'pill') w = statusPillW(p.pill)
    else if (p.rating) w = 20 + tw(p.text, 18, 'medium')
    else w = tw(p.text, 20, 'bold')
    return { p, lead: i ? bulletW : 0, w, h: 32 }
  })
  let y = y0
  flow(items, maxW, 0, center).forEach((ln, li) => {
    const py = y + (ln.h - statusPillH()) / 2
    ln.items.forEach((it, ii) => {
      const key = `${k}${li}-${ii}`
      let x = x0 + ln.shift + it.x
      if (it.lead) {
        txt(out, `${key}d`, x + 10, y + (ln.h - 32) / 2, BULLET, 20, 'regular', ink(t, 0.6, '#ffffff99'), { lh: 32, ls, shadow: META_SHADOW })
        x += it.lead
      }
      const p = it.p
      if (p.kind === 'seerr') drawStatusPills(out, `${key}p`, x + 10, py, p.pills)
      else if (p.kind === 'pill') drawStatusPill(out, key, x, py, p.pill)
      else if (p.rating) {
        const by = y + (ln.h - 31.2) / 2
        out.rects.push({ k: `${key}b`, x, y: by, w: it.w, h: 31.2, r: 7, color: t.accentA(0.15) })
        txt(out, key, x + 10, by + 3, p.text, 18, 'medium', ink(t, 1, '#ffffffff'), { lh: 25.2, ls, shadow: META_SHADOW })
      } else {
        txt(out, key, x, y + (ln.h - 32) / 2, p.text, 20, 'bold', ink(t, 1, '#ffffffff'), { lh: 32, ls, shadow: META_SHADOW })
      }
    })
    y += ln.h
  })
  return y - y0
}

// The codec chips: 18px on a 1px outline, 10px apart and 7px between lines. Returns its height.
export const stageTechLine = (out, chips, x0, y0, maxW, t, { center = false, k = 'c', ls = 0 } = {}) => {
  if (!chips.length) return 0
  const items = chips.map((label) => ({ label, lead: 0, w: 26 + spacedW(label, 18, 'bold', ls), h: 35.2 }))
  let y = y0
  flow(items, maxW, 10, center).forEach((ln, li) => {
    ln.items.forEach((it, ii) => {
      const x = x0 + ln.shift + it.x
      out.rects.push({ k: `${k}${li}-${ii}r`, x, y, w: it.w, h: 35.2, r: 7, color: '#00000001', bw: 1, bc: ink(t, 0.3, '#ffffff4d') })
      txt(out, `${k}${li}-${ii}`, x + 13, y + 5, it.label, 18, 'bold', ink(t, 1, '#ffffffff'), { lh: 25.2, ls })
    })
    y += 35.2 + 7
  })
  return y - 7 - y0
}

// The ratings row as Modern draws it, from the view the page hands over. `labels` false leaves the
// source names off, as Quick Look does.
export const stageRatings = (out, v, x0, y0, maxW, t, { center = false, labels } = {}) => {
  const s = v.settings
  const entries = ratingEntries(ratingValues(v.item, s, v.mdbRatings || []))
  if (!entries.length) return 0
  const style = { labels: labels === false ? false : s.showRatingLabels !== false, badges: s.showRatingBadges !== false }
  return ratingsRow(out, entries, x0, y0, maxW, style, t, center)
}
