// A theme's layout trees, as the Screens section of the Themes repo's SCHEMA.md lays them out. A tree
// is read and checked here the way the validators check it, and one that breaks a rule is ignored, so
// the screen keeps its normal style. The placement below matches Moonfin Core's tree view, scaled to
// this app's 1920 wide canvas.

const MAX_DEPTH = 6
const MAX_CHILDREN = 24
const MAX_NODES = 64
// Moonfin Core's card padding and corners, scaled by the 1.67 that takes its TV layout to this screen
export const CARD_PAD_X = 27
export const CARD_PAD_Y = 20
export const CARD_RADIUS = 27
// The widest the details overview runs, and the actions cell width under which the circles stack
// under a Play as wide as the cell rather than line up after it. The page and its preview share both.
export const OVERVIEW_W = 1436
export const NARROW_ACTIONS = 868
// A cell in a line is cut off where it meets its neighbor, with this much room for a focused card to grow
const CELL_ROOM = 27
export const OPEN = 100000

const ALIGNMENTS = ['topStart', 'top', 'topEnd', 'start', 'center', 'end', 'bottomStart', 'bottom', 'bottomEnd']
const SCRIMS = ['flat', 'bottom', 'start', 'none']

// The Seerr parts each take a block of their own, so a tree can place them apart
const SEERR_BLOCKS = ['seerrFacts', 'seerrTags', 'streaming', 'seerrCollection', 'seerrRows']
const DETAILS_CONTENT = ['tracks', 'facts', 'episodes', 'collection', 'cast', 'extras', 'chapters', 'collections', 'similar', 'reviews'].concat(SEERR_BLOCKS)

export const DETAILS_CATALOG = {
  ids: ['backdrop', 'poster', 'title', 'info', 'overview', 'actions'].concat(DETAILS_CONTENT),
  focusable: ['overview', 'actions'].concat(DETAILS_CONTENT),
  required: ['actions'],
  // The backdrop and poster are artwork a theme may leave out, and everything else is content
  appendOrder: ['title', 'info', 'overview', 'actions'].concat(DETAILS_CONTENT),
  rootType: 'column',
  options: { backdrop: { scrim: SCRIMS, position: ALIGNMENTS } },
}

// A person's page, for someone in the library or from Seerr. No block is required.
export const PERSON_CATALOG = {
  ids: ['backdrop', 'poster', 'title', 'info', 'overview', 'actions', 'filmography', 'appearances', 'crew'],
  focusable: ['overview', 'actions', 'filmography', 'appearances', 'crew'],
  required: [],
  appendOrder: ['title', 'info', 'overview', 'actions', 'filmography', 'appearances', 'crew'],
  rootType: 'column',
  options: { backdrop: { scrim: SCRIMS, position: ALIGNMENTS } },
}

// The bar is one focus stop, so no block counts as focusable, and nothing a tree leaves out comes back
export const MEDIA_BAR_CATALOG = {
  ids: ['backdrop', 'logo', 'release', 'info', 'ratings', 'overview', 'buttons', 'dots', 'arrows'],
  focusable: [],
  required: ['logo'],
  appendOrder: [],
  rootType: 'overlay',
  options: {
    backdrop: { scrim: SCRIMS, image: ['backdrop', 'thumb', 'banner'], position: ALIGNMENTS },
    dots: { style: ['dots', 'bars'] },
    arrows: { style: ['edges', 'pair'] },
  },
  looks: ['moonfin', 'makd', 'aya', 'banner'],
}

// Each screen this app draws by a tree, by its name in a theme's screens
export const CATALOGS = { details: DETAILS_CATALOG, person: PERSON_CATALOG, mediaBar: MEDIA_BAR_CATALOG }

