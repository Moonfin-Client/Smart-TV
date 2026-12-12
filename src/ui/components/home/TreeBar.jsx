import $L from '../../../services/i18n.js'
import { Index, Show, createEffect, createMemo, createSignal, on, onCleanup, untrack } from 'solid-js'
import NewReleaseLabel, { releaseText } from './NewReleaseLabel.jsx'
import RatingsRow from './RatingsRow.jsx'
import CarouselArrow from './CarouselArrow.jsx'
import { cssShift, displayFont, displaySpacing, fontFor, hasDisplayFace, themeSpacing, uiFont } from '../../text.js'
import { textWidth, wrapLines } from '../details/measure.js'
import { theme, navOnLeft, rgba } from '../../theme.js'
import { hex } from '../../color.js'
import { perfTier, tier } from '../../tier.js'
import * as settings from '../../../state/settings.js'
import { api } from '../../../services/jellyfinApi.js'
import { getApiForItem } from '../../../services/connectionPool.js'
import { isMdblistEnabled } from '../../../services/mdblistApi.js'
import { resolveOverlayColor } from '../../../theme/overlayColors.js'
import { focusNav } from '../../../app/focus.js'
import { pointerFocus } from '../../../app/pointer.js'
import { CARD_RADIUS, blocks, prune } from '../../../theme/screenLayout.js'
import { trailerHost } from './trailerHost.js'
import { createBarContext } from './barContext.js'
import { DOT_MOVE, OVERVIEW_SHADOW, TITLE_SHADOW, backdropOf, breakable, frostOf, isExternalItem, logoOf, loadReleases, metaParts, releaseOf, restartCarousel, stopCarousel } from './barKit.js'
import { acrossOf, barShare, placeBar } from './barTree.js'

// The media bar as the active theme's tree lays it out. It runs the Moonfin slideshow, with
// Moonfin's logo, release label, facts, ratings, overview, dots and arrows, and MakD's Info, Play and
// Favorite, each a block the tree places in the bar's share of the screen. Arrows the tree leaves out
// sit at the bar's edges. While a trailer plays, everything but the art and the arrows steps aside.
// Home gives it `tree` along with what every bar gets (bars.js).

// Moonfin Core's sizes, scaled by the 1.67 that takes its TV layout to this screen, and the Moonfin bar's own
const SIDEBAR_ROOM = 128
const ARROW_ROOM = 107
const ARROW = 70
const ARROW_GAP = 15
const LOGO_W = 406
const LOGO_H = 174
const OVERVIEW_W = 1436
const OVERVIEW_LH = 28
const OVERVIEW_H = OVERVIEW_LH * 3
const RELEASE_W = 650
const BUTTON_H = 80
const BUTTON_GAP = 20
const PILL_PAD = 30
const ICON = 40
const ICON_GAP = 10
const LABEL_SIZE = 23.4
const BAR = { w: 17, on: 27, h: 3.3, gap: 8 }
const EMPTY = {}
const COVER = { resizeMode: { type: 'cover' } }
const FADE = { alpha: { duration: 250, easing: 'ease' } }
const STEP_ASIDE = { alpha: { duration: 300, easing: 'ease' } }
const NOWHERE = { x: 0, y: 0, w: 0, h: 0, scale: 1, shown: false }

