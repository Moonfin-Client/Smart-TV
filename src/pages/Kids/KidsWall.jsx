import $L from '../../services/i18n.js'
import { For, Show, createEffect, createMemo, createSignal, on, onMount } from 'solid-js'
import Spinner from '../../ui/components/Spinner.jsx'
import { fontFor } from '../../ui/text.js'
import { hex } from '../../ui/color.js'
import { navOnLeft } from '../../ui/theme.js'
import { focusNav } from '../../app/focus.js'
import { pointerFocus } from '../../app/pointer.js'
import { router } from '../../app/router.js'
import { fontsReady } from '../../ui/components/nav/navKit.js'
import { fallbackHex } from '../../ui/components/games/art.js'
import * as settings from '../../state/settings.js'
import { getStore } from '../../state/store.js'
import { routeForItem } from '../../state/libraryRoutes.js'
import * as gamesApi from '../../services/gamesApi.js'
import { loadKidsGames, loadKidsMovies, loadKidsShows } from '../../services/kidsShows.js'
import { PORTRAIT_HEIGHT } from '../../utils/gameArt.js'
import { gamePath } from '../Games/gameModels.js'
import { KIDS_COLORS as K, kidsPickedIds, kidsRing, kidsSpellMatches } from '../../utils/kidsMode.js'
import { COVER, KidsFace, KidsPill, kidsEdges, pillWidth, posterUrl } from './KidsParts.jsx'

// My Shows, My Movies or My Games in Kids Mode. Shows and movies are big round pictures, most
// watched first, since a young child knows the characters long before they can spell a name. Spell it
// opens an A to Z pad beside them that narrows the faces as letters go in, and Say it opens search
// on the mic. Games are their box art.
const KINDS = {
  shows: { title: () => $L('My Shows'), empty: () => $L('No shows here yet'), icon: 'icons/nav_tv_rounded.webp' },
  movies: { title: () => $L('My Movies'), empty: () => $L('No movies here yet'), icon: 'icons/nav_movie_rounded.webp' },
  games: { title: () => $L('My Games'), empty: () => $L('No games here yet') },
}
const FACE = 150
const GAME_W = 150
const GAME_H = Math.round(GAME_W * PORTRAIT_HEIGHT)
const GAP = 24
const PILL_H = 72
const PAD_W = 456
const PAD_GAP = 14
const BOX_H = 76
const CLEAR = 56
const MAX_LETTERS = 14
const NO_MATCH_H = 130
const PAD_ROWS = ['ABCDEF', 'GHIJKL', 'MNOPQR', 'STUVWX']
const WHITE = hex('#ffffffff')

// The pad's keys in letter order rather than QWERTY, since a child learning letters knows them in
// that order. Space and Delete each cover two letter cells, so the last row lines up.
const padKeys = (keyH, typed) => {
  const cell = (PAD_W - 5 * PAD_GAP) / 6
  const keys = typed ? [{ id: 'clear', row: 0, x: PAD_W - 10 - CLEAR, y: (BOX_H - CLEAR) / 2, w: CLEAR, h: CLEAR, icon: 'icons/close.webp', round: true }] : []
  const rowY = (r) => BOX_H + PAD_GAP + r * (keyH + PAD_GAP)
  PAD_ROWS.forEach((letters, r) =>
    letters.split('').forEach((ch, c) => keys.push({ id: ch, add: ch, label: ch, row: r + 1, x: c * (cell + PAD_GAP), y: rowY(r), w: cell, h: keyH })),
  )
  const last = [
    { id: 'Y', add: 'Y', label: 'Y', cells: 1 },
    { id: 'Z', add: 'Z', label: 'Z', cells: 1 },
    { id: 'space', add: ' ', icon: 'icons/space_bar.webp', cells: 2 },
    { id: 'delete', icon: 'icons/backspace.webp', cells: 2 },
  ]
  let x = 0
  last.forEach((k) => {
    const w = cell * k.cells + PAD_GAP * (k.cells - 1)
    keys.push({ ...k, row: 5, x, y: rowY(4), w, h: keyH })
    x += w + PAD_GAP
  })
  return keys
}

