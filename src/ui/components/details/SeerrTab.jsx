import $L from '../../../services/i18n.js'
import { For, createMemo, createSelector, createSignal } from 'solid-js'
import ClassicCard from '../home/ClassicCard.jsx'
import { classicCard } from '../home/cards.js'
import { homeLook } from '../home/look.js'
import * as settings from '../../../state/settings.js'
import { captionHeight } from '../../../pages/Details/modern/caption.js'
import { gridColumns } from '../../../pages/Details/modern/grid.js'
import { cssShift, fontFor } from '../../text.js'
import { hex } from '../../color.js'
import { textWidth } from './measure.js'
import { byKey } from './keyed.js'
import * as seerrApi from '../../../services/seerrApi.js'
import { rgba, theme } from '../../theme.js'
import { ROW_GAP, ROW_TITLE_GAP } from '../../../pages/Details/rowSpacing.js'
import { seerrBlock, seerrChipLook } from '../../../pages/Details/stage/seerrBlock.js'

// Modern's Seerr tab: the Genres and Tags chip, the collection banner, the production facts three to
// a line and where it streams, then Seerr's recommendations and similar titles as headed grids. The
// chip, the facts and streaming are Stage's Seerr block (seerrBlock.js), in the theme's colors.
//
// Props: `tab` ({seerr, w}), `viewTop`, `tokens`, `x`, `y`, `alpha`. Up and Down move between the
// pieces and the grid rows, Left and Right along a row. Enter calls onSeerrPiece(kind, data) for the
// chip and the banner, and onSeerrCardSelect(card) for a title. Its node has setCur(i) and entry().
// The titles draw as More Like This's cards, 24px apart across a row and 30px between rows.
const CARD = { w: 240, h: 360 }
const GAP_X = 24
const GAP_Y = 30
const NONE = '#00000000'
const WINDOW = 400
const GONE = { k: '', x: 0, y: 0, w: 0, h: 0, r: 0, t: '', size: 14, font: 'roboto', color: NONE, lh: 33, bw: 0, bc: NONE, src: '', idx: -2, raw: {} }
const NO_LAID = { blocks: [], texts: [], imgs: [], cells: [], focusables: [], h: 0, scrim: null }
// The tab's facts and streaming boxes keep their 1142px.
const BLOCK_W = 1142

// The banner's call to action and its chevron take the theme's accent when drawn.
const ACCENT = 'accent'
// The cards keep the default poster size, which the grid is laid out for.
const cardSettings = () => ({ ...settings.all(), homeRowsPosterSize: 'default' })