const ACROSS = { topStart: -1, top: 0, topEnd: 1, start: -1, center: 0, end: 1, bottomStart: -1, bottom: 0, bottomEnd: 1 }
const DOWN = { topStart: -1, top: -1, topEnd: -1, start: 0, center: 0, end: 0, bottomStart: 1, bottom: 1, bottomEnd: 1 }
const CONTAINERS = ['column', 'row', 'grid', 'rail', 'overlay']
const OWNERS = { columns: 'grid', itemWidth: 'rail', height: 'overlay' }

const isText = (value) => typeof value === 'string'
const isObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value)
const has = (names, value) => isText(value) && names.indexOf(value) >= 0

// Where a node sits in its space, as -1, 0 or 1 across and down. topStart when it says nothing.
export const alignAt = (name) => (name && name in ACROSS ? [ACROSS[name], DOWN[name]] : [-1, -1])

// A backdrop's cover texture, cropped to keep the part its position names in view, or the center
export const coverAt = (name) => {
  const [x, y] = has(ALIGNMENTS, name) ? alignAt(name) : [0, 0]
  return { resizeMode: { type: 'cover', clipX: (x + 1) / 2, clipY: (y + 1) / 2 } }
}

// A theme's tree for one screen as it was written, for the TV or else the global one, or null when
// it has none or the tree breaks a rule.
export const themeTree = (screens, screen, catalog) => {
  const trees = isObject(screens) ? screens[screen] : null
  if (!isObject(trees)) return null
  const scope = 'tv' in trees ? 'tv' : 'global'
  if (!(scope in trees)) return null
  return parse(trees[scope], catalog).root ? trees[scope] : null
}

// The tree a screen draws by, or null. The content blocks it leaves out go at the end of the top
// container, since a theme never hides content.
export const screenTree = (screens, screen, catalog) => {
  const raw = themeTree(screens, screen, catalog)
  if (!raw) return null
  const root = parse(raw, catalog).root
  const placed = {}
  blocks(root).forEach((b) => (placed[b.block] = true))
  catalog.appendOrder.forEach((id) => {
    if (!placed[id]) root.children.push({ block: id, path: `0.${root.children.length}`, flex: 1, align: '', options: {} })
  })
  return root
}

// Every block in the tree, in reading order
export const blocks = (container) => {
  const found = []
  container.children.forEach((child) => {
    if (child.block) found.push(child)
    else found.push(...blocks(child))
  })
  return found
}

// The tree, or null with the reasons it breaks a rule. A block is { block, path, flex, align,
// options } and a container { type, children, path, flex, align, gap, columns, itemWidth, height,
// surface, look }. Each path is where the node sits as the theme wrote it, such as 0.2.1.
export const parse = (raw, catalog, where = 'tree') => {
  const optionKeys = []
  Object.keys(catalog.options).forEach((owner) => {
    Object.keys(catalog.options[owner]).forEach((key) => {
      if (optionKeys.indexOf(key) < 0) optionKeys.push(key)
    })
  })
  const state = { catalog, errors: [], seen: {}, nodes: 0, where, optionKeys }
  let root = readNode(state, raw, '0', where, 1, false)
  if (root) {
    if (root.block) state.errors.push(`${where} must be a ${catalog.rootType}`)
    else if (root.type !== catalog.rootType) state.errors.push(`${where}.type must be ${catalog.rootType} at the top of a tree`)
  }
  catalog.required.forEach((id) => {
    if (!state.seen[id]) state.errors.push(`${where} has no "${id}" block`)
  })
  if (state.errors.length || !root || root.block) root = null
  return { root, errors: state.errors }
}

