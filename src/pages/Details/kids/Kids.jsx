import $L from '../../../services/i18n.js'
import { For, Show, createMemo, createSignal } from 'solid-js'
import { fontFor, textWidth } from '../../../ui/text.js'
import { hex } from '../../../ui/color.js'
import { navOnLeft } from '../../../ui/theme.js'
import { focusNav } from '../../../app/focus.js'
import { router } from '../../../app/router.js'
import { routeForItem } from '../../../state/libraryRoutes.js'
import { goHome } from '../../../ui/components/library/goHome.js'
import * as settings from '../../../state/settings.js'
import { getImageUrl } from '../../../utils/helpers.js'
import { loadKidsMovies } from '../../../services/kidsShows.js'
import { KIDS_COLORS as K, kidsPickedIds, kidsRing } from '../../../utils/kidsMode.js'
import { minimalistCardUrl } from '../minimalist/minimalistRules.js'
import { COVER, KidsFace, KidsProgress, hasProgress, kidsEdges, posterUrl } from '../../Kids/KidsParts.jsx'

// A show's or movie's page in Kids Mode, made for a child who can't read yet: one big button for the
// episode up next or the movie, Surprise me and Favorite beside it, and every episode as a big numbered
// picture that plays as soon as it's picked. A movie has no Surprise me, and its row is the child's
// other movies. Home and My Shows or My Movies sit at the top in place of a back arrow. Laid out from a
// 1280 by 720 board scaled to fit, so all of it shows without scrolling.
const BOARD_W = 1168
const BOARD_H = 688
const CARD_W = 238
const CARD_H = 170
const CARD_GAP = 20
const FACE_STEP = 160
const FACE = 128
const WHITE = hex('#ffffffff')
const LOGO_FIT = { resizeMode: { type: 'contain', x: 0, y: 0.5 } }

const byEpisode = (a, b) => (a.ParentIndexNumber || 0) - (b.ParentIndexNumber || 0) || (a.IndexNumber || 0) - (b.IndexNumber || 0)

// The episode Keep watching plays: the server's next up, or with nothing part way through, the
// first one not watched yet, else the very first.
const upNextOf = (nextUp, all) => {
  if (nextUp) return nextUp
  const regular = all.filter((e) => (e.ParentIndexNumber || 0) > 0)
  return regular.find((e) => !(e.UserData && e.UserData.Played)) || regular[0] || null
}

// Goes back to the screen when it's in the history, the way the nav's Home does, and opens it otherwise.
const backTo = (path) => {
  const history = router.history
  for (let i = history.length - 1; i >= 0; i--) {
    if (history[i].path === path) {
      for (let n = history.length - i; n > 0; n--) router.back()
      return
    }
  }
  router.to(path)
}

