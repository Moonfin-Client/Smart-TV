import assert from 'node:assert/strict'
import { stepBounce } from './bounce.js'

// Advances linearly inside the bounds without flipping direction.
{
  const s = { x: 100, y: 200, dx: 1, dy: 1 }
  const flipped = stepBounce(s, 50, 20, 1580, 20, 920, 30)
  assert.equal(flipped, false)
  assert.ok(Math.abs(s.x - 101.5) < 1e-9)
  assert.ok(Math.abs(s.y - 201.5) < 1e-9)
  assert.equal(s.dx, 1)
  assert.equal(s.dy, 1)
}

// Reflects cleanly at the right and bottom walls and reports the horizontal flip.
{
  const s = { x: 1579, y: 919.5, dx: 1, dy: 1 }
  const flipped = stepBounce(s, 100, 20, 1580, 20, 920, 30)
  assert.equal(flipped, true)
  assert.ok(Math.abs(s.x - 1578) < 1e-9)
  assert.ok(Math.abs(s.y - 917.5) < 1e-9)
  assert.equal(s.dx, -1)
  assert.equal(s.dy, -1)
}

// Reflects cleanly at the left and top walls.
{
  const s = { x: 21, y: 20.5, dx: -1, dy: -1 }
  const flipped = stepBounce(s, 100, 20, 1580, 20, 920, 30)
  assert.equal(flipped, true)
  assert.ok(Math.abs(s.x - 22) < 1e-9)
  assert.ok(Math.abs(s.y - 22.5) < 1e-9)
  assert.equal(s.dx, 1)
  assert.equal(s.dy, 1)
}

// Clamps large dt spikes (e.g. decode hitch or pause) to 100ms.
{
  const s = { x: 100, y: 100, dx: 1, dy: 1 }
  stepBounce(s, 5000, 20, 1580, 20, 920, 30)
  assert.ok(Math.abs(s.x - 103) < 1e-9)
  assert.ok(Math.abs(s.y - 103) < 1e-9)
}

// Ignores zero/negative dt and zero speed.
{
  const s = { x: 100, y: 100, dx: 1, dy: -1 }
  assert.equal(stepBounce(s, 0, 20, 1580, 20, 920, 30), false)
  assert.equal(stepBounce(s, -16, 20, 1580, 20, 920, 30), false)
  assert.equal(stepBounce(s, 16, 20, 1580, 20, 920, 0), false)
  assert.equal(s.x, 100)
  assert.equal(s.y, 100)
}
