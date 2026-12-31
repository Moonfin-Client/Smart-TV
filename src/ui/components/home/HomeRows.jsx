import { For, createEffect, createMemo, createSignal, on, onCleanup, onMount, untrack } from 'solid-js'
import { Dynamic, getRenderer } from '@solidtv/solid'
import MediaRow from './MediaRow.jsx'
import LibraryButtonRow from './LibraryButtonRow.jsx'
import WatchPartyRow from './WatchPartyRow.jsx'
import PlaceholderRow from './PlaceholderRow.jsx'
import TileRow from './TileRow.jsx'
import WatchingNowRow from './WatchingNowRow.jsx'
import { bandWindow } from './rowLayout.js'
import { onScreen } from './onScreen.js'
import { createPool } from '../../pool.js'
import { onlyChanges } from '../../onlyChanges.js'
import { afterDraw } from '../../afterDraw.js'
import { afterHomeReady } from '../../../utils/homeReady.js'

// Home's rows: the rows stacked in a band that clips at its top edge, with the focused row pinned
// to that edge and a glide between rows. Up and Down move between rows here. Up from the first row,
// and Left out of a row, go on to the page. The rows build a few at a time so a slow TV draws the
// first ones sooner, and only the rows near the band exist, each coming back on the card it was
// left on. A row of cards scrolled away hands its nodes to the next one coming in (pool.js).
//
// Props: `rows` (shaped, each with its `box` and its own `look`), `look` for the page, `band`
// ({ y, h, padTop, pin }, pin being how far below the band's top a focused row rests), `firstMargin`,
// `preview`, `alpha`, `ref`, and for a settings preview `lit` (the first row drawn as focused) and
// `still` (it never moves, so no row or card is built ahead). It calls onRowFocus(card, rowKey, index,
// rowIndex), onRowSelect(card, rowKey, index), onRowSeeAll(row), onRowLoadMore(rowKey),
// onCardPreview(rowKey, card, rect) and onRowsNear(rowIndex). Its node has focusRow(i) and cur().

const FIRST_ROWS = 3
const ROW_MOUNT_GAP_MS = 50
// The scroller's room past the last row, 60 percent of the screen.
const TAIL = 648
// The placeholders breathe between 45 and 100 percent every 1.3 seconds, and hold still on the
// lowest tier.
const BREATHE_MS = 1300

// Rows whose nodes can be handed on: rows of cards, to another with the same cards. The rest keep state
// of their own, so each builds its own nodes.
const sortOf = (r, look) => {
  if (kindOf(r) !== MediaRow) return r.key
  return (r.look || look).style === 'classic' || r.forceClassic ? 'classic cards' : 'modern cards'
}

const kindOf = (r) => {
  if (r.isPlaceholder) return PlaceholderRow
  if (r.isButtonRow) return LibraryButtonRow
  if (r.isWatchPartyRow) return WatchPartyRow
  if (r.isTileRow || r.isGameRow) return TileRow
  if (r.isWatchingNowRow) return WatchingNowRow
  return MediaRow
}