// Everything the tab draws, at its place, and its height `h`, which the page scrolls by. The page
// lays it out once and hands it over as `tab.laid`.
export const seerrTabLayout = (tab) => {
    if (!tab || !tab.seerr || !tab.seerr.details) return NO_LAID
    const out = { blocks: [], texts: [], imgs: [], cells: [], focusables: [], h: 0, scrim: null }
    const sr = tab.seerr
    const d = sr.details
    const width = tab.w || 1688
    const text = (k, x, y, str, size, weight, color, lh = 33) => out.texts.push({ k, x, y: y + cssShift(size), t: str, size, font: fontFor(str, weight), color, lh })
    let y = 0
    let row = 0
    const next = () => {
      if (y > 0) y += ROW_GAP
    }
    // A part of the Seerr block, placed at the tab's `y`.
    const put = (pieces) => {
      const block = seerrBlock({ ...sr, pieces }, { title: false, w: BLOCK_W })
      if (!block) return null
      const top = y
      block.list.rects.forEach((r) => out.blocks.push({ k: r.k, x: r.x, y: top + r.y, w: r.w, h: r.h, r: r.r || 0, color: r.color, bw: r.bw || 0, bc: r.bc || NONE, chip: r.k === 'chip' }))
      block.list.texts.forEach((tx) => out.texts.push({ k: tx.k, x: tx.x, y: top + tx.y, t: tx.text, size: tx.size, font: tx.font, color: tx.color, lh: tx.lh }))
      block.list.imgs.forEach((im) => out.imgs.push({ k: im.k, x: im.x, y: top + im.y, w: im.w, h: im.h, src: im.src, r: im.r || 0, fit: 'cover', color: '#ffffffff' }))
      y += block.h
      return { block, top }
    }
    if (sr.pieces.chips) {
      next()
      const laid = put({ chips: true })
      if (laid) out.focusables.push({ id: 'chips', kind: 'chips', row: row++, x: 0, y: laid.top, w: laid.block.chip.w, h: 53 })
    }
    if (sr.pieces.collection && d.collection) {
      next()
      const c = d.collection
      out.focusables.push({ id: 'collection', kind: 'collection', row: row++, x: 0, y, w: 1162, h: 83, data: c })
      out.blocks.push({ k: 'banner', x: 0, y, w: 1162, h: 83, r: 12, color: rgba(theme().surface, 1), bw: 3, bc: theme().os(0.12) })
      // The art and its scrim draw under the icons, in a pair of their own.
      out.scrim = { x: 3, y: y + 3, src: c.backdropPath ? seerrApi.getImageUrl(c.backdropPath, 'w780') : '' }
      out.imgs.push({ k: 'bannerIcon', x: 31, y: y + 27.5, w: 28, h: 28, src: 'icons/d/watchlist.webp', r: 0, fit: 'contain', color: '#ffffffff' })
      const cta = $L('View Collection')
      const ctaW = textWidth(cta, 20, 'bold')
      text('bannerText', 75, y + 25, $L('Part of {name}').replace('{name}', c.name || ''), 24, 'bold', '#ffffffff')
      text('bannerCta', 1162 - 31 - 24 - ctaW, y + 25, cta, 20, 'bold', ACCENT)
      out.imgs.push({ k: 'bannerChevron', x: 1162 - 31 - 24, y: y + 29.5, w: 24, h: 24, src: 'icons/d/chevronRight.webp', r: 0, fit: 'contain', color: ACCENT })
      y += 83
    }
    if (sr.pieces.facts || sr.pieces.streaming) {
      next()
      const laid = put({ facts: sr.pieces.facts, streaming: sr.pieces.streaming })
      const box = laid && laid.block.list.rects.find((r) => r.k === 'facts')
      if (box) out.focusables.push({ id: 'facts', kind: 'facts', row: row++, x: 0, y: laid.top + box.y, w: box.w, h: box.h })
    }
    // The cards shrink a little when that fits one more of them across the row.
    const { cols: perRow, w: cardW, scale } = gridColumns(width, CARD.w, GAP_X)
    const cardH = Math.round(CARD.h * scale)
    let idx = 0
    const grid = (title, cards) => {
      if (!cards || !cards.length) return
      next()
      text(`h-${title}`, 0, y, title, 24, 'bold', theme().accentTitles ? theme().accent : theme().onSurface, 29)
      y += 29 + ROW_TITLE_GAP
      for (let start = 0; start < cards.length; start += perRow) {
        if (start) y += GAP_Y
        const line = cards.slice(start, start + perRow)
        // A row is as tall as its tallest card with its caption.
        const h = Math.max(...line.map((c) => cardH + captionHeight(c)))
        line.forEach((c, col) => {
          const cell = { k: `c${idx}`, id: `c${idx}`, kind: 'card', row, col, x: col * (cardW + GAP_X), y, w: cardW, h, cardH, scale, idx, raw: c }
          out.cells.push(cell)
          out.focusables.push(cell)
          idx++
        })
        y += h
        row++
      }
    }
    if (sr.pieces.recommendations) grid($L('Recommendations'), sr.recommendationCards)
    if (sr.pieces.similar) grid($L('Similar'), sr.similarCards)
    out.h = y
    return out
}

