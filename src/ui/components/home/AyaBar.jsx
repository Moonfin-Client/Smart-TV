import { For, Index, Show, createEffect, createMemo, createSignal, on, onCleanup, onMount, untrack } from 'solid-js'
import NewReleaseLabel from './NewReleaseLabel.jsx'
import { cssShift, fontFor } from '../../text.js'
import { theme, navOnLeft } from '../../theme.js'
import { useTried } from '../previews/tried.js'
import { createBarContext } from './barContext.js'
import { createSlideshow } from './slideshow.js'
import { roundedZoom } from './zoomShader.js'
import { breakable, glowOf, imageOf, releaseOf, toNum } from './barKit.js'
import { placeBar } from './barTree.js'
import { lookOf } from './barLooks.js'
import { BARS, CONTENT, LOGO_H, LOGO_W, TITLE_W, ayaBars, ayaBarsWidth, ayaFrame, releaseTop } from './ayaLayout.js'
import { TreeButtons, TreeCards, TreeDots, TreeExtras, createLookTree, createTreeButtons, createTreeExtras, treeDotsSize } from './TreePieces.jsx'
import { pointerFocus } from '../../../app/pointer.js'

// The Aya media bar: one slide at a time in a rounded frame, with Home's own backdrop around it
// (Home draws that from onBarSlide, and keeps it around a trailer through onBarTrailer's hole).
// A theme's tree with the aya look (`tree`) places each slide's logo and label, and the slide bars, where
// barLooks.js says. The pieces Aya has none of (TreePieces.jsx) hold still in the frame over the slides.

const SLIDE_MS = 420
const EMPTY = {}
const EMPTY_SPOT = { x: 0, y: 0 }
const SHIFT = { title: cssShift(34) }
const EASE = 'cubic-bezier(0.33, 1, 0.68, 1)'
const COVER = { resizeMode: { type: 'cover' } }
const BAR_T = { duration: 280, easing: EASE }
const BAR_MOVE = { x: BAR_T, width: BAR_T, color: BAR_T }
const TRAILER_FADE = { alpha: { duration: 300 } }

// The Aya bar asks for the logo itself rather than the slide's LogoUrl.
const logoUrlOf = (item) => {
  if (item._external) return item.LogoUrl || ''
  return item.ImageTags && item.ImageTags.Logo ? imageOf(item, 'Logo', { maxWidth: 680, quality: 90 }) : ''
}

