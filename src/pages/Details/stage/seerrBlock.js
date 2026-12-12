// The Seerr block for Stage and Premiere: Seerr's name as a row title, then the Genres and Tags
// chip, the production facts three to a line and where it streams, 18px apart. Laid out as a
// display list from the same numbers Modern's Seerr tab uses. Classic and Nouveau draw their facts
// with seerrFactsList too.
import $L from '../../../services/i18n.js'
import { cssShift, fontFor } from '../../../ui/text.js'
import { textWidth, wrapLines } from '../../../ui/components/details/measure.js'
import { emptyList } from './Draw.js'
import { theme } from '../../../ui/theme.js'
import { seerrFactsAndStreaming } from '../../../utils/seerrMediaFacts.js'

const GAP = 18

// The Genres and Tags chip's fill, edge and ink, at rest or focused, in the theme's chip colors as the
// info line's pills take them. The Moonfin theme keeps a slate fill, since its own chip fill is a
// faint blue that would read as a different control.
export const seerrChipLook = (on) => {
  const t = theme()
  if (t.id === 'moonfin') return { color: on ? '#4b5563ff' : '#374151ff', bw: 0, bc: '#00000000', ink: '#ffffffff' }
  return { color: t.chipBackground, bw: on ? 2 : t.chipBorder.w, bc: on ? t.focus : t.chipBorder.color, ink: t.onSurface }
}

// Seerr's production facts three to a line, then where it streams, each in its own box `w` wide and
// `gap` apart, as a list from (0, 0) with each text at the top of its line. `facts` and `providers`
// come from seerrFactsAndStreaming, and either can be null. `factsH` is the facts box's height.
export const seerrFactsList = (facts, providers, w, gap) => {
  const out = emptyList()
  const text = (k, x, y, t, size, weight, color, lh = 33) => out.texts.push({ k, x, y, text: t, size, font: fontFor(t, weight), color, lh })
  let y = 0
  let factsH = 0
  if (facts) {
    let ly = 15
    const box = { k: 'facts', x: 0, y: 0, w, h: 0, r: 10, color: theme().os(0.06), bw: 1, bc: theme().os(0.12) }
    out.rects.push(box)
    // The three columns share the width, 378px apart at 1142.
    const col = (w - 8) / 3
    for (let i = 0, li = 0; i < facts.length; i += 3, li++) {
      if (li) {
        ly += 10
        out.rects.push({ k: `rule${li}`, x: 21, y: ly, w: w - 42, h: 1, color: theme().os(0.1) })
        ly += 11
      }
      facts.slice(i, i + 3).forEach((f, ci) => {
        const x = 21 + ci * col
        if (ci) out.rects.push({ k: `sep${li}-${ci}`, x: x - 17, y: ly + 18, w: 1, h: 32, color: theme().os(0.1) })
        text(`fl${li}-${ci}`, x, ly, f.label, 14, 'medium', theme().os(0.6))
        text(`fv${li}-${ci}`, x, ly + 36, f.value, 16, 'bold', theme().onSurface)
      })
      ly += 69
    }
    factsH = box.h = ly + 15
    y = factsH
  }
  if (providers) {
    if (y) y += gap
    const top = y
    const box = { k: 'streaming', x: 0, y: top, w, h: 0, r: 10, color: theme().os(0.06), bw: 1, bc: theme().os(0.12) }
    out.rects.push(box)
    text('streamLabel', 21, top + 15, $L('Streaming on'), 14, 'medium', theme().os(0.6))
    let px = 21
    let py = top + 15 + 33 + 10
    let rowH = 0
    providers.forEach((p, i) => {
      if (px + 92 > w - 21) {
        px = 21
        py += rowH + 10
        rowH = 0
      }
      out.imgs.push({ k: `sl${i}`, x: px + 14, y: py, w: 64, h: 64, src: p.logo, r: 12 })
      const names = wrapLines(p.name || '', 14, 'bold', 92)
      names.forEach((n, j) => text(`sn${i}-${j}`, px + (92 - textWidth(n, 14, 'bold')) / 2, py + 70 + j * 16.8, n, 14, 'bold', theme().onSurface, 16.8))
      rowH = Math.max(rowH, 70 + names.length * 16.8)
      px += 92 + 20
    })
    box.h = py + rowH + 10 + 15 - top
    y = top + box.h
  }
  return { ...out, h: y, factsH }
}

export const seerrBlock = (sr, { title = true, w = 1142, sectionTitle = false } = {}) => {
  const out = emptyList()
  const pieces = (sr && sr.pieces) || {}
  if (!sr || !sr.details || !(pieces.chips || pieces.facts || pieces.streaming)) return null
  const text = (k, x, y, t, size, weight, color, lh = 33) => out.texts.push({ k, x, y: y + cssShift(size), text: t, size, font: fontFor(t, weight), color, lh })
  let y = 0
  let chip = null
  if (title && sectionTitle) {
    // Inside one of Premiere's frames, the title takes the frame title's look.
    const label = String(sr.displayName || 'Seerr').toUpperCase()
    out.texts.push({ k: 'title', x: 0, y: cssShift(23.4), text: label, size: 23.4, font: fontFor(label, 'bold'), color: theme().ob(0.75), lh: 33.46, ls: 3.3 })
    y = 33.46
  } else if (title) {
    text('title', 0, 0, sr.displayName || 'Seerr', 36.7, 'regular', theme().accentTitles ? theme().accent : theme().onSurface, 46.6)
    y = 46.6
  }
  if (pieces.chips) {
    if (y > 0) y += GAP
    const label = $L('Genres and Tags')
    const w = 20 + textWidth(label, 14) + 20
    chip = { x: 0, y, w, h: 53 }
    const look = seerrChipLook(false)
    out.rects.push({ k: 'chip', x: 0, y, w, h: 53, r: 26.5, color: look.color, bw: look.bw, bc: look.bc })
    text('chipText', 20, y + 10, label, 14, 'regular', look.ink)
    y += 53
  }
  const { facts, providers } = seerrFactsAndStreaming(sr)
  if (facts || providers) {
    if (y > 0) y += GAP
    const list = seerrFactsList(facts, providers, w, GAP)
    const top = y
    out.rects.push(...list.rects.map((r) => ({ ...r, y: r.y + top })))
    out.imgs.push(...list.imgs.map((im) => ({ ...im, y: im.y + top })))
    out.texts.push(...list.texts.map((tx) => ({ ...tx, y: tx.y + top + cssShift(tx.size) })))
    y += list.h
  }
  return { list: out, h: y, chip }
}