export default function SeerrTab(props) {
  const [cur, setCur] = createSignal(0)
  const [focused, setFocused] = createSignal(false)
  const t = () => props.tokens || { focus: theme().accent, accent: theme().accent }
  const ink = (c) => (c === ACCENT ? t().accent : c)
  // A focused card keeps its size in Details, whatever Home does with its own.
  const look = createMemo(() => ({ ...homeLook({ ...cardSettings(), homeRowsStyle: 'v1' }), plain: true, zoom: false }))
  const laid = createMemo(() => (props.tab && props.tab.laid) || seerrTabLayout(props.tab))
  const blocks = byKey(() => laid().blocks, GONE)
  const texts = byKey(() => laid().texts, GONE)
  const imgs = byKey(() => laid().imgs, GONE)
  // Only the cards near the screen are built.
  const cells = byKey(() => {
    const top = (props.viewTop || 0) - WINDOW
    const bottom = (props.viewTop || 0) + 1080 + WINDOW
    return laid().cells.filter((c) => c.y + c.h >= top && c.y <= bottom)
  }, GONE)
  const focusItem = () => (focused() ? laid().focusables[cur()] || null : null)
  const ring = () => {
    const f = focusItem()
    return f && (f.kind === 'collection' || f.kind === 'facts') ? f : null
  }
  const chipOn = () => Boolean(focusItem() && focusItem().kind === 'chips')
  const chipLook = () => seerrChipLook(chipOn())
  const isCard = createSelector(() => {
    const f = focusItem()
    return f && f.kind === 'card' ? f.id : ''
  })

  const notify = () => {
    const f = laid().focusables[cur()]
    if (f && props.onCellFocus) props.onCellFocus({ y: f.y, h: f.h, kind: f.kind === 'card' ? 'card' : 'info', cardH: f.cardH || CARD.h, idx: cur() })
  }
  const step = (dRow, dCol) => {
    const list = laid().focusables
    const f = list[cur()]
    if (!f) return false
    let target = null
    if (dCol) {
      target = list.find((x) => x.row === f.row && x.kind === 'card' && x.col === f.col + dCol) || null
    } else {
      list
        .filter((x) => x.row === f.row + dRow)
        .forEach((x) => {
          if (!target || Math.abs(x.x - f.x) < Math.abs(target.x - f.x)) target = x
        })
    }
    if (!target) return false
    setCur(list.indexOf(target))
    notify()
    return true
  }

  return (
    <view
      ref={(n) => {
        n.entry = () => 0
        n.setCur = (i) => {
          setCur(i)
          notify()
        }
        n.resetCur = () => setCur(0)
        if (props.ref) props.ref(n)
      }}
      x={props.x || 0}
      y={props.y || 0}
      alpha={props.alpha == null ? 1 : props.alpha}
      onFocusChanged={(has) => {
        setFocused(has)
        if (has) notify()
      }}
      onLeft={() => {
        if (!step(0, -1) && props.onCellsEdge) props.onCellsEdge('left')
        return true
      }}
      onRight={() => {
        step(0, 1)
        return true
      }}
      onUp={() => {
        if (!step(-1, 0) && props.onCellsEdge) props.onCellsEdge('up')
        return true
      }}
      onDown={() => {
        step(1, 0)
        return true
      }}
      onEnter={() => {
        const f = laid().focusables[cur()]
        if (!f) return true
        if (f.kind === 'card' && props.onSeerrCardSelect) props.onSeerrCardSelect(f.raw)
        else if (props.onSeerrPiece) props.onSeerrPiece(f.kind, f.data)
        return true
      }}
    >
      <view>
        <For each={blocks.keys()}>
          {(k) => (
            <view
              x={blocks.at(k).x}
              y={blocks.at(k).y}
              width={blocks.at(k).w}
              height={blocks.at(k).h}
              borderRadius={blocks.at(k).r}
              color={blocks.at(k).chip ? chipLook().color : blocks.at(k).color}
              border={
                blocks.at(k).chip
                  ? chipLook().bw ? { width: chipLook().bw, color: hex(chipLook().bc) } : undefined
                  : blocks.at(k).bw ? { width: blocks.at(k).bw, color: hex(blocks.at(k).bc) } : undefined
              }
            />
          )}
        </For>
      </view>
      <view
        alpha={laid().scrim && laid().scrim.src ? 1 : 0}
        x={laid().scrim ? laid().scrim.x : 0}
        y={laid().scrim ? laid().scrim.y : 0}
        width={1156}
        height={77}
        borderRadius={9}
        src={laid().scrim ? laid().scrim.src || undefined : undefined}
        textureOptions={{ resizeMode: { type: 'cover' } }}
      />
      <view
        alpha={laid().scrim ? 1 : 0}
        x={laid().scrim ? laid().scrim.x : 0}
        y={laid().scrim ? laid().scrim.y : 0}
        width={1156}
        height={77}
        borderRadius={9}
        colorLeft="#000000d1"
        colorRight="#0000008c"
      />
      <view>
        <For each={imgs.keys()}>
          {(k) => (
            <view
              x={imgs.at(k).x}
              y={imgs.at(k).y}
              width={imgs.at(k).w}
              height={imgs.at(k).h}
              src={imgs.at(k).src || undefined}
              borderRadius={imgs.at(k).r}
              textureOptions={{ resizeMode: { type: imgs.at(k).fit || 'cover' } }}
              color={ink(imgs.at(k).color)}
            />
          )}
        </For>
      </view>
      <view
        alpha={ring() ? 1 : 0}
        x={ring() ? ring().x : 0}
        y={ring() ? ring().y : 0}
        width={ring() ? ring().w : 0}
        height={ring() ? ring().h : 0}
        borderRadius={ring() && ring().kind === 'facts' ? 10 : 12}
        color="#00000001"
        border={{ width: ring() && ring().kind === 'facts' ? 1 : 3, color: hex(t().focus) }}
      />
      <view>
        <For each={texts.keys()}>
          {(k) => (
            <text x={texts.at(k).x} y={texts.at(k).y} fontFamily={texts.at(k).font} fontSize={texts.at(k).size} lineHeight={texts.at(k).lh} color={ink(texts.at(k).color)}>
              {texts.at(k).t}
            </text>
          )}
        </For>
      </view>
      <view>
        <For each={cells.keys()}>
          {(k) => {
            const c = () => cells.at(k)
            const model = createMemo(() => classicCard(c().raw, c().idx, { s: cardSettings(), cardType: 'portrait', imageType: 'poster', plain: true, scale: c().scale || 1 }))
            return (
              <view x={c().x} y={c().y}>
                <ClassicCard card={model()} focused={isCard(c().id)} look={look()} />
              </view>
            )
          }}
        </For>
      </view>
    </view>
  )
}
