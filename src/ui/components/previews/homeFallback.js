// The nav and rows stand-ins drawn while the sample items load, on their 320 by 200 box:
// { x, y, w, h, r, c }.
const bar = (x, y, w, h, c) => ({ x, y, w, h, r: h / 2, c })
const poster = (x, y, w, c) => ({ x, y, w, h: w * 1.5, r: 3, c })

export const navbarFallback = (position, t) => {
  const strong = t.onSurfaceA(0.78)
  const weak = t.onSurfaceA(0.3)
  const posterC = t.onSurfaceA(0.16)
  const left = position === 'left'
  const out = [left ? { x: 0, y: 0, w: 16, h: 200, r: 0, c: t.onSurfaceA(0.14) } : { x: 0, y: 0, w: 320, h: 16, r: 0, c: t.onSurfaceA(0.14) }]
  for (let i = 0; i < 4; i++) out.push(left ? bar(4, 86.5 + i * 8, 8, 3, strong) : bar(136.5 + i * 13, 6.5, 8, 3, strong))
  const x = left ? 24 : 8
  const y = left ? 85.75 : 16 + (184 - 28.5) / 2
  out.push(bar(x, y, 30, 3, weak))
  for (let i = 0; i < 4; i++) out.push(poster(x + i * 17, y + 9, 13, posterC))
  return out
}

export const homeRowsFallback = (modern, t) => {
  const weak = t.onSurfaceA(0.3)
  const posterC = t.onSurfaceA(0.16)
  const out = []
  // Two rows of a bar, 9 under it, the posters (with a 3 tall caption 3 under each modern one), 9 under the row.
  const rowH = 3 + 9 + (modern ? 39 + 3 + 3 : 27) + 9
  let y = 10 + (180 - 2 * rowH) / 2
  for (let row = 0; row < 2; row++) {
    out.push(bar(10, y, 44, 3, weak))
    y += 12
    for (let i = 0; i < (modern ? 4 : 6); i++) {
      if (modern) {
        out.push(poster(10 + i * 33, y, 26, posterC))
        out.push(bar(10 + i * 33, y + 42, 18, 3, weak))
      } else out.push(poster(10 + i * 23, y, 18, posterC))
    }
    y += (modern ? 45 : 27) + 9
  }
  return out
}
