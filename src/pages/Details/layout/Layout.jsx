import { For, Index, Show, batch, createMemo, createSignal, mergeProps, untrack } from 'solid-js'
import { activeElement } from '@solidtv/solid'
import Draw from '../stage/Draw.jsx'
import { emptyList, finishList } from '../stage/Draw.js'
import StyledActions, { startRowFits } from '../stage/Actions.jsx'
import StageRail from '../stage/Rail.jsx'
import StageChips from '../stage/Chips.jsx'
import StageFacts, { factGroups } from '../stage/Facts.jsx'
import Overview from '../../../ui/components/details/Overview.jsx'
import Episodes from '../minimalist/Episodes.jsx'
import ClassicRow from '../classic/Row.jsx'
import { reviewsRow } from '../classic/sections.js'
import SeerrStatusDownloads, { downloadsLayout } from '../../../ui/components/seerr/SeerrStatusDownloads.jsx'
import { themeSpacing } from '../../../ui/text.js'
import { navOnLeft, rgba, sideNavRoom, theme } from '../../../ui/theme.js'
import Scenery from '../../../ui/components/previews/Scenery.jsx'
import { focusNav } from '../../../app/focus.js'
import { cursorShown } from '../../../app/pointer.js'
import { hex } from '../../../ui/color.js'
import { usePage } from '../../../app/PageStack.jsx'
import { all } from '../../../state/settings.js'
import { actionRow } from '../modern/actions.js'
import { alignDelta, stageTrackChoices, trackProps } from '../stage/stageRules.js'
import { collectionStops, personStops, rowStops, seerrCollectionStop, seerrSeasonsStop } from '../stage/stops.js'
import { seerrBlock } from '../stage/seerrBlock.js'
import { infoBlock, overviewBlock, posterBlock, titleBlock } from '../stage/blocks.js'
import { CARD_RADIUS, CATALOGS, NARROW_ACTIONS, OPEN, arrange, blocks, coverAt, indexTree, prune, screenTree, widths } from '../../../theme/screenLayout.js'
import { detailsTree, personTree } from '../../../state/themeTrees.js'
import {
  EPISODES_ID, FACTS_ID, NO_BOX, NO_CHIP, OVERVIEW_ID, PAD_END, PAD_TOP, PAGE_H, POSTER_W, REVEAL_CLEARANCE, REVIEWS_ID, SCROLL, SLOTS,
  SeerrChip, SeerrRing, TRACKS_ID, VIEW_H, createBackdrop, createStopFocus, railHandlers, railPool, seerrParts, spaced, stageLeft,
} from '../stage/page.jsx'
import { pageToolbar } from '../toolbar.js'
import { treeFocus } from './treeFocus.js'
import { scrimFor, scrimSrc } from '../../../utils/scrimImage.js'
import { rgbTriplet } from '../../../ui/themeColor.js'

// A page as the active theme's tree lays it out: the details screen, or a person with `screen` set
// to 'person'. Its blocks are Stage's parts, so the loading, the rails, the chips and Seerr's panels
// come from there. This file places each block, and treeFocus.js walks the remote through the tree.
// Details hands it everything through paint(bag) and focuses it with setFocus(), as with Stage.
const COVER = { resizeMode: { type: 'cover' } }
// Moonfin Core's sizes, scaled by the 1.67 that takes its TV layout to this screen
const PART_GAP = 47
const RAIL_ARROW = 73
const WIDE_ACTIONS_H = 90 + 37
// Down past the last part shows the rest of the page this much at a time
const READ_STEP = 270
// Seerr's tags, facts and streaming, each a block of its own here, drawn in these slots
const PANEL_IDS = ['stage-seerr-tags', 'stage-seerr-facts', 'stage-seerr-streaming']
const TAGS_ID = PANEL_IDS[0]
const isPanel = (id) => PANEL_IDS.indexOf(id) >= 0

// Where a block's cut-off box sits, as the wrapper that clips it: as wide as the page when nothing
// cuts it, so it costs no scissor
const OPEN_WRAP = { wx: 0, ww: 1920, clip: false }
const wrapOf = (clip) => {
  if (!clip || (clip[0] <= -OPEN && clip[1] >= OPEN)) return OPEN_WRAP
  const lo = Math.max(clip[0], -1920)
  return { wx: lo, ww: Math.max(0, Math.min(clip[1], 3840) - lo), clip: true }
}
const NONE = { x: 0, y: 0, show: false, ...OPEN_WRAP }
// A backdrop's gradient scrims, baked once for each color and side
const FADE = scrimFor((key) => {
  const [rgb, side] = key.split('|')
  return [side === 'bottom' ? { to: 'bottom', rgb, stops: [[0.2, 0], [1, 1]] } : { to: 'right', rgb, stops: [[0, 1], [0.75, 0]] }]
})
const NO_OV = { ...NONE, text: '', font: 'roboto', box: null }
const NO_BACK = { ...NONE, w: 0, h: 0 }
const NO_PANEL = { ...NONE, list: emptyList(), chip: NO_CHIP, box: NO_BOX }
const NO_REVIEWS = { ...NONE, row: null }