// While the frame has focus, a slide's art zooms in and eases back out from the moment it mounts.
function AyaSlide(props) {
  let outer
  let img
  let anim = null
  const [nat, setNat] = createSignal(null)
  const [failed, setFailed] = createSignal(false)
  const [titleH, setTitleH] = createSignal(34)
  const [labelH, setLabelH] = createSignal(0)
  const it = () => props.item || EMPTY
  const logo = () => (failed() ? '' : logoUrlOf(it()))
  const logoBox = createMemo(() => {
    const d = nat()
    const shown = !!(d && d.src === logo())
    const s = shown ? Math.min(LOGO_W / d.w, LOGO_H / d.h) : 1
    return { w: shown ? d.w * s : LOGO_W, h: shown ? d.h * s : LOGO_H, shown }
  })
  const title = () => (logo() ? '' : it().Name || '')
  // Under a tree, where it puts this slide's logo and label, laid out for their own sizes
  const head = () => (logo() ? [logoBox().w, LOGO_H] : [TITLE_W, titleH()])
  const laid = createMemo(() => (props.layFor ? props.layFor(head(), labelH()) : null))
  createEffect(() => props.onHead && props.onHead(it().Id, head(), labelH()))
  const spot = (id, x, y) => (laid() ? laid().blocks[id] || EMPTY_SPOT : { x, y })
  const rel = () => props.rel(it().Id)
  const zoomShader = [roundedZoom(), { radius: 18, zoom: 1 }]

  const stop = () => {
    const a = anim
    anim = null
    if (a) a.stop()
  }
  const setZoom = (z) => {
    const sh = img && img.lng && img.lng.shader
    if (sh && sh.props) sh.props.zoom = z
  }
  const depth = (on) => {
    stop()
    setZoom(1)
    if (!on) return
    // The zoom holds while focused, since a slow ease back jiggles on TVs and keeps redrawing.
    anim = img.animate({ shaderProps: { zoom: 1.012 } }, { duration: 320, easing: EASE })
    anim.start()
  }
  createEffect(on(() => props.focused, depth))
  onMount(() => {
    if (!props.entering) return
    outer.alpha = 0
    outer.scale = 1.006
    setTimeout(() => {
      outer.animate({ alpha: 1, scale: 1 }, { duration: SLIDE_MS, easing: EASE }).start()
    }, 0)
  })
  onCleanup(stop)

  return (
    <view ref={outer} width={props.w} height={props.h} pivot={0.5}>
      <view
        ref={img}
        width={props.w}
        height={props.h}
        src={props.art(it()) || undefined}
        textureOptions={COVER}
        shader={zoomShader}
        transition={TRAILER_FADE}
        alpha={props.trailer ? 0 : 1}
      />
      <TreeCards cards={laid() ? laid().cards : []} />
      <view
        x={spot('logo', CONTENT.x, CONTENT.y).x}
        y={spot('logo', CONTENT.x, CONTENT.y).y}
        width={logoBox().w}
        height={logoBox().h}
        src={logo() || undefined}
        alpha={logoBox().shown ? 1 : 0.001}
        onEvent={{
          loaded: (_, e) => {
            const d = e && e.dimensions
            if (d && d.w && d.h) setNat({ src: untrack(logo), w: d.w, h: d.h })
          },
          failed: () => setFailed(true),
        }}
      />
      <text
        x={spot('logo', CONTENT.x, CONTENT.y).x}
        y={spot('logo', CONTENT.x, CONTENT.y).y + SHIFT.title}
        fontFamily={fontFor(title(), 'bold')}
        fontSize={34}
        lineHeight={34}
        letterSpacing={-0.5}
        maxWidth={TITLE_W}
        maxLines={2}
        color={props.ink}
        textShadow={props.shadow}
        onEvent={{ loaded: (_, e) => e && e.dimensions && e.dimensions.h && setTitleH(e.dimensions.h) }}
      >
        {breakable(title())}
      </text>
      <NewReleaseLabel
        x={spot('release', CONTENT.x, releaseTop(logo() ? LOGO_H : titleH())).x}
        y={spot('release', CONTENT.x, releaseTop(logo() ? LOGO_H : titleH())).y}
        kind={rel().kind}
        season={rel().season}
        episode={rel().episode}
        first={rel().first}
        count={rel().count}
        unstarted={rel().unstarted}
        tagline={rel().tagline}
        onSize={setLabelH}
      />
    </view>
  )
}

