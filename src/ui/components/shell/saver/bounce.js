// Per-frame drift for the screensaver's bouncing box, turning at the walls.
// Clamps dt so a background pause or backdrop decode hitch cannot jump the box across the screen.

const MAX_DT = 0.1

export const stepBounce = (state, dtMs, minX, maxX, minY, maxY, pxs) => {
  const dt = Math.min(Math.max(0, dtMs) / 1000, MAX_DT)
  if (!dt || maxX <= minX || maxY <= minY || pxs <= 0) return false
  let x = state.x + state.dx * pxs * dt
  let y = state.y + state.dy * pxs * dt
  let dx = state.dx
  let dy = state.dy
  let flippedX = false
  if (x <= minX) {
    x = minX + (minX - x)
    dx = 1
    flippedX = dx !== state.dx
  } else if (x >= maxX) {
    x = maxX - (x - maxX)
    dx = -1
    flippedX = dx !== state.dx
  }
  if (y <= minY) {
    y = minY + (minY - y)
    dy = 1
  } else if (y >= maxY) {
    y = maxY - (y - maxY)
    dy = -1
  }
  if (x < minX) x = minX
  else if (x > maxX) x = maxX
  if (y < minY) y = minY
  else if (y > maxY) y = maxY
  state.x = x
  state.y = y
  state.dx = dx
  state.dy = dy
  return flippedX
}
