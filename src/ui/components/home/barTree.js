// Where a theme's media bar tree puts each block.
// Each block keeps its own size and sits across its space by its alignment. An overlay layers its
// children by their alignment and the backdrop fills it, as edge arrows do. The top overlay keeps
// clear of the nav, the arrows and a peeking row, while its backdrop and arrows run the whole bar.
// A column too tall for the room it's given shrinks to fit, from its top corner.
// A look (barLooks.js) swaps the gaps and the card's padding for its bar's spacing and padding, and puts
// each layer of the top overlay in the room its bar gives that part.
import { CARD_PAD_X, CARD_PAD_Y, alignAt, cellWidth, gapPx } from '../../../theme/screenLayout.js'

const shifted = (items, dx, dy, s = 1) => items.map((it) => ({ ...it, x: dx + it.x * s, y: dy + it.y * s, w: it.w * s, h: it.h * s, scale: it.scale * s }))

// Where a block sits across its space, as -1, 0 or 1. The dots sit in the middle unless the theme
// says otherwise.
export const acrossOf = (child) => (child.align ? alignAt(child.align)[0] : child.block === 'dots' ? 0 : -1)

const fills = (child, ctx) => child.block === 'backdrop' || (child.block === 'arrows' && !ctx.pair)

const layNode = (node, width, height, ctx, top) => {
  if (node.block) {
    const size = ctx.measure(node.block, width)
    return { size, items: [{ kind: 'block', id: node.block, x: 0, y: 0, w: size[0], h: size[1], scale: 1 }] }
  }
  const look = ctx.look
  // A look's grids and rails keep the tree's gap, since its bar has none of its own
  const gap = look && node.type !== 'grid' && node.type !== 'rail' ? 0 : gapPx(node.gap)
  const card = node.surface === 'card'
  const pad = look && look.pad ? look.pad : { x: CARD_PAD_X, y: CARD_PAD_Y }
  const padX = card ? pad.x : 0
  const padY = card ? pad.y : 0
  let laid
  if (node.type === 'overlay') laid = layOverlay(node, width, height, gap, padX, padY, ctx, top)
  else if (node.type === 'column') laid = layColumn(node, width, gap, padX, padY, ctx)
  else laid = layLine(node, width, height, gap, padX, padY, ctx)
  let { size, items } = laid
  if (card && size[1] > 0) items = [{ kind: 'card', id: node.path, x: 0, y: 0, w: size[0], h: size[1], scale: 1 }].concat(items)
  if (node.type === 'column' && height >= 0 && size[1] > height && size[1] > 0) {
    const s = height / size[1]
    items = shifted(items, 0, 0, s)
    size = [size[0] * s, height]
  }
  return { size, items }
}

const layColumn = (node, width, gap, padX, padY, ctx) => {
  const inner = width - padX * 2
  let cursor = padY
  let shown = null
  let items = []
  node.children.forEach((child) => {
    const laid = layNode(child, inner, -1, ctx)
    if (laid.size[1] <= 0) return
    if (shown) cursor += ctx.look ? ctx.look.spacing(shown, child) : gap
    items = items.concat(shifted(laid.items, padX + ((inner - laid.size[0]) * (acrossOf(child) + 1)) / 2, cursor))
    cursor += laid.size[1]
    shown = child
  })
  return { size: [width, shown ? cursor + padY : 0], items }
}

// A row shares the width by flex and passes on its height, a rail gives each item its share, and a
// grid fills lines of cells that grow as they need.
// shortcut: a rail in the bar isn't cut off at its edge, since nothing in the bar slides it. Clip it if a theme runs one past the bar.
const layLine = (node, width, height, gap, padX, padY, ctx) => {
  const inner = width - padX * 2
  const perLine = node.type === 'grid' ? node.columns : node.children.length
  // A look spaces a row's neighbors its own way, and the cells share what that leaves
  const gaps = node.children.map((child, i) => (i && ctx.look && node.type === 'row' ? ctx.look.spacing(node.children[i - 1], child) : gap))
  if (ctx.look && node.type === 'row' && gaps.length > 1) gap = gaps.reduce((a, b, i) => a + (i ? b : 0), 0) / (gaps.length - 1)
  let items = []
  let lineTop = padY
  let lineHeight = 0
  let across = padX
  let column = 0
  node.children.forEach((child, i) => {
    const cell = cellWidth(node, i, inner, gap)
    const bound = node.type === 'row' && height >= 0 ? height - padY * 2 : -1
    const laid = layNode(child, cell, bound, ctx)
    items = items.concat(shifted(laid.items, across + ((cell - laid.size[0]) * (acrossOf(child) + 1)) / 2, lineTop))
    lineHeight = Math.max(lineHeight, laid.size[1])
    across += cell + (i + 1 < gaps.length ? gaps[i + 1] : gap)
    column++
    if (node.type === 'grid' && column === perLine && i < node.children.length - 1) {
      lineTop += lineHeight + gap
      lineHeight = 0
      across = padX
      column = 0
    }
  })
  const content = lineTop + lineHeight - padY
  return { size: [width, content > 0 ? content + padY * 2 : 0], items }
}