const readNode = (state, raw, path, at, depth, inRail) => {
  state.nodes++
  if (state.nodes > MAX_NODES) {
    if (state.nodes === MAX_NODES + 1) state.errors.push(`${state.where} has more than ${MAX_NODES} nodes`)
    return null
  }
  if (depth > MAX_DEPTH) {
    state.errors.push(`${at} is nested deeper than ${MAX_DEPTH} levels`)
    return null
  }
  let node
  if (isText(raw)) node = { block: raw }
  else if (isObject(raw)) node = raw
  else {
    state.errors.push(`${at} must be a block id or an object`)
    return null
  }

  const flex = whole(state, node, 'flex', 1, 12, at, 1)
  let align = ''
  if ('align' in node) {
    if (has(ALIGNMENTS, node.align)) align = node.align
    else state.errors.push(`${at}.align must be one of ${ALIGNMENTS.join(', ')}`)
  }
  const looks = state.catalog.looks || []
  let look = ''
  if ('look' in node) {
    if (path !== '0' || !looks.length) state.errors.push(`${at}.look only applies to the top box of a media bar tree`)
    else if (has(looks, node.look)) look = node.look
    else state.errors.push(`${at}.look must be one of ${looks.join(', ')}`)
  }
  if ('block' in node) return readBlock(state, node, path, at, flex, align)

  const type = node.type
  if (!has(CONTAINERS, type)) {
    state.errors.push(`${at}.type must be one of ${CONTAINERS.join(', ')}`)
    return null
  }
  if (type === 'rail' && inRail) {
    state.errors.push(`${at} is a rail inside a rail`)
    return null
  }
  Object.keys(OWNERS).forEach((key) => {
    if (key in node && type !== OWNERS[key]) state.errors.push(`${at}.${key} only applies to a ${OWNERS[key]}`)
  })
  const gap = named(state, node, 'gap', ['none', 'small', 'medium', 'large'], 'medium', at)
  const surface = named(state, node, 'surface', ['none', 'card'], 'none', at)
  const columns = type === 'grid' ? whole(state, node, 'columns', 2, 6, at, 2) : 2
  const itemWidth = type === 'rail' ? share(state, node, 'itemWidth', 0.15, 1, at, 0.4) : 0.4
  const height = type === 'overlay' ? share(state, node, 'height', 0.2, 1, at, null) : null

  const rawChildren = node.children
  if (!Array.isArray(rawChildren) || !rawChildren.length) {
    state.errors.push(`${at}.children must be a list with at least one node`)
    return null
  }
  if (rawChildren.length > MAX_CHILDREN) {
    state.errors.push(`${at}.children has more than ${MAX_CHILDREN} nodes`)
    return null
  }
  const children = []
  let focusable = 0
  rawChildren.forEach((rawChild, i) => {
    const child = readNode(state, rawChild, `${path}.${i}`, `${at}.children[${i}]`, depth + 1, inRail || type === 'rail')
    if (!child) return
    children.push(child)
    if (hasFocusable(child, state.catalog)) focusable++
  })
  if (type === 'overlay' && focusable > 1) state.errors.push(`${at} holds more than one part that takes focus`)
  return { type, children, path, flex, align, gap, columns, itemWidth, height, surface, look }
}

const readBlock = (state, node, path, at, flex, align) => {
  if ('type' in node) {
    state.errors.push(`${at} has both a block and a type`)
    return null
  }
  const id = node.block
  if (!has(state.catalog.ids, id)) {
    state.errors.push(`${at}.block "${String(id)}" is not a block this screen has`)
    return null
  }
  if (state.seen[id]) {
    state.errors.push(`${at}.block "${id}" is placed more than once`)
    return null
  }
  state.seen[id] = true
  const own = state.catalog.options[id] || {}
  const options = {}
  state.optionKeys.forEach((key) => {
    if (!(key in node)) return
    const values = own[key]
    if (!values) {
      const holders = Object.keys(state.catalog.options).filter((holder) => key in state.catalog.options[holder])
      state.errors.push(`${at}.${key} only applies to ${holders.join(', ')}`)
    } else if (has(values, node[key])) options[key] = node[key]
    else state.errors.push(`${at}.${key} must be one of ${values.join(', ')}`)
  })
  return { block: id, path, flex, align, options }
}

