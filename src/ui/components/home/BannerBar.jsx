import { For, Show, createMemo, createSignal, untrack } from 'solid-js'
import NewReleaseLabel from './NewReleaseLabel.jsx'
import RatingsRow from './RatingsRow.jsx'
import { cssShift, fontFor, themeSpacing } from '../../text.js'
import { theme, navOnLeft } from '../../theme.js'
import { perfTier } from '../../tier.js'
import { formatDuration } from '../../../utils/helpers.js'
import { seerrThumbUrl } from '../../../utils/tmdbThumb.js'
import { isMdblistEnabled } from '../../../services/mdblistApi.js'
import { useTried } from '../previews/tried.js'
import { createBarContext } from './barContext.js'
import { createSlideshow } from './slideshow.js'
import { roundedZoom } from './zoomShader.js'
import { glowOf, imageOf, logoOf, releaseOf, toNum } from './barKit.js'
import { placeBar } from './barTree.js'
import { lookOf } from './barLooks.js'
import { CONTENT, DOTS, LOGO_H, LOGO_W, META_BELOW, META_LH, TITLE_LH, bannerCard, bannerDots, bannerStack } from './bannerLayout.js'
import { TreeButtons, TreeCards, TreeDots, TreeExtras, createLookTree, createTreeButtons, createTreeExtras, treeDotsSize } from './TreePieces.jsx'
import { pointerFocus } from '../../../app/pointer.js'

// The Banner media bar: a card across the top with Home's rows under it. The slide's banner art
// shows whole over a blurred copy of itself, or else its backdrop with the logo or title over it.
// Trailers don't play here. A theme's tree with the banner look (`tree`) places the pieces where
// barLooks.js says, and draws the ones Banner has none of as TreePieces.jsx does.

const EMPTY = {}
const NOWHERE = { x: 0, y: 0 }
const SHIFT = { title: cssShift(46), meta: cssShift(20) }
const COVER = { resizeMode: { type: 'cover' } }
const RING_FADE = { alpha: { duration: 180, easing: 'ease' } }
const DOT_T = { duration: 250, easing: 'ease' }
const TITLE_SHADOW = { color: '#000000cc', x: 0, y: 2, blur: 12 }
const META_SHADOW = { color: '#000000cc', x: 0, y: 1, blur: 8 }

const bannerUrlOf = (item) => {
  if (item._external) return seerrThumbUrl(item) || ''
  return item.ImageTags && item.ImageTags.Banner ? imageOf(item, 'Banner', { maxWidth: 1280, tag: item.ImageTags.Banner }) : ''
}

const metaOf = (item) => {
  const parts = []
  if (item.ProductionYear) parts.push(String(item.ProductionYear))
  if (item.Type !== 'Series' && item.RunTimeTicks) {
    const dur = formatDuration(item.RunTimeTicks)
    if (dur && dur !== '0m') parts.push(dur)
  }
  if (item.OfficialRating) parts.push(item.OfficialRating)
  return parts.join('  ·  ')
}

