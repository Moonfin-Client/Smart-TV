import $L from '../../../services/i18n.js'
import { getRenderer } from '@solidtv/solid'
import { For, Index, Show, createMemo, createSignal, onCleanup, onMount, untrack } from 'solid-js'
import NewReleaseLabel from './NewReleaseLabel.jsx'
import RatingsRow from './RatingsRow.jsx'
import { api } from '../../../services/jellyfinApi.js'
import { getApiForItem } from '../../../services/connectionPool.js'
import { isMdblistEnabled, isRatingSourceEnabled, ratingSettingsFor } from '../../../services/mdblistApi.js'
import { formatPlaybackEndsAt } from '../../../utils/playbackTimeLabels.js'
import { makdTint, resolveOverlayColor } from '../../../theme/overlayColors.js'
import { useTried } from '../previews/tried.js'
import Scenery, { Scrim, useRunOut } from '../previews/Scenery.jsx'
import { ease } from '../../fx.js'
import { theme, navOnLeft } from '../../theme.js'
import { hex } from '../../color.js'
import { perfTier } from '../../tier.js'
import { isRoku } from '../../../platform.js'
import { focusNav } from '../../../app/focus.js'
import { breakable, inScale, isExternalItem, logoOf, releaseOf } from './barKit.js'
import { overlayOpacity } from './featured.js'
import { createBarContext } from './barContext.js'
import { createSlideshow } from './slideshow.js'
import { face, facesReady, textWidth as faceWidth, themeFace } from './faces.js'
import { themeSpacing } from '../../text.js'
import {
  BUTTON_H, CONTENT_W, MAKD_ARROWS,
  activeDotIndex, fitImage, flowWrap, makdButtons, makdDotsSpot, makdLeft, makdLogoBox, makdOverlay, makdStack,
} from './makdLayout.js'
import { prune } from '../../../theme/screenLayout.js'
import { placeBar } from './barTree.js'
import { lookOf } from './barLooks.js'
import { TreeCards, TreeDots, createLookTree, treeDotsSize } from './TreePieces.jsx'
import { pointerFocus } from '../../../app/pointer.js'
import { spacedLength } from '../../letterSpacing.js'

// The MakD media bar, after makd's Jellyfin Media Bar v6 Classic: the art fills the screen under a
// shade, a wash and a fade into the page, with the slide's details over Info, Play and Favorite
// bottom left. Left and Right walk the buttons and change the slide past either end. While a trailer
// shows, all of it fades out with focus kept on the buttons, and the first Left or Right ends it.
// A theme's tree with the makd look (`tree`) places the pieces instead, where barLooks.js says, and
// leaves out the ones it doesn't have. Placing `ratings` takes the scores off the info line.

const GENRES = 3
const MAX_DOTS = 5
const ZOOM = 0.83
const LINE = 27
const SEP = 10
const PLAY_PAD = 12.6
const RING = 6
// The ratings row's room inside the info line, in its own unzoomed pixels.
const RATINGS_W = (CONTENT_W + 10 - 10 * ZOOM) / ZOOM
const ARCHIVO = ['archivo-narrow', 'archivo-narrow-medium', 'archivo-narrow-semibold', 'archivo-narrow-bold']
const EMPTY = {}
const NOWHERE = { x: 0, y: 0 }
const FADE = { alpha: { duration: 250, easing: 'ease' } }
const APPEAR = { duration: 500, easing: 'ease-in-out' }
const BRIGHTEN = { duration: 1200, easing: 'cubic-bezier(0.4, 0, 0.2, 1)' }
const PUSH_IN = { duration: 12000, easing: 'ease-out' }

const rgbOf = (c) => {
  const h = String(c).replace('#', '')
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16))
}

const overlays = {}

// The shade, the wash and their fade into the page as one picture over the art, drawn once per color.
// The pixels go up as they are: encoding them as a PNG held the main thread for half a second, right
// as the bar's titles came in. It's all soft gradients, so a small picture stretched looks the same.
const overlayOf = (tint, opacity, page) => {
  const key = tint + '|' + opacity + '|' + page
  if (overlays[key] !== undefined) return overlays[key]
  let tex = null
  try {
    const img = document.createElement('canvas').getContext('2d').createImageData(240, 135)
    makdOverlay(img.data, img.width, img.height, rgbOf(tint), opacity, rgbOf(page))
    tex = getRenderer().stage.txManager.createTexture('ImageTexture', { src: img })
  } catch (e) {
    tex = null
  }
  overlays[key] = tex
  return tex
}

