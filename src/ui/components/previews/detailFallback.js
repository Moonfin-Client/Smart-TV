// The details previews' stand-ins: each style's outline, drawn until the library has a title to show.
import { hex2 } from '../../themeColor.js'

const black = (a) => '#000000' + hex2(a * 255)
const box = (o, x, y, w, h, color, r = 0) => o.boxes.push({ x, y, w, h, color, r })

// Laid out on a 320 by 200 box that's scaled into the screen.
const bar = (o, x, y, w, h, color) => box(o, x, y, w, h, color, h / 2)
const poster = (o, x, y, w, t) => box(o, x, y, w, w * 1.5, t.onSurfaceA(0.16), 3)
const backdrop = (o, x, y, w, h) => o.grads.push({ x, y, w, h })

const FALLBACKS = {
  v10: (o, t, strong, weak) => {
    backdrop(o, 0, 0, 320, 200)
    box(o, 0, 0, 320, 200, black(0.35))
    bar(o, 12, 20, 90, 9, weak)
    bar(o, 12, 20, 24, 9, strong)
    bar(o, 12, 40, 30, 4, weak)
    bar(o, 12, 49, 55, 13, strong)
    bar(o, 12, 68, 70, 4, weak)
    bar(o, 12, 80, 40, 10, strong)
    bar(o, 56, 80, 10, 10, weak)
    bar(o, 70, 80, 10, 10, weak)
    for (let i = 0; i < 6; i++) bar(o, 12 + i * 30, 110, 24, 24, weak)
  },
  v9: (o, t, strong, weak) => {
    backdrop(o, 0, 0, 320, 200)
    box(o, 0, 0, 320, 200, black(0.45))
    box(o, 8, 5, 304, 167, t.surfaceA(0.6), 12)
    bar(o, 18, 172 - 10 - 5 - 5 - 8, 56, 8, strong)
    bar(o, 18, 172 - 10 - 5, 40, 5, weak)
    bar(o, 130, 200 - 22 - 12, 60, 12, weak)
    bar(o, 115, 200 - 5 - 10, 90, 10, weak)
  },
  v8: (o, t, strong, weak) => {
    backdrop(o, 0, 0, 320, 200)
    box(o, 0, 0, 320, 200, black(0.62))
    box(o, 144, 0, 176, 200, t.surface)
    // A third of the free height goes above the bars and two thirds under.
    const free = 200 - 16 - (8 + 5 + 5 + 5 + 8)
    let y = 8 + free / 3
    bar(o, 152, y, 48, 8, strong)
    y += 8 + 5
    bar(o, 152, y, 36, 5, weak)
    y += 5 + 5
    bar(o, 152, y, 22, 8, strong)
    bar(o, 178, y, 8, 8, weak)
    bar(o, 190, y, 8, 8, weak)
  },
  v7: (o, t, strong, weak) => {
    // The column ends 10 under the foot, so its last row is out of sight.
    backdrop(o, 0, 0, 320, 200)
    let y = 210 - 8 - 5 - 5 - 5 - 9
    bar(o, 140, y, 60, 9, strong)
    y += 9 + 5
    bar(o, 148, y, 44, 5, weak)
    y += 5 + 5
    bar(o, 145, y, 26, 8, strong)
    bar(o, 175, y, 8, 8, weak)
    bar(o, 187, y, 8, 8, weak)
  },
  v6: (o, t, strong, weak) => {
    backdrop(o, 0, 0, 320, 200)
    poster(o, 10, 10, 30, t)
    bar(o, 10, 10 + 45 + 5, 30, 8, strong)
    bar(o, 48, 10, 52, 9, strong)
    bar(o, 48, 24, 40, 5, weak)
    bar(o, 48, 34, 64, 5, weak)
    bar(o, 48, 44, 58, 5, weak)
  },
  v5: (o, t, strong, weak) => {
    let y = 200 - 20 - 8 - 11 - 6 - 9
    bar(o, 10, y, 58, 9, strong)
    y += 9 + 6
    bar(o, 10, y, 40, 11, strong)
    bar(o, 55, y, 11, 11, weak)
    bar(o, 71, y, 11, 11, weak)
    y += 11 + 8
    for (let i = 0; i < 3; i++) bar(o, 10 + i * 39, y, 34, 20, weak)
  },
  v1: (o, t, strong, weak) => {
    let y = (200 - (45 + 5 + 4 + 5 + 3 + 5 + 10)) / 2
    poster(o, 145, y, 30, t)
    y += 45 + 5
    bar(o, 135, y, 50, 4, strong)
    y += 4 + 5
    bar(o, 144, y, 32, 3, weak)
    y += 3 + 5
    box(o, 143, y, 34, 10, t.onSurfaceA(0.85), 5)
  },
  v2: (o, t, strong, weak) => {
    const top = (200 - 8) * 0.4
    backdrop(o, 0, 0, 320, top)
    bar(o, 10, top - 12, 46, 4, strong)
    bar(o, 10, top - 12 + 4 + 4, 30, 3, weak)
    const y = 200 - 8 - 3
    bar(o, 10, y, 16, 3, strong)
    bar(o, 34, y, 16, 3, weak)
    bar(o, 58, y, 16, 3, weak)
  },
}

// The stand-in for [variant] scaled to fit the 960 by 540 screen and centered.
export const detailFallback = (variant, t) => {
  const o = { boxes: [], grads: [] }
  const strong = t.onSurfaceA(0.78)
  const weak = t.onSurfaceA(0.3)
  ;(FALLBACKS[variant === 'layout' ? 'v6' : variant] || FALLBACKS.v2)(o, t, strong, weak)
  o.boxes = o.boxes.filter((b) => b.y < 200)
  const k = Math.min(960 / 320, 540 / 200)
  const ox = (960 - 320 * k) / 2
  const oy = (540 - 200 * k) / 2
  const place = (n) => ({ ...n, x: ox + n.x * k, y: oy + n.y * k, w: n.w * k, h: n.h * k, r: (n.r || 0) * k })
  o.boxes = o.boxes.map(place)
  o.grads = o.grads.map(place)
  return o
}
