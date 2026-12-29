import { Index, Show, createMemo, createSignal, untrack } from 'solid-js'
import NewReleaseLabel, { releaseText } from './NewReleaseLabel.jsx'
import RatingsRow from './RatingsRow.jsx'
import CarouselArrow from './CarouselArrow.jsx'
import { OVERVIEW_LH, OVERVIEW_W, TreeButtons, TreeCards, TreeDots, createTreeButtons, treeDotsSize } from './TreePieces.jsx'
import { MoonfinBox, MoonfinMeta, SHIFT as MOONFIN_SHIFT, metaRow } from './MoonfinPieces.jsx'
import { overlayOpacity } from './featured.js'
import { cssShift, displayFont, displaySpacing, fontFor, hasDisplayFace, themeSpacing, uiFont } from '../../text.js'
import { textWidth, wrapLines } from '../details/measure.js'
import { theme, navOnLeft, rgba } from '../../theme.js'
import { hex } from '../../color.js'
import { perfTier, tier } from '../../tier.js'
import { useTried } from '../previews/tried.js'
import { useRunOut } from '../previews/Scenery.jsx'
import { isMdblistEnabled } from '../../../services/mdblistApi.js'
import { resolveOverlayColor } from '../../../theme/overlayColors.js'
import { pointerFocus } from '../../../app/pointer.js'
import { CARD_RADIUS, blocks, coverAt, prune } from '../../../theme/screenLayout.js'
import { createBarContext } from './barContext.js'
import { createSlideshow } from './slideshow.js'
import { OVERVIEW_SHADOW, TITLE_SHADOW, artOf, breakable, frostOf, logoOf, metaParts, releaseOf } from './barKit.js'
import { acrossOf, barShare, placeBar } from './barTree.js'
import { lookOf } from './barLooks.js'
import { BOX_INSET, FACTS_GAP, LOGO_DESCENT, LOGO_H, LOGO_W, OVERVIEW_H, arrowSpots, boxSide } from './moonfinLayout.js'

// The media bar as the active theme's tree lays it out. It runs the Moonfin slideshow, with
// Moonfin's logo, release label, facts, ratings, overview, dots and arrows, and MakD's Info, Play and
// Favorite, each a block the tree places in the bar's share of the screen. Arrows the tree leaves out
// sit at the bar's edges. While a trailer plays, everything but the art and the arrows steps aside.
// Home gives it `tree` along with what every bar gets (bars.js).
// A tree with the moonfin look draws each piece as the Moonfin bar does, in its places and spacing
// (barLooks.js), with its info box for a card. The other looks are drawn by their own bars.

// Moonfin Core's sizes, scaled by the 1.67 that takes its TV layout to this screen, and the Moonfin bar's own
const SIDEBAR_ROOM = 128
const ARROW_ROOM = 107
const ARROW = 70
const ARROW_GAP = 15
const RELEASE_W = 650
const EMPTY = {}
const FADE = { alpha: { duration: 250, easing: 'ease' } }
const STEP_ASIDE = { alpha: { duration: 300, easing: 'ease' } }
const NOWHERE = { x: 0, y: 0, w: 0, h: 0, scale: 1, shown: false }

