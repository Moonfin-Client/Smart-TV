// Finds what takes the pointer at a stage point: the topmost node that draws there, then up its parents
// to the first one that takes the pointer (app/pointer.js lists the props). It reads only the node tree,
// so it runs outside the app as well.

const takes = (n) => !!(n.onPointerOver || n.onPointerClick || n.pointerRing || n.pointerItems)

// Where a node draws on the stage: its corner and scale, with the scale of its parents (absX and
// width leave those out).
export const frame = (l) => {
  const g = l.globalTransform
  return g ? { x: g.tx, y: g.ty, kx: g.ta || 1, ky: g.td || 1 } : { x: l.absX, y: l.absY, kx: 1, ky: 1 }
}

// A radius scaled to the stage, as a number or one per corner.
const scaled = (r, k) => (Array.isArray(r) ? r.map((v) => v * k) : (r || 0) * k)

const inside = (l, x, y) => {
  const f = frame(l)
  return x >= f.x && y >= f.y && x < f.x + (l.width || 0) * f.kx && y < f.y + (l.height || 0) * f.ky
}

// Children in the order they draw: zIndex, then the order they were added.
const drawOrder = (children) => {
  let unsorted = false
  for (let i = 1; i < children.length && !unsorted; i++) {
    if (((children[i].lng && children[i].lng.zIndex) || 0) < ((children[i - 1].lng && children[i - 1].lng.zIndex) || 0)) unsorted = true
  }
  if (!unsorted) return children
  return children
    .map((c, i) => ({ c, i, z: (c.lng && c.lng.zIndex) || 0 }))
    .sort((a, b) => a.z - b.z || a.i - b.i)
    .map((e) => e.c)
}

const outline = (c) => c.color === 0 && !c.src && c.lng.text === undefined

// The last node drawn at (x, y) that draws anything or takes the pointer.
const topmost = (node, x, y, found) => {
  const kids = node.children
  if (!kids || !kids.length) return found
  const list = drawOrder(kids)
  for (let i = 0; i < list.length; i++) {
    const c = list[i]
    const l = c.lng
    if (!c.rendered || !l || typeof l.absX !== 'number' || c.pointerSkip) continue
    if (l.worldAlpha === 0) continue
    if (l.clipping && !inside(l, x, y)) continue
    // A hit area (a control with nothing inside it) counts where it is though it draws nothing. A
    // wrapper counts through what its children draw, since a view without a size takes its parent's.
    // A clear box that only draws a border or a shadow over the rest (a window's rim) doesn't count.
    const area = takes(c) && !(c.children && c.children.length)
    if ((area || (l.isRenderable && !outline(c))) && inside(l, x, y)) found = c
    found = topmost(c, x, y, found)
  }
  return found
}

const within = (n, top) => {
  for (let p = n; p; p = p.parent) if (p === top) return true
  return false
}

// What takes the pointer at (x, y): { node, i, over, click, ring }. An item list the point misses
// lets it go on to the parents.
const targetOf = (n, x, y) => {
  const l = n.lng
  const f = frame(l)
  if (n.pointerItems) {
    const items = n.pointerItems() || []
    const lx = (x - f.x) / f.kx
    const ly = (y - f.y) / f.ky
    for (let i = 0; i < items.length; i++) {
      const it = items[i]
      if (!it || lx < it.x || ly < it.y || lx >= it.x + it.w || ly >= it.y + it.h) continue
      const r = n.pointerItemRing
      return {
        node: n,
        i,
        over: n.onPointerItem ? () => n.onPointerItem(it, i, n) : null,
        click: n.onPointerItemClick ? () => n.onPointerItemClick(it, i, n, { x, y }) : null,
        ring: r
          ? { x: f.x + it.x * f.kx, y: f.y + it.y * f.ky, w: it.w * f.kx, h: it.h * f.ky, radius: scaled(r === true ? it.r : r, f.kx) }
          : null,
      }
    }
    if (!(n.onPointerOver || n.onPointerClick || n.pointerRing)) return null
  }
  let ring = null
  if (n.pointerRing) {
    const first = n.children && n.children[0]
    const radius = n.pointerRing !== true ? n.pointerRing : n.borderRadius || (first && first.borderRadius)
    ring = { x: f.x, y: f.y, w: (l.width || 0) * f.kx, h: (l.height || 0) * f.ky, radius: scaled(radius, f.kx) }
  }
  return {
    node: n,
    i: -1,
    over: n.onPointerOver ? () => n.onPointerOver(n) : null,
    click: n.onPointerClick ? () => n.onPointerClick(n, { x, y }) : null,
    ring,
  }
}

const childTarget = (list, child, x, y) => {
  const i = list.children.indexOf(child)
  if (i < 0) return null
  const l = child.lng
  const f = frame(l)
  const r = list.pointerChildRing
  return {
    node: list,
    i,
    over: list.onPointerChildOver ? () => list.onPointerChildOver(i, child) : null,
    click: list.onPointerChildClick ? () => list.onPointerChildClick(i, child, { x, y }) : null,
    ring:
      r && l.width
        ? { x: f.x, y: f.y, w: l.width * f.kx, h: (l.height || 0) * f.ky, radius: scaled(r === true ? child.borderRadius : r, f.kx) }
        : null,
  }
}

const listOf = (n) => (n.parent && (n.parent.onPointerChildClick || n.parent.onPointerChildOver) ? n.parent : null)

// The target at (x, y) under root, or null. modal() gives the node whose controls alone take the pointer
// now, or null when any can.
export const targetAt = (root, x, y, modal) => {
  let n = topmost(root, x, y, null)
  let t = null
  for (; n && !t; n = n.parent) {
    if (takes(n)) t = targetOf(n, x, y)
    if (!t && listOf(n)) t = childTarget(n.parent, n, x, y)
  }
  if (!t) return null
  const m = modal()
  return m && !within(t.node, m) ? null : t
}
