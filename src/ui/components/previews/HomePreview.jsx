import { For, Show, createMemo, createSignal } from 'solid-js'
import { Dynamic } from '@solidtv/solid'
import { homeBackdropStyle } from '../../../utils/homeBackdropStyle.js'
import Tabline from '../nav/Tabline.jsx'
import Atlas from '../nav/Atlas.jsx'
import TopBar from '../nav/TopBar.jsx'
import Reel from '../nav/Reel.jsx'
import Mosaic from '../nav/Mosaic.jsx'
import Sidebar from '../nav/Sidebar.jsx'
import BackdropLayer from '../shell/BackdropLayer.jsx'
import SeasonalTheme from '../shell/SeasonalTheme.jsx'
import { rowTypesOf } from '../../../utils/homeRowTypes.js'
import { barComponent } from '../home/bars.js'
import { barShare } from '../home/barTree.js'
import { barBand, barPeek, barRowsMargin } from '../home/rowStack.js'
import PreviewRows, { rowsFor } from './PreviewRows.jsx'
import { SAMPLE_RATINGS } from './sampleRatings.js'
import { TriedContext } from './tried.js'
import { barFallback } from './mediaBarKit.js'
import { sampleSlides } from './mediaBarMath.js'
import { previewPalette } from './palette.js'
import { adaptItem } from './previewData.js'
import { navbarFallback, homeRowsFallback } from './homeFallback.js'
import { BleedContext, scaleBleed, useBleed, wholeScreen } from './bleed.js'
import { Ground } from './Scenery.jsx'

// The Home previews on the 960 by 540 design screen, by [pick].kind:
// - home: the navbar where it's set over the rows, with the backdrop Home would draw. [pick]
//   carries railOpen and atUiScale, and [homeRows] Home's own rows.
// - navbar: the wizard's navbar at pick.position.
// - mediaBar: the media bar as pick.mode, or by the theme's pick.tree, with the rows Home has under it
//   and the navbar over it. pick.focusKey is the setting being looked at.
// - rows: the wizard's rows without a navbar. pick.lit draws the first card focused.
// - navOnly: the navbar alone, for one of the app's own screens drawn under it.
// The navs, bars and rows are the app's own at the TV's size scaled by half, handed the settings being tried.
// They keep the TV's width while a UI scale is being tried.
const NAVS = { left: { reel: Reel, mosaic: Mosaic, classic: Sidebar }, top: { tabline: Tabline, atlas: Atlas, classic: TopBar } }

