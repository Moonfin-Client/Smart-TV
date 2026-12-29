import { Index, Show, createEffect, createMemo, createSignal, on, onCleanup, untrack } from 'solid-js'
import NewReleaseLabel from './NewReleaseLabel.jsx'
import RatingsRow from './RatingsRow.jsx'
import CarouselArrow from './CarouselArrow.jsx'
import { MoonfinBox, MoonfinMeta, SHIFT } from './MoonfinPieces.jsx'
import { displayFont, displaySpacing, fontFor, hasDisplayFace, themeSpacing } from '../../text.js'
import { theme, navOnLeft } from '../../theme.js'
import { perfTier, tier } from '../../tier.js'
import { useTried } from '../previews/tried.js'
import Scenery from '../previews/Scenery.jsx'
import { isMdblistEnabled } from '../../../services/mdblistApi.js'
import { createBarContext } from './barContext.js'
import { createSlideshow } from './slideshow.js'
import { DOT_MOVE, OVERVIEW_SHADOW, TITLE_SHADOW, backdropOf, breakable, frostOf, glowOf, logoOf, shade, releaseOf } from './barKit.js'
import {
  BOX_INSET, DOTS_H, DETAILS_GAP, FACTS_GAP, LOGO_DESCENT, LOGO_H, LOGO_W,
  arrowSpots, boxBottom, boxHeight, boxPad, boxSide, detailsHeight, dotsSpot, dotsWidth, logoSpot, releaseTop,
} from './moonfinLayout.js'
import { tx } from '../../fx.js'
import { pointerFocus } from '../../../app/pointer.js'

// The default Moonfin media bar: the slide's backdrop over the whole screen, its logo or title in
// the corner and a frosted info box along the bottom. While a trailer shows, the backdrop and the
// dots fade, the box loses its fill and its details collapse, and with the peek row on the box drops
// back to where it sits without one. bars.js says how Home holds it. moonfinLayout.js holds where each
// piece goes.

const BOX_MS = 250
const EMPTY = {}
const COVER = { resizeMode: { type: 'cover' } }
const FADE = { alpha: { duration: 250, easing: 'ease' } }
const GLOW_NONE = { color: 0, x: 0, y: 0, blur: 0, spread: 0 }

