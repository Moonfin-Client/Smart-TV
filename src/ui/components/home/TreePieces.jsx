import $L from '../../../services/i18n.js'
import { Index, Show, createMemo, createSignal } from 'solid-js'
import RatingsRow from './RatingsRow.jsx'
import { MoonfinMeta } from './MoonfinPieces.jsx'
import { cssShift, fontFor, themeSpacing, uiFont } from '../../text.js'
import { textWidth } from '../details/measure.js'
import { theme, navOnLeft, rgba } from '../../theme.js'
import { hex } from '../../color.js'
import { useTried } from '../previews/tried.js'
import { api } from '../../../services/jellyfinApi.js'
import { getApiForItem } from '../../../services/connectionPool.js'
import { resolveOverlayColor } from '../../../theme/overlayColors.js'
import { focusNav } from '../../../app/focus.js'
import { pointerFocus } from '../../../app/pointer.js'
import { isMdblistEnabled } from '../../../services/mdblistApi.js'
import { CARD_RADIUS, blocks } from '../../../theme/screenLayout.js'
import { DOT_MOVE, OVERVIEW_SHADOW, artOf, backdropOf, breakable, glowOf, isExternalItem, metaParts } from './barKit.js'
import { barShare } from './barTree.js'
import { OVERVIEW_H } from './moonfinLayout.js'
import { overlayOpacity } from './featured.js'

// Pieces of a theme's tree bar (TreeBar.jsx) that the look bars draw too, where their own bar has none:
// the cards, the facts line, the ratings, the overview, the slide marks, and Info, Play and Favorite in
// the theme's button colors with the keys that walk them.
// With buttons, Left and Right move across them first and then on to the next or the previous slide,
// as MakD's do, and OK presses the one focused. Without them the slideshow's own keys hold.

const BUTTON_H = 80
const BUTTON_GAP = 20
const PILL_PAD = 30
const ICON = 40
const ICON_GAP = 10
const LABEL_SIZE = 23.4
export const OVERVIEW_W = 1436
export const OVERVIEW_LH = 28
const NOWHERE = { x: 0, y: 0, w: 1 }
const BAR = { w: 17, on: 27, h: 3.3, gap: 8 }

// What a look bar reads from Home's `tree`: the tree when its look is `look`, its blocks by id, and its
// own height, or 0 when it takes the whole screen. has(id) says whether the bar draws one of its own
// pieces, which a tree can leave out, and own(id) whether the tree places a piece. slideArt(it, opts)
// is the slide's backdrop, or the art the tree's backdrop asks for.
export const createLookTree = (props, look) => {
  const tree = () => (props.tree && props.tree.look === look ? props.tree : null)
  const placed = createMemo(() => {
    const out = {}
    if (tree()) blocks(tree()).forEach((b) => (out[b.block] = b))
    return out
  })
  const own = (id) => Boolean(placed()[id])
  return {
    tree,
    placed,
    own,
    // The kind of slide marks the tree asks for when it isn't the look's own, or null
    otherMarks: (lookOwn) => {
      const b = placed().dots
      const style = b && b.options && b.options.style
      return style && style !== lookOwn ? style : null
    },
    has: (id) => !tree() || own(id),
    height: () => (barShare(tree()) < 1 ? Math.round(barShare(tree()) * 1080) : 0),
    slideArt: (it, opts) => {
      const b = placed().backdrop
      return tree() ? artOf(it, opts, b && b.options && b.options.image) : backdropOf(it, opts)
    },
  }
}