const layOverlay = (node, width, height, gap, padX, padY, ctx, top) => {
  if (top && ctx.look) return layLook(node, width, height, ctx)
  const ins = top ? ctx.insets : { left: 0, right: 0, top: 0, bottom: 0 }
  const left = ins.left + padX
  const upper = ins.top + padY
  const innerX = left + gap
  const innerY = upper + gap
  const innerW = width - left - ins.right - padX - gap * 2
  let h = height < 0 && node.height ? node.height * 1080 : height
  let innerH = h >= 0 ? h - upper - ins.bottom - padY - gap * 2 : -1
  let tallest = 0
  const laid = node.children.map((child) => {
    if (fills(child, ctx)) return null
    const one = layNode(child, innerW, innerH, ctx)
    tallest = Math.max(tallest, one.size[1])
    return one
  })
  if (h < 0) {
    innerH = tallest
    h = upper + ins.bottom + padY + tallest + gap * 2
  }
  let items = []
  node.children.forEach((child, i) => {
    const one = laid[i]
    if (one) {
      const where = [acrossOf(child), alignAt(child.align)[1]]
      items = items.concat(shifted(one.items, innerX + ((innerW - one.size[0]) * (where[0] + 1)) / 2, innerY + ((innerH - one.size[1]) * (where[1] + 1)) / 2))
      return
    }
    // Across the whole bar the arrows keep clear of the nav and of a peeking row
    const span = top && child.block === 'arrows' ? ctx.arrowSpan : { x: 0, y: 0, w: width, h }
    items.push({ kind: 'fill', id: child.block, x: span.x, y: span.y, w: span.w, h: span.h, scale: 1 })
  })
  return { size: [width, h], items }
}

// The top overlay under a look: each layer sits by its alignment in the room the look gives it, and
// the backdrop and edge arrows fill the bar
const layLook = (node, width, height, ctx) => {
  let items = []
  node.children.forEach((child) => {
    if (fills(child, ctx)) {
      items.push({ kind: 'fill', id: child.block, x: 0, y: 0, w: width, h: height, scale: 1 })
      return
    }
    const room = ctx.look.room(child)
    const one = layNode(child, room.w, -1, ctx)
    items = items.concat(shifted(one.items, room.x + ((room.w - one.size[0]) * (acrossOf(child) + 1)) / 2, room.y + ((room.h - one.size[1]) * (alignAt(child.align)[1] + 1)) / 2))
  })
  return { size: [width, height], items }
}

// The bar's height as a share of the screen: the tree's own, or the whole screen
export const barShare = (tree) => (tree && tree.height) || 1

// The bar's blocks, cards and fills for a root `width` by `height`. `measure(id, width)` gives a
// block's size in the width it gets, `insets` keep the top overlay's content clear of the chrome,
// `arrowSpan` is the rect edge arrows across the whole bar take, and `pair` says the theme put its
// arrows side by side as a block. `look` holds a look's spacing, room and card padding.
export const placeBar = (root, { width, height, insets, arrowSpan, pair, measure, look }) => {
  const ctx = { insets, arrowSpan, pair, measure, look }
  const out = { blocks: {}, cards: [], fills: {} }
  layNode(root, width, height, ctx, true).items.forEach((it) => {
    if (it.kind === 'card') out.cards.push(it)
    else if (it.kind === 'fill') out.fills[it.id] = it
    else out.blocks[it.id] = it
  })
  return out
}
