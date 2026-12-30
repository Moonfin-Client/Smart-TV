import $L from '../services/i18n.js'
import { Show, batch, createEffect, createMemo, createSignal, lazy, on, onCleanup, onMount, untrack } from 'solid-js'
import { Dynamic, getRenderer } from '@solidtv/solid'
import { barComponent } from '../ui/components/home/bars.js'
import StackBackdrop from '../ui/components/home/StackBackdrop.jsx'
import HomeRows from '../ui/components/home/HomeRows.jsx'
import DetailSection from '../ui/components/home/DetailSection.jsx'
import HomeSkeleton, { skeletonBoxes } from '../ui/components/home/HomeSkeleton.jsx'
import WatchPartyAlert from '../ui/components/home/WatchPartyAlert.jsx'
import { ALERT_MS, alertOf, createPartyRooms, partiesEnabled, partyRowOf } from '../ui/components/home/partyRooms.js'
import { barEnabled, featuredKey, loadFeaturedItems, missingFeaturedIds } from '../ui/components/home/featured.js'
import { barShare } from '../ui/components/home/barTree.js'
import { drawnBarStyle, mediaBarTree } from '../state/themeTrees.js'
import { homeLook, placeholderCard } from '../ui/components/home/look.js'
import { allRowsBand, rowTypesOf } from '../utils/homeRowTypes.js'
import { onScreen } from '../ui/components/home/onScreen.js'
import { backdropFor, barBand, barPeek, barRowsMargin, createBackdropFocus, createRowLooks, createRowPreview, infoBand, sameBand, shapeRows } from '../ui/components/home/rowStack.js'
import { setNavFeatured } from '../ui/components/nav/navEntries.js'
import { uiFont } from '../ui/text.js'
import { forgetSharedReads, homeRowsKey, isExternalItem, loadHomeSection, noteHomeRows, pageRow, parseHiddenMap, placeholderRow, planHomeRows, readHomeSection, serverLibraries, withHiddenLists } from '../state/homeRows.js'
import * as cache from '../state/browseCache.js'
import { playbackClosing } from '../state/playbackClose.js'
import * as serverSocket from '../services/serverSocket.js'
import * as storage from '../services/storage.js'
import * as userDataSync from '../services/userDataSync.js'
import { playRoute, routeForItem, routeForLibrary } from '../state/libraryRoutes.js'
import { menuOptions } from '../ui/components/modals/menuHold.js'
import { getStore } from '../state/store.js'
import * as settings from '../state/settings.js'
import { playThemeMusic, releaseThemeMusic } from '../state/themeMusic.js'
import { shell, shellApp } from '../state/shell/shellState.js'
import { getApiKey, getServerUrl, getUserId } from '../services/jellyfinApi.js'
import { getActiveParentalFilter, getBlockedRatings } from '../services/parentalControls.js'
import { withoutBlockedOrUnrated } from '../utils/parentalFilter.js'
import { openSeerrCard } from './Seerr/seerrModels.js'
import { isLiveTvProgram } from '../utils/liveTvLibrary.js'
import { isSiloServer } from '../utils/siloUrls.js'
import { afterHomeReady, markHomeReady } from '../utils/homeReady.js'
import { isKidsMode } from '../utils/kidsMode.js'
import { router } from '../app/router.js'
import { focusNav } from '../app/focus.js'
import { afterDraw } from '../ui/afterDraw.js'
import { whenBackdrop } from '../ui/whenBackdrop.js'

const KidsHome = lazy(() => import('./Kids/KidsHome.jsx'))

// Home has two modes: the media bar filling the screen, and the rows. Down from the bar shows the
// rows, Up from the first row shows the bar again, and the swap is instant. The rows sit in a band
// below the bar while it's up, where only a row peek, the Banner bar or the Aya frame leave room to
// see them. While the bar's trailer shows, the backdrop and the page fill go clear so the video
// under the canvas shows through.

cache.setCacheStorage(storage)

// The first eight sections load with Home and the rest as focus comes near them.
const EAGER_SECTIONS = 8
const NEAR_ROWS_ABOVE = 2
const NEAR_ROWS_BELOW = 5
// The sections built before loading ends.
const FIRST_PHASE = { resume: true, nextup: true, 'continue-nextup': true, 'library-tiles': true, librarybuttons: true, livetv: true }
// What refreshVolatileData and refreshRecentRows read again.
const VOLATILE = { resume: true, nextup: true, 'continue-nextup': true, onnow: true }
const RECENT = { 'latest-media': true, 'recently-released': true }
// The rows a reread may empty. Their failed reads come back as null, while the other loaders turn a
// failure into an empty list, so those keep their cards when a reread comes back empty.
const CLEARABLE = { resume: true, nextup: true, 'continue-nextup': true, resumeaudio: true }
// What a hide reads again: Continue Watching and Next Up, and Continue Listening, which the server
// empties as the hide clears an audio item's play state.
const HIDE_REREAD = { ...VOLATILE, resumeaudio: true }
// Rows the load just read aren't read again when Home first shows.
const LOAD_FRESH_MS = 10000
const SETTINGS_DEBOUNCE_MS = 400
const BAR_ART_WAIT_MS = 2000

// Whether a row read again holds what it held. Functions (a row's readHead) don't count.
const sameRow = (a, b) => {
  try {
    return JSON.stringify(a) === JSON.stringify(b)
  } catch (e) {
    return false
  }
}

// Kids Mode gets its own Home. Turning the mode on or off resets the page stack, so the swap never
// happens under the child's focus.
export default function Home(props) {
  return (
    <Show when={isKidsMode(settings.all())} fallback={<FullHome {...props} />}>
      <KidsHome {...props} />
    </Show>
  )
}