export default function TreeBar(props) {
  const tried = useTried()
  const { bar, relVer, active } = createBarContext(props)
  let buttons
  const slides = createSlideshow(bar, props, {
    // A trailer fills the whole bar, so a tree that draws the art smaller than the bar has none.
    trailer: { hidesChrome: true, current: () => (lay().whole ? slides.current() : null) },
    fresh: () => setBrokenLogo(''),
    moved: (it) => slideChanged(it),
    focus: (has) => buttons.focus(has),
  })
  const { cur, count, focused, go } = slides
  const [backdrop, setBackdrop] = createSignal('')
  const [pending, setPending] = createSignal('')
  const [shown, setShown] = createSignal(null)
  let pendingItem = null
  const [logoNat, setLogoNat] = createSignal({ src: '', w: 1, h: 1 })
  const [brokenLogo, setBrokenLogo] = createSignal('')
  const [ratingsBox, setRatingsBox] = createSignal({ w: 0, h: 0, empty: true })
  const [releaseH, setReleaseH] = createSignal(0)
  const [titleH, setTitleH] = createSignal(43)
  const [factsW, setFactsW] = createSignal(0)

  // The tree as the theme wrote it, and its blocks by id
  const tree = () => props.tree
  const moonfin = () => Boolean(tree() && tree().look === 'moonfin')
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
    const s = tried.all()
    const t = theme()
    const opacity = overlayOpacity(s.mediaBarOverlayOpacity)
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
      mdb: isMdblistEnabled(s, 'mediaBar'),
      scrim: rgba(overlay, opacity),
      edge: (t.cardBorder && t.cardBorder.w) || 0,
      arrowInk: t.onButtonNormal,
      arrowRadius: Math.min(35, t.chipRadius),
      frost: perfTier() === 'high' && !tier.legacy,
    }
  })

  const item = createMemo(() => (props.items || [])[cur()] || EMPTY)
  const barH = () => Math.round(barShare(tree()) * 1080)
  const peek = () => props.rowPeek || 0
  const hasButtons = () => Boolean(lay().blocks.buttons)
  buttons = createTreeButtons(bar, props, slides, item, hasButtons)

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
  // The moonfin look draws its facts with MoonfinMeta, so nothing here is measured for it
  const meta = createMemo(() => {
    if (moonfin()) return { items: [], w: 0 }
    const sp = cfg().spacing
    return metaRow(metaParts(item()), (text, size) => textWidth(text, size, 'bold', sp), textWidth('•', 17, 'bold', sp), metaH())
  })
  const metaW = () => meta().w
  const overview = createMemo(() => (cfg().hideDesc ? '' : String(item().Overview || '').trim()))
  // Measured once a slide instead of wrapped on every layout pass. Spaces collapse the way wrapping does
  // them and a line break always wraps. Reading cfg() measures again when a theme face lands.
  const overviewW = createMemo(() => {
    cfg()
    const text = moonfin() ? '' : overview()
    const flat = text.split(/\s+/).join(' ')
    const w = textWidth(text, 20, 'regular')
    return { w, line: text.indexOf('\n') >= 0 ? Infinity : flat === text ? w : textWidth(flat, 20, 'regular') }
  })
  const dotsSize = () => treeDotsSize(optionOf('dots', 'style', 'dots') === 'bars', count())

  // Under the moonfin look the logo keeps its own size, the facts the room under them and the overview
  // the whole width of the box, as the Moonfin bar's do
  const boxMeasure = (id, W) => {
    if (id === 'logo') return logoSrc() ? [logoNat().w, logoNat().h + LOGO_DESCENT] : [LOGO_W, titleH()]
    if (id === 'info') return [Math.min(W, factsW()), metaH() + FACTS_GAP]
    if (id === 'overview') return [W, OVERVIEW_H]
    return measure(id, W)
  }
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
    if (id === 'buttons') return buttons.size(W)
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
      // The Moonfin box holds the facts line, even an empty one
      if (metaW() || moonfin()) present.info = true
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
    const look = moonfin() ? lookOf('moonfin', { left: cfg().left, peek: peek(), barH: h, edge: cfg().edge }) : null
    const laid = placeBar(pruned, {
      width: 1920,
      height: h,
      insets: { left: sidebar + room, right: room, top, bottom: peek() },
      arrowSpan: { x: sidebar + 20, y: top, w: 1920 - sidebar - 40, h: h - top - peek() },
      pair,
      measure: look ? boxMeasure : measure,
      look,
    })
    // The backdrop right under the top overlay, or none placed at all, is the art across the whole bar
    laid.whole = !placed().backdrop || pruned.children.some((c) => c.block === 'backdrop')
    laid.edgeArrows = onBar
    for (const id in laid.blocks) laid.blocks[id].shown = true
    return laid
  })
  const at = (id) => lay().blocks[id] || NOWHERE
  const runOut = useRunOut()
  const frame = createMemo(() => runOut({ w: 1920, h: barH() }))
  const backRect = createMemo(() => {
    const l = lay()
    if (l.whole) return { ...frame(), r: 0 }
    const b = l.fills.backdrop || l.blocks.backdrop
    return b ? { x: b.x, y: b.y, w: b.w, h: b.h, r: CARD_RADIUS } : { x: 0, y: 0, w: 0, h: 0, r: 0 }
  })
  const scrimKind = () => optionOf('backdrop', 'scrim', 'none')
  // The scrim's color at a corner, which is clear on the far side of the scrim's kind.
  const scrimAt = (top, end) => {
    const c = cfg().scrim
    return (scrimKind() === 'bottom' && top) || (scrimKind() === 'start' && end) ? c.slice(0, 7) + '00' : c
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
    if (fill && moonfin()) return arrowSpots(count(), barH() - peek(), cfg().left)
    const span = fill || b
    if (!span) return []
    const y = Math.round(span.y + span.h / 2 - ARROW / 2)
    const list = [{ x: span.x + span.w - ARROW, y, icon: 'chevron_right' }]
    // Beside a sidebar Left goes to it, so the bar's own left arrow is left out, as on the Moonfin bar
    if (!(l.edgeArrows && cfg().left)) list.unshift({ x: span.x, y, icon: 'chevron_left' })
    return list
  })
  const dotsScale = () => {
    const b = lay().blocks.dots
    return b ? (b.w / dotsSize()[0]) * b.scale : 1
  }
  const frost = () => (cfg().frost && !active() ? frostOf(shown()) : '')

  const slideChanged = (it) => {
    if (!it) return
    buttons.slide(it)
    const src = artOf(it, { maxWidth: 1920, quality: 85 }, optionOf('backdrop', 'image'))
    pendingItem = it
    if (src === untrack(backdrop)) {
      setPending('')
      setShown(it)
    } else setPending(src)
  }
  const pendingLoaded = () => {
    if (!pending()) return
    setBackdrop(pending())
    setShown(pendingItem)
  }
  // Under the moonfin look the ratings row wraps inside the Moonfin box
  const ratingsW = () => (moonfin() ? 1920 - boxSide(cfg().left, peek(), false) * 2 - (BOX_INSET + cfg().edge) * 2 : Math.min(OVERVIEW_W, 1920 - 2 * ARROW_ROOM))

  const blockAlpha = () => (active() ? 0 : 1)

  return (
    <view
      ref={(n) => {
        bar.root = n
        n.trailer = slides.trailer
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
      onFocusChanged={slides.onFocusChanged}
      onLeft={buttons.left}
      onRight={buttons.right}
      onEnter={buttons.enter}
      onEnterRelease={buttons.enterRelease}
    >
      <view width={1} height={1} alpha={0.001} src={pending()} onEvent={{ loaded: pendingLoaded, failed: pendingLoaded }} />
      {/* The bar doesn't grow, so a tree too tall for it is cut off here rather than drawn over Home's rows */}
      <view x={frame().x} y={frame().y} width={frame().w} height={frame().h} clipping>
        <view x={-frame().x} y={-frame().y} transition={FADE} alpha={active() ? 0 : 1}>
          <view x={backRect().x} y={backRect().y} width={backRect().w} height={backRect().h} borderRadius={backRect().r} src={backdrop() || undefined} textureOptions={coverAt(optionOf('backdrop', 'position'))} />
          <view
            x={backRect().x}
            y={backRect().y}
            width={backRect().w}
            height={backRect().h}
            borderRadius={backRect().r}
            colorTl={scrimAt(true, false)}
            colorTr={scrimAt(true, true)}
            colorBl={scrimAt(false, false)}
            colorBr={scrimAt(false, true)}
            alpha={placed().backdrop && scrimKind() !== 'none' ? 1 : 0}
          />
        </view>
      </view>

      <view width={1920} height={barH()} clipping>
        <view transition={STEP_ASIDE} alpha={blockAlpha()}>
          <Show when={moonfin()} fallback={<TreeCards cards={lay().cards} />}>
            <Index each={lay().cards}>
              {(c) => (
                <view x={c().x} y={c().y}>
                  <MoonfinBox w={c().w} h={c().h} sx={c().x} sy={c().y} frost={frost()} ms={0} active={active()} />
                </view>
              )}
            </Index>
          </Show>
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
              y={moonfin() ? 0 : (LOGO_H - logoNat().h) / 2}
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
              y={moonfin() ? MOONFIN_SHIFT.title : (LOGO_H - titleLines() * 43.05) / 2 + cssShift(41)}
              fontFamily={(sdfTitle() && cfg().titleFont) || fontFor(titleText(), 'bold')}
              fontSize={41}
              lineHeight={43.05}
              letterSpacing={cfg().titleSpacing}
              maxWidth={Math.max(1, at('logo').w / at('logo').scale)}
              maxLines={2}
              textAlign={textAlignOf('logo')}
              color={cfg().titleInk}
              textShadow={cfg().titleShadow}
              onEvent={{ loaded: (_, e) => e && e.dimensions && e.dimensions.h && setTitleH(e.dimensions.h) }}
            >
              {breakable(titleText())}
            </text>
          </view>

          {/* Under the moonfin look the label waits for the slide's own logo, as the Moonfin bar's does */}
          <view x={at('release').x} y={at('release').y} scale={at('release').scale} pivot={0} alpha={!at('release').shown ? 0 : moonfin() && logoSrc() && !logoShown() ? 0.001 : 1}>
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
            <Show when={moonfin()}>
              <MoonfinMeta x={0} y={0} item={item()} items={props.items} onWidth={setFactsW} />
            </Show>
            <Index each={meta().items}>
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
                maxW={ratingsW()}
                onLayout={(box) => setRatingsBox(box && !box.empty ? { w: box.w, h: box.h, empty: false } : { w: 0, h: 0, empty: true })}
              />
            </Show>
          </view>

          <view
            x={at('overview').x}
            y={at('overview').y}
            scale={at('overview').scale}
            pivot={0}
            alpha={at('overview').shown ? 1 : 0}
            width={at('overview').w / at('overview').scale}
            height={at('overview').h / at('overview').scale}
            clipping={moonfin()}
          >
            <text
              y={moonfin() ? MOONFIN_SHIFT.overview : cssShift(20)}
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

          <TreeButtons b={buttons} x={at('buttons').x} y={at('buttons').y} scale={at('buttons').scale} alpha={at('buttons').shown ? 1 : 0} />

          <TreeDots
            bars={optionOf('dots', 'style', 'dots') === 'bars'}
            count={count()}
            cur={cur()}
            glow={moonfin()}
            x={at('dots').x}
            y={at('dots').y}
            scale={dotsScale()}
            alpha={at('dots').shown ? 1 : 0}
            onPick={(i) => {
              pointerFocus(bar.root)
              if (i !== cur()) go(i - cur())
            }}
          />
        </view>
      </view>
    </view>
  )
}