// `slides` is the bar's slideshow (slideshow.js), item() the slide showing and has() whether the
// tree placed the buttons
export const createTreeButtons = (bar, props, slides, item, has) => {
  const [btn, setBtn] = createSignal(0)
  const [favorites, setFavorites] = createSignal({})
  let held = false
  // A click on a button picks it, and the Enter that follows the click presses it.
  // Focus that comes to the bar with the click lands on that button rather than on Info.
  let landOn = 0
  const ids = () => (isExternalItem(item()) ? ['info'] : ['info', 'play', 'favorite'])
  const isFav = () => {
    const it = item()
    if (!it.Id) return false
    const saved = favorites()[it.Id]
    return saved !== undefined ? saved : Boolean(it.UserData && it.UserData.IsFavorite)
  }
  const playLabel = $L('Play')
  const list = createMemo(() => {
    let x = 0
    return ids().map((id) => {
      const w = id === 'play' ? PILL_PAD * 2 + ICON + ICON_GAP + textWidth(playLabel, LABEL_SIZE, 'bold') : BUTTON_H
      const out = { id, x, w }
      x += w + BUTTON_GAP
      return out
    })
  })
  const toggleFavorite = () => {
    const it = item()
    if (!it.Id) return
    const id = it.Id
    const next = !isFav()
    setFavorites({ ...favorites(), [id]: next })
    const client = getApiForItem(it) || api
    client.setFavorite(id, next).catch(() => setFavorites({ ...favorites(), [id]: !next }))
  }
  const sideways = (d) => {
    if (!has() && d < 0) return slides.onLeft()
    if (!has()) {
      slides.go(1)
      return true
    }
    if (bar.trailerActive) {
      slides.trailer.dismiss()
      return true
    }
    const next = btn() + d
    if (next >= 0 && next < ids().length) {
      setBtn(next)
      slides.restart()
    } else if (d < 0 && navOnLeft()) focusNav()
    else slides.go(d, true)
    return true
  }
  return {
    list,
    playLabel,
    isFav,
    size: (W) => [Math.min(W, list().reduce((a, b) => Math.max(a, b.x + b.w), 0)), BUTTON_H],
    ringOn: (i) => slides.focused() && has() && btn() === i,
    click: (i) => {
      if (!bar._focused) landOn = i
      setBtn(i)
      pointerFocus(bar.root)
      return true
    },
    // The bar calls focus(on) as it gains or loses focus, and slide(it) on each new slide. A list title
    // has only Info, so focus goes back to it.
    focus: (on) => {
      if (!on) return
      setBtn(landOn)
      landOn = 0
    },
    slide: (it) => it && isExternalItem(it) && setBtn(0),
    left: () => sideways(-1),
    right: () => sideways(1),
    enter: (e) => {
      if (!has()) return slides.onEnter(e)
      if ((e && e.repeat) || held) return true
      held = true
      const it = item()
      if (!it.Id) return true
      const id = ids()[btn()]
      if (id === 'favorite') {
        toggleFavorite()
        return true
      }
      if (slides.trailer) slides.trailer.stop()
      if (id === 'play' && props.onBarPlay) props.onBarPlay(it)
      else if (props.onBarInfo) props.onBarInfo(it)
      return true
    },
    enterRelease: () => {
      held = false
      return slides.onEnterRelease()
    },
  }
}

// The buttons `b` (createTreeButtons) at x, y, scaled from their top left corner
export function TreeButtons(props) {
  const ink = (i) => (props.b.ringOn(i) ? theme().onButtonFocused : theme().onButtonNormal)
  return (
    <view x={props.x} y={props.y} scale={props.scale} pivot={0} alpha={props.alpha}>
      <Index each={props.b.list()}>
        {(b, i) => (
          <view
            x={b().x}
            width={b().w}
            height={BUTTON_H}
            borderRadius={b().id === 'play' ? 20 : BUTTON_H / 2}
            color={props.b.ringOn(i) ? theme().buttonFocused : theme().buttonNormal}
            border={props.b.ringOn(i) ? { width: 4, color: hex(theme().focus) } : undefined}
            onPointerClick={() => props.b.click(i)}
          >
            <view
              x={b().id === 'play' ? PILL_PAD : (BUTTON_H - ICON) / 2}
              y={(BUTTON_H - ICON) / 2}
              width={ICON}
              height={ICON}
              src={b().id === 'info' ? 'icons/infoOutline.webp' : b().id === 'play' ? 'icons/play_arrow.webp' : props.b.isFav() ? 'icons/favorite.webp' : 'icons/favorite_border.webp'}
              color={ink(i)}
            />
            <text
              x={PILL_PAD + ICON + ICON_GAP}
              y={(BUTTON_H - LABEL_SIZE * 1.2) / 2 + cssShift(LABEL_SIZE)}
              fontFamily={uiFont('bold')}
              fontSize={LABEL_SIZE}
              lineHeight={LABEL_SIZE * 1.2}
              letterSpacing={themeSpacing()}
              color={ink(i)}
              alpha={b().id === 'play' ? 1 : 0}
            >
              {props.b.playLabel}
            </text>
          </view>
        )}
      </Index>
    </view>
  )
}

// The tree's cards in the Media Bar Overlay Color at three quarters of its opacity, with the theme's
// card border
export function TreeCards(props) {
  const tried = useTried()
  const cfg = createMemo(() => {
    const s = tried.all()
    const t = theme()
    const opacity = overlayOpacity(s.mediaBarOverlayOpacity)
    const b = t.cardBorder
    return { color: rgba(resolveOverlayColor(s.mediaBarOverlayColor), opacity * 0.75), border: b && b.w ? { width: b.w, color: hex(b.color) } : undefined }
  })
  return (
    <Index each={props.cards}>
      {(c) => <view x={c().x} y={c().y} width={c().w} height={c().h} borderRadius={CARD_RADIUS * c().scale} color={cfg().color} border={cfg().border} />}
    </Index>
  )
}

// The facts line, the ratings and the overview of item(), for a look bar without its own, where the
// tree places them (has(id)). size(id, W) is a piece's [w, h] in the width it gets, or null when the
// slide has none of it.
export const createTreeExtras = (item, has) => {
  const tried = useTried()
  const [infoW, setInfoW] = createSignal(0)
  const [ratings, setRatings] = createSignal({ w: 0, h: 0 })
  const overview = createMemo(() => (has('overview') && tried.all().hideHomeMediaDescription !== true ? String(item().Overview || '').trim() : ''))
  const hasFacts = createMemo(() => has('info') && !!item().Id && metaParts(item()).length > 0)
  const sizes = {
    info: () => (hasFacts() ? [infoW(), item().OfficialRating ? 37 : 33] : null),
    ratings: () => (has('ratings') && ratings().h ? [ratings().w, ratings().h] : null),
    overview: () => (overview() ? [OVERVIEW_W, OVERVIEW_H] : null),
  }
  return {
    has,
    item,
    overview,
    setInfoW,
    setRatings,
    size: (id, W) => {
      const s = sizes[id] && sizes[id]()
      return s ? [Math.min(W, s[0]), s[1]] : null
    },
  }
}