export default function Kids(props) {
  const page = props.page
  const [bag, setBag] = createSignal(null)
  const [zone, setZone] = createSignal('tiles')
  const [cur, setCur] = createSignal(0)
  const [season, setSeason] = createSignal(null)
  const [railAt, setRailAt] = createSignal({})
  const [railStart, setRailStart] = createSignal(0)
  const [focused, setFocused] = createSignal(false)
  const [movies, setMovies] = createSignal([])
  const m = { id: null, upNextShown: null }
  let root

  const view = createMemo(() => {
    const v = bag()
    if (!v) return null
    const it = v.item
    const movie = it.Type === 'Movie'
    const all = movie ? [] : (v.lists.seriesEpisodes || []).slice().sort(byEpisode)
    const upNext = movie ? null : upNextOf(v.lists.nextUp && v.lists.nextUp[0], all)
    const seasons = []
    all.forEach((e) => {
      const n = e.ParentIndexNumber
      if (typeof n === 'number' && seasons.indexOf(n) < 0) seasons.push(n)
    })
    seasons.sort((a, b) => a - b)
    const firstRegular = seasons.filter((n) => n > 0)[0]
    const picked = seasons.indexOf(season()) >= 0 ? season() : firstRegular != null ? firstRegular : seasons[0]
    const episodes = picked == null ? all : all.filter((e) => e.ParentIndexNumber === picked)
    const colorOf = (n) => K.rings[n == null ? 0 : Math.max(0, seasons.indexOf(n)) % K.rings.length]
    const ud = it.UserData || {}
    const fresh = movie ? !hasProgress(it) : !ud.Played && !(ud.PlayedPercentage > 0)
    const rail = movie ? movies().filter((x) => x.Id !== it.Id) : episodes
    return { v, it, movie, all, upNext, seasons, season: picked, rail, colorOf, fresh, loved: Boolean(ud.IsFavorite), pills: seasons.length > 1 }
  })

  const layout = createMemo(() => {
    const d = view()
    if (!d) return null
    const e = kidsEdges()
    const availW = 1920 - e.left - e.right
    const k = Math.max(0.45, Math.min(availW / BOARD_W, (1080 - e.top) / BOARD_H))
    const x0 = e.left + (availW - BOARD_W * k) / 2
    const y0 = e.top
    const pillH = 64 * k
    const pill = (label, leadW) => 12 * k + leadW + 10 * k + textWidth(label, 22 * k, 'bold') + 28 * k
    const faceIds = kidsPickedIds(settings.get(d.movie ? 'kidsModeMovieIds' : 'kidsModeShowIds')).slice(0, 3)
    const faces = (faceIds.length ? faceIds : [d.it.Id]).map((id) =>
      getImageUrl(d.v.server, id, 'Primary', { maxHeight: 96, quality: 90, tag: id === d.it.Id && d.it.ImageTags ? d.it.ImageTags.Primary : undefined }),
    )
    const facesW = 44 * k + 30 * k * (faces.length - 1)
    const homeW = pill($L('Home'), 36 * k)
    const back = d.movie ? $L('My Movies') : $L('My Shows')
    const showsW = pill(back, facesW)
    const header = [
      { x: x0, w: homeW, label: $L('Home') },
      { x: x0 + homeW + 20 * k, w: showsW, label: back },
    ]
    const markX = header[1].x + showsW + 20 * k
    const rowY = y0 + 104 * k
    const keepW = 820 * k
    const sideX = x0 + 844 * k
    const sideW = 324 * k
    const btnH = 113 * k
    const tiles = d.movie
      ? [
          { x: x0, y: rowY, w: keepW, h: 250 * k },
          { x: sideX, y: rowY, w: sideW, h: 250 * k },
        ]
      : [
          { x: x0, y: rowY, w: keepW, h: 250 * k },
          { x: sideX, y: rowY, w: sideW, h: btnH },
          { x: sideX, y: rowY + btnH + 24 * k, w: sideW, h: btnH },
        ]
    let px = 0
    const seasonPills = d.pills
      ? d.seasons.map((n) => {
          const w = 8 * k + 56 * k + 14 * k + (n === 0 ? 40 * k : textWidth(String(n), 38 * k, 'bold')) + 30 * k
          const at = { n, x: px, w, color: d.colorOf(n) }
          px += w + 16 * k
          return at
        })
      : []
    const pillsY = rowY + 274 * k
    const railY = (d.movie ? pillsY + 44 * k : d.pills ? pillsY + 84 * k : pillsY) + 10 * k
    const step = ((d.movie ? FACE_STEP : CARD_W) + CARD_GAP) * k
    const perView = Math.max(1, Math.floor((1920 - x0) / step))
    return { k, x0, y0, pillH, faces, facesW, header, markX, markW: Math.min(420 * k, x0 + BOARD_W * k - markX), tiles, seasonPills, pillsW: px - 16 * k, pillsY, railY, step, perView }
  })

  const rowOf = (z) => {
    const L = layout()
    const d = view()
    if (!L) return []
    return { header: L.header, tiles: L.tiles, seasons: L.seasonPills, rail: d.rail }[z] || []
  }
  const isOn = (z, i) => focused() && zone() === z && cur() === i
  const railIndex = () => railAt()[String(view() && view().season)] || 0
  const showRail = (i) => {
    const L = layout()
    const n = view().rail.length
    const at = Math.max(0, Math.min(i, n - 1))
    setRailAt({ ...railAt(), [String(view().season)]: at })
    let start = railStart()
    if (at < start) start = at
    else if (at > start + L.perView - 2) start = Math.max(0, at - L.perView + 2)
    setRailStart(Math.max(0, Math.min(start, Math.max(0, n - L.perView + 1))))
    return at
  }
  const go = (z, i) => {
    const n = rowOf(z).length
    if (!n) return false
    setZone(z)
    setCur(z === 'rail' ? showRail(i) : Math.max(0, Math.min(i, n - 1)))
    return true
  }
  const toEpisodes = () => {
    const d = view()
    if (d.pills && d.season != null) return go('seasons', d.seasons.indexOf(d.season))
    return go('rail', railIndex())
  }
  const pickSeason = (n) => {
    if (n === view().season) return
    setSeason(n)
    setRailStart(0)
    showRail(railIndex())
  }

  // Opens the row on the episode up next, in its own season, and again each time that moves on,
  // unless the child is in the row right then.
  const followUpNext = () => {
    const d = view()
    if (!d || !d.upNext || d.upNext.Id === m.upNextShown) return
    const n = d.upNext.ParentIndexNumber
    const list = d.all.filter((e) => e.ParentIndexNumber === n)
    const at = list.findIndex((e) => e.Id === d.upNext.Id)
    if (at < 0) return
    m.upNextShown = d.upNext.Id
    if (zone() === 'rail' && focused()) return
    setSeason(n)
    setRailAt({ ...railAt(), [String(n)]: at })
    setRailStart(0)
    showRail(at)
  }

  const paint = (v) => {
    if (m.id !== v.item.Id) {
      m.id = v.item.Id
      m.upNextShown = null
      setZone('tiles')
      setCur(0)
      setSeason(null)
      setRailAt({})
      setRailStart(0)
      setMovies([])
      if (v.item.Type === 'Movie') {
        const id = v.item.Id
        loadKidsMovies(kidsPickedIds(settings.get('kidsModeMovieIds')))
          .then((list) => m.id === id && setMovies(list))
          .catch(() => {})
      }
    }
    setBag(v)
    followUpNext()
  }

  const select = () => {
    const z = zone()
    const i = cur()
    const d = view()
    if (z === 'header') return i === 0 ? goHome() : backTo(d.movie ? '/kids/movies' : '/kids/shows')
    if (z === 'tiles' && d.movie) return page.runAction(i ? 'favorite' : hasProgress(d.it) ? 'resume' : 'play')
    if (z === 'tiles') return page.runAction(['play', 'shuffle', 'favorite'][i])
    if (z === 'seasons') return pickSeason(d.seasons[i])
    const at = d.rail[i]
    if (at && d.movie) router.to(...routeForItem(at))
    else if (at) page.playItem(at, hasProgress(at))
  }

  const onUp = () => {
    const z = zone()
    const i = cur()
    if (z === 'header') return !navOnLeft() && focusNav()
    if (z === 'tiles') return i === 2 ? go('tiles', 1) : go('header', i === 0 ? 0 : 1)
    if (z === 'seasons') {
      const L = layout()
      const p = L.seasonPills[i]
      return go('tiles', L.x0 + p.x + p.w / 2 < L.tiles[1].x ? 0 : 2)
    }
    return view().pills && view().season != null ? go('seasons', view().seasons.indexOf(view().season)) : go('tiles', 0)
  }
  const onDown = () => {
    const z = zone()
    const i = cur()
    if (z === 'header') return go('tiles', 0)
    if (z === 'tiles') return i === 1 && !view().movie ? go('tiles', 2) : toEpisodes()
    if (z === 'seasons') return go('rail', railIndex())
  }
  const onLeft = () => {
    const z = zone()
    const i = cur()
    if (z === 'tiles' && i > 0) return go('tiles', 0)
    if (z !== 'tiles' && i > 0) return go(z, i - 1)
    return navOnLeft() && focusNav()
  }
  const onRight = () => {
    const z = zone()
    const i = cur()
    if (z === 'tiles') return i === 0 && go('tiles', 1)
    go(z, i + 1)
  }

  const point = (z, i) => () => {
    go(z, i)
    if (root) root.setFocus()
    return true
  }

  const skeletonBoxes = () => {
    const e = kidsEdges()
    const k = Math.min((1920 - e.left - e.right) / BOARD_W, (1080 - e.top) / BOARD_H)
    const x0 = e.left + (1920 - e.left - e.right - BOARD_W * k) / 2
    const box = K.panel
    const y = e.top + 104 * k
    return [
      { k: 'home', x: x0, y: e.top + 8 * k, w: 150 * k, h: 64 * k, r: 32 * k, color: box },
      { k: 'keep', x: x0, y, w: 820 * k, h: 250 * k, r: 36 * k, color: box },
      { k: 'surprise', x: x0 + 844 * k, y, w: 324 * k, h: 113 * k, r: 28 * k, color: box },
      { k: 'love', x: x0 + 844 * k, y: y + 137 * k, w: 324 * k, h: 113 * k, r: 28 * k, color: box },
    ].concat([0, 1, 2, 3].map((i) => ({ k: `r${i}`, x: x0 + i * 258 * k, y: y + 284 * k, w: CARD_W * k, h: CARD_H * k, r: 26 * k, color: box })))
  }

  props.ref({ paint, setFocus: () => root && root.setFocus(), skeletonBoxes })

  const ring = (on, w, h, r, k) => (
    <view x={-8 * k} y={-8 * k} width={w + 16 * k} height={h + 16 * k} borderRadius={r + 8 * k} color="#00000001" alpha={on ? 1 : 0} border={{ width: 6 * k, color: WHITE }} />
  )
  const label = (text, size, color, x, y, maxW) => (
    <text x={x} y={y} fontFamily={fontFor(text, 'bold')} fontSize={size} lineHeight={size * 1.15} maxWidth={maxW} contain="width" maxLines={1} color={color}>
      {text}
    </text>
  )
  const badge = (n, size, ringColor, font, x, y, k) => (
    <view x={x} y={y} width={size} height={size} borderRadius={size / 2} color={K.background} border={{ width: 4 * k, color: hex(ringColor) }}>
      <text y={(size - font * 1.15) / 2} maxWidth={size} contain="width" textAlign="center" fontFamily={fontFor(String(n), 'bold')} fontSize={font} lineHeight={font * 1.15} color={K.text}>
        {String(n)}
      </text>
    </view>
  )

  const L = layout
  const d = view
  const k = () => L().k
  const keep = () => L().tiles[0]
  const upNext = () => d().upNext
  const leftW = () => 376 * k()
  // The season row slides to keep the focused pill, or else the picked one, in view.
  const pillsShift = () => {
    const p = L().seasonPills[zone() === 'seasons' ? cur() : d().seasons.indexOf(d().season)]
    return p ? Math.max(0, Math.min(L().pillsW - BOARD_W * k(), p.x + p.w - BOARD_W * k())) : 0
  }
  const still = () => {
    const u = upNext()
    const url = u ? minimalistCardUrl(d().v.server, u, { settings: d().v.settings, cardWidth: 222 * k() }) : ''
    if (url) return url
    const tags = d().it.BackdropImageTags || []
    return tags.length ? getImageUrl(d().v.server, d().it.Id, 'Backdrop', { maxWidth: 960, quality: 80, tag: tags[0] }) : ''
  }

  return (
    <view
      ref={root}
      width={1920}
      height={1080}
      onFocusChanged={setFocused}
      onUp={() => {
        onUp()
        return true
      }}
      onDown={() => {
        onDown()
        return true
      }}
      onLeft={() => {
        onLeft()
        return true
      }}
      onRight={() => {
        onRight()
        return true
      }}
      onEnter={() => {
        select()
        return true
      }}
    >
      <view width={1920} height={1080} color={K.background} />
      <Show when={layout()}>
        <view alpha={props.held ? 0 : 1}>
          <For each={L().header}>
            {(h, i) => (
              <view x={h.x} y={L().y0 + 8 * k()} width={h.w} height={L().pillH} borderRadius={L().pillH / 2} color={K.panel} onPointerOver={point('header', i())}>
                <Show
                  when={i() === 1}
                  fallback={<view x={12 * k()} y={(L().pillH - 36 * k()) / 2} width={36 * k()} height={36 * k()} src="icons/chevron_left_rounded.webp" color={K.text} />}
                >
                  <For each={L().faces}>
                    {(src, f) => (
                      <view x={12 * k() + 30 * k() * f()} y={(L().pillH - 44 * k()) / 2} width={44 * k()} height={44 * k()} borderRadius={22 * k()} color={K.key}>
                        <view width={44 * k()} height={44 * k()} borderRadius={22 * k()} src={src || undefined} textureOptions={COVER} />
                        <view width={44 * k()} height={44 * k()} borderRadius={22 * k()} color="#00000001" border={{ width: 3 * k(), color: hex(K.rings[f()]) }} />
                      </view>
                    )}
                  </For>
                </Show>
                {label(h.label, 22 * k(), K.text, 12 * k() + (i() === 1 ? L().facesW : 36 * k()) + 10 * k(), (L().pillH - 22 * k() * 1.15) / 2)}
                <view width={h.w} height={L().pillH} borderRadius={L().pillH / 2} color="#00000001" alpha={isOn('header', i()) ? 1 : 0} border={{ width: 5 * k(), color: WHITE }} />
              </view>
            )}
          </For>
          <view alpha={d().v.logoUrl ? 1 : 0} x={L().markX} y={L().y0 + 8 * k()} width={L().markW} height={64 * k()} src={d().v.logoUrl || undefined} textureOptions={LOGO_FIT} />
          <text
            alpha={d().v.logoUrl ? 0 : 1}
            x={L().markX}
            y={L().y0 + 40 * k() - 34 * k() * 1.15}
            fontFamily={fontFor(d().it.Name || '', 'bold')}
            fontSize={34 * k()}
            lineHeight={34 * k() * 1.15}
            maxWidth={L().markW}
            contain="width"
            maxLines={2}
            color={K.text}
          >
            {d().it.Name || ''}
          </text>

          <view x={keep().x} y={keep().y} width={keep().w} height={keep().h} onPointerOver={point('tiles', 0)}>
            <view width={keep().w} height={keep().h} borderRadius={36 * k()} color={K.play} />
            <view x={leftW()} width={keep().w - leftW()} height={keep().h} borderRadius={[0, 36 * k(), 36 * k(), 0]} src={still() || undefined} textureOptions={COVER} />
            <view x={32 * k()} y={39 * k()} width={112 * k()} height={112 * k()} borderRadius={56 * k()} color={K.accent}>
              <view x={22 * k()} y={22 * k()} width={68 * k()} height={68 * k()} src="icons/play_arrow_rounded.webp" color={K.onAccent} />
            </view>
            {label(d().fresh ? $L('Play') : $L('Keep watching'), 38 * k(), K.text, 32 * k(), 169 * k(), leftW() - 64 * k())}
            <Show when={upNext() && upNext().IndexNumber != null}>
              {badge(upNext().IndexNumber, 76 * k(), d().colorOf(upNext().ParentIndexNumber), 40 * k(), leftW() + 18 * k(), 18 * k(), k())}
            </Show>
            <Show when={hasProgress(d().movie ? d().it : upNext())}>
              <KidsProgress x={leftW() + 18 * k()} y={keep().h - 36 * k()} w={keep().w - leftW() - 36 * k()} h={18 * k()} item={d().movie ? d().it : upNext()} />
            </Show>
            {ring(isOn('tiles', 0), keep().w, keep().h, 36 * k(), k())}
          </view>

          <For each={d().movie ? [1] : [1, 2]}>
            {(t) => {
              const b = () => L().tiles[t]
              const love = () => t === 2 || d().movie
              const fg = () => (love() ? K.text : K.onAccent)
              return (
                <view x={b().x} y={b().y} width={b().w} height={b().h} onPointerOver={point('tiles', t)}>
                  <view width={b().w} height={b().h} borderRadius={28 * k()} color={love() ? K.panel : K.pink} />
                  <view x={22 * k()} y={(b().h - 64 * k()) / 2} width={64 * k()} height={64 * k()} borderRadius={32 * k()} color={love() ? K.key : K.background}>
                    <view
                      x={14 * k()}
                      y={14 * k()}
                      width={36 * k()}
                      height={36 * k()}
                      src={love() ? (d().loved ? 'icons/favorite.webp' : 'icons/favorite_border.webp') : 'icons/nav_featured_seasonal_and_gifts.webp'}
                      color={love() && d().loved ? K.pink : K.text}
                    />
                  </view>
                  {label(love() ? $L('Favorite') : $L('Surprise me'), 28 * k(), fg(), 102 * k(), (b().h - 28 * k() * 1.15) / 2, b().w - 126 * k())}
                  {ring(isOn('tiles', t), b().w, b().h, 28 * k(), k())}
                </view>
              )
            }}
          </For>

          <Show when={d().pills}>
            <view
              x={L().x0 - pillsShift()}
              y={L().pillsY}
              width={L().pillsW}
              height={72 * k()}
              transition={{ x: { duration: 200, easing: 'ease-out' } }}
            >
              <For each={L().seasonPills}>
                {(p, i) => {
                  const on = () => p.n === d().season
                  const art = () => {
                    const s = (d().v.lists.seasons || []).find((x) => x.IndexNumber === p.n && x.ImageTags && x.ImageTags.Primary)
                    const src = s || d().it
                    return getImageUrl(d().v.server, src.Id, 'Primary', { maxHeight: 128, quality: 90, tag: src.ImageTags && src.ImageTags.Primary })
                  }
                  return (
                    <view x={p.x} width={p.w} height={72 * k()} borderRadius={36 * k()} color={on() ? p.color : K.panel} onPointerOver={point('seasons', i())}>
                      <view x={8 * k()} y={8 * k()} width={56 * k()} height={56 * k()} borderRadius={28 * k()} color={K.key}>
                        <view width={56 * k()} height={56 * k()} borderRadius={28 * k()} src={art() || undefined} textureOptions={COVER} />
                        <view width={56 * k()} height={56 * k()} borderRadius={28 * k()} color="#00000001" border={{ width: 3 * k(), color: hex(on() ? K.background : p.color) }} />
                      </view>
                      <Show when={p.n !== 0} fallback={<view x={78 * k()} y={16 * k()} width={40 * k()} height={40 * k()} src="icons/star.webp" color={on() ? K.onAccent : K.text} />}>
                        {label(String(p.n), 38 * k(), on() ? K.onAccent : K.text, 78 * k(), (72 * k() - 38 * k() * 1.15) / 2)}
                      </Show>
                      <view width={p.w} height={72 * k()} borderRadius={36 * k()} color="#00000001" alpha={isOn('seasons', i()) ? 1 : 0} border={{ width: 5 * k(), color: WHITE }} />
                    </view>
                  )
                }}
              </For>
            </view>
          </Show>

          <Show when={d().movie && d().rail.length}>{label($L('My Movies'), 28 * k(), K.text, L().x0, L().pillsY, BOARD_W * k())}</Show>
          <view x={Math.max(0, L().x0 - 16)} y={L().railY - 24} width={1920 - Math.max(0, L().x0 - 16)} height={CARD_H * k() + 48} clipping>
            <view
              x={L().x0 - Math.max(0, L().x0 - 16) - railStart() * L().step}
              y={24}
              width={d().rail.length * L().step}
              height={CARD_H * k()}
              transition={{ x: { duration: 220, easing: 'ease-out' } }}
            >
              <Show when={d().movie}>
                <For each={d().rail.slice(Math.max(0, railStart() - 2), railStart() + L().perView + 2)}>
                  {(mv) => {
                    const i = () => d().rail.indexOf(mv)
                    return (
                      <KidsFace
                        x={i() * L().step + ((FACE_STEP - FACE) / 2) * k()}
                        size={FACE * k()}
                        src={posterUrl(mv, 256)}
                        icon="icons/nav_movie_rounded.webp"
                        ring={kidsRing(i())}
                        name={mv.Name}
                        fontSize={19 * k()}
                        focused={isOn('rail', i())}
                        onPointerOver={point('rail', i())}
                      />
                    )
                  }}
                </For>
              </Show>
              <For each={d().movie ? [] : d().rail.slice(Math.max(0, railStart() - 2), railStart() + L().perView + 2)}>
                {(ep) => {
                  const i = () => d().rail.indexOf(ep)
                  const ringColor = () => d().colorOf(d().season)
                  const on = () => isOn('rail', i())
                  const w = () => CARD_W * k()
                  const h = () => CARD_H * k()
                  const src = () => minimalistCardUrl(d().v.server, ep, { settings: d().v.settings, cardWidth: CARD_W * k() * 0.5 })
                  return (
                    <view x={i() * L().step} width={w()} height={h()} pivot={0.5} scale={on() ? 1.06 : 1} transition={{ scale: { duration: 150, easing: 'ease-out' } }} onPointerOver={point('rail', i())}>
                      <view width={w()} height={h()} borderRadius={26 * k()} color={K.panel} />
                      <view width={w()} height={h()} borderRadius={26 * k()} src={src() || undefined} textureOptions={COVER} />
                      <Show when={ep.IndexNumber != null}>{badge(ep.IndexNumber, 68 * k(), ringColor(), 36 * k(), 10 * k(), 10 * k(), k())}</Show>
                      <Show when={ep.UserData && ep.UserData.Played}>
                        <view x={w() - 54 * k()} y={10 * k()} width={44 * k()} height={44 * k()} borderRadius={22 * k()} color={K.accent}>
                          <view x={7 * k()} y={7 * k()} width={30 * k()} height={30 * k()} src="icons/check.webp" color={K.onAccent} />
                        </view>
                      </Show>
                      <Show when={hasProgress(ep)}>
                        <KidsProgress x={12 * k()} y={h() - 26 * k()} w={w() - 24 * k()} h={14 * k()} item={ep} />
                      </Show>
                      <view width={w()} height={h()} borderRadius={26 * k()} color="#00000001" border={{ width: (on() ? 7 : 5) * k(), color: on() ? WHITE : hex(ringColor()) }} />
                    </view>
                  )
                }}
              </For>
            </view>
          </view>
        </view>
      </Show>
    </view>
  )
}
