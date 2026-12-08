import $L from '../../../services/i18n.js'
import { For, Show, batch, createMemo, createSignal, onMount } from 'solid-js'
import { fontFor, uiFont } from '../../text.js'
import { shadowColor, theme } from '../../theme.js'
import { rgba } from '../../themeColor.js'
import { hex } from '../../color.js'
import { fontsReady, textWidth } from './measure.js'
import { buildBackdropUrl, buildItemImageUrl, buildLibraryImageUrl, getInfoBits } from './shuffleHelpers.js'
import { ACTIONS, ALSO, BOTTOM, BOX, CHIP, GRID, MAIN, OPTS, PANEL, RAIL, TILE, alsoXs, barXs, gridCell, gridMove, gridScroll, railYs, rowXs, tileW } from './shuffleLayout.js'
import { api, getApiKey, getServerUrl } from '../../../services/jellyfinApi.js'
import { fetchGenreNames, fetchGenreSample, fetchPick, fetchPickLibraries, fetchTypeCounts, genreTiles } from '../../../services/shuffleOverlayService.js'
import { alsoFits, isSet, librariesFor, nextStep, stepsFor, surprised, withAnswer } from '../../../services/shufflePick.js'
import { unifiedMode } from './multiServer.js'
import { playRoute, routeForItem } from '../../../state/libraryRoutes.js'
import { router } from '../../../app/router.js'
import * as settings from '../../../state/settings.js'
import { uiLocale } from '../../../utils/uiLocale.js'
import { tx } from '../../fx.js'

// The nav's Surprise me opens this over any page: a few quick questions, then one pick with more that fit.
// onClose(opened) tells App whether it took the viewer to a page that takes focus itself.
// shortcut: only the top bar puts focus back on Surprise me after it closes. The other nav styles enter
// where they always do until they read takeNavEntry too.
const CLEAR = '#00000000'
const RELAXED_INK = '#f2c879'
const EASE = (duration) => ({ duration, easing: 'ease' })
const PANEL_SHADOW = { color: shadowColor('#00000073'), x: 0, y: 20, blur: 60, spread: 0 }
const COVER = { resizeMode: { type: 'cover' } }
const PRESET = { movies: 'movie', tv: 'show' }
const fmt = (n) => Number(n).toLocaleString(uiLocale())

const COPY = {
  type: () => [$L('Movie or a show?'), $L('Pick one, or let it be either.')],
  library: (a) => [
    $L('Which library?'),
    a.type === 'movie'
      ? $L('Only libraries with movies are listed.')
      : a.type === 'show'
        ? $L('Only libraries with shows are listed.')
        : $L('Only libraries with movies or shows are listed.'),
  ],
  genre: () => [$L('Any genre in mind?'), $L('Pick one, or leave it open.')],
  time: () => [$L('How much time do you have?'), $L("We'll only pick movies that fit.")],
  seen: () => [$L('Seen it before?'), $L('Stick to new ones, or go back to an old favorite.')],
  progress: () => [$L('Something new or keep watching?'), $L('Start a new show or pick one back up.')],
}
const countText = (type, n) => {
  if (n === 1) return type === 'movie' ? $L('1 movie') : type === 'show' ? $L('1 show') : $L('1 title')
  return (type === 'movie' ? $L('{count} movies') : type === 'show' ? $L('{count} shows') : $L('{count} titles')).replace('{count}', fmt(n))
}
const OPTIONS = {
  type: (counts) => [
    ['movie', $L('A movie'), counts && counts.movie != null ? countText('movie', counts.movie) : '', 'movie'],
    ['show', $L('A show'), counts && counts.show != null ? countText('show', counts.show) : '', 'tv'],
    ['either', $L('Either'), $L('Anything goes'), 'shuffle'],
  ],
  time: () => [
    ['short', $L('Under 90 minutes'), $L('Something quick'), 'speed_rounded'],
    ['normal', $L('About 2 hours'), $L('A normal movie night'), 'scheduleRounded'],
    ['long', $L('An epic'), $L('Long ones welcome'), 'player_sleep'],
    ['any', $L("Doesn't matter"), $L('Any length'), 'shuffle'],
  ],
  seen: () => [
    ['new', $L('Something new'), $L("Haven't watched it"), 'star'],
    ['rewatch', $L('A rewatch'), $L('An old favorite'), 'replay'],
    ['either', $L('Either'), $L("Doesn't matter"), 'shuffle'],
  ],
  progress: () => [
    ['new', $L('Start something new'), $L("Shows you haven't started"), 'star'],
    ['started', $L('Keep watching'), $L('Pick up where you left off'), 'playCircleFill'],
    ['either', $L('Either'), $L("Doesn't matter"), 'shuffle'],
  ],
}
const LABELS = () => ({
  type: { movie: $L('A movie'), show: $L('A show'), either: $L('Movie or show') },
  time: { short: $L('Under 90 minutes'), normal: $L('About 2 hours'), long: $L('An epic'), any: $L('Any length') },
  seen: { new: $L('Something new'), rewatch: $L('A rewatch'), either: $L('Seen or not') },
  progress: { new: $L('Something new'), started: $L('Keep watching'), either: $L('New or started') },
})
const RELAXED_NAMES = () => ({ seen: $L('seen it'), progress: $L('new or started'), time: $L('time'), genre: $L('genre'), library: $L('library') })
const chipIcon = (k, v) => {
  if (k === 'type') return v === 'movie' ? 'movie' : v === 'show' ? 'tv' : 'shuffle'
  if (k === 'seen') return v === 'rewatch' ? 'replay' : 'star'
  return { library: 'grid_view', genre: 'book_sell_outlined', time: 'scheduleRounded', progress: 'playCircleFill' }[k]
}
const statusOf = (it) => {
  const u = (it && it.UserData) || {}
  if (u.Played) return $L('Watched')
  const someSeen = u.UnplayedItemCount != null && it.RecursiveItemCount > u.UnplayedItemCount
  return u.PlaybackPositionTicks > 0 || u.PlayedPercentage > 0 || someSeen ? $L('In progress') : ''
}

