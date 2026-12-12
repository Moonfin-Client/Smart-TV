import { CARD_PAD_X, entryOrder, gapPx, siblings } from '../../../theme/screenLayout.js'

// Parts this close along the way focus moves count as level, and the one most nearly in line wins
const FOCUS_BAND = 53

const covering = (a, b) => (!a ? b : !b ? a : { left: Math.min(a.left, b.left), top: Math.min(a.top, b.top), right: Math.max(a.right, b.right), bottom: Math.max(a.bottom, b.bottom) })

// Focus through a theme's tree. An arrow moves to the next block along a container's direction, at a
// container's edge it goes on to the nearest container that has something that way, and each
// container remembers which of its parts focus was last in.
// `m` is the page's layout: `root` and { blocks, parents } from indexTree, `memory` and `shift` (each rail's
// slide) by container path, `boxes` (each container's width by path), `pieces` (every part that
// can take focus as { id, block, left, top, right, bottom }, a block's parts one after another) and
// `actionsRect`. `h` is the page's side: zone(), canFocus(id), focusStop(id), focusActions() and
// shifted() once a rail of blocks slid.
export const treeFocus = (m, h) => {
  const blockOf = (z) => {
    if (z === 'actions') return 'actions'
    const piece = m.pieces.find((pc) => pc.id === z)
    return piece ? piece.block : ''
  }

  // A rail of blocks slides so the block focus went into shows whole
  const revealInRails = (block) => {
    const node = m.blocks[block]
    let moved = false
    let link = m.parents[node.path]
    while (link) {
      const parent = link.parent
      if (parent.type === 'rail') {
        const inner = m.boxes[parent.path] - (parent.surface === 'card' ? CARD_PAD_X * 2 : 0)
        const cell = inner * parent.itemWidth
        const start = link.index * (cell + gapPx(parent.gap))
        const was = m.shift[parent.path] || 0
        let shift = was
        if (start < shift) shift = start
        if (start + cell > shift + inner) shift = start + cell - inner
        if (shift !== was) {
          m.shift[parent.path] = shift
          moved = true
        }
      }
      link = m.parents[parent.path]
    }
    if (moved) h.shifted()
  }
  // Every container around the block remembers it, so coming back lands there again
  const noteTreeFocus = (block) => {
    let node = m.blocks[block]
    if (!node) return
    let link = m.parents[node.path]
    while (link) {
      m.memory[link.parent.path] = node.path
      node = link.parent
      link = m.parents[node.path]
    }
    revealInRails(block)
  }

  const pieceRect = (z) => {
    if (z === 'actions') return m.actionsRect
    const piece = m.pieces.find((pc) => pc.id === z)
    return piece ? { left: piece.left, top: piece.top, right: piece.right, bottom: piece.bottom } : null
  }
  const blockRect = (id) => {
    if (id === 'actions') return m.actionsRect
    return m.pieces.filter((pc) => pc.block === id && h.canFocus(pc.id)).reduce((a, pc) => covering(a, pc), null)
  }
  const treeRectOf = (node) => (node.block ? blockRect(node.block) : node.children.reduce((a, child) => covering(a, treeRectOf(child)), null))

  // Focus arriving in a block: its last part coming up into it, the part most nearly level coming
  // from the side, and otherwise its first
  const enterBlock = (id, from, origin) => {
    if (id === 'actions') return h.focusActions()
    const stops = m.pieces.filter((pc) => pc.block === id && h.canFocus(pc.id))
    if (!stops.length) return false
    let pick = 0
    if (from === 'up') pick = stops.length - 1
    else if ((from === 'left' || from === 'right') && origin) {
      const middle = (origin.top + origin.bottom) / 2
      let nearest = -1
      stops.forEach((pc, k) => {
        const off = Math.abs((pc.top + pc.bottom) / 2 - middle)
        if (nearest < 0 || off < nearest) {
          nearest = off
          pick = k
        }
      })
    }
    return h.focusStop(stops[pick].id)
  }
  const treeEnter = (node, from, origin) => {
    if (node.block) return enterBlock(node.block, from, origin)
    const order = entryOrder(node.children.map(treeRectOf), from, origin, FOCUS_BAND)
    const remembered = m.memory[node.path]
    const first = remembered ? order.findIndex((i) => node.children[i].path === remembered) : -1
    if (first > 0) order.unshift(order.splice(first, 1)[0])
    return order.some((i) => treeEnter(node.children[i], from, origin))
  }
  // Moves focus out of a block towards a direction through the tree. False when nothing lies that way.
  const treeMove = (block, direction, origin) => {
    const node = m.blocks[block]
    if (!node) return false
    let link = m.parents[node.path]
    while (link) {
      const parent = link.parent
      if (siblings(parent, link.index, direction).some((i) => treeEnter(parent.children[i], direction, origin))) return true
      link = m.parents[parent.path]
    }
    return false
  }
  // Up or down to the next part of the same block, or else through the tree
  const treeStep = (delta) => {
    const z = h.zone()
    const block = blockOf(z)
    if (!block) return false
    if (block !== 'actions') {
      const i = m.pieces.findIndex((pc) => pc.id === z)
      for (let j = i + delta; j >= 0 && j < m.pieces.length && m.pieces[j].block === block; j += delta) {
        if (h.focusStop(m.pieces[j].id)) return true
      }
    }
    return treeMove(block, delta < 0 ? 'up' : 'down', pieceRect(z))
  }
  // Left or right out of the focused part through the tree
  const treeSide = (direction) => treeMove(blockOf(h.zone()), direction, pieceRect(h.zone()))
  // The first part down the page, for a page whose buttons are missing or not there yet
  const treeFirst = () => Boolean(m.root) && treeEnter(m.root, 'down', null)

  return { blockOf, noteTreeFocus, pieceRect, treeStep, treeSide, treeFirst }
}