const centerX = (k) => k.x + k.w / 2

export default function KidsWall(props) {
  const store = getStore()
  const fonts = fontsReady()
  const kind = () => (KINDS[props.kind] ? props.kind : 'shows')
  const games = () => kind() === 'games'
  const [items, setItems] = createSignal(null)
  const [zone, setZone] = createSignal('grid')
  const [tool, setTool] = createSignal(0)
  const [keyId, setKeyId] = createSignal('A')
  const [cur, setCur] = createSignal(0)
  const [spelling, setSpelling] = createSignal(false)
  const [typed, setTyped] = createSignal('')
  const [scrollY, setScrollY] = createSignal(0)
  const [focused, setFocused] = createSignal(false)
  let root
  const active = () => (props.page ? props.page.active() : true)

  const tools = createMemo(() => {
    fonts()
    store.settingsVersion
    if (games()) return []
    const e = kidsEdges()
    const list = [
      { id: 'voice', label: $L('Say it'), icon: 'icons/mic.webp' },
      { id: 'spell', label: $L('Spell it'), icon: 'icons/core_sort_by_alpha.webp' },
    ]
    let x = e.left
    return list.map((t) => {
      const w = pillWidth(t.label, PILL_H)
      const placed = { ...t, x, w }
      x += w + 18
      return placed
    })
  })
  const spellAt = () => tools().findIndex((t) => t.id === 'spell')

  const layout = createMemo(() => {
    store.settingsVersion
    const e = kidsEdges()
    const contentTop = e.top + 78 + (games() ? 8 : PILL_H + 28)
    const keyH = Math.max(40, Math.min(62, (1080 - contentTop - 28 - BOX_H - 5 * PAD_GAP) / 5))
    const x0 = spelling() ? e.left + PAD_W + 48 : e.left
    const w = 1920 - e.right - x0
    const cellW = (games() ? GAME_W : FACE) + 40
    const cols = Math.max(1, Math.floor((w + GAP) / (cellW + GAP)))
    const colW = (w - (cols - 1) * GAP) / cols
    const stride = (games() ? GAME_H + 52 : FACE + 64) + GAP
    return { e, contentTop, keyH, x0, w, cols, colW, stride, viewH: 1080 - contentTop }
  })
  const keys = createMemo(() => (spelling() ? padKeys(layout().keyH, typed()) : []))
  const keyOf = (id) => keys().find((k) => k.id === id) || keys().find((k) => k.id === 'A')

  const matches = createMemo(() => {
    const all = items() || []
    return spelling() && typed() ? kidsSpellMatches(all, typed()) : all
  })
  const noMatch = () => Boolean(items() && items().length && spelling() && typed() && !matches().length)
  const shown = createMemo(() => (noMatch() ? items().slice(0, 6) : matches()))
  const gridTop = () => (noMatch() ? NO_MATCH_H : 0)
  const cellOf = (i) => {
    const L = layout()
    const col = i % L.cols
    const row = Math.floor(i / L.cols)
    return { x: col * (L.colW + GAP) + (L.colW - (games() ? GAME_W : FACE)) / 2, y: gridTop() + row * L.stride }
  }

  // Keeps the focused row in view, and the top row brings back what's over it.
  const reveal = (i) => {
    const L = layout()
    const top = i < L.cols ? 0 : cellOf(i).y
    const bottom = cellOf(i).y + L.stride
    if (top < scrollY()) setScrollY(top)
    else if (bottom > scrollY() + L.viewH) setScrollY(bottom - L.viewH)
  }
  const goGrid = (i) => {
    if (!shown().length) return false
    const at = Math.max(0, Math.min(i, shown().length - 1))
    setZone('grid')
    setCur(at)
    reveal(at)
    return true
  }
  const goKey = (id) => {
    setZone('pad')
    setKeyId(keyOf(id).id)
  }
  const goTool = (i) => {
    if (!tools().length) return false
    setZone('tools')
    setTool(Math.max(0, Math.min(i, tools().length - 1)))
    return true
  }
  const isOn = (z, i) => focused() && zone() === z && (z === 'pad' ? keyId() === i : z === 'tools' ? tool() === i : cur() === i)

  const firstFocus = () => {
    if (!goGrid(0) && !goTool(0)) setZone('grid')
    if (root && active()) root.setFocus()
  }

  const load = async () => {
    const s = settings.all()
    let list = []
    if (kind() === 'games') list = await loadKidsGames(kidsPickedIds(s.kidsModeGameIds)).catch(() => [])
    else if (kind() === 'movies') list = await loadKidsMovies(kidsPickedIds(s.kidsModeMovieIds)).catch(() => [])
    else list = await loadKidsShows(kidsPickedIds(s.kidsModeShowIds)).catch(() => [])
    setItems(list)
    firstFocus()
  }

  const openPad = () => {
    setSpelling(true)
    setTyped('')
    setScrollY(0)
    goKey('A')
  }
  const closePad = () => {
    setSpelling(false)
    setTyped('')
    setScrollY(0)
    goTool(spellAt())
  }
  const press = (k) => {
    const t = typed()
    if (k.id === 'clear') {
      setTyped('')
      goKey('A')
    } else if (k.id === 'delete') setTyped(t.slice(0, -1))
    else if (t.length < MAX_LETTERS && !(k.add === ' ' && (!t || t.charAt(t.length - 1) === ' '))) setTyped(t + k.add)
    setCur(0)
    setScrollY(0)
  }
  const open = (it) => {
    if (games()) return router.to(gamePath(it.lib, it.id), { game: it.game })
    const [path, data] = routeForItem(it)
    router.to(path, data)
  }
  const select = () => {
    if (zone() === 'tools') {
      const t = tools()[tool()]
      if (!t) return
      if (t.id === 'voice') return router.to('/search', { voice: true })
      return spelling() ? closePad() : openPad()
    }
    if (zone() === 'pad') return press(keyOf(keyId()))
    const it = shown()[cur()]
    if (it) open(it)
  }

  // The key in another row of the pad whose middle sits nearest this one's.
  const nearestKey = (row, from) => {
    const inRow = keys().filter((k) => k.row === row)
    if (!inRow.length) return null
    return inRow.reduce((best, k) => (Math.abs(centerX(k) - centerX(from)) < Math.abs(centerX(best) - centerX(from)) ? k : best))
  }
  // The row of keys level with a face on screen, for Left out of the grid.
  const keyRowAt = (screenY) => {
    const L = layout()
    let best = 1
    keys().forEach((k) => {
      if (k.row < 1) return
      const mid = L.contentTop + k.y + k.h / 2
      const was = keys().find((b) => b.row === best)
      if (Math.abs(mid - screenY) < Math.abs(L.contentTop + was.y + was.h / 2 - screenY)) best = k.row
    })
    return best
  }

  const onUp = () => {
    const z = zone()
    if (z === 'tools') return !navOnLeft() && focusNav()
    if (z === 'pad') {
      const k = keyOf(keyId())
      if (k.row === 0) return goTool(spellAt())
      const up = k.row === 1 ? keys().find((b) => b.id === 'clear') : nearestKey(k.row - 1, k)
      return up ? goKey(up.id) : goTool(spellAt())
    }
    if (cur() >= layout().cols) return goGrid(cur() - layout().cols)
    if (tools().length) return goTool(spelling() ? spellAt() : 0)
    return !navOnLeft() && focusNav()
  }
  const onDown = () => {
    const z = zone()
    if (z === 'tools') return spelling() ? goKey('A') : goGrid(0)
    if (z === 'pad') {
      const k = keyOf(keyId())
      const down = nearestKey(k.row + 1, k)
      return down && goKey(down.id)
    }
    const cols = layout().cols
    const rows = Math.ceil(shown().length / cols)
    if (Math.floor(cur() / cols) < rows - 1) goGrid(Math.min(cur() + cols, shown().length - 1))
  }
  const onLeft = () => {
    const z = zone()
    if (z === 'tools') return tool() > 0 ? goTool(tool() - 1) : navOnLeft() && focusNav()
    if (z === 'pad') {
      const k = keyOf(keyId())
      const before = keys().filter((b) => b.row === k.row && b.x < k.x)
      if (before.length) return goKey(before[before.length - 1].id)
      return k.row > 0 && navOnLeft() && focusNav()
    }
    if (cur() % layout().cols > 0) return goGrid(cur() - 1)
    if (spelling()) {
      const row = keyRowAt(layout().contentTop + cellOf(cur()).y - scrollY() + FACE / 2)
      const inRow = keys().filter((k) => k.row === row)
      return goKey(inRow[inRow.length - 1].id)
    }
    return navOnLeft() && focusNav()
  }
  const onRight = () => {
    const z = zone()
    if (z === 'tools') return goTool(tool() + 1)
    if (z === 'pad') {
      const k = keyOf(keyId())
      const after = keys().filter((b) => b.row === k.row && b.x > k.x)
      if (after.length) return goKey(after[0].id)
      // Into the faces, at the row level with this key.
      const L = layout()
      const y = k.y + k.h / 2 + scrollY() - gridTop()
      return goGrid(Math.max(0, Math.min(Math.floor(y / L.stride), Math.ceil(shown().length / L.cols) - 1)) * L.cols)
    }
    if (cur() % layout().cols < layout().cols - 1) goGrid(cur() + 1)
  }

  const point = (z, i) => () => {
    if (z === 'pad') goKey(i)
    else if (z === 'tools') goTool(i)
    else {
      setZone('grid')
      setCur(i)
    }
    pointerFocus(root)
    return true
  }

  onMount(() => {
    store.navSection = props.fromSearch ? 'search' : 'home'
    load()
  })
  createEffect(
    on(
      active,
      (now) => {
        if (now) store.navSection = props.fromSearch ? 'search' : 'home'
      },
      { defer: true },
    ),
  )

  const L = layout
  return (
    <view
      ref={root}
      width={1920}
      height={1080}
      color={K.background}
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
      onBack={() => {
        if (!spelling()) return false
        closePad()
        return true
      }}
    >
      <text x={L().e.left} y={L().e.top} fontFamily={fontFor(KINDS[kind()].title(), 'bold')} fontSize={51} lineHeight={62} color={K.text}>
        {KINDS[kind()].title()}
      </text>
      <For each={tools()}>
        {(t, i) => (
          <KidsPill
            x={t.x}
            y={L().e.top + 78}
            w={t.w}
            h={PILL_H}
            icon={t.icon}
            label={t.label}
            lit={t.id === 'spell' && spelling()}
            focused={isOn('tools', i())}
            onPointerOver={point('tools', i())}
          />
        )}
      </For>

      <Spinner x={928} y={508} size={64} alpha={items() ? 0 : 1} />
      <Show when={items() && !items().length}>
        <text x={L().e.left} y={L().contentTop + 160} maxWidth={1920 - L().e.left - L().e.right} contain="width" textAlign="center" fontFamily={fontFor(KINDS[kind()].empty())} fontSize={36} color={K.muted}>
          {KINDS[kind()].empty()}
        </text>
      </Show>

      <Show when={spelling()}>
        <view x={L().e.left} y={L().contentTop} width={PAD_W} height={L().viewH}>
          <view width={PAD_W} height={BOX_H} borderRadius={24} color={K.panel} />
          <view x={22} y={(BOX_H - 30) / 2} width={30} height={30} src="icons/search.webp" color={K.muted} />
          <text
            x={66}
            y={typed() ? (BOX_H - 46) / 2 : (BOX_H - 30) / 2}
            fontFamily={fontFor(typed() || $L('Pick a letter'), 'bold')}
            fontSize={typed() ? 38 : 24}
            lineHeight={typed() ? 46 : 30}
            letterSpacing={typed() ? 4 : 0}
            maxWidth={PAD_W - 66 - (typed() ? CLEAR + 20 : 16)}
            contain="width"
            maxLines={1}
            color={typed() ? K.text : K.muted}
          >
            {typed() || $L('Pick a letter')}
          </text>
          <For each={keys()}>
            {(k) => (
              <view
                x={k.x}
                y={k.y}
                width={k.w}
                height={k.h}
                borderRadius={k.round ? k.h / 2 : 18}
                color={isOn('pad', k.id) ? K.accent : K.key}
                border={{ width: isOn('pad', k.id) ? 4 : 0, color: WHITE }}
                onPointerOver={point('pad', k.id)}
              >
                <Show
                  when={k.icon}
                  fallback={
                    <text y={(k.h - 36) / 2} maxWidth={k.w} textAlign="center" contain="width" fontFamily={fontFor(k.label, 'bold')} fontSize={30} lineHeight={36} color={isOn('pad', k.id) ? K.onAccent : K.text}>
                      {k.label}
                    </text>
                  }
                >
                  <view x={(k.w - k.h * 0.46) / 2} y={k.h * 0.27} width={k.h * 0.46} height={k.h * 0.46} src={k.icon} color={isOn('pad', k.id) ? K.onAccent : K.text} />
                </Show>
              </view>
            )}
          </For>
        </view>
      </Show>

      <view x={L().x0 - 40} y={L().contentTop - 24} width={1920 - L().x0 + 40} height={L().viewH + 24} clipping>
        <view x={40} y={24 - scrollY()} width={L().w} height={gridTop() + Math.ceil(shown().length / L().cols) * L().stride} transition={{ y: { duration: 200, easing: 'ease-out' } }}>
          <Show when={noMatch()}>
            <text maxWidth={L().w} contain="width" maxLines={1} fontFamily={fontFor(typed(), 'bold')} fontSize={45} lineHeight={56} color={K.text}>
              {$L('Nothing called “{letters}”').replace('{letters}', () => typed().trim().toUpperCase())}
            </text>
            <text y={62} maxWidth={L().w} contain="width" maxLines={1} fontFamily={fontFor($L('Try another letter, or pick one of these'))} fontSize={33} lineHeight={40} color={K.muted}>
              {$L('Try another letter, or pick one of these')}
            </text>
          </Show>
          <For each={shown()}>
            {(it, i) =>
              games() ? (
                <view x={cellOf(i()).x} y={cellOf(i()).y} width={GAME_W} height={GAME_H + 52} onPointerOver={point('grid', i())}>
                  <view width={GAME_W} height={GAME_H} borderRadius={12} color={fallbackHex(it.id)} />
                  <view width={GAME_W} height={GAME_H} borderRadius={12} src={gamesApi.gameThumbUrl(it.lib, it.id) || undefined} textureOptions={COVER} />
                  <view x={-8} y={-8} width={GAME_W + 16} height={GAME_H + 16} borderRadius={18} color="#00000001" alpha={isOn('grid', i()) ? 1 : 0} border={{ width: 5, color: WHITE }} />
                  <text y={GAME_H + 10} maxWidth={GAME_W} contain="width" maxLines={2} textAlign="center" fontFamily={fontFor(it.Name || '', 'bold')} fontSize={19} lineHeight={22} color={K.text}>
                    {it.Name || ''}
                  </text>
                </view>
              ) : (
                <KidsFace
                  x={cellOf(i()).x}
                  y={cellOf(i()).y}
                  size={FACE}
                  ring={kidsRing(i())}
                  src={posterUrl(it, FACE * 2)}
                  icon={KINDS[kind()].icon}
                  name={it.Name}
                  fontSize={24}
                  focused={isOn('grid', i())}
                  onPointerOver={point('grid', i())}
                />
              )
            }
          </For>
        </view>
      </view>
    </view>
  )
}