export default function ShuffleOverlay(props) {
  const [shown, setShown] = createSignal(false)
  const [fontsIn, setFontsIn] = createSignal(0)
  const [a, setA] = createSignal({})
  const [step, setStep] = createSignal('')
  const [counts, setCounts] = createSignal(null)
  const [allLibs, setAllLibs] = createSignal(null)
  const [genres, setGenres] = createSignal(null)
  const [busy, setBusy] = createSignal(true)
  const [pick, setPick] = createSignal(null)
  const [failed, setFailed] = createSignal(false)
  const [zone, setZone] = createSignal('none')
  const [at, setAt] = createSignal(0)
  const [scroll, setScroll] = createSignal(0)
  const bold = uiFont('bold')
  const medium = uiFont('medium')
  const regular = uiFont()
  const server = () => getServerUrl()
  const my = { unified: null, gen: 0, genreKey: '', lastOpt: 0, libs: null }

  const look = createMemo(() => {
    const th = theme()
    return {
      r: (v) => (th.isPixel ? 0 : v),
      scrim: rgba(th.scrim, 0.7),
      panel: rgba(th.background, 1),
      panelEdge: { width: th.isPixel ? 3 : 1, color: hex(th.os(0.1)) },
      bgA: (al) => rgba(th.background, al),
      accent: th.accent,
      tint: th.accentA(0.2),
      accentEdge: { width: 3, color: hex(th.accent) },
      currentEdge: { width: 2, color: hex(th.accent) },
      pillEdge: { width: 2, color: hex(th.os(0.3)) },
      chipEdge: { width: 1, color: hex(th.os(0.2)) },
      chipFill: rgba(th.scrim, 0.5),
      button: th.os(0.1),
      focusFill: th.buttonFocused,
      focusInk: th.onButtonFocused,
      tile: th.os(0.08),
      dot: th.os(0.14),
      todo: th.os(0.18),
      ink: th.onSurface,
      soft: th.os(0.85),
      meta: th.textSecondary,
    }
  })

  const unified = async () => {
    if (my.unified === null) my.unified = await unifiedMode()
    return my.unified
  }
  const typeLibs = createMemo(() => librariesFor(allLibs() || [], a().type))
  const steps = createMemo(() => stepsFor(a(), a().type && allLibs() ? typeLibs().length : 0))
  const isResult = () => step() === 'result'
  const stepNo = () => (isResult() ? steps().length : Math.max(0, steps().indexOf(step())))
  const libraryOf = (id) => typeLibs().find((l) => l.Id === id) || null
  const label = (k, v) => {
    if (k === 'library') return v === 'all' ? $L('All libraries') : (libraryOf(v) || {})._shuffleLabel || v
    if (k === 'genre') return v === 'any' ? $L('Any genre') : v
    return (LABELS()[k] || {})[v] || v
  }

  const options = createMemo(() => {
    fontsIn()
    const k = step()
    const cur = a()[k]
    let grid = false
    let items = []
    if (k === 'library') {
      grid = true
      items = [{ v: 'all', label: $L('All libraries'), hint: typeLibs().map((l) => l._shuffleLabel).join(', '), icon: 'grid_view' }].concat(
        typeLibs().map((l) => ({ v: l.Id, label: l._shuffleLabel, hint: l._count == null ? '' : countText(a().type, l._count), image: buildLibraryImageUrl(l, server()) }))
      )
    } else if (k === 'genre') {
      grid = true
      items = [{ v: 'any', label: $L('Any genre'), icon: 'book_sell_outlined' }].concat(
        (genres() || []).map((g) => ({ v: g.name, label: g.name, image: g.item ? buildBackdropUrl(g.item, server(), 540) : '' }))
      )
    } else if (OPTIONS[k]) {
      items = OPTIONS[k](counts()).map((o) => ({ v: o[0], label: o[1], hint: o[2], icon: o[3] }))
    }
    const caption = k === 'library'
    const h = caption ? GRID.h + GRID.caption : grid ? GRID.h : TILE.h
    const w = grid ? GRID.w : tileW(items.length || 1)
    return {
      grid,
      caption,
      h,
      cols: grid ? GRID.cols : items.length || 1,
      items: items.map((o, i) => {
        const cell = grid ? gridCell(i, h) : { x: i * (w + TILE.gap), y: 0 }
        // A simple tile's label sits at its foot, so a two line label starts a line higher.
        const twoLines = !grid && textWidth(o.label, 28, 'bold') > w - 56
        return Object.assign(o, { i, x: cell.x, y: cell.y, w, sel: cur === o.v, labelY: h - (twoLines ? 128 : 94), font: fontFor(o.label, 'bold'), hintFont: fontFor(o.hint || '') })
      }),
    }
  })
  const selectedOpt = () => Math.max(0, options().items.findIndex((o) => o.sel))
  const gridH = () => Math.ceil(options().items.length / GRID.cols) * (options().h + GRID.gap)

  const rail = createMemo(() => {
    const cur = a()
    const st = step()
    const rows = steps().map((k, n) => ({
      k,
      n,
      num: String(n + 1),
      q: COPY[k](cur)[0],
      ans: cur[k] && k !== st ? label(k, cur[k]) : '',
      done: Boolean(cur[k]) && k !== st,
      current: k === st,
    }))
    const ys = railYs(rows.map((r) => r.done))
    return rows.map((r, i) => Object.assign(r, { y: ys[i], h: r.done ? RAIL.doneH : RAIL.rowH }))
  })
  const doneRows = () => rail().filter((r) => r.done).map((r) => r.n)
  const bars = createMemo(() => {
    const n = stepNo()
    return barXs(steps().length).map((b, i) => Object.assign(b, { color: i < n ? look().accent : i === n ? look().ink : look().todo }))
  })
  const pill = createMemo(() => {
    fontsIn()
    const text = $L('HELP ME PICK')
    return { text, w: 52 + textWidth(text, 20, 'bold', 1.6) + 22 }
  })
  const bottom = createMemo(() => {
    fontsIn()
    const back = stepNo() > 0 ? $L('Back') : $L('Close')
    const random = $L('Random')
    const bw = 104 + textWidth(back, 26, 'bold')
    const sw = 104 + textWidth(random, 26, 'bold')
    return [
      { i: 0, label: back, icon: 'arrow_back', x: BOX.x, w: bw },
      { i: 1, label: random, icon: 'book_casino_rounded', x: BOX.x + BOX.w - sw, w: sw },
    ]
  })

  const current = () => {
    const p = pick()
    return p && p.matches.length ? p.matches[p.pos] : null
  }
  const chips = createMemo(() => {
    fontsIn()
    const cur = a()
    const list = steps().filter((k) => cur[k]).map((k) => ({ k, label: label(k, cur[k]), icon: chipIcon(k, cur[k]) }))
    list.push({ k: 'over', label: $L('Start over'), icon: '' })
    const widths = list.map((c) => (c.icon ? 56 : 24) + textWidth(c.label, 22, 'bold') + 24)
    const xs = rowXs(widths, CHIP.x, CHIP.gap)
    return list.map((c, i) => Object.assign(c, { i, x: xs[i], w: widths[i], font: fontFor(c.label, 'bold') }))
  })
  const meta = createMemo(() => {
    fontsIn()
    const it = current()
    const out = { rating: null, texts: [] }
    let x = 124
    if (it && it.OfficialRating) {
      const w = 16 + textWidth(it.OfficialRating, 20, 'bold')
      out.rating = { text: it.OfficialRating, x, w }
      x += w + 18
    }
    getInfoBits(it).forEach((text) => {
      out.texts.push({ x, text, font: fontFor(text) })
      x += textWidth(text, 22) + 20
    })
    out.end = x
    return out
  })
  const status = createMemo(() => {
    fontsIn()
    const text = statusOf(current())
    return text ? { text, x: meta().end, w: 28 + textWidth(text, 18, 'bold') } : null
  })
  const actions = createMemo(() => {
    fontsIn()
    const p = pick()
    const list = [
      { label: $L('Play'), icon: 'play_arrow' },
      { label: $L('More info'), icon: 'info' },
      { label: p && p.matches.length > 1 ? $L('Not this one') : $L('Shuffle again'), icon: 'shuffle' },
    ]
    const widths = list.map((b) => 108 + textWidth(b.label, 26, 'bold'))
    const xs = rowXs(widths, ACTIONS.x, ACTIONS.gap)
    return list.map((b, i) => Object.assign(b, { i, x: xs[i], w: widths[i] }))
  })
  const also = createMemo(() => {
    const p = pick()
    if (!p || !p.matches.length) return []
    const idxs = alsoFits(p.matches.length, p.pos)
    const xs = alsoXs(idxs.length)
    return idxs.map((idx, i) => ({ i, idx, x: xs[i], image: buildItemImageUrl(p.matches[idx], server(), getApiKey()) }))
  })
  const relaxedText = () => {
    const p = pick()
    if (!p || !p.relaxed.length) return ''
    const names = RELAXED_NAMES()
    const list = p.relaxed.map((k) => names[k]).join(` ${$L('and')} `)
    const line = p.relaxed.length > 1
      ? $L('Nothing matched every answer, so this pick ignores your {list} answers.')
      : $L('Nothing matched every answer, so this pick ignores your {list} answer.')
    return line.replace('{list}', list)
  }
  const countLine = () => {
    const p = pick()
    if (!p || p.count == null || !p.matches.length) return ''
    const line = p.count === 1 ? $L('Pick {x} of {y} match') : $L('Pick {x} of {y} matches')
    return line.replace('{x}', fmt(p.pos + 1)).replace('{y}', fmt(p.count))
  }
  const resultMessage = () => {
    if (failed()) return $L('Unable to connect to server')
    const p = pick()
    if (!p) return $L('Loading...')
    return p.matches.length ? '' : $L('Nothing to pick from')
  }
  const backdrop = () => (current() ? buildBackdropUrl(current(), server(), 1920) : '')

  const focus = (z, i) => {
    batch(() => {
      setZone(z)
      setAt(i)
      if (z === 'opts') {
        my.lastOpt = i
        if (options().grid) setScroll(gridScroll(i, scroll(), options().h))
      }
    })
  }
  const toRail = () => {
    const rows = doneRows()
    if (!rows.length) return
    const before = rows.filter((n) => n < stepNo())
    focus('rail', before.length ? before[before.length - 1] : rows[0])
  }

  // Libraries start loading on mount, so the first question shows at once.
  const ensureLibs = async () => {
    if (allLibs()) return
    setBusy(true)
    let list = []
    try {
      list = await my.libs
    } catch (e) {
      console.error('[shuffle] libraries failed', e)
    }
    batch(() => {
      setAllLibs(list || [])
      setBusy(false)
    })
  }
  // The names show as soon as they arrive, and the pictures fill in when the sample lands.
  const loadGenres = async () => {
    const cur = a()
    const key = (cur.type || '') + '|' + (cur.library || '')
    if (my.genreKey === key && genres()) return
    my.genreKey = key
    batch(() => {
      setGenres(null)
      setBusy(true)
    })
    const q = { api, unifiedMode: await unified(), a: cur, library: isSet(cur.library) ? libraryOf(cur.library) : null }
    const sample = fetchGenreSample(q)
    let names = []
    try {
      names = await fetchGenreNames(q)
    } catch (e) {
      console.error('[shuffle] genres failed', e)
    }
    if (my.genreKey !== key) return
    batch(() => {
      setGenres(genreTiles(names, []))
      setBusy(false)
    })
    if (step() === 'genre') focus('opts', selectedOpt())
    const art = await sample
    if (my.genreKey === key) setGenres(genreTiles(names, art))
  }
  const go = (k) => {
    if (!k) return showResult()
    my.gen++
    setStep(k)
    setScroll(0)
    focus('opts', selectedOpt())
    if (k === 'genre') loadGenres()
  }
  const showResult = async (from) => {
    const gen = ++my.gen
    batch(() => {
      setStep('result')
      setPick(null)
      setFailed(false)
      setZone('none')
    })
    const cur = a()
    try {
      const r = await fetchPick({ api, unifiedMode: await unified(), a: cur, library: isSet(cur.library) ? libraryOf(cur.library) : null })
      if (gen !== my.gen) return
      // A fresh batch shouldn't start on the title the viewer just said no to.
      if (from && r.matches.length > 1 && r.matches[0].Id === from.Id) r.matches.push(r.matches.shift())
      setPick({ matches: r.matches, pos: 0, count: r.count, relaxed: r.relaxed })
      if (r.matches.length) focus('actions', from ? 2 : 0)
      else focus('chips', chips().length - 1)
    } catch (e) {
      if (gen !== my.gen) return
      console.error('[shuffle] pick failed', e)
      setFailed(true)
      focus('retry', 0)
    }
  }
  const begin = async () => {
    my.gen++
    const preset = PRESET[settings.get('shuffleContentType')]
    batch(() => {
      setA(preset ? { type: preset } : {})
      setPick(null)
      setFailed(false)
      setStep('')
      setZone('none')
    })
    if (preset) await ensureLibs()
    setBusy(false)
    go(nextStep(steps(), a()))
  }

  const choose = async (v) => {
    const k = step()
    setA(withAnswer(a(), k, v))
    if (k === 'type') await ensureLibs()
    go(nextStep(steps(), a()))
  }
  const surpriseMe = async () => {
    if (!a().type) setA(withAnswer(a(), 'type', 'either'))
    await ensureLibs()
    setA(surprised(a(), steps()))
    showResult()
  }
  const back = () => {
    if (isResult()) return go(steps()[steps().length - 1])
    const i = steps().indexOf(step())
    if (i > 0) go(steps()[i - 1])
    else close()
  }
  const reroll = () => {
    const p = pick()
    if (p.pos + 1 < p.matches.length) return setPick(Object.assign({}, p, { pos: p.pos + 1 }))
    showResult(current())
  }
  const leave = (route) => {
    const [path, data] = route(current())
    router.to(path, data)
    if (props.onClose) props.onClose(true)
  }
  const close = () => props.onClose && props.onClose(false)

  const onMove = (dir) => {
    const z = zone()
    if (z === 'opts') {
      const o = options()
      const n = gridMove(at(), dir, o.items.length, o.cols)
      if (n >= 0) focus('opts', n)
      else if (dir === 'left') toRail()
      else if (dir === 'down') focus('bottom', 0)
    } else if (z === 'rail') {
      const rows = doneRows()
      const i = rows.indexOf(at())
      if (dir === 'up' && i > 0) focus('rail', rows[i - 1])
      else if (dir === 'down' && i < rows.length - 1) focus('rail', rows[i + 1])
      else if (dir === 'right') focus('opts', Math.min(my.lastOpt, options().items.length - 1))
      else if (dir === 'down') focus('bottom', 0)
    } else if (z === 'bottom') {
      if (dir === 'left' && at() === 1) focus('bottom', 0)
      else if (dir === 'left') toRail()
      else if (dir === 'right') focus('bottom', 1)
      else if (dir === 'up' && options().items.length) focus('opts', Math.min(my.lastOpt, options().items.length - 1))
    } else if (z === 'chips') {
      if (dir === 'left' && at() > 0) focus('chips', at() - 1)
      else if (dir === 'right' && at() < chips().length - 1) focus('chips', at() + 1)
      else if (dir === 'down' && current()) focus('actions', 0)
      else if (dir === 'down' && failed()) focus('retry', 0)
    } else if (z === 'actions') {
      if (dir === 'left' && at() > 0) focus('actions', at() - 1)
      else if (dir === 'right' && at() < 2) focus('actions', at() + 1)
      else if (dir === 'right' && also().length) focus('also', 0)
      else if (dir === 'up') focus('chips', 0)
    } else if (z === 'also') {
      if (dir === 'left' && at() > 0) focus('also', at() - 1)
      else if (dir === 'left') focus('actions', 2)
      else if (dir === 'right' && at() < also().length - 1) focus('also', at() + 1)
      else if (dir === 'up') focus('chips', 0)
    } else if (z === 'retry' && dir === 'up') focus('chips', 0)
    return true
  }
  const onEnter = () => {
    const z = zone()
    if (z === 'opts') {
      const o = options().items[at()]
      if (o) choose(o.v)
    } else if (z === 'rail') go(rail()[at()].k)
    else if (z === 'bottom') {
      if (at() === 0) back()
      else surpriseMe()
    } else if (z === 'chips') {
      const c = chips()[at()]
      if (c.k === 'over') begin()
      else go(c.k)
    } else if (z === 'actions') {
      if (at() === 0) leave(playRoute)
      else if (at() === 1) leave(routeForItem)
      else reroll()
    } else if (z === 'also') {
      setPick(Object.assign({}, pick(), { pos: also()[at()].idx }))
      focus('actions', 0)
    } else if (z === 'retry') showResult()
    return true
  }
  const locked = () => busy() || zone() === 'none'

  let root
  onMount(() => {
    root.setFocus()
    setShown(true)
    fontsReady().then(() => setFontsIn(fontsIn() + 1))
    const u = unified()
    my.libs = u.then((unifiedMode) => fetchPickLibraries({ api, unifiedMode }))
    my.libs.then(
      (list) => setAllLibs(list || []),
      () => {}
    )
    u.then((unifiedMode) => fetchTypeCounts({ api, unifiedMode })).then(setCounts, () => setCounts(null))
    begin()
  })

  const on = (z, i) => zone() === z && at() === i
  // The Magic Remote's cursor focuses what it's on, and a click is OK (app/pointer.js). A grid option cut off
  // at the edge waits for a click, since focusing it scrolls the grid out from under the cursor.
  const point = (z, i) => () => {
    if (!locked() && !on(z, i)) focus(z, i)
  }
  const showsWhole = (i) => !options().grid || gridScroll(i, scroll(), options().h) === scroll()
  const clickOpt = (i) => {
    if (locked()) return false
    focus('opts', i)
    return true
  }
  const question = () => (step() && !isResult() ? COPY[step()](a()) : ['', ''])
  const Check = (p) => (
    <view x={p.x} y={p.y} width={p.size} height={p.size} borderRadius={p.size / 2} color={look().accent}>
      <view x={p.size * 0.18} y={p.size * 0.18} width={p.size * 0.64} height={p.size * 0.64} src="icons/check.webp" color="#ffffff" />
    </view>
  )
  return (
    <view
      ref={(n) => {
        root = n
        if (props.ref) props.ref(n)
      }}
      width={1920}
      height={1080}
      alpha={shown() ? 1 : 0}
      transition={tx({ alpha: EASE(180) })}
      onLeft={() => locked() || onMove('left')}
      onRight={() => locked() || onMove('right')}
      onUp={() => locked() || onMove('up')}
      onDown={() => locked() || onMove('down')}
      onEnter={() => locked() || onEnter()}
      onBack={() => {
        back()
        return true
      }}
    >
      <view width={1920} height={1080} color={look().scrim} />
      <view x={PANEL.x} y={PANEL.y} width={PANEL.w} height={PANEL.h} borderRadius={look().r(PANEL.r)} color={CLEAR} shadow={PANEL_SHADOW} />
      <view x={PANEL.x} y={PANEL.y} width={PANEL.w} height={PANEL.h} borderRadius={look().r(PANEL.r)} color={look().panel} border={look().panelEdge} />

      <view alpha={isResult() ? 0 : 1}>
        <view x={BOX.x} y={BOX.y} width={pill().w} height={48} borderRadius={24} color={CLEAR} border={look().pillEdge}>
          <view x={22} y={12} width={24} height={24} src="icons/shuffle.webp" color={look().accent} />
          <text fontFamily={bold} fontSize={20} lineHeight={24} letterSpacing={1.6} x={56} y={12} color={look().ink}>
            {pill().text}
          </text>
        </view>
        <text fontFamily={bold} fontSize={24} lineHeight={30} x={BOX.x + BOX.w} y={94} mountX={1} color={look().meta}>
          {$L('Question {n} of {m}').replace('{n}', String(Math.min(stepNo() + 1, steps().length))).replace('{m}', String(steps().length))}
        </text>
        <view>
          <For each={bars()}>{(b) => <view x={b.x} y={152} width={b.w} height={6} borderRadius={3} color={b.color} />}</For>
        </view>

        <text fontFamily={bold} fontSize={18} lineHeight={22} letterSpacing={1.6} x={RAIL.x} y={196} color={look().meta}>
          {$L('YOUR ANSWERS')}
        </text>
        <view>
          <For each={rail()}>
            {(r) => {
              const lit = () => on('rail', r.n)
              const ink = () => (lit() ? look().focusInk : look().ink)
              return (
                <view x={RAIL.x} y={r.y} width={RAIL.w} height={r.h} onPointerOver={r.done ? point('rail', r.n) : undefined}>
                  <view width={RAIL.w} height={r.h} borderRadius={look().r(14)} color={lit() ? look().focusFill : r.current ? look().tint : look().tile} />
                  <view width={RAIL.w} height={r.h} borderRadius={look().r(14)} color={CLEAR} border={look().currentEdge} alpha={r.current && !lit() ? 1 : 0} />
                  <view>
                    <Show when={r.done} fallback={<view x={18} y={(r.h - 34) / 2} width={34} height={34} borderRadius={17} color={look().dot} />}>
                      <Check x={18} y={(r.h - 34) / 2} size={34} />
                    </Show>
                  </view>
                  <text fontFamily={bold} fontSize={18} lineHeight={22} x={35} y={(r.h - 22) / 2} mountX={0.5} color={look().ink} alpha={r.done ? 0 : 1}>
                    {r.num}
                  </text>
                  <text
                    fontFamily={r.current ? bold : fontFor(r.q)}
                    fontSize={19}
                    lineHeight={24}
                    x={67}
                    y={r.done ? 16 : (r.h - 24) / 2}
                    maxWidth={RAIL.w - (r.done ? 170 : 86)}
                    maxLines={1}
                    color={lit() ? look().focusInk : r.done ? look().meta : look().soft}
                  >
                    {r.q}
                  </text>
                  <text fontFamily={fontFor(r.ans, 'bold')} fontSize={21} lineHeight={26} x={67} y={44} maxWidth={RAIL.w - 170} maxLines={1} color={ink()}>
                    {r.ans}
                  </text>
                  <text fontFamily={bold} fontSize={20} lineHeight={24} x={RAIL.w - 24} y={(r.h - 24) / 2} mountX={1} color={lit() ? look().focusInk : look().accent} alpha={r.done ? 1 : 0}>
                    {$L('Change')}
                  </text>
                </view>
              )
            }}
          </For>
        </view>

        <text fontFamily={bold} fontSize={20} lineHeight={24} letterSpacing={2} x={MAIN.x} y={196} color={look().accent}>
          {step() ? $L('QUESTION {n}').replace('{n}', String(stepNo() + 1)) : ''}
        </text>
        <text fontFamily={fontFor(question()[0], 'bold')} fontSize={54} lineHeight={64} x={MAIN.x} y={224} maxWidth={MAIN.w} maxLines={1} color={look().ink}>
          {question()[0]}
        </text>
        <text fontFamily={fontFor(question()[1])} fontSize={26} lineHeight={32} x={MAIN.x} y={296} maxWidth={MAIN.w} maxLines={1} color={look().meta}>
          {question()[1]}
        </text>

        <view
          x={(options().grid ? GRID.x : MAIN.x) - OPTS.pad}
          y={OPTS.y - OPTS.pad}
          width={(options().grid ? MAIN.w - 2 * OPTS.pad : MAIN.w) + 2 * OPTS.pad}
          height={OPTS.h + 2 * OPTS.pad}
          clipping
        >
          <view x={OPTS.pad} y={OPTS.pad - scroll()} width={MAIN.w} height={Math.max(OPTS.h, gridH())} transition={tx({ y: EASE(160) })}>
            <For each={busy() ? [] : options().items}>
              {(o) => {
                const lit = () => on('opts', o.i)
                const grid = options().grid
                const caption = options().caption
                const h = options().h
                const artH = caption ? GRID.h : h
                return (
                  <view
                    x={o.x}
                    y={o.y}
                    width={o.w}
                    height={h}
                    pivot={0.5}
                    scale={lit() ? 1.04 : 1}
                    transition={tx({ scale: EASE(140) })}
                    onPointerOver={() => showsWhole(o.i) && point('opts', o.i)()}
                    onPointerClick={() => clickOpt(o.i)}
                  >
                    <view width={o.w} height={h} borderRadius={look().r(16)} color={o.sel ? look().tint : look().tile} />
                    <view>
                      <Show when={o.image}>
                        <view width={o.w} height={artH} borderRadius={caption && look().r(16) ? [16, 16, 0, 0] : look().r(16)} src={o.image} textureOptions={COVER} />
                      </Show>
                    </view>
                    <view>
                      <Show when={o.image && !caption}>
                        <view y={h - 96} width={o.w} height={96} borderRadius={look().r(16)} colorTop="#00000000" colorBottom="#000000d9" />
                      </Show>
                    </view>
                    <view>
                      <Show when={o.icon}>
                        <view
                          x={caption ? (o.w - 56) / 2 : 26}
                          y={caption ? (artH - 56) / 2 : grid ? 22 : 30}
                          width={caption ? 56 : 40}
                          height={caption ? 56 : 40}
                          src={`icons/${o.icon}.webp`}
                          color={look().accent}
                        />
                      </Show>
                    </view>
                    <view>
                      <Show when={!grid}>
                        <text fontFamily={o.font} fontSize={28} lineHeight={34} x={26} y={o.labelY} maxWidth={o.w - 52} maxLines={2} color={look().ink}>
                          {o.label}
                        </text>
                        <text fontFamily={o.hintFont} fontSize={21} lineHeight={26} x={26} y={h - 52} maxWidth={o.w - 52} maxLines={1} color={look().meta}>
                          {o.hint || ''}
                        </text>
                      </Show>
                    </view>
                    <view>
                      <Show when={grid}>
                        <text fontFamily={o.font} fontSize={26} lineHeight={32} x={18} y={caption ? artH + 18 : o.hint ? h - 72 : h - 46} maxWidth={o.w - 36} maxLines={1} color={caption ? look().ink : '#ffffff'}>
                          {o.label}
                        </text>
                        <text fontFamily={o.hintFont} fontSize={20} lineHeight={24} x={18} y={caption ? artH + 58 : h - 36} maxWidth={o.w - 36} maxLines={1} color={caption ? look().meta : '#ffffffcc'}>
                          {o.hint || ''}
                        </text>
                      </Show>
                    </view>
                    <view>
                      <Show when={o.sel}>
                        <Check x={o.w - 44} y={14} size={30} />
                      </Show>
                    </view>
                    <view width={o.w} height={h} borderRadius={look().r(16)} color={CLEAR} border={look().accentEdge} alpha={lit() ? 1 : 0} />
                  </view>
                )
              }}
            </For>
          </view>
        </view>
        <text fontFamily={medium} fontSize={24} lineHeight={30} x={MAIN.x} y={OPTS.y + 20} color={look().meta} alpha={busy() ? 1 : 0}>
          {$L('Loading...')}
        </text>

        <view>
          <For each={bottom()}>
            {(b) => {
              const lit = () => on('bottom', b.i)
              return (
                <view x={b.x} y={BOTTOM.y} width={b.w} height={BOTTOM.h} pivot={0.5} scale={lit() ? 1.04 : 1} transition={tx({ scale: EASE(140) })} onPointerOver={point('bottom', b.i)}>
                  <view width={b.w} height={BOTTOM.h} borderRadius={look().r(18)} color={lit() ? look().focusFill : look().button} />
                  <view x={38} y={(BOTTOM.h - 30) / 2} width={30} height={30} src={`icons/${b.icon}.webp`} color={lit() ? look().focusInk : look().ink} />
                  <text fontFamily={bold} fontSize={26} lineHeight={32} x={78} y={(BOTTOM.h - 32) / 2} color={lit() ? look().focusInk : look().ink}>
                    {b.label}
                  </text>
                </view>
              )
            }}
          </For>
        </view>
      </view>

      <view alpha={isResult() ? 1 : 0}>
        <view>
          <Show when={backdrop()}>
            <view x={PANEL.x} y={PANEL.y} width={PANEL.w} height={PANEL.h} borderRadius={look().r(PANEL.r)} src={backdrop()} textureOptions={COVER} />
          </Show>
        </view>
        <view x={PANEL.x} y={PANEL.y} width={1180} height={PANEL.h} borderRadius={look().r(PANEL.r) ? [PANEL.r, 0, 0, PANEL.r] : 0} colorLeft={look().bgA(0.94)} colorRight={look().bgA(0)} />
        <view x={PANEL.x} y={PANEL.y + 400} width={PANEL.w} height={PANEL.h - 400} borderRadius={look().r(PANEL.r) ? [0, 0, PANEL.r, PANEL.r] : 0} colorTop={look().bgA(0)} colorBottom={look().bgA(0.96)} />

        <view>
          <For each={chips()}>
            {(c) => {
              const lit = () => on('chips', c.i)
              return (
                <view x={c.x} y={CHIP.y} width={c.w} height={CHIP.h} onPointerOver={point('chips', c.i)}>
                  <view width={c.w} height={CHIP.h} borderRadius={26} color={lit() ? look().focusFill : look().chipFill} />
                  <view width={c.w} height={CHIP.h} borderRadius={26} color={CLEAR} border={look().chipEdge} alpha={lit() ? 0 : 1} />
                  <view>
                    <Show when={c.icon}>
                      <view x={18} y={13} width={26} height={26} src={`icons/${c.icon}.webp`} color={lit() ? look().focusInk : look().accent} />
                    </Show>
                  </view>
                  <text fontFamily={c.font} fontSize={22} lineHeight={28} x={c.icon ? 56 : 24} y={12} color={lit() ? look().focusInk : c.icon ? look().ink : look().accent}>
                    {c.label}
                  </text>
                </view>
              )
            }}
          </For>
        </view>

        <text fontFamily={fontFor(relaxedText())} fontSize={22} lineHeight={30} x={124} y={432} maxWidth={1100} maxLines={2} color={RELAXED_INK}>
          {relaxedText()}
        </text>
        <text fontFamily={bold} fontSize={40} lineHeight={48} x={124} y={520} maxWidth={1500} maxLines={1} color={look().ink}>
          {resultMessage()}
        </text>
        <view>
          <Show when={failed()}>
            <view x={124} y={ACTIONS.y} width={260} height={ACTIONS.h} onPointerOver={point('retry', 0)}>
              <view width={260} height={ACTIONS.h} borderRadius={look().r(18)} color={on('retry', 0) ? look().focusFill : look().accent} />
              <text fontFamily={bold} fontSize={26} lineHeight={32} x={130} y={22} mountX={0.5} color={on('retry', 0) ? look().focusInk : '#ffffff'}>
                {$L('Try Again')}
              </text>
            </view>
          </Show>
        </view>

        <view alpha={current() ? 1 : 0}>
          <text fontFamily={bold} fontSize={22} lineHeight={26} letterSpacing={2} x={124} y={486} color={look().accent}>
            {pick() && pick().relaxed.length ? $L('CLOSEST MATCH') : $L('PICKED FOR YOU')}
          </text>
          <text fontFamily={fontFor((current() || {}).Name || '', 'bold')} fontSize={64} lineHeight={76} x={124} y={518} maxWidth={1560} maxLines={1} color={look().ink}>
            {(current() || {}).Name || ''}
          </text>
          <view>
            <Show when={meta().rating}>
              <view x={meta().rating.x} y={608} width={meta().rating.w} height={32} borderRadius={4} color={CLEAR} border={{ width: 2, color: hex(look().soft) }}>
                <text fontFamily={bold} fontSize={20} lineHeight={24} x={8} y={4} color={look().ink}>
                  {meta().rating.text}
                </text>
              </view>
            </Show>
          </view>
          <view>
            <For each={meta().texts}>
              {(mt) => (
                <text fontFamily={mt.font} fontSize={22} lineHeight={28} x={mt.x} y={610} color={look().soft}>
                  {mt.text}
                </text>
              )}
            </For>
          </view>
          <view>
            <Show when={status()}>
              <view x={status().x} y={608} width={status().w} height={32} borderRadius={16} color={look().bgA(0.85)} border={look().currentEdge}>
                <text fontFamily={bold} fontSize={18} lineHeight={22} x={14} y={5} color={look().accent}>
                  {status().text}
                </text>
              </view>
            </Show>
          </view>
          <text fontFamily={fontFor((current() || {}).Overview || '')} fontSize={24} lineHeight={32} x={124} y={660} maxWidth={960} maxLines={3} color={look().soft}>
            {(current() || {}).Overview || ''}
          </text>
          <view>
            <For each={actions()}>
              {(b) => {
                const lit = () => on('actions', b.i)
                const fill = () => (lit() ? look().focusFill : b.i === 0 ? look().accent : look().button)
                const ink = () => (lit() ? look().focusInk : '#ffffff')
                return (
                  <view x={b.x} y={ACTIONS.y} width={b.w} height={ACTIONS.h} pivot={0.5} scale={lit() ? 1.04 : 1} transition={tx({ scale: EASE(140) })} onPointerOver={point('actions', b.i)}>
                    <view width={b.w} height={ACTIONS.h} borderRadius={look().r(18)} color={fill()} />
                    <view x={38} y={(ACTIONS.h - 32) / 2} width={32} height={32} src={`icons/${b.icon}.webp`} color={ink()} />
                    <text fontFamily={bold} fontSize={26} lineHeight={32} x={82} y={(ACTIONS.h - 32) / 2} color={ink()}>
                      {b.label}
                    </text>
                  </view>
                )
              }}
            </For>
          </view>
          <text fontFamily={regular} fontSize={20} lineHeight={24} x={124} y={998} color={look().meta}>
            {countLine()}
          </text>
          <text fontFamily={bold} fontSize={18} lineHeight={22} letterSpacing={1.6} x={also().length ? also()[0].x : 0} y={ALSO.y - 36} color={look().meta} alpha={also().length ? 1 : 0}>
            {$L('ALSO FITS')}
          </text>
          <view>
            <For each={also()}>
              {(p) => {
                const lit = () => on('also', p.i)
                return (
                  <view x={p.x} y={ALSO.y} width={ALSO.w} height={ALSO.h} pivot={0.5} scale={lit() ? 1.08 : 1} transition={tx({ scale: EASE(140) })} onPointerOver={point('also', p.i)}>
                    <view width={ALSO.w} height={ALSO.h} borderRadius={8} color={look().tile} />
                    <view width={ALSO.w} height={ALSO.h} borderRadius={8} src={p.image} textureOptions={COVER} />
                    <view width={ALSO.w} height={ALSO.h} borderRadius={8} color={CLEAR} border={look().accentEdge} alpha={lit() ? 1 : 0} />
                  </view>
                )
              }}
            </For>
          </view>
        </view>
      </view>
    </view>
  )
}
