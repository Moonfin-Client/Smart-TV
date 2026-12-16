import { createSignal, onCleanup, untrack } from 'solid-js'
import { activeElement } from '@solidtv/solid'
import { serverBlurredUrl } from '../../../utils/serverBlur.js'
import { blurStep } from '../../../utils/blurScale.js'
import { softBackdrop } from '../../../services/softBackdrop.js'
import { cssShift, themeSpacing } from '../../../ui/text.js'
import { hex } from '../../../ui/color.js'
import { rgba, theme } from '../../../ui/theme.js'
import { alignDelta, revealDelta, stageScrimAlpha } from './stageRules.js'
import { CHAPTERS_ID, SEERR_COLLECTION_ID } from './stops.js'
import { seerrChipLook } from './seerrBlock.js'
import { finishList } from './Draw.js'
import { OVERVIEW_LH } from './blocks.js'
import { anchoredScroll, railSlots } from './railSlots.js'

// What Stage and a theme's tree, which lays out Stage's parts, share of the page around them.
export const PAD_TOP = 172
export const PAD_END = 80
export { POSTER_W } from './blocks.js'
export const REVEAL_CLEARANCE = 48
export const VIEW_H = 1080
export const SLOTS = 12

// The rails a page draws its rows in, starting with `start` of them and growing when a page has more
// rows. `has(rails, slot)` is false for a slot past the rails that are up, and `relayout` runs once
// the added ones are. `clear(rails)` empties the ones the layout didn't use.
export const railPool = (start, relayout) => {
  const [ids, setIds] = createSignal(Array.from({ length: start }, (_, i) => i))
  let want = start
  let asked = false
  let gone = false
  onCleanup(() => (gone = true))
  const has = (rails, slot) => {
    if (rails[slot]) return true
    want = Math.max(want, slot + 1)
    if (!asked) {
      asked = true
      Promise.resolve().then(() => {
        asked = false
        if (gone) return
        setIds(Array.from({ length: want }, (_, i) => i))
        relayout()
      })
    }
    return false
  }
  const { begin, slot, rest } = railSlots()
  const clear = (rails) =>
    rest(rails).forEach((i) => rails[i].draw({ id: `none${i}`, kind: 'poster', entries: [], w: 0, gap: 0, clearance: 0, titleGap: 0 }))
  return { ids, has, begin, slot, clear }
}
// The scrolling page and its display lists take this height, so no part of a long page is culled.
export const PAGE_H = 100000
export const SHOW_TYPES = ['Series', 'Season', 'Episode']
export const OVERVIEW_ID = 'stage-overview'
export const TRACKS_ID = 'stage-tracks'
export const FACTS_ID = 'stage-facts'
export const EPISODES_ID = 'minimalist-episodes'
export const SEERR_ID = 'stage-seerr'
export const REVIEWS_ID = 'classic-reviews'
export const SCROLL = { y: { duration: 300, easing: 'ease-out' } }
export const NO_CHIP = { x: 0, y: 0, w: 0, show: false, text: '', font: 'roboto' }
export const NO_BOX = { x: 0, y: 0, w: 0, h: 0, show: false }
const CHIP_GROW = { scale: { duration: 200, easing: 'ease' } }

export const stageLeft = (room) => (room === 'rail' ? 200 : room === 'control' ? 120 : 80)

// Neon Pulse spaces all its text 0.6px, except text that sets a spacing of its own.
export const spaced = (list) => {
  const ls = themeSpacing()
  return ls ? { ...list, texts: list.texts.map((tx) => (tx.ls ? tx : { ...tx, ls })) } : list
}

// A backdrop blurred as the Backdrop Blur setting asks. Art from outside the server is blurred here,
// and shows once it's ready. show(url, blur) puts up another, or none for an empty url.
export const createBlur = () => {
  const [backdrop, setBackdrop] = createSignal('')
  let soft = ''
  const show = (url, blur) => {
    const blurred = url ? serverBlurredUrl(url, blur) : null
    if (url && !blurred && blur > 0) {
      const key = `${blur}|${url}`
      if (soft !== key) {
        soft = key
        setBackdrop('')
        softBackdrop(url, blur, (src) => soft === key && setBackdrop(src))
      }
    } else {
      soft = ''
      setBackdrop(blurred || url || '')
    }
  }
  return { backdrop, show }
}

export const backdropBlur = (s) => blurStep(s.backdropBlurDetail)

// The page's backdrop and the scrim over it.
export const createBackdrop = () => {
  const { backdrop, show } = createBlur()
  const [scrim, setScrim] = createSignal('#00000000')
  const paintBackdrop = (v, placed = false) => {
    const s = v.settings
    const blur = backdropBlur(s)
    show(s.detailsBackdropEnabled !== false ? v.backdropUrl : '', blur)
    setScrim(!placed && theme().isLight ? rgba(theme().page, 0.8) : theme().scrimA(stageScrimAlpha(blur)))
  }
  return { backdrop, scrim, paintBackdrop }
}

