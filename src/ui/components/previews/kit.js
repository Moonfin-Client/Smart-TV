import { textWidth as faceWidth } from '../details/measure.js'
// Each preview scene lays out a miniature screen at 960 by 540, half the TV's 1920 by 1080, and the
// stage scales it into its frame, so the measures inside are the real screen's halved.
export const DESIGN_W = 960

// Missing artwork shows as a box in onSurface at 10 percent.
export const artColor = (url, t) => (url ? '#ffffffff' : t.onSurfaceA(0.1))

// How many lines [text] takes at [width], breaking at spaces as CSS does, measured in the face it
// draws in (ui/text.js), so a theme's own face wraps where it really breaks.
export const lineCount = (text, size, weight, width, spacing = 0) => {
  const str = String(text == null ? '' : text)
  if (!str) return 0
  const w = (s) => faceWidth(s, size, weight, spacing)
  if (w(str) <= width) return 1
  let lines = 1
  let line = ''
  str.split(' ').forEach((word) => {
    const next = line ? line + ' ' + word : word
    if (line && w(next) > width) {
      lines++
      line = word
    } else line = next
  })
  return lines
}

export const COVER = { resizeMode: { type: 'cover' } }
export const CONTAIN = { resizeMode: { type: 'contain' } }