export default function FeaturedBar(props) {
  const tried = useTried()
  const { bar, relVer, active } = createBarContext(props)
  const { cur, count, focused, go, onFocusChanged, onLeft, onEnter, onEnterRelease, trailer } = createSlideshow(bar, props, {
    trailer: { hidesChrome: true },
    fresh: () => setBrokenLogo(''),
    moved: (it) => slideChanged(it),
  })
  const [backdrop, setBackdrop] = createSignal('')
  const [pending, setPending] = createSignal('')
  // The slide whose backdrop is up, which the glass blurs (the next one shows once it has loaded).
  const [shown, setShown] = createSignal(null)
  let pendingItem = null
  const [logoNat, setLogoNat] = createSignal({ src: '', w: 1, h: 1 })
  const [brokenLogo, setBrokenLogo] = createSignal('')
  const [titleH, setTitleH] = createSignal(43)
  const [ratingsH, setRatingsH] = createSignal(0)
  const [boxMs, setBoxMs] = createSignal(0)

  const cfg = createMemo(() => {
    const s = tried.all()
    const t = theme()
    const glow = t.textGlow[0]
    return {
      left: navOnLeft(s),
      hideDesc: s.hideHomeMediaDescription === true,
      spacing: themeSpacing(),
      titleFont: hasDisplayFace() ? displayFont('bold') : null,
      titleInk: t.accentTitles ? t.accent : t.onBackground,
      titleSpacing: displaySpacing(),
      titleShadow: glow ? { color: glow.color, x: glow.x, y: glow.y, blur: glow.blur } : TITLE_SHADOW,
      dotOn: t.edgeGlow ? t.accent : t.onSurface,
      dotGlow: t.edgeGlow ? glowOf({ color: t.accentA(0.5), x: 0, y: 0, blur: 6, spread: 0 }).shadow : null,
      // The pixel theme squares the dots' pill.
      pillRadius: t.isPixel ? 0 : 17,
      mdb: isMdblistEnabled(s, 'mediaBar'),
      border: shade(t.cardBorder),
      onBg: t.onBackground,
      onSurface: t.onSurface,
      text: t.accentTitles ? t.accentSecondary : t.os(0.9),
      dot: t.os(0.5),
      pill: t.scrim.slice(0, 7) + '8c',
      arrowInk: t.onButtonNormal,
      arrowRadius: Math.min(35, t.chipRadius),
      // Lower tiers skip the frosted glass, and Chrome 38 never had a backdrop blur.
      frost: perfTier() === 'high' && !tier.legacy,
    }
  })
  const item = createMemo(() => (props.items || [])[cur()] || EMPTY)
  const bannerH = () => 1080 - (props.rowPeek || 0)
  const dropped = () => props.rowPeek > 0 && active() && focused()
  const side = () => boxSide(cfg().left, props.rowPeek, dropped())
  const boxW = () => 1920 - side() * 2
  const pad = () => boxPad(active())
  const metaH = () => (item().OfficialRating ? 37 : 33)
  const overview = createMemo(() => (cfg().hideDesc ? '' : String(item().Overview || '').trim()))
  const detailsH = () => (active() ? 0 : detailsHeight(ratingsH(), !!overview()))
  // The theme's card border sits inside the box on both sides (2px under the pixel theme).
  const edge = () => cfg().border.w || 0
  const boxH = () => boxHeight(edge(), pad(), metaH(), detailsH())
  const detailsW = () => boxW() - BOX_INSET * 2 - edge() * 2
  const boxY = () => boxBottom(bannerH(), dropped()) - boxH()
  const logoX = () => logoSpot(cfg().left).x
  const logoY = () => logoSpot(cfg().left).y
  const logoSrc = createMemo(() => {
    const it = item()
    return it.Id && it.Id !== brokenLogo() ? logoOf(it) : ''
  })
  const logoShown = () => !!logoSrc() && logoNat().src === logoSrc()
  const titleText = () => (logoSrc() ? '' : item().Name || '')
  // The display face covers only Latin, which fontFor tells by picking a Roboto twin.
  const sdfTitle = () => fontFor(titleText(), 'bold').indexOf('-web') < 0
  const rel = createMemo(() => {
    relVer()
    return releaseOf(bar, item().Id)
  })
  const releaseY = () => releaseTop(logoY(), logoSrc() ? logoNat().h + LOGO_DESCENT : titleH())
  const dots = createMemo(() => {
    const out = []
    let x = 17
    for (let i = 0; i < count(); i++) {
      const on = i === cur()
      out.push({ x, y: on ? 9 : 10, s: on ? 14 : 12, on })
      x += (on ? 14 : 12) + 12
    }
    return out
  })
  const dotsW = () => dotsWidth(count())
  const arrows = createMemo(() => arrowSpots(count(), bannerH(), cfg().left))
  // A playing trailer has nothing behind the glass to blur.
  const frost = () => (cfg().frost && !active() ? frostOf(shown()) : '')

  // The old backdrop stays up until the next one has loaded.
  const slideChanged = (it) => {
    if (!it) return
    const src = backdropOf(it, { maxWidth: 1920, quality: 85 })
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
  // Only the trailer's collapse and drop animate the box. A new slide resizes it at once.
  let boxTimer = null
  createEffect(
    on(
      active,
      () => {
        setBoxMs(BOX_MS)
        clearTimeout(boxTimer)
        boxTimer = setTimeout(() => setBoxMs(0), BOX_MS + 50)
      },
      { defer: true },
    ),
  )
  onCleanup(() => clearTimeout(boxTimer))

  const boxT = () => {
    const ms = boxMs()
    return ms ? { duration: ms, easing: 'ease' } : undefined
  }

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
      onFocusChanged={onFocusChanged}
      // A click on the banner opens its title, and the arrows and dots page it (app/pointer.js). The
      // bar spans the screen under Home's rows, so hovering it doesn't take focus from them, and a click
      // below the banner (between the peek row's cards) isn't the banner's.
      pointerItems={() => [{ x: 0, y: 0, w: 1920, h: bannerH() }]}
      onPointerItemClick={() => {
        pointerFocus(bar.root)
        return true
      }}
      onLeft={onLeft}
      onRight={() => {
        go(1)
        return true
      }}
      onEnter={onEnter}
      onEnterRelease={onEnterRelease}
    >
      <view
        width={1920}
        height={1080}
        transition={tx({ alpha: active() ? { duration: 250, easing: 'ease' } : { duration: 800, easing: 'ease-in-out' } })}
        alpha={active() ? 0 : 1}
      >
        <Scenery src={backdrop()} textureOptions={COVER} />
      </view>
      <view width={1} height={1} alpha={0.001} src={pending()} onEvent={{ loaded: pendingLoaded, failed: pendingLoaded }} />

      <view>
        <Index each={arrows()}>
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

      <view
        x={logoX()}
        y={logoY()}
        width={logoNat().w}
        height={logoNat().h}
        src={logoSrc() || undefined}
        alpha={logoShown() ? 1 : 0.001}
        onEvent={{
          // The logo shrinks to fit and never grows.
          loaded: (_, e) => {
            const d = e && e.dimensions
            if (!d || !d.w || !d.h) return
            const s = Math.min(1, LOGO_W / d.w, LOGO_H / d.h)
            setLogoNat({ src: untrack(logoSrc), w: d.w * s, h: d.h * s })
          },
          failed: () => setBrokenLogo(untrack(item).Id),
        }}
      />
      <text
        x={logoX()}
        y={logoY() + SHIFT.title}
        fontFamily={(sdfTitle() && cfg().titleFont) || fontFor(titleText(), 'bold')}
        fontSize={41}
        lineHeight={43.05}
        letterSpacing={cfg().titleSpacing}
        maxWidth={LOGO_W}
        maxLines={2}
        color={cfg().titleInk}
        textShadow={cfg().titleShadow}
        onEvent={{ loaded: (_, e) => e && e.dimensions && e.dimensions.h && setTitleH(e.dimensions.h) }}
      >
        {breakable(titleText())}
      </text>
      {/* Until the slide's own logo loads, its height is the last logo's, so the label waits for it. */}
      <view alpha={logoSrc() && !logoShown() ? 0.001 : 1}>
        <NewReleaseLabel
          x={logoX()}
          y={releaseY()}
          kind={rel().kind}
          season={rel().season}
          episode={rel().episode}
          first={rel().first}
          count={rel().count}
          unstarted={rel().unstarted}
          tagline={rel().tagline}
        />
      </view>

      <view transition={tx({ x: boxT(), y: boxT() })} x={side()} y={boxY()}>
        <MoonfinBox w={boxW()} h={boxH()} sx={side()} sy={boxY()} frost={frost()} ms={boxMs()} active={active()} />
        <MoonfinMeta x={BOX_INSET + edge()} y={edge() + pad()} item={item()} items={props.items} />

        <view
          x={BOX_INSET + edge()}
          y={edge() + FACTS_GAP + pad() + metaH()}
          width={detailsW()}
          transition={tx({ height: boxT(), ...FADE })}
          height={detailsH()}
          clipping
          alpha={active() ? 0 : 1}
        >
          <view>
            <Show when={item().Id}>
              <RatingsRow
                item={item()}
                compact
                surface="mediaBar"
                pluginEnabled={cfg().mdb}
                maxW={detailsW()}
                onLayout={(box) => setRatingsH(box && !box.empty ? box.h : 0)}
              />
            </Show>
          </view>
          <text
            y={ratingsH() + DETAILS_GAP + SHIFT.overview}
            fontFamily={fontFor(overview())}
            fontSize={20}
            lineHeight={28}
            letterSpacing={cfg().spacing}
            maxWidth={detailsW()}
            maxLines={3}
            color={cfg().text}
            textShadow={OVERVIEW_SHADOW}
          >
            {breakable(overview())}
          </text>
        </view>
      </view>

      <view
        x={dotsSpot(bannerH(), dotsW()).x}
        y={dotsSpot(bannerH(), dotsW()).y}
        width={dotsW()}
        height={DOTS_H}
        borderRadius={cfg().pillRadius}
        color={cfg().pill}
        transition={FADE}
        alpha={count() > 1 && !active() ? 1 : 0}
      >
        {/* Neon Pulse's glow under the active dot. */}
        <view
          x={17 + cur() * 24}
          y={9}
          width={14}
          height={14}
          borderRadius={7}
          color="#00000000"
          shadow={cfg().dotGlow || GLOW_NONE}
          alpha={cfg().dotGlow ? 1 : 0}
        />
        <view>
          <Index each={dots()}>
            {(d, i) => (
              <view
                onPointerClick={() => {
                  pointerFocus(bar.root)
                  if (i !== cur()) go(i - cur())
                }}
                transition={DOT_MOVE}
                x={d().x}
                y={d().y}
                width={d().s}
                height={d().s}
                borderRadius={7}
                color={d().on ? cfg().dotOn : cfg().dot}
              />
            )}
          </Index>
        </view>
      </view>
    </view>
  )
}
