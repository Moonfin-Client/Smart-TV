import assert from 'node:assert/strict'
import { targetAt } from './pointerHit.js'

// A node as the renderer lays it out: at (x, y) on the stage, scaled by k with its parents.
const node = (props, children = []) => {
  const { x = 0, y = 0, w = 0, h = 0, k = 1, z, alpha = 1, draws = true, clip, ...rest } = props
  const n = Object.assign({ rendered: true, color: draws ? 0xffffffff : 0, children }, rest)
  n.lng = {
    absX: x,
    absY: y,
    width: w,
    height: h,
    zIndex: z,
    worldAlpha: alpha,
    isRenderable: draws,
    clipping: clip,
    globalTransform: { tx: x, ty: y, ta: k, td: k },
  }
  children.forEach((c) => (c.parent = n))
  return n
}
const root = (...kids) => node({ w: 1920, h: 1080, draws: false }, kids)
const none = () => null
const at = (r, x, y, modal = none) => {
  const t = targetAt(r, x, y, modal)
  return t && (t.i >= 0 ? `${t.node.id}:${t.i}` : t.node.id)
}

// The later of two overlapping controls is on top, unless a zIndex says otherwise.
const a = node({ id: 'a', x: 0, y: 0, w: 100, h: 100, onPointerOver() {} })
const b = node({ id: 'b', x: 50, y: 0, w: 100, h: 100, onPointerOver() {} })
assert.equal(at(root(a, b), 60, 10), 'b')
assert.equal(at(root(node({ id: 'a', x: 0, w: 100, h: 100, z: 2, onPointerOver() {} }), b), 60, 10), 'a')
assert.equal(at(root(a, b), 200, 10), null)

// A hidden control takes nothing, and a backdrop that draws over a control blocks it.
assert.equal(at(root(a, node({ id: 'b', x: 50, w: 100, h: 100, alpha: 0, onPointerOver() {} })), 60, 10), 'a')
assert.equal(at(root(a, node({ x: 0, w: 1920, h: 1080 })), 10, 10), null)

// Art inside a control is hit, and the control takes it. A scaled parent shrinks the hit area.
const card = node({ id: 'card', x: 300, y: 300, w: 200, h: 300, draws: false, pointerRing: true }, [
  node({ x: 300, y: 300, w: 200, h: 300 }),
])
assert.equal(at(root(card), 350, 350), 'card')
const small = node({ id: 's', x: 0, y: 0, w: 200, h: 200, k: 0.5, onPointerOver() {} })
assert.equal(at(root(small), 90, 90), 's')
assert.equal(at(root(small), 150, 50), null)

// A ring's corners scale with the control, one radius or one per corner.
const rounded = (r) => targetAt(root(node({ x: 0, y: 0, w: 100, h: 100, k: 2, pointerRing: r })), 10, 10, none).ring.radius
assert.equal(rounded(8), 16)
assert.deepEqual(rounded([10, 10, 0, 0]), [20, 20, 0, 0])
assert.equal(rounded(true), 0)

// A clipped parent hides what spills past its edges.
const clipped = node({ x: 0, y: 0, w: 100, h: 100, draws: false, clip: true }, [
  node({ id: 'c', x: 0, y: 0, w: 300, h: 100, onPointerOver() {} }),
])
assert.equal(at(root(clipped), 50, 50), 'c')
assert.equal(at(root(clipped), 200, 50), null)

// A list drawn in one batch hits its items, with the ring in stage units, and a miss goes on to the parents.
const list = node({
  id: 'list',
  x: 100,
  y: 100,
  w: 400,
  h: 100,
  pointerItems: () => [
    { x: 0, y: 0, w: 100, h: 100 },
    { x: 200, y: 0, w: 100, h: 100, r: 8 },
  ],
  pointerItemRing: true,
})
const behind = node({ id: 'panel', x: 0, y: 0, w: 1920, h: 1080, onPointerOver() {} }, [list])
assert.equal(at(root(behind), 250, 150), 'panel')
assert.equal(at(root(behind), 320, 150), 'list:1')
assert.deepEqual(targetAt(root(behind), 320, 150, none).ring, { x: 300, y: 100, w: 100, h: 100, radius: 8 })

// The children of a <For> report their place in the list.
const kids = [0, 1, 2].map((i) => node({ x: i * 100, y: 0, w: 90, h: 90 }))
assert.equal(at(root(node({ id: 'for', w: 300, h: 90, draws: false, onPointerChildOver() {} }, kids)), 150, 10), 'for:1')

// While a modal holds focus, only its own controls take the pointer.
const keyboard = node({ id: 'kb', x: 0, y: 500, w: 1920, h: 500, onPointerOver() {} })
const page = root(a, keyboard)
assert.equal(
  at(page, 10, 10, () => keyboard),
  null,
)
assert.equal(
  at(page, 10, 600, () => keyboard),
  'kb',
)
