// Text widths and line breaks worked out before the renderer draws, so a layout can place its text
// ahead of time. Widths come from ui/text.js, which measures the face the text draws in, a theme's
// own (Neon Pulse's Rajdhani, 8-bit Hero's pixel face) included. A width asked for before the faces
// land is an estimate and isn't kept, and whenReady() says when to lay out again. A theme face
// landing later bumps the store's settingsVersion, which lays out again.
import { cssShift, fontFor, textReady, textWidth as faceWidth } from '../../text.js'
import { clampLines } from '../music/musicGrid.js'

let loaded = false

export const whenReady = () => (loaded ? Promise.resolve() : textReady().then(() => (loaded = true)))

export const fontsReady = () => loaded

const RTL_CHAR = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc]/

export const textWidth = (text, size, weight = 'regular', spacing = 0) => {
  const str = String(text == null ? '' : text)
  return faceWidth(str, size, weight) + (spacing && !RTL_CHAR.test(str) ? spacing * str.length : 0)
}

// The lines a paragraph wraps to at a width, breaking at a space or after a hyphen between letters
// ("out-of-" | "this"), the same rule the patched renderer follows. Hard breaks start a new line.
// With `maxLines` it stops there, so text past the lines that show is never measured.
const HYPHEN_BREAK = /([^\s-]-)(?=[A-Za-z\u00c0-\u024f\u0370-\u03ff\u0400-\u04ff])/g
export const wrapLines = (text, size, weight, maxW, maxLines) => {
  const out = []
  const cap = maxLines || Infinity
  const paras = String(text || '').split('\n')
  for (let p = 0; p < paras.length && out.length < cap; p++) {
    const words = paras[p].split(/\s+/)
    let line = ''
    for (let w = 0; w < words.length; w++) {
      if (!words[w]) continue
      const pieces = words[w].replace(HYPHEN_BREAK, '$1\u200b').split('\u200b')
      for (let i = 0; i < pieces.length; i++) {
        const next = line ? line + (i ? '' : ' ') + pieces[i] : pieces[i]
        if (!line || textWidth(next, size, weight) <= maxW) {
          line = next
          continue
        }
        out.push(line)
        if (out.length >= cap) return out
        line = pieces[i]
      }
    }
    out.push(line)
  }
  return out
}

export const lineCount = (text, size, weight, maxW) => (text ? wrapLines(text, size, weight, maxW).length : 0)

// A paragraph clamped to `n` lines with musicGrid's clampLines, the same rule the patched renderer's
// maxLines follows, for a layout that needs the clamped text before it draws.
export const clampText = (text, size, weight, maxW, n) => clampLines(wrapLines(text, size, weight, maxW, n + 1), n, (s) => textWidth(s, size, weight) <= maxW)

// A details page's overview: plain copy when it fits `cap` lines, else a box 36px narrower with Read
// More under it. Shut, it wraps only cap+1 lines, enough to know it runs on, so `lines` is cap+1.
// Open, it wraps the whole text for the box's height and how far it scrolls.
export const overviewBox = (text, size, width, cap, expanded) => {
  const plain = wrapLines(text, size, 'regular', width, cap + 1).length
  if (plain <= cap) return { canToggle: false, textW: width, lines: plain, width }
  return { canToggle: true, textW: width - 36, lines: expanded ? wrapLines(text, size, 'regular', width - 36).length : cap + 1, width }
}

// The tagline, detailTagline's text, in at most two italic lines, the second ending in an ellipsis
// when it runs on. draw() puts them in a display list `lh` apart and returns their height. Italic
// needs a canvas face, so a theme's own face draws upright, and a trailing no-break space keeps the
// slanted last glyph inside the canvas.
export const taglineBlock = (text, size, lh, width, weight = 'regular') => {
  const lines = text ? clampText(text, size, weight, width, 2).split('\n') : []
  const draw = (out, x, y, color, extra) => {
    lines.forEach((ln, i) => {
      const face = fontFor(ln, weight)
      const font = /^roboto/.test(face) ? (weight === 'medium' ? 'roboto-medium-web' : 'roboto-web') : face
      out.texts.push({ k: `tag${i}`, x, y: y + i * lh + cssShift(size), text: `[i]${ln.replace(/\[/g, '(')} [/i]`, rich: true, size, font, color, lh, ...extra })
    })
    return lines.length * lh
  }
  return { lines, h: lines.length * lh, draw }
}
