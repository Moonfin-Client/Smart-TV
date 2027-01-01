import $L from '../../services/i18n.js'
import { For, Show, batch, createEffect, createMemo, createSignal, on, onCleanup, onMount, untrack } from 'solid-js'
import { Dynamic, activeElement } from '@solidtv/solid'
import ActionButtons from '../../ui/components/details/ActionButtons.jsx'
import TabBar from '../../ui/components/details/TabBar.jsx'
import TabCells from '../../ui/components/details/TabCells.jsx'
import UpNextCard from '../../ui/components/details/UpNextCard.jsx'
import Overview from '../../ui/components/details/Overview.jsx'
import FileInfo from '../../ui/components/details/FileInfo.jsx'
import SeerrTab, { seerrTabLayout } from '../../ui/components/details/SeerrTab.jsx'
import SeerrStatusDownloads, { downloadsLayout, pollSeerr, withDownloads } from '../../ui/components/seerr/SeerrStatusDownloads.jsx'
import { byKey } from '../../ui/components/details/keyed.js'
import { appHidden } from '../../ui/components/details/env.js'
import { fontFor } from '../../ui/text.js'
import { hex } from '../../ui/color.js'
import { textWidth, whenReady, wrapLines } from '../../ui/components/details/measure.js'
import { getServerType, getServerUrl, getApiKey } from '../../services/jellyfinApi.js'
import * as userDataSync from '../../services/userDataSync.js'
import { withoutBlockedItems } from '../../services/parentalControls.js'
import { startServerShuffle } from '../../services/serverShuffle.js'
import { buildDisplayRatings, fetchEpisodeRatings, fetchRatings, getContentType, getTmdbId, isMdblistEnabled, isRatingSourceEnabled } from '../../services/mdblistApi.js'
import { searchesForTrailer } from '../../services/youtubeTrailer.js'
import { formatDetailReleaseDate } from '../../utils/dateFormat.js'
import { formatDuration, getBackdropId, getImageUrl, getLogoUrl } from '../../utils/helpers.js'
import { formatFileSize } from '../../utils/formatFileSize.js'
import { fetchUpcomingEpisode, formatUpcomingEpisode } from '../../utils/upcomingEpisode.js'
import { personDateLines, splitFilmography } from '../../utils/personCredits.js'
import { isRatableItemType, normalizeRatingStyle, ratingIntervalsOn } from '../../utils/personalRating.js'
import { isKidsMode, kidsModeSettings } from '../../utils/kidsMode.js'
import { sectionVisibility } from '../../utils/detailSectionLayout.js'
import { cleanOverview, detailTagline } from '../../utils/overviewText.js'
import { scrimFor, scrimSrc } from '../../utils/scrimImage.js'
import { pickEpisodePlayTarget, shouldResumeTarget } from '../../utils/episodePlayTarget.js'
import { collectionPlayTarget, collectionQueue } from '../../utils/collectionPlayback.js'
import { fetchPrerolls } from '../../utils/cinemaMode.js'
import { all } from '../../state/settings.js'
import { getActivePage } from '../../state/pages.js'
import { getStore, toast } from '../../state/store.js'
import * as party from '../../state/watchParty.js'
import { shellApp } from '../../state/shell/shellState.js'
import { browseRefresh, onBrowseRefresh } from '../../state/browseCache.js'
import { playThemeMusic, releaseThemeMusic } from '../../state/themeMusic.js'
import { sideNavRoom, navOnLeft, theme } from '../../ui/theme.js'
import { router } from '../../app/router.js'
import { focusNav } from '../../app/focus.js'
import { usePage } from '../../app/PageStack.jsx'
import Scenery, { Scrim } from '../../ui/components/previews/Scenery.jsx'
import { COLLECTION_ITEM_TYPES, IDENTIFIABLE_TYPES, getMediaBadges, hidesMediaDescription, seriesThumbUrl, splitCastAndCrew } from './detailsMedia.js'
import { backdropIntervalMs, borrowedBackdropUrl, createBackdropCycler, detailBackdropUrls, glassBackdropUrl } from './detailsBackdropCycle.js'
import { shuffled } from '../../utils/shuffled.js'
import { orderItemsByIds } from './collectionPlaylist.js'
import { collectionTitles, mergeCollectionWithMissing } from './seerrMissingCollectionItems.js'
import { studioLogoIndex, studioCardsFor } from './studioLogos.js'
import { compareFeatures, seasonWithExtras } from './extraCategories.js'
import {
  apiFor,
  cardToShow,
  chooseCollectionSort,
  emptyLists,
  initialTracks,
  loadEpisodeRatings,
  loadLists,
  loadMoreCollectionItems,
  loadRecord,
  loadReviews,
  loadPersonCredits,
  peopleOf,
  readCollectionTitles,
} from './load.js'
import { idleSeerr, loadSeerrOverlay } from './seerr.js'
import { isSeerrOnlyItem, libraryIdOf } from '../../utils/seerrTarget.js'
import { seerrPersonCards } from './seerrPersonCredits.js'
import { copyKey } from '../../utils/mergedCopies.js'
import { mayManageCollections } from '../../ui/components/modals/itemMenuActions.js'
import { pickCopy } from '../../ui/components/modals/MergedCopyPicker.jsx'
import { loadServerCopies } from './serverCopies.js'
import { bookSeriesFor, openBookSeries } from './bookSeries.js'
import { detailsData, playRoute, withServer } from '../../state/libraryRoutes.js'
import { bookReader } from '../../utils/books.js'
import { incompleteLineFor, loadAnimeMarks } from './detailMarks.js'
import { canKeepAsComplete, keepAsComplete, onIncompleteRecordings } from '../../services/incompleteRecordings.js'
import { canClaimItem, claimRecording, lookupOwners, onRecordingOwners, ownersCoverServer } from '../../services/recordingOwners.js'
import { canManageLiveTv } from '../../utils/liveTvLibrary.js'
import { loadBookSeries } from '../../ui/components/books/bookLibraryData.js'
import { loadSeerrOnlyRecord, seerrOnlyOverlay } from '../Seerr/seerrOnly.js'
import { layoutHero, contentLeft, overviewHeight, PAD_BOTTOM, SCREEN_W, PAD_RIGHT, ratingEntries, ratingRowStyle } from './modern/hero.js'
import { metaPieces, ratingValues } from './modern/meta.js'
import { detailEndsAt, detailRuntimeTicks } from './detailRuntime.js'
import { actionRow } from './modern/actions.js'
import { layoutTab, tabsFor } from './modern/tabs.js'
import { detailTokens } from './modern/tokens.js'
import { PLAYED_ALL, PLAYLIST_SORT_ORDER, PLAYLIST_SORT_RANDOM, SORT_DIR_ASC, sortAndFilterPlaylistTracks, sortLabel } from '../../utils/playlistSortFilter.js'
import { scrollFor } from './modern/scroll.js'
import { drawsStage } from './stage/stageRules.js'
import { seerrSeasonCards } from './stage/stops.js'
import { marqueeSeasonEpisodes, setMarqueeOpenOn } from './marquee/marqueeRules.js'
import { frostSeason } from './frost/frostRules.js'
import { seasonPageId } from './nouveau/nouveauSeasons.js'
import { STYLES, MODALS } from './parts.js'
import { detailSettingsStyle, detailsTree, personTree } from '../../state/themeTrees.js'
import { pickScreen, routeType } from './screenPick.js'
import { detailOriginalTitleSubtitle, eligibleOriginalTitle, formatInlineTitle } from '../../utils/originalTitle.js'
import { backdropBlur } from './stage/page.jsx'
import { seasonEpisodeCode } from '../../utils/episodeLabel.js'

// Every item type opens here, people, albums and artists included. Modern draws on this page, and
// the other styles draw in their own components (parts.js) from what it loads and works out.
// `mediatype` marks a title only Seerr knows, `bookSeries` keys the book series the page carries,
// `server` holds another server's item. When Quick Look's drawer holds the page, `quickLook` comes with
// onQuickLookClose() and onQuickLookFull(pick), and `parked` is set while the drawer is put away behind
// another screen. `preview` draws the page in Settings with `prefs` as its settings, leaving focus, the
// nav and playback alone. There `sample` changes the loaded record and `sampleRatings` stand in for the
// title's own scores, so every setting has something to show.
// The fades blend the art into the theme's background, and the vignette is in the theme's scrim color.
const SCRIM = scrimFor((key) => {
  const [rgb, page] = key.split('|')
  return [
    { to: 'right', rgb: page, stops: [[0, 1], [0.35, 0.9], [0.6, 0.45], [0.85, 0]] },
    { to: 'top', rgb: page, stops: [[0, 1], [0.42, 0.4], [0.8, 0]] },
    { at: [0.72, 0.28], rgb, stops: [[0.42, 0], [1, 0.45]] },
  ]
})
const PERSON_SCRIM = scrimFor((page) => [{ to: 'top', rgb: page, stops: [[0, 1], [0.5, 0.6], [1, 0.45]] }])
const VIEW_H = 1080
// Longest the action row waits for the loads that add its buttons.
const ACTIONS_WAIT_MS = 250
// Loads landing this close together lay a preview out once, since each layout holds up Settings' keys.
const PREVIEW_PAINT_MS = 400
const NO_SEASONS = new Map()
// The width each style draws the logo at (logoAt), 400 where it isn't listed. The probe asks for the
// picked style's, so the logo it draws is the same download.
const LOGO_W = { v6: 700, v7: 800, v10: 700, layout: 700 }
// Quick Look and Frost draw no logo, so they skip the probe.
const NO_LOGO = { v8: true, v9: true }
// The pages that draw reviews. The rest never fetch them.
const DRAWS_REVIEWS = { v1: true, v2: true, v3: true, v4: true, v6: true, v10: true, layout: true }
const ARTWORK_TYPES = ['Movie', 'Episode', 'Series', 'Season', 'Audio', 'MusicAlbum', 'BoxSet', 'Folder', 'CollectionFolder', 'UserView', 'Genre', 'MusicGenre']
const EMPTY_HERO = { rects: [], imgs: [], texts: [] }
const NO_OV = { show: false, x: 0, y: 0, text: '', font: 'roboto', box: null }
const NO_TC = { kind: 'none', cells: [], headings: [], y: 0, info: null, seerr: null }
const NO_TB = { tabs: [], x: 0, y: 0, active: '', maxW: 1688 }
const GONE = { k: '', x: 0, y: 0, w: 0, h: 0, r: 0, color: '#00000000', bw: 0, bc: '#00000000', src: '', text: '', size: 20, font: 'roboto', lh: 0, maxw: 0, maxlines: 0, ls: 0 }
const SCROLL = { y: { duration: 260, easing: 'ease-out' } }
// The scrolling page and every layer in it take this height when they're made, as views with no size
// of their own do, so it covers the longest page. A layer shorter than the page stops drawing once it
// scrolls off.
const PAGE_H = 100000

// hero.js marks the tagline's italics with [i] tags, and this renderer takes a font style instead.
const plain = (tx) => (tx.rich ? String(tx.text).replace(/^\[i\]/, '').replace(/\[\/i\]$/, '') : tx.text)
// A show always has Trailer, which searches for one, and so does a movie where the server can look one up.
const offersTrailer = (it) =>
  isSeerrOnlyItem(it)
    ? (it.RemoteTrailers || []).length > 0
    : it.LocalTrailerCount > 0 || (it.RemoteTrailers || []).length > 0 || it.Type === 'Series' || (it.Type === 'Movie' && searchesForTrailer(it, getServerType()))