export default function HomeRows(props) {
  const [cur, setCur] = createSignal(0)
  // Three rows at once hold a slow TV for most of a second, and Settings has to answer keys meanwhile.
  const [mounted, setMounted] = createSignal(props.still && props.look.tier === 'low' ? 1 : FIRST_ROWS)
  const [grown, setGrown] = createSignal({ key: '', h: 0 })
  const [dim, setDim] = createSignal(false)
  const [focused, setFocused] = createSignal(false)
  const [started, setStarted] = createSignal(false)
  let root
  const nodes = {}
  // The card each row was left on, so a row built again comes back to it.
  const rowCur = {}
  let focusedKey = ''

  const rows = () => props.rows || []
  const placed = createMemo(() => {
    let y = props.band.padTop
    const g = grown()
    return rows().map((r, i) => {
      const at = y + (i === 0 ? props.firstMargin : 0)
      y = at + r.box.h + (r.key === g.key ? g.h : 0)
      return { row: r, key: r.key, i, y: at, box: r.box }
    })
  })
  const trackH = () => {
    const last = placed()[placed().length - 1]
    return last ? last.y + last.box.h : 0
  }
  const scrollTo = (i) => {
    const r = placed()[i]
    if (!r) return 0
    const max = Math.max(0, trackH() + TAIL - props.band.h)
    return Math.max(0, Math.min(r.y - props.band.pin, max))
  }
  const scrollY = createMemo(() => scrollTo(cur()))
  const placeOf = createMemo(() => {
    const out = {}
    placed().forEach((r) => (out[r.key] = r))
    return out
  })
  // The rows near the band, and once Home has started also what the next Down shows, so no press has
  // a row to build. From the bar that Down opens the band to the bottom of the screen.
  const near = createMemo(
    () => {
      const list = placed()
      let [from, to] = bandWindow(list, scrollY(), props.band.h, cur(), props.still ? 0 : 1)
      if (started()) {
        const bottom = focused() ? scrollTo(Math.min(cur() + 1, list.length - 1)) + props.band.h : scrollY() + 1080
        while (to < list.length && list[to].y < bottom) to++
      }
      const out = []
      for (let i = from; i < Math.min(to, list.length); i++) {
        if (i >= mounted() && !list[i].row.isPlaceholder) continue
        out.push({ key: list[i].key, sort: sortOf(list[i].row, props.look) })
      }
      return out
    },
    undefined,
    { equals: (a, b) => a.length === b.length && a.every((w, i) => w.key === b[i].key && w.sort === b[i].sort) },
  )
  const pool = createPool(
    near,
    (w) => {
      const r = placeOf()[w.key]
      return !!r && r.y < scrollY() + props.band.h && r.y + r.box.h > scrollY()
    },
    { keep: 2, spare: 1, held: (key) => key === focusedKey, gone: (key) => !placeOf()[key] },
  )
  const nodeOf = (key) => nodes[pool.idOf(key)]
  const breathing = createMemo(() => rows().some((r) => r.isPlaceholder) && props.look.tier !== 'low')

  // Builds one more row every 50ms until all of them are in, while Home shows. A preview draws each
  // one first, so a key press gets in between them.
  let stopMount = null
  const mountMore = () => {
    if (stopMount || mounted() >= rows().length) return
    const next = () => {
      stopMount = null
      if (onScreen(root)) setMounted(Math.min(rows().length, mounted() + 1))
      mountMore()
    }
    if (props.still) stopMount = afterDraw(getRenderer(), next)
    else {
      const timer = setTimeout(next, ROW_MOUNT_GAP_MS)
      stopMount = () => clearTimeout(timer)
    }
  }
  // Starts dim and rises, and only while placeholders show, so nothing changes on screen once the
  // rows are in.
  let breathTimer = null
  const breathe = () => {
    if (breathTimer) return
    const step = () => {
      breathTimer = null
      if (!untrack(breathing)) {
        setDim(false)
        return
      }
      setDim(onScreen(root) ? !dim() : false)
      breathTimer = setTimeout(step, BREATHE_MS)
    }
    setDim(true)
    breathTimer = setTimeout(step, 0)
  }
  createEffect(on(breathing, (on) => on && breathe()))
  onMount(() => {
    mountMore()
    if (!props.still) afterHomeReady().then(() => setStarted(true))
  })
  onCleanup(() => {
    if (stopMount) stopMount()
    clearTimeout(breathTimer)
  })

  // The nearest row from `i` that has cards to focus, looking along `step` first, since a
  // placeholder holds a loading section's place but has nothing to focus.
  const focusableFrom = (i, step) => {
    const list = rows()
    for (let k = i; k >= 0 && k < list.length; k += step) if (!list[k].isPlaceholder) return k
    return -1
  }
  // Focus the row at `i`, building the rows up to it and a couple past it first.
  const focusRow = (i = cur()) => {
    const list = rows()
    if (!list.length) return
    i = Math.max(0, Math.min(i, list.length - 1))
    const at = focusableFrom(i, 1) >= 0 ? focusableFrom(i, 1) : focusableFrom(i, -1)
    if (at < 0) return
    if (mounted() < at + 3) setMounted(Math.min(list.length, at + 3))
    setCur(at)
    focusedKey = list[at].key
    const node = nodeOf(focusedKey)
    if (node && !node.destroyed) node.setFocus()
    // A jump, or a press before the rows caught up with the last one.
    else pool.fillThen(() => (nodeOf(focusedKey) ? focusRow() : setTimeout(() => focusRow(), 0)))
  }

  // Loads ahead the art of the card focus would land on in the rows above and below, or in the row it
  // returns to from the bar or the navbar. It runs after the rows render, so a row the move just built
  // has its node.
  const [landing, setLanding] = createSignal([])
  createEffect(() => {
    pool.ids()
    const at = focused() ? [focusableFrom(cur() - 1, -1), focusableFrom(cur() + 1, 1)] : [focusableFrom(cur(), 1)]
    const urls = []
    for (const i of at) {
      const node = i >= 0 ? nodeOf(rows()[i].key) : null
      if (!node || !node.landingArt) continue
      for (const url of node.landingArt()) if (urls.indexOf(url) < 0) urls.push(url)
    }
    setLanding(urls)
  })

  // A row landing above the focused one moves the rows under focus, so focus follows the row at its index.
  createEffect(
    on(
      rows,
      (list) => {
        if (cur() >= list.length) setCur(Math.max(0, list.length - 1))
        mountMore()
        const r = list[cur()]
        if (focused() && r && r.key !== focusedKey) focusRow(cur())
      },
      { defer: true },
    ),
  )

  const hand = {
    onRowFocus: (card, key, index) => props.onRowFocus && props.onRowFocus(card, key, index, cur()),
    onRowSelect: (card, key, index) => props.onRowSelect && props.onRowSelect(card, key, index),
    onRowSeeAll: (row) => props.onRowSeeAll && props.onRowSeeAll(row),
    onRowLoadMore: (key) => props.onRowLoadMore && props.onRowLoadMore(key),
    onRowCur: (key, index) => {
      rowCur[key] = index
    },
    // Only the row that grew can shrink itself back, so rows reporting no growth leave it be.
    onRowGrow: (key, h) => {
      if (h) setGrown({ key, h })
      else if (grown().key === key) setGrown({ key: '', h: 0 })
    },
    // A row's card art in screen pixels, read when the preview attaches.
    onCardPreview: (key, card, rect) => {
      if (!props.onCardPreview) return
      props.onCardPreview(
        key,
        card,
        card &&
          (() => {
            const r = rect()
            const row = placeOf()[key]
            return { x: r.x, y: props.band.y + (row ? row.y : 0) - scrollY() + r.y, w: r.w, h: r.h, r: r.r }
          }),
      )
    },
  }

  return (
    <view
      ref={(n) => {
        root = n
        n.focusRow = focusRow
        n.cur = cur
        n.focused = focused
        if (props.ref) props.ref(n)
      }}
      y={props.band.y}
      width={1920}
      height={props.band.h}
      alpha={props.alpha === undefined ? 1 : props.alpha}
      transition={{ alpha: { duration: 250 } }}
      clipping
      seasonalZone="rows"
      forwardFocus={() => {
        focusRow()
        return true
      }}
      onFocusChanged={setFocused}
      onUp={() => {
        const to = focusableFrom(cur() - 1, -1)
        if (to < 0) return false
        focusRow(to)
        return true
      }}
      onDown={() => {
        const to = focusableFrom(cur() + 1, 1)
        if (to >= 0) focusRow(to)
        if (props.onRowsNear) props.onRowsNear(cur())
        return true
      }}
    >
      {/* Past the right edge, inside the renderer's preload margin wherever the band sits. */}
      <view x={1940} width={1} height={1}>
        <For each={landing()}>{(url) => <view width={1} height={1} src={url} />}</For>
      </view>
      {/* Sized to its rows: an unsized view takes its parent's size and, once scrolled past it, counts as off screen. */}
      <view
        y={-scrollY()}
        width={1920}
        height={trackH() + TAIL + 1080}
        transition={{ y: { duration: 220, easing: 'cubic-bezier(0.33, 1, 0.68, 1)' } }}
      >
        <For each={pool.ids()}>
          {(id) => {
            // A row on its way out keeps its last place.
            const at = createMemo((last) => placeOf()[(pool.slot(id) || {}).key] || last)
            const row = onlyChanges(() => at().row)
            onCleanup(() => delete nodes[id])
            return (
              <Dynamic
                component={kindOf(row())}
                ref={(n) => (nodes[id] = n)}
                y={at().y}
                zIndex={at().i}
                row={row()}
                box={row().box}
                look={row().look || props.look}
                leftNav={props.look.left}
                preview={props.preview}
                still={props.still}
                dim={dim()}
                lit={!!props.lit && at().i === 0}
                startIndex={rowCur[row().key] || 0}
                onRowFocus={hand.onRowFocus}
                onRowSelect={hand.onRowSelect}
                onRowSeeAll={hand.onRowSeeAll}
                onRowLoadMore={hand.onRowLoadMore}
                onRowCur={hand.onRowCur}
                onRowGrow={hand.onRowGrow}
                onCardPreview={hand.onCardPreview}
                onPointerRow={() => focusRow(rows().findIndex((r) => r.key === row().key))}
              />
            )
          }}
        </For>
      </view>
    </view>
  )
}