// The part of a Seerr block that grows with focus, its Genres and Tags chip, drawn on its own over
// the block's list. `chip` is {x, y, w, show, text, font} and `on` whether it holds focus.
export const SeerrChip = (props) => {
  const look = () => seerrChipLook(props.on)
  return (
    <view
      transition={CHIP_GROW}
      alpha={props.chip.show ? 1 : 0}
      x={props.chip.x}
      y={props.chip.y}
      width={props.chip.w}
      height={53}
      pivotX={0.5}
      pivotY={0.5}
      scale={props.on ? 1.05 : 1}
      borderRadius={26.5}
      color={look().color}
      border={look().bw ? { width: look().bw, color: hex(look().bc) } : undefined}
    >
      <text x={20} y={10 + cssShift(14)} fontFamily={props.chip.font} fontSize={14} lineHeight={33} letterSpacing={themeSpacing()} color={look().ink}>
        {props.chip.text}
      </text>
    </view>
  )
}

// The ring around one of a Seerr block's boxes while it holds focus. `box` is {x, y, w, h, show}.
export const SeerrRing = (props) => (
  <view alpha={props.box.show && props.on ? 1 : 0} x={props.box.x} y={props.box.y} width={props.box.w} height={props.box.h} borderRadius={10} color="#00000000" border={{ width: 1, color: hex('#ffffffff') }} />
)

// A Seerr block from seerrBlock.js split into what draws as a list, its chip, and the box of each
// part that can take focus: { list, chip, boxes: { facts, streaming } }.
export const seerrParts = (block) => {
  const chipText = block.list.texts.find((tx) => tx.k === 'chipText')
  const boxes = {}
  block.list.rects.forEach((r) => {
    if (r.k === 'facts' || r.k === 'streaming') boxes[r.k] = { x: r.x, y: r.y, w: r.w, h: r.h, show: true }
  })
  return {
    list: spaced(finishList({ ...block.list, rects: block.list.rects.filter((r) => r.k !== 'chip'), texts: block.list.texts.filter((tx) => tx.k !== 'chipText') })),
    chip: block.chip && chipText ? { ...block.chip, show: true, text: chipText.text, font: chipText.font } : NO_CHIP,
    boxes,
  }
}

// A rail's focused card in page pixels, title and all, for a rail at `at`.
export const railCardBox = (at, rail) => {
  const c = rail && rail.cards()[rail.cur()]
  if (!c) return at
  return { y: at.y + rail.trackY() + c.y, h: c.ch }
}

// How far the page scrolls once focus lands on a stop: the episodes only as far as it takes to show
// the whole section, and any other stop lines its focused part (`box`) up 30% of the way down the
// room around it.
const stopScrollDelta = (id, at, box, scroll) =>
  id === EPISODES_ID
    ? revealDelta({ top: at.y - scroll, bottom: at.y + at.h - scroll }, { viewTop: REVEAL_CLEARANCE, viewBottom: VIEW_H - REVEAL_CLEARANCE })
    : alignDelta({ top: box.y - scroll, bottom: box.y + box.h - scroll }, { viewTop: 0, viewBottom: VIEW_H })

// What a press on a card in one of the page's rows does. p is the page's handle from Details, and
// rails() the page's rails by id.
export const railHandlers = (p, rails) => {
  const onRailSelect = (id, raw) => {
    if (id === 'stage-seasons') return p.onSeerrSeasonSelect(raw.seasonNumber)
    // Details opens a Seerr-only title's cast as Seerr people.
    if (id === 'stage-cast') return p.onCellSelect({ kind: 'person', item: raw })
    if (id === 'stage-extras') return p.playItem(raw, false)
    if (id === CHAPTERS_ID) return p.onCellSelect({ kind: 'chapter', ticks: raw.StartPositionTicks })
    if (id === SEERR_COLLECTION_ID) return p.onSeerrPiece('collection', raw._seerrCollection)
    if (raw && raw._seerr) return p.onSeerrCardSelect(raw)
    p.open(raw)
  }
  const onRailLong = (id, raw) => {
    const rail = rails()[id]
    if (!rail || !rail.cfg.menu || !raw || raw._seerr) return onRailSelect(id, raw)
    p.onCellLong({ item: raw, kind: 'card' })
  }
  const onRailNearEnd = (id) => {
    const rail = rails()[id]
    if (rail && rail.cfg.nearEnd) p.loadMoreTitles()
  }
  return { onRailSelect, onRailLong, onRailNearEnd }
}

// The name each stop's part goes by in a page's refs, for a page built from Stage's parts.
const STAGE_PARTS = { actions: 'actions', [OVERVIEW_ID]: 'overview', [TRACKS_ID]: 'chips', [FACTS_ID]: 'facts', [EPISODES_ID]: 'episodes', [REVIEWS_ID]: 'reviews' }