// The extras `e` (createTreeExtras), each at its rect from at(id), or hidden where that has none. The
// ratings wrap in `width`.
export function TreeExtras(props) {
  const tried = useTried()
  const e = props.e
  const cfg = createMemo(() => {
    const s = tried.all()
    const t = theme()
    return { text: t.accentTitles ? t.accentSecondary : t.os(0.9), spacing: themeSpacing(), mdb: isMdblistEnabled(s, 'mediaBar') }
  })
  const spot = (id) => props.at(id) || NOWHERE
  return (
    <view>
      <view x={spot('info').x} y={spot('info').y} alpha={props.at('info') ? 1 : 0}>
        <Show when={e.has('info') && e.item().Id}>
          <MoonfinMeta x={0} y={0} item={e.item()} items={props.items} onWidth={e.setInfoW} />
        </Show>
      </view>
      <view x={spot('ratings').x} y={spot('ratings').y} alpha={props.at('ratings') ? 1 : 0}>
        <Show when={e.has('ratings') && e.item().Id}>
          <RatingsRow
            item={e.item()}
            compact
            surface="mediaBar"
            pluginEnabled={cfg().mdb}
            maxW={props.width}
            onLayout={(box) => e.setRatings(box && !box.empty ? { w: box.w, h: box.h } : { w: 0, h: 0 })}
          />
        </Show>
      </view>
      <text
        x={spot('overview').x}
        y={spot('overview').y + cssShift(20)}
        fontFamily={fontFor(e.overview())}
        fontSize={20}
        lineHeight={OVERVIEW_LH}
        letterSpacing={cfg().spacing}
        maxWidth={Math.max(1, spot('overview').w)}
        maxLines={3}
        color={cfg().text}
        textShadow={OVERVIEW_SHADOW}
        alpha={props.at('overview') ? 1 : 0}
      >
        {breakable(e.overview())}
      </text>
    </view>
  )
}

// The tree's slide marks: Moonfin's dots on their pill, or one bar per slide with the current one longer.
// The look bars draw these in place of their own when the tree asks for the other kind.
export const treeDotsSize = (bars, count) =>
  bars ? [count * (BAR.w + BAR.gap) + BAR.on - BAR.w - BAR.gap, BAR.h] : [48 + (count - 1) * 24, 32]

export function TreeDots(props) {
  const look = createMemo(() => {
    const t = theme()
    return {
      dot: t.os(0.5),
      dotOn: t.edgeGlow ? t.accent : t.onSurface,
      bar: rgba(t.onSurface, 0.3),
      barOn: t.onSurface,
      glow: t.edgeGlow ? glowOf({ color: t.accentA(0.5), x: 0, y: 0, blur: 6, spread: 0 }).shadow : null,
      pill: t.scrim.slice(0, 7) + '8c',
      pillRadius: t.isPixel ? 0 : 17,
    }
  })
  const list = createMemo(() => {
    const c = look()
    const bars = props.bars
    const n = props.count
    const cur = props.cur
    const out = []
    let x = bars ? 0 : 17
    for (let i = 0; i < n; i++) {
      const on = i === cur
      if (bars) {
        out.push({ x, y: 0, w: on ? BAR.on : BAR.w, h: BAR.h, r: 2, color: on ? c.barOn : c.bar })
        x += (on ? BAR.on : BAR.w) + BAR.gap
      } else {
        out.push({ x, y: on ? 9 : 10, w: on ? 14 : 12, h: on ? 14 : 12, r: 7, color: on ? c.dotOn : c.dot })
        x += (on ? 14 : 12) + 12
      }
    }
    return out
  })
  const size = () => treeDotsSize(props.bars, props.count)
  return (
    <view x={props.x} y={props.y} scale={props.scale} pivot={0} alpha={props.alpha}>
      <Show when={!props.bars}>
        <view width={size()[0]} height={size()[1]} borderRadius={look().pillRadius} color={look().pill} />
      </Show>
      {/* A theme's edge glow under the active dot, as on the Moonfin bar */}
      <Show when={props.glow && look().glow && !props.bars}>
        <view x={17 + props.cur * 24} y={9} width={14} height={14} borderRadius={7} color="#00000000" shadow={look().glow} />
      </Show>
      <Index each={list()}>
        {(d, i) => (
          <view
            onPointerClick={props.onPick && (() => props.onPick(i))}
            transition={DOT_MOVE}
            x={d().x}
            y={d().y}
            width={d().w}
            height={d().h}
            borderRadius={d().r}
            color={d().color}
          />
        )}
      </Index>
    </view>
  )
}
