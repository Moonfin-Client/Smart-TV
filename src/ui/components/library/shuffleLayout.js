// Surprise me at 1920x1080: one centered panel for the questions and the pick, with the answers rail on
// the left and the question beside it.
export const PANEL = { x: 72, y: 40, w: 1776, h: 1000, r: 28 }
export const BOX = { x: 116, y: 84, w: 1688 }
export const RAIL = { x: 116, y: 236, w: 400, rowH: 64, doneH: 84, gap: 16 }
export const MAIN = { x: 566, w: 1238 }
// The options scroll inside this band, padded so a focused tile can grow. The buttons draw over its foot.
export const OPTS = { y: 372, h: 560, pad: 14 }
// Grid tiles are 16:9 pictures. Library tiles carry their name under the picture, since library art
// often has its own title drawn in.
export const GRID = { x: 580, cols: 4, gap: 30, w: 280, h: 158, caption: 112 }
export const TILE = { h: 270, gap: 24 }
export const BOTTOM = { y: 920, h: 75 }
export const CHIP = { x: 125, y: 93, h: 52, gap: 12 }
export const ACTIONS = { x: 124, y: 910, h: 76, gap: 18 }
export const ALSO = { right: 1796, y: 836, w: 110, h: 150, gap: 17 }
const BAR_GAP = 8

export const barXs = (count) => {
  const w = (BOX.w - (count - 1) * BAR_GAP) / count
  const out = []
  for (let i = 0; i < count; i++) out.push({ x: BOX.x + i * (w + BAR_GAP), w })
  return out
}

// The rail's rows, answered ones taller since they show the answer.
export const railYs = (done) => {
  const out = []
  let y = RAIL.y
  done.forEach((d) => {
    out.push(y)
    y += (d ? RAIL.doneH : RAIL.rowH) + RAIL.gap
  })
  return out
}

export const tileW = (count) => (MAIN.w - (count - 1) * TILE.gap) / count

export const gridCell = (i, h) => ({
  x: (i % GRID.cols) * (GRID.w + GRID.gap),
  y: Math.floor(i / GRID.cols) * (h + GRID.gap),
})

// Where an arrow takes focus in a grid of `count` with `cols` columns. -1 means it leaves the grid: left
// from the first column for the rail, down from the last row for the buttons.
export const gridMove = (i, dir, count, cols) => {
  const col = i % cols
  if (dir === 'left') return col === 0 ? -1 : i - 1
  if (dir === 'right') return col === cols - 1 || i === count - 1 ? i : i + 1
  if (dir === 'up') return i < cols ? i : i - cols
  if (i + cols < count) return i + cols
  const lastRow = count - 1 - ((count - 1) % cols)
  return i < lastRow ? count - 1 : -1
}

// Scrolls the least that brings grid tile i, h high, into view.
export const gridScroll = (i, scroll, h) => {
  const top = Math.floor(i / GRID.cols) * (h + GRID.gap)
  if (top < scroll) return top
  if (top + h > scroll + OPTS.h) return top + h - OPTS.h
  return scroll
}

export const rowXs = (widths, x0, gap) => {
  const out = []
  let x = x0
  widths.forEach((w) => {
    out.push(x)
    x += w + gap
  })
  return out
}

export const alsoXs = (count) => {
  const out = []
  for (let i = 0; i < count; i++) out.push(ALSO.right - (count - i) * ALSO.w - (count - 1 - i) * ALSO.gap)
  return out
}
