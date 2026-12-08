// Marquee's sizes and where its parts go, in canvas pixels.
import { textWidth } from '../../../ui/components/details/measure.js'
import { themeSpacing } from '../../../ui/text.js'
import { languageName } from '../../../utils/languageNames.js'
import { formatFileSize } from '../../../utils/formatFileSize.js'
import { videoResolutionLabel } from '../../../utils/helpers.js'
import { videoRangeLabel } from '../../../utils/videoRange.js'
import { bulbPoints } from './marqueeRules.js'

export const PAD_RIGHT = 72
export const marqueeLeft = (room) => (room === 'rail' ? 180 : room === 'control' ? 120 : 72)
// The tab bar sits under the toolbar, or at the top beside a sidebar.
export const marqueeTop = (navLeft) => (navLeft ? 60 : 122)

export const TAB_H = 54
export const TAB_R = 27
export const TAB_FONT = 21
const TAB_PAD = 21
const TAB_MIN = 144
const TAB_MAX = 225

// Places each tab along the bar and works out how far the bar slides to keep the focused tab inside `maxW`.
export const tabsLayout = (tabs, maxW, focused) => {
  let x = 0
  const placed = tabs.map((tab) => {
    const w = Math.max(TAB_MIN, Math.min(TAB_MAX, TAB_PAD * 2 + textWidth(tab.label, TAB_FONT, 'bold')))
    const out = { ...tab, x, w }
    x += w
    return out
  })
  const total = x
  const on = placed[focused] || placed[0]
  const shift = total <= maxW || !on ? 0 : Math.max(0, Math.min(total - maxW, on.x + on.w / 2 - maxW / 2))
  return { placed, w: Math.min(total, maxW), total, shift }
}

export const STRIP_H = 60
const TILE = 60
const TILE_GAP = 12
export const TICKET = { glyph: 31.5, label: 19.5, stub: 16.5, r: 18, min: 330, max: 528 }

// The stub's text box uses the theme's letter spacing plus a few spare pixels, since a box at exactly
// the measured width cut "1 album" short on webOS 3.
const stubTextW = (stub) => Math.min(Math.ceil(textWidth(stub, TICKET.stub, 'bold', themeSpacing())) + 4, 150)

// The strip starts with the ticket when there is one, followed by 60px tiles 12px apart. The ticket
// holds a glyph and a label, then the stub past a perforation, and its width grows with them between
// 330 and 528. The label gets whatever width is left.
export const stripLayout = (buttons, { ticket, stub }) => {
  let x = 0
  const placed = buttons.map((b, i) => {
    const lead = ticket && i === 0
    const stubW = lead && stub ? stubTextW(stub) : 0
    const chrome = 15 + TICKET.glyph + 9 + 15 + (stubW ? 4.5 + 18 + stubW + 18 : 0)
    const w = lead ? Math.max(TICKET.min, Math.min(TICKET.max, chrome + textWidth(b.label, TICKET.label, 'bold'))) : TILE
    const labelW = lead ? w - chrome : 0
    const out = { b, i, x, w, h: STRIP_H, ticket: lead, stubW, labelW }
    x += w + TILE_GAP
    return out
  })
  return { placed, w: Math.max(0, x - TILE_GAP), h: STRIP_H }
}

// The line beside the strip shows the picked audio and subtitle, the resolution and range, and the file size.
export const mediaPieces = (ms, tracks, showsSection) => {
  if (!ms) return []
  const streams = ms.MediaStreams || []
  const audios = streams.filter((x) => x.Type === 'Audio')
  const subs = streams.filter((x) => x.Type === 'Subtitle')
  const out = []
  const audio = audios[tracks ? tracks.audio : 0]
  if (audio && audio.Language) out.push({ icon: 'icons/d/audio.webp', text: languageName(audio.Language) || String(audio.Language).toUpperCase() })
  const sub = tracks && tracks.subtitle >= 0 ? subs[tracks.subtitle] : null
  if (sub && sub.Language) out.push({ icon: 'icons/d/subtitle.webp', text: languageName(sub.Language) || String(sub.Language).toUpperCase() })
  const video = streams.find((x) => x.Type === 'Video')
  if (video && showsSection('versionBadge')) {
    const res = videoResolutionLabel(ms)
    const range = videoRangeLabel(video)
    const text = [res, range && range !== 'SDR' ? range : ''].filter(Boolean).join(' ')
    if (text) out.push({ text })
  }
  const size = formatFileSize(ms.Size)
  if (size) out.push({ text: size })
  return out
}

// Draws the lit ring of bulbs around a tab into an image, once per size and color. It's empty where
// the canvas can't make one.
const rings = new Map()
export const BULB_R = 3
export const bulbRing = (w, h, r, color, square) => {
  const key = `${w}|${h}|${r}|${color}|${square ? 1 : 0}`
  if (rings.has(key)) return rings.get(key)
  let url = ''
  try {
    const canvas = document.createElement('canvas')
    canvas.width = Math.ceil(w)
    canvas.height = Math.ceil(h)
    const ctx = canvas.getContext('2d')
    if (ctx) {
      const hex = String(color)
      ctx.fillStyle = `#${hex.slice(1, 7)}`
      bulbPoints(w, h, r).forEach((pt) => {
        ctx.beginPath()
        if (square) ctx.rect(pt.x - BULB_R, pt.y - BULB_R, BULB_R * 2, BULB_R * 2)
        else ctx.arc(pt.x, pt.y, BULB_R, 0, Math.PI * 2)
        ctx.fill()
      })
      url = canvas.toDataURL('image/png')
    }
  } catch (e) {
    url = ''
  }
  rings.set(key, url)
  return url
}
