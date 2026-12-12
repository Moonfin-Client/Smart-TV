import $L from '../../services/i18n.js'
import { For, Show, createEffect, createMemo, createSignal, on, onMount } from 'solid-js'
import Spinner from '../../ui/components/Spinner.jsx'
import { fontFor, textWidth } from '../../ui/text.js'
import { hex } from '../../ui/color.js'
import { navOnLeft } from '../../ui/theme.js'
import { focusNav } from '../../app/focus.js'
import { pointerFocus } from '../../app/pointer.js'
import { router } from '../../app/router.js'
import { fontsReady, navUser } from '../../ui/components/nav/navKit.js'
import { setNavFeatured } from '../../ui/components/nav/navEntries.js'
import * as settings from '../../state/settings.js'
import { getStore } from '../../state/store.js'
import { playRoute, routeForItem } from '../../state/libraryRoutes.js'
import { markHomeReady } from '../../utils/homeReady.js'
import { getImageUrl, getLogoUrl } from '../../utils/helpers.js'
import { getServerUrl } from '../../services/jellyfinApi.js'
import { kidsHaveGames, loadKeepWatching, loadKidsShows, loadNewKidsMovies } from '../../services/kidsShows.js'
import { KIDS_COLORS as K, kidsPickedIds, kidsRing } from '../../utils/kidsMode.js'
import { COVER, KidsFace, KidsPill, KidsProgress, hasProgress, kidsEdges, pillWidth, posterUrl } from './KidsParts.jsx'

// Home in Kids Mode: a hello, big buttons for My Shows, My Movies and My Games, one big card that
// picks up where the child left off, the newest movies, and their most watched shows as round faces.
// Laid out from a 1280 by 720 board at one and a half times.
const FACES = 6
const PILL_H = 96
const CARD_H = 360
const POSTER_W = 270
const GAP = 36
const FACE = 156
const WHITE = hex('#ffffffff')
const LOGO_FIT = { resizeMode: { type: 'contain', x: 0, y: 0.5 } }

const PILLS = [
  { route: '/kids/shows', label: () => $L('My Shows'), icon: 'icons/nav_tv_rounded.webp' },
  { route: '/kids/movies', label: () => $L('My Movies'), icon: 'icons/nav_movie_rounded.webp' },
  { route: '/kids/games', label: () => $L('My Games'), icon: 'icons/nav_sports_esports.webp', games: true },
]

// The episode's own picture, else a backdrop of it or its show, else its poster.
const cardPicture = (it) => {
  const server = it._serverUrl || getServerUrl()
  const tags = it.ImageTags || {}
  if (it.Type === 'Episode' && tags.Primary) return getImageUrl(server, it.Id, 'Primary', { maxWidth: 960, quality: 90, tag: tags.Primary })
  if (it.BackdropImageTags && it.BackdropImageTags.length) return getImageUrl(server, it.Id, 'Backdrop', { maxWidth: 960, quality: 80, tag: it.BackdropImageTags[0] })
  if (it.ParentBackdropItemId && it.ParentBackdropImageTags && it.ParentBackdropImageTags.length) {
    return getImageUrl(server, it.ParentBackdropItemId, 'Backdrop', { maxWidth: 960, quality: 80, tag: it.ParentBackdropImageTags[0] })
  }
  return posterUrl(it, 540)
}