function FullHome(props) {
  const store = getStore()
  const page = props.page
  const [rows, setRows] = createSignal([])
  const [mode, setMode] = createSignal(barEnabled() ? 'bar' : 'rows')
  const [featured, setFeatured] = createSignal([])
  const [barStyle, setBarStyle] = createSignal(drawnBarStyle(settings.all()))
  // The theme's own bar layout, built on the Moonfin bar and drawn in its share of the screen
  const [barTree, setBarTree] = createSignal(mediaBarTree(settings.all()))
  const [loading, setLoading] = createSignal(true)
  const [backItem, setBackItem] = createSignal(null)
  const [trailerOn, setTrailerOn] = createSignal(false)
  const [hole, setHole] = createSignal(null)
  // Watch Parties: the rooms for the row that goes first, and the alert for one that just started.
  const [partyRooms, setPartyRooms] = createSignal([])
  const [partyAlert, setPartyAlert] = createSignal(null)
  let root
  let bar
  let list
  let detail
  let slots = []
  let ctx = null
  let gen = 0
  // Counts load() runs, and only the latest one ends loading.
  let loadRun = 0
  // From a load's start until its first rows are in, which a full screen bar doesn't wait for.
  let starting = false
  let rowsKey
  let barKey
  // The latest bar draw started, which a load waits on before clearing the skeleton.
  let barPending = null
  let paging = {}
  let touched = false
  let stale = false
  const active = () => (page ? page.active() : true)

  const whenDrawn = page ? page.whenDrawn : createMemo
  const s = whenDrawn(() => settings.all())
  // The page's look, from All rows. Each row is drawn in its own type's look.
  const look = whenDrawn(() => homeLook(s()))
  const rowTypes = createMemo(() => rowTypesOf(s()))
  const rowLooks = createRowLooks(look)
  // The rows' node as a signal too, so the band follows the row they're on.
  const [rowsList, setRowsList] = createSignal(null)
  const partyRow = createMemo(() => (partyRooms().length && partiesEnabled() ? partyRowOf(partyRooms(), look(), store.serverType === 'jellyfin') : null))
  const shaped = whenDrawn(() => (partyRow() ? [partyRow()] : []).concat(shapeRows(rows(), s(), rowTypes(), rowLooks())))
  // The first row's title and the top half of its cards along the bottom of the bar.
  const rowPeek = createMemo(() => {
    if (mode() !== 'bar' || !barEnabled() || !featured().length) return 0
    return barPeek(shaped()[0], s(), rowTypes(), barStyle())
  })
  // Where the rows band sits: under the navbar's clip edge in rows mode, below the bar while it's
  // up, or along the bottom of the bar as a peek.
  // Classic rows with details show the focused item's in the info area at the top. The area is up
  // while one of them has focus, or the first row before any has, or All rows before rows load.
  const hasBand = () => (shaped().length ? shaped().some((r) => r.band) : allRowsBand(rowTypes()))
  const bandRow = () => {
    const all = shaped()
    if (!all.length) return hasBand()
    const node = rowsList()
    return !!((node && all[node.cur()]) || all[0]).band
  }
  const band = createMemo(
    () => {
      const L = look()
      const left = L.left
      if (mode() === 'rows') {
        // Under Classic's info area the rows start below it, and with the top bar keep its 130px clearance.
        if (bandRow()) return infoBand(left)
        const y = left ? 42 : 130
        return { y, h: 1080 - y, padTop: 0, pin: 0 }
      }
      return barBand(barStyle(), barShare(barTree()), rowPeek(), left)
    },
    undefined,
    { equals: sameBand },
  )
  const firstMargin = () => (mode() === 'bar' ? barRowsMargin(barStyle(), rowPeek()) : 40)
  // The card previews stop whenever the rows leave the screen (the bar, another page).
  const rowPreview = createRowPreview(() => active() && mode() === 'rows')
  const { previewKey, cardHole } = rowPreview
  // Every bar but Aya clears the page for its trailer. Aya's plays in its frame, so the page keeps
  // its backdrop and leaves only the frame's rounded rect clear.
  const bgClear = () => trailerOn() && !hole() && !cardHole()
  const rowsAlpha = () => (rowPeek() && trailerOn() ? 0 : 1)
  const anyLoaded = createMemo(() => rows().some((r) => !r.isPlaceholder))
  // A bar over the whole screen, with none of the rows in sight. They build once one has loaded.
  const barOnly = () => mode() === 'bar' && band().y >= 1080
  const showRows = () => !loading() && shaped().length > 0 && (!barOnly() || anyLoaded())
  const empty = () => mode() === 'rows' && !loading() && !rows().length
  const skeleton = createMemo(() => {
    if (!loading()) return null
    const L = look()
    const card = placeholderCard(L, s(), 'portrait')
    return skeletonBoxes({ style: L.style, top: L.left ? 0 : 130, inset: L.inset, cardW: card.w, cardH: card.h, spacing: L.spacing, carousel: L.style === 'carousel' })
  })
  // No backdrop while the bar is up, except behind the Aya frame, which floats in the page.
  const backdrop = () => {
    if (mode() === 'bar' && barStyle() !== 'aya') return ''
    return backdropFor(backItem())
  }

  const owner = () => ({ serverUrl: getServerUrl(), userId: getUserId() })
  const loadedRows = () => {
    const out = []
    slots.forEach((slot) => slot.loaded && slot.rows.forEach((r) => out.push(r)))
    return out
  }
  // Every loader writes Home's rows to the memory cache, and the stored copy follows.
  const remember = () => {
    cache.memoryCache.rowData = loadedRows()
    cache.memoryCache.timestamp = Date.now()
    cache.saveBrowseCache(cache.memoryCache.rowData, cache.memoryCache.libraries || [], cache.memoryCache.featuredItems, owner())
  }

  const focusZone = () => {
    if (mode() === 'bar' && bar) bar.setFocus()
    else if (list) list.setFocus()
  }

  const showBar = (items) => {
    batch(() => {
      setBarStyle(drawnBarStyle(settings.all()))
      setBarTree(mediaBarTree(settings.all()))
      setFeatured(items || [])
    })
    // Mosaic's Home tile takes its art from the bar's titles.
    setNavFeatured(items || [])
    if (!(items && items.length) && mode() === 'bar') {
      setMode('rows')
      if (active()) focusZone()
    }
  }
  // Only the latest draw publishes, so one started under older settings can't land over a newer one.
  // drawKey holds the settings the latest draw is for.
  let barDraw = 0
  let drawKey = null
  let barHeld = null
  let barDropped = []
  // `force` draws even when the bar already holds a set for these settings (a redraw). `held.up` says
  // whether primeFeatured put a stored set up, and `held.items` is that set.
  const fetchFreshFeatured = async (fallback = null, force = false, held = null) => {
    const key = cache.featuredConfigKey(settings.all())
    const mem = cache.memoryCache
    // The bar already holds a set for these settings, and a new random draw would only reshuffle it.
    // A draw still out for other settings is dropped, and one for these settings (a redraw) still lands.
    if (!force && mem.featuredItems && mem.featuredItems.length && mem.featuredConfigKey === key) {
      if (drawKey !== key) ++barDraw
      return null
    }
    const mine = ++barDraw
    const droppedBefore = barDropped.length
    const withoutDropped = (list) => (list || []).filter((item) => barDropped.indexOf(item.Id, droppedBefore) < 0)
    drawKey = key
    const storeKey = cache.mediaBarCacheKey(key, owner(), getBlockedRatings())
    const publishBar = (items) => {
      mem.featuredItems = items
      mem.featuredConfigKey = key
      cache.saveMediaBarCache(storeKey, items)
      showBar(items)
    }
    const random = (settings.get('mediaBarSourceType') || 'random') === 'random'
    let items = []
    try {
      // With a stored set up, a random draw is only for the next start, so it waits until launch is over.
      if (held && random && (await held.up)) await afterHomeReady()
      if (mine !== barDraw) return null
      items = await loadFeaturedItems()
    } catch (e) {
      console.warn('[home] media bar failed', e)
    }
    if (mine !== barDraw) return null
    items = withoutDropped(items)
    // The stored set stays up if the draw fails. A new random draw would swap the slide out from
    // under the viewer, so it only goes to storage for the next start.
    const stored = held && held.items && held.items === mem.featuredItems ? held.items : null
    if (stored && items.length && random) {
      cache.saveMediaBarCache(storeKey, items)
      return stored
    }
    if (items.length) {
      publishBar(items)
      return items
    }
    if (stored) return stored
    // The fallback is already cached under the settings it was drawn for, so a later draw tries again.
    const left = withoutDropped(fallback)
    if (left.length) {
      showBar(left)
      return left
    }
    showBar([])
    return null
  }
  // Items already remembered show on the spot, and a fresh draw only follows if the bar's settings changed.
  // Otherwise the draw starts and the last set stored for these settings shows while it runs. Silo's
  // artwork is signed per session, so a stored set would come back without pictures.
  const primeFeatured = async (remembered, rememberedKey) => {
    // A set stored before every slide went through the strict filter, or before a rating was blocked, can
    // still hold a blocked or unrated title. It shows without them and a full set is drawn again.
    const kept = withoutBlockedOrUnrated(remembered, getActiveParentalFilter())
    const redraw = kept !== remembered
    remembered = kept
    if (remembered && remembered.length) {
      cache.memoryCache.featuredItems = remembered
      cache.memoryCache.featuredConfigKey = rememberedKey
      showBar(remembered)
      fetchFreshFeatured(remembered, redraw)
      dropMissingFeatured()
      return
    }
    // Every remembered title is now blocked, so none of them stays up while the new set is drawn
    if (redraw) showBar(remembered)
    const mem = cache.memoryCache
    const key = cache.featuredConfigKey(settings.all())
    const showStored = async () => {
      const read = await (isSiloServer(getServerUrl()) ? null : cache.loadMediaBarCache(cache.mediaBarCacheKey(key, owner(), getBlockedRatings())))
      const stored = withoutBlockedOrUnrated(read, getActiveParentalFilter())
      if (!stored || !stored.length || drawKey !== key || (mem.featuredItems && mem.featuredItems.length)) return false
      held.items = stored
      mem.featuredItems = stored
      mem.featuredConfigKey = key
      showBar(stored)
      dropMissingFeatured()
      return true
    }
    const held = {}
    barHeld = held
    held.up = showStored()
    const fresh = fetchFreshFeatured(remembered, redraw, held)
    if (!(await held.up)) await fresh
  }
  const loadBar = (featured = [cache.memoryCache.featuredItems, cache.memoryCache.featuredConfigKey]) => {
    barKey = featuredKey()
    barPending = barEnabled() ? primeFeatured(featured[0], featured[1]) : (showBar([]), Promise.resolve())
  }
  // A new random set, drawn while the current one stays up and kept if the draw fails.
  let drawing = false
  const redrawMediaBar = async () => {
    if (drawing || !barEnabled()) return
    drawing = true
    // The current set stays in the cache meanwhile, so a draw that overlaps this one keeps it too.
    barPending = fetchFreshFeatured(cache.memoryCache.featuredItems, true)
    try {
      await barPending
    } finally {
      drawing = false
    }
  }
  const dropMissingFeatured = async () => {
    const mem = cache.memoryCache
    const who = mem.owner
    if (!barEnabled() || !mem.featuredItems || !mem.featuredItems.length) return
    const missing = await missingFeaturedIds(mem.featuredItems)
    const current = mem.featuredItems
    if (!missing.length || !current || mem.owner !== who || !barEnabled()) return
    const kept = current.filter((item) => missing.indexOf(item.Id) < 0)
    if (kept.length === current.length) {
      if (!featured().some((item) => missing.indexOf(item.Id) >= 0)) return
      barDropped = barDropped.concat(missing)
      showBar(current)
      return
    }
    const next = kept.length ? kept : null
    barDropped = barDropped.concat(missing)
    cache.dropStoredFeatured(missing, owner())
    if (barHeld && barHeld.items === current) barHeld.items = next
    mem.featuredItems = next
    if (next) showBar(next)
    else redrawMediaBar()
  }

  // Lays the watched state and progress heard since the rows were read, from the server's
  // UserDataChanged or a mark watched on another page, over a slot's cards.
  const withUserData = (slot) => {
    let moved = false
    const next = slot.rows.map((r) => {
      const items = r.items && userDataSync.applyAll(r.items)
      if (items === r.items) return r
      moved = true
      return { ...r, items }
    })
    if (moved) slot.rows = next
    return moved
  }
  // What a read brings back is the server's newest, so it replaces what was heard before it. The rows
  // it came with are about to be published, so Home's own listener stays out of it.
  let recording = false
  const heardFromServer = (rows) => {
    recording = true
    try {
      userDataSync.recordFromServer([].concat(...rows.map((r) => r.items || [])))
    } finally {
      recording = false
    }
  }
  // Only the warm copy follows, since the stored copy and its age are left to the server reads.
  const offUserData = userDataSync.subscribe(() => {
    if (recording || !slots.some((slot) => slot.loaded && withUserData(slot))) return
    publish()
    cache.memoryCache.rowData = loadedRows()
  })
  // Every section holds its place from the start with its title over placeholder cards, the ones
  // held back too, except a section known to come back empty, and gives way to the rows it has.
  const publish = () => {
    const before = list && rows()[list.cur()]
    const out = []
    // Two rows under one key would make the rows list hand each its props in turn without end, so
    // a repeat (the same server saved twice) is left out.
    const seen = {}
    const add = (r) => {
      if (seen[r.key]) return
      seen[r.key] = true
      out.push(r)
    }
    slots.forEach((slot) => {
      if (slot.loaded) {
        withUserData(slot)
        slot.rows.forEach(add)
      } else if (!cache.isEmptySection(slot.section.id)) add(slot.placeholder)
    })
    setRows(out)
    // Focus follows its row as others land above it, but stays on the first row until the viewer moves.
    if (list && before && touched) {
      const at = out.findIndex((r) => r.key === before.key)
      if (at >= 0 && at !== list.cur()) list.focusRow(at)
    } else if (list && !touched && list.focused()) {
      const first = out.findIndex((r) => !r.isPlaceholder)
      if (first >= 0 && first < list.cur()) list.focusRow(first)
    }
  }
  // Each section fills its own slot as it arrives, so a slow one only holds up its own rows.
  const loadSlots = (due, g) =>
    Promise.all(
      due.map((slot) => {
        slot.started = true
        return loadHomeSection(slot.section, ctx).then((got) => {
          if (g !== gen) return
          heardFromServer(got)
          slot.loaded = true
          slot.rows = got.map((r) => ({ ...r, _section: slot.section.id }))
          cache.settleSections([slot.section.id], slot.rows)
          publish()
          remember()
          // A hide while this was loading reads it again, so a card it took in before the hide goes.
          if (slot.rereadAfterLoad) {
            slot.rereadAfterLoad = false
            reloadSections({ [slot.section.id]: true })
          }
        })
      }),
    )
  const restore = (rowData) => {
    slots.forEach((slot) => {
      slot.started = true
      slot.loaded = true
      slot.rows = (rowData || []).filter((r) => r._section === slot.section.id)
      if (slot.rows.length) noteHomeRows(slot.section.id, slot.rows, ctx.s)
    })
    publish()
  }

  // Plans the sections and fills them from a cache that answers, or reads the first phase. Gives
  // back the bar's remembered items and what to do once the bar has been asked for: after a read,
  // the eager sections still to load, after a stored copy the refreshes it's due. A read hands
  // `startBar` the bar's remembered items as it starts, so the bar is asked for alongside it, and calls
  // `planned` once every section has its place.
  let loadFetchedVolatile = 0
  const loadRows = async (startBar, planned) => {
    const g = ++gen
    rowsKey = homeRowsKey()
    const plan = planHomeRows(serverLibraries() || store.libraries || [])
    ctx = plan.ctx
    paging = {}
    slots = plan.sections.map((section) => ({ section, rows: [], started: false, loaded: false, placeholder: placeholderRow(section, ctx) }))
    const st = settings.all()
    const key = cache.rowConfigKey(st)
    const mem = cache.memoryCache
    if (!cache.hasDynamicRowConfig(st)) {
      if (mem.rowConfigKey === key && mem.rowData && mem.libraries && mem.featuredItems && cache.isCacheValid(mem.timestamp, cache.CACHE_TTL_VOLATILE)) {
        restore(mem.rowData)
        return { g, featured: [mem.featuredItems, mem.featuredConfigKey] }
      }
      // Silo's artwork is signed and only known once its item is read in this session, so stored
      // rows would come back without pictures.
      const { serverUrl, userId } = owner()
      const stored = isSiloServer(serverUrl) ? null : await cache.loadBrowseCache(serverUrl, userId)
      if (g !== gen) return { g }
      const valid =
        stored &&
        (stored.rowConfigKey || 'per-library') === key &&
        cache.isCacheValid(stored.timestamp, cache.CACHE_TTL_LIBRARIES) &&
        Array.isArray(stored.libraries) &&
        stored.libraries.length > 0
      if (valid) {
        restore(stored.rowData)
        mem.libraries = stored.libraries
        mem.rowData = loadedRows()
        mem.timestamp = stored.timestamp
        // Rows stored before the recent rows had an age of their own go by when they were written.
        mem.recentAt = stored.recentAt || stored.timestamp
        mem.rowConfigKey = key
        return {
          g,
          featured: [stored.featuredItems, stored.featuredConfigKey],
          after: () => {
            if (!cache.isCacheValid(mem.recentAt, cache.CACHE_TTL_LIBRARIES)) refreshRecentRows()
            if (!cache.isCacheValid(stored.timestamp, cache.CACHE_TTL_VOLATILE)) {
              refreshVolatileData(true)
              loadFetchedVolatile = Date.now()
            }
          },
        }
      }
    }
    mem.rowConfigKey = key
    mem.libraries = serverLibraries() || store.libraries || []
    const storedRows = mem.emptySectionsSeeded ? null : cache.loadBrowseCache(owner().serverUrl, owner().userId)
    const reading = loadSlots(
      slots.filter((slot) => FIRST_PHASE[slot.section.id]),
      g,
    )
    if (startBar) startBar([mem.featuredItems, mem.featuredConfigKey])
    if (storedRows) cache.seedEmptySections(slots.map((slot) => slot.section.id), await storedRows)
    if (g !== gen) return { g }
    publish()
    if (planned) planned()
    await reading
    if (g !== gen) return { g }
    mem.recentAt = Date.now()
    loadFetchedVolatile = Date.now()
    const rest = slots.slice(0, EAGER_SECTIONS).filter((slot) => !slot.started)
    // Publishes once more, so a reload whose sections all came back empty clears the old rows.
    return { g, featured: [mem.featuredItems, mem.featuredConfigKey], after: () => loadSlots(rest, g).then(() => g === gen && publish()) }
  }

  // Loading clears once both the bar's titles and the first phase's rows are in, or the first rows
  // when there's no bar. The bar is asked for alongside those rows rather than after, and one that
  // hides them all shows without waiting for them.
  const load = async () => {
    const run = ++loadRun
    starting = true
    setLoading(true)
    setMode(barEnabled() ? 'bar' : 'rows')
    // Signing in as someone else throws the rows away. An ordinary load keeps them.
    const who = `${getApiKey()}:${getUserId()}`
    if (cache.memoryCache.owner !== who) {
      cache.clearMemoryCache()
      cache.resetEmptySections()
      cache.memoryCache.owner = who
    }
    let started = false
    const startBar = (featured) => {
      if (started) return
      started = true
      loadBar(featured)
    }
    // The bar is built and loads its art and fonts unseen behind the skeleton, and the rows build
    // after, so their build doesn't hold up the bar's first picture. A picture that's slow to come
    // doesn't hold up Home for long.
    const show = async () => {
      if (mode() === 'bar') await Promise.race([whenBackdrop(getRenderer()), new Promise((resolve) => setTimeout(resolve, BAR_ART_WAIT_MS))])
      if (run !== loadRun || !loading()) return
      setLoading(false)
      // An overlay opened while Home loaded (who's watching, an update, a message) keeps focus, and
      // Home gets it back when the overlay closes.
      if (active()) setTimeout(() => !(shellApp() && shellApp().overlay) && focusZone(), 0)
    }
    const planned = () => {
      if (barPending) barPending.then(() => run === loadRun && featured().length && barOnly() && show())
    }
    try {
      const got = await loadRows(startBar, planned)
      if (got.g !== gen) return
      startBar(got.featured)
      // The other sections load alongside the bar.
      if (got.after) got.after()
      // A bar setting changed meanwhile starts a newer draw, and the load waits for that one.
      for (let read; run === loadRun && mode() === 'bar' && read !== barPending; ) {
        read = barPending
        await read
      }
    } catch (e) {
      console.warn('[home] load failed', e)
    }
    const early = !loading()
    await show()
    if (run !== loadRun) return
    starting = false
    markHomeReady()
    // The bar was switched off before there were rows to take focus.
    if (early && mode() === 'rows' && !touched && active()) focusZone()
  }

  const applySettings = (now) => {
    const rowsChanged = homeRowsKey() !== rowsKey
    const barChanged = featuredKey() !== barKey
    if (!rowsChanged && !barChanged) return
    // A hidden Home would build rows nobody sees, so it waits to be shown.
    if (!now && !onScreen(root)) {
      stale = true
      return
    }
    stale = false
    // Row settings that land while Home still loads (the server's, just after sign-in) start the
    // load over, bar included. Reloading only the rows would leave that load waiting on rows it no
    // longer owns, and the skeleton up for good.
    if (rowsChanged && (loading() || starting)) {
      load()
      return
    }
    // A bar switched on comes in above the rows, reached with Up, so focus never moves under the viewer.
    if (barChanged) loadBar()
    if (rowsChanged) loadRows().then((got) => got.after && got.g === gen && got.after())
  }

  // Continue Watching, Next Up and On Now read again as Home shows (refreshVolatileData), and the
  // recent rows once they're older than the stored copy may be (refreshRecentRows). A failed read
  // leaves the rows as they were.
  let lastVolatile = 0
  let lastRecent = 0
  let hides = 0
  const reloadSections = (pick) => {
    slots.forEach((slot) => {
      if (slot.started && !slot.loaded && pick[slot.section.id]) slot.rereadAfterLoad = true
    })
    const due = slots.filter((slot) => slot.loaded && pick[slot.section.id])
    if (!due.length) return Promise.resolve(false)
    const g = gen
    forgetSharedReads(ctx)
    // A row keeps the newest read that came back, so an older one still waiting on another row (from
    // before a hide, say) can't put its cards back, and a newer one that failed doesn't drop it.
    const reads = due.map((slot) => ({ slot, read: (slot.reads = (slot.reads || 0) + 1) }))
    // Each row goes up as its read lands, so a slow row (On Now, say) doesn't hold a hidden card on
    // another row. The promise settles once every read has.
    const apply = (slot, read, got) => {
      // A failed read keeps its rows, and an empty one clears only a CLEARABLE row (the last Continue
      // Watching card finished, say).
      if (g !== gen || !got || read < (slot.applied || 0)) return
      slot.applied = read
      if (!CLEARABLE[slot.section.id] && !got.length) return
      heardFromServer(got)
      // A row that reads back as it was keeps its object, so Back from Details doesn't build its
      // cards again (on webOS that held the keys a few hundred ms after every Back).
      const next = got.map((r) => {
        const fresh = { ...r, _section: slot.section.id }
        const old = slot.rows.find((o) => o.key === fresh.key)
        return old && sameRow(old, fresh) ? old : fresh
      })
      if (next.length === slot.rows.length && next.every((r, i) => r === slot.rows[i])) return
      slot.rows = next
      cache.settleSections([slot.section.id], slot.rows)
      publish()
      remember()
    }
    return Promise.all(reads.map(({ slot, read }) => readHomeSection(slot.section, ctx).then((got) => apply(slot, read, got)))).then(
      () => g === gen
    )
  }
  const refreshRecentRows = () => {
    if (Date.now() - lastRecent < cache.VOLATILE_REFRESH_COOLDOWN_MS) return
    lastRecent = Date.now()
    reloadSections(RECENT).then((done) => {
      if (!done) return
      cache.memoryCache.recentAt = Date.now()
      remember()
      redrawMediaBar()
    })
  }
  // Set when the player closes, so the rows read again even right after a load.
  let afterPlayback = false
  const refreshVolatileData = (force = false) => {
    // The server doesn't have a player's stop yet, and the rows are read again when it does.
    if (playbackClosing()) return
    if (!afterPlayback && Date.now() - loadFetchedVolatile < LOAD_FRESH_MS) return
    if (cache.memoryCache.recentAt && !cache.isCacheValid(cache.memoryCache.recentAt, cache.CACHE_TTL_LIBRARIES)) refreshRecentRows()
    if (!force && Date.now() - lastVolatile < cache.VOLATILE_REFRESH_COOLDOWN_MS) return
    afterPlayback = false
    lastVolatile = Date.now()
    reloadSections(VOLATILE)
    dropMissingFeatured()
  }

  // The sections held back load once focus comes within a few rows of where they sit.
  const loadNear = (cur = 0) => {
    const due = []
    let at = 0
    slots.forEach((slot) => {
      const n = slot.loaded ? slot.rows.length : cache.isEmptySection(slot.section.id) ? 0 : 1
      if (!slot.started && at + Math.max(n, 1) > cur - NEAR_ROWS_ABOVE && at <= cur + NEAR_ROWS_BELOW) due.push(slot)
      at += n
    })
    if (due.length) loadSlots(due, gen)
  }
  // A row near its last cards reads a longer head and adds what's new to its end (utils/rowPaging.js).
  const onRowLoadMore = (key) => {
    const slot = slots.find((sl) => sl.rows.some((r) => r.key === key))
    const r = slot && slot.rows.find((x) => x.key === key)
    if (!r || !r.hasMore || typeof r.readHead !== 'function' || paging[key]) return
    const mine = paging
    mine[key] = true
    pageRow(r)
      .then((next) => {
        delete mine[key]
        const at = slot.rows.indexOf(r)
        if (at < 0) return
        slot.rows = slot.rows.slice()
        slot.rows[at] = { ...next, _section: slot.section.id }
        publish()
        // The warm cache holds the row too, so coming back to Home keeps the cards paged in.
        cache.memoryCache.rowData = loadedRows()
      })
      .catch((e) => {
        // The row keeps its hasMore, so the next focus near the end tries again.
        delete mine[key]
        console.warn('[home] more of', key, 'failed', e)
      })
  }

  // Watch Parties, polled while Home shows. A party that started while Home was up shows for eight
  // seconds, a newer one taking its place.
  let alertTimer = null
  const party = createPartyRooms({
    onRooms: setPartyRooms,
    onAlert: (room) => {
      setPartyAlert(alertOf(room))
      clearTimeout(alertTimer)
      alertTimer = setTimeout(() => setPartyAlert(null), ALERT_MS)
    },
  })

  const syncTrailer = () => {
    if (bar && bar.trailer) bar.trailer.sync()
  }

  // Leaving Home stops the bar's trailer and the previews as the route changes, and coming back
  // catches the rows up.
  let catchUp = null
  createEffect(
    on(active, (now, was) => {
      syncTrailer()
      party.setActive(now)
      if (!now || was === undefined) return
      store.navSection = 'home'
      // Blocking a rating doesn't change any setting, so the bar's own key is compared too.
      if (stale || featuredKey() !== barKey) applySettings(true)
      // The catch-up reads go out once Home has drawn again.
      if (catchUp) catchUp()
      catchUp = afterDraw(getRenderer(), () => {
        catchUp = null
        if (!untrack(active)) return
        if (barEnabled()) fetchFreshFeatured()
        refreshVolatileData(true)
      })
    }),
  )
  createEffect(
    on(
      [() => shell.saver, () => shell.timesUp],
      syncTrailer,
      { defer: true },
    ),
  )
  // Theme Music on Home Rows plays the settled title's song while the rows have focus, and gives way
  // to the bar's trailer, a card preview with sound and the screensaver.
  const themeOwner = {}
  createEffect(() => {
    const it = backItem()
    const st = s()
    const on = active() && mode() === 'rows' && !trailerOn() && !shell.saver && !(previewKey() && st.previewAudioEnabled) && st.themeMusicEnabled && st.themeMusicOnHomeRows
    untrack(() => (on && it ? playThemeMusic(themeOwner, it) : releaseThemeMusic(themeOwner)))
  })
  onCleanup(() => releaseThemeMusic(themeOwner))
  // The server profile lands a moment after sign-in, and Settings changes rows while Home waits behind it.
  let settingsTimer = null
  createEffect(
    on(
      settings.all,
      () => {
        party.setActive(untrack(active))
        clearTimeout(settingsTimer)
        settingsTimer = setTimeout(() => applySettings(false), SETTINGS_DEBOUNCE_MS)
      },
      { defer: true },
    ),
  )
  // Opening the app again resumes it where it was left, often on Home, so coming back to the app
  // catches the rows up the same way.
  const offVisible = cache.watchAppVisible((hidden) => {
    if (!hidden) refreshVolatileData()
  })
  const offLibrary = serverSocket.onMessage((message) => {
    const data = message && message.MessageType === 'LibraryChanged' && message.Data
    if (data && data.ItemsRemoved && data.ItemsRemoved.length) dropMissingFeatured()
  })
  const offRefresh = cache.onBrowseRefresh((detail) => {
    // A card hidden from Continue Watching or Next Up comes off Home right away. The rows read again
    // in place with this device's hidden lists, rather than Home building again, so focus stays put.
    if (detail.continueWatching) {
      // Another row setting waiting out the debounce still builds the rows again.
      if (!ctx || withHiddenLists(rowsKey) !== homeRowsKey()) return
      ctx.hiddenCW = parseHiddenMap(settings.get('hiddenContinueWatchingItems'))
      ctx.hiddenNU = parseHiddenMap(settings.get('hiddenNextUpSeries'))
      rowsKey = homeRowsKey()
      // Taken now, so a setting that syncs in during the read doesn't label rows it didn't build, and
      // only the latest hide labels them.
      const configKey = cache.rowConfigKey(settings.all())
      const hide = ++hides
      reloadSections(HIDE_REREAD).then((done) => {
        if (!done || hide !== hides) return
        // The rows kept now answer to the new lists.
        cache.memoryCache.rowConfigKey = configKey
        remember()
      })
      return
    }
    if (detail.played) afterPlayback = true
    if (detail.newMediaBar) {
      refreshVolatileData(true)
      redrawMediaBar()
      return
    }
    cache.clearMemoryCache({ keepFeatured: !detail.featured })
    if (detail.libraries) cache.clearBrowseCache().then(load)
    // The player's stop can land after Home is back, and a catch-up that's still to come covers it.
    if (detail.played && untrack(active) && !catchUp) refreshVolatileData(true)
  })
  onCleanup(() => {
    offUserData()
    gen++
    clearTimeout(alertTimer)
    clearTimeout(settingsTimer)
    if (catchUp) catchUp()
    party.destroy()
    offVisible()
    offRefresh()
    offLibrary()
    cache.cancelPendingCacheSave()
  })

  onMount(() => {
    store.navSection = 'home'
    load()
  })

  const backdropFocus = createBackdropFocus(setBackItem)
  const onRowFocus = (card, rowKey, index, rowIndex) => {
    setMode('rows')
    loadNear(rowIndex)
    backdropFocus(card.raw, bandRow(), detail)
  }
  // A collection opens its details, a library its grid, a calendar its month.
  const onRowSeeAll = (row) => {
    if (row.collection) {
      const [path, data] = routeForItem(row.collection)
      router.to(path, data)
    } else if (row.isLatestRow && row.library) {
      store.navSection = row.library.Id
      router.to(routeForLibrary(row.library), { library: row.library })
    } else if (row.seeAllCalendar) {
      router.to('/calendar/month')
    }
  }
  // Seerr rows and the outside lists, for the titles the library doesn't hold.
  const openSeerr = (it) => openSeerrCard(router, it)
  const onRowSelect = (card, rowKey) => {
    rowPreview.stop('select')
    const it = card.raw || {}
    if (it.isRecordingsShortcut) router.to('/recordings')
    else if (it.isLibraryTile) {
      store.navSection = it.Id
      router.to(routeForLibrary(it), { library: it })
    } else if (isExternalItem(it)) openSeerr(it)
    else if (rowKey === 'studios') {
      if (it.Name) router.to('/library/all', { studioName: it.Name })
    } else if (it.Type === 'Genre') router.to(`/genrebrowse/${it.Id}`, { genreName: it.Name })
    else if (isLiveTvProgram(it)) router.to(`/player/${it.ChannelId}`, { live: true })
    else {
      // Continue Watching and Next Up play straight from their cards when Default Action is Play.
      const [path, data] = menuOptions(rowKey).playImmediately ? playRoute(it) : routeForItem(it)
      router.to(path, data)
    }
  }
  const onBarInfo = (it) => {
    if (isExternalItem(it)) return openSeerr(it)
    const [path, data] = routeForItem(it)
    router.to(path, data)
  }
  // The title's page opens and starts it, as a card menu's Play does.
  const onBarPlay = (it) => {
    if (isExternalItem(it)) return openSeerr(it)
    const [path, data] = playRoute(it)
    router.to(path, data)
  }
  // The Aya frame floats in the page, so its ambient backdrop stays up while the bar is.
  const onBarSlide = (slide) => {
    if (barStyle() === 'aya') setBackItem(slide && (slide.raw || slide))
  }
  const onBarTrailer = (on, frame) => {
    batch(() => {
      setTrailerOn(!!on)
      setHole(on && frame && frame.w > 0 ? { x: frame.x, y: frame.y, w: frame.w, h: frame.h } : null)
    })
  }

  return (
    <view
      ref={root}
      width={1920}
      height={1080}
      forwardFocus={() => {
        focusZone()
        return true
      }}
      // The bar or the rows, whichever the Magic Remote's cursor focuses (app/pointer.js).
      onPointerFocus={(n) => {
        for (let p = n; p; p = p.parent) {
          if (bar && p === bar) {
            if (mode() !== 'bar') setMode('bar')
            focusZone()
            return true
          }
          if (list && p === list) {
            if (mode() !== 'rows') setMode('rows')
            return false
          }
        }
        return false
      }}
      // Up from the first row goes back to the bar, and Up from the bar, or from the rows with no bar,
      // goes to the nav.
      onUp={() => {
        if (mode() === 'rows' && featured().length && barEnabled()) {
          setMode('bar')
          // Picking from the bar comes back to the bar, and the info area lets go of the title.
          if (detail) detail.clear()
          focusZone()
        } else focusNav()
        return true
      }}
      onDown={() => {
        // Until the launch's first rows are in, a row that came from storage could take focus ahead of
        // the one above it.
        if (mode() !== 'bar' || starting || !anyLoaded()) return true
        touched = true
        setMode('rows')
        if (list) list.focusRow(0)
        return true
      }}
      // Left from a row's first card reaches the sidebar.
      onLeft={() => {
        if (look().left) focusNav()
        return true
      }}
      // Back below the top row returns the list to it rather than leaving, so the exit prompt only
      // shows from the top of the screen. Anything else goes on to App, which asks to exit.
      onBack={() => {
        if (mode() === 'rows' && list && list.cur() > 0) {
          list.focusRow(0)
          return true
        }
        return false
      }}
    >
      <StackBackdrop
        url={backdrop()}
        s={s()}
        look={look()}
        hole={hole() || cardHole()}
        clear={bgClear()}
      />

      <view>
        <Show when={barComponent(barEnabled() ? barStyle() : 'off', barTree())} keyed>
          {(Bar) => (
            <Dynamic
              component={Bar}
              ref={(n) => (bar = n)}
              items={featured()}
              rowPeek={rowPeek()}
              tree={barTree()}
              // Just above 0 while Home loads, so the bar's art loads behind the skeleton and none of
              // its buttons show over it.
              alpha={mode() === 'bar' ? (loading() ? 0.001 : 1) : 0}
              onBarSlide={onBarSlide}
              onBarInfo={onBarInfo}
              onBarPlay={onBarPlay}
              onBarTrailer={onBarTrailer}
            />
          )}
        </Show>
      </view>

      <view>
        <Show when={hasBand() && !loading()}>
          <DetailSection ref={(n) => (detail = n)} visible={mode() === 'rows' && bandRow()} left={look().left} onFocusedItemChange={setBackItem} />
        </Show>
      </view>
      <view>
        <Show when={showRows()}>
          <HomeRows
            ref={(n) => setRowsList((list = n))}
            rows={shaped()}
            look={look()}
            band={band()}
            firstMargin={firstMargin()}
            preview={previewKey()}
            alpha={rowsAlpha()}
            onRowFocus={onRowFocus}
            onRowSelect={onRowSelect}
            onRowSeeAll={onRowSeeAll}
            onRowLoadMore={onRowLoadMore}
            onCardPreview={rowPreview.onCardPreview}
            onRowsNear={(cur) => {
              touched = true
              loadNear(cur)
            }}
          />
        </Show>
      </view>
      <view>
        <Show when={skeleton()}>
          <HomeSkeleton layout={skeleton()} ink={look().skeleton} still={look().tier === 'low'} inset={look().inset} panelW={look().viewW - look().pad * 2} />
        </Show>
      </view>
      <view>
        <Show when={empty()}>
          <text
            x={look().clipX + look().viewW / 2}
            y={(look().left ? 42 : 130) + 150}
            mountX={0.5}
            mountY={0.5}
            fontFamily={uiFont()}
            fontSize={32}
            color={look().overview}
          >
            {$L('No content found')}
          </text>
        </Show>
      </view>
      <view>
        <Show when={partyAlert()} keyed>
          {(pa) => <WatchPartyAlert head={pa.head} line={pa.line} host={pa.host} poster={pa.poster} />}
        </Show>
      </view>
    </view>
  )
}