export default function HomePreview(props) {
  const bleed = useBleed()
  const [held, setHeld] = createSignal(null)
  const p = () => props.pick || {}
  // With the media bar off, Home is its rows.
  const kind = () => (p().kind === 'mediaBar' && p().mode === 'off' ? 'home' : p().kind || 'home')
  const s = createMemo(() => {
    const at = kind() === 'navbar' ? p().position : kind() === 'rows' ? 'top' : null
    return at ? { ...props.s, navbarPosition: at } : props.s
  })
  const t = createMemo(() => previewPalette(s()))
  const items = () => props.items || []
  const rows = createMemo(() => rowsFor(props.homeRows, props.items))
  const left = () => s().navbarPosition === 'left'
  const barOn = () => kind() === 'mediaBar'
  const live = () => (barOn() ? items().length : rows().length) > 0
  // Bookshelf draws no release labels, so its books keep their order.
  const slides = createMemo(() => (barOn() ? sampleSlides(items().map((item) => item.raw), p().mode === 'bookshelf' ? { ...s(), mediaBarNewReleaseBanner: false } : s(), p().focusKey) : null))
  const peek = createMemo(() => (barOn() && live() ? barPeek(rows()[0], s(), rowTypesOf(s()), p().mode) : 0))
  const band = createMemo(() => (barOn() ? barBand(p().mode, barShare(p().tree), peek(), left()) : null))
  const zoom = () => (kind() === 'home' && p().atUiScale ? Number(s().uiScale) || 1 : 1)
  const nav = createMemo(() => {
    if (kind() === 'rows' || !live()) return null
    const styles = left() ? NAVS.left : NAVS.top
    return styles[left() ? s().sidebarStyle : s().topNavbarStyle] || styles.classic
  })
  const whole = createMemo(() => wholeScreen(bleed()))
  const grounded = () => live() && kind() !== 'navOnly'
  const seasonal = () => kind() === 'home' && live() && !!p().seasonal
  const backdrop = createMemo(() => {
    // Of the bars, only Aya leaves the page's backdrop in sight, and it shows the slide's.
    const aya = barOn() && p().mode === 'aya'
    const placement = (kind() === 'home' || aya) && live() ? homeBackdropStyle(s()) : 'off'
    if (placement === 'off') return { url: '', placement }
    if (aya) return { url: (slides().items[0] && adaptItem(slides().items[0]).backdropUrl) || '', placement }
    // The first title with a backdrop, so the placement shows even when the first card has none.
    const url = rows()[0].items.reduce((found, item) => found || adaptItem(item).backdropUrl, '') || items().reduce((found, item) => found || item.backdropUrl, '')
    return { url: url || '', placement }
  })
  // The drawn stand-ins while the sample items load, on a 320 by 200 box, or 320 by 140 for a bar.
  const fallback = createMemo(() => {
    if (live()) return []
    if (barOn()) return barFallback(p().mode, t())
    if (kind() === 'home' || kind() === 'navbar') return navbarFallback(left() ? 'left' : 'top', t())
    return kind() === 'rows' ? homeRowsFallback(s().homeRowsStyle !== 'v1', t()) : []
  })
  return (
    <view width={960} height={540}>
      <view x={barOn() ? 0 : 48} y={barOn() ? 60 : 0} scale={barOn() ? 3 : 2.7} pivot={0} width={320} height={barOn() ? 140 : 200} clipping>
        <For each={fallback()}>
          {(b) => <view x={b.x} y={b.y} width={b.w} height={b.h} borderRadius={b.r} alpha={b.a == null ? 1 : b.a} src={b.src || undefined} color={b.src ? '#ffffffff' : b.c} />}
        </For>
      </view>
      <view>
        <Show when={grounded()}>
          <Ground color={t().background} />
        </Show>
      </view>
      <view>
        <Show when={backdrop().url}>
          <view x={whole().x} y={whole().y} scale={whole().scale / 2} pivot={0} width={1920} height={1080}>
            <BackdropLayer url={backdrop().url} placement={backdrop().placement} blur={s().backdropBlurHome} bg={t().background} scrim={t().scrim} instant />
          </view>
        </Show>
      </view>
      <view scale={0.5} pivot={0} width={1920} height={1080}>
        <Show when={barOn() && live()}>
          <TriedContext.Provider value={{ all: s, ratings: SAMPLE_RATINGS, releases: () => slides().releases }}>
            <Dynamic component={barComponent(p().mode, p().tree)} items={slides().items} rowPeek={peek()} tree={p().tree} />
          </TriedContext.Provider>
        </Show>
      </view>
      <view scale={zoom() / 2} pivot={0} width={1920} height={1080}>
        <Show when={live() && kind() !== 'navOnly' && !(band() && band().y >= 1080)}>
          <PreviewRows
            s={s()}
            rows={rows()}
            focus={t().focusBorderColor}
            depth={(1080 + bleed().b * 2) / zoom()}
            band={band()}
            firstMargin={barOn() ? barRowsMargin(p().mode, peek()) : 40}
            lit={kind() === 'home' || !!p().lit}
            onHeld={setHeld}
          />
        </Show>
      </view>
      <view x={whole().x} y={whole().y} scale={whole().scale / 2} pivot={0} width={1920} height={1080}>
        <Show when={seasonal()}>
          <SeasonalTheme layer="particles" on prefs={s()} />
        </Show>
      </view>
      <view scale={zoom() / 2} pivot={0} width={1920} height={1080}>
        <view>
          <Show when={seasonal()}>
            <SeasonalTheme layer="follower" on prefs={s()} held={held()} />
          </Show>
        </view>
        <view>
          <Show when={nav()}>
            <BleedContext.Provider value={() => scaleBleed(bleed(), 1 / zoom())}>
              <Dynamic component={nav()} preview={s()} opened={!!p().railOpen} />
            </BleedContext.Provider>
          </Show>
        </view>
      </view>
    </view>
  )
}