export default function TreeBar(props) {
  const { bar, relVer, holding, active } = createBarContext(props)
  const [cur, setCur] = createSignal(0)
  const [focused, setFocused] = createSignal(false)
  const [btn, setBtn] = createSignal(0)
  const [backdrop, setBackdrop] = createSignal('')
  const [pending, setPending] = createSignal('')
  const [shown, setShown] = createSignal(null)
  let pendingItem = null
  const [logoNat, setLogoNat] = createSignal({ src: '', w: 1, h: 1 })
  const [brokenLogo, setBrokenLogo] = createSignal('')
  const [ratingsBox, setRatingsBox] = createSignal({ w: 0, h: 0, empty: true })
  const [releaseH, setReleaseH] = createSignal(0)
  const [favorites, setFavorites] = createSignal({})
  let held = false

  // The tree as the theme wrote it, and its blocks by id
  const tree = () => props.tree
  const placed = createMemo(() => {
    const out = {}
    if (tree()) blocks(tree()).forEach((b) => (out[b.block] = b))
    return out
  })
  const optionOf = (id, key, fallback) => {
    const b = placed()[id]
    return (b && b.options && b.options[key]) || fallback
  }
  const across = (id) => acrossOf(placed()[id] || EMPTY)
  const textAlignOf = (id) => ['left', 'center', 'right'][across(id) + 1]

  const cfg = createMemo(() => {
    const s = settings.all()
    const t = theme()
    const saved = Number(s.mediaBarOverlayOpacity == null ? 50 : s.mediaBarOverlayOpacity)
    const opacity = (isFinite(saved) ? saved : 50) / 100
    const overlay = resolveOverlayColor(s.mediaBarOverlayColor)
    const glow = t.textGlow[0]
    return {
      left: navOnLeft(s),
      hideDesc: s.hideHomeMediaDescription === true,
      spacing: themeSpacing(),
      bold: uiFont('bold'),
      titleFont: hasDisplayFace() ? displayFont('bold') : null,
      titleInk: t.accentTitles ? t.accent : t.onBackground,
      titleSpacing: displaySpacing(),
      titleShadow: glow ? { color: glow.color, x: glow.x, y: glow.y, blur: glow.blur } : TITLE_SHADOW,
      text: t.accentTitles ? t.accentSecondary : t.os(0.9),
      sep: t.os(0.5),
      badgeBorder: { width: 1, color: hex(t.os(0.4)) },
      dot: t.os(0.5),
      dotOn: t.edgeGlow ? t.accent : t.onSurface,
      pill: t.scrim.slice(0, 7) + '8c',
      pillRadius: t.isPixel ? 0 : 17,
      mdb: isMdblistEnabled(s, 'mediaBar'),
      // Cards and the scrim take the Media Bar Overlay Color, a card at three quarters of its opacity
      scrim: rgba(overlay, opacity),
      card: rgba(overlay, opacity * 0.75),
      cardBorder: t.cardBorder,
      arrowInk: t.onButtonNormal,
      arrowRadius: Math.min(35, t.chipRadius),
      frost: perfTier() === 'high' && !tier.legacy,
    }
  })

  const count = () => (props.items || []).length
  const item = createMemo(() => (props.items || [])[cur()] || EMPTY)
  const barH = () => Math.round(barShare(tree()) * 1080)
  const peek = () => props.rowPeek || 0
  const external = () => isExternalItem(item())
  const buttons = () => (external() ? ['info'] : ['info', 'play', 'favorite'])
  const isFav = () => {
    const it = item()
    if (!it.Id) return false
    const saved = favorites()[it.Id]
    return saved !== undefined ? saved : Boolean(it.UserData && it.UserData.IsFavorite)
  }

  const logoSrc = createMemo(() => {
    const it = item()
    return it.Id && it.Id !== brokenLogo() ? logoOf(it) : ''
  })
  const logoShown = () => !!logoSrc() && logoNat().src === logoSrc()
  const titleText = () => (logoSrc() ? '' : item().Name || '')
  const titleLines = () => Math.min(2, Math.max(1, wrapLines(titleText(), 41, 'bold', LOGO_W, 2).length))
  const sdfTitle = () => fontFor(titleText(), 'bold').indexOf('-web') < 0
  const rel = createMemo(() => {
    relVer()
    return releaseOf(bar, item().Id)
  })
  const releaseW = createMemo(() => {
    const r = releaseText(rel())
    if (!r) return 0
    return 20 + Math.min(RELEASE_W, Math.max(textWidth(r.label, 23, 'bold', 2), r.detail ? textWidth(r.detail, 40, 'bold') : 0, r.quote ? textWidth(r.quote, 40, 'bold') : 0))
  })
  const metaH = () => (item().OfficialRating ? 37 : 33)
  const meta = createMemo(() => {
    const parts = metaParts(item())
    const sp = cfg().spacing
    const bullet = textWidth('•', 17, 'bold', sp)
    const h = metaH()
    let x = 0
    return parts.map((p, i) => {
      const size = p.badge ? 16 : 17
      const w = textWidth(p.text, size, 'bold', sp)
      const last = i === parts.length - 1
      const out = {
        text: p.text, font: fontFor(p.text, 'bold'), badge: !!p.badge, size, sep: last ? '' : '•', bx: x, bw: w + 16,
        x: p.badge ? x + 8 : x, y: (p.badge ? 2 : h / 2 - 16.5) + cssShift(size),
      }
      x += p.badge ? w + 16 : w
      out.sx = x + 9
      out.end = x
      if (!last) x += 18 + bullet
      return out
    })
  })
  const metaW = () => {
    const m = meta()
    return m.length ? m[m.length - 1].end : 0
  }
  const overview = createMemo(() => (cfg().hideDesc ? '' : String(item().Overview || '').trim()))
  // Measured once a slide instead of wrapped on every layout pass. Spaces collapse the way wrapping does
  // them and a line break always wraps. Reading cfg() measures again when a theme face lands.
  const overviewW = createMemo(() => {
    cfg()
    const text = overview()
    const flat = text.split(/\s+/).join(' ')
    const w = textWidth(text, 20, 'regular')
    return { w, line: text.indexOf('\n') >= 0 ? Infinity : flat === text ? w : textWidth(flat, 20, 'regular') }
  })
  const playLabel = $L('Play')
  const buttonList = createMemo(() => {
    let x = 0
    return buttons().map((id) => {
      const w = id === 'play' ? PILL_PAD * 2 + ICON + ICON_GAP + textWidth(playLabel, LABEL_SIZE, 'bold') : BUTTON_H
      const out = { id, x, w }
      x += w + BUTTON_GAP
      return out
    })
  })
  const buttonsW = () => buttonList().reduce((a, b) => Math.max(a, b.x + b.w), 0)
  const dotsSize = () => (optionOf('dots', 'style', 'dots') === 'bars' ? [count() * (BAR.w + BAR.gap) + BAR.on - BAR.w - BAR.gap, BAR.h] : [48 + (count() - 1) * 24, 32])

  // A block's size in the width it gets
  const measure = (id, W) => {
    if (id === 'logo') return [Math.min(LOGO_W, W), LOGO_H]
    if (id === 'release') return releaseW() ? [Math.min(W, releaseW()), releaseH() || 27.6 + 46] : [0, 0]
    if (id === 'info') return metaW() ? [Math.min(W, metaW()), metaH()] : [0, 0]
    if (id === 'ratings') return ratingsBox().empty ? [0, 0] : [Math.min(W, ratingsBox().w), ratingsBox().h]
    if (id === 'overview') {
      const room = Math.min(W, OVERVIEW_W)
      const o = overviewW()
      return [o.line > room ? room : Math.min(room, o.w), OVERVIEW_H]
    }
    if (id === 'buttons') return [Math.min(W, buttonsW()), BUTTON_H]
    if (id === 'dots') {
      // A long slideshow in a narrow spot shrinks its marks to fit
      const [w, h] = dotsSize()
      return w > W ? [W, (h * W) / w] : [w, h]
    }
    if (id === 'arrows') return optionOf('arrows', 'style', 'edges') === 'pair' ? [ARROW * 2 + ARROW_GAP, ARROW] : [W, ARROW]
    if (id === 'backdrop') return [W, (W * 9) / 16]
    return [0, 0]
  }

  const lay = createMemo(() => {
    const root = tree()
    if (!root) return { blocks: {}, cards: [], fills: {}, whole: true }
    const n = count()
    const it = item()
    const pair = optionOf('arrows', 'style', 'edges') === 'pair'
    // Arrows a tree leaves out still sit at the bar's edges
    const full = n > 1 && !placed().arrows ? { ...root, children: root.children.concat([{ block: 'arrows', path: `0.${root.children.length}`, flex: 1, align: '', options: {} }]) } : root
    const present = { backdrop: true }
    if (it.Id) {
      present.logo = true
      if (releaseW()) present.release = true
      if (metaW()) present.info = true
      if (!ratingsBox().empty) present.ratings = true
      if (overview()) present.overview = true
      present.buttons = true
    }
    if (n > 1) {
      present.dots = true
      present.arrows = true
    }
    const pruned = prune(full, present)
    const sidebar = cfg().left ? SIDEBAR_ROOM : 0
    const onBar = n > 1 && !pair && pruned.children.some((c) => c.block === 'arrows')
    const room = onBar ? ARROW_ROOM : 0
    const top = cfg().left ? 42 : 130
    const h = barH()
    const laid = placeBar(pruned, {
      width: 1920,
      height: h,
      insets: { left: sidebar + room, right: room, top, bottom: peek() },
      arrowSpan: { x: sidebar + 20, y: top, w: 1920 - sidebar - 40, h: h - top - peek() },
      pair,
      measure,
    })
    // The backdrop right under the top overlay, or none placed at all, is the art across the whole bar
    laid.whole = !placed().backdrop || pruned.children.some((c) => c.block === 'backdrop')
    laid.edgeArrows = onBar
    for (const id in laid.blocks) laid.blocks[id].shown = true
    return laid
  })
  const at = (id) => lay().blocks[id] || NOWHERE
  const backRect = createMemo(() => {
    const l = lay()
    if (l.whole) return { x: 0, y: 0, w: 1920, h: barH(), r: 0 }
    const b = l.fills.backdrop || l.blocks.backdrop
    return b ? { x: b.x, y: b.y, w: b.w, h: b.h, r: CARD_RADIUS } : { x: 0, y: 0, w: 0, h: 0, r: 0 }
  })
  const scrimKind = () => optionOf('backdrop', 'scrim', 'none')
  const scrimProps = () => {
    const r = backRect()
    const base = { x: r.x, y: r.y, width: r.w, height: r.h, borderRadius: r.r }
    const c = cfg().scrim
    const clear = c.slice(0, 7) + '00'
    if (scrimKind() === 'bottom') return { ...base, colorTop: clear, colorBottom: c }
    if (scrimKind() === 'start') return { ...base, colorLeft: c, colorRight: clear }
    return { ...base, color: c }
  }
  // Edge arrows sit at either side of their space, level with its middle. A pair sits side by side.
  const arrowList = createMemo(() => {
    const l = lay()
    if (count() < 2) return []
    const fill = l.fills.arrows
    const b = l.blocks.arrows
    if (b && optionOf('arrows', 'style', 'edges') === 'pair') {
      return [{ x: b.x, y: b.y, icon: 'chevron_left' }, { x: b.x + (ARROW + ARROW_GAP) * b.scale, y: b.y, icon: 'chevron_right' }]
    }
    const span = fill || b
    if (!span) return []
    const y = Math.round(span.y + span.h / 2 - ARROW / 2)
    const list = [{ x: span.x + span.w - ARROW, y, icon: 'chevron_right' }]
    // Beside a sidebar Left goes to it, so the bar's own left arrow is left out, as on the Moonfin bar
    if (!(l.edgeArrows && cfg().left)) list.unshift({ x: span.x, y, icon: 'chevron_left' })
    return list
  })
  const dotList = createMemo(() => {
    const out = []
    const bars = optionOf('dots', 'style', 'dots') === 'bars'
    let x = bars ? 0 : 17
    for (let i = 0; i < count(); i++) {
      const on = i === cur()
      if (bars) {
        out.push({ x, y: 0, w: on ? BAR.on : BAR.w, h: BAR.h, r: 2, color: on ? theme().onSurface : rgba(theme().onSurface, 0.3) })
        x += (on ? BAR.on : BAR.w) + BAR.gap
      } else {
        out.push({ x, y: on ? 9 : 10, w: on ? 14 : 12, h: on ? 14 : 12, r: 7, color: on ? cfg().dotOn : cfg().dot })
        x += (on ? 14 : 12) + 12
      }
    }
    return out
  })
  const dotsScale = () => {
    const b = lay().blocks.dots
    return b ? (b.w / dotsSize()[0]) * b.scale : 1
  }
  const frost = () => (cfg().frost && !active() ? frostOf(shown()) : '')

  const slideChanged = () => {
    const it = (props.items || [])[untrack(cur)]
    if (!it) return
    const src = backdropOf(it, { maxWidth: 1920, quality: 85 })
    pendingItem = it
    if (src === untrack(backdrop)) {
      setPending('')
      setShown(it)
    } else setPending(src)
    if (props.onBarSlide) props.onBarSlide(it)
    trailer.sync()
  }
  const pendingLoaded = () => {
    if (!pending()) return
    setBackdrop(pending())
    setShown(pendingItem)
  }
  const step = (delta) => {
    if (count() < 2) return
    setCur((cur() + delta + count()) % count())
    if (isExternalItem((props.items || [])[cur()])) setBtn(0)
    slideChanged()
  }
  const restart = () => restartCarousel(bar, () => step(1))
  const go = (delta) => {
    if (count() < 2) return
    step(delta)
    restart()
  }
  // A trailer fills the whole bar, so a tree that draws the art smaller than the bar has none.
  const trailer = trailerHost(bar, { current: () => (lay().whole ? (props.items || [])[cur()] : null), hidesChrome: true, onEnded: () => go(1) })

  createEffect(
    on(
      () => props.items,
      () => {
        setCur(0)
        if (isExternalItem((props.items || [])[0])) setBtn(0)
        setBrokenLogo('')
        loadReleases(bar)
        slideChanged()
        if (bar._focused) restart()
      },
    ),
  )
  createEffect(on(holding, restart, { defer: true }))
  onCleanup(() => {
    stopCarousel(bar)
    trailer.destroy()
  })

  const toggleFavorite = () => {
    const it = item()
    if (!it.Id) return
    const id = it.Id
    const next = !isFav()
    setFavorites({ ...favorites(), [id]: next })
    ;(getApiForItem(it) || api).setFavorite(id, next).catch(() => setFavorites({ ...favorites(), [id]: !next }))
  }
  const hasButtons = () => Boolean(lay().blocks.buttons)
  const ringOn = (i) => focused() && hasButtons() && btn() === i

  // A click on a button picks it, and the Enter that follows the click presses it.
  // Focus that comes to the bar with the click lands on that button rather than on Info.
  let landOn = 0
  const clickBtn = (i) => {
    if (!bar._focused) landOn = i
    setBtn(i)
    pointerFocus(bar.root)
    return true
  }
  const onFocusChanged = (has) => {
    bar._focused = has
    setFocused(has)
    if (has) {
      setBtn(landOn)
      landOn = 0
      restart()
    } else stopCarousel(bar)
    trailer.focus(has)
  }
  // With buttons, Left and Right walk them and turn the slide past either end, as MakD's do
  const sideways = (d) => {
    if (hasButtons()) {
      if (active()) {
        trailer.dismiss()
        return true
      }
      const next = btn() + d
      if (next >= 0 && next < buttons().length) {
        setBtn(next)
        restart()
        return true
      }
    }
    if (d < 0 && cfg().left) focusNav()
    else go(d)
    return true
  }

  const blockAlpha = () => (active() ? 0 : 1)

  return (
    <view
      ref={(n) => {
        bar.root = n
        n.trailer = trailer
        if (props.ref) props.ref(n)
      }}
      width={1920}
      height={1080}
      alpha={props.alpha === undefined ? 1 : props.alpha}
      // A click on the bar presses its focused button, and the arrows and dots page it (app/pointer.js).
      // A click below the bar, between a peeking row's cards, isn't the bar's.
      pointerItems={() => [{ x: 0, y: 0, w: 1920, h: barH() }]}
      onPointerItemClick={() => {
        pointerFocus(bar.root)
        return true
      }}
      onFocusChanged={onFocusChanged}
      onLeft={() => sideways(-1)}
      onRight={() => sideways(1)}
      onEnter={(e) => {
        if ((e && e.repeat) || held) return true
        held = true
        const it = item()
        if (!it.Id) return true
        const id = hasButtons() ? buttons()[btn()] : 'info'
        if (id === 'favorite') {
          toggleFavorite()
          return true
        }
        trailer.stop()
        if (id === 'play' && props.onBarPlay) props.onBarPlay(it)
        else if (props.onBarInfo) props.onBarInfo(it)
        return true
      }}
      onEnterRelease={() => {
        held = false
      }}
    >
      <view width={1} height={1} alpha={0.001} src={pending()} onEvent={{ loaded: pendingLoaded, failed: pendingLoaded }} />
      {/* The bar doesn't grow, so a tree too tall for it is cut off here rather than drawn over Home's rows */}
      <view width={1920} height={barH()} clipping>
        <view transition={FADE} alpha={active() ? 0 : 1}>
          <view x={backRect().x} y={backRect().y} width={backRect().w} height={backRect().h} borderRadius={backRect().r} src={backdrop() || undefined} textureOptions={COVER} />
          <view {...scrimProps()} alpha={placed().backdrop && scrimKind() !== 'none' ? 1 : 0} />
        </view>

        <view transition={STEP_ASIDE} alpha={blockAlpha()}>
          <Index each={lay().cards}>
            {(c) => (
              <view
                x={c().x}
                y={c().y}
                width={c().w}
                height={c().h}
                borderRadius={CARD_RADIUS * c().scale}
                color={cfg().card}
                border={cfg().cardBorder && cfg().cardBorder.w ? { width: cfg().cardBorder.w, color: hex(cfg().cardBorder.color) } : undefined}
              />
            )}
          </Index>
        </view>

        <view>
          <Index each={arrowList()}>
            {(a) => (
              <CarouselArrow
                ax={a().x}
                ay={a().y}
                icon={a().icon}
                frost={frost()}
                ink={cfg().arrowInk}
                radius={cfg().arrowRadius}
                onPointerClick={() => {
                  pointerFocus(bar.root)
                  go(a().icon === 'chevron_left' ? -1 : 1)
                }}
              />
            )}
          </Index>
        </view>

        <view transition={STEP_ASIDE} alpha={blockAlpha()}>
          {/* The logo shrinks to fit its box and never grows, and the title stands in without one */}
          <view x={at('logo').x} y={at('logo').y} scale={at('logo').scale} pivot={0} alpha={at('logo').shown ? 1 : 0}>
            <view
              x={((at('logo').w / at('logo').scale - logoNat().w) * (across('logo') + 1)) / 2}
              y={(LOGO_H - logoNat().h) / 2}
              width={logoNat().w}
              height={logoNat().h}
              src={logoSrc() || undefined}
              alpha={logoShown() ? 1 : 0.001}
              onEvent={{
                loaded: (_, e) => {
                  const d = e && e.dimensions
                  if (!d || !d.w || !d.h) return
                  const k = Math.min(1, LOGO_W / d.w, LOGO_H / d.h)
                  setLogoNat({ src: untrack(logoSrc), w: d.w * k, h: d.h * k })
                },
                failed: () => setBrokenLogo(untrack(item).Id),
              }}
            />
            <text
              y={(LOGO_H - titleLines() * 43.05) / 2 + cssShift(41)}
              fontFamily={(sdfTitle() && cfg().titleFont) || fontFor(titleText(), 'bold')}
              fontSize={41}
              lineHeight={43.05}
              letterSpacing={cfg().titleSpacing}
              maxWidth={Math.max(1, at('logo').w / at('logo').scale)}
              maxLines={2}
              textAlign={textAlignOf('logo')}
              color={cfg().titleInk}
              textShadow={cfg().titleShadow}
            >
              {breakable(titleText())}
            </text>
          </view>

          <view x={at('release').x} y={at('release').y} scale={at('release').scale} pivot={0} alpha={at('release').shown ? 1 : 0}>
            <NewReleaseLabel
              x={0}
              y={0}
              kind={rel().kind}
              season={rel().season}
              episode={rel().episode}
              first={rel().first}
              count={rel().count}
              unstarted={rel().unstarted}
              tagline={rel().tagline}
              onSize={setReleaseH}
            />
          </view>

          <view x={at('info').x} y={at('info').y} scale={at('info').scale} pivot={0} alpha={at('info').shown ? 1 : 0}>
            <Index each={meta()}>
              {(m) => (
                <view>
                  <view x={m().bx} width={m().bw} height={37} borderRadius={4} color="#00000000" border={cfg().badgeBorder} alpha={m().badge ? 1 : 0} />
                  <text x={m().x} y={m().y} fontFamily={m().font} fontSize={m().size} lineHeight={33} letterSpacing={cfg().spacing} color={cfg().text}>
                    {m().text}
                  </text>
                  <text x={m().sx} y={metaH() / 2 - 16.5 + cssShift(17)} fontFamily={cfg().bold} fontSize={17} lineHeight={33} letterSpacing={cfg().spacing} color={cfg().sep}>
                    {m().sep}
                  </text>
                </view>
              )}
            </Index>
          </view>

          <view x={at('ratings').x} y={at('ratings').y} scale={at('ratings').scale} pivot={0} alpha={at('ratings').shown ? 1 : 0}>
            <Show when={item().Id && placed().ratings}>
              <RatingsRow
                item={item()}
                compact
                surface="mediaBar"
                pluginEnabled={cfg().mdb}
                maxW={Math.min(OVERVIEW_W, 1920 - 2 * ARROW_ROOM)}
                onLayout={(box) => setRatingsBox(box && !box.empty ? { w: box.w, h: box.h, empty: false } : { w: 0, h: 0, empty: true })}
              />
            </Show>
          </view>

          <view x={at('overview').x} y={at('overview').y} scale={at('overview').scale} pivot={0} alpha={at('overview').shown ? 1 : 0}>
            <text
              y={cssShift(20)}
              fontFamily={fontFor(overview())}
              fontSize={20}
              lineHeight={OVERVIEW_LH}
              letterSpacing={cfg().spacing}
              maxWidth={Math.max(1, at('overview').w / at('overview').scale)}
              maxLines={3}
              textAlign={textAlignOf('overview')}
              color={cfg().text}
              textShadow={OVERVIEW_SHADOW}
            >
              {breakable(overview())}
            </text>
          </view>

          <view x={at('buttons').x} y={at('buttons').y} scale={at('buttons').scale} pivot={0} alpha={at('buttons').shown ? 1 : 0}>
            <Index each={buttonList()}>
              {(b, i) => (
                <view
                  x={b().x}
                  width={b().w}
                  height={BUTTON_H}
                  borderRadius={b().id === 'play' ? 20 : BUTTON_H / 2}
                  color={ringOn(i) ? theme().buttonFocused : theme().buttonNormal}
                  border={ringOn(i) ? { width: 4, color: hex(theme().focus) } : undefined}
                  onPointerClick={() => clickBtn(i)}
                >
                  <view
                    x={b().id === 'play' ? PILL_PAD : (BUTTON_H - ICON) / 2}
                    y={(BUTTON_H - ICON) / 2}
                    width={ICON}
                    height={ICON}
                    src={b().id === 'info' ? 'icons/infoOutline.webp' : b().id === 'play' ? 'icons/play_arrow.webp' : isFav() ? 'icons/favorite.webp' : 'icons/favorite_border.webp'}
                    color={ringOn(i) ? theme().onButtonFocused : theme().onButtonNormal}
                  />
                  <text
                    x={PILL_PAD + ICON + ICON_GAP}
                    y={(BUTTON_H - LABEL_SIZE * 1.2) / 2 + cssShift(LABEL_SIZE)}
                    fontFamily={cfg().bold}
                    fontSize={LABEL_SIZE}
                    lineHeight={LABEL_SIZE * 1.2}
                    letterSpacing={cfg().spacing}
                    color={ringOn(i) ? theme().onButtonFocused : theme().onButtonNormal}
                    alpha={b().id === 'play' ? 1 : 0}
                  >
                    {playLabel}
                  </text>
                </view>
              )}
            </Index>
          </view>

          <view x={at('dots').x} y={at('dots').y} scale={dotsScale()} pivot={0} alpha={at('dots').shown ? 1 : 0}>
            <view
              width={dotsSize()[0]}
              height={dotsSize()[1]}
              borderRadius={cfg().pillRadius}
              color={cfg().pill}
              alpha={optionOf('dots', 'style', 'dots') === 'bars' ? 0 : 1}
            />
            <Index each={dotList()}>
              {(d, i) => (
                <view
                  onPointerClick={() => {
                    pointerFocus(bar.root)
                    if (i !== cur()) go(i - cur())
                  }}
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
        </view>
      </view>
    </view>
  )
}
