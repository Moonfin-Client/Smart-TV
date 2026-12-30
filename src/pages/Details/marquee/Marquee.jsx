import { For, createEffect, createSignal, on, onCleanup, untrack } from 'solid-js'
import { activeElement } from '@solidtv/solid'
import $L from '../../../services/i18n.js'
import Draw from '../stage/Draw.jsx'
import { emptyList, finishList } from '../stage/Draw.js'
import StageRail from '../stage/Rail.jsx'
import Overview from '../../../ui/components/details/Overview.jsx'
import MarqueeTabs from './Tabs.jsx'
import MarqueeStrip from './Strip.jsx'
import TabCells from '../../../ui/components/details/TabCells.jsx'
import { overviewBox, textWidth, wrapLines } from '../../../ui/components/details/measure.js'
import { cssShift, fontFor, themeSpacing, uiFont } from '../../../ui/text.js'
import { hex } from '../../../ui/color.js'
import { navOnLeft, sideNavRoom, theme } from '../../../ui/theme.js'
import Scenery, { Scrim } from '../../../ui/components/previews/Scenery.jsx'
import { focusNav } from '../../../app/focus.js'
import { pointerFocus } from '../../../app/pointer.js'
import { isInside, usePage } from '../../../app/PageStack.jsx'
import { pageToolbar } from '../toolbar.js'
import { formatDuration, getImageUrl } from '../../../utils/helpers.js'
import { seasonEpisodeCode } from '../../../utils/episodeLabel.js'
import { localeDate } from '../../../utils/dateFormat.js'
import { cleanOverview } from '../../../utils/overviewText.js'
import { scrimFor, scrimSrc } from '../../../utils/scrimImage.js'
import { collectionPlayTarget, collectionQueue } from '../../../utils/collectionPlayback.js'
import { isSeerrOnlyItem } from '../../../utils/seerrTarget.js'
import { detailOriginalTitleSubtitle, eligibleOriginalTitle, formatInlineTitle } from '../../../utils/originalTitle.js'
import { orderItemsByIds } from '../collectionPlaylist.js'
import { castPhotoUrl, hidesMediaDescription } from '../detailsMedia.js'
import { minimalistCardUrl } from '../minimalist/minimalistRules.js'
import { actionRow } from '../modern/actions.js'
import { ratingEntries } from '../modern/hero.js'
import { ratingValues } from '../modern/meta.js'
import { idleSeerr } from '../seerr.js'
import { stageMetaLine, stagePieces, stageRatings, txt } from '../stage/layout.js'
import { CHAPTERS_ID, SEERR_COLLECTION_ID, poster, rowStops, seerrCollectionStop, seerrSeasonsStop } from '../stage/stops.js'
import { layoutTab } from '../modern/tabs.js'
import { apiFor } from '../load.js'
import { seerrPersonCards } from '../seerrPersonCredits.js'
import { drawStatusPills, statusPillH } from '../statusPill.js'
import { collectionTitles } from '../seerrMissingCollectionItems.js'
import { sortLabel } from '../nouveau/nouveauCollectionSort.js'
import { collectionGroups, collectionLabel } from '../stage/stageRules.js'
import { withServer } from '../../../state/libraryRoutes.js'
import { withoutBlockedItems } from '../../../services/parentalControls.js'
import { sortFilmography } from '../../../utils/personCredits.js'
import { frostInfo, frostSeerrGroups, frostSeerrStatus } from '../frost/frostRules.js'
import { frostColors, groupsTab, wa } from '../frost/layout.js'
import { reviewMeta, reviewPreview } from '../../../utils/tmdbReviews.js'
import {
  MARQUEE_BUTTON_CAP, marqueeAlbumArtist, marqueeAlbumCurrent, marqueeByline, marqueeCollectionFilms, marqueeEntryAspect, marqueeEntryLine, marqueeDefaultPick, marqueeEpisodeTitle, marqueeFilmStub,
  marqueeHasCover, marqueeKicker, marqueeKickerNote, marqueeMusicStub, marqueePersonLine, marqueePersonTitleCount, marqueePersonTitles,
  marqueePlaylistKinds, marqueeSeasonEpisodes, marqueeSeasonTabs, marqueeSeerrCredits, marqueeSeerrStatusParts, marqueeSeerrStub, marqueeStub,
  marqueeTabLabel, marqueeTabsFor, marqueeVisibleTabs, takeMarqueeOpenOn,
} from './marqueeRules.js'
import { PAD_RIGHT, STRIP_H, TAB_H, marqueeLeft, marqueeTop, mediaPieces, stripLayout } from './layout.js'
import { ROW_GAP, ROW_TITLE_GAP } from '../rowSpacing.js'
import { backdropBlur, createStopFocus, railCardBox, railHandlers, railPool } from '../stage/page.jsx'

// The Marquee details style: a bar of tabs over the title, the picked one lit by bulbs, then the
// title, its facts and a strip with Play as a ticket. Each part of the page sits behind its own tab,
// and a show has a tab per season, where the episode picked takes over the title and the strip.
// Details hands it everything through paint(bag), focuses it with setFocus(), and reads a pick in
// full through pickView(card). marqueeRules.js says which types it draws.
const VIEW_H = 1080
const PAGE_H = 100000
const SLOTS = 8
const HERO_W = 840
const SETTLE_MS = 150
const SCROLL = { y: { duration: 300, easing: 'ease-out' } }
const OVERVIEW_ID = 'marquee-overview'
const GROUPS_ID = 'marquee-groups'
const RETRY_ID = 'marquee-retry'
const TRACKS_ID = 'marquee-tracks'
// A playlist entry's row, and its thumbnail's height inside a 16:9 slot.
const ENTRY_H = 96
const ENTRY_THUMB_H = 80
const ENTRY_SLOT = Math.round((ENTRY_THUMB_H * 16) / 9)
const BIO_ID = 'marquee-bio'
const SEASONS_ID = 'marquee-seasons'
const EPISODES_PREFIX = 'marquee-eps-'
const COLLECTION_ID = 'marquee-collection'
const SORT_ID = 'marquee-sort'
const SORT_H = 46
const SORT_FONT = 19.5
// The TV card sizes at 1.5x, each with the 8px above it that a focused card's ring reaches into.
const room = (w, h) => ({ size: { w, h }, gap: Math.round(18 + w * 0.06), clearance: 8, bleed: 30, titleGap: ROW_TITLE_GAP, small: true })
const WIDE = room(252, 142)
const POSTER = room(150, 225)
const SQUARE = room(141, 141)
// A show's seasons are smaller than other posters, so the row fits under the hero.
const SEASON = room(135, 203)
const PEOPLE = { kind: 'person', size: { w: 102, h: 102 }, gap: 6, clearance: 0, bleed: 10, titleGap: ROW_TITLE_GAP, small: true }
const ROW_TITLE = 21
const ROW_LH = 29.4
// The synopsis uses Modern's 20px text and closes after three lines, or two on a season's tab.
const SYN = { size: 20, lh: 29 }
const NO_CELLS = { cells: [], x: 0, y: 0, show: false }
const NO_CREDITS = { cast: [], crew: [] }
const SIMILAR_IDS = /^(stage-collection-\d+|stage-similar|stage-seerr-recommendations|stage-seerr-similar|stage-seerr-collection)$/
const NONE = { x: 0, y: 0, show: false }
const NO_SORT = { ...NONE, w: 0, label: '', font: 'roboto' }
const NO_OV = { ...NONE, text: '', font: 'roboto', box: null }
// The name each stop's part goes by in refs.
const PARTS = { tabs: 'tabs', strip: 'strip', [OVERVIEW_ID]: 'overview', [TRACKS_ID]: 'cells', [SORT_ID]: 'sort' }

// The backdrop fades into the page along the left and the bottom, so the title reads over any art.
const MARQUEE_SCRIM = scrimFor((rgb) => [
  { to: 'top', rgb, stops: [[0, 1], [0.5, 0]] },
  { to: 'right', rgb, stops: [[0, 1], [0.4, 0.85], [0.8, 0.2], [1, 0.2]] },
])

