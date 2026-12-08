// The status pill every detail style draws: a series' status, a Seerr status or the next episode's
// date on a solid rounded fill, in white bold text that keeps one size whatever the line around it.
import $L from '../../services/i18n.js'
import { cssShift, fontFor } from '../../ui/text.js'
import { textWidth } from '../../ui/components/details/measure.js'
import { theme } from '../../ui/theme.js'

// The label's size, 12px scaled up for the 1920 canvas. Nouveau draws at 1x and passes 12.
const STATUS_PILL_SIZE = 18

// Padding, corners, line height, icon and letter spacing are all shares of the label's size.
const PAD_X = 0.6
const PAD_Y = 0.2
const RADIUS = 0.4
const LINE = 1.2
const ICON = 1.15
const ICON_GAP = 0.35
const SPACING = 0.05
const WHITE = '#ffffffff'

// Takes the server's status or TMDB's, like "Canceled" or "In Production", in any case.
export const seriesStatusOf = (raw) => {
  const value = String(raw == null ? '' : raw).trim().toLowerCase()
  if (!value) return null
  if (value === 'ended' || value === 'canceled') return 'ended'
  if (value === 'unreleased' || value === 'planned' || value === 'in production' || value === 'pilot') return 'unreleased'
  return 'continuing'
}

const seriesStatusLabel = (key) => (key === 'ended' ? $L('Ended') : key === 'unreleased' ? $L('Unreleased') : $L('Continuing'))

// Continuing and Ended keep their colors on every theme, so a status reads the same everywhere.
const seriesStatusColor = (key) => (key === 'ended' ? '#708090ff' : key === 'unreleased' ? theme().status.pending : '#008080ff')

export const seriesStatusPill = (raw) => {
  const key = seriesStatusOf(raw)
  return key ? { text: seriesStatusLabel(key), color: seriesStatusColor(key) } : null
}

export const upcomingPill = (text) => ({ text, color: theme().accent, icon: 'icons/d/calendar.webp' })

const SEERR_STATUS = { green: 'available', purple: 'requested', yellow: 'pending', red: 'error' }

export const seerrPillColor = (name) => (SEERR_STATUS[name] ? theme().status[SEERR_STATUS[name]] : '#808080ff')

export const seerrPill = (p) => ({ text: p.text, color: seerrPillColor(p.color) })

export const statusPillH = (size = STATUS_PILL_SIZE) => size * (LINE + 2 * PAD_Y)

const iconRoom = (pill, size) => (pill.icon ? size * (ICON + ICON_GAP) : 0)

export const statusPillW = (pill, size = STATUS_PILL_SIZE) => 2 * size * PAD_X + iconRoom(pill, size) + textWidth(pill.text, size, 'bold', size * SPACING)

// Adds the fill (`${k}r`), the icon (`${k}i`) and the label (k) to a Draw.js display list with the
// pill's top left at x, y, and returns its width. A pill wider than maxW stops there and its label
// is cut short.
export const drawStatusPill = (out, k, x, y, pill, { size = STATUS_PILL_SIZE, maxW = 0 } = {}) => {
  const full = statusPillW(pill, size)
  const w = maxW > 0 && maxW < full ? maxW : full
  const h = statusPillH(size)
  out.rects.push({ k: `${k}r`, x, y, w, h, r: theme().isPixel ? 0 : size * RADIUS, color: pill.color, bw: 0, bc: '#00000000' })
  const tx = x + size * PAD_X + iconRoom(pill, size)
  if (pill.icon) {
    const s = size * ICON
    out.imgs.push({ k: `${k}i`, x: x + size * PAD_X, y: y + (h - s) / 2, w: s, h: s, src: pill.icon, color: WHITE, r: 0, fit: 'contain' })
  }
  out.texts.push({
    k, x: Math.round(tx * 100) / 100, y: y + size * PAD_Y + cssShift(size), text: pill.text, size, font: fontFor(pill.text, 'bold'), color: WHITE,
    lh: size * LINE, ls: size * SPACING, maxw: w < full ? x + w - size * PAD_X - tx : 0, maxlines: 1, rich: false, shadow: null,
  })
  return w
}

// A row of pills 12px apart, the way Seerr's HD and 4K pills sit. Pill j's keys start with `${k}${j}`.
export const statusPillsW = (pills) => pills.reduce((sum, pill, j) => sum + (j ? 12 : 0) + statusPillW(pill), 0)

export const drawStatusPills = (out, k, x, y, pills) => {
  let px = x
  pills.forEach((pill, j) => {
    px += drawStatusPill(out, `${k}${j}`, px, y, pill) + 12
  })
}