export default function AyaBar(props) {
  const tried = useTried()
  const { tree, has, own, height, slideArt, otherMarks } = createLookTree(props, 'aya')
  const treeDots = () => otherMarks('bars') === 'dots'
  // A frame 65 percent of the screen tall, or the room the peek row or the tree's height leaves.
  const frame = createMemo(() => ayaFrame(navOnLeft(tried.all()), props.rowPeek || 0, height()))
  // A trailer only plays while the frame has focus, so it fills the frame as focus scales it.
  const trailerFrame = () => {
    const f = frame()
    const g = cfg().grow
    return { x: f.x - (f.w * (g - 1)) / 2, y: f.y - (f.h * (g - 1)) / 2, w: f.w * g, h: f.h * g }
  }
  const { bar, relVer, active } = createBarContext(props, trailerFrame)
  let buttons
  const slides = createSlideshow(bar, props, {
    trailer: { rect: trailerFrame },
    fresh: () => {
      setBaseId('')
      setIncomingId('')
    },
    moved: (it) => {
      buttons.slide(it)
      slideChanged(it)
    },
    focus: (on) => buttons.focus(on),
  })
  const { cur, count, focused, onFocusChanged, trailer } = slides
  const item = createMemo(() => (props.items || [])[cur()] || EMPTY)
  buttons = createTreeButtons(bar, props, slides, item, () => own('buttons'))
  const art = (it) => slideArt(it, { maxWidth: 1600, quality: 85 })
  // Slide ids: the one showing, and the one fading in over it.
  const [baseId, setBaseId] = createSignal('')
  const [incomingId, setIncomingId] = createSignal('')
  const [preload, setPreload] = createSignal('')
  let want = null
  let settle = null

  const cfg = createMemo(() => {
    const t = theme()
    const glow = t.focusGlow.length ? t.focusGlow : [{ color: t.accentA(0.3), x: 0, y: 0, blur: 18, spread: 1 }]
    return {
      grow: tried.all().cardFocusZoom !== false ? 1.006 : 1,
      bg: t.background,
      onSurface: t.onSurface,
      bar: t.os(0.3),
      ring: { width: 3, color: toNum(t.focus) },
      glowA: glowOf(glow[0]),
      glowB: glowOf(glow[1]),
      drop: glowOf({ color: '#00000038', x: 0, y: 10, blur: 28, spread: 1 }).shadow,
      titleShadow: { color: t.scrim.slice(0, 7) + 'b8', x: 0, y: 0, blur: 20 },
    }
  })
  const byId = (id) => (props.items || []).find((it) => it.Id === id)
  // The slide on screen, which the tree's extras follow so they change along with its art
  const onScreen = createMemo(() => byId(incomingId() || baseId()) || item())
  const extras = createTreeExtras(onScreen, own)
  const slideIds = createMemo(() => {
    const out = []
    if (baseId()) out.push(baseId())
    if (incomingId() && incomingId() !== baseId()) out.push(incomingId())
    return out
  })
  const relFor = (id) => {
    relVer()
    return has('release') ? releaseOf(bar, id) : EMPTY
  }
  // A tree's layout in the frame for a slide whose logo or title is head [w, h] and whose label is
  // labelH tall. Aya has no arrows, and its art fills the frame.
  const layFor = (head, labelH) => {
    const f = frame()
    const measure = (id, W) => {
      if (id === 'logo') return [Math.min(W, head[0]), head[1]]
      if (id === 'release') return [W, labelH]
      if (id === 'dots') return treeDots() ? treeDotsSize(false, count()) : [ayaBarsWidth(count()), BARS.h]
      if (id === 'buttons') return item().Id ? buttons.size(W) : [0, 0]
      return extras.size(id, W) || [0, 0]
    }
    return placeBar(tree(), { width: f.w, height: f.h, pair: false, measure, look: lookOf('aya', { frame: f }) })
  }
  // Each slide's logo or title and label, as the slide measured them, for the pieces that hold still
  const [heads, setHeads] = createSignal({})
  const noteHead = (id, head, labelH) => {
    const known = untrack(heads)
    const was = known[id]
    if (!id || (was && was.head[0] === head[0] && was.head[1] === head[1] && was.labelH === labelH)) return
    const next = {}
    for (const it of props.items || []) if (it && known[it.Id]) next[it.Id] = known[it.Id]
    next[id] = { head, labelH }
    setHeads(next)
  }
  const lay = createMemo(() => {
    if (!tree()) return null
    const h = heads()[onScreen().Id] || { head: [LOGO_W, LOGO_H], labelH: 0 }
    return layFor(h.head, h.labelH)
  })
  const at = (id) => lay() && lay().blocks[id]
  const bars = createMemo(() => {
    const spot = lay() ? at('dots') : { x: frame().w - BARS.right - ayaBarsWidth(count()), y: BARS.top }
    return spot && !treeDots() ? { y: spot.y, list: ayaBars(count(), cur(), spot.x) } : { y: 0, list: [] }
  })

  // The next slide waits for its artwork, so the fade never shows half an image, and a load the
  // carousel has moved past is dropped.
  const slideChanged = (it) => {
    if (!it) return
    want = it
    if (!untrack(baseId)) {
      setBaseId(it.Id)
      return
    }
    if (untrack(baseId) === it.Id) return
    const url = art(it)
    if (!url) bringIn(it)
    else setPreload(url)
  }
  const preloaded = () => {
    if (want && preload() === art(want)) bringIn(want)
  }
  const bringIn = (it) => {
    setIncomingId(it.Id)
    clearTimeout(settle)
    settle = setTimeout(() => {
      setBaseId(incomingId())
      setIncomingId('')
      // The slide that came in may not be the one wanted any more.
      if (want && want.Id !== baseId()) slideChanged(want)
    }, SLIDE_MS + 80)
  }
  onCleanup(() => clearTimeout(settle))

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
      // A click on the banner opens its title (app/pointer.js). The bar spans the screen under
      // Home's rows, so hovering it doesn't take focus from them.
      onPointerClick={(n) => {
        pointerFocus(n)
        return true
      }}
      onFocusChanged={onFocusChanged}
      onLeft={buttons.left}
      onRight={buttons.right}
      onEnter={buttons.enter}
      onEnterRelease={buttons.enterRelease}
    >
      <view width={1} height={1} alpha={0.001} src={preload()} onEvent={{ loaded: preloaded, failed: preloaded }} />
      <view
        x={frame().x}
        y={frame().y}
        width={frame().w}
        height={frame().h}
        pivot={0.5}
        transition={{ scale: { duration: 220, easing: EASE } }}
        scale={focused() ? cfg().grow : 1}
      >
        <view width={frame().w} height={frame().h} borderRadius={18} color="#00000000" shadow={cfg().drop} alpha={focused() ? 1 : 0} />
        <view width={frame().w} height={frame().h} clipping>
          <view
            width={frame().w}
            height={frame().h}
            borderRadius={18}
            color={cfg().bg}
            transition={TRAILER_FADE}
            alpha={active() ? 0 : 1}
          />
          <view>
            <For each={slideIds()}>
              {(id) => (
                <AyaSlide
                  item={byId(id)}
                  w={frame().w}
                  h={frame().h}
                  entering={untrack(baseId) !== '' && id === untrack(incomingId)}
                  focused={focused()}
                  trailer={active()}
                  ink={cfg().onSurface}
                  shadow={cfg().titleShadow}
                  rel={relFor}
                  art={art}
                  layFor={tree() ? layFor : undefined}
                  onHead={tree() ? noteHead : undefined}
                />
              )}
            </For>
          </view>
          <view y={bars().y}>
            <Index each={bars().list}>
              {(b) => (
                <view
                  transition={BAR_MOVE}
                  x={b().x}
                  width={b().w}
                  height={2}
                  borderRadius={1}
                  color={b().on ? cfg().onSurface : cfg().bar}
                />
              )}
            </Index>
          </view>
          <Show when={treeDots() && count() > 1}>
            <TreeDots count={count()} cur={cur()} x={(at('dots') || EMPTY_SPOT).x} y={(at('dots') || EMPTY_SPOT).y} scale={1} alpha={at('dots') ? 1 : 0} />
          </Show>
          <Show when={tree()}>
            <TreeExtras e={extras} at={at} items={props.items} width={frame().w - CONTENT.x * 2} />
            <TreeButtons b={buttons} x={(at('buttons') || EMPTY_SPOT).x} y={(at('buttons') || EMPTY_SPOT).y} scale={1} alpha={at('buttons') ? 1 : 0} />
          </Show>
        </view>
        <view x={-3.5} y={-3.5} alpha={focused() ? 1 : 0}>
          <view
            width={frame().w + 7}
            height={frame().h + 7}
            borderRadius={21.5}
            color="#00000000"
            shadow={cfg().glowB.shadow}
            alpha={cfg().glowB.on ? 1 : 0}
          />
          <view width={frame().w + 7} height={frame().h + 7} borderRadius={21.5} color="#00000000" shadow={cfg().glowA.shadow} />
          <view width={frame().w + 7} height={frame().h + 7} borderRadius={21.5} color="#00000000" border={cfg().ring} />
        </view>
      </view>
    </view>
  )
}