export default function BannerBar(props) {
  const tried = useTried()
  const { bar, relVer } = createBarContext(props)
  let buttons
  const slides = createSlideshow(bar, props, {
    fresh: () => setBrokenLogo(''),
    moved: (it) => buttons.slide(it),
    focus: (on) => buttons.focus(on),
  })
  const { cur, count, focused, onFocusChanged } = slides
  const [failedBanner, setFailedBanner] = createSignal('')
  const [art, setArt] = createSignal(null)
  const [logo, setLogo] = createSignal(null)
  const [brokenLogo, setBrokenLogo] = createSignal('')
  const [labelH, setLabelH] = createSignal(0)
  const [ratingsH, setRatingsH] = createSignal(0)
  const [ratingsW, setRatingsW] = createSignal(0)
  const { tree, has, own, height, slideArt, otherMarks } = createLookTree(props, 'banner')
  const treeBars = () => otherMarks('dots') === 'bars'

  const cfg = createMemo(() => {
    const s = tried.all()
    const t = theme()
    const glow = t.focusGlow.length ? t.focusGlow : [{ color: t.accentA(0.4), x: 0, y: 0, blur: 30, spread: 0 }]
    return {
      left: navOnLeft(s),
      mdb: isMdblistEnabled(s, 'mediaBar'),
      ring: { width: 4, color: toNum(t.focus) },
      glowA: glowOf(glow[0]),
      glowB: glowOf(glow[1]),
      shadeL: t.scrim.slice(0, 7) + 'e6',
      shadeR: t.scrim.slice(0, 7) + '00',
      onBg: t.onBackground,
      meta: t.os(0.75),
      dot: t.os(0.4),
      // The blur roughly doubles the slowest paint of a slide change on a weaker TV, so the
      // slowest tier leaves the blurred copy out.
      blur: perfTier() !== 'low',
      spacing: themeSpacing(),
      // The pixel theme squares the card.
      radius: t.isPixel ? 0 : 27,
      inner: t.isPixel ? 0 : 23,
    }
  })
  const item = createMemo(() => (props.items || [])[cur()] || EMPTY)
  buttons = createTreeButtons(bar, props, slides, item, () => own('buttons'))
  // Banner draws its own facts line and ratings, so the overview is the only extra the tree adds
  const extras = createTreeExtras(item, (id) => id === 'overview' && own(id))
  const card = createMemo(() => bannerCard(cfg().left, height()))
  // The padding box inside the 4px border, where the art and the content sit.
  const inner = () => card().inner
  const banner = createMemo(() => {
    const it = item()
    if (!it.Id || failedBanner() === it.Id) return ''
    return bannerUrlOf(it)
  })
  const backdrop = () => (banner() ? '' : slideArt(item(), { maxWidth: 1920, quality: 85 }))
  // The server blurs the copy that fills around the art.
  const fill = () => {
    if (!banner() || !cfg().blur) return ''
    return /\/Images\/Banner/.test(banner()) ? banner() + '&blur=16' : banner()
  }
  // The art is contained and centered.
  const artBox = createMemo(() => {
    const a = art()
    const { w, h } = inner()
    if (!a || a.src !== banner()) return { x: 0, y: 0, w, h, shown: false }
    const s = Math.min(w / a.w, h / a.h)
    return { x: (w - a.w * s) / 2, y: (h - a.h * s) / 2, w: a.w * s, h: a.h * s, shown: true }
  })
  const logoSrc = () => (banner() || item().Id === brokenLogo() ? '' : logoOf(item()))
  const logoBox = createMemo(() => {
    const l = logo()
    if (!l || l.src !== logoSrc()) return { w: LOGO_W, h: LOGO_H, y: 0, shown: false }
    const s = Math.min(LOGO_W / l.w, LOGO_H / l.h)
    return { w: l.w * s, h: l.h * s, y: (LOGO_H - l.h * s) / 2, shown: true }
  })
  const title = () => (banner() || logoSrc() ? '' : item().Name || '')
  const meta = () => (has('info') ? metaOf(item()) : '')
  const rel = createMemo(() => {
    relVer()
    return has('release') ? releaseOf(bar, item().Id) : EMPTY
  })
  const headH = () => (logoSrc() ? LOGO_H : title() ? TITLE_LH : 0)
  const dotStrip = createMemo(() => bannerDots(count(), cur()))
  // The content stacks up from the bottom: the ratings, the meta line, the release label, then the
  // logo or title. Under a tree each one goes where the tree places it in the art's box.
  const stack = createMemo(() => {
    const t = tree()
    if (!t) {
      const at = bannerStack(inner().h, ratingsH(), meta() ? META_LH : 0, labelH(), headH())
      return { x: CONTENT.x, ratings: { x: 0, y: at.ratingsY }, meta: { x: 0, y: at.metaY }, label: { x: 0, y: at.labelY }, head: { x: 0, y: at.headY }, cards: [] }
    }
    const measure = (id, W) => {
      if (id === 'logo') return headH() ? [Math.min(W, logoSrc() ? logoBox().w : W), headH()] : [0, 0]
      if (id === 'release') return [W, labelH()]
      if (id === 'info') return meta() ? [W, META_LH + META_BELOW] : [0, 0]
      if (id === 'ratings') return has('ratings') && ratingsH() ? [Math.min(W, ratingsW()), ratingsH()] : [0, 0]
      if (id === 'dots') return treeBars() ? treeDotsSize(true, count()) : [dotStrip().w, DOTS.h]
      if (id === 'buttons') return item().Id ? buttons.size(W) : [0, 0]
      return extras.size(id, W) || [0, 0]
    }
    const laid = placeBar(t, { width: inner().w, height: inner().h, pair: false, measure, look: lookOf('banner', { frame: inner() }) })
    const spot = (id) => laid.blocks[id] || null
    return { x: 0, ratings: spot('ratings'), meta: spot('info'), label: spot('release'), head: spot('logo'), dots: spot('dots'), cards: laid.cards, blocks: laid.blocks }
  })
  const at = (id) => stack()[id] || NOWHERE
  const treeAt = (id) => stack().blocks && stack().blocks[id]
  const dotsAt = () => (tree() ? stack().dots : { x: inner().w - DOTS.x - dotStrip().w, y: DOTS.y })
  const dots = createMemo(() => {
    const strip = dotStrip()
    const from = dotsAt()
    if (!from || treeBars()) return { keys: [], map: {} }
    const map = {}
    strip.keys.forEach((k) => (map[k] = { ...strip.map[k], x: from.x + strip.map[k].x }))
    return { keys: strip.keys, map, y: from.y }
  })

  return (
    <view
      ref={(n) => {
        bar.root = n
        if (props.ref) props.ref(n)
      }}
      x={card().x}
      width={card().w}
      height={card().h}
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
      <view transition={RING_FADE} alpha={focused() ? 1 : 0}>
        <view
          width={card().w}
          height={card().h}
          borderRadius={cfg().radius}
          color="#00000000"
          shadow={cfg().glowB.shadow}
          alpha={cfg().glowB.on ? 1 : 0}
        />
        <view width={card().w} height={card().h} borderRadius={cfg().radius} color="#00000000" shadow={cfg().glowA.shadow} />
      </view>

      <view x={4} y={4} width={inner().w} height={inner().h} clipping>
        <view width={inner().w} height={inner().h} src={backdrop() || undefined} textureOptions={COVER} borderRadius={cfg().inner} />
        {/* The blurred copy fills the card at 110 percent, inside the card's rounded corners. */}
        <view width={inner().w} height={inner().h} src={fill() || undefined} textureOptions={COVER} shader={[roundedZoom(), { radius: cfg().inner, zoom: 1.1 }]} />
        <view
          x={artBox().x}
          y={artBox().y}
          width={artBox().w}
          height={artBox().h}
          src={banner() || undefined}
          alpha={artBox().shown ? 1 : 0.001}
          onEvent={{
            loaded: (node, e) => {
              const d = e && e.dimensions
              if (d && d.w && d.h) setArt({ src: untrack(banner), w: d.w, h: d.h })
            },
            // Art that won't load falls back to the backdrop, with the title back over it.
            failed: () => setFailedBanner(untrack(item).Id),
          }}
        />
        <view width={inner().w} height={inner().h} borderRadius={cfg().inner} colorLeft={cfg().shadeL} colorRight={cfg().shadeR} />
        <TreeCards cards={stack().cards} />

        <view x={stack().x}>
          <view
            x={at('head').x}
            y={at('head').y + logoBox().y}
            width={logoBox().w}
            height={logoBox().h}
            src={logoSrc() || undefined}
            alpha={logoBox().shown ? 1 : 0.001}
            onEvent={{
              loaded: (_, e) => {
                const d = e && e.dimensions
                if (d && d.w && d.h) setLogo({ src: untrack(logoSrc), w: d.w, h: d.h })
              },
              failed: () => setBrokenLogo(untrack(item).Id),
            }}
          />
          <text
            x={at('head').x}
            y={at('head').y + SHIFT.title}
            fontFamily={fontFor(title(), 'bold')}
            fontSize={46}
            lineHeight={48.3}
            letterSpacing={cfg().spacing}
            maxWidth={inner().w - 66}
            maxLines={1}
            color={cfg().onBg}
            textShadow={TITLE_SHADOW}
          >
            {title()}
          </text>
          <NewReleaseLabel
            x={at('label').x}
            y={at('label').y}
            kind={rel().kind}
            season={rel().season}
            episode={rel().episode}
            first={rel().first}
            count={rel().count}
            unstarted={rel().unstarted}
            tagline={rel().tagline}
            onSize={setLabelH}
          />
          <text
            x={at('meta').x}
            y={at('meta').y + SHIFT.meta}
            fontFamily={fontFor(meta(), 'bold')}
            fontSize={20}
            lineHeight={33}
            letterSpacing={cfg().spacing}
            color={cfg().meta}
            textShadow={META_SHADOW}
          >
            {meta()}
          </text>
          <view x={at('ratings').x} y={at('ratings').y} alpha={!tree() || stack().ratings ? 1 : 0}>
            <Show when={item().Id && has('ratings')}>
              <RatingsRow
                item={item()}
                compact
                labels={false}
                badges={false}
                surface="mediaBar"
                pluginEnabled={cfg().mdb}
                maxW={inner().w - 66}
                onLayout={(box) => {
                  setRatingsH(box && !box.empty ? box.h : 0)
                  setRatingsW(box && !box.empty ? box.w : 0)
                }}
              />
            </Show>
          </view>
          <Show when={tree()}>
            <TreeExtras e={extras} at={treeAt} items={props.items} />
            <TreeButtons b={buttons} x={(treeAt('buttons') || NOWHERE).x} y={(treeAt('buttons') || NOWHERE).y} scale={1} alpha={treeAt('buttons') ? 1 : 0} />
          </Show>
        </view>

        <view y={dots().y}>
          {/* Keyed by slide, so a dot slides along with the window. */}
          <For each={dots().keys}>
            {(k) => {
              const d = () => dots().map[k] || EMPTY
              return (
                <view
                  transition={{ x: DOT_T, width: DOT_T }}
                  x={d().x}
                  width={d().w}
                  height={10}
                  borderRadius={5}
                  color={d().on ? cfg().onBg : cfg().dot}
                />
              )
            }}
          </For>
        </view>
        <Show when={treeBars() && count() > 1}>
          <TreeDots bars count={count()} cur={cur()} x={(dotsAt() || NOWHERE).x} y={(dotsAt() || NOWHERE).y} scale={1} alpha={dotsAt() ? 1 : 0} />
        </Show>
      </view>

      <view
        width={card().w}
        height={card().h}
        borderRadius={cfg().radius}
        color="#00000000"
        border={cfg().ring}
        transition={RING_FADE}
        alpha={focused() ? 1 : 0}
      />
    </view>
  )
}