const hasFocusable = (node, catalog) => (node.block ? catalog.focusable.indexOf(node.block) >= 0 : node.children.some((child) => hasFocusable(child, catalog)))

// One of the names, matched exactly as SCHEMA.md spells it
const named = (state, node, key, names, fallback, at) => {
  if (!(key in node)) return fallback
  if (has(names, node[key])) return node[key]
  state.errors.push(`${at}.${key} must be one of ${names.join(', ')}`)
  return fallback
}

const whole = (state, node, key, least, most, at, fallback) => {
  if (!(key in node)) return fallback
  const value = node[key]
  if (typeof value === 'number' && Math.floor(value) === value && value >= least && value <= most) return value
  state.errors.push(`${at}.${key} must be a whole number from ${least} to ${most}`)
  return fallback
}

const share = (state, node, key, least, most, at, fallback) => {
  if (!(key in node)) return fallback
  const value = node[key]
  if (typeof value === 'number' && isFinite(value) && value >= least && value <= most) return value
  state.errors.push(`${at}.${key} must be a number from ${least} to ${most}`)
  return fallback
}

// The tree without the blocks missing from present, and without the containers that leaves empty.
// The top container always stays.
export const prune = (node, present) => {
  if (node.block) return present[node.block] ? node : null
  const kept = node.children.map((child) => prune(child, present)).filter(Boolean)
  if (!kept.length && node.path !== '0') return null
  return { ...node, children: kept }
}

// Each node's parent and place in it, and each block, by path and id
export const indexTree = (root) => {
  const parents = {}
  const byBlock = {}
  const walk = (container) => {
    container.children.forEach((child, index) => {
      parents[child.path] = { parent: container, index }
      if (child.block) byBlock[child.block] = child
      else walk(child)
    })
  }
  walk(root)
  return { parents, blocks: byBlock }
}

// The indexes of a container's children that lie towards a direction (up, down, left or right) from
// the one at index, nearest first. A column moves up and down, a row and a rail left and right, a
// grid both, and an overlay neither.
export const siblings = (parent, index, direction) => {
  const found = []
  const count = parent.children.length
  const vertical = direction === 'up' || direction === 'down'
  const stride = direction === 'down' || direction === 'right' ? 1 : -1
  if (parent.type === 'column' || parent.type === 'row' || parent.type === 'rail') {
    if (vertical !== (parent.type === 'column')) return found
    for (let i = index + stride; i >= 0 && i < count; i += stride) found.push(i)
  } else if (parent.type === 'grid') {
    const columns = parent.columns
    const lineAt = Math.floor(index / columns)
    const columnAt = index % columns
    if (!vertical) {
      for (let c = columnAt + stride; c >= 0 && c < columns; c += stride) {
        if (lineAt * columns + c < count) found.push(lineAt * columns + c)
      }
      return found
    }
    const lines = Math.ceil(count / columns)
    for (let r = lineAt + stride; r >= 0 && r < lines; r += stride) {
      // The cells of each line, the one most nearly under or over first
      for (let reach = 0; reach < columns; reach++) {
        const sides = reach ? [columnAt - reach, columnAt + reach] : [columnAt]
        sides.forEach((c) => {
          if (c >= 0 && c < columns && r * columns + c < count) found.push(r * columns + c)
        })
      }
    }
  }
  return found
}

// How far apart two spans are, zero when they overlap
const spanGap = (aStart, aEnd, bStart, bEnd) => (aEnd < bStart ? bStart - aEnd : bEnd < aStart ? aStart - bEnd : 0)