// Roku can't draw pixels made in JS, so there the shade is a plain color, and the wash and the fade
// into the page are white pictures from the package, tinted to match. The wash's picture is the one
// makdOverlay draws up to an opacity of 75%, and a little lighter than it past that.
function RokuOverlay(props) {
  return (
    <view width={1920} height={1080} zIndex={3}>
      <Scenery color={props.tint} alpha={Math.min(1, props.opacity * 0.4)} />
      <Scenery src="images/makd-wash.png" color={props.tint} alpha={Math.min(1, props.opacity * 1.3)} />
      <Scenery y={993.6} height={86.4} src="images/makd-fade.png" color={props.page} />
    </view>
  )
}

// One slide's art, driven through its handle (props.ref) since each slide restarts the same
// animations once the picture has loaded.
function MakdLayer(props) {
  let outer
  let art
  let src = ''
  let ready = ''
  let kb = false
  let settled = null
  const runOut = useRunOut()
  const at = createMemo(() => runOut({ w: 1920, h: 1080 }))
  const start = () => {
    ease(outer, 'alpha', 1, APPEAR)
    ease(art, 'alpha', 1, BRIGHTEN)
    if (kb) ease(art, 'scale', 1.1, PUSH_IN)
    clearTimeout(settled)
    settled = setTimeout(() => props.onSettled && props.onSettled(props.which), 1250)
  }
  const handle = {
    // A node at 0 is never drawn, so the renderer would never load its picture. 0.001 shows nothing.
    play(next, zoom) {
      clearTimeout(settled)
      kb = zoom
      outer.alpha = 0.001
      art.alpha = 0.7
      art.scale = 1
      if (src === next && ready === next) start()
      else {
        src = next
        art.src = next
      }
    },
    hide() {
      outer.alpha = 0
    },
  }
  // Handed over now: the bar's first slide plays before this layer's own onMount would run.
  if (props.ref) props.ref(handle)
  onCleanup(() => clearTimeout(settled))
  return (
    <view ref={outer} width={1920} height={1080} alpha={0.001} zIndex={props.zIndex}>
      <view
        ref={art}
        x={at().x}
        y={at().y}
        width={at().w}
        height={at().h}
        alpha={0.7}
        textureOptions={{ resizeMode: { type: 'cover', clipX: 0.5, clipY: 0.2 } }}
        onEvent={{
          loaded: () => {
            ready = src
            start()
          },
        }}
      />
    </view>
  )
}