// How focus moves between a page's stops and how the page scrolls to show them. `m` is what the page
// laid out and `refs` holds its parts under the names `parts` gives them, with its rails by slot.
// `zone`, `scroll`, `expanded` and `seerrPart` are [get, set] pairs. Every page passes `zone`.
// setScroll, focusStop and onBack also need `scroll` and `toolbar`, canFocus and the overview stop
// need `ov`, and the Seerr stop needs `seerrPart`, so a page that leaves one out never calls those.
export const createStopFocus = (o) => {
  const { m, refs } = o
  const parts = o.parts || STAGE_PARTS
  const [zone, setZone] = o.zone
  const refFor = (z) => {
    if (parts[z]) return refs[parts[z]]
    const rail = m.rails[z]
    return rail ? refs.rails[rail.slot] : null
  }
  const focusZone = (z) => {
    setZone(z)
    const c = refFor(z)
    // A stop with no part of its own, like Seerr's, is drawn by the page, so its root holds focus.
    if (c) c.setFocus()
    else if (o.root()) o.root().setFocus()
  }
  const canFocus = (id) => {
    if (id === 'actions') return Boolean(m.actionsRect)
    if (id === OVERVIEW_ID) return Boolean(o.ov().show && o.ov().box && o.ov().box.canToggle)
    const at = m.pos[id]
    if (id === SEERR_ID) return Boolean(at && (at.chip || at.facts))
    return Boolean(at)
  }
  const setScroll = (next) => {
    const max = Math.max(0, (m.contentH || VIEW_H) - VIEW_H)
    const s = Math.max(0, Math.min(max, next))
    o.scroll[1](s)
    o.toolbar.follow(s)
  }
  const anchorStop = (before) => {
    const id = zone()
    if (m.pos[id]) setScroll(anchoredScroll(id, before, m.pos, o.scroll[0]()))
  }
  // The focused element of a stop, in page pixels.
  const activeBox = (id) => {
    const at = m.pos[id] || { y: 0, h: 0 }
    if (id === OVERVIEW_ID) return { y: o.ov().y, h: 4 * OVERVIEW_LH + 81 }
    if (id === SEERR_ID) return o.seerrPart[0]() === 'chip' ? { y: at.y + at.chip.y, h: 53 } : { y: at.y + at.facts.y, h: at.facts.h }
    if (id === TRACKS_ID) return { y: at.y, h: 68 }
    const rail = m.rails[id]
    return rail ? railCardBox(at, refs.rails[rail.slot]) : at
  }
  // Focus lands first, then the page scrolls to show it.
  const focusStop = (id) => {
    if (!canFocus(id)) return false
    if (id === SEERR_ID && !m.pos[id][o.seerrPart[0]()]) o.seerrPart[1](m.pos[id].chip ? 'chip' : 'facts')
    focusZone(id)
    if (o.onFocused) o.onFocused(id)
    const s = o.scroll[0]()
    const delta = stopScrollDelta(id, m.pos[id], activeBox(id), s)
    if (delta) setScroll(s + delta)
    return true
  }
  // A stop that went away, like a collection row whose last title was removed, hands focus to the
  // stop after it in `was`, or else to the buttons. `held` is whether a rail had focus, and a page
  // with its own focusStop passes it as `focus`.
  const refocusGone = (was, held, focus = focusStop) => {
    const next = was.slice(was.indexOf(zone()) + 1).find((id) => m.pos[id])
    if (!held) setZone(next || 'actions')
    else if (!next || !focus(next)) {
      if (o.enterActions) return o.enterActions()
      focusZone('actions')
      setScroll(0)
    }
  }
  // Details can focus the root while a part should hold focus, which then hands it on.
  const lost = () => {
    const z = zone()
    if (activeElement() !== o.root() || !refFor(z)) return false
    if (z === 'actions' && o.enterActions) o.enterActions()
    else focusZone(z)
    return true
  }
  const onAction = (id) => {
    if (id === 'more') return o.p.openMore(m.behind, o.moreFrame)
    o.p.runAction(id)
  }
  const onOverviewToggle = () => {
    o.expanded[1](!o.expanded[0]())
    o.layout()
  }
  const onBack = () => {
    if (o.expanded && o.expanded[0]()) {
      o.expanded[1](false)
      o.layout()
      return true
    }
    o.toolbar.hide(false)
    return false
  }
  // The part the Magic Remote's cursor focuses becomes the zone (app/pointer.js).
  const onPointerFocus = (n) => {
    const zones = Object.keys(parts).concat(Object.keys(m.rails))
    for (let q = n; q; q = q.parent) {
      const z = zones.find((k) => refFor(k) === q)
      if (z === undefined) continue
      if (untrack(zone) !== z) {
        focusZone(z)
        if (o.onFocused) o.onFocused(z)
      }
      return true
    }
    return false
  }
  return { refFor, focusZone, canFocus, setScroll, anchorStop, focusStop, refocusGone, lost, onAction, onOverviewToggle, onBack, onPointerFocus }
}