// The order to try a container's children in when focus arrives moving towards from, given where
// each child's focusable parts are ({ left, top, right, bottom }, or null with none) and where focus
// left. Nearest along the way first, where children within a band count as level and the one most
// nearly in line wins. Reading order without a direction.
export const entryOrder = (rects, from, origin, band) => {
  const order = rects.map((_, i) => i)
  if (!from || !origin) return order
  const scored = order.map((i) => {
    const r = rects[i]
    let along = 1073741824
    let cross = 0
    if (r) {
      if (from === 'down') {
        along = r.top - origin.bottom
        cross = spanGap(r.left, r.right, origin.left, origin.right)
      } else if (from === 'up') {
        along = origin.top - r.bottom
        cross = spanGap(r.left, r.right, origin.left, origin.right)
      } else if (from === 'right') {
        along = r.left - origin.right
        cross = spanGap(r.top, r.bottom, origin.top, origin.bottom)
      } else {
        along = origin.left - r.right
        cross = spanGap(r.top, r.bottom, origin.top, origin.bottom)
      }
      along = Math.floor(Math.max(0, along) / band + 0.5)
    }
    return { index: i, along, cross }
  })
  scored.sort((a, b) => a.along - b.along || a.cross - b.cross || a.index - b.index)
  return scored.map((s) => s.index)
}

export const gapPx = (name) => (name === 'none' ? 0 : name === 'small' ? 13 : name === 'large' ? 47 : 27)

// The width the child at index gets in a container whose content is inner wide
export const cellWidth = (node, index, inner, gap) => {
  const count = node.children.length
  if (node.type === 'row') {
    const flexTotal = node.children.reduce((sum, child) => sum + child.flex, 0)
    return ((inner - gap * (count - 1)) * node.children[index].flex) / flexTotal
  }
  if (node.type === 'rail') return inner * node.itemWidth
  if (node.type === 'grid') return (inner - gap * (node.columns - 1)) / node.columns
  return inner
}

// How wide each node of a tree width wide is, containers by path and blocks by id
export const widths = (root, width) => {
  const sized = { byPath: {}, byBlock: {} }
  const measure = (node, w) => {
    sized.byPath[node.path] = w
    if (node.block) {
      sized.byBlock[node.block] = w
      return
    }
    const gap = gapPx(node.gap)
    let inner = w
    if (node.surface === 'card') inner -= CARD_PAD_X * 2
    if (node.type === 'overlay') inner -= gap * 2
    node.children.forEach((child, i) => measure(child, cellWidth(node, i, inner, gap)))
  }
  measure(root, width)
  return sized
}

// The span a cell from low to high across is cut to inside clip, at the sides it shares with a neighbor
const cellClip = (clip, low, high, leading, trailing) => [
  leading && low - CELL_ROOM > clip[0] ? low - CELL_ROOM : clip[0],
  trailing && high + CELL_ROOM < clip[1] ? high + CELL_ROOM : clip[1],
]

const isFill = (node) => node.block === 'backdrop'

// Lays a tree out from x and y in width. measure(id, width) gives a block's [width, height] in the
// width it gets, and a block narrower than that sits by its alignment. shifts holds how far each rail
// has slid, by path. Returns each block's spot with the width it got and the span its cell cuts it
// to, each card's rect by path, each block filling an overlay, each rail's box and how far it can
// slide, and the size of the whole.
export const arrange = (root, x, y, width, measure, shifts = {}) => {
  const laid = { blocks: {}, cards: {}, fills: {}, rails: {}, sizes: {}, shifts }
  laid.size = placeNode(laid, root, x, y, width, [-OPEN, OPEN], measure)
  return laid
}

// A container is as wide as it's given. A block can be narrower.
const placeNode = (laid, node, x, y, width, clip, measure) => {
  if (node.block) {
    const key = `${node.block}|${width}`
    let size = laid.sizes[key]
    if (!size) size = laid.sizes[key] = measure(node.block, width)
    laid.blocks[node.block] = { x, y, width, size, clip }
    return size
  }
  const gap = gapPx(node.gap)
  const card = node.surface === 'card'
  const padX = card ? CARD_PAD_X : 0
  const padY = card ? CARD_PAD_Y : 0
  const inner = width - padX * 2
  let height
  if (node.type === 'overlay') height = placeOverlay(laid, node, x + padX, y + padY, inner, gap, clip, measure)
  else if (node.type === 'column') height = placeColumn(laid, node, x + padX, y + padY, inner, gap, clip, measure)
  else height = placeLine(laid, node, x + padX, y + padY, inner, gap, clip, measure)
  if (height > 0) height += padY * 2
  if (card) laid.cards[node.path] = [x, y, width, height]
  return [width, height]
}