// The block's own clipping box, with whatever the block draws placed inside it at page positions
const Cut = (props) => (
  <view x={props.at.wx} width={props.at.ww} height={PAGE_H} clipping={props.at.clip}>
    {props.children}
  </view>
)

export default function Layout(props) {
  const page = usePage()
  const toolbar = pageToolbar(page)
  const p = props.page
  const screen = props.screen || 'details'
  const catalog = CATALOGS[screen]
  const personPage = screen === 'person'
  const focusOrder = catalog.focusable.filter((id) => id !== 'actions')
  // The switch can go off between picking this page and drawing it, and the page still shows it all
  let fallback = null
  const treeNow = () =>
    (personPage ? personTree : detailsTree)(all()) ||
    fallback ||
    (fallback = screenTree({ [screen]: { global: { type: 'column', children: [catalog.required[0] || 'title'] } } }, screen, catalog))
  const shapeOf = (tree) => {
    const placed = {}
    blocks(tree).forEach((b) => (placed[b.block] = b))
    const options = (placed.backdrop && placed.backdrop.options) || {}
    return { tree, placed, scrimKind: options.scrim || 'flat', cover: coverAt(options.position) }
  }
  // Read again on each paint, since a kept page stays mounted when another theme with a tree comes in
  const [shape, setShape] = createSignal(shapeOf(treeNow()))
  const placed = () => shape().placed

  const { backdrop, scrim, paintBackdrop } = createBackdrop()
  const [scroll, setScrollTo] = createSignal(0)
  const [zone, setZone] = createSignal('actions')
  const [back, setBack] = createSignal(NO_BACK)
  const [cardsUnder, setCardsUnder] = createSignal(emptyList())
  const [cardsOver, setCardsOver] = createSignal(emptyList())
  const [posterAt, setPosterAt] = createSignal(NONE)
  const [art, setArt] = createSignal(emptyList())
  const [marks, setMarks] = createSignal(emptyList())
  const [titleAt, setTitleAt] = createSignal(NONE)
  const [titleList, setTitleList] = createSignal(emptyList())
  const [infoAt, setInfoAt] = createSignal(NONE)
  const [infoList, setInfoList] = createSignal(emptyList())
  const [dl, setDl] = createSignal({ x: 0, y: 0, bars: downloadsLayout(null) })
  const [panels, setPanels] = createSignal(PANEL_IDS.map(() => NO_PANEL))
  const [reviewsAt, setReviewsAt] = createSignal(NO_REVIEWS)
  const [act, setAct] = createSignal({ ...NONE, buttons: [], held: true, variant: 'stacked', leadW: POSTER_W })
  const [ov, setOv] = createSignal(NO_OV)
  const [overviewExpanded, setOverviewExpanded] = createSignal(false)
  const [chips, setChips] = createSignal(NONE)
  const [facts, setFacts] = createSignal(NONE)
  const [ep, setEp] = createSignal(NONE)
  const [slots, setSlots] = createSignal([])
  const [railArrows, setRailArrows] = createSignal([])
  const [painted, setPainted] = createSignal(false)
  const tokens = () => props.tokens

  // What layout() worked out that placing and the key handlers read
  const m = {
    id: null, v: null, root: untrack(shape).tree, parents: {}, blocks: {}, boxes: {}, shift: {}, bleeds: {}, memory: {}, sizes: {}, parts: {}, rails: {},
    pieces: [], pos: {}, railBoxes: {}, buttons: [], behind: [], actionsRect: null, contentH: VIEW_H, L: 80, pageW: 1760, build: null, panels: {},
  }
  const refs = { rails: [] }
  const pool = railPool(SLOTS, () => m.v && layout())
  const slotAt = (i) => slots()[i] || NONE
  let root = null
  const { onRailSelect, onRailLong, onRailNearEnd } = railHandlers(p, () => m.rails)

  // The loading skeleton laid out by the tree, a rough box for each block it always has
  const skeletonBoxes = () => {
    setPainted(false)
    const L = stageLeft(sideNavRoom())
    const tok = props.tokens
    const color = tok && !tok.isGlass && tok.os ? tok.os(0.14) : '#ffffff29'
    const sizes = { poster: (w) => [Math.min(w, POSTER_W), Math.min(w, POSTER_W) * 1.5], title: (w) => [Math.min(w, 480), 110], info: (w) => [Math.min(w, 360), 82], actions: (w) => [w, 86] }
    const shell = prune(untrack(shape).tree, { poster: true, title: true, info: true, actions: true })
    const laid = arrange(shell, L, PAD_TOP, 1920 - L - PAD_END, (id, w) => (sizes[id] ? sizes[id](w) : [0, 0]))
    return Object.keys(laid.blocks).map((id) => {
      const b = laid.blocks[id]
      const w = id === 'actions' ? Math.min(b.size[0], POSTER_W) : b.size[0]
      return { k: id, x: b.x, y: b.y, w, h: b.size[1], r: id === 'actions' ? 43 : id === 'poster' ? 13 : 8, color }
    })
  }

  const paint = (v) =>
    untrack(() => {
      const it = v.item
      const tree = treeNow()
      if (tree !== shape().tree) {
        setShape(shapeOf(tree))
        m.memory = {}
        m.shift = {}
        m.bleeds = {}
      }
      if (m.id !== it.Id) {
        m.id = it.Id
        m.memory = {}
        m.shift = {}
        m.bleeds = {}
        setZone('actions')
        setScrollTo(0)
        setOverviewExpanded(false)
        if (refs.actions) refs.actions.selectFirst()
      }
      m.v = v
      setPainted(true)
      paintBackdrop(v, Boolean(placed().backdrop))
      layout()
    })

  // A block's size in the width it gets. Each is worked out once a layout, and placing again (a
  // rail of blocks sliding) reuses it.
  const measureBlock = (id, W) => {
    const v = m.v
    const b = m.build
    if (id === 'title') {
      const laid = titleBlock(v, personPage ? null : v.logoAt(700), W)
      m.title = laid.list
      return laid.size
    }
    // The info block, then Seerr's downloads under it
    if (id === 'info') {
      const laid = infoBlock(v, W)
      const bars = downloadsLayout(v.seerr && v.seerr.downloads)
      let y = laid.size[1]
      let dlY = 0
      if (bars.h) {
        if (y > 0) y += 16
        dlY = y
        y += bars.h
      }
      m.info = { list: laid.list, dl: { y: dlY, bars } }
      return [Math.min(W, bars.rects.reduce((a, r) => Math.max(a, r.x + r.w), laid.size[0])), y]
    }
    if (id === 'poster') {
      const laid = posterBlock(v, W)
      m.poster = laid
      return laid.size
    }
    // Outside an overlay the backdrop stands as a wide picture
    if (id === 'backdrop') return [W, (W * 9) / 16]
    if (id === 'actions') {
      m.wide = W >= NARROW_ACTIONS
      if (!m.buttons.length) return [0, 0]
      return [W, m.wide ? WIDE_ACTIONS_H : 86 + (m.buttons.length > 1 ? 24 + 86 : 0) + 34]
    }
    if (id === 'overview') {
      const laid = overviewBlock(b.overviewText, W, overviewExpanded())
      m.ov = { text: laid.text, font: laid.font, box: laid.box }
      // It only takes focus once its text runs long enough to open up
      m.parts.overview = laid.box.canToggle ? [{ id: OVERVIEW_ID, dy: 0, h: laid.h }] : []
      return [W, laid.h]
    }
    // The parts of a block that can take focus, one under another
    const parts = []
    let used = 0
    const add = (pid, h) => {
      if (!h) return
      if (parts.length) used += PART_GAP
      parts.push({ id: pid, dy: used, h })
      used += h
    }
    if (id === 'tracks' && refs.chips) add(TRACKS_ID, refs.chips.draw({ props: trackProps(v), w: W, shareRow: false }))
    if (id === 'facts' && refs.facts) add(FACTS_ID, refs.facts.draw({ item: b.factsItem, showsSection: v.showsSection, w: W, weighByText: false }))
    if (id === 'episodes' && b.wantsEpisodes) add(EPISODES_ID, refs.episodes.draw({ ...b.epData, w: W }))
    if (id === 'reviews') {
      const row = reviewsRow(v.lists.reviews)
      row.clipW = W + 40
      m.reviews = row
      add(REVIEWS_ID, row.h)
    }
    ;(b.groups[id] || []).forEach((cfg) => {
      // Each of Seerr's panels draws alone, without the Seerr heading Stage puts over all three
      if (cfg.panel) {
        const block = seerrBlock({ ...v.seerr, pieces: { [cfg.panel]: true } }, { title: false, w: W })
        if (!block) return
        const parts = seerrParts(block)
        m.panels[cfg.id] = { list: parts.list, chip: parts.chip, box: parts.boxes.facts || parts.boxes.streaming || NO_BOX }
        add(cfg.id, block.h)
        return
      }
      const slot = pool.slot(cfg.id)
      if (!pool.has(refs.rails, slot)) return
      // Drawn with the bleeds it had last time, so placing it seldom has to draw it again
      const bleeds = m.bleeds[cfg.id] || [cfg.bleed || 0, 0]
      m.rails[cfg.id] = { slot, cfg, block: id, w: W, bleeds }
      add(cfg.id, refs.rails[slot].draw({ ...cfg, w: W, bleed: bleeds[0], bleedRight: bleeds[1] }))
    })
    m.parts[id] = parts
    return [W, used]
  }
  const measure = (id, width) => {
    const key = `${id}|${width}`
    if (!m.sizes[key]) m.sizes[key] = measureBlock(id, width)
    return m.sizes[key]
  }

  // Which blocks have anything to show decides how wide each cell is, so that's worked out first
  const layoutNow = () =>
    untrack(() => {
      const v = m.v
      const it = v.item
      const s = v.settings
      const L = stageLeft(sideNavRoom(s))
      const pageW = 1920 - L - PAD_END
      const present = { title: true, info: true, actions: true }
      if (placed().poster) present.poster = true
      if (placed().backdrop) present.backdrop = true
      const overviewText = !v.hideDescription ? v.overviewText : ''
      if (overviewText) present.overview = true
      if (!personPage && refs.chips && stageTrackChoices(trackProps(v)).length) present.tracks = true
      const factsItem = it.Type === 'BoxSet' ? { ...it, People: v.lists.cast } : it
      if (!personPage && refs.facts && factGroups(factsItem, v.showsSection).length) present.facts = true
      const epData = { item: it, settings: s, serverUrl: v.server, seasons: v.lists.seasons, episodes: v.lists.episodes, seriesEpisodes: v.lists.seriesEpisodes, nextUp: v.lists.nextUp[0] }
      // Asked of the list, since a draw at the page's width would leave the rail scrolled for that width
      const epList = it.Type === 'Season' ? v.lists.episodes : v.lists.seriesEpisodes
      const wantsEpisodes = !personPage && Boolean(refs.episodes) && (it.Type === 'Series' || it.Type === 'Season' || (it.Type === 'Episode' && v.showsSection('moreEpisodes'))) && Boolean(epList && epList.length)
      if (!personPage && v.lists.reviews && v.lists.reviews.length) present.reviews = true
      const groups = {}
      // A show only in Seerr has its seasons in the episodes block
      const seasons = !personPage && seerrSeasonsStop(v)
      if (seasons) groups.episodes = [seasons]
      const stops = personPage ? personStops(v) : collectionStops(v).concat(rowStops(v), seerrCollectionStop(v) || [])
      stops.forEach((cfg) => {
        if (cfg.panel ? !(v.seerr && v.seerr.details) : !cfg.entries.length) return
        ;(groups[cfg.block] = groups[cfg.block] || []).push(cfg)
      })
      if (wantsEpisodes) present.episodes = true
      Object.keys(groups).forEach((id) => (present[id] = true))
      // A person's buttons are Favorite and Display
      let personRow = null
      if (personPage) {
        const row = actionRow(v.actionInput)
        personRow = row.buttons.concat(row.behind).filter((btn) => btn.id === 'favorite' || btn.id === 'personDisplay')
        if (!personRow.length) delete present.actions
      }

      m.root = prune(shape().tree, present)
      const index = indexTree(m.root)
      m.parents = index.parents
      m.blocks = index.blocks
      const laidWidths = widths(m.root, pageW)
      m.boxes = laidWidths.byPath
      m.L = L
      m.pageW = pageW
      // Play and as many circles as fit the cell, up to the viewer's limit, with the rest behind the ellipsis
      const actW = laidWidths.byBlock.actions || pageW
      const rowOf = (fit) => actionRow(v.actionInput, { omitTrackButtons: true, buttonCap: Math.max(2, fit), overflowAsMenu: true, longLabels: true })
      let row = personRow ? { buttons: personRow, behind: [] } : rowOf(actW >= NARROW_ACTIONS ? OPEN : 1 + Math.floor((actW + 14.66) / 100.66))
      // A wide cell's labeled Play takes the room its label needs, so the circles are counted after it
      if (!personRow && actW >= NARROW_ACTIONS && row.buttons.length) row = rowOf(startRowFits(row.buttons[0], actW))
      m.behind = row.behind
      m.buttons = row.buttons
      p.setBehind(row.behind)

      m.build = { overviewText, factsItem, epData, wantsEpisodes, groups }
      m.sizes = {}
      m.parts = {}
      m.rails = {}
      m.panels = {}
      m.reviews = null
      m.title = null
      m.info = null
      m.poster = null
      m.ov = null
      pool.begin()
      place()
      pool.clear(refs.rails)
    })

  // In one batch, so a relayout from outside Details' paint, like a logo's size coming in, runs each
  // effect once rather than once for every signal it sets
  const layout = () => batch(layoutNow)

  const place = () => {
    const v = m.v
    const laid = arrange(m.root, m.L, PAD_TOP, m.pageW, measure, m.shift)
    const at = (id) => {
      const b = laid.blocks[id]
      return b ? { x: b.x, y: b.y, w: b.width, size: b.size, show: true, ...wrapOf(b.clip) } : null
    }

    // A card the backdrop sits in draws under it, and any other over it
    const under = emptyList()
    const over = emptyList()
    const backPath = m.blocks.backdrop ? m.blocks.backdrop.path : null
    const border = theme().cardBorder
    const color = rgba(theme().surface, 0.75)
    Object.keys(laid.cards).forEach((path) => {
      const [x, y, w, h] = laid.cards[path]
      if (h <= 0) return
      const card = { k: path, x, y, w, h, r: CARD_RADIUS, color, bw: border && border.w, bc: border && border.color }
      ;(backPath && backPath.indexOf(path + '.') === 0 ? under : over).rects.push(card)
    })
    setCardsUnder(finishList(under))
    setCardsOver(finishList(over))

    const fill = laid.fills.backdrop
    const standing = laid.blocks.backdrop
    if (fill) setBack({ show: true, x: fill.rect[0], y: fill.rect[1], w: fill.rect[2], h: fill.rect[3], ...wrapOf(fill.clip) })
    else if (standing) setBack({ show: true, x: standing.x, y: standing.y, w: standing.width, h: standing.size[1], ...wrapOf(standing.clip) })
    else setBack(NO_BACK)

    const posterSpot = at('poster')
    setPosterAt(posterSpot && m.poster ? posterSpot : NONE)
    if (m.poster) {
      setArt(finishList(m.poster.pic))
      setMarks(finishList(m.poster.marks))
    }
    const titleSpot = at('title')
    setTitleAt(titleSpot || NONE)
    setTitleList(m.title ? spaced(finishList(m.title)) : emptyList())
    const infoSpot = at('info')
    setInfoAt(infoSpot || NONE)
    setInfoList(m.info ? spaced(finishList(m.info.list)) : emptyList())
    setDl(infoSpot && m.info ? { x: infoSpot.x - infoSpot.wx, y: infoSpot.y + m.info.dl.y, bars: m.info.dl.bars } : { x: 0, y: 0, bars: downloadsLayout(null) })

    const actSpot = at('actions')
    if (actSpot && m.buttons.length) {
      setAct({ ...actSpot, buttons: m.buttons, held: !v.settled, variant: m.wide ? 'start' : 'stacked', leadW: actSpot.w })
      m.actionsRect = { left: actSpot.x, top: actSpot.y, right: actSpot.x + actSpot.size[0], bottom: actSpot.y + actSpot.size[1] }
    } else {
      setAct({ ...NONE, buttons: [], held: true, variant: 'stacked', leadW: POSTER_W })
      m.actionsRect = null
    }
    const ovSpot = at('overview')
    setOv(ovSpot && m.ov ? { ...ovSpot, ...m.ov } : NO_OV)

    // Where each part sits, for scrolling to it and for finding what's nearest it
    const pieces = []
    const pos = {}
    focusOrder.forEach((block) => {
      const spot = laid.blocks[block]
      if (!spot) return
      ;(m.parts[block] || []).forEach((part) => {
        const top = spot.y + part.dy
        pieces.push({ id: part.id, block, left: spot.x, top, right: spot.x + spot.width, bottom: top + part.h })
        pos[part.id] = { x: spot.x, y: top, w: spot.width, h: part.h, ...wrapOf(spot.clip) }
      })
    })
    // A row runs on past its cell to the page's edge, but stops at its cell where another cell sits
    // beside it on screen, since the room a cell keeps past that side reaches the other one
    const bleedOf = (spot) => (spot.clip && spot.wx + spot.ww < 1920 ? 0 : Math.max(0, 1920 - (spot.x + spot.w)))
    const bleedLeft = (spot, cfg) => (spot.clip && spot.wx > 0 ? 0 : cfg.bleed || 0)
    const partAt = (id) => (pos[id] ? { ...pos[id], show: true, bleed: bleedOf(pos[id]) } : { ...NONE, bleed: 0 })
    setChips(partAt(TRACKS_ID))
    setFacts(partAt(FACTS_ID))
    setEp(partAt(EPISODES_ID))

    const railSpots = []
    Object.keys(m.rails).forEach((id) => {
      const rail = m.rails[id]
      const spot = pos[id]
      if (!spot) return
      const bleeds = [bleedLeft(spot, rail.cfg), bleedOf(spot)]
      if (bleeds[0] !== rail.bleeds[0] || bleeds[1] !== rail.bleeds[1]) {
        rail.bleeds = m.bleeds[id] = bleeds
        refs.rails[rail.slot].draw({ ...rail.cfg, w: rail.w, bleed: bleeds[0], bleedRight: bleeds[1] })
      }
      railSpots[rail.slot] = { ...spot, show: true }
    })
    setSlots(railSpots)

    // The Magic Remote can't scroll sideways, so a rail of blocks gets an arrow at each end with more past it
    m.railBoxes = laid.rails
    const arrows = []
    Object.keys(laid.rails).forEach((path) => {
      const r = laid.rails[path]
      const shift = m.shift[path] || 0
      const y = r.y + (r.h - RAIL_ARROW) / 2
      if (shift > 1) arrows.push({ path, dir: -1, x: r.x, y })
      if (shift < r.reach - 1) arrows.push({ path, dir: 1, x: r.x + r.w - RAIL_ARROW, y })
    })
    setRailArrows(arrows)

    // Seerr's chip grows with focus, so it draws on its own rather than in the panel's list
    setPanels(PANEL_IDS.map((id) => (pos[id] && m.panels[id] ? { ...pos[id], ...m.panels[id], show: true } : NO_PANEL)))
    setReviewsAt(pos[REVIEWS_ID] && m.reviews ? { ...pos[REVIEWS_ID], show: true, row: m.reviews } : NO_REVIEWS)

    const held = refs.rails.indexOf(activeElement()) >= 0
    const z = zone()
    const before = m.pos
    const was = m.pieces.map((pc) => pc.id)
    m.pieces = pieces
    m.pos = pos
    m.contentH = PAD_TOP + laid.size[1] + PAD_END
    anchorStop(before)
    if (z !== 'actions' && !canFocus(z)) refocusGone(was.filter((id) => id === z || canFocus(id)), held)
    // The root holds focus while the buttons aren't there yet. It passes focus to them once they
    // are, or to the first part down the page once Seerr has answered without any.
    else if (z === 'actions' && root && activeElement() === root && (m.actionsRect || v.seerrDone)) enterPage()
  }

  // A press moves the rail most of its width
  const pageRail = (a) => {
    const r = m.railBoxes[a.path]
    if (!r) return
    m.shift[a.path] = Math.max(0, Math.min(r.reach, (m.shift[a.path] || 0) + a.dir * r.w * 0.8))
    batch(place)
  }

  const { focusZone, canFocus, setScroll, anchorStop, focusStop, refocusGone, lost, onAction, onOverviewToggle, onBack, onPointerFocus } = createStopFocus({
    m, refs, p, root: () => root, zone: [zone, setZone], scroll: [scroll, setScrollTo], toolbar, ov, expanded: [overviewExpanded, setOverviewExpanded], layout,
    // The tree remembers where focus went, the same for an arrow press as for the Magic Remote.
    onFocused: (z) => tf.noteTreeFocus(tf.blockOf(z)),
    enterActions: () => enterPage(),
  })
  // The page back at its top when the buttons sit on the first screen, or else scrolled to them
  const showActions = () => {
    const r = m.actionsRect
    if (r.bottom + REVEAL_CLEARANCE <= VIEW_H) setScroll(0)
    else {
      const s = scroll()
      const delta = alignDelta({ top: r.top - s, bottom: r.bottom - s }, { viewTop: 0, viewBottom: VIEW_H })
      if (delta) setScroll(s + delta)
    }
  }
  const focusActions = () => {
    if (!canFocus('actions')) return false
    if (refs.actions) refs.actions.selectFirst()
    focusZone('actions')
    tf.noteTreeFocus('actions')
    showActions()
    return true
  }
  const tf = treeFocus(m, { zone: () => untrack(zone), canFocus, focusStop, focusActions, shifted: () => batch(place) })
  // The buttons, or the first part down the page when there are none, like a person only Seerr knows
  const enterPage = () => focusActions() || tf.treeFirst()

  // Nothing in the tree lies that way, so Up goes to a nav along the top and Left to a sidebar. With
  // the nav at the side, Up shows the page above a step at a time, as far as the focused part stays on screen.
  const leaveTree = (direction) => {
    if (direction === 'up' && !navOnLeft()) {
      setScroll(0)
      focusNav()
    } else if (direction === 'up') {
      const r = tf.pieceRect(zone())
      if (r) setScroll(Math.max(0, scroll() - READ_STEP, r.bottom + REVEAL_CLEARANCE - VIEW_H))
    } else if (direction === 'left' && navOnLeft()) focusNav()
    return true
  }
  const treeLeave = (direction) => tf.treeSide(direction) || leaveTree(direction)
  const stepUp = () => tf.treeStep(-1) || leaveTree('up')
  // The page can run on below the last part, so a press past it shows the rest a step at a time, but
  // only as far as the focused part stays on screen. Another column can run on below it.
  const stepDown = () => {
    if (tf.treeStep(1)) return true
    const r = tf.pieceRect(zone())
    if (r) setScroll(scroll() + Math.max(0, Math.min(READ_STEP, r.top - REVEAL_CLEARANCE - scroll())))
    return true
  }

  const onPartEdge = (dir) => {
    if (dir === 'up') stepUp()
    else if (dir === 'down') stepDown()
    else treeLeave(dir)
  }
  // A row at its end goes on through the tree, and with nothing that way stays put
  const onRailEdge = (_id, dir) => {
    onPartEdge(dir)
    return true
  }

  const panelOn = (id) => zone() === id && activeElement() === root
  // The overview, the reviews and Seerr's panels hand the arrows they don't use on to here
  const handsOn = () => zone() === OVERVIEW_ID || zone() === REVIEWS_ID || isPanel(zone())

  // The scrim color at the backdrop's strength. Bottom is clear down to a fifth of the way and full
  // at the bottom, and start is full at the start side and clear three quarters across.
  const scrimFill = createMemo(() => {
    const scrimKind = shape().scrimKind
    const c = scrim()
    if (scrimKind !== 'bottom' && scrimKind !== 'start') return { color: c }
    const rgb = rgbTriplet(c)
    const strength = Math.round((parseInt(c.slice(7, 9), 16) / 255) * 100) / 100
    return { color: '#ffffffff', src: scrimSrc(FADE(`${rgb}|${scrimKind}`), strength) || undefined }
  })

  const view = (
    <view
      ref={(n) => (root = n)}
      onPointerFocus={onPointerFocus}
      width={1920}
      height={1080}
      alpha={painted() ? 1 : 0}
      onFocusChanged={(has) => has && toolbar.follow(scroll())}
      onUp={() => {
        if (!lost() && handsOn()) stepUp()
        return true
      }}
      onDown={() => {
        if (!lost() && handsOn()) stepDown()
        return true
      }}
      onLeft={() => {
        if (!lost() && handsOn()) treeLeave('left')
        return true
      }}
      onRight={() => {
        if (!lost() && handsOn()) treeLeave('right')
        return true
      }}
      onEnter={() => {
        if (!lost() && panelOn(TAGS_ID)) p.onSeerrPiece('chips')
        return true
      }}
      onBack={onBack}
    >
      <Scenery color={theme().page} />
      {/* A placed backdrop draws where the tree puts it over the plain page color. Without one the page keeps Stage's picture behind it. */}
      <Scenery alpha={!placed().backdrop && backdrop() ? 1 : 0} src={!placed().backdrop && backdrop()} textureOptions={COVER} />
      <Scenery alpha={placed().backdrop ? 0 : 1} color={scrim()} />
      <view transition={SCROLL} y={-scroll()} alpha={props.held ? 0 : 1} width={1920} height={PAGE_H}>
        <Draw list={cardsUnder()} w={1920} h={PAGE_H} />
        <Cut at={back()}>
          <view
            x={back().x - back().wx}
            y={back().y}
            width={back().w}
            height={back().h}
            borderRadius={CARD_RADIUS}
            alpha={back().show && backdrop() ? 1 : 0}
            src={(placed().backdrop && backdrop()) || undefined}
            textureOptions={shape().cover}
          />
          <view
            x={back().x - back().wx}
            y={back().y}
            width={back().w}
            height={back().h}
            borderRadius={CARD_RADIUS}
            color={scrimFill().color}
            src={scrimFill().src}
            alpha={back().show && backdrop() && shape().scrimKind !== 'none' ? 1 : 0}
          />
        </Cut>
        <Draw list={cardsOver()} w={1920} h={PAGE_H} />
        <Cut at={posterAt()}>
          <view x={posterAt().x - posterAt().wx} y={posterAt().y} alpha={posterAt().show ? 1 : 0} width={POSTER_W} height={582}>
            <Draw list={art()} w={POSTER_W} h={582} />
            <Draw list={marks()} w={POSTER_W} h={582} />
          </view>
        </Cut>
        <Cut at={titleAt()}>
          <Draw list={titleList()} x={titleAt().x - titleAt().wx} y={titleAt().y} w={1920} h={VIEW_H} />
        </Cut>
        <Cut at={infoAt()}>
          <Draw list={infoList()} x={infoAt().x - infoAt().wx} y={infoAt().y} w={1920} h={VIEW_H} />
          <SeerrStatusDownloads x={dl().x} y={dl().y} bars={dl().bars} />
        </Cut>
        <Cut at={act()}>
          <StyledActions
            ref={(n) => (refs.actions = n)}
            variant={act().variant}
            leadW={act().leadW}
            x={act().x - act().wx}
            y={act().y}
            buttons={act().buttons}
            held={act().held}
            tokens={tokens()}
            onAction={onAction}
            onActionLong={(id) => p.onActionLong(id)}
            onActionsEdge={onPartEdge}
          />
        </Cut>
        <Cut at={ov()}>
          <Overview
            ref={(n) => (refs.overview = n)}
            variant="stage"
            x={ov().x - ov().wx}
            y={ov().y}
            alpha={ov().show ? 1 : 0}
            text={ov().text}
            font={ov().font}
            box={ov().box}
            expanded={overviewExpanded()}
            spacing={themeSpacing()}
            tokens={tokens()}
            onOverviewToggle={onOverviewToggle}
          />
        </Cut>
        <Cut at={chips()}>
          <StageChips
            ref={(n) => (refs.chips = n)}
            x={chips().x - chips().wx}
            y={chips().y}
            alpha={chips().show ? 1 : 0}
            tokens={tokens()}
            onChip={(id) => p.runAction(id)}
            onChipsEdge={onPartEdge}
          />
        </Cut>
        <Cut at={facts()}>
          <StageFacts
            ref={(n) => (refs.facts = n)}
            x={facts().x - facts().wx}
            y={facts().y}
            alpha={facts().show ? 1 : 0}
            tokens={tokens()}
            onFactsEdge={onPartEdge}
            onFactsPerson={(person) => p.onCellSelect({ kind: 'person', item: person })}
            onFactsStudio={(name) => p.onCellSelect({ kind: 'studio', studioName: name })}
          />
        </Cut>
        <Cut at={ep()}>
          <Episodes
            ref={(n) => (refs.episodes = n)}
            large
            bleedRight={ep().bleed || 0}
            leftEdge
            rightEdge
            x={ep().x - ep().wx}
            y={ep().y}
            alpha={ep().show ? 1 : 0}
            tokens={tokens()}
            onEpisodesEdge={onPartEdge}
            onSeasonShown={p.pickSeason}
            onSeasonOpen={p.openSeason}
            onEpisodeSelect={(e) => p.onCellSelect({ kind: 'episode', item: e })}
            onEpisodeLong={(e) => p.onCellLong({ item: e, kind: 'card' })}
            onEpisodesResize={() => layout()}
          />
        </Cut>
        {PANEL_IDS.map((id, i) => (
          <Cut at={panels()[i]}>
            <view x={panels()[i].x - panels()[i].wx} y={panels()[i].y} alpha={panels()[i].show ? 1 : 0} width={1920} height={PAGE_H}>
              <Draw list={panels()[i].list} w={1920} h={PAGE_H} />
              <SeerrChip chip={panels()[i].chip} on={panelOn(id)} />
              <SeerrRing box={panels()[i].box} on={panelOn(id)} />
            </view>
          </Cut>
        ))}
        <Cut at={reviewsAt()}>
          <ClassicRow
            ref={(n) => (refs.reviews = n)}
            x={reviewsAt().x - reviewsAt().wx}
            y={reviewsAt().y}
            row={reviewsAt().row}
            tokens={tokens()}
            onEdge={onPartEdge}
            onSelect={(_, c) => p.onCellSelect({ kind: 'review', review: c.review })}
          />
        </Cut>
        <For each={pool.ids()}>
          {(i) => (
            <Cut at={slotAt(i)}>
              <StageRail
                ref={(n) => (refs.rails[i] = n)}
                x={slotAt(i).x - slotAt(i).wx}
                y={slotAt(i).y}
                tokens={tokens()}
                onRailEdge={onRailEdge}
                onRailSelect={onRailSelect}
                onRailLong={onRailLong}
                onRailNearEnd={onRailNearEnd}
              />
            </Cut>
          )}
        </For>
        <Show when={cursorShown()}>
          <Index each={railArrows()}>
            {(a) => (
              <view
                x={a().x}
                y={a().y}
                width={RAIL_ARROW}
                height={RAIL_ARROW}
                borderRadius={RAIL_ARROW / 2}
                color={theme().scrimA(0.6)}
                border={{ width: theme().cardBorder.w, color: hex(theme().cardBorder.color) }}
                pointerRing={RAIL_ARROW / 2}
                onPointerClick={() => pageRail(a())}
              >
                <view x={RAIL_ARROW * 0.2} y={RAIL_ARROW * 0.2} width={RAIL_ARROW * 0.6} height={RAIL_ARROW * 0.6} src={a().dir < 0 ? 'icons/chevron_left.webp' : 'icons/chevron_right.webp'} color={theme().os(0.9)} />
              </view>
            )}
          </Index>
        </Show>
      </view>
    </view>
  )

  props.ref({
    paint,
    skeletonBoxes,
    setFocus: () => {
      toolbar.follow(scroll())
      if (isPanel(zone())) {
        if (root) root.setFocus()
      } else if (zone() === 'actions' && !canFocus('actions')) {
        if (root) root.setFocus()
      } else {
        focusZone(zone())
        // A tree can put the buttons below the first screen
        if (zone() === 'actions') showActions()
      }
    },
  })
  return view
}

export const PersonLayout = (props) => Layout(mergeProps(props, { screen: 'person' }))