export default function Details(props) {
  const store = getStore()
  const page = props.preview ? null : usePage()
  const saved = () => props.prefs || all()
  const [loading, setLoading] = createSignal(true)
  const [blocked, setBlocked] = createSignal(false)
  const [backdrop, setBackdrop] = createSignal('')
  const [backdropShade, setBackdropShade] = createSignal('#00000000')
  const [scrim, setScrim] = createSignal('')
  const [hero, setHero] = createSignal(EMPTY_HERO)
  const [logoProbe, setLogoProbe] = createSignal('')
  const [ov, setOv] = createSignal(NO_OV)
  const [overviewExpanded, setOverviewExpanded] = createSignal(false)
  const [act, setAct] = createSignal({ buttons: [], x: 0, y: 0, w: 1595, held: true, glass: null })
  const [dl, setDl] = createSignal({ y: 0, bars: { rects: [], icons: [], texts: [], h: 0 } })
  const [un, setUn] = createSignal({ show: false, x: 0, y: 0, card: null })
  const [tb, setTb] = createSignal(NO_TB)
  const [tc, setTc] = createSignal(NO_TC)
  const [scroll, setScroll] = createSignal(0)
  const [zone, setZone] = createSignal('actions')
  // The theme's colors, worked out again only when the theme changes.
  const tokens = createMemo(() => detailTokens())
  const [skeleton, setSkeleton] = createSignal([])
  // The Details Screen Style drawing the page. Modern draws here, the others in their own component.
  const [style, setStyle] = createSignal('v2')
  const rects = byKey(() => hero().rects, GONE)
  const imgs = byKey(() => hero().imgs, GONE)
  const texts = byKey(() => hero().texts, GONE)

  // What this page holds about one item, outside the signals.
  const m = { gen: 0, picks: {} }
  const mayCollect = (t) =>
    COLLECTION_ITEM_TYPES.indexOf(t) >= 0 && mayManageCollections(getServerType(), !m.srv || m.srv === getServerUrl(), store && store.user)
  const refs = {}
  let styled = null
  let modals = null
  let settleTimer = null
  let seerrPoll = null
  // A title opened to play (a card menu's Play, Default Action Play, a Smart Hub tile) starts once
  // its record and the lists it plays from are in, as its own Play or Resume would, and stays under
  // the player, so Back lands here. It plays once per page, from the top when `resume` is false.
  let autoPlay = Boolean(props.autoPlay)
  // The record is asked for before the page builds, which takes a TV a few hundred ms of its own.
  let early = props.mediatype ? null : { id: props.id, rec: loadRecord(props.id, props.card, props.server) }
  const modal = (name, ...args) => (modals && modals[name] ? modals[name](...args) : undefined)
  const settings = () => kidsModeSettings(saved())

  // Which style draws this item (screenPick.js). Before the record loads, the route's type picks it,
  // so a person or an album doesn't open on one screen and then swap to another.
  const knownType = routeType(page && page.entry.route.path, props.mediatype)
  const styleOf = (it) =>
    pickScreen({
      type: it ? it.Type : knownType,
      style: settings().detailScreenStyle,
      quickLook: Boolean(props.quickLook),
      kids: isKidsMode(saved()),
      detailsTree: Boolean(detailsTree(saved())),
      personTree: Boolean(personTree(saved())),
      has: (st) => Boolean(STYLES[st]),
    })
  const pickStyle = (it) => {
    const st = styleOf(it)
    if (st !== untrack(style)) {
      styled = null
      setStyle(st)
    }
    return st !== 'v2' ? styled : null
  }

  // Everything this page holds about one item, reset whenever it opens another.
  const start = (promoted) => {
    const gen = ++m.gen
    const alive = () => gen === m.gen
    m.item = null
    m.card = null
    m.prerolls = null
    m.pickedSeason = null
    m.seasonExtras = {}
    m.seriesEpisodesRead = false
    m.openSeasons = null
    // Marquee's picks are the episodes and seasons it has read in full (pickView). The one its strip
    // last acted on gets the modals' answers.
    m.picks = {}
    m.actTarget = null
    // An item from another server is read, drawn and acted on through that server.
    m.api = apiFor(props.server)
    m.srv = (props.server && props.server._serverUrl) || getServerUrl()
    m.token = (props.server && props.server._serverAccessToken) || getApiKey()
    m.bookSeries = bookSeriesFor(props.bookSeries)
    m.anime = null
    m.lists = emptyLists()
    m.tracks = { version: 0, audio: 0, subtitle: -1 }
    m.chosen = { audio: false, subtitle: false }
    m.seerr = idleSeerr()
    m.seerrDone = false
    m.copies = null
    m.ratings = []
    m.ratingsDone = false
    m.companies = null
    m.upcoming = ''
    m.logo = null
    m.personBackdrop = ''
    m.collection = {}
    m.activeTab = null
    m.settled = false
    m.focusedCell = null
    m.pl = { sortBy: PLAYLIST_SORT_ORDER, sortDirection: SORT_DIR_ASC, playedFilter: PLAYED_ALL, favoriteOnly: false, mediaTypeFilter: null, seed: 42 }
    clearTimeout(settleTimer)
    clearTimeout(seerrPoll)
    batch(() => {
      setScroll(0)
      setZone('actions')
      setOverviewExpanded(false)
      setBlocked(false)
      setLoading(true)
      setBackdrop('')
      setScrim('')
      setLogoProbe('')
      setHero(EMPTY_HERO)
      setTb(NO_TB)
      setTc(NO_TC)
    })
    const sty = pickStyle(null)
    setSkeleton(sty && sty.skeletonBoxes ? sty.skeletonBoxes() : skeletonBoxes())
    const ctx = {
      alive,
      set: (patch) => {
        if (!alive()) return
        Object.keys(patch).forEach((k) => (m.lists[k] = withServer(props.server, patch[k])))
        paintSoon()
        if (patch.playListsLoaded) playOnArrival()
      },
      get: () => m.lists,
      collection: m.collection,
    }
    m.ctx = ctx
    loadAll(ctx, promoted && promoted.item ? promoted : null).catch((e) => console.error('[details] load failed', e))
  }

  const loadAll = async (ctx, promoted) => {
    const s = settings()
    const pre = early && early.id === props.id ? early.rec : null
    early = null
    // The card's backdrop draws first. The rest stays hidden until the record lands, since the
    // record adds lines a card lacks and the text would move.
    const card = pre && !props.autoPlay ? await cardToShow(props.card, props.id) : null
    if (card && marqueeRedirect(card)) return
    if (card) {
      await whenReady()
      if (!ctx.alive()) return
      m.card = card
      batch(() => {
        setSkeleton([])
        paint()
      })
    }
    const rec = promoted || (props.mediatype ? await loadSeerrOnlyRecord(props.mediatype, props.id) : await (pre || loadRecord(props.id, null, props.server)))
    if (!ctx.alive()) return
    if (!rec || rec.blocked) {
      if (!rec && !props.preview) toast($L('Failed to load details'))
      batch(() => {
        setBlocked(!!rec)
        setLoading(false)
        setSkeleton([])
        // A card drawn while the record loaded comes down behind the lock.
        if (rec) {
          m.card = null
          setBackdrop('')
          setScrim('')
        }
      })
      return
    }
    const item = props.sample ? props.sample(rec.item) : rec.item
    if (marqueeRedirect(item)) return
    // Quick Look's drawer leaves the song to the full page.
    if (!props.quickLook && isActive()) playThemeMusic(themeOwner, item, props.server)
    // The backdrop starts loading while the page lays out, so its decode (on the TV's main thread)
    // goes up ahead of the page's smaller pictures rather than behind them.
    if (styleOf(item) === 'v2') {
      const b = backLayers(item, s)
      batch(() => {
        setBackdrop(b.back)
        setBackdropShade(b.shade)
        setScrim(b.scrimUrl)
      })
    }
    await whenReady()
    if (!ctx.alive()) return
    m.item = item
    // Whether a recording is someone else's decides Add to My Recordings, which follows a moment later.
    if (!item.IsFolder && ownersCoverServer(m.srv)) lookupOwners({ itemIds: [item.Id] })
    loadServerCopies(item, props.card, s, ctx.alive).then((copies) => {
      if (!ctx.alive() || !copies) return
      m.copies = copies
      paintSoon()
    })
    // The intros are asked for now, so Play finds them waiting. fetchPrerolls skips when Cinema Mode is off.
    m.prerolls = isSeerrOnlyItem(item) || props.preview ? null : { id: item.Id, p: fetchPrerolls(m.api, item, all()) }
    if (!props.preview) showNav()
    m.lists.cast = withServer(props.server, peopleOf(item))
    // The page draws before the tracks it opens on are worked out (that can read the season first),
    // and they land a moment later unless one was picked here meanwhile.
    const shownTracks = m.tracks
    initialTracks(item)
      .then((tr) => {
        if (!ctx.alive() || m.tracks !== shownTracks) return
        m.tracks = tr
        if (tr.version !== shownTracks.version || tr.audio !== shownTracks.audio || tr.subtitle !== shownTracks.subtitle) paintSoon()
      })
      .catch(() => {})
    batch(() => {
      setLoading(false)
      setSkeleton([])
      paint()
    })
    settleTimer = setTimeout(() => settle(ctx), ACTIONS_WAIT_MS)
    setTimeout(() => {
      if (ctx.alive() && isActive()) focusZone('actions')
    }, 0)

    const showsSection = sectionVisibility(s.hiddenDetailSectionsTv)
    // Quick Look and the kids screen never draw the collections a title belongs to, and Minimalist
    // only outside Kids Mode, so the scan for them is skipped there.
    const sty = styleOf(item)
    ctx.screen = sty
    ctx.wantsCollections = !props.quickLook && showsSection('collections') && sty !== 'kids' && !(sty === 'v5' && isKidsMode(s))
    // Marquee finds a book's series itself when the page wasn't opened from it.
    ctx.wantsBookSeries = sty === 'v10' && !m.bookSeries
    // The ratings line, and a show's next episode badge, come in with the rest rather than a moment after.
    let lateLines = item.Type === 'Series' ? 2 : 1
    const lateLineIn = () => {
      if (--lateLines > 0) return
      m.ratingsDone = true
      maybeSettle(ctx)
    }
    loadPersonCredits(item, showsSection).then((credits) => {
      if (!ctx.alive() || !credits) return
      m.lists.seerrCredits = credits
      paintSoon()
    })
    const jobs = [
      (isSeerrOnlyItem(item) ? Promise.resolve(ctx.set({ playListsLoaded: true, collectionItems: item._seerrTitles || [] })) : loadLists(item, ctx)).then(() => maybeSettle(ctx)),
      loadSeerrOverlay(item, showsSection)
        .then(withDownloads)
        .then(async (seerr) => {
          if (!ctx.alive()) return
          if (await promoteSeerrItem(seerr, item, ctx.alive)) return
          if (!ctx.alive()) return
          m.seerr = isSeerrOnlyItem(item) ? seerrOnlyOverlay(seerr) : seerr
          m.seerrDone = true
          paintSoon()
          armSeerrPoll()
          maybeSettle(ctx)
        }),
      loadRatings(item).then((r) => {
        if (!ctx.alive()) return
        m.ratings = r
        paintSoon()
        lateLineIn()
      }),
      DRAWS_REVIEWS[sty] ? loadReviews(item).then((r) => ctx.set({ reviews: r || [] })) : Promise.resolve(),
      loadEpisodeRatings(item).then((r) => ctx.set({ episodeRatings: r })),
      loadStudios(item).then((c) => {
        if (!ctx.alive()) return
        m.companies = c
        paintSoon()
      }),
      loadAnimeMarks(item, s).then((mk) => {
        if (!ctx.alive()) return
        m.anime = mk
        paintSoon()
      }),
      loadUpcoming(item).then((u) => {
        if (!ctx.alive()) return
        m.upcoming = u
        paintSoon()
        if (item.Type === 'Series') lateLineIn()
      }),
    ]
    await Promise.all(jobs.map((j) => j.catch((e) => console.error('[details]', e))))
    // A page that moved on to another title keeps that title's flags as they are.
    if (!ctx.alive()) return
    m.seerrDone = true
    m.ratingsDone = true
    maybeSettle(ctx)
  }
  // Marquee opens a season or an episode as its show's page, on that season with the episode picked,
  // in this page's place. It doesn't when the page was opened to play, in Quick Look, for a title only
  // in Seerr, or from a page that's no longer on top. A card naming its show and season goes at once.
  const marqueeRedirect = (it) => {
    if (props.autoPlay || props.quickLook || props.preview || props.mediatype || detailSettingsStyle(settings()) !== 'v10') return false
    const seasonId = it.Type === 'Season' ? it.Id : it.Type === 'Episode' ? it.SeasonId : null
    if (!it.SeriesId || !seasonId || (page && getActivePage() !== page)) return false
    setMarqueeOpenOn({ seriesId: it.SeriesId, seasonId, episodeId: it.Type === 'Episode' ? it.Id : null })
    router.to(`/details/${it.SeriesId}`, detailsData(props.server), { replace: true })
    return true
  }
  const playOnArrival = () => {
    const it = m.item
    if (!autoPlay || !it || isSeerrOnlyItem(it)) return
    autoPlay = false
    if (props.onAutoPlayed) props.onAutoPlayed()
    if (props.resume !== false && it.UserData && it.UserData.PlaybackPositionTicks > 0) playOwn(true)
    else play()
  }
  const maybeSettle = (ctx) => {
    if (m.lists.playListsLoaded && m.seerrDone && m.ratingsDone) settle(ctx)
  }
  const settle = (ctx) => {
    if (!ctx.alive() || m.settled || !m.item) return
    m.settled = true
    setAct({ ...untrack(act), held: false })
    // A layout still waiting on loads that just landed goes in before the row shows.
    if (paintTimer !== null || untrack(style) !== 'v2') paint()
  }
  const loadRatings = (item) => {
    const s = settings()
    if (props.sampleRatings || !isMdblistEnabled(s) || item.Type === 'Person') return Promise.resolve([])
    const server = m.srv
    if (item.Type === 'Episode') {
      if (s.tmdbEpisodeRatingsEnabled !== true || !isRatingSourceEnabled(s, 'tmdb')) return Promise.resolve([])
      return fetchEpisodeRatings(server, item)
        .then((r) => buildDisplayRatings(r, server))
        .catch(() => [])
    }
    if (!getContentType(item) || (!getTmdbId(item) && item.Type !== 'Series')) return Promise.resolve([])
    const sourcesKey = Array.isArray(s.mdblistRatingSources) ? s.mdblistRatingSources.join(',') : ''
    return fetchRatings(server, item, { sourcesKey })
      .then((r) => buildDisplayRatings(r, server))
      .catch(() => [])
  }
  const loadStudios = (item) => {
    const s = settings()
    const tmdbId = item.ProviderIds && item.ProviderIds.Tmdb
    // A season's or episode's TMDB id isn't a movie's, so only movies and shows are looked up.
    const tmdbType = item.Type === 'Movie' ? 'movie' : item.Type === 'Series' ? 'tv' : null
    if (!s.useMoonfinPlugin || !tmdbId || !tmdbType || !(item.Studios && item.Studios.length) || !m.api.getStudioCompanies) return Promise.resolve(null)
    return m.api
      .getStudioCompanies(tmdbId, tmdbType)
      .then((res) => (res && res.success && Array.isArray(res.companies) ? res.companies : null))
      .catch(() => null)
  }
  const loadUpcoming = (item) => {
    if (item.Type !== 'Series') return Promise.resolve('')
    return fetchUpcomingEpisode({ item, settings: settings(), serverUrl: m.srv, serverToken: m.token })
      .then((res) => formatUpcomingEpisode(res) || '')
      .catch(() => '')
  }
  // Watched and favorite changes from this page, the player or another device.
  const synced = () => {
    if (!m.item) return
    const next = userDataSync.apply(m.item)
    let changed = next !== m.item
    m.item = next
    ;['seasons', 'episodes', 'seriesEpisodes', 'similar', 'extras', 'seasonExtras', 'nextUp', 'collectionItems', 'playlistItems', 'albumTracks', 'artistAlbums'].forEach((k) => {
      const v = userDataSync.applyAll(m.lists[k])
      if (v !== m.lists[k]) {
        m.lists[k] = v
        changed = true
      }
    })
    Object.keys(m.picks).forEach((id) => {
      const pk = m.picks[id]
      const v = pk.item && userDataSync.apply(pk.item)
      if (v && v !== pk.item) {
        pk.item = v
        changed = true
      }
    })
    if (changed) paint()
  }

  // The placeholder boxes Modern shows while the record loads.
  const skeletonBoxes = () => {
    const x = contentLeft(sideNavRoom(saved()))
    const tok = untrack(tokens)
    const box = tok.isGlass ? '#ffffff29' : tok.os(0.14)
    const out = [{ k: 'bg', x: 0, y: 0, w: 1920, h: 594, r: 0, top: '#ffffff19', bottom: '#ffffff00' }]
    let y = 135
    const add = (k, bx, w, h, r) => out.push({ k, x: bx, y, w, h, r, color: box })
    add('logo', x, 408, 109, 8)
    y += 109 + 9
    add('title', x, 672, 52, 8)
    y += 52 + 9
    ;[90, 115, 77, 96].reduce((bx, w, i) => {
      add(`m${i}`, bx, w, 20, 4)
      return bx + w + 24
    }, x)
    y += 20 + 9
    add('rating', x, 104, 64, 6)
    y += 64 + 35
    add('play', x, 203, 78, 39)
    ;[0, 1, 2, 3].forEach((i) => out.push({ k: `c${i}`, x: x + 203 + 12 + i * 86, y: y + 2, w: 74, h: 74, r: 37, color: box }))
    y += 78 + 23
    ;[153, 119, 119, 145, 128].reduce((bx, w, i) => {
      add(`t${i}`, bx, w, 55, 28)
      return bx + w + 24
    }, x)
    return out
  }

  const backdropCycler = createBackdropCycler(() => paintSoon(), () => outOfSight())

  // The backdrop and its scrim. Modern's blur setting only sets how dark the scrim is.
  const backLayers = (it, s) => {
    const isPerson = it.Type === 'Person'
    const blur = backdropBlur(s)
    const opacity = Math.min(1, blur / 25)
    const scale = 0.3 + 0.7 * opacity
    const themedPerson = isPerson && styleOf(it) === 'personLayout'
    const shows = s.detailsBackdropEnabled !== false
    let urls = shows && (!isPerson || themedPerson) ? detailBackdropUrls(m.srv, it) : []
    // Most people have no backdrop, so a theme's person page borrows one and keeps it.
    if (shows && themedPerson && !urls.length) {
      if (!m.personBackdrop) m.personBackdrop = borrowedBackdropUrl(m.srv, m.lists.similar)
      if (m.personBackdrop) urls = [m.personBackdrop]
    }
    // Frost and Quick Look's drawer keep the first backdrop.
    const still = props.quickLook || styleOf(it) === 'v9'
    let back = backdropCycler.sync(still ? urls.slice(0, 1) : urls, s.detailsBackdropShuffle !== false, backdropIntervalMs(s.detailsBackdropIntervalMs))
    if (shows && it._externalBackdropUrl) back = it._externalBackdropUrl
    const t = theme()
    const shade = t.scrimA(opacity * (isPerson ? 0.4 : 0.8))
    const scrimUrl = scrimSrc(isPerson ? PERSON_SCRIM(t.pageRgb) : SCRIM(`${t.scrimRgb}|${t.pageRgb}`), scale)
    return { back, shade, scrimUrl }
  }

  // The whole page from what has loaded so far. Loads landing together (several answer at once, or
  // straight from a cache) lay it out once, in the next task, rather than once each.
  let paintTimer = null
  const paint = () => {
    clearTimeout(paintTimer)
    paintTimer = null
    batch(paintNow)
  }
  const paintSoon = () => {
    if (paintTimer === null) paintTimer = setTimeout(paint, props.preview ? PREVIEW_PAINT_MS : 0)
  }
  const paintNow = () => {
    const it = m.item || m.card
    if (!it) return
    const s = settings()
    const t = it.Type
    const L = m.lists
    const tok = untrack(tokens)
    const shown = sectionVisibility(s.hiddenDetailSectionsTv)
    // A collection only Seerr knows has nothing to play in order.
    const showsSection = isSeerrOnlyItem(it) ? (id) => id !== 'playlistOrder' && shown(id) : shown
    const isPerson = t === 'Person'
    const server = m.srv
    const left = contentLeft(sideNavRoom(s))
    const { back, shade, scrimUrl } = backLayers(it, s)

    const ms = (it.MediaSources || [])[m.tracks.version] || (it.MediaSources || [])[0]
    const supportsSelection = it.MediaType === 'Video' && !!(it.MediaSources && it.MediaSources.length) && it.MediaSources[0].Type !== 'Placeholder'
    const audioStreams = ((ms && ms.MediaStreams) || []).filter((x) => x.Type === 'Audio')
    const showTech = Boolean(s.detailShowTechnicalDetails)
    const techChips = showTech ? getMediaBadges(it, m.tracks.version).map((b) => b.label) : []
    const techSize = showTech && t !== 'Series' && t !== 'Season' ? formatFileSize(ms && ms.Size) : null
    const split = splitCastAndCrew(L.cast, 20, t === 'Episode')
    const cast = showsSection('cast') ? split.cast : []
    const crew = showsSection('crew') ? split.crew : []
    const similar = isPerson || showsSection('moreLikeThis') ? L.similar : []
    const filmography = isPerson ? splitFilmography(L.similar, showsSection, s.personPageSortOption) : null
    const parentCollections = showsSection('collections') ? L.parentCollections : []
    const showsMissing = s.seerrShowMissingCollectionItems !== false
    const collectionSections = parentCollections.map((c) => ({
      id: c.id,
      name: c.name,
      items: [c.boxSetItem].concat(showsMissing ? mergeCollectionWithMissing(c.items || [], c.missingItems) : c.items || []).filter(Boolean),
    }))
    const collectionItems = t === 'BoxSet' ? collectionTitles(L.collectionItems, L.missingCollectionItems, s) : L.collectionItems
    const nextUp = showsSection('upNext') ? L.nextUp : []
    const st = styleOf(it)
    // Classic, Modern and Spotlight have no season picker, so a show's page takes the season it's on,
    // Next Up's or else the first, for the season extras that follow the show's.
    if (t === 'Series' && ['v1', 'v2', 'v3'].indexOf(st) >= 0) {
      pickSeason(frostSeason(L.seasons.map((x) => x.IndexNumber), null, null, L.nextUp[0] && L.nextUp[0].ParentIndexNumber))
    }
    const extras = showsSection('extras') ? L.extras.concat(L.seasonExtras) : []
    // A show only Seerr knows lists Seerr's seasons in the library's place.
    const seerrSeasons = seerrSeasonCards({ item: it, seerr: m.seerr, settings: s }).map((c) => ({ ...c.season, _seerrStatus: c.status }))
    const studios = showsSection('studios') ? it.Studios : undefined
    const studioCards = studioCardsFor(studios, studioLogoIndex(m.companies, server, m.token))
    const pl = m.pl
    const playlistTracks =
      t === 'Playlist'
        ? sortAndFilterPlaylistTracks({
            tracks: L.playlistItems,
            sortBy: pl.sortBy,
            sortDirection: pl.sortDirection,
            playedFilter: pl.playedFilter,
            favoriteOnly: pl.favoriteOnly,
            mediaTypeFilter: pl.mediaTypeFilter,
            randomSeed: pl.seed,
          })
        : []
    m.shownTracks = playlistTracks
    const filterCount = (pl.favoriteOnly ? 1 : 0) + (pl.playedFilter !== PLAYED_ALL ? 1 : 0) + (pl.mediaTypeFilter && pl.mediaTypeFilter !== 'all' ? 1 : 0)
    const sortActive = pl.sortBy !== PLAYLIST_SORT_ORDER || pl.sortDirection !== SORT_DIR_ASC
    const playlistBar =
      t === 'Playlist'
        ? {
            sortText:
              sortLabel(pl.sortBy) +
              (pl.sortBy !== PLAYLIST_SORT_RANDOM && pl.sortBy !== PLAYLIST_SORT_ORDER ? ` ${pl.sortDirection === SORT_DIR_ASC ? '▲' : '▼'}` : ''),
            sortActive,
            filterCount,
            modified: sortActive || filterCount > 0,
            empty: !L.playlistItems.length ? $L('This playlist is empty') : !playlistTracks.length ? $L('No tracks match the active filters') : '',
            emptyFiltered: L.playlistItems.length > 0 && !playlistTracks.length,
          }
        : null
    const runtimeTicks = detailRuntimeTicks(it, ms, L.episodes)
    const runtime = runtimeTicks ? formatDuration(runtimeTicks) : ''
    const endsAt = runtimeTicks ? detailEndsAt(it, runtimeTicks, L.episodes, s) : ''
    const ratingStyle = normalizeRatingStyle(s.personalRatingStyle)
    const hasTrailer = offersTrailer(it)
    const user = store && store.user
    const admin = !!(user && user.Policy && user.Policy.IsAdministrator) && getServerType() === 'jellyfin'
    const hasUpNext = Boolean(nextUp[0])
    const hasTech = Boolean(techSize) || techChips.length > 0
    const hideDescription = hidesMediaDescription(it, s)
    const incomplete = isPerson ? '' : incompleteLineFor(it, s.clockDisplay)
    const anime = m.anime
    m.view = { s, ms }

    // One probe at the size the picked style draws. Another rendition keeps the shape, so its size
    // follows from this one.
    const probeUrl = showsSection('logo') && !NO_LOGO[st] ? getLogoUrl(server, it, { maxWidth: LOGO_W[st] || 400, quality: 90 }) : null
    if (probeUrl && (!m.logo || m.logo.url !== probeUrl)) {
      m.logo = { url: probeUrl, w: 0, h: 0, failed: false }
      setLogoProbe(probeUrl)
    }
    const logoAt = (max) => {
      if (!probeUrl || !m.logo || m.logo.failed) return null
      const w = Math.min(m.logo.w, max)
      return { url: getLogoUrl(server, it, { maxWidth: max, quality: 90 }), w, h: m.logo.w ? (m.logo.h * w) / m.logo.w : 0 }
    }
    const logo400 = logoAt(400)
    const logoUrl = logo400 ? logo400.url : null
    const logoLive = Boolean(logoUrl && !isPerson)
    const isEpisode = t === 'Episode'
    // The logo box runs the full max width, as tall as the logo's shape asks up to the max height,
    // and the logo sits in it left aligned and centered, scaled to fit.
    let logo = null
    if (logoLive) {
      const max = isEpisode ? { w: 522, h: 131 } : t === 'Season' ? { w: 218, h: 73 } : { w: 435, h: 109 }
      const nw = logo400.w
      const nh = logo400.h
      const boxH = nw ? Math.min(max.h, (max.w * nh) / nw) : 0
      const k = nw ? Math.min(max.w / nw, boxH / nh) : 0
      logo = { url: logoUrl, w: nw * k, h: nh * k, boxH }
    }
    const posterUrl = !isPerson ? null : it.ImageTags && it.ImageTags.Primary ? getImageUrl(server, it.Id, 'Primary', { maxHeight: 600, quality: 90 }) : it._externalPosterUrl || null
    const birthPlace = isPerson && showsSection('birthplace') && it.ProductionLocations && it.ProductionLocations.length ? it.ProductionLocations[0] : ''
    const born = isPerson ? personDateLines(it.PremiereDate, it.EndDate).concat(birthPlace ? [birthPlace] : []).join(' · ') : ''
    const meta = isPerson
      ? []
      : metaPieces({
          item: it,
          settings: s,
          year: formatDetailReleaseDate(it, { showFullDate: Boolean(s.detailShowFullDate), dateFormat: s.dateFormat }),
          officialRating: it.OfficialRating || '',
          runtime,
          endsAt,
          seasonCount: it.ChildCount || L.seasons.length || 0,
          genres: it.Genres || [],
          episodes: L.episodes,
          episodeRatings: L.episodeRatings,
          playlistTracks,
          upcomingText: m.upcoming,
          seerr: m.seerr,
        })
    const scores = !props.sampleRatings ? m.ratings : isMdblistEnabled(s) ? props.sampleRatings : []
    const ratings = isPerson ? [] : ratingEntries(ratingValues(it, s, scores))
    const overviewText = cleanOverview(isPerson && !showsSection('biography') ? '' : it.Overview || '')
      .replace(/\s+/g, ' ')
      .trim()
    const tagline = detailTagline(it, showsSection)
    m.claimable = canClaimItem(it, m.srv)
    const partyRoom = party.watchParty.state().room
    const actionInput = {
      item: it,
      settings: s,
      seerr: m.seerr,
      seerrOnly: isSeerrOnlyItem(it),
      serverUrl: server,
      playlistTracks: t === 'Playlist' ? playlistTracks : undefined,
      hasMultipleVersions: supportsSelection && (it.MediaSources || []).length > 1,
      hasMultipleAudio: supportsSelection && audioStreams.length > 1,
      supportsMediaSourceSelection: supportsSelection,
      hasTrailer,
      // Silo and Moonbase rooms go under the same Watch Parties switch as SyncPlay, and only a room's host picks for it.
      // A group or room lives on the active server, so an item opened from another server isn't offered to it.
      inSyncPlayGroup: s.syncplayEnabled !== false && !!store.watchPartyActive && (!partyRoom || !!partyRoom.isHost) && server === getServerUrl(),
      showsPersonalRating: isRatableItemType(t) && getServerType() !== 'plex',
      ratingStyle,
      ratingIntervals: ratingIntervalsOn(getServerType(), s.personalRatingIntervals),
      canAddToCollection: mayCollect(t),
      canChangeArtwork: admin && ARTWORK_TYPES.indexOf(t) >= 0,
      canIdentify: admin && IDENTIFIABLE_TYPES.indexOf(t) >= 0,
      canKeepAsComplete: Boolean(incomplete) && canKeepAsComplete(),
      canClaimRecording: m.claimable && canManageLiveTv(),
      resumeTimeText: it.UserData && it.UserData.PlaybackPositionTicks > 0 ? formatDuration(it.UserData.PlaybackPositionTicks) : '',
      isReadableBook: t === 'Book' && !!bookReader(it),
      offersStreamOptions: supportsSelection && !isKidsMode(s),
      bookSeriesItem: m.bookSeries,
      serverName: m.copies ? m.copies.self._serverName || $L('Server') : '',
    }

    m.input = actionInput
    m.admin = admin

    // Every style but Modern draws in its own component, from what this page has worked out.
    if (props.quickLook && !drawsStage(t)) return openFullPage(it, true)
    const sty = pickStyle(it)
    // A style just picked in Settings hasn't mounted yet, and draws once it has.
    if (!sty && untrack(style) !== 'v2') return
    if (sty) {
      setBackdrop('')
      setScrim('')
      setBackdropShade('#00000000')
      sty.paint({
        item: it, settings: s, lists: L, tokens: tok, showsSection, server, left, backdropUrl: back, mediaSource: ms, tracks: m.tracks,
        supportsSelection, audioStreams, techChips, techSize, cast, crew, similar, filmography, parentCollections, collectionSections,
        collectionItems, nextUp, extras, seerrSeasons, studios, studioCards, playlistTracks, playlistBar, runtime, runtimeTicks, endsAt, ratingStyle, hasTrailer,
        admin, hideDescription, logoUrl, logoLive, logoSize: logo400, logoAt, posterUrl, born, birthPlace, meta, ratings,
        overviewText, tagline: tagline || '', seerr: m.seerr, seerrDone: m.seerrDone, upcoming: m.upcoming, actionInput, settled: m.settled,
        bookSeriesItem: m.bookSeries, incomplete, anime, seerrCredits: L.seerrCredits,
      })
      return
    }
    setBackdrop(back)
    setBackdropShade(shade)
    setScrim(scrimUrl)

    const upNextCard = hasUpNext ? upNextCardFor(nextUp[0], s) : null
    const laid = layoutHero(
      {
        left,
        hasUpNext,
        upNextH: upNextCard ? upNextCard.h : 0,
        avatar: posterUrl,
        seriesLabel: isEpisode && !logoLive && it.SeriesName ? it.SeriesName : '',
        logo,
        seasonName: t === 'Season' && logoLive ? it.Name || '' : '',
        title: isEpisode || !logoLive ? formatInlineTitle((m.bookSeries ? m.bookSeries.Name : it.Name) || '', eligibleOriginalTitle(m.bookSeries || it), s.detailOriginalTitleMode) : '',
        originalSubtitle: detailOriginalTitleSubtitle((m.bookSeries ? m.bookSeries.Name : it.Name) || '', eligibleOriginalTitle(m.bookSeries || it), s.detailOriginalTitleMode, Boolean(logoLive && !isEpisode)),
        version: supportsSelection && it.MediaSources.length > 1 && showsSection('versionBadge') ? ms.Name || $L('Default') : '',
        born,
        person: isPerson,
        meta,
        incomplete,
        anime,
        techSize,
        techChips,
        ratings,
        ratingStyle: ratingRowStyle(s),
        tagline: tagline || '',
        overview: overviewText,
        overviewExpanded: untrack(overviewExpanded),
        hideDescription,
        hasTech,
      },
      tok,
    )
    setHero({ rects: laid.rects, imgs: laid.imgs.filter((im) => !im.logo || im.w > 0), texts: laid.texts })
    m.hero = laid
    setOv(laid.overview ? { show: true, x: laid.overview.x, y: laid.overview.y, text: overviewText, font: fontFor(overviewText), box: laid.overview.box, person: isPerson } : NO_OV)

    const row = actionRow(actionInput)
    m.behind = row.behind
    setAct({ buttons: row.buttons, x: left, y: laid.actionsY, w: laid.mainW, held: !m.settled, glass: glassFor(it, back, shade, scrimUrl) })

    m.nextUp = nextUp[0] || null
    setUn(laid.upNext ? { show: true, x: laid.upNext.x, y: laid.upNext.y, card: upNextCard } : { show: false, x: 0, y: 0, card: null })
    // Focus leaves an Up Next card that goes away, like once its episode has played.
    if (!laid.upNext && untrack(zone) === 'upnext') backToActions()

    const contentW = SCREEN_W - PAD_RIGHT - left
    const tabData = {
      item: it, settings: s, showsSection, extras, supportsMediaSourceSelection: supportsSelection, mediaSource: ms,
      collectionSections, seasons: L.seasons.length ? L.seasons : seerrSeasons, episodes: L.episodes, personMovies: filmography ? filmography.movies : [],
      seriesEpisodes: L.seriesEpisodes, nextUp: nextUp[0] || null, openSeasons: m.openSeasons,
      personSeries: filmography ? filmography.series : [], personGuests: filmography ? filmography.guestAppearances : [],
      personMusicVideos: filmography ? filmography.musicVideos : [], personAppearances: filmography ? filmography.appearances : [],
      albumTracks: L.albumTracks, artistAlbums: L.artistAlbums,
      seerrAppearances: L.seerrCredits && showsSection('seerrPersonAppearances') ? seerrPersonCards(L.seerrCredits.cast, false, s) : [],
      seerrCrewCredits: L.seerrCredits && showsSection('seerrPersonCrew') ? seerrPersonCards(L.seerrCredits.crew, true, s) : [],
      collectionItems, cast, crew, studios, studioCards, chapters: showsSection('chapters') ? it.Chapters : undefined,
      similar, reviews: L.reviews, seerr: m.seerr, tracks: t === 'Playlist' ? playlistTracks : L.albumTracks,
      playlistItems: t === 'BoxSet' && !showsSection('playlistOrder') ? [] : L.playlistItems,
      collectionSort: L.collectionSort, collectionPlaylistLoading: L.collectionPlaylistLoading, contentW, playlistBar,
      seasonMarker: (season) => (s.showSeerrAvailabilityBadges !== false ? (m.seerr.seasonMarkers || NO_SEASONS).get(season.IndexNumber) : null),
      bookSeriesItem: m.bookSeries, books: m.bookSeries ? m.bookSeries.Members : [], animeSeries: anime && anime.series,
    }
    // Tabs wait for the record, since a card may carry studios, chapters or media sources of its own.
    const tabs = m.item ? tabsFor(tabData) : []
    const expanded = s.detailExpandedTabs !== false
    const forceFirst = t === 'MusicAlbum' || t === 'Playlist'
    const valid = m.activeTab && tabs.some((x) => x.id === m.activeTab) ? m.activeTab : null
    const active = valid || (expanded || forceFirst ? (tabs[0] && tabs[0].id) || '' : '')
    // Seerr's download bars sit 16px under the hero and push the tabs down.
    const bars = downloadsLayout(m.seerr && m.seerr.downloads)
    setDl({ y: laid.heroBottom + 16, bars })
    const tabsY = laid.heroBottom + (bars.h ? 16 + bars.h : 0) + 23
    setTb({ tabs, x: left, y: tabsY, active, maxW: contentW })
    if (!tabs.length && (untrack(zone) === 'tabs' || untrack(zone) === 'cells')) backToActions()
    // Tabs take focus from a row Seerr has left empty, once it has answered.
    if (m.seerrDone && !row.buttons.length && tabs.length && untrack(zone) === 'actions' && refs.actions && activeElement() === refs.actions) setTimeout(() => focusZone('actions'), 0)
    const contentTop = tabsY + 63 + 12
    const open = active ? tabContent(active, tabData) : { kind: 'none', cells: [], headings: [], height: 0 }
    setTc({ kind: open.kind, cells: open.cells || [], headings: open.headings || [], info: open.info || null, seerr: open.seerr || null, y: contentTop })
    m.contentH = (tabs.length ? contentTop + Math.max(320, open.height) : laid.heroBottom) + PAD_BOTTOM
  }
  // The file info grows as its track lists open, so the page's height follows it.
  createEffect(() => {
    const box = tc()
    if (box.kind !== 'details' || !refs.fileinfo || !refs.fileinfo.contentHeight) return
    m.contentH = box.y + Math.max(320, refs.fileinfo.contentHeight()) + PAD_BOTTOM
    // A track list that closes can leave the page scrolled past its new end.
    const max = Math.max(0, m.contentH - VIEW_H)
    if (untrack(scroll) > max) setScroll(max)
  })
  const tabContent = (id, d) => {
    if (id === 'details') {
      // 600 until the file info lays itself out, and its effect below takes its height.
      return { kind: 'details', info: { item: m.item, mediaSource: d.mediaSource, audio: m.tracks.audio, subtitle: m.tracks.subtitle, w: d.contentW }, height: 600 }
    }
    if (id === 'seerr') {
      const seerr = { seerr: m.seerr, w: d.contentW }
      seerr.laid = seerrTabLayout(seerr)
      return { kind: 'seerr', seerr, height: seerr.laid.h }
    }
    const laid = layoutTab(id, d)
    return { kind: 'cells', cells: laid.cells, headings: laid.headings, height: laid.height }
  }
  const upNextCardFor = (ep, s) => {
    const code = seasonEpisodeCode(ep) ? `${seasonEpisodeCode(ep)} - ` : ''
    const label = `${$L('Next Up')} - ${code}${ep.Name || ''}`
    const overview = ep.Overview && !hidesMediaDescription(ep, s) ? ep.Overview : ''
    const lines = overview ? wrapLines(overview, 17, 'regular', 328, 3).length : 0
    const progress = ((ep.UserData && ep.UserData.PlayedPercentage) || 0) / 100
    const leftTicks = (ep.RunTimeTicks || 0) - ((ep.UserData && ep.UserData.PlaybackPositionTicks) || 0)
    const remaining = leftTicks > 0 ? $L('{time} remaining').replace('{time}', formatDuration(leftTicks)) : ''
    const footH = remaining ? 33 : progress > 0 ? 6 : 0
    const ovH = lines * 22.95
    const remW = remaining ? textWidth(remaining, 16) : 0
    const still = { maxWidth: 400, quality: 80 }
    return {
      label,
      overview,
      overviewFont: fontFor(overview),
      overviewY: 63,
      footY: 63 + ovH + 17,
      remaining,
      remainingX: 24 + 328 - remW,
      barW: 328 - (remaining ? 17 + remW : 0),
      progress: Math.min(1, progress),
      thumb: (s.detailUseSeriesThumbnails && seriesThumbUrl(m.srv, ep, still)) || (ep.ImageTags && ep.ImageTags.Primary ? getImageUrl(m.srv, ep.Id, 'Primary', still) : ''),
      h: 1 + 62 + ovH + 17 + footH + 20 + 1,
    }
  }
  const onLogo = (dim) => {
    if (!m.logo || !dim || !dim.w) return
    m.logo.w = dim.w
    m.logo.h = dim.h
    paintSoon()
  }
  const onLogoError = () => {
    if (!m.logo) return
    m.logo.failed = true
    paintSoon()
  }

  const isActive = () => (page ? page.active() : !props.parked && !props.preview)
  // Behind another page, or the app behind another app.
  const outOfSight = () => appHidden() || !isActive() || (page && getActivePage() !== page)
  const themeOwner = {}
  const cellsRef = () => {
    const kind = untrack(tc).kind
    return kind === 'details' ? 'fileinfo' : kind === 'seerr' ? 'seerrtab' : 'cells'
  }
  const focusZone = (z) => {
    if (!m.item) return
    if ((z === 'tabs' || z === 'cells') && !untrack(tb).tabs.length) z = 'actions'
    // A row with no buttons, like a person only Seerr knows, hands its turn to the tabs.
    if (z === 'actions' && untrack(style) === 'v2' && m.seerrDone && !untrack(act).buttons.length && untrack(tb).tabs.length) z = 'tabs'
    setZone(z)
    if (untrack(style) !== 'v2') {
      if (styled && styled.setFocus) styled.setFocus()
      return
    }
    const ref = refs[{ overview: 'overview', actions: 'actions', upnext: 'upnext', tabs: 'tabs', cells: cellsRef() }[z]]
    if (ref) ref.setFocus()
    scrollToZone()
  }
  // A page out of sight only notes the zone, so it doesn't take focus from the screen over it.
  const backToActions = () => {
    if (isActive()) focusZone('actions')
    else setZone('actions')
  }
  const scrollToZone = (cell) => {
    const z = untrack(zone)
    let item = null
    let container = null
    if (z === 'actions') item = container = { y: untrack(act).y, h: 75 }
    else if (z === 'overview') item = { y: untrack(ov).y, h: ovHeight() }
    else if (z === 'upnext') item = container = { y: untrack(un).y, h: untrack(un).card ? untrack(un).card.h : 0 }
    else if (z === 'tabs') item = container = { y: untrack(tb).y, h: 63 }
    else if (z === 'cells') {
      const c = cell || m.focusedCell
      if (!c) return
      const box = untrack(tc)
      // A media card scrolls into view with its caption.
      item = { y: box.y + c.y, h: c.h }
      const group = box.cells.filter((x) => x.idx >= 0 && (x.section == null || x.section === c.section))
      if (group.length) {
        const top = Math.min(...group.map((x) => x.y))
        const bottom = Math.max(...group.map((x) => x.y + x.h))
        container = { y: box.y + top, h: bottom - top }
      }
    }
    if (!item) return
    setScroll(scrollFor(untrack(scroll), m.contentH || VIEW_H, item, container))
  }
  const ovHeight = () => {
    const box = untrack(ov).box
    return box ? overviewHeight(box, untrack(overviewExpanded)) : 0
  }
  // Up from the top of the page scrolls back to the top first, and only then goes to a top nav bar.
  const upFromTop = () => {
    if (untrack(scroll) > 1) {
      setScroll(0)
      return true
    }
    if (!navOnLeft()) focusNav()
    return true
  }

  const onActionFocus = () => {
    if (untrack(zone) === 'actions') scrollToZone()
  }
  const onActionsEdge = (dir) => {
    if (dir === 'left' && navOnLeft()) focusNav()
    else if (dir === 'right' && untrack(un).show) focusZone('upnext')
    else if (dir === 'right' && untrack(v2) && untrack(tb).tabs.length) {
      focusZone('tabs')
      if (refs.tabs) refs.tabs.select(untrack(tb).active || untrack(tb).tabs[0].id)
    }
  }
  const onActionLong = (id, target) => {
    m.actTarget = target && m.item && target.Id !== m.item.Id ? target : null
    m.advancedResume = id === 'resume'
    const h = holderOf(m.actTarget)
    modal('openTracks', 'advanced', { item: h.item, tracks: h.tracks })
  }
  const onOverviewToggle = () => {
    setOverviewExpanded(!untrack(overviewExpanded))
    paint()
  }
  const onUpNextSelect = () => {
    if (m.nextUp) open(m.nextUp)
  }
  const openTab = (id) => {
    m.activeTab = id
    if (untrack(tb).active === id) return
    m.focusedCell = null
    if (refs.cells) refs.cells.resetCur()
    paint()
  }
  const onTabFocus = (id) => {
    if (settings().detailExpandedTabs === false) return
    openTab(id)
  }
  const onTabEnter = (id) => {
    if (settings().detailExpandedTabs !== false) return openTab(id)
    m.activeTab = untrack(tb).active === id ? '' : id
    paint()
  }
  const onCellFocus = (cell) => {
    m.focusedCell = cell
    scrollToZone(cell)
    const L = m.lists
    const active = untrack(tb).active
    if (active === 'collectionPlaylist' && cell.kind === 'track' && cell.idx >= L.playlistItems.length - 5) loadMoreCollectionItems(m.collection, m.ctx)
    if (active === 'items' && m.collection.titles && cell.idx >= L.collectionItems.length - 8) loadMoreTitles()
  }
  const loadMoreTitles = async () => {
    const titles = m.collection.titles
    const ctx = m.ctx
    if (!titles || !titles.more || titles.loading) return
    const pageOf = await readCollectionTitles(titles, m.item.Id, m.item)
    if (pageOf.length && ctx.alive()) ctx.set({ collectionItems: m.lists.collectionItems.concat(pageOf) })
  }
  // Frost reads a show's whole episode list only once its Episodes tab opens.
  const loadSeriesEpisodes = async () => {
    const it = m.item
    const ctx = m.ctx
    const seriesId = it && (it.Type === 'Series' ? it.Id : it.Type === 'Episode' ? it.SeriesId : null)
    if (!seriesId || isSeerrOnlyItem(it) || m.seriesEpisodesRead || m.lists.seriesEpisodes.length) return
    m.seriesEpisodesRead = true
    if (m.lists.seriesEpisodesFailed) ctx.set({ seriesEpisodesFailed: false })
    const res = await m.api.getEpisodes(seriesId).catch(() => null)
    if (!ctx.alive()) return
    if (res) ctx.set({ seriesEpisodes: withoutBlockedItems(res.Items || [], it.OfficialRating) })
    else {
      m.seriesEpisodesRead = false
      ctx.set({ seriesEpisodesFailed: true })
    }
  }
  // Styles call this with the season they show as they draw. A season folder can hold extras of its
  // own, which follow the show's. Each season is read once, after the draw. The previous season's are
  // cleared at once, so a style reading the lists after this call never shows them under another season.
  const pickSeason = (number) => {
    const it = m.item
    if (!it || it.Type !== 'Series') return
    const id = seasonWithExtras(m.lists.seasons, number)
    if (id === m.pickedSeason) return
    m.pickedSeason = id
    if (m.lists.seasonExtras.length) {
      m.lists.seasonExtras = []
      paintSoon()
    }
    if (!id) return
    const ctx = m.ctx
    setTimeout(() => {
      if (!ctx.alive() || m.pickedSeason !== id) return
      if (!m.seasonExtras[id]) {
        m.seasonExtras[id] = m.api
          .getSpecialFeatures(id)
          .then((res) => withoutBlockedItems((Array.isArray(res) ? res : []).slice().sort(compareFeatures)))
          .catch(() => {
            delete m.seasonExtras[id]
            return []
          })
      }
      m.seasonExtras[id].then((extras) => ctx.alive() && m.pickedSeason === id && ctx.set({ seasonExtras: extras }))
    }, 0)
  }
  const onCellsEdge = (dir) => {
    if (dir === 'up') {
      focusZone('tabs')
      if (refs.tabs) refs.tabs.select(untrack(tb).active)
    } else if (dir === 'left' && navOnLeft()) focusNav()
  }
  const onCellSelect = (cell) => {
    const it = cell.item
    const t = m.item.Type
    // A Seerr-only title's cast are TMDB people, who open as Seerr people.
    if (cell.kind === 'person' && isSeerrOnlyItem(m.item)) return router.to(`/seerr/item/person/${it.Id}`)
    if (cell.kind === 'person') return router.to(`/person/${it.Id}`)
    if (cell.kind === 'chapter' && !it) return playItem(m.item, false, { ...streamPicks(), startPositionTicks: cell.ticks, resume: true })
    if (cell.kind === 'chapter') return playItem(it, false)
    // A studio opens every library filtered to that studio.
    if (cell.kind === 'studio') return router.to('/library/all', { studioName: cell.studioName })
    if (cell.kind === 'review') return modal('openReview', cell.review)
    if (cell.kind === 'sort') return modal('openCollectionSort', m.lists.collectionSort, (opt) => chooseCollectionSort(m.collection, opt, m.ctx))
    if (cell.kind === 'pill' || cell.kind === 'clear') return onPill(cell.id)
    if (cell.kind === 'season') {
      const open = untrack(tc).cells.filter((c) => c.kind === 'season' && c.open).map((c) => c.season)
      m.openSeasons = cell.open ? open.filter((n) => n !== cell.season) : open.concat(cell.season)
      return paint()
    }
    if (cell.kind === 'track') {
      if (t === 'BoxSet') return playFromList(untrack(tc).cells.filter((c) => c.kind === 'track').map((c) => c.item), it)
      return playFromList(t === 'Playlist' ? m.shownTracks : m.lists.albumTracks, it)
    }
    if (it && it._seerr && it._seerrRaw) return onSeerrCardSelect(it)
    if (cell.kind === 'episode' && t === 'Episode' && it.Id === m.item.Id) return playOwn(shouldResumeTarget(it))
    if (it) open(it)
  }

  // In a SyncPlay group, Play already queues the title for the group. A Silo or Moonbase room shows up as a group too,
  // so with a room, or with neither, the title is picked for the room, opening one when there's none. A room plays
  // files, so a series or season stands for the episode Play would start.
  let picking = false
  const watchWithGroup = async (pick) => {
    const it = pick || m.item
    const room = party.watchParty.state().room
    if (party.isInGroup() && !room) {
      if (pick) playPick(pick, false)
      else play()
      const g = party.state().group
      toast($L('Syncing playback to {groupName}').replace('{groupName}', (g && g.GroupName) || $L('SyncPlay Group')))
      return
    }
    // A second press while the room is still being made would make another.
    if (picking) return
    picking = true
    try {
      const suggested = !!(room && room.isVoting) && it.Type === 'Movie'
      const target = it.Type === 'Series' || it.Type === 'Season' ? await (pick ? seasonTarget(pick) : episodeTarget()) : it
      if (!target) {
        toast($L('No episodes found'))
        return
      }
      // The room plays the version picked on this page when the title is the page's own and has more than one.
      const version = target === it && (it.MediaSources || []).length > 1 ? streamPicks(pick).mediaSourceId : null
      const picked = await party.watchParty.pick(target, version)
      if (!picked) {
        toast(party.watchParty.state().error || $L('Unable to pick this for the Watch Party'))
        return
      }
      toast(suggested ? $L('Added to the Watch Party vote') : $L('Picked for the Watch Party'))
      const app = shellApp()
      if (app && app.openParty) app.openParty()
    } finally {
      picking = false
    }
  }

  // The picked server's copy opens in this page's place, or in a Quick Look drawer's.
  const switchServer = async () => {
    const c = m.copies
    const copy = c && (await pickCopy(c.card, c.self))
    if (!copy || copyKey(copy) === copyKey(c.self)) return focusZone(untrack(zone))
    if (props.quickLook && props.onQuickLookClose) props.onQuickLookClose()
    router.to(`/details/${copy.Id}`, detailsData(copy), { replace: true })
  }

  // Marquee hands in the episode or season it has picked as `target`, and the action and the
  // answers of the modal it opens go to that. Every other style leaves it out.
  const runAction = (id, target) => {
    if (!m.item) return
    m.actTarget = target && target.Id !== m.item.Id ? target : null
    const tg = m.actTarget
    const it = tg || m.item
    if (id === 'resume') playOwn(true, tg)
    else if (id === 'watchWithGroup') watchWithGroup(tg)
    else if (id === 'play') tg ? playPick(tg, false) : play()
    else if (id === 'shuffle') shuffle(tg)
    else if (id === 'goToSeries' && it.Type === 'Book') {
      loadBookSeries(m.api, it)
        .then((series) => series && openBookSeries(router, series))
        .catch(() => {})
    } else if (id === 'goToSeries') router.to(`/details/${it.SeriesId}`, detailsData(props.server))
    else if (id === 'version' || id === 'audio' || id === 'subtitles')
      modal('openTracks', id, { item: it, tracks: holderOf(tg).tracks, preferExternal: settings().preferExternalSubtitles === true })
    else if (id === 'server') switchServer()
    else if (id === 'trailer') modal('openTrailer', it)
    else if (id === 'watched' || id === 'favorite') toggle(id, tg)
    else if (id === 'personalRating') modal('openRating', it, normalizeRatingStyle(settings().personalRatingStyle), ratingIntervalsOn(getServerType(), settings().personalRatingIntervals))
    else if (id === 'playlist') modal('openAddTo', 'playlist', it)
    else if (id === 'collection') modal('openAddTo', 'collection', it)
    else if (id === 'deleteFiles') modal('openDelete', it)
    else if (id === 'artwork') modal('openArtwork', it)
    else if (id === 'admin') modal('openIdentify', it)
    else if (id === 'more') modal('openMore', m.behind)
    else if (id === 'personDisplay') modal('openPersonDisplay')
    else if (id === 'keepAsComplete') {
      keepAsComplete(it.Id).then(
        () => toast($L('Marked as complete')),
        () => toast($L('Unable to mark as complete')),
      )
    } else if (id === 'addToMyRecordings') {
      claimRecording('item', it.Id).then(
        () => toast($L('Added to My Recordings')),
        () => toast($L('Unable to create recording')),
      )
    } else if (id === 'seerrRequest' && m.seerr.collectionRequest) modal('openCollectionRequest', m.seerr.collectionRequest)
    else if (id.indexOf('seerr') === 0) modal('openSeerr', id, m.seerr, it)
  }
  // The modals hand back what the viewer picked.
  const onTracksPicked = (kind, i) => {
    const h = holderOf(m.actTarget)
    if (kind === 'version') {
      if (i !== h.tracks.version) {
        const ms = h.item.MediaSources[i]
        const audios = ((ms && ms.MediaStreams) || []).filter((x) => x.Type === 'Audio')
        const def = audios.findIndex((x) => x.Index === ms.DefaultAudioStreamIndex)
        h.tracks = { version: i, audio: Math.max(0, def), subtitle: h.tracks.subtitle }
        h.chosen = { audio: false, subtitle: false }
      }
      h.chosen.version = true
    } else if (kind === 'audio') {
      h.tracks = { ...h.tracks, audio: i }
      h.chosen.audio = true
    } else {
      h.tracks = { ...h.tracks, subtitle: i }
      h.chosen.subtitle = true
    }
    paint()
  }
  // An action works on a loaded Marquee pick's item and tracks, else on the page's own.
  const holderOf = (target) => {
    const pk = target && m.picks[target.Id]
    return pk && pk.item ? pk : m
  }
  // What the action circles' glass blurs: the backdrop, blurred by the server (10px at 1920 is 3
  // at 640), under the page's shade and scrim. Only Jellyfin and Emby blur on request.
  const glassFor = (it, back, shade, scrimUrl) => {
    const type = getServerType()
    const backId = getBackdropId(it)
    if (!back || it._externalBackdropUrl || !backId || (type !== 'jellyfin' && type !== 'emby')) return null
    return { src: glassBackdropUrl(back), shade, scrim: scrimUrl }
  }
  // A playlist's page has no nav.
  const showNav = () => {
    if (!props.quickLook) store.navVisible = !(m.item && m.item.Type === 'Playlist')
  }
  // Identify, artwork and Seerr's sheets change what this page shows, so it loads that again.
  // Identify can move the item to a new id, which opens as its own page.
  const onItemRefreshed = (newId) => {
    if (m.actTarget) return dropPick()
    if (newId && newId !== props.id) return router.to(`/details/${newId}`, detailsData(props.server))
    start()
  }
  // A pick that was changed or deleted is read again, along with the show's seasons and episodes.
  const dropPick = () => {
    delete m.picks[m.actTarget.Id]
    m.actTarget = null
    reloadEpisodes(m.item)
    paint()
  }
  // Reload into the real library item once Seerr links one and the server can serve it.
  const promoteSeerrItem = async (seerr, it, alive) => {
    const owned = props.mediatype && isSeerrOnlyItem(it) && libraryIdOf(seerr && seerr.details && seerr.details.mediaInfo)
    if (!owned) return false
    const rec = await loadRecord(owned, null, props.server)
    if (!alive()) return true
    if (!rec) {
      if (seerr) {
        seerr.retryPromotion = true
        seerr.pollMs = seerr.pollMs || 30000
      }
      return false
    }
    if (!rec.item) return false
    start(rec)
    return true
  }
  const onSeerrRefresh = async () => {
    const it = m.item
    const gen = m.gen
    if (!it) return
    const seerr = await loadSeerrOverlay(it, sectionVisibility(settings().hiddenDetailSectionsTv))
      .then(withDownloads)
      .catch(() => null)
    if (gen !== m.gen) return
    if (seerr && (seerr.isActive || !(m.seerr && m.seerr.isActive))) {
      if (await promoteSeerrItem(seerr, it, () => gen === m.gen)) return
      if (gen !== m.gen) return
      m.seerr = isSeerrOnlyItem(it) ? seerrOnlyOverlay(seerr) : seerr
      paint()
    }
    armSeerrPoll()
  }
  // Get a different release hides while its removal runs, and focus goes back to the start of the
  // row. The reload after it brings the row up to date.
  const onSeerrSwapping = () => {
    m.seerr = { ...m.seerr, showsSwapRelease: false, showsManageSlot: !!m.seerr.showsManage }
    paint()
    if (untrack(style) === 'v2' && refs.actions) refs.actions.selectFirst()
  }
  // A title on its way is fetched again while its page is open, until it lands. Only the details
  // and bars change on a tick, unless its status or requests moved, which works the whole overlay
  // out again.
  const armSeerrPoll = () => {
    clearTimeout(seerrPoll)
    const ms = m.seerr && m.seerr.pollMs
    if (!ms) return
    const gen = m.gen
    seerrPoll = setTimeout(async () => {
      if (gen !== m.gen) return
      if (outOfSight()) return armSeerrPoll()
      const next = m.seerr.retryPromotion ? 'reload' : await pollSeerr(m.seerr)
      if (gen !== m.gen) return
      if (next === 'reload') return onSeerrRefresh()
      if (next) {
        m.seerr = next
        paint()
      }
      armSeerrPoll()
    }, ms)
  }
  const onPill = (id) => {
    const pl = m.pl
    const apply = (patch) => {
      Object.assign(pl, patch)
      if (patch.sortBy === PLAYLIST_SORT_RANDOM) pl.seed = Date.now()
      paint()
    }
    if (id === 'sort') modal('openPlaylistSort', { sortBy: pl.sortBy, sortDirection: pl.sortDirection }, apply)
    else if (id === 'filter') {
      const types = []
      m.lists.playlistItems.forEach((x) => {
        const ty = x.MediaType || x.Type
        if (ty && types.indexOf(ty) < 0) types.push(ty)
      })
      modal('openPlaylistFilter', { playedFilter: pl.playedFilter, favoriteOnly: pl.favoriteOnly, mediaTypeFilter: pl.mediaTypeFilter }, types, apply)
    } else if (id === 'reset') {
      m.pl = { sortBy: PLAYLIST_SORT_ORDER, sortDirection: SORT_DIR_ASC, playedFilter: PLAYED_ALL, favoriteOnly: false, mediaTypeFilter: null, seed: Date.now() }
      paint()
      if (refs.cells) refs.cells.setCur(0)
    }
  }
  // A held card or row opens its menu, with what this page lets it do: a collection's titles can
  // leave it, and a playlist's entries can leave or move.
  const onCellLong = (cell) => {
    const it = cell.item
    if (!it || it._seerr) return
    m.actTarget = null
    const user = store && store.user
    const isAdmin = !!(user && user.Policy && user.Policy.IsAdministrator)
    const t = m.item.Type
    let playlist = null
    if (t === 'Playlist' && cell.kind === 'track') {
      const list = m.shownTracks
      const at = list.indexOf(it)
      playlist = { canManage: list.every((x) => x.PlaylistItemId), canRemove: true, first: at <= 0, last: at >= list.length - 1 }
    }
    modal('openItemMenu', it, { isAdmin, playlist, collection: t === 'BoxSet' && cell.kind === 'card' ? m.item : null })
  }
  // A menu's Play opens the title under the player. A playlist's own rows play where they are.
  const playCard = (it, fromStart) => {
    if (m.item && m.item.Type === 'Playlist') return playItem(it, !fromStart && shouldResumeTarget(it))
    const [path, data] = playRoute(it, fromStart)
    router.to(path, it._serverUrl ? data : { ...data, ...detailsData(props.server) })
  }
  const removeCard = async (it) => {
    const parent = m.item
    if (parent.Type === 'BoxSet') {
      await m.api.removeFromCollection(parent.Id, [it.Id])
      m.ctx.set({ collectionItems: m.lists.collectionItems.filter((x) => x.Id !== it.Id), collectionMembers: m.lists.collectionMembers.filter((x) => x.Id !== it.Id) })
    } else if (parent.Type === 'Playlist' && it.PlaylistItemId) {
      await m.api.removeFromPlaylist(parent.Id, [it.PlaylistItemId])
      m.ctx.set({ playlistItems: m.lists.playlistItems.filter((x) => x.PlaylistItemId !== it.PlaylistItemId) })
      toast($L('Removed from playlist'))
    }
  }
  // The entry goes at once and comes back if the server refuses.
  const removePlaylistEntry = async (it) => {
    const before = m.lists.playlistItems
    if (!it || !it.PlaylistItemId) return
    m.ctx.set({ playlistItems: before.filter((x) => x.PlaylistItemId !== it.PlaylistItemId) })
    try {
      await m.api.removeFromPlaylist(m.item.Id, [it.PlaylistItemId])
      toast($L('Removed from playlist'))
    } catch (e) {
      m.ctx.set({ playlistItems: before })
    }
  }
  const moveCard = async (it, dir) => {
    const list = m.lists.playlistItems.slice()
    const from = list.indexOf(it)
    const to = from + dir
    if (from < 0 || to < 0 || to >= list.length) return
    list.splice(from, 1)
    list.splice(to, 0, it)
    const before = m.lists.playlistItems
    m.ctx.set({ playlistItems: list })
    try {
      await m.api.movePlaylistItem(m.item.Id, it.PlaylistItemId, to)
    } catch (e) {
      m.ctx.set({ playlistItems: before })
    }
  }
  // A Seerr season card opens the request sheet with just that season ticked, or none when it can't be asked for.
  const requestSeason = (season) => modal('openSeerr', 'seerrRequestSeason', m.seerr, m.item, season)
  const onSeerrCardSelect = (card) => {
    if (card && card._seerrSeason != null) return requestSeason(card._seerrSeason)
    const raw = card && card._seerrRaw
    if (raw) router.to(`/seerr/item/${raw.mediaType}/${raw.mediaId}`)
  }
  // The Seerr tab's chip lists the title's genres, networks and tags, and its banner opens the
  // collection.
  const onSeerrPiece = (kind, data) => {
    const sr = m.seerr
    if (kind === 'collection' && data) return router.to(`/seerr/item/collection/${data.id}`)
    if (kind !== 'chips' || !sr.details) return
    modal('openSeerrTags', sr.details, sr.mediaType, (pick) => {
      const [what, id] = pick.split(':')
      router.to(`/seerr/browse/${what}/${what === 'network' ? 'tv' : sr.mediaType}/${id}`)
    })
  }
  const playTrailerChoice = (choice) => {
    if (!choice) return
    if (choice.local) playItem(choice.local, false)
    else router.to(`/trailer/${choice.videoId}`, { videoId: choice.videoId, title: m.item.Name || '' })
  }
  const onDeleted = () => {
    if (m.actTarget) return dropPick()
    if (props.quickLook) return props.onQuickLookClose && props.onQuickLookClose()
    router.back()
  }
  // Quick Look's full page: in the drawer's place with `replace`, or over it, as a season opens.
  const openFullPage = (item, replace) => {
    const seerr = item._seerrMediaId != null ? { type: item._seerrMediaType, id: item._seerrMediaId } : null
    if (props.onQuickLookFull) props.onQuickLookFull({ id: item.Id, type: item.Type, replace: Boolean(replace), seerr })
  }
  // A target's new mark reaches it through userDataSync, which the api publishes to.
  const toggle = async (id, target) => {
    const it = target || m.item
    const ud = it.UserData || {}
    try {
      if (id === 'favorite') await m.api.setFavorite(it.Id, !ud.IsFavorite)
      else await m.api.setWatched(it.Id, !ud.Played)
    } catch (e) {
      return
    }
    const patch = id === 'favorite' ? { IsFavorite: !ud.IsFavorite } : { Played: !ud.Played, PlayedPercentage: ud.Played ? 0 : 100 }
    if (!target) {
      m.item = { ...m.item, UserData: { ...ud, ...patch } }
      paint()
    }
    if (id === 'favorite') return
    reloadEpisodes(target ? m.item : it)
    browseRefresh({})
  }
  // Marking a whole series or season reaches every episode under it, which the server doesn't report
  // one by one, so the page reads its seasons, episodes and next up again.
  const reloadEpisodes = async (it) => {
    if (it.Type !== 'Series' && it.Type !== 'Season') return
    const ctx = m.ctx
    const turn = (m.reloads = (m.reloads || 0) + 1)
    const series = it.Type === 'Series'
    const [seasons, episodes, seriesEpisodes, nextUp] = await Promise.all([
      series ? m.api.getSeasons(it.Id).catch(() => null) : null,
      series ? null : m.api.getEpisodes(it.SeriesId, it.Id).catch(() => null),
      series && m.lists.seriesEpisodes.length ? m.api.getEpisodes(it.Id).catch(() => null) : null,
      series ? m.api.getNextUp(1, it.Id).catch(() => null) : null,
    ])
    // A later toggle's read wins.
    if (turn !== m.reloads) return
    const read = [seasons, episodes, seriesEpisodes, nextUp].filter(Boolean)
    userDataSync.recordFromServer(read.reduce((items, r) => items.concat(r.Items || []), []))
    const keep = (r) => withoutBlockedItems(r.Items || [], it.OfficialRating)
    const patch = {}
    if (seasons) patch.seasons = keep(seasons)
    if (episodes) patch.episodes = keep(episodes)
    if (seriesEpisodes) patch.seriesEpisodes = keep(seriesEpisodes)
    if (nextUp) patch.nextUp = nextUp.Items || []
    ctx.set(patch)
  }
  // Playback that ended while this page sat under the player moved its resume point and watched
  // mark, and for a show its episodes and next up. The server's UserDataChanged doesn't always
  // come, so the page reads them again once it's on top.
  let afterPlayback = false
  const catchUpAfterPlayback = async () => {
    afterPlayback = false
    const it = m.item
    const gen = m.gen
    // A Seerr link to a title the library holds opens the library's own record, which this reads again.
    if (!it || !it.Id || !m.api || isSeerrOnlyItem(it)) return
    reloadEpisodes(it)
    // An episode's page lists its season, which autoplay may have moved through.
    const seasonId = it.Type === 'Episode' && it.SeriesId && m.lists.episodes && m.lists.episodes.length && (it.SeasonId || it.ParentId)
    const [fresh, eps] = await Promise.all([
      m.api.getItem(it.Id).catch(() => null),
      seasonId ? m.api.getEpisodes(it.SeriesId, seasonId).catch(() => null) : null,
    ])
    if (gen !== m.gen) return
    // synced() lays the new user data over the item and its lists and paints them.
    userDataSync.recordFromServer([...(fresh && fresh.Id === it.Id ? [fresh] : []), ...((eps && eps.Items) || [])])
  }
  const open = (it) => {
    if (it._seerrSeason != null) return requestSeason(it._seerrSeason)
    const kind = { Person: 'person', MusicAlbum: 'album', MusicArtist: 'artist' }[it.Type] || 'details'
    // What this page lists lives on its server.
    router.to(`/${kind}/${it.Id}`, kind === 'details' ? detailsData(it._serverUrl ? it : props.server) : {})
  }
  const openSeason = (number) => {
    const id = seasonPageId(m.item, m.lists, number)
    if (id) open({ Id: id })
  }
  const playItem = (target, resume, extra) => {
    const ticks = resume ? (target.UserData && target.UserData.PlaybackPositionTicks) || 0 : 0
    router.to(`/player/${target.Id}`, { startPositionTicks: ticks, resume: !!resume, ...(extra || {}), ...detailsData(props.server) })
  }
  // The version and the tracks picked here, in the player's shape. A track only goes along once
  // it was picked here, so the player's language settings decide until then. Silo only keeps to the
  // version once it was picked, so it can still play another when this TV can't play the default.
  const streamPicks = (target) => {
    const h = holderOf(target)
    const it = h.item
    const supports = it.MediaType === 'Video' && it.MediaSources && it.MediaSources.length && it.MediaSources[0].Type !== 'Placeholder'
    if (!supports) return {}
    const ms = it.MediaSources[h.tracks.version] || it.MediaSources[0]
    const audios = (ms.MediaStreams || []).filter((x) => x.Type === 'Audio')
    const subs = (ms.MediaStreams || []).filter((x) => x.Type === 'Subtitle')
    const out = { mediaSourceId: ms.Id, pinVersion: h.chosen.version === true }
    if (h.chosen.audio && audios[h.tracks.audio]) out.audioStreamIndex = audios[h.tracks.audio].Index
    if (h.chosen.subtitle) out.subtitleStreamIndex = h.tracks.subtitle >= 0 && subs[h.tracks.subtitle] ? subs[h.tracks.subtitle].Index : -1
    return out
  }
  const playOwn = async (resume, target) => {
    const it = holderOf(target).item
    const picks = streamPicks(target)
    const early = !resume && m.prerolls && m.prerolls.id === it.Id ? m.prerolls.p : null
    if (early) m.prerolls = null
    const [parts, prerolls] = await Promise.all([
      it.PartCount > 1 ? m.api.getAdditionalParts(picks.mediaSourceId || it.Id).catch(() => null) : null,
      resume ? [] : (early || fetchPrerolls(m.api, it, all())).catch(() => []),
    ])
    const partIds = ((parts && parts.Items) || []).map((p) => p.Id)
    if (prerolls.length) {
      playItem(prerolls[0], false, { ...picks, queue: prerolls.map((p) => p.Id).concat(it.Id, partIds), prerolls: prerolls.length })
    } else {
      playItem(it, resume, partIds.length ? { ...picks, queue: [it.Id].concat(partIds) } : picks)
    }
  }
  // The episode Play starts for a series or season, or null when there's none.
  const episodeTarget = async () => {
    const it = m.item
    const L = m.lists
    if (it.Type === 'Series') {
      // A part-watched show plays its unwatched Next Up, so the whole episode list is only fetched
      // when that isn't known.
      const ud = it.UserData || {}
      const next = L.nextUp[0]
      const known = !ud.Played && ud.PlayedPercentage > 0 && next && !(next.UserData && next.UserData.Played) ? next : null
      const eps = known ? null : await m.api.getEpisodes(it.Id).catch(() => null)
      return known || pickEpisodePlayTarget((eps && eps.Items) || [], L.nextUp[0] || null)
    }
    return pickEpisodePlayTarget(L.episodes) || L.episodes[0] || null
  }
  // Finds the episode Play starts for a season Marquee has picked, using the show's episodes when they're in.
  const seasonTarget = async (season) => {
    const listed = marqueeSeasonEpisodes(m.lists.seriesEpisodes, season)
    const read = listed.length ? null : await m.api.getEpisodes(season.SeriesId, season.Id).catch(() => null)
    const eps = listed.length ? listed : (read && read.Items) || []
    return pickEpisodePlayTarget(eps) || eps[0] || null
  }
  const playPick = async (pick, resume) => {
    if (pick.Type !== 'Season') return playOwn(resume, pick)
    const target = await seasonTarget(pick)
    if (target) playItem(target, shouldResumeTarget(target))
    else toast($L('No episodes found'))
  }
  // Reads a Marquee pick in full and keeps it for the page's life. It gives null while loading and the
  // page paints again once it's in, `{ failed: true }` when it couldn't be read, and `retry` reads a
  // failed one again.
  const pickView = (card, retry) => {
    if (!card || !card.Id || !m.item || !m.ctx) return null
    let pk = m.picks[card.Id]
    if (!pk || (pk.failed && retry)) {
      pk = m.picks[card.Id] = { item: null, tracks: null, chosen: { audio: false, subtitle: false }, failed: false }
      const ctx = m.ctx
      const mine = () => ctx.alive() && m.picks[card.Id] === pk
      loadRecord(card.Id, card, props.server)
        .then(async (rec) => {
          if (!rec || !rec.item) throw new Error('unreadable')
          const tracks = await initialTracks(rec.item).catch(() => ({ version: 0, audio: 0, subtitle: -1 }))
          if (!mine()) return
          pk.item = userDataSync.apply(rec.item)
          pk.tracks = tracks
          paintSoon()
        })
        .catch(() => {
          if (!mine()) return
          pk.failed = true
          paintSoon()
        })
    }
    if (pk.failed) return { failed: true }
    return pk.item ? pickOf(pk) : null
  }
  // Builds what Marquee's hero and strip show for a pick, in the same shape paint() hands over for the page.
  const pickOf = (pk) => {
    const it = pk.item
    const t = it.Type
    const ms = (it.MediaSources || [])[pk.tracks.version] || (it.MediaSources || [])[0]
    const supportsSelection = it.MediaType === 'Video' && !!(it.MediaSources && it.MediaSources.length) && it.MediaSources[0].Type !== 'Placeholder'
    const audios = ((ms && ms.MediaStreams) || []).filter((x) => x.Type === 'Audio')
    const eps = t === 'Season' ? marqueeSeasonEpisodes(m.lists.seriesEpisodes, it) : null
    const runtimeTicks = detailRuntimeTicks(it, ms, eps)
    const input = m.input || {}
    return {
      item: it,
      mediaSource: ms,
      tracks: pk.tracks,
      runtimeTicks,
      runtime: runtimeTicks ? formatDuration(runtimeTicks) : '',
      endsAt: runtimeTicks ? detailEndsAt(it, runtimeTicks, eps, settings()) : '',
      // The page is the show's, so a pick offers no Go to Series.
      actionInput: {
        ...input,
        item: { ...it, SeriesId: null },
        seerr: idleSeerr(),
        seerrOnly: false,
        playlistTracks: undefined,
        hasMultipleVersions: supportsSelection && (it.MediaSources || []).length > 1,
        hasMultipleAudio: supportsSelection && audios.length > 1,
        supportsMediaSourceSelection: supportsSelection,
        hasTrailer: offersTrailer(it),
        showsPersonalRating: isRatableItemType(t) && getServerType() !== 'plex',
        canAddToCollection: mayCollect(t),
        canChangeArtwork: Boolean(m.admin) && ARTWORK_TYPES.indexOf(t) >= 0,
        canIdentify: Boolean(m.admin) && IDENTIFIABLE_TYPES.indexOf(t) >= 0,
        canKeepAsComplete: false,
        canClaimRecording: false,
        resumeTimeText: it.UserData && it.UserData.PlaybackPositionTicks > 0 ? formatDuration(it.UserData.PlaybackPositionTicks) : '',
        isReadableBook: false,
        offersStreamOptions: supportsSelection && !isKidsMode(settings()),
        bookSeriesItem: null,
        serverName: '',
      },
    }
  }
  const play = async () => {
    const it = m.item
    const L = m.lists
    const t = it.Type
    if (t === 'Series' || t === 'Season') {
      const target = await episodeTarget()
      if (target) playItem(target, shouldResumeTarget(target))
      else if (t === 'Series' && L.seasons.length) open(L.seasons[0])
    } else if (t === 'BoxSet') {
      const queue = orderItemsByIds(collectionQueue(L.collectionMembers), m.collection.index || [])
      const target = collectionPlayTarget(queue)
      if (target) playItem(target, shouldResumeTarget(target), { queue: queue.map((x) => x.Id) })
    } else if (t === 'Playlist') {
      playFromList(m.shownTracks, m.shownTracks[0])
    } else if (t === 'MusicAlbum') {
      playFromList(L.albumTracks, L.albumTracks[0])
    } else if (t === 'Book' && bookReader(it)) {
      // shortcut: a newer format the TV can't open still goes to the reader, without the Books page's explanation dialog.
      router.to(`/read/${it.Id}`)
    } else {
      playOwn(false)
    }
  }
  // A list plays on from the picked entry, with only what the same player can take. A playlist's entries go along,
  // so the player can list its queue. A started video picks up where it was left, a song starts at the top.
  const playFromList = (list, entry) => {
    if (!entry) return
    const audio = entry.MediaType === 'Audio'
    const queue = list.filter((x) => (x.MediaType === 'Audio') === audio).map((x) => x.Id)
    playItem(entry, !audio && shouldResumeTarget(entry), { queue: queue.slice(queue.indexOf(entry.Id)), ...(m.item.Type === 'Playlist' ? { queueItems: list } : null) })
  }
  const shuffle = async (target) => {
    const it = target || m.item
    const L = m.lists
    const t = it.Type
    const episodes = target ? marqueeSeasonEpisodes(L.seriesEpisodes, target) : L.episodes
    // Silo shuffles a show, season or collection itself, playing everything once before any repeats,
    // and the queue grows as it goes. Anything it won't shuffle is shuffled here.
    if (t === 'Series' || t === 'Season' || t === 'BoxSet') {
      const served = await startServerShuffle(m.api, it).catch(() => null)
      if (served && served.length) {
        return playItem(served[0], false, { queue: served.map((x) => x.Id), serverShuffle: served[0]._serverShuffle })
      }
    }
    let pool = []
    if (t === 'Season' && episodes.length) pool = episodes
    else if (t === 'Series' || t === 'Season') {
      const res = await m.api
        .getItems({ ParentId: it.Id, IncludeItemTypes: 'Episode', Recursive: true, Fields: 'MediaSources,MediaStreams', Limit: 500 })
        .catch(() => null)
      pool = (res && res.Items) || []
    } else if (t === 'BoxSet') pool = collectionQueue(L.collectionMembers)
    else if (t === 'Playlist') pool = m.shownTracks
    else if (t === 'MusicAlbum') pool = L.albumTracks
    else return playItem(it, false)
    const order = shuffled(pool.filter((x) => x && x.Id))
    if (order.length) playItem(order[0], false, { queue: order.map((x) => x.Id), ...(t === 'Playlist' ? { queueItems: order } : null) })
  }

  // The page's handle, which the other styles and DetailModals call.
  const dt = {
    ctx: () => m.ctx,
    collection: () => m.collection,
    // A style that lays out its own action row says what More Actions holds.
    setBehind: (b) => (m.behind = b),
    playFromList,
    tokens: () => untrack(tokens),
    upFromTop,
    runAction,
    onMoreAction: (id) => runAction(id, m.actTarget),
    onActionsEdge,
    onActionLong,
    onCellSelect,
    onCellLong,
    loadMoreTitles,
    loadSeriesEpisodes,
    pickView,
    pickSeason,
    open,
    openSeason,
    playItem,
    playCard,
    removeCard,
    removePlaylistEntry,
    moveCard,
    onSeerrCardSelect,
    onSeerrPiece,
    onSeerrSeasonSelect: requestSeason,
    onSeerrWatchlist: (onList) => {
      m.seerr = { ...m.seerr, onWatchlist: onList }
      paint()
    },
    onSeerrRefresh,
    onSeerrSwapping,
    onItemRefreshed,
    onTracksPicked,
    onSettingsChanged: paint,
    onModalClosed: () => focusZone(untrack(zone)),
    onSubtitleAdded: (item, position) => {
      const h = holderOf(m.actTarget)
      h.item = item
      h.tracks = { ...h.tracks, subtitle: position }
      h.chosen.subtitle = true
      paint()
    },
    onAdvancedPick: (bitrate) =>
      playItem(holderOf(m.actTarget).item, m.advancedResume, { ...streamPicks(m.actTarget), forceBitrate: bitrate, forceTranscode: true }),
    playTrailerChoice,
    onRated: (patch) => {
      const h = holderOf(m.actTarget)
      h.item = { ...h.item, UserData: { ...h.item.UserData, ...patch } }
      paint()
    },
    onDeleted,
    openFullPage,
    onPill,
    // A style's own More menu, with the buttons its toolbar left out, and the stage it's centered in
    // when the style scales one (OverflowMenu's frame).
    openMore: (buttons, frame) => modal('openMore', buttons, frame),
  }

  onMount(() => {
    const unsub = userDataSync.subscribe(synced)
    const unsubIncomplete = onIncompleteRecordings(() => m.item && paint())
    const unsubOwners = onRecordingOwners(() => m.item && canClaimItem(m.item, m.srv) !== m.claimable && paint())
    // The player closes as the page under it comes back on top, in either order.
    const offPlayed = onBrowseRefresh((detail) => {
      if (!detail.played) return
      afterPlayback = true
      setTimeout(() => afterPlayback && isActive() && catchUpAfterPlayback(), 0)
    })
    onCleanup(() => {
      unsub()
      unsubIncomplete()
      unsubOwners()
      offPlayed()
    })
    createEffect(on(() => props.id, start))
  })
  // A setting changed here or synced from the server, or a theme's face landed, which measures
  // differently: lay the page out again. Only the theme reaches a preview from the saved settings.
  createEffect(on(() => (props.preview ? [theme(), props.prefs] : store.settingsVersion), () => m.item && paint(), { defer: true }))
  // Joining or leaving a group or a room shows or hides Watch with group.
  createEffect(on(() => store.watchPartyActive, () => m.item && paintSoon(), { defer: true }))
  // The nav comes back each time this page is on top again, hidden only over a playlist.
  if (page) {
    createEffect(
      on(page.active, (on) => {
        if (!on) return releaseThemeMusic(themeOwner)
        store.navSection = ''
        showNav()
        if (afterPlayback) catchUpAfterPlayback()
        if (m.item && !props.quickLook) playThemeMusic(themeOwner, m.item, props.server)
      }),
    )
  } else if (props.quickLook) {
    createEffect(on(isActive, (active) => {
      if (active && afterPlayback) catchUpAfterPlayback()
    }))
  }
  onCleanup(() => {
    releaseThemeMusic(themeOwner)
    if (m.item && m.item.Type === 'Playlist') store.navVisible = true
    m.gen++
    clearTimeout(settleTimer)
    clearTimeout(seerrPoll)
    clearTimeout(paintTimer)
    backdropCycler.stop()
  })

  const v2 = () => style() === 'v2'
  const shown = () => (v2() && !loading() && !blocked() && !act().held ? 1 : 0)
  return (
    <view
      width={1920}
      height={1080}
      // A part the Magic Remote's cursor focuses becomes the focused zone (app/pointer.js).
      onPointerFocus={(n) => {
        const ZONES = { overview: 'overview', actions: 'actions', upnext: 'upnext', tabs: 'tabs', cells: 'cells', fileinfo: 'cells', seerrtab: 'cells' }
        for (let p = n; p; p = p.parent) {
          const k = Object.keys(ZONES).find((key) => refs[key] === p)
          if (k) {
            focusZone(ZONES[k])
            return true
          }
        }
        return false
      }}
      forwardFocus={() => {
        if (!m.item) return false
        focusZone(untrack(zone))
        return true
      }}
      onUp={() => {
        if (!v2()) return upFromTop()
        const z = zone()
        if (z === 'cells') {
          onCellsEdge('up')
          return true
        }
        if (z === 'tabs' && untrack(act).buttons.length) {
          focusZone('actions')
          return true
        }
        if ((z === 'actions' || z === 'tabs') && ov().show && ov().box && ov().box.canToggle) {
          focusZone('overview')
          return true
        }
        return upFromTop()
      }}
      onDown={() => {
        if (!v2() || !m.item) return true
        const z = zone()
        if (z === 'overview') {
          focusZone('actions')
          return true
        }
        if ((z === 'actions' || z === 'upnext') && tb().tabs.length) {
          focusZone('tabs')
          if (refs.tabs) refs.tabs.select(tb().active || tb().tabs[0].id)
          return true
        }
        if (z === 'tabs') {
          const tab = refs.tabs && refs.tabs.current()
          if (!tab) return true
          m.activeTab = tab.id
          if (tb().active !== tab.id) paint()
          const cells = refs[cellsRef()]
          if (cells && cells.entry) cells.setCur(cells.entry())
          focusZone('cells')
        }
        return true
      }}
      onLeft={() => {
        if (zone() === 'upnext') {
          focusZone('actions')
          return true
        }
        return navOnLeft() && focusNav()
      }}
      onBack={() => {
        if (overviewExpanded()) {
          setOverviewExpanded(false)
          paint()
          return true
        }
        if (props.quickLook && props.onQuickLookClose) {
          props.onQuickLookClose()
          return true
        }
        return false
      }}
    >
      <Scenery color={theme().page} alpha={props.quickLook ? 0 : 1} />
      <Scenery alpha={backdrop() ? 1 : 0} src={backdrop()} textureOptions={{ resizeMode: { type: 'cover' } }} />
      <Scenery color={backdropShade()} />
      <Scrim src={scrim()} />

      <view>
        <For each={skeleton()}>
          {(sk) =>
            sk.top ? (
              <view x={sk.x} y={sk.y} width={sk.w} height={sk.h} colorTop={sk.top} colorBottom={sk.bottom} />
            ) : sk.left ? (
              <view x={sk.x} y={sk.y} width={sk.w} height={sk.h} colorLeft={sk.left} colorRight={sk.right} />
            ) : (
              <view x={sk.x} y={sk.y} width={sk.w} height={sk.h} borderRadius={sk.r} color={sk.color} />
            )
          }
        </For>
      </view>

      <view alpha={blocked() ? 1 : 0} x={936} y={489} width={48} height={48} src="icons/d/m_lock.webp" color="#ffffff8a" />
      <text alpha={blocked() ? 1 : 0} x={960} y={553} mountX={0.5} fontFamily={fontFor($L("This isn't available"))} fontSize={19} color="#ffffff8a">
        {$L("This isn't available")}
      </text>
      <view
        x={0}
        y={0}
        width={1}
        height={1}
        alpha={0.001}
        src={logoProbe() || undefined}
        onEvent={{
          loaded: (_, e) => onLogo(e && e.dimensions),
          failed: () => onLogoError(),
        }}
      />

      <view y={-scroll()} transition={SCROLL} alpha={shown()} width={1920} height={PAGE_H}>
        <view>
          <For each={rects.keys()}>
            {(k) => (
              <view
                x={rects.at(k).x}
                y={rects.at(k).y}
                width={rects.at(k).w}
                height={rects.at(k).h}
                borderRadius={rects.at(k).r}
                color={rects.at(k).color}
                border={rects.at(k).bw ? { width: rects.at(k).bw, color: hex(rects.at(k).bc) } : undefined}
              />
            )}
          </For>
        </view>
        <view>
          <For each={imgs.keys()}>
            {(k) => (
              <view
                x={imgs.at(k).x}
                y={imgs.at(k).y}
                width={imgs.at(k).w}
                height={imgs.at(k).h}
                src={imgs.at(k).src || undefined}
                color={imgs.at(k).color}
                borderRadius={imgs.at(k).r}
                textureOptions={{ resizeMode: { type: imgs.at(k).fit || 'cover' } }}
              />
            )}
          </For>
        </view>
        <view>
          <For each={texts.keys()}>
            {(k) => (
              <text
                x={texts.at(k).x}
                y={texts.at(k).y}
                fontFamily={texts.at(k).font}
                fontStyle={texts.at(k).rich ? 'italic' : 'normal'}
                fontSize={texts.at(k).size}
                color={texts.at(k).color}
                lineHeight={texts.at(k).lh || undefined}
                letterSpacing={texts.at(k).ls || 0}
                maxWidth={texts.at(k).maxw || undefined}
                maxLines={texts.at(k).maxlines || undefined}
                textShadow={texts.at(k).shadow || undefined}
              >
                {plain(texts.at(k))}
              </text>
            )}
          </For>
        </view>

        <Overview
          ref={(n) => (refs.overview = n)}
          x={ov().x}
          y={ov().y}
          alpha={ov().show ? 1 : 0}
          text={ov().text}
          font={ov().font}
          box={ov().box}
          expanded={overviewExpanded()}
          tokens={tokens()}
          person={ov().person}
          onOverviewToggle={onOverviewToggle}
        />
        <ActionButtons
          ref={(n) => (refs.actions = n)}
          x={act().x}
          y={act().y}
          w={act().w}
          buttons={act().buttons}
          held={act().held}
          tokens={tokens()}
          glass={act().glass}
          ox={act().x}
          oy={act().y - scroll()}
          onAction={runAction}
          onActionLong={onActionLong}
          onActionFocus={onActionFocus}
          onActionsEdge={onActionsEdge}
        />
        <SeerrStatusDownloads x={act().x} y={dl().y} bars={dl().bars} />
        <UpNextCard
          ref={(n) => (refs.upnext = n)}
          x={un().x}
          y={un().y}
          alpha={un().show ? 1 : 0}
          card={un().card}
          tokens={tokens()}
          onUpNextSelect={onUpNextSelect}
        />
        <TabBar
          ref={(n) => (refs.tabs = n)}
          x={tb().x}
          y={tb().y}
          tabs={tb().tabs}
          active={tb().active}
          maxW={tb().maxW}
          tokens={tokens()}
          onTabFocus={onTabFocus}
          onTabEnter={onTabEnter}
        />
        <view x={tb().x} y={tc().y}>
          <TabCells
            ref={(n) => (refs.cells = n)}
            alpha={tc().kind === 'cells' ? 1 : 0}
            cells={tc().kind === 'cells' ? tc().cells : []}
            headings={tc().kind === 'cells' ? tc().headings : []}
            viewTop={scroll() - tc().y}
            tokens={tokens()}
            onCellFocus={onCellFocus}
            onCellSelect={onCellSelect}
            onCellLong={onCellLong}
            onCellsEdge={onCellsEdge}
          />
          <FileInfo
            ref={(n) => (refs.fileinfo = n)}
            alpha={tc().kind === 'details' ? 1 : 0}
            info={tc().info}
            tokens={tokens()}
            onCellFocus={onCellFocus}
            onCellsEdge={onCellsEdge}
          />
          <SeerrTab
            ref={(n) => (refs.seerrtab = n)}
            alpha={tc().kind === 'seerr' ? 1 : 0}
            tab={tc().seerr}
            viewTop={scroll() - tc().y}
            tokens={tokens()}
            onCellFocus={onCellFocus}
            onCellsEdge={onCellsEdge}
            onSeerrPiece={onSeerrPiece}
            onSeerrCardSelect={onSeerrCardSelect}
          />
        </view>
      </view>

      <view alpha={blocked() ? 0 : 1}>
        <Show when={!v2() && STYLES[style()]} keyed>
          {(Style) => (
            <Dynamic
              component={Style}
              ref={(h) => {
                styled = h
                // start() picks the style inside an effect, so the style mounts after start() drew
                // Modern's placeholders, and its own replace them here.
                if (m.item || m.card) paintSoon()
                else if (untrack(loading) && h && h.skeletonBoxes) setSkeleton(h.skeletonBoxes())
              }}
              page={dt}
              tokens={tokens()}
              quickLook={Boolean(props.quickLook)}
              held={loading()}
            />
          )}
        </Show>
      </view>

      <view>
        <Show when={MODALS && !props.preview}>
          <Dynamic component={MODALS} ref={(h) => (modals = h)} page={dt} tokens={tokens()} />
        </Show>
      </view>
    </view>
  )
}