export default function KidsHome(props) {
  const store = getStore()
  const user = navUser(store)
  const fonts = fontsReady()
  const [data, setData] = createSignal(null)
  const [zone, setZone] = createSignal('pills')
  const [cur, setCur] = createSignal(0)
  const [focused, setFocused] = createSignal(false)
  let root
  let loaded = false
  const active = () => (props.page ? props.page.active() : true)

  const load = async () => {
    const s = settings.all()
    const [keep, fresh, shows, games] = await Promise.all([
      loadKeepWatching().catch(() => null),
      loadNewKidsMovies(kidsPickedIds(s.kidsModeMovieIds)).catch(() => []),
      loadKidsShows(kidsPickedIds(s.kidsModeShowIds)).catch(() => []),
      kidsHaveGames(),
    ])
    setData({ keep, fresh, shows: shows.slice(0, FACES), games })
    if (!loaded) {
      loaded = true
      markHomeReady()
      if (active()) enter()
    } else clampFocus()
  }

  const layout = createMemo(() => {
    fonts()
    store.settingsVersion
    const d = data()
    if (!d) return null
    const e = kidsEdges()
    const w = 1920 - e.left - e.right
    let x = 1920 - e.right
    const pills = PILLS.filter((p) => !p.games || d.games)
      .map((p) => ({ ...p, text: p.label(), w: pillWidth(p.label(), PILL_H) }))
      .reverse()
      .map((p) => {
        x -= p.w
        const placed = { ...p, x }
        x -= 21
        return placed
      })
      .reverse()
    const midY = e.top + PILL_H + GAP
    const mid = []
    const posterRoom = d.fresh.length * (POSTER_W + GAP)
    if (d.keep) mid.push({ kind: 'card', item: d.keep, x: e.left, w: w - posterRoom })
    d.fresh.forEach((it, i) => mid.push({ kind: 'poster', item: it, x: 1920 - e.right - posterRoom + i * (POSTER_W + GAP) + GAP, w: POSTER_W }))
    if (!d.keep) mid.forEach((m, i) => (m.x = e.left + i * (POSTER_W + GAP)))
    const showsY = mid.length ? midY + CARD_H + GAP : midY
    const col = (w - (FACES - 1) * GAP) / FACES
    const faces = d.shows.map((it, i) => ({ item: it, x: e.left + i * (col + GAP) + (col - FACE) / 2, w: FACE, ring: kidsRing(i) }))
    return { e, pills, mid, midY, showsY, faces, nameW: pills.length ? pills[0].x - e.left - 36 : w }
  })

  const rowOf = (z) => (layout() ? { pills: layout().pills, mid: layout().mid, faces: layout().faces }[z] || [] : [])
  const isOn = (z, i) => focused() && zone() === z && cur() === i
  const go = (z, i) => {
    setZone(z)
    setCur(Math.max(0, Math.min(i, rowOf(z).length - 1)))
  }
  const firstContent = () => (rowOf('mid').length ? 'mid' : rowOf('faces').length ? 'faces' : 'pills')
  const enter = () => {
    go(firstContent(), 0)
    if (root) root.setFocus()
  }
  const clampFocus = () => {
    if (!rowOf(zone()).length) go(firstContent(), 0)
    else go(zone(), cur())
  }
  // The item in another row whose middle sits nearest this one's.
  const nearest = (z) => {
    const from = rowOf(zone())[cur()]
    const mid = from ? from.x + from.w / 2 : 0
    let best = 0
    rowOf(z).forEach((it, i) => {
      if (Math.abs(it.x + it.w / 2 - mid) < Math.abs(rowOf(z)[best].x + rowOf(z)[best].w / 2 - mid)) best = i
    })
    return best
  }
  const point = (z, i) => () => {
    go(z, i)
    pointerFocus(root)
    return true
  }

  const select = () => {
    const z = zone()
    const at = rowOf(z)[cur()]
    if (!at) return
    if (z === 'pills') return router.to(at.route)
    const [path, routeData] = at.kind === 'card' ? playRoute(at.item) : routeForItem(at.item)
    router.to(path, routeData)
  }

  onMount(() => {
    store.navSection = 'home'
    // Mosaic's Home tile shows the media bar's first title, which Kids Mode has none of.
    setNavFeatured([])
    load()
    if (root && active()) root.setFocus()
  })
  // Back from the player or a show, so Keep watching moves on.
  createEffect(
    on(
      active,
      (now) => {
        if (!now) return
        store.navSection = 'home'
        if (loaded) load()
      },
      { defer: true },
    ),
  )

  const card = () => (layout() && layout().mid.find((m) => m.kind === 'card')) || null
  const keep = () => (card() ? card().item : null)
  const logo = () => (keep() ? getLogoUrl(keep()._serverUrl || getServerUrl(), keep(), { maxWidth: 500 }) || '' : '')
  const keepTitle = () => (keep() ? (keep().Type === 'Episode' ? keep().SeriesName || keep().Name : keep().Name) || '' : '')
  const keepLeftW = () => (card() ? Math.round(card().w * 0.42) : 0)

  return (
    <view
      ref={root}
      width={1920}
      height={1080}
      color={K.background}
      onFocusChanged={setFocused}
      onLeft={() => {
        if (cur() > 0) go(zone(), cur() - 1)
        else if (navOnLeft()) focusNav()
        return true
      }}
      onRight={() => {
        go(zone(), cur() + 1)
        return true
      }}
      onUp={() => {
        const z = zone()
        if (z === 'pills') !navOnLeft() && focusNav()
        else if (z === 'mid') go('pills', 0)
        else go(rowOf('mid').length ? 'mid' : 'pills', rowOf('mid').length ? nearest('mid') : 0)
        return true
      }}
      onDown={() => {
        const z = zone()
        if (z === 'pills') go(firstContent(), 0)
        else if (z === 'mid' && rowOf('faces').length) go('faces', rowOf(z)[cur()].kind === 'card' ? 0 : nearest('faces'))
        return true
      }}
      onEnter={() => {
        select()
        return true
      }}
    >
      <Spinner x={928} y={508} size={64} alpha={data() ? 0 : 1} />
      <Show when={layout()} keyed>
        {(L) => (
          <view>
            <text
              x={L.e.left}
              y={L.e.top + 15}
              fontFamily={fontFor(user.name(), 'bold')}
              fontSize={54}
              lineHeight={66}
              maxWidth={L.nameW}
              contain="width"
              maxLines={1}
              color={K.text}
            >
              {user.name() ? $L('Hi, {name}!').replace('{name}', user.name()) : ''}
            </text>
            <For each={L.pills}>
              {(p, i) => <KidsPill x={p.x} y={L.e.top} w={p.w} h={PILL_H} icon={p.icon} label={p.text} focused={isOn('pills', i())} onPointerOver={point('pills', i())} />}
            </For>

            <For each={L.mid}>
              {(m, i) =>
                m.kind === 'card' ? (
                  <view x={m.x} y={L.midY} width={m.w} height={CARD_H} onPointerOver={point('mid', i())}>
                    <view width={m.w} height={CARD_H} borderRadius={48} color={K.play} />
                    <view
                      x={keepLeftW()}
                      width={m.w - keepLeftW()}
                      height={CARD_H}
                      borderRadius={[0, 48, 48, 0]}
                      src={cardPicture(m.item) || undefined}
                      textureOptions={COVER}
                    />
                    <view x={m.w - 150} y={CARD_H - 150} width={120} height={120} borderRadius={60} color={K.accent}>
                      <view x={21} y={21} width={78} height={78} src="icons/play_arrow_rounded.webp" color={K.onAccent} />
                    </view>
                    <text x={36} y={48} fontFamily={fontFor($L('Keep watching'), 'bold')} fontSize={27} lineHeight={32} maxWidth={keepLeftW() - 72} contain="width" maxLines={1} color={K.text}>
                      {$L('Keep watching')}
                    </text>
                    <view alpha={logo() ? 1 : 0} x={36} y={104} width={keepLeftW() - 72} height={84} src={logo() || undefined} textureOptions={LOGO_FIT} />
                    <text
                      alpha={logo() ? 0 : 1}
                      x={36}
                      y={104}
                      fontFamily={fontFor(keepTitle(), 'bold')}
                      fontSize={39}
                      lineHeight={42}
                      maxWidth={keepLeftW() - 72}
                      contain="width"
                      maxLines={2}
                      color={K.text}
                    >
                      {keepTitle()}
                    </text>
                    <text
                      alpha={m.item.Type === 'Episode' ? 1 : 0}
                      x={36}
                      y={210}
                      fontFamily={fontFor(m.item.Name || '', 'bold')}
                      fontSize={30}
                      lineHeight={36}
                      maxWidth={keepLeftW() - 72}
                      contain="width"
                      maxLines={1}
                      color={K.text}
                    >
                      {m.item.Name || ''}
                    </text>
                    <Show when={hasProgress(m.item)}>
                      <KidsProgress x={36} y={276} w={keepLeftW() - 72} h={21} item={m.item} />
                    </Show>
                    <view x={-10} y={-10} width={m.w + 20} height={CARD_H + 20} borderRadius={56} color="#00000001" alpha={isOn('mid', i()) ? 1 : 0} border={{ width: 6, color: WHITE }} />
                  </view>
                ) : (
                  <view x={m.x} y={L.midY} width={m.w} height={CARD_H} onPointerOver={point('mid', i())}>
                    <view width={m.w} height={CARD_H} borderRadius={42} color={K.panel} />
                    <view alpha={posterUrl(m.item, 540) ? 0 : 1} x={m.w / 2 - 48} y={CARD_H / 2 - 48} width={96} height={96} src="icons/nav_movie_rounded.webp" color={K.muted} />
                    <view width={m.w} height={CARD_H} borderRadius={42} src={posterUrl(m.item, 540) || undefined} textureOptions={COVER} />
                    <view x={21} y={21} width={textWidth($L('New'), 22, 'bold') + 36} height={39} borderRadius={20} color={K.background}>
                      <text x={18} y={5} fontFamily={fontFor($L('New'), 'bold')} fontSize={22} lineHeight={29} color={K.text}>
                        {$L('New')}
                      </text>
                    </view>
                    <view x={-10} y={-10} width={m.w + 20} height={CARD_H + 20} borderRadius={50} color="#00000001" alpha={isOn('mid', i()) ? 1 : 0} border={{ width: 6, color: WHITE }} />
                  </view>
                )
              }
            </For>

            <Show when={L.faces.length}>
              <text x={L.e.left} y={L.showsY} fontFamily={fontFor($L('My Shows'), 'bold')} fontSize={42} lineHeight={50} color={K.text}>
                {$L('My Shows')}
              </text>
            </Show>
            <For each={L.faces}>
              {(f, i) => (
                <KidsFace
                  x={f.x}
                  y={L.showsY + 71}
                  size={FACE}
                  ring={f.ring}
                  src={posterUrl(f.item, FACE * 2)}
                  name={f.item.Name}
                  fontSize={28}
                  focused={isOn('faces', i())}
                  onPointerOver={point('faces', i())}
                />
              )}
            </For>
          </view>
        )}
      </Show>
    </view>
  )
}