// A node narrower than its space sits along it the way its alignment says
const placeAligned = (laid, child, x, y, width, clip, measure) => {
  const size = placeNode(laid, child, x, y, width, clip, measure)
  const across = alignAt(child.align)[0]
  if (across > -1 && size[0] < width) return placeNode(laid, child, x + ((width - size[0]) * (across + 1)) / 2, y, width, clip, measure)
  return size
}

// A child with nothing to show takes no room and no gap
const placeColumn = (laid, node, x, y, width, gap, clip, measure) => {
  let used = 0
  let shown = 0
  node.children.forEach((child) => {
    const top = y + used + (shown ? gap : 0)
    const size = placeAligned(laid, child, x, top, width, clip, measure)
    if (size[1] > 0) {
      used = top - y + size[1]
      shown++
    }
  })
  return used
}

// A row shares its width by flex, a rail gives each item its share and slides, and a grid fills
// lines of cells. Each line is as tall as its tallest cell, and each cell is cut off where it meets
// the one beside it.
const placeLine = (laid, node, x, y, width, gap, clip, measure) => {
  const count = node.children.length
  const perLine = node.type === 'grid' ? node.columns : count
  const shift = node.type === 'rail' ? laid.shifts[node.path] || 0 : 0
  let lineTop = 0
  let lineHeight = 0
  let across = 0
  let column = 0
  node.children.forEach((child, i) => {
    const cell = cellWidth(node, i, width, gap)
    const cellX = x + across - shift
    const cut = perLine > 1 ? cellClip(clip, cellX, cellX + cell, column > 0, column < perLine - 1) : clip
    const size = placeAligned(laid, child, cellX, y + lineTop, cell, cut, measure)
    lineHeight = Math.max(lineHeight, size[1])
    across += cell + gap
    column++
    if (node.type === 'grid' && column === perLine && i < count - 1) {
      lineTop += lineHeight + gap
      lineHeight = 0
      across = 0
      column = 0
    }
  })
  if (node.type === 'rail') laid.rails[node.path] = { x, y, w: width, h: lineTop + lineHeight, reach: Math.max(0, across - gap - width) }
  return lineTop + lineHeight
}

// Layers each child by its own alignment, inset by the gap. The backdrop fills the whole of it. An
// overlay is as tall as its tallest child, or the share of the screen it asks for.
const placeOverlay = (laid, node, x, y, width, gap, clip, measure) => {
  const innerX = x + gap
  const innerY = y + gap
  const innerWidth = width - gap * 2
  let tallest = 0
  const sizes = node.children.map((child) => {
    if (isFill(child)) return null
    const size = placeNode(laid, child, innerX, innerY, innerWidth, clip, measure)
    tallest = Math.max(tallest, size[1])
    return size
  })
  let height = tallest + gap * 2
  if (node.height && node.height * 1080 > height) height = node.height * 1080
  const innerHeight = height - gap * 2
  node.children.forEach((child, i) => {
    const size = sizes[i]
    if (!size) {
      laid.fills[child.block] = { rect: [x, y, width, height], clip }
      return
    }
    const where = alignAt(child.align)
    if (where[0] > -1 || where[1] > -1) {
      placeNode(laid, child, innerX + ((innerWidth - size[0]) * (where[0] + 1)) / 2, innerY + ((innerHeight - size[1]) * (where[1] + 1)) / 2, innerWidth, clip, measure)
    }
  })
  return height
}