const isSeason = (tab) => String(tab).indexOf('season:') === 0
const byYear = (items) => items.slice().sort((a, b) => (a.ProductionYear || 0) - (b.ProductionYear || 0) || String(a.SortName || a.Name || '').localeCompare(String(b.SortName || b.Name || '')))
const yearLine = (x) => (x.ProductionYear ? String(x.ProductionYear) : '')
const episodeCount = (n) => (n === 1 ? $L('1 episode') : $L('{count} episodes').replace('{count}', n))
// A person's credit shows their role and the year, like "Walter White · 2008".
const roleLine = (x) => [x._seerr ? x._seerrCredit : x.Subtitle, x.ProductionYear].filter(Boolean).join(' · ')
const pillsOf = (pieces) => pieces.reduce((all, pc) => all.concat(pc.kind === 'pill' ? [pc.pill] : pc.kind === 'seerr' ? pc.pills : []), [])
const isPill = (pc) => pc.kind === 'pill' || pc.kind === 'seerr'
// A call that may be missing on another server's api comes back null rather than throwing.
const attempt = (fn) => Promise.resolve().then(fn).catch(() => null)

export default function Marquee(props) {
  const page = usePage()
  const toolbar = pageToolbar(page)
  const p = props.page
  const [backdrop, setBackdrop] = createSignal('')
  const [dim, setDim] = createSignal(0.25)
  const [scrim, setScrim] = createSignal('')
  const [scroll, setScrollTo] = createSignal(0)
  const [zone, setZone] = createSignal('strip')
  const [hero, setHero] = createSignal(emptyList())
  const [groups, setGroups] = createSignal({ list: emptyList(), x: 0, y: 0 })
  const [tabs, setTabs] = createSignal({ list: [], selected: 'main', loading: false, x: 0, y: 0, w: 1600 })
  const [strip, setStrip] = createSignal({ buttons: [], ticket: false, stub: '', waiting: false, x: 0, y: 0 })
  const [retry, setRetry] = createSignal(NONE)
  const [sort, setSort] = createSignal(NO_SORT)
  const [ov, setOv] = createSignal(NO_OV)
  const [overviewExpanded, setOverviewExpanded] = createSignal(false)
  const [slots, setSlots] = createSignal([])
  const [cells, setCells] = createSignal(NO_CELLS)
  const [painted, setPainted] = createSignal(false)
  const tokens = () => props.tokens

  // State that paint() works out and only the key handlers read.
  const m = {
    id: null, v: null, tab: 'main', seen: new Set(), pickedId: null, posterId: null, openGen: 0, steady: 0, lastRow: null, pos: {}, rails: {}, stops: [], contentH: VIEW_H,
    artist: null, artistAlbums: [], artistFor: null, cellsY: 0, films: [],
  }
  const refs = { rails: [], cells: null }
  const pool = railPool(SLOTS, () => layout())
  const slotAt = (i) => slots()[i] || NONE
  let root = null
  let settle = null

  const skeletonBoxes = () => {
    setPainted(false)
    const L = marqueeLeft(sideNavRoom())
    const top = marqueeTop(navOnLeft())
    const tok = props.tokens
    const box = tok && !tok.isGlass && tok.os ? tok.os(0.14) : '#ffffff29'
    const out = []
    const add = (k, x, y, w, h, r = 8) => out.push({ k, x, y, w, h, r, color: box })
    add('tabs', L, top, 600, TAB_H, TAB_H / 2)
    let y = top + TAB_H + 24
    add('kicker', L, y, 160, 18, 4)
    y += 31
    add('title', L, y, 330, 81)
    y += 81 + 24
    add('meta', L, y, 420, 24, 4)
    y += 48
    ;[0, 1, 2].forEach((i) => add(`o${i}`, L, y + i * SYN.lh, i === 2 ? 420 : HERO_W, 18, 4))
    y += 3 * SYN.lh + 24
    add('ticket', L, y, 330, STRIP_H, 18)
    ;[0, 1, 2, 3].forEach((i) => add(`t${i}`, L + 342 + i * 72, y, 60, 60, 18))
    return out
  }

  const applyOpenOn = (it, server, active) => {
    if (!active) return false
    const openOn = it && it.Type === 'Series' ? takeMarqueeOpenOn(it.Id, server) : null
    if (!openOn || !openOn.seasonId) return false
    m.tab = `season:${openOn.seasonId}`
    m.pickedId = openOn.episodeId || null
    m.openGen++
    m.focusEpisodes = true
    setZone('tabs')
    setScrollTo(0)
    setOverviewExpanded(false)
    if (refs.strip) refs.strip.selectFirst()
    return true
  }

  const paint = (v) =>
    untrack(() => {
      const it = v.item
      const s = v.settings
      if (m.id !== it.Id) {
        m.id = it.Id
        m.seen = new Set()
        m.tab = 'main'
        m.pickedId = null
        m.posterId = null
        m.steady = 0
        m.lastRow = null
        m.focusEpisodes = false
        m.artist = null
        m.artistAlbums = []
        m.artistFor = null
        m.films = []
        if (refs.cells) refs.cells.resetCur()
        // The list starts on its marked track the first time it's entered.
        m.cellsFresh = true
        // A season or episode page sent here opens on its season with the episode picked.
        if (!applyOpenOn(it, v.routeServer, v.active !== false)) {
          setZone('strip')
          setScrollTo(0)
          setOverviewExpanded(false)
          if (refs.strip) refs.strip.selectFirst()
        }
      } else {
        applyOpenOn(it, v.routeServer, v.active !== false)
      }
      m.v = v
      if (it.Type === 'MusicAlbum') loadArtist(it)
      setPainted(true)
      setBackdrop(s.detailsBackdropEnabled !== false && v.backdropUrl ? v.backdropUrl : '')
      // Marquee shows its art sharp, and the blur setting deepens the shade over it instead.
      const blur = backdropBlur(s)
      setDim(Math.min(0.6, 0.25 + (blur / 25) * 0.35))
      setScrim(scrimSrc(MARQUEE_SCRIM(theme().pageRgb), 1))
      layout()
    })

  // Loads an album's artist and the artist's albums for the album's Artist tab.
  const loadArtist = (it) => {
    const artist = marqueeAlbumArtist(it)
    if (!artist || !artist.id || m.artistFor === it.Id) return
    m.artistFor = it.Id
    const api = apiFor(it)
    Promise.all([attempt(() => api.getItem(artist.id)), attempt(() => api.getAlbumsByArtist(artist.id))]).then(([found, albums]) => {
      if (m.id !== it.Id) return
      m.artist = found && found.Id ? withServer(it, found) : null
      m.artistAlbums = byYear(withServer(it, withoutBlockedItems((albums && albums.Items) || [])))
      layout()
    })
  }

  // Each row builder returns the config StageRail.draw() takes.
  const crewRow = (v) =>
    (v.crew || []).length
      ? {
          id: 'marquee-crew', title: $L('Directors and writers'), ...PEOPLE,
          entries: v.crew.map((c, i) => ({ k: `${c.Id || c.Name}-${i}`, raw: c, title: c.Name || '', img: castPhotoUrl(c, v.server, 400) || '', subtitle: c.Role || c.Type || '' })),
        }
      : null
  const episodeEntry = (v, shownId) => (e) => {
    const ud = e.UserData || {}
    const pct = ud.PlayedPercentage || 0
    const left = e.RunTimeTicks > 0 && ud.PlaybackPositionTicks > 0 && !ud.Played ? e.RunTimeTicks - ud.PlaybackPositionTicks : 0
    const sub = [e.RunTimeTicks > 0 ? formatDuration(e.RunTimeTicks) : '', left > 0 ? $L('{time} remaining').replace('{time}', formatDuration(left)) : '']
    return {
      k: e.Id, raw: e, title: marqueeEpisodeTitle(e), subtitle: sub.filter(Boolean).join(' · '), placeholder: e.Name || '',
      img: minimalistCardUrl(v.server, e, { settings: v.settings, cardWidth: WIDE.size.w }) || '',
      fav: Boolean(ud.IsFavorite), played: Boolean(ud.Played), progress: pct > 0 && pct < 100 ? pct / 100 : 0, picked: e.Id === shownId,
    }
  }
  const seasonsRow = (v, seasons, shownId) =>
    seasons.length
      ? {
          id: SEASONS_ID, title: seasons.length === 1 ? $L('1 Season') : $L('{count} Seasons').replace('{count}', seasons.length), kind: 'poster', ...SEASON,
          entries: seasons.map((ss, i) => {
            const n = ss.ChildCount || 0
            return { ...poster(v.server, v.settings, false)(ss, i), subtitle: n ? episodeCount(n) : '', picked: ss.Id === shownId }
          }),
        }
      : null
  // Builds a row of library or Seerr titles, with `sub` writing each card's second line.
  const titlesRow = (v, id, title, items, shape, sub, extra) =>
    items.length
      ? { id, title, kind: 'poster', ...shape, menu: true, ...extra, entries: items.map((x, i) => ({ ...poster(v.server, v.settings, Boolean(x._seerr))(x, i), subtitle: sub ? sub(x) : '' })) }
      : null
  // A collection's titles for its row. In another order, or with missing titles among them, a later page
  // can sort in anywhere, so the whole collection is read first. A row already up keeps its titles
  // meanwhile, since taking it away would drop the focus on it.
  const collectionFilms = (v) => {
    const lists = v.lists
    const c = p.collection() || {}
    const owned = lists.collectionItems
    const followsPlay = v.showsSection('playlistOrder')
    const missing = collectionTitles([], lists.missingCollectionItems, v.settings)
    const paging = Boolean(c.titles && c.titles.more && !c.titles.stalled) && (followsPlay || missing.length > 0)
    if (paging && !c.titles.loading) p.loadMoreTitles().then(() => m.id === v.item.Id && layout())
    if (paging || (followsPlay && !c.index) || (!owned.length && !lists.playListsLoaded)) {
      const fresh = {}
      owned.forEach((x) => (fresh[x.Id] = x))
      return m.films.map((f) => fresh[f.Id] || f)
    }
    return (m.films = marqueeCollectionFilms(owned, missing, { followsPlay, sort: lists.collectionSort, index: c.index, entries: c.entries }))
  }
  const collectionRow = (v, next) => {
    const films = collectionFilms(v)
    return {
      id: COLLECTION_ID, title: collectionLabel(collectionGroups(v.item, films)), kind: 'poster', menu: true, nearEnd: true, sort: v.lists.collectionSort,
      start: next ? Math.max(0, films.findIndex((f) => f.Id === next.Id)) : 0, entries: films.map(poster(v.server, v.settings, true)),
    }
  }
  // A book's series row opens on the book itself. An audiobook's series has square covers. A book
  // opened on its own has the series Details looked up for it.
  const seriesBooksRow = (v) => {
    const series = v.bookSeriesItem
    const books = (series && series.Members) || v.lists.seriesBooks || []
    if (books.length < 2) return null
    const it = v.item
    const at = books.findIndex((b) => b.Id === it.Id)
    const row = titlesRow(v, 'marquee-books', it.SeriesName || (series && series.Name) || '', books, it.Type === 'AudioBook' ? SQUARE : POSTER, yearLine, { start: Math.max(0, at) })
    row.entries.forEach((e) => (e.picked = e.raw.Id === it.Id))
    return row
  }
  // An album's Artist tab shows the artist, then the artist's albums, opening on this album.
  const artistRow = (v) => {
    const it = v.item
    const list = (m.artist ? [m.artist] : []).concat(m.artistAlbums)
    const at = m.artistAlbums.findIndex((a) => a.Id === it.Id)
    const name = m.artist ? m.artist.Name : (marqueeAlbumArtist(it) || {}).name
    return titlesRow(v, 'marquee-artist', name || '', list, SQUARE, (x) => (x.Type === 'MusicAlbum' ? yearLine(x) : ''), { start: at < 0 ? 0 : at + (m.artist ? 1 : 0) })
  }
  // Uses Modern's track rows, split into two columns that read down for an album. A started album
  // marks the track Play resumes on, and the list is entered there.
  const trackCells = (it, tracks, W, columns) => {
    if (!tracks.length) return []
    const at = it.Type === 'MusicAlbum' ? marqueeAlbumCurrent(it, tracks) : -1
    const laid = layoutTab('tracks', { contentW: W, tracks, item: it, playlistBar: null }).cells.map((c) => (c.idx === at ? { ...c, current: true } : c))
    if (columns < 2) return laid
    const rows = Math.ceil(laid.length / 2)
    const w = (W - 36) / 2
    return laid.map((c, i) => ({ ...c, x: i < rows ? 0 : w + 36, y: (i % rows) * (c.h + 4), row: i % rows, w, durationX: c.durationX - c.w + w }))
  }
  // A playlist lists its entries one to a row, each with its thumbnail (a track without its own art
  // takes its album's cover) and a line under its title.
  const playlistCells = (v, tracks, W) =>
    trackCells(v.item, tracks, W, 1).map((c, i) => {
      const x = c.item
      const art = (id, tag) => getImageUrl(x._serverUrl || v.server, id, 'Primary', { maxHeight: 160, quality: 80, tag })
      const tag = x.ImageTags && x.ImageTags.Primary
      const thumb = tag ? art(x.Id, tag) : x.AlbumId && x.AlbumPrimaryImageTag ? art(x.AlbumId, x.AlbumPrimaryImageTag) : ''
      const line = marqueeEntryLine(x)
      return {
        ...c, y: i * (ENTRY_H + 4), h: ENTRY_H, artist: '', thumb, thumbW: ENTRY_SLOT, thumbH: ENTRY_THUMB_H,
        imgW: Math.min(ENTRY_THUMB_H * marqueeEntryAspect(x), ENTRY_SLOT), line, lineFont: fontFor(line),
      }
    })
  // Places the synopsis, which opens in place once it runs past `lines`, and returns the height it takes.
  const putSynopsis = (text, x, at, w, lines) => {
    if (!text) {
      setOv(NO_OV)
      return 0
    }
    const box = overviewBox(text, SYN.size, w, lines, overviewExpanded())
    if (!box.canToggle && overviewExpanded()) setOverviewExpanded(false)
    setOv({ show: true, x, y: at + 15, text, font: fontFor(text), box, lines, person: Boolean(m.v && m.v.item.Type === 'Person') })
    return 15 + (!box.canToggle ? box.lines * SYN.lh : overviewExpanded() ? Math.min(319, 36 + box.lines * SYN.lh + 45) : 36 + lines * SYN.lh + 45)
  }
  // Draws the cover of a book, album, artist, playlist or person, with the title, byline, facts and
  // synopsis beside it. Returns where the strip goes.
  const coverHero = (out, v, L, y, ink, t) => {
    const it = v.item
    const s = v.settings
    const type = it.Type
    const ch = 189
    const cw = type === 'Book' ? 126 : ch
    const r = type === 'Person' ? ch / 2 : 12
    const tag = it.ImageTags && it.ImageTags.Primary
    const src = type === 'Person' ? v.posterUrl : tag ? getImageUrl(v.server, it.Id, 'Primary', { maxHeight: 400, quality: 90, tag }) : ''
    out.rects.push({ k: 'coverBg', x: L, y, w: cw, h: ch, r, color: ink(0.08) })
    if (src) out.imgs.push({ k: 'cover', x: L, y, w: cw, h: ch, r, src })
    const x = L + cw + 36
    let cy = y
    const heading = wrapLines(formatInlineTitle(it.Name || '', eligibleOriginalTitle(it), s.detailOriginalTitleMode), 30, 'bold', HERO_W, 2)
    heading.forEach((ln, i) => txt(out, `title${i}`, x, cy + i * 34.5, ln, 30, 'bold', ink(1), { lh: 34.5 }))
    cy += heading.length * 34.5
    const by =
      type === 'Person'
        ? marqueePersonLine(it, { birthplace: v.showsSection('birthplace'), date: (d) => localeDate(d, { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' }) })
        : marqueeByline(it)
    if (by) {
      txt(out, 'byline', x, cy + 9, by, 19.5, 'medium', ink(0.62), { lh: 26, maxw: HERO_W, maxlines: 2 })
      cy += 9 + wrapLines(by, 19.5, 'medium', HERO_W, 2).length * 26
    }
    // A person's facts are already in the byline.
    if (type !== 'Person') {
      cy += 12
      cy += stageMetaLine(out, stagePieces({ ...v, techSize: null }), x, cy, HERO_W, t)
    }
    cy += putSynopsis(v.hideDescription ? '' : v.overviewText, x, cy, HERO_W, 3)
    return Math.max(y + ch, cy) + 24
  }

  // Up to three reviews side by side under the Details tab's facts: who wrote it, the rating and
  // date, and two lines of it. Returns where the page goes on.
  const putReviews = (out, reviews, x, y, W, ink) => {
    txt(out, 'reviewsTitle', x, y, $L('Reviews'), ROW_TITLE, 'bold', theme().onSurface, { lh: ROW_LH })
    const top = y + ROW_LH + 15
    const cw = (W - 40) / 3
    const h = 16 + 28 + 26 + 6 + 2 * 27.3 + 16
    reviews.forEach((r, i) => {
      const cx = x + i * (cw + 20)
      out.rects.push({ k: `rv${i}bg`, x: cx, y: top, w: cw, h, r: 16, color: wa(theme().onSurface, 0.06) })
      txt(out, `rv${i}a`, cx + 16, top + 16, r.author || '', 21, 'bold', ink(1), { lh: 28, maxw: cw - 32, maxlines: 1 })
      txt(out, `rv${i}m`, cx + 16, top + 44, reviewMeta(r), 18, 'regular', ink(0.5), { lh: 26, maxw: cw - 32, maxlines: 1 })
      txt(out, `rv${i}c`, cx + 16, top + 76, reviewPreview(r.content || '').replace(/\s+/g, ' '), 19.5, 'regular', ink(0.72), { lh: 27.3, maxw: cw - 32, maxlines: 2 })
    })
    return top + h + 30
  }

  // The Details tab's facts in two columns. A library title that Seerr knows gets Seerr's facts too.
  const detailGroups = (v) => {
    const it = v.item
    const seerrOnly = isSeerrOnlyItem(it)
    const own = frostInfo(it, { showsSection: v.showsSection, mediaSource: v.mediaSource, runtimeTicks: v.runtimeTicks, seerr: seerrOnly ? v.seerr : null })
    const sr = v.seerr || {}
    return seerrOnly || !sr.pieces ? own : own.concat(frostSeerrGroups(sr, { facts: $L('About'), genres: false }))
  }

  const layout = () =>
    untrack(() => {
      const v = m.v
      if (!v) return
      const it = v.item
      const s = v.settings
      const t = v.tokens || {}
      const ink = (a) => (t.ob ? t.ob(a) : wa('#ffffff', a))
      const L = marqueeLeft(sideNavRoom(s))
      const W = 1920 - L - PAD_RIGHT
      const top = marqueeTop(navOnLeft())
      const type = it.Type
      const lists = v.lists
      const seerrOnly = isSeerrOnlyItem(it)

      // The tabs are the fixed ones that have something to show, then a show's seasons.
      // A season folder's own extras sit on its tab under its episodes, and the show's everywhere else.
      const seasonOwn = lists.seasonExtras || []
      // Only a title Seerr alone knows gets Seerr's collection.
      const rows = rowStops(v)
        .concat(seerrOnly ? seerrCollectionStop(v) || [] : [])
        .filter((r) => !r.panel)
        .map((r) => (r.id === 'stage-extras' && seasonOwn.length ? { ...r, entries: r.entries.filter((e) => seasonOwn.indexOf(e.raw) < 0), seasonEntries: r.entries } : r))
      const byId = (id) => rows.find((r) => r.id === id && r.entries.length) || null
      const similarRows = rows.filter((r) => SIMILAR_IDS.test(r.id)).map((r) => (r.id === SEERR_COLLECTION_ID ? { ...r, ...POSTER } : r))
      const crew = crewRow(v)
      const facts = detailGroups(v)
      // A person's titles come from the library by kind, plus the Seerr ones the library lacks.
      const mv = v.showsSection('musicVideos')
      const film = v.filmography || { movies: [], series: [], guestAppearances: [], musicVideos: [] }
      const credits = type === 'Person' ? v.seerrCredits || NO_CREDITS : NO_CREDITS
      const seerrCast = seerrPersonCards(credits.cast, false, s)
      const seerrMovies = marqueeSeerrCredits(seerrCast, 'movie')
      const seerrShows = marqueeSeerrCredits(seerrCast, 'tv')
      const seerrCrew = seerrPersonCards(credits.crew, true, s)
      const bio = type === 'Person' ? v.overviewText.replace(/\s+/g, ' ').trim() : ''
      const reviews = type !== 'Person' && v.showsSection('reviews') ? (lists.reviews || []).slice(0, 3) : []
      const parts = {
        extras: [{ on: v.showsSection('extras'), has: Boolean(byId('stage-extras')) }],
        similar: [{ on: true, has: similarRows.length > 0 }],
        people: [{ on: v.showsSection('cast') || v.showsSection('crew'), has: Boolean(byId('stage-cast') || crew) }],
        details: [{ on: true, has: type === 'Person' ? Boolean(bio) : facts.length > 0 || reviews.length > 0 }],
        artist: [{ on: true, has: m.artistAlbums.length > 0 || Boolean(m.artist) }],
        movies: [{ on: true, has: film.movies.length > 0 }, { on: v.showsSection('seerrPersonAppearances'), has: seerrMovies.length > 0 }],
        shows: [
          { on: true, has: film.series.length > 0 },
          { on: v.showsSection('guestAppearances'), has: film.guestAppearances.length > 0 },
          { on: v.showsSection('seerrPersonAppearances'), has: seerrShows.length > 0 },
        ],
        crew: [{ on: v.showsSection('seerrPersonCrew'), has: seerrCrew.length > 0 }],
        musicVideos: [{ on: mv, has: film.musicVideos.length > 0 }],
      }
      const fixed = marqueeVisibleTabs(marqueeTabsFor(type, seerrOnly), parts, m.seen)
      const seasons = type === 'Series' && !seerrOnly ? marqueeSeasonTabs(lists.seasons) : []
      const tabList = fixed
        .map((id) => ({ id, label: marqueeTabLabel(id, type) }))
        .concat(seasons.map((ss) => ({ id: `season:${ss.Id}`, label: ss.Name || $L('Season {number}').replace('{number}', ss.IndexNumber) })))
      const seasonsIn = !isSeason(m.tab) || lists.seasons.length > 0
      if (seasonsIn && !tabList.some((x) => x.id === m.tab)) m.tab = 'main'
      const season = isSeason(m.tab) ? seasons.find((ss) => `season:${ss.Id}` === m.tab) || null : null
      const compact = fixed.indexOf(m.tab) > 0

      // The title and the strip are for the episode picked on a season's tab, the season picked on
      // a show's first tab, or else the page's own item.
      const eps = season ? marqueeSeasonEpisodes(lists.seriesEpisodes, season) : []
      const pickCard = season ? eps.find((e) => e.Id === m.pickedId) || marqueeDefaultPick(eps) : null
      if (pickCard) m.pickedId = pickCard.Id
      const posterCard = !season && m.tab === 'main' && m.posterId ? seasons.find((ss) => ss.Id === m.posterId) || null : null
      const target = pickCard || posterCard
      const pv = target ? p.pickView(target) : null
      const ready = pv && !pv.failed ? pv : null
      const shown = ready ? ready.item : target || it
      m.ready = ready

      const out = emptyList()
      let y = top + TAB_H + 24
      const owned = type === 'BoxSet' ? collectionQueue(lists.collectionMembers) : []
      const nextFilm = owned.length ? collectionPlayTarget(orderItemsByIds(owned, (p.collection() && p.collection().index) || [])) : null
      const playlist = v.playlistTracks || []
      const note = marqueeKickerNote(type, {
        films: owned.length, albums: lists.artistAlbums.length, items: playlist.length,
        titles: type === 'Person' ? marqueePersonTitleCount(lists.similar, film.guestAppearances, mv) : 0,
      })
      // A person with no titles here has no kicker at all.
      const kicker = [marqueeKicker(shown), note].filter(Boolean).join(' · ')
      if (kicker) {
        txt(out, 'kicker', L, y, kicker.toUpperCase(), 16.5, 'bold', ink(0.5), { lh: 22, ls: 3 })
        y += 22 + 9
      }
      const cover = marqueeHasCover(type) && !compact
      // The Series tab's pills sit after its seasons row title rather than in the facts.
      const showPills = type === 'Series' && m.tab === 'main' && !seerrOnly && seasons.length > 0 ? pillsOf(stagePieces({ ...v, techSize: null })) : []

      if (cover) y = coverHero(out, v, L, y, ink, t)
      else {
        // The page's logo or name goes first, then a line naming what's shown under it.
        const logo = v.showsSection('logo') ? v.logoAt(700) : null
        const name = (type === 'Season' || type === 'Episode') && it.SeriesName ? it.SeriesName : it.Name || ''
        const origTitle = eligibleOriginalTitle(it)
        // A name drawn in place of a logo is about a third of the logo box's height.
        const markW = compact ? 240 : 330
        const markH = compact ? 66 : 81
        if (logo && logo.w) {
          const k = Math.min(1, markW / logo.w, markH / logo.h)
          out.imgs.push({ k: 'logo', x: L, y, w: logo.w * k, h: logo.h * k, src: logo.url, fit: 'contain' })
          y += logo.h * k
        } else if (!logo) {
          const size = compact ? 24 : 29
          const lines = wrapLines(formatInlineTitle(name, origTitle, s.detailOriginalTitleMode), size, 'bold', HERO_W, compact ? 1 : 2)
          lines.forEach((ln, i) => txt(out, `title${i}`, L, y + i * size * 1.15, ln, size, 'bold', ink(1), { lh: size * 1.15 }))
          y += lines.length * size * 1.15
        }
        if (!compact) {
          let line = ''
          if (shown.Type === 'Episode') line = [seasonEpisodeCode(shown), shown.Name].filter(Boolean).join(' · ')
          else if (shown.Type === 'Season' || (type === 'BoxSet' && logo && logo.w)) line = shown.Name || ''
          if (line) {
            y += 15
            txt(out, 'line', L, y, line, 27, 'bold', ink(1), { lh: 34, maxw: HERO_W, maxlines: 1 })
            y += 34
          } else if (v.tagline && !target) {
            y += 15
            const face = fontFor(v.tagline, 'regular')
            const font = /^roboto/.test(face) ? 'roboto-web' : face
            out.texts.push({ k: 'tag', x: L, y: y + cssShift(24), text: `[i]${v.tagline.replace(/\[/g, '(')}[/i]`, rich: true, size: 24, font, color: ink(0.82), lh: 32, maxw: HERO_W, maxlines: 1 })
            y += 32
          }
          const origSub = !target && detailOriginalTitleSubtitle(name, origTitle, s.detailOriginalTitleMode, Boolean(logo && logo.w))
          if (origSub) {
            y += 6
            txt(out, 'orig', L, y, origSub, 21, 'medium', ink(0.72), { lh: 27, maxw: HERO_W, maxlines: 1 })
            y += 27
          }

          // The facts and ratings follow an episode that's shown, while a picked season keeps the show's.
          const ownFacts = target && shown.Type !== 'Season'
          const factsOf = ownFacts
            ? {
                item: shown, settings: s, runtime: ready ? ready.runtime : '', endsAt: ready ? ready.endsAt : '', upcoming: '', seerr: idleSeerr(), techSize: null,
                lists: { seasons: [], episodes: [], episodeRatings: {} },
              }
            : { ...v, techSize: null }
          const pieces = stagePieces(factsOf)
          y += 9
          y += stageMetaLine(out, showPills.length ? pieces.filter((pc) => !isPill(pc)) : pieces, L, y, HERO_W, t)
          const ratingsH = stageRatings(out, ownFacts ? { settings: s, ratings: ratingEntries(ratingValues(shown, s, [])) } : v, L, y + 9, HERO_W, t)
          if (ratingsH) y += 9 + ratingsH

          const text = target
            ? hidesMediaDescription(shown, s) ? '' : cleanOverview(shown.Overview || '').replace(/\s+/g, ' ').trim()
            : !v.hideDescription ? v.overviewText : ''
          y += putSynopsis(text, L, y, HERO_W, season ? 2 : 3)
          y += 24
        } else {
          setOv(NO_OV)
          y += 21
        }
      }
      // A show's strip only ever moves down as picks change, so the rows under it hold still.
      if (type === 'Series' && !compact) {
        y = Math.max(y, m.steady)
        m.steady = y
      }

      // The strip follows a pick once it's loaded. Until then it keeps the last one, dimmed.
      const input = ready ? ready.actionInput : target ? null : v.actionInput
      let row = m.lastRow || { buttons: [], behind: [] }
      if (input) {
        row = actionRow(input, { buttonCap: MARQUEE_BUTTON_CAP, overflowAsMenu: true })
        m.lastRow = row
      }
      const waiting = !input
      m.stripTarget = ready ? ready.item : null
      if (!waiting) p.setBehind(row.behind)
      const played = Boolean(shown.UserData && shown.UserData.Played)
      const buttons = row.buttons.map((b, i) => (i === 0 && b.id === 'play' && played && shown.Type === 'Episode' ? { ...b, label: $L('Replay') } : b))
      const ticket = Boolean(buttons[0] && (buttons[0].primary || (seerrOnly && String(buttons[0].id).indexOf('seerr') === 0)))
      let stub = null
      if (seerrOnly) stub = marqueeSeerrStub(v.seerr) || v.runtime || null
      else if (type === 'BoxSet') stub = marqueeFilmStub(owned, nextFilm)
      else if (type === 'MusicAlbum' || type === 'MusicArtist' || type === 'Playlist') stub = marqueeMusicStub(it, { tracks: type === 'Playlist' ? playlist : lists.albumTracks, albums: lists.artistAlbums })
      else if (shown.Type === 'Series') stub = marqueeStub(shown, { next: lists.nextUp[0] })
      else if (shown.Type === 'Season') stub = marqueeStub(shown, { next: marqueeDefaultPick(shown.Id === it.Id ? lists.episodes : marqueeSeasonEpisodes(lists.seriesEpisodes, shown)) })
      else stub = marqueeStub(shown, { runtime: ready ? ready.runtime : target ? '' : v.runtime })
      const stripY = y
      setStrip({ buttons, ticket, stub: ticket ? stub || '' : '', waiting, x: L, y: stripY })
      const stripW = stripLayout(buttons, { ticket, stub: ticket ? stub : null }).w

      // The line beside the strip shows the tracks and file of what's shown, or the status of a
      // title that's only in Seerr.
      let media = []
      if (seerrOnly) {
        const sr = v.seerr || {}
        const status = frostSeerrStatus(sr.details && sr.details.mediaInfo && sr.details.mediaInfo.status, {}).label
        media = marqueeSeerrStatusParts(sr, { pills: (sr.statusPills || []).length > 0, status, date: (d) => localeDate(d, { month: 'short', day: 'numeric' }) }).map((text) => ({ text }))
      } else if (type === 'Playlist') media = marqueePlaylistKinds(playlist).map((text) => ({ text }))
      else if (type !== 'BoxSet' && !(target && !ready)) {
        media = mediaPieces(ready ? ready.mediaSource : target ? null : v.mediaSource, ready ? ready.tracks : v.tracks, v.showsSection)
      }
      const pieceW = (pc) => (pc.icon ? 21 + 9 : 0) + textWidth(pc.text, 16.5, 'bold')
      const mediaW = media.reduce((sum, pc, i) => sum + (i ? 30 : 0) + pieceW(pc), 0)
      const beside = L + stripW + 30 + mediaW <= L + W
      let mx = beside ? L + stripW + 30 : L
      const my = beside ? stripY + (STRIP_H - 22) / 2 : stripY + STRIP_H + 15
      media.forEach((pc, i) => {
        if (i) {
          txt(out, `md${i}`, mx + 9, my, '·', 16.5, 'bold', ink(0.5), { lh: 22 })
          mx += 30
        }
        if (pc.icon) {
          out.imgs.push({ k: `mi${i}`, x: mx, y: my, w: 21, h: 21, src: pc.icon, color: ink(0.72) })
          mx += 30
        }
        txt(out, `mt${i}`, mx, my, pc.text, 16.5, 'bold', ink(0.72), { lh: 22, maxlines: 1 })
        mx += textWidth(pc.text, 16.5, 'bold')
      })
      let bottom = stripY + STRIP_H + (media.length && !beside ? 15 + 22 : 0)
      if (compact) {
        bottom += 24
        out.rects.push({ k: 'rule', x: L, y: bottom, w: W, h: 1.5, color: ink(0.12) })
      }

      // Rows built by Stage take the size of their kind, square for music and audiobooks.
      const squares = type === 'MusicArtist' || type === 'MusicAlbum' || type === 'AudioBook'
      const shapes = { poster: squares ? SQUARE : POSTER, extra: WIDE, person: PEOPLE }
      const sections = []
      const add = (cfg) => {
        if (cfg && cfg.entries && cfg.entries.length) sections.push(cfg.small ? cfg : { ...cfg, ...shapes[cfg.kind || 'poster'] })
      }
      // A first tab with nothing of its own borrows the title's collection, then similar titles, then
      // its extras.
      const fallback = () => {
        const col = rows.find((r) => /^stage-collection-\d+$/.test(r.id))
        const films = col ? { ...col, entries: col.entries.filter((e) => !e.raw || e.raw.Id !== it.Id) } : null
        return [films, byId('stage-similar'), byId('stage-extras')].find((r) => r && r.entries.length) || null
      }
      let groupList = []
      let groupTitle = ''
      let status = null
      let listing = null
      let bioText = ''
      if (season) {
        if (eps.length) add({ id: `${EPISODES_PREFIX}${season.Id}`, title: `${season.Name || ''} · ${episodeCount(eps.length)}`, kind: 'extra', ...WIDE, sort: m.openGen, start: Math.max(0, eps.indexOf(pickCard)), entries: eps.map(episodeEntry(v, pickCard && pickCard.Id)) })
        else status = lists.seriesEpisodesFailed ? 'failed' : lists.seriesEpisodes.length ? 'empty' : 'loading'
        // A season's tab lists the season folder's own extras under its episodes. A season just picked
        // has none until they're read.
        p.pickSeason(season.IndexNumber)
        const own = season.SpecialFeatureCount > 0 ? lists.seasonExtras || [] : []
        const extras = own.length ? rows.find((r) => r.id === 'stage-extras') : null
        if (extras && extras.seasonEntries) add({ ...extras, entries: extras.seasonEntries.filter((e) => own.indexOf(e.raw) >= 0) })
        if (ready) {
          groupTitle = $L('Episode details')
          groupList = frostInfo(ready.item, { showsSection: v.showsSection, mediaSource: ready.mediaSource, runtimeTicks: ready.runtimeTicks, seerr: null }).filter((g) => g.title)
        }
      } else if (m.tab === 'main') {
        if (seerrOnly) {
          add(seerrSeasonsStop(v))
          add(byId('stage-cast'))
        } else if (type === 'BoxSet') add(collectionRow(v, nextFilm))
        else if (type === 'Series') {
          add(seasonsRow(v, seasons, posterCard && posterCard.Id))
          add(byId('stage-cast'))
          add(crew)
          add(byId('stage-extras'))
          similarRows.forEach(add)
          groupTitle = $L('Details')
          groupList = facts
        } else if (type === 'Person') add(titlesRow(v, 'marquee-films', $L('Filmography'), sortFilmography(marqueePersonTitles(lists.similar, mv), s.personPageSortOption), POSTER, roleLine))
        else if (type === 'MusicArtist') add(titlesRow(v, 'marquee-albums', $L('Albums'), byYear(lists.artistAlbums), SQUARE, yearLine))
        else if (type === 'MusicAlbum') listing = { title: $L('Tracks'), cells: trackCells(it, lists.albumTracks, W, 2) }
        else if (type === 'Playlist') listing = { title: $L('Items'), cells: playlistCells(v, playlist, W) }
        else if (type === 'Book' || type === 'AudioBook') {
          add(seriesBooksRow(v))
          if (type === 'AudioBook') add(byId(CHAPTERS_ID))
          if (!sections.length) add(fallback())
        } else {
          add(byId(CHAPTERS_ID))
          if (type === 'Season') add({ id: 'marquee-season-eps', title: $L('Episodes'), kind: 'extra', ...WIDE, entries: lists.episodes.map(episodeEntry(v, null)) })
          add(byId('stage-cast'))
          add(crew)
          // A season or an episode has no Extras tab, so its extras sit here.
          if (type === 'Season' || type === 'Episode') add(byId('stage-extras'))
          if (!sections.length) add(fallback())
        }
      } else if (m.tab === 'extras') add(byId('stage-extras'))
      else if (m.tab === 'similar') similarRows.forEach(add)
      else if (m.tab === 'people') {
        add(byId('stage-cast'))
        add(crew)
      } else if (m.tab === 'artist') add(artistRow(v))
      else if (m.tab === 'movies') {
        add(titlesRow(v, 'marquee-movies', $L('Movies'), film.movies, POSTER, roleLine))
        if (v.showsSection('seerrPersonAppearances')) add(titlesRow(v, 'marquee-seerr-movies', $L('Appearances (Seerr)'), seerrMovies, POSTER, roleLine))
      } else if (m.tab === 'shows') {
        add(titlesRow(v, 'marquee-shows', $L('Series'), film.series, POSTER, roleLine))
        add(titlesRow(v, 'marquee-guest', $L('Guest Appearances'), film.guestAppearances, POSTER, roleLine))
        if (v.showsSection('seerrPersonAppearances')) add(titlesRow(v, 'marquee-seerr-shows', $L('Appearances (Seerr)'), seerrShows, POSTER, roleLine))
      } else if (m.tab === 'crew') {
        if (v.showsSection('seerrPersonCrew')) add(titlesRow(v, 'marquee-seerr-crew', $L('Crew Contributions (Seerr)'), seerrCrew, POSTER, roleLine))
      } else if (m.tab === 'musicVideos') add(titlesRow(v, 'marquee-music-videos', $L('Music Videos'), film.musicVideos, POSTER, roleLine))
      else if (m.tab === 'details') {
        if (type === 'Person') bioText = bio
        else {
          groupTitle = $L('Details')
          groupList = facts
        }
      }

      const pos = {}
      const ovNow = ov()
      const stops = ['tabs'].concat(ovNow.show && ovNow.box && ovNow.box.canToggle ? [OVERVIEW_ID] : [], ['strip'])
      const railRefs = {}
      const placed = []
      const ts = { size: ROW_TITLE, lh: ROW_LH, ls: 0, color: theme().onSurface, bold: true }
      pool.begin()
      bottom += 36
      if (status === 'loading' || status === 'empty') {
        txt(out, 'status', L, bottom, status === 'loading' ? $L('Loading...') : $L('No episodes found'), 21, 'medium', ink(0.62), { lh: 29 })
        bottom += 29 + 36
      }
      if (status === 'failed') {
        setRetry({ x: L, y: bottom, show: true })
        txt(out, 'status', L + 180 + 24, bottom + (54 - 29) / 2, $L('Could not load this. Check your connection and try again.'), 21, 'medium', ink(0.62), { lh: 29, maxw: W - 204, maxlines: 1 })
        pos[RETRY_ID] = { y: bottom, h: 54 }
        stops.push(RETRY_ID)
        bottom += 54 + 36
      } else setRetry(NONE)
      let sortAt = NO_SORT
      sections.forEach((cfg) => {
        const at = pool.slot(cfg.id)
        if (!pool.has(refs.rails, at)) return
        // The sort control ends the collection row's title line, and is taller than it.
        if (cfg.id === COLLECTION_ID && v.showsSection('playlistOrder')) {
          const label = sortLabel(lists.collectionSort)
          const w = 18 + Math.ceil(textWidth(label, SORT_FONT, 'bold', themeSpacing())) + 4 + 18
          const over = (SORT_H - ROW_LH) / 2
          sortAt = { show: true, x: L + W - w, y: bottom - over, w, label, font: fontFor(label, 'bold') }
          cfg.titleGap += over
          pos[SORT_ID] = { y: bottom - over, h: SORT_H }
          stops.push(SORT_ID)
        }
        const h = refs.rails[at].draw({ ...cfg, ts, w: W, bleedRight: PAD_RIGHT })
        placed[at] = { x: L, y: bottom, show: true }
        railRefs[cfg.id] = { slot: at, cfg }
        pos[cfg.id] = { y: bottom, h }
        stops.push(cfg.id)
        bottom += h + ROW_GAP
      })
      pool.clear(refs.rails)
      setSort(sortAt)
      if (showPills.length && pos[SEASONS_ID]) {
        const title = railRefs[SEASONS_ID].cfg.title
        const py = pos[SEASONS_ID].y + (ROW_LH - statusPillH()) / 2
        drawStatusPills(out, 'sp', L + textWidth(title, ROW_TITLE, 'bold') + 18, py, showPills)
      }
      if (listing && listing.cells.length) {
        txt(out, 'cellsTitle', L, bottom, listing.title, ROW_TITLE, 'bold', theme().onSurface, { lh: ROW_LH })
        const cy = bottom + ROW_LH + 15
        const h = listing.cells.reduce((most, c) => Math.max(most, c.y + c.h), 0)
        setCells({ cells: listing.cells, x: L, y: cy, show: true })
        m.cellsY = cy
        pos[TRACKS_ID] = { y: bottom, h: ROW_LH + 15 + h }
        stops.push(TRACKS_ID)
        bottom += ROW_LH + 15 + h + 30
      } else setCells(NO_CELLS)
      const groupsTop = bottom
      if (groupList.length) {
        txt(out, 'groupsTitle', L, bottom, groupTitle, ROW_TITLE, 'bold', theme().onSurface, { lh: ROW_LH })
        const laid = groupsTab(groupList, W + 168, frostColors(theme()))
        const card = wa(theme().onSurface, 0.06)
        const list = laid.list
        list.rects = laid.cards.map((c) => ({ k: `${c.k}bg`, x: c.x, y: c.y - 12, w: c.w, h: c.h + 24, r: 24, color: card })).concat(list.rects)
        const gh = laid.cards.reduce((h, c) => Math.max(h, c.y + c.h + 12 - 168), 0)
        setGroups({ list: finishList(list), x: L - 84, y: bottom + ROW_LH + 15 - 168 + 12 })
        bottom += ROW_LH + 15 + gh + 12
      } else setGroups({ list: emptyList(), x: 0, y: 0 })
      if (m.tab === 'details' && reviews.length) bottom = putReviews(out, reviews, L, bottom, W, ink)
      // The facts and the reviews page as one block.
      if (bottom > groupsTop) {
        pos[GROUPS_ID] = { y: groupsTop, h: bottom - groupsTop }
        stops.push(GROUPS_ID)
      }
      // A person's Details tab shows the whole biography, and Down pages through it.
      if (bioText) {
        txt(out, 'bioTitle', L, bottom, $L('Biography'), ROW_TITLE, 'bold', theme().onSurface, { lh: ROW_LH })
        const bioW = Math.min(1140, W)
        // shortcut: past 60 lines the biography is cut off, page it if bios that long turn up.
        const n = wrapLines(bioText, 19.5, 'regular', bioW, 60).length
        txt(out, 'bio', L, bottom + ROW_LH + 15, bioText, 19.5, 'regular', ink(0.82), { lh: 29.25, maxw: bioW, maxlines: 60 })
        pos[BIO_ID] = { y: bottom, h: ROW_LH + 15 + n * 29.25 }
        stops.push(BIO_ID)
        bottom += ROW_LH + 15 + n * 29.25 + 30
      }
      setSlots(placed)
      m.rails = railRefs
      m.pos = pos
      m.stops = stops
      m.contentH = bottom + 72
      setTabs({
        list: tabList, selected: m.tab, x: L, y: top, w: W,
        loading: Boolean(season) && !lists.seriesEpisodes.length && !lists.seriesEpisodesFailed,
      })
      setHero(finishList(out))

      const z = zone()
      if (m.focusEpisodes && season && eps.length) {
        m.focusEpisodes = false
        if (hasFocus()) focusStop(`${EPISODES_PREFIX}${season.Id}`)
        else setZone(`${EPISODES_PREFIX}${season.Id}`)
      } else if (z !== 'tabs' && z !== 'strip' && stops.indexOf(z) < 0) {
        if (hasFocus()) focusStop('strip')
        else setZone('strip')
      } else if (z === 'strip' && !buttons.length && v.seerrDone) {
        // A strip Seerr has left empty, like a person only Seerr knows, hands focus to the tabs
        if (hasFocus()) focusStop('tabs')
        else setZone('tabs')
      }
    })

  const hasFocus = () => isInside(activeElement(), root)
  const { focusZone, setScroll, onOverviewToggle, onBack, onPointerFocus } = createStopFocus({
    m, refs, p, parts: PARTS, root: () => root, zone: [zone, setZone], scroll: [scroll, setScrollTo], toolbar, expanded: [overviewExpanded, setOverviewExpanded], layout,
  })
  const activeBox = (id) => {
    const at = m.pos[id] || { y: 0, h: 0 }
    if (id === GROUPS_ID || id === BIO_ID) return { y: at.y, h: Math.min(at.h, 600) }
    if (id === TRACKS_ID) {
      const c = refs.cells && refs.cells.current()
      return c ? { y: m.cellsY + c.y, h: c.h } : at
    }
    return railCardBox(at, m.rails[id] && refs.rails[m.rails[id].slot])
  }
  // Scrolls only when `box` is off screen, then puts it about a third of the way down. The tab bar
  // is either all there or scrolled away, never cut.
  const reveal = (box) => {
    const s = scroll()
    if (box.y - s >= 0 && box.y + box.h - s <= VIEW_H) return
    let next = box.y - 0.35 * (VIEW_H - box.h)
    const tabsEnd = marqueeTop(navOnLeft()) + TAB_H
    if (next < tabsEnd) next = box.y + box.h <= VIEW_H ? 0 : tabsEnd
    setScroll(next)
  }
  // Focusing a header stop scrolls back to the top of the page.
  const focusStop = (id) => {
    if (id === OVERVIEW_ID && !(ov().show && ov().box && ov().box.canToggle)) return false
    if (id !== 'tabs' && id !== 'strip' && id !== OVERVIEW_ID && !m.pos[id]) return false
    if (id === 'strip' && !untrack(strip).buttons.length && m.v && m.v.seerrDone) return false
    if (id === TRACKS_ID && m.cellsFresh && refs.cells) {
      m.cellsFresh = false
      refs.cells.setCur(refs.cells.entry())
    }
    focusZone(id)
    if (id === 'tabs' || id === 'strip' || id === OVERVIEW_ID) {
      setScroll(0)
      return true
    }
    reveal(activeBox(id))
    return true
  }
  const move = (dir) => {
    const stops = m.stops
    let i = stops.indexOf(zone())
    if (dir === 'down' && (zone() === GROUPS_ID || zone() === BIO_ID)) return setScroll(scroll() + 300)
    while (true) {
      i += dir === 'down' ? 1 : -1
      if (i < 0) {
        if (!navOnLeft()) {
          setScroll(0)
          focusNav()
        }
        return
      }
      if (i >= stops.length) return
      // The sort control sits on its row's title line, so only Up from the row stops on it.
      if (dir === 'down' && stops[i] === SORT_ID) continue
      if (focusStop(stops[i])) return
    }
  }

  const selectTab = (id) => {
    if (id === m.tab) return
    m.tab = id
    m.posterId = null
    m.pickedId = null
    m.steady = 0
    clearTimeout(settle)
    setOverviewExpanded(false)
    setScroll(0)
    layout()
    // A season's tab hands focus to its episodes once they're in.
    if (isSeason(id)) {
      const row = `${EPISODES_PREFIX}${id.slice(7)}`
      if (m.pos[row]) focusStop(row)
      else m.focusEpisodes = true
    }
  }
  const onStripAction = (id) => p.runAction(id, m.stripTarget)
  const stageRails = railHandlers(p, () => m.rails)
  const onRailSelect = (id, raw) => {
    if (id === SEASONS_ID) {
      if (m.posterId === raw.Id) return selectTab(`season:${raw.Id}`)
      clearTimeout(settle)
      m.posterId = raw.Id
      return layout()
    }
    if (id.indexOf(EPISODES_PREFIX) === 0) {
      clearTimeout(settle)
      const ready = m.ready
      // Selecting the episode on show plays it. Any other episode gets picked right away.
      if (m.pickedId === raw.Id && ready && ready.item.Id === raw.Id) {
        const ud = ready.item.UserData || {}
        return p.runAction(ud.PlaybackPositionTicks > 0 ? 'resume' : 'play', ready.item)
      }
      m.pickedId = raw.Id
      p.pickView(raw, true)
      return layout()
    }
    if (id === 'marquee-crew') return p.onCellSelect({ kind: 'person', item: raw })
    if (id === 'marquee-season-eps') return p.onCellSelect({ kind: 'episode', item: raw })
    return stageRails.onRailSelect(id, raw)
  }
  const onRailLong = (id, raw) => {
    const rail = m.rails[id]
    const picks = id === SEASONS_ID || id.indexOf(EPISODES_PREFIX) === 0 || id === 'marquee-season-eps'
    if (!rail || !raw || raw._seerr || !(picks || rail.cfg.menu)) return onRailSelect(id, raw)
    p.onCellLong({ item: raw, kind: 'card' })
  }
  // A card that keeps focus for a moment becomes the pick, so the title doesn't flicker past each one.
  const onRailFocus = (id, box, i) => {
    const rail = m.rails[id]
    const entry = rail && rail.cfg.entries[i]
    const pickable = id === SEASONS_ID || id.indexOf(EPISODES_PREFIX) === 0
    clearTimeout(settle)
    if (!entry || !pickable) return
    const raw = entry.raw
    settle = setTimeout(() => {
      if (id === SEASONS_ID) {
        if (m.posterId === raw.Id) return
        m.posterId = raw.Id
      } else {
        if (m.pickedId === raw.Id) return
        m.pickedId = raw.Id
      }
      layout()
    }, SETTLE_MS)
  }
  const onRailEdge = (id, dir) => {
    if (dir === 'up' || dir === 'down') {
      move(dir)
      return true
    }
    return false
  }
  const onRailNearEnd = stageRails.onRailNearEnd
  const onRetry = () => {
    p.loadSeriesEpisodes()
    m.focusEpisodes = true
  }

  onCleanup(() => clearTimeout(settle))

  const tk = () => props.tokens || {}
  const view = (
    <view
      ref={(n) => (root = n)}
      onPointerFocus={onPointerFocus}
      width={1920}
      height={1080}
      alpha={painted() ? 1 : 0}
      onFocusChanged={(has) => has && toolbar.follow(scroll())}
      onUp={() => {
        move('up')
        return true
      }}
      onDown={() => {
        move('down')
        return true
      }}
      onLeft={() => {
        if ((zone() === OVERVIEW_ID || zone() === GROUPS_ID || zone() === BIO_ID || zone() === RETRY_ID || zone() === SORT_ID) && navOnLeft()) focusNav()
        return true
      }}
      onRight={() => true}
      onEnter={() => {
        if (zone() === RETRY_ID) onRetry()
        return true
      }}
      onBack={onBack}
    >
      <Scenery color={theme().page} />
      <Scenery alpha={backdrop() ? 1 : 0} src={backdrop()} textureOptions={{ resizeMode: { type: 'cover' } }} />
      <Scenery alpha={backdrop() ? dim() : 0} color="#000000ff" />
      <Scrim src={scrim()} />
      <view transition={SCROLL} y={-scroll()} alpha={props.held ? 0 : 1} width={1920} height={PAGE_H}>
        <Draw list={hero()} w={1920} h={PAGE_H} />
        <Draw list={groups().list} x={groups().x} y={groups().y} w={1920} h={PAGE_H} />
        <MarqueeTabs
          ref={(n) => (refs.tabs = n)}
          x={tabs().x}
          y={tabs().y}
          maxW={tabs().w}
          tabs={tabs().list}
          selected={tabs().selected}
          loading={tabs().loading}
          tokens={tokens()}
          onTabSelect={selectTab}
          onTabsEdge={(dir) => {
            if (dir === 'down') move('down')
            else if (dir === 'up' && !navOnLeft()) focusNav()
            else if (dir === 'left' && navOnLeft()) focusNav()
          }}
        />
        <Overview
          ref={(n) => (refs.overview = n)}
          x={ov().x}
          y={ov().y}
          alpha={ov().show ? 1 : 0}
          text={ov().text}
          font={ov().font}
          box={ov().box}
          maxLines={ov().lines}
          person={ov().person}
          expanded={overviewExpanded()}
          spacing={themeSpacing()}
          tokens={tokens()}
          onOverviewToggle={onOverviewToggle}
        />
        <MarqueeStrip
          ref={(n) => (refs.strip = n)}
          x={strip().x}
          y={strip().y}
          buttons={strip().buttons}
          ticket={strip().ticket}
          stub={strip().stub}
          waiting={strip().waiting}
          tokens={tokens()}
          onAction={onStripAction}
          onActionLong={(id) => p.onActionLong(id, m.stripTarget)}
          onStripEdge={(dir) => {
            if (dir === 'up' || dir === 'down') move(dir)
            else if (dir === 'left' && navOnLeft()) focusNav()
          }}
        />
        <view alpha={retry().show ? 1 : 0} x={retry().x} y={retry().y} width={180} height={54}>
          <view width={180} height={54} borderRadius={tk().isPixel ? 0 : 27} color={zone() === RETRY_ID ? theme().buttonFocused : wa(theme().onSurface, 0.12)} />
          <text
            y={(54 - 29) / 2 + cssShift(21)}
            maxWidth={180}
            contain="width"
            textAlign="center"
            fontFamily={uiFont('bold')}
            fontSize={21}
            lineHeight={29}
            letterSpacing={themeSpacing()}
            color={zone() === RETRY_ID ? theme().onButtonFocused : theme().onSurface}
          >
            {$L('Retry')}
          </text>
        </view>
        <view
          ref={(n) => (refs.sort = n)}
          alpha={sort().show ? 1 : 0}
          x={sort().x}
          y={sort().y}
          width={sort().w}
          height={SORT_H}
          borderRadius={tk().isPixel ? 0 : SORT_H / 2}
          color={wa(theme().onSurface, zone() === SORT_ID ? 0.18 : 0.08)}
          border={{ width: 2.25, color: hex(zone() === SORT_ID ? tk().focus || '#00a4dcff' : '#00000000') }}
          onPointerOver={pointerFocus}
          onEnter={() => {
            p.onCellSelect({ kind: 'sort' })
            return true
          }}
        >
          <text
            y={(SORT_H - 27) / 2 + cssShift(SORT_FONT)}
            maxWidth={sort().w}
            contain="width"
            textAlign="center"
            fontFamily={sort().font}
            fontSize={SORT_FONT}
            lineHeight={27}
            letterSpacing={themeSpacing()}
            color={wa(theme().onSurface, zone() === SORT_ID ? 1 : 0.72)}
          >
            {sort().label}
          </text>
        </view>
        <TabCells
          ref={(n) => (refs.cells = n)}
          x={cells().x}
          y={cells().y}
          alpha={cells().show ? 1 : 0}
          cells={cells().cells}
          viewTop={scroll() - cells().y}
          tokens={tokens()}
          onCellFocus={(c) => reveal({ y: m.cellsY + c.y, h: c.h })}
          onCellSelect={(c) => p.onCellSelect(c)}
          onCellLong={(c) => p.onCellLong(c)}
          onCellsEdge={(dir) => {
            if (dir === 'up') move('up')
            else if (dir === 'left' && navOnLeft()) focusNav()
          }}
        />
        <For each={pool.ids()}>
          {(i) => (
            <StageRail
              ref={(n) => (refs.rails[i] = n)}
              x={slotAt(i).x}
              y={slotAt(i).y}
              tokens={tokens()}
              onRailEdge={onRailEdge}
              onRailSelect={onRailSelect}
              onRailLong={onRailLong}
              onRailFocus={onRailFocus}
              onRailNearEnd={onRailNearEnd}
            />
          )}
        </For>
      </view>
    </view>
  )

  // Apply a pending next-episode handoff when a retained series page regains focus without a repaint.
  if (page) {
    createEffect(
      on(page.active, (active, was) => {
        if (active && was === false && m.v && applyOpenOn(m.v.item, m.v.routeServer, true)) layout()
      }),
    )
  }

  props.ref({
    paint,
    skeletonBoxes,
    setFocus: () => {
      if (m.v && applyOpenOn(m.v.item, m.v.routeServer, true)) layout()
      toolbar.follow(scroll())
      focusZone(zone())
    },
  })
  return view
}