export default function MakdBar(props) {
  const [btn, setBtn] = createSignal('info')
  const [top, setTop] = createSignal('a')
  const [favorites, setFavorites] = createSignal({})
  const [ratings, setRatings] = createSignal({ w: 0, h: 0, empty: true })
  const [releaseH, setReleaseH] = createSignal(0)
  const [plotH, setPlotH] = createSignal(LINE)
  const [logoNat, setLogoNat] = createSignal({ src: '', w: 0, h: 0 })
  const [brokenLogo, setBrokenLogo] = createSignal('')
  const [fontsIn, setFontsIn] = createSignal(0)
  const [titleBox, setTitleBox] = createSignal({ w: 0, h: 88 })
  let slide
  let logoFade
  const layers = {}
  let held = false

  const tried = useTried()
  const { bar, relVer, active } = createBarContext(props)
  const { cur, count, focused, go, onFocusChanged, onLeft, onEnter, onEnterRelease, trailer } = createSlideshow(bar, props, {
    trailer: { hidesChrome: true },
    fresh: () => setBrokenLogo(''),
    moved: (it) => slideChanged(it),
    focus: (has) => {
      if (!has) return
      setBtn(landOn)
      landOn = 'info'
    },
  })

  const cfg = createMemo(() => {
    const s = tried.all()
    const t = theme()
    const opacity = overlayOpacity(s.mediaBarOverlayOpacity)
    const tint = makdTint(resolveOverlayColor(s.mediaBarOverlayColor))
    return {
      s,
      left: navOnLeft(s),
      hideDesc: s.hideHomeMediaDescription === true,
      mdb: isMdblistEnabled(s, 'mediaBar'),
      stars: isRatingSourceEnabled(ratingSettingsFor(s, 'mediaBar'), 'stars'),
      tint,
      opacity,
      page: t.background,
      overlay: isRoku() ? null : overlayOf(tint, opacity, t.background),
    }
  })
  const { tree, placed, has, height, slideArt, otherMarks } = createLookTree(props, 'makd')
  const treeBars = () => otherMarks('dots') === 'bars'
  const pair = () => Boolean(placed().arrows && placed().arrows.options && placed().arrows.options.style === 'pair')
  const item = createMemo(() => (props.items || [])[cur()] || EMPTY)
  const external = () => isExternalItem(item())
  const order = () => (external() ? ['info'] : ['info', 'play', 'favorite'])
  const focusId = () => {
    if (!focused() || !has('buttons')) return ''
    return order().indexOf(btn()) >= 0 ? btn() : 'info'
  }
  const isFav = () => {
    const it = item()
    if (!it.Id) return false
    const saved = favorites()[it.Id]
    return saved !== undefined ? saved : Boolean(it.UserData && it.UserData.IsFavorite)
  }
  const fullH = () => height() || 1080
  const barH = () => fullH() - (props.rowPeek || 0)
  const logoSrc = createMemo(() => {
    const it = item()
    return it.Id && it.Id !== brokenLogo() ? logoOf(it) : ''
  })
  const title = () => (logoSrc() ? '' : item().Name || '')
  const rel = createMemo(() => {
    relVer()
    return releaseOf(bar, item().Id)
  })
  const release = () => (rel().kind ? rel() : null)
  const plot = () => (cfg().hideDesc || !has('overview') ? '' : item().Overview || '')

  // The theme's letter spacing (Neon Pulse's 0.6px) widens the bar's text too.
  const textWidth = (t, size, f) => faceWidth(t, size, f) + (themeFace(f) ? 0 : themeSpacing() * spacedLength(t))
  const fields = createMemo(() => {
    const it = item()
    const c = cfg()
    if (!it.Id) return { all: [], lead: 0 }
    fontsIn()
    const out = []
    const text = (k, t) => {
      const f = face('archivo', 500, t)
      out.push({ k, kind: 'text', t, f, w: textWidth(t, 20, f), h: LINE })
    }
    if (c.mdb) {
      // The plugin's row keeps its place even with nothing in it.
      const r = ratings()
      const m = 5 * ZOOM
      out.push({ k: 'ratings', kind: 'ratings', w: r.empty ? 0 : r.w, h: r.empty ? 0 : r.h, ml: m, mr: m, mb: 6 * ZOOM })
    } else {
      const community = inScale(it.CommunityRating, 10)
      const critic = inScale(it.CriticRating, 100)
      if (community && c.stars) {
        const t = community.toFixed(1)
        const f = face('archivo', 500, t)
        out.push({ k: 'stars', kind: 'stars', t, f, w: 31.5 + textWidth(t, 20, f), h: 28 })
      }
      if (critic != null) {
        const t = `${Math.round(critic)}%`
        const f = face('archivo', 500, t)
        const fresh = critic >= 60
        const src = `icons/ratings/rt-fallback-${fresh ? 'fresh' : 'rotten'}.webp`
        out.push({ k: 'critic', kind: 'critic', t, f, w: 23 + textWidth(t, 20, f), h: LINE, src, ratio: fresh ? 0.9823 : 1.0357 })
      }
    }
    // The scores lead the line, and a tree that places them takes them off it
    const lead = out.length
    const year = it.ProductionYear || (it.PremiereDate ? new Date(it.PremiereDate).getFullYear() : null)
    if (year) text('year', String(year))
    if (it.OfficialRating) {
      const t = it.OfficialRating
      const f = face('archivo', 600, t)
      out.push({ k: 'age', kind: 'age', t, f, w: textWidth(t, 20, f) + 20, h: LINE })
    }
    if (it.ChildCount) {
      text('runtime', it.ChildCount === 1 ? $L('1 Season') : $L('{count} Seasons').replace('{count}', it.ChildCount))
    } else if (it.Type !== 'Series' && it.RunTimeTicks > 0) {
      const ends = formatPlaybackEndsAt(it.RunTimeTicks / 10000000, c.s.clockDisplay, c.s.timeOffsetHours)
      if (ends) text('runtime', ends)
    }
    return { all: out, lead }
  })
  const genreList = createMemo(() => {
    fontsIn()
    return (item().Genres || []).slice(0, GENRES).map((g, i) => {
      const f = face('archivo', 400, g)
      return { k: 'g' + i, kind: 'text', t: g, f, w: textWidth(g, 20, f), h: LINE }
    })
  })
  const playLabel = $L('Play')
  const playFont = face('archivo', 700, playLabel)
  const playW = createMemo(() => {
    fontsIn()
    return PLAY_PAD * 2 + 22 + 6 + textWidth(playLabel, 18, playFont)
  })
  const dotsN = () => (count() < 2 ? 0 : Math.min(count(), MAX_DOTS))
  // The logo fit to its box, once the slide's own has loaded
  const logoFit = (box) => {
    const n = logoNat()
    const shown = !!n.src && n.src === logoSrc()
    return { size: fitImage(shown ? n.w : 0, shown ? n.h : 0, CONTENT_W, box), shown }
  }
  // Where the tree's look puts each piece, from the sizes the slide measured: its top left corner, or
  // the logo's bottom left one
  const treeSpots = (sized) => {
    const present = { logo: true, buttons: true, release: sized.release[1] > 0, info: sized.info[1] > 0, ratings: sized.ratings[1] > 0, overview: sized.overview[1] > 0, dots: dotsN() > 0, arrows: count() > 1 }
    const measure = (id, W) => {
      if (id === 'arrows') return [70 * 2 + 15, 70]
      return sized[id] ? [Math.min(W, sized[id][0]), sized[id][1]] : [0, 0]
    }
    const laid = placeBar(prune(tree(), present), {
      width: 1920,
      height: fullH(),
      pair: pair(),
      measure,
      look: lookOf('makd', { left: cfg().left, peek: props.rowPeek || 0, barH: fullH() }),
    })
    const spot = (id, bottom) => {
      const b = laid.blocks[id]
      return b ? { x: b.x, y: bottom ? b.y + b.h : b.y } : null
    }
    const out = { logo: spot('logo', true), cards: laid.cards }
    for (const id of ['release', 'info', 'ratings', 'overview', 'buttons', 'dots', 'arrows']) out[id] = spot(id)
    return out
  }

  // Everything placed, from the buttons up, since the content sits on the bar's bottom edge.
  const lay = createMemo(() => {
    const withSeps = (list) => {
      const out = []
      list.forEach((it, i) => {
        if (i) out.push({ k: 'sep' + i, kind: 'sep', w: SEP, h: SEP })
        out.push(it)
      })
      return out
    }
    const f = fields()
    const apart = Boolean(placed().ratings)
    const line = apart ? f.all.slice(f.lead) : f.all
    const info = has('info') && line.length ? flowWrap(withSeps(line), CONTENT_W, 10, 6) : null
    const genres = has('info') && genreList().length ? flowWrap(withSeps(genreList()), CONTENT_W, 5, 6) : null
    const scores = apart && f.lead ? flowWrap(withSeps(f.all.slice(0, f.lead)), CONTENT_W, 10, 6) : null
    const pH = plot() ? plotH() : 0
    const labelH = has('release') && release() ? releaseH() : 0
    const factsH = (info ? info.h : 0) + (genres ? genres.h : 0)
    const logoBox = makdLogoBox(labelH, factsH + (scores ? scores.h : 0), pH)
    let at
    if (tree()) {
      const logoSize = logoFit(logoBox).size
      at = treeSpots({
        logo: logoSrc() ? [logoSize.w, logoSize.h] : title() ? [titleBox().w, titleBox().h] : [0, 0],
        release: [CONTENT_W, labelH],
        info: [Math.max(info ? info.w : 0, genres ? genres.w : 0), factsH],
        ratings: scores ? [scores.w, scores.h] : [0, 0],
        overview: [CONTENT_W, pH],
        buttons: [makdButtons(0, playW(), external()).w, BUTTON_H],
        dots: treeBars() ? treeDotsSize(true, count()) : [dotsN() * 20, 10],
      })
    } else {
      const L = makdLeft(cfg().left)
      const stack = makdStack(barH(), labelH, factsH, pH)
      at = {
        logo: { x: L, y: stack.logoBottom },
        release: { x: L, y: stack.labelY },
        info: { x: L, y: stack.infoY },
        overview: { x: L, y: stack.plotY },
        buttons: { x: L, y: stack.btnY },
        dots: makdDotsSpot(barH(), dotsN()),
        cards: [],
      }
    }
    const spot = (id) => at[id] || NOWHERE
    const infoY = spot('info').y
    const genresY = infoY + (info ? info.h : 0)

    const texts = []
    const seps = []
    const marks = []
    const badges = []
    let ratingsAt = spot(apart ? 'ratings' : 'info')
    const place = (flow, left, topY, k) =>
      flow.items.forEach((p) => {
        const x = left + p.x
        const py = topY + p.y
        if (p.kind === 'sep') seps.push({ k: k + p.k, x: x + 5 - 10 / 3, y: py + 5 - 10 / 3 })
        else if (p.kind === 'ratings') ratingsAt = { x, y: py }
        else if (p.kind === 'stars') {
          marks.push({ k: 'stars', x, y: py, w: 28, h: 28, src: 'icons/star.webp', c: '#f2b01eff' })
          texts.push({ k: k + p.k, x: x + 31.5, y: py + 0.5, t: p.t, f: p.f, c: '#ffffffff' })
        } else if (p.kind === 'critic') {
          const w = p.ratio > 1 ? 18 : 18 * p.ratio
          const h = p.ratio > 1 ? 18 / p.ratio : 18
          marks.push({ k: 'critic', x: x + (18 - w) / 2, y: py + 4.5 + (18 - h) / 2, w, h, src: p.src, c: '#ffffffff' })
          texts.push({ k: k + p.k, x: x + 23, y: py, t: p.t, f: p.f, c: '#ffffffff' })
        } else if (p.kind === 'age') {
          badges.push({ k: 'age', x, y: py, w: p.w, h: LINE })
          texts.push({ k: k + p.k, x: x + 10, y: py, t: p.t, f: p.f, c: '#000000ff' })
        } else texts.push({ k: k + p.k, x, y: py, t: p.t, f: p.f, c: '#ffffffff' })
      })
    if (info) place(info, spot('info').x, infoY, 'i')
    if (genres) place(genres, spot('info').x, genresY, 'g')
    if (scores) place(scores, spot('ratings').x, spot('ratings').y, 'r')

    const btnY = spot('buttons').y
    const btn = makdButtons(spot('buttons').x, playW(), external())
    const ring = (k, x, w, r) => ({ k, x: x - RING, y: btnY - RING, w: w + RING * 2, h: 50 + RING * 2, r })
    const rings = [ring('info', btn.info, 50, 31)]
    if (!external()) rings.push(ring('play', btn.play, playW(), 14), ring('favorite', btn.favorite, 50, 31))
    return {
      logo: spot('logo'),
      logoBox,
      label: spot('release'),
      plot: spot('overview'),
      dots: spot('dots'),
      arrows: at.arrows,
      cards: at.cards,
      spots: at,
      ratingsAt,
      texts,
      seps,
      marks,
      badges,
      btnX: btn.info,
      btnY,
      playX: btn.play,
      favX: btn.favorite,
      rings,
    }
  })
  const logo = createMemo(() => {
    const l = lay()
    const { size, shown } = logoFit(l.logoBox)
    return { w: size.w || 1, h: size.h || 1, y: l.logo.y - size.h, a: shown ? 1 : 0.001 }
  })
  const dots = createMemo(() => {
    const n = dotsN()
    const l = lay()
    if (!n || !l.spots.dots || treeBars()) return []
    const on = activeDotIndex(cur(), count())
    const out = []
    for (let i = 0; i < n; i++) out.push({ k: i, x: l.dots.x + i * 20 + 5, on: i === on })
    return out
  })
  // The bar's own arrows sit at its right edge halfway down, and a tree's pair where the tree puts it
  const arrowsAt = () => (pair() && lay().arrows) || { x: MAKD_ARROWS.x, y: Math.round(fullH() / 2) - 35 }
  const arrowsOn = () => count() > 1 && focused() && !active()

  // Each slide's text fades in afresh and its logo settles. Play and Favorite go away on a list title,
  // so focus moves to Info first.
  const slideChanged = (it) => {
    if (!it) return
    if (isExternalItem(it)) setBtn('info')
    const slot = top() === 'a' ? 'b' : 'a'
    const layer = layers[slot]
    if (layer) layer.play(slideArt(it, { maxWidth: 1920, quality: 85 }), perfTier() === 'high')
    setTop(slot)
    if (slide) {
      slide.alpha = 0
      ease(slide, 'alpha', 1, APPEAR)
    }
    if (logoFade) {
      logoFade.alpha = 0.7
      ease(logoFade, 'alpha', 1, BRIGHTEN)
    }
  }
  // The art underneath is covered once the new one has settled, so it stops costing a draw.
  const onLayerSettled = (slot) => {
    if (slot !== top()) return
    const under = layers[slot === 'a' ? 'b' : 'a']
    if (under) under.hide()
  }
  const toggleFavorite = () => {
    const it = item()
    if (!it.Id) return
    const id = it.Id
    const next = !isFav()
    setFavorites({ ...favorites(), [id]: next })
    ;(getApiForItem(it) || api).setFavorite(id, next).catch(() => {
      setFavorites({ ...favorites(), [id]: !next })
    })
  }

  onMount(() => {
    facesReady(ARCHIVO).then(() => setFontsIn(fontsIn() + 1))
  })

  // A click on a button picks it, and the Enter that follows the click presses it.
  // Focus that comes to the bar with the click lands on that button rather than on Info.
  let landOn = 'info'
  const clickBtn = (id) => {
    if (!bar._focused) landOn = id
    setBtn(id)
    pointerFocus(bar.root)
    return true
  }

  return (
    <view
      ref={(n) => {
        bar.root = n
        n.trailer = trailer
        if (props.ref) props.ref(n)
      }}
      width={1920}
      height={fullH()}
      // A tree's height cuts the art off at the bar's bottom edge
      clipping={fullH() < 1080}
      alpha={props.alpha === undefined ? 1 : props.alpha}
      // A click on the banner opens its title (app/pointer.js). The bar spans the screen under
      // Home's rows, so hovering it doesn't take focus from them.
      onPointerClick={(n) => {
        pointerFocus(n)
        return true
      }}
      onFocusChanged={onFocusChanged}
      onLeft={() => {
        // A tree without buttons pages the slides as the Moonfin bar does
        if (!has('buttons')) return onLeft()
        // Over a full screen trailer the first press ends it and brings the bar back.
        if (active()) {
          trailer.dismiss()
          return true
        }
        const at = order().indexOf(focusId())
        if (at > 0) setBtn(order()[at - 1])
        else if (navOnLeft()) focusNav()
        else go(-1, true)
        return true
      }}
      onRight={() => {
        if (!has('buttons')) {
          go(1)
          return true
        }
        if (active()) {
          trailer.dismiss()
          return true
        }
        const at = order().indexOf(focusId())
        if (at >= 0 && at < order().length - 1) setBtn(order()[at + 1])
        else go(1)
        return true
      }}
      onEnter={(e) => {
        if (!has('buttons')) return onEnter(e)
        // A held OK would press the button again on every repeat.
        if ((e && e.repeat) || held) return true
        held = true
        const it = item()
        const id = focusId()
        if (id === 'favorite') toggleFavorite()
        else if (it.Id) {
          trailer.stop()
          if (id === 'play' && props.onBarPlay) props.onBarPlay(it)
          else if (props.onBarInfo) props.onBarInfo(it)
        }
        return true
      }}
      onEnterRelease={() => {
        held = false
        if (!has('buttons')) return onEnterRelease()
      }}
    >
      <view width={1920} height={1080} transition={FADE} alpha={active() ? 0 : 1}>
        <MakdLayer ref={(h) => (layers.a = h)} which="a" zIndex={top() === 'a' ? 2 : 1} onSettled={onLayerSettled} />
        <MakdLayer ref={(h) => (layers.b = h)} which="b" zIndex={top() === 'b' ? 2 : 1} onSettled={onLayerSettled} />
        <Show
          when={isRoku()}
          fallback={
            <view zIndex={3}>
              <Scrim texture={cfg().overlay} />
            </view>
          }
        >
          <RokuOverlay tint={cfg().tint} opacity={cfg().opacity} page={cfg().page} />
        </Show>
      </view>

      <view transition={FADE} alpha={active() ? 0 : 1}>
        <TreeCards cards={lay().cards} />
        <view ref={slide}>
          <view ref={logoFade}>
            <view
              x={lay().logo.x}
              y={logo().y}
              width={logo().w}
              height={logo().h}
              src={logoSrc() || undefined}
              alpha={logo().a}
              onEvent={{
                loaded: (_, e) => {
                  const d = e && e.dimensions
                  if (d && d.w && d.h) setLogoNat({ src: untrack(logoSrc), w: d.w, h: d.h })
                },
                failed: () => setBrokenLogo(untrack(item).Id),
              }}
            />
          </view>
          <text
            x={lay().logo.x}
            y={lay().logo.y}
            mountY={1}
            fontFamily={face('noto', 400, title())}
            fontSize={80}
            letterSpacing={themeSpacing()}
            lineHeight={88}
            maxWidth={883.2}
            maxLines={2}
            color="#ffffffff"
            onEvent={{ loaded: (_, e) => tree() && e && e.dimensions && e.dimensions.h && setTitleBox({ w: e.dimensions.w, h: e.dimensions.h }) }}
          >
            {breakable(title())}
          </text>
          <NewReleaseLabel
            x={lay().label.x}
            y={lay().label.y}
            kind={has('release') ? rel().kind : ''}
            season={rel().season}
            episode={rel().episode}
            first={rel().first}
            count={rel().count}
            unstarted={rel().unstarted}
            tagline={rel().tagline}
            ink="#ffffffff"
            onSize={setReleaseH}
          />
          <view>
            <Show when={cfg().mdb && item().Id && (has('info') || has('ratings'))}>
              <RatingsRow
                x={lay().ratingsAt.x}
                y={lay().ratingsAt.y}
                item={item()}
                compact
                surface="mediaBar"
                labels={false}
                badges={false}
                font="archivo"
                maxW={RATINGS_W}
                zoom={0.83}
                onLayout={setRatings}
              />
            </Show>
          </view>
          <view>
            <For each={lay().badges}>{(b) => <view x={b.x} y={b.y} width={b.w} height={b.h} borderRadius={5} color="#ffffffcc" />}</For>
          </view>
          <view>
            <For each={lay().marks}>{(m) => <view x={m.x} y={m.y} width={m.w} height={m.h} src={m.src} color={m.c} />}</For>
          </view>
          <view>
            <For each={lay().seps}>{(d) => <view x={d.x} y={d.y} width={6.67} height={6.67} borderRadius={3.33} color="#ffffff8c" />}</For>
          </view>
          <view>
            <For each={lay().texts}>
              {(t) => (
                <text x={t.x} y={t.y} fontFamily={t.f} fontSize={20} lineHeight={27} letterSpacing={themeSpacing()} color={t.c}>
                  {t.t}
                </text>
              )}
            </For>
          </view>
          <text
            x={lay().plot.x}
            y={lay().plot.y}
            fontFamily={face('noto', 400, plot())}
            fontSize={20}
            letterSpacing={themeSpacing()}
            lineHeight={27}
            maxWidth={883.2}
            maxLines={3}
            color="#ffffffff"
            onEvent={{ loaded: (_, e) => e && e.dimensions && e.dimensions.h && setPlotH(e.dimensions.h) }}
          >
            {breakable(plot())}
          </text>
        </view>

        <view
          x={lay().btnX}
          y={lay().btnY}
          width={50}
          height={50}
          borderRadius={25}
          color="#00000073"
          border={{ width: 1, color: hex('#ffffff59') }}
          alpha={has('buttons') ? 1 : 0}
          onPointerClick={() => clickBtn('info')}
        >
          <view x={14} y={14} width={22} height={22} src="icons/infoOutline.webp" color="#ffffffff" />
        </view>
        <view
          x={lay().playX}
          y={lay().btnY}
          width={playW()}
          height={50}
          borderRadius={8}
          color="#ffffffff"
          alpha={external() || !has('buttons') ? 0 : 1}
          onPointerClick={() => clickBtn('play')}
        >
          <view x={12.6} y={14} width={22} height={22} src="icons/play_arrow.webp" color="#000000ff" />
          <text x={40.6} y={16} fontFamily={playFont} fontSize={18} lineHeight={18} letterSpacing={themeSpacing()} color="#000000ff">
            {playLabel}
          </text>
        </view>
        <view
          x={lay().favX}
          y={lay().btnY}
          width={50}
          height={50}
          borderRadius={25}
          color="#00000073"
          border={{ width: 1, color: hex(isFav() ? '#ff4d4d99' : '#ffffff59') }}
          alpha={external() || !has('buttons') ? 0 : 1}
          onPointerClick={() => clickBtn('favorite')}
        >
          <view
            x={14}
            y={14}
            width={22}
            height={22}
            src={isFav() ? 'icons/favorite.webp' : 'icons/favorite_border.webp'}
            color={isFav() ? '#ff4d4dff' : '#ffffffff'}
          />
        </view>
        <view>
          <For each={lay().rings}>
            {(r) => (
              <view
                x={r.x}
                y={r.y}
                width={r.w}
                height={r.h}
                borderRadius={r.r}
                color="#00000000"
                border={{ width: 3, color: 0xffffffff }}
                alpha={r.k === focusId() ? 1 : 0}
              />
            )}
          </For>
        </view>
      </view>

      <view transition={FADE} alpha={active() ? 0 : 1}>
        {/* By position, so a dot that stays eases between on and off. */}
        <Index each={dots()}>
          {(d) => (
            <view
              x={d().x}
              y={lay().dots.y}
              width={10}
              height={10}
              borderRadius={5}
              color={d().on ? '#ffffffff' : '#cecece99'}
              scale={d().on ? 1.7 : 1}
              transition={{
                color: { duration: 500, easing: 'ease-in-out' },
                scale: { duration: 500, easing: 'cubic-bezier(0.4, 0, 0.2, 1)' },
              }}
            />
          )}
        </Index>
        <Show when={treeBars()}>
          <TreeDots bars count={count()} cur={cur()} x={lay().dots.x} y={lay().dots.y} scale={1} alpha={lay().spots.dots ? 1 : 0} />
        </Show>
      </view>

      <view transition={FADE} alpha={arrowsOn() ? 1 : 0}>
        <view
          x={arrowsAt().x}
          y={arrowsAt().y}
          width={70}
          height={70}
          borderRadius={35}
          color="#0a0c126b"
          border={{ width: 1, color: hex('#ffffff47') }}
          onPointerClick={() => {
            pointerFocus(bar.root)
            go(-1, true)
          }}
        >
          <view x={15} y={15} width={40} height={40} src="icons/chevron_left.webp" color="#ffffffff" />
        </view>
        <view
          x={arrowsAt().x + MAKD_ARROWS.step}
          y={arrowsAt().y}
          width={70}
          height={70}
          borderRadius={35}
          color="#0a0c126b"
          border={{ width: 1, color: hex('#ffffff47') }}
          onPointerClick={() => {
            pointerFocus(bar.root)
            go(1)
          }}
        >
          <view x={15} y={15} width={40} height={40} src="icons/chevron_right.webp" color="#ffffffff" />
        </view>
      </view>
    </view>
  )
}
