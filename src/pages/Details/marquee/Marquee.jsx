import { createEffect, createSignal, on, onCleanup, untrack } from 'solid-js'
import { activeElement } from '@solidtv/solid'
import $L from '../../../services/i18n.js'
import * as seerrApi from '../../../services/seerrApi.js'
import Draw from '../stage/Draw.jsx'
import { emptyList, finishList } from '../stage/Draw.js'
import StageRail from '../stage/Rail.jsx'
import Overview from '../../../ui/components/details/Overview.jsx'
import MarqueeTabs from './Tabs.jsx'
import MarqueeStrip from './Strip.jsx'
import TabCells from '../../../ui/components/details/TabCells.jsx'
import { textWidth, wrapLines } from '../../../ui/components/details/measure.js'
import { cssShift, fontFor, themeSpacing, uiFont } from '../../../ui/text.js'
import { navOnLeft, sideNavRoom, theme } from '../../../ui/theme.js'
import { focusNav } from '../../../app/focus.js'
import { isInside, usePage } from '../../../app/PageStack.jsx'
import { getStore } from '../../../state/store.js'
import { formatDuration, getImageUrl, getLogoUrl } from '../../../utils/helpers.js'
import { formatPlaybackDuration } from '../../../utils/playbackTimeLabels.js'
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
import { idleSeerr } from '../seerr.js'
import { stageMetaLine, stagePieces, stageRatings, txt } from '../stage/layout.js'
import { collectionStops, poster, rowStops, seerrSeasonsStop } from '../stage/stops.js'
import { layoutTab } from '../modern/tabs.js'
import { apiFor } from '../load.js'
import { loadSeerrPersonCredits, seerrPersonCards } from '../seerrPersonCredits.js'
import { drawStatusPills, statusPillH } from '../statusPill.js'
import { checkSeerr } from '../../../state/seerr.js'
import { withServer } from '../../../state/libraryRoutes.js'
import { withoutBlockedItems } from '../../../services/parentalControls.js'
import { sortFilmography } from '../../../utils/personCredits.js'
import { frostInfo, frostSeerrGroups, frostSeerrStatus } from '../frost/frostRules.js'
import { frostColors, groupsTab, wa } from '../frost/layout.js'
import {
  MARQUEE_BUTTON_CAP, marqueeAlbumArtist, marqueeByline, marqueeDefaultPick, marqueeEpisodeCode, marqueeEpisodeTitle, marqueeFilmStub,
  marqueeHasCover, marqueeKicker, marqueeKickerNote, marqueeMusicStub, marqueePersonLine, marqueePersonTitleCount, marqueePersonTitles,
  marqueePlaylistKinds, marqueeSeasonEpisodes, marqueeSeasonTabs, marqueeSeerrCredits, marqueeSeerrStatusParts, marqueeSeerrStub, marqueeStub,
  marqueeTabLabel, marqueeTabsFor, marqueeVisibleTabs, takeMarqueeOpenOn,
} from './marqueeRules.js'
import { PAD_RIGHT, STRIP_H, TAB_H, marqueeLeft, marqueeTop, mediaPieces, stripLayout } from './layout.js'

// The Marquee details style: a bar of tabs over the title, the picked one lit by bulbs, then the
// title, its facts and a strip with Play as a ticket. Each part of the page sits behind its own tab,
// and a show has a tab per season, where the episode picked takes over the title and the strip.
// Details hands it everything through paint(bag), focuses it with setFocus(), and reads a pick in
// full through pickView(card). marqueeRules.js says which types it draws.
const VIEW_H = 1080
const PAGE_H = 100000
const SLOTS = 8
const SLOT_IDS = Array.from({ length: SLOTS }, (_, i) => i)
const TOOLBAR_HIDES_AT = 24
const HERO_W = 840
const SETTLE_MS = 150
const SCROLL = { y: { duration: 300, easing: 'ease-out' } }
const OVERVIEW_ID = 'marquee-overview'
const GROUPS_ID = 'marquee-groups'
const RETRY_ID = 'marquee-retry'
const TRACKS_ID = 'marquee-tracks'
const BIO_ID = 'marquee-bio'
const SEASONS_ID = 'marquee-seasons'
const EPISODES_PREFIX = 'marquee-eps-'
// The TV card sizes at 1.5x, each with room above it for a focused card to grow into.
const room = (w, h) => ({ size: { w, h }, gap: Math.round(18 + w * 0.06), clearance: Math.round(h * 0.12 + 10), bleed: 30, titleGap: Math.round(h * 0.12 + 15), small: true })
const WIDE = room(252, 142)
const POSTER = room(150, 225)
const SQUARE = room(141, 141)
// A show's seasons are smaller than other posters, so the row fits under the hero.
const SEASON = room(135, 203)
const PEOPLE = { kind: 'person', size: { w: 102, h: 102 }, gap: 6, clearance: 10, bleed: 10, titleGap: 15, small: true }
const ROW_TITLE = 21
const ROW_LH = 29.4
// The synopsis uses Modern's 20px text and closes after three lines, or two on a season's tab.
const SYN = { size: 20, lh: 29 }
const NO_CELLS = { cells: [], x: 0, y: 0, show: false }
const NO_CREDITS = { cast: [], crew: [] }
const SIMILAR_IDS = /^(stage-collection-\d+|stage-similar|stage-seerr-recommendations|stage-seerr-similar)$/
const NONE = { x: 0, y: 0, show: false }
const NO_OV = { ...NONE, text: '', font: 'roboto', box: null }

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
  const store = getStore()
  const page = usePage()
  const p = props.page
  const [backdrop, setBackdrop] = createSignal('')
  const [dim, setDim] = createSignal(0.25)
  const [scrim, setScrim] = createSignal('')
  const [scroll, setScrollTo] = createSignal(0)
  const [zone, setZone] = createSignal('strip')
  const [logoProbe, setLogoProbe] = createSignal('')
  const [hero, setHero] = createSignal(emptyList())
  const [groups, setGroups] = createSignal({ list: emptyList(), x: 0, y: 0 })
  const [tabs, setTabs] = createSignal({ list: [], selected: 'main', loading: false, x: 0, y: 0, w: 1600 })
  const [strip, setStrip] = createSignal({ buttons: [], ticket: false, stub: '', waiting: false, x: 0, y: 0 })
  const [retry, setRetry] = createSignal(NONE)
  const [ov, setOv] = createSignal(NO_OV)
  const [overviewExpanded, setOverviewExpanded] = createSignal(false)
  const [slots, setSlots] = createSignal(SLOT_IDS.map(() => NONE))
  const [cells, setCells] = createSignal(NO_CELLS)
  const [zoom, setZoom] = createSignal(true)
  const [painted, setPainted] = createSignal(false)
  const tokens = () => props.tokens

  // State that paint() works out and only the key handlers read.
  const m = {
    id: null, v: null, tab: 'main', seen: new Set(), pickedId: null, posterId: null, steady: 0, lastRow: null, logos: {}, pos: {}, rails: {}, stops: [], contentH: VIEW_H,
    credits: null, creditsFor: null, artist: null, artistAlbums: [], artistFor: null, cellsY: 0,
  }
  const refs = { rails: [], cells: null }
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
        m.credits = null
        m.creditsFor = null
        m.artist = null
        m.artistAlbums = []
        m.artistFor = null
        if (refs.cells) refs.cells.resetCur()
        // A season or episode page sent here opens on its season with the episode picked.
        const openOn = it.Type === 'Series' ? takeMarqueeOpenOn(it.Id) : null
        if (openOn && openOn.seasonId) {
          m.tab = `season:${openOn.seasonId}`
          m.pickedId = openOn.episodeId || null
          m.focusEpisodes = true
        }
        setZone(openOn ? 'tabs' : 'strip')
        setScrollTo(0)
        setOverviewExpanded(false)
        if (refs.strip) refs.strip.selectFirst()
      }
      m.v = v
      if (it.Type === 'Person' && (v.showsSection('seerrPersonAppearances') || v.showsSection('seerrPersonCrew'))) loadCredits(it)
      if (it.Type === 'MusicAlbum') loadArtist(it)
      setPainted(true)
      setBackdrop(s.detailsBackdropEnabled !== false && v.backdropUrl ? v.backdropUrl : '')
      // Marquee shows its art sharp, and the blur setting deepens the shade over it instead.
      const blur = Number(s.backdropBlurDetail != null ? s.backdropBlurDetail : 20)
      setDim(Math.min(0.6, 0.25 + (blur / 25) * 0.35))
      setScrim(scrimSrc(MARQUEE_SCRIM(theme().pageRgb), 1))
      setZoom(s.cardFocusZoom !== false)
      layout()
    })

  // Loads a person's Seerr credits, the titles the library may lack. Seerr is an extra, so a failure
  // leaves the page as it is.
  const loadCredits = (it) => {
    const tmdb = it.ProviderIds && it.ProviderIds.Tmdb
    if (!tmdb || m.creditsFor === it.Id) return
    m.creditsFor = it.Id
    attempt(() => checkSeerr())
      .then((sr) => (sr && sr.available ? attempt(() => loadSeerrPersonCredits(tmdb)) : null))
      .then((credits) => {
        if (!credits || m.id !== it.Id) return
        m.credits = credits
        layout()
      })
  }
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

  const logoFor = (v) => {
    if (!v.logoUrl) return null
    const url = getLogoUrl(v.server, v.item, { maxWidth: 700, quality: 90 })
    if (!url) return null
    if (!m.logos[url]) m.logos = { [url]: { url, w: 0, h: 0, failed: false } }
    const logo = m.logos[url]
    if (logo.failed) return null
    if (!logo.w) setLogoProbe(url)
    return logo
  }
  const onLogo = (d) => {
    const logo = m.logos[untrack(logoProbe)]
    if (!logo || !d || !d.w) return
    logo.w = d.w
    logo.h = d.h
    if (m.v) layout()
  }
  const onLogoError = () => {
    const logo = m.logos[untrack(logoProbe)]
    if (!logo) return
    logo.failed = true
    if (m.v) layout()
  }

  // Each row builder returns the config StageRail.draw() takes.
  const crewRow = (v) =>
    (v.crew || []).length
      ? {
          id: 'marquee-crew', title: $L('Directors and writers'), ...PEOPLE,
          entries: v.crew.map((c, i) => ({ k: `${c.Id || c.Name}-${i}`, raw: c, title: c.Name || '', img: castPhotoUrl(c, v.server, 400) || '', subtitle: c.Role || c.Type || '' })),
        }
      : null
  const chaptersRow = (v) => {
    const it = v.item
    const chapters = v.showsSection('chapters') && !isSeerrOnlyItem(it) ? it.Chapters || [] : []
    if (chapters.length < 2) return null
    return {
      id: 'marquee-chapters', title: $L('Chapters'), kind: 'extra', ...WIDE,
      entries: chapters.map((ch, i) => ({
        k: `ch${i}`, raw: ch, title: `${i + 1} · ${ch.Name || ''}`, placeholder: ch.Name || '',
        subtitle: formatPlaybackDuration((ch.StartPositionTicks || 0) / 10000000),
        img: ch.ImageTag ? getImageUrl(v.server, it.Id, `Chapter/${i}`, { maxWidth: 400, tag: ch.ImageTag }) : '',
      })),
    }
  }
  const episodeEntry = (v, shownId) => (e) => {
    const ud = e.UserData || {}
    const pct = ud.PlayedPercentage || 0
    const left = e.RunTimeTicks > 0 && ud.PlaybackPositionTicks > 0 ? e.RunTimeTicks - ud.PlaybackPositionTicks : 0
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
  const seerrCollectionRow = (v) => {
    const sr = v.seerr || {}
    const col = sr.pieces && sr.pieces.collection && sr.details && sr.details.collection
    if (!col) return null
    return {
      id: 'marquee-seerr-collection', title: $L('Part of'), kind: 'poster', ...POSTER,
      entries: [{ k: `col${col.id}`, raw: { _seerrCollection: col }, title: col.name || '', placeholder: col.name || '', img: col.posterPath ? seerrApi.getImageUrl(col.posterPath, 'w342') : '' }],
    }
  }
  // Builds a row of library or Seerr titles, with `sub` writing each card's second line.
  const titlesRow = (v, id, title, items, shape, sub, extra) =>
    items.length
      ? { id, title, kind: 'poster', ...shape, menu: true, ...extra, entries: items.map((x, i) => ({ ...poster(v.server, v.settings, Boolean(x._seerr))(x, i), subtitle: sub ? sub(x) : '' })) }
      : null
  // A book's series row opens on the book itself. An audiobook's series has square covers.
  const seriesBooksRow = (v) => {
    const series = v.bookSeriesItem
    const books = (series && series.Members) || []
    if (books.length < 2) return null
    const it = v.item
    const at = books.findIndex((b) => b.Id === it.Id)
    const row = titlesRow(v, 'marquee-books', it.SeriesName || series.Name || '', books, it.Type === 'AudioBook' ? SQUARE : POSTER, yearLine, { start: Math.max(0, at) })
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
  // Uses Modern's track rows, split into two columns that read down for an album.
  const trackCells = (it, tracks, W, columns) => {
    if (!tracks.length) return []
    const laid = layoutTab('tracks', { contentW: W, tracks, item: it, playlistBar: null }).cells
    if (columns < 2) return laid
    const rows = Math.ceil(laid.length / 2)
    const w = (W - 36) / 2
    return laid.map((c, i) => ({ ...c, x: i < rows ? 0 : w + 36, y: (i % rows) * (c.h + 4), row: i % rows, w, durationX: c.durationX - c.w + w }))
  }
  // Places the synopsis, which opens in place once it runs past `lines`, and returns the height it takes.
  const putSynopsis = (text, x, at, w, lines) => {
    if (!text) {
      setOv(NO_OV)
      return 0
    }
    const plain = wrapLines(text, SYN.size, 'regular', w).length
    const canToggle = plain > lines
    const textW = canToggle ? w - 36 : w
    const box = { canToggle, textW, lines: canToggle ? wrapLines(text, SYN.size, 'regular', textW).length : plain, width: w }
    if (!canToggle && overviewExpanded()) setOverviewExpanded(false)
    setOv({ show: true, x, y: at + 15, text, font: fontFor(text), box, lines, person: Boolean(m.v && m.v.item.Type === 'Person') })
    return 15 + (!canToggle ? box.lines * SYN.lh : overviewExpanded() ? Math.min(319, 36 + box.lines * SYN.lh + 45) : 36 + lines * SYN.lh + 45)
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
    const heading = wrapLines(formatInlineTitle(it.Name || '', eligibleOriginalTitle(it), s.detailOriginalTitleMode), 30, 'bold', HERO_W).slice(0, 2)
    heading.forEach((ln, i) => txt(out, `title${i}`, x, cy + i * 34.5, ln, 30, 'bold', ink(1), { lh: 34.5 }))
    cy += heading.length * 34.5
    const by =
      type === 'Person'
        ? marqueePersonLine(it, { birthplace: v.showsSection('birthplace'), date: (d) => localeDate(d, { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' }) })
        : marqueeByline(it)
    if (by) {
      txt(out, 'byline', x, cy + 9, by, 19.5, 'medium', ink(0.62), { lh: 26, maxw: HERO_W, maxlines: 2 })
      cy += 9 + Math.min(2, wrapLines(by, 19.5, 'medium', HERO_W).length) * 26
    }
    // A person's facts are already in the byline.
    if (type !== 'Person') {
      cy += 12
      cy += stageMetaLine(out, stagePieces({ ...v, techSize: null }), x, cy, HERO_W, t)
    }
    cy += putSynopsis(v.hideDescription ? '' : v.overviewText, x, cy, HERO_W, 3)
    return Math.max(y + ch, cy) + 24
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
      const rows = rowStops(v).filter((r) => !r.block)
      const byId = (id) => rows.find((r) => r.id === id) || null
      const similarRows = rows.filter((r) => SIMILAR_IDS.test(r.id)).concat(seerrCollectionRow(v) || [])
      const crew = crewRow(v)
      const facts = detailGroups(v)
      // A person's titles come from the library by kind, plus the Seerr ones the library lacks.
      const mv = v.showsSection('musicVideos')
      const film = v.filmography || { movies: [], series: [], guestAppearances: [], musicVideos: [] }
      const credits = type === 'Person' ? m.credits || NO_CREDITS : NO_CREDITS
      const seerrCast = seerrPersonCards(credits.cast, false, s)
      const seerrMovies = marqueeSeerrCredits(seerrCast, 'movie')
      const seerrShows = marqueeSeerrCredits(seerrCast, 'tv')
      const seerrCrew = seerrPersonCards(credits.crew, true, s)
      const bio = type === 'Person' ? v.overviewText.replace(/\s+/g, ' ').trim() : ''
      const parts = {
        extras: [{ on: v.showsSection('extras'), has: Boolean(byId('stage-extras')) }],
        similar: [{ on: true, has: similarRows.length > 0 }],
        people: [{ on: v.showsSection('cast') || v.showsSection('crew'), has: Boolean(byId('stage-cast') || crew) }],
        details: [{ on: true, has: type === 'Person' ? Boolean(bio) : facts.length > 0 }],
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
        const logo = v.showsSection('logo') ? logoFor(v) : null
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
          const lines = wrapLines(formatInlineTitle(name, origTitle, s.detailOriginalTitleMode), size, 'bold', HERO_W).slice(0, compact ? 1 : 2)
          lines.forEach((ln, i) => txt(out, `title${i}`, L, y + i * size * 1.15, ln, size, 'bold', ink(1), { lh: size * 1.15 }))
          y += lines.length * size * 1.15
        }
        if (!compact) {
          let line = ''
          if (shown.Type === 'Episode') line = [marqueeEpisodeCode(shown), shown.Name].filter(Boolean).join(' · ')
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

          // The facts and ratings follow whatever is shown, the pick or the page itself.
          const factsOf = target
            ? {
                item: shown, settings: s, runtime: ready ? ready.runtime : '', endsAt: ready ? ready.endsAt : '', upcoming: '', seerr: idleSeerr(), techSize: null,
                lists: { seasons: [], episodes: shown.Type === 'Season' ? marqueeSeasonEpisodes(lists.seriesEpisodes, shown) : [], episodeRatings: {} },
              }
            : { ...v, techSize: null }
          const pieces = stagePieces(factsOf)
          y += 9
          y += stageMetaLine(out, showPills.length ? pieces.filter((pc) => !isPill(pc)) : pieces, L, y, HERO_W, t)
          const ratingsH = stageRatings(out, target ? { item: shown, settings: s, mdbRatings: [] } : v, L, y + 9, HERO_W, t)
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
        if (eps.length) add({ id: `${EPISODES_PREFIX}${season.Id}`, title: `${season.Name || ''} · ${episodeCount(eps.length)}`, kind: 'extra', ...WIDE, start: Math.max(0, eps.indexOf(pickCard)), entries: eps.map(episodeEntry(v, pickCard && pickCard.Id)) })
        else status = lists.seriesEpisodesFailed ? 'failed' : lists.seriesEpisodes.length ? 'empty' : 'loading'
        if (ready) {
          groupTitle = $L('Episode details')
          groupList = frostInfo(ready.item, { showsSection: v.showsSection, mediaSource: ready.mediaSource, runtimeTicks: ready.runtimeTicks, seerr: null }).filter((g) => g.title)
        }
      } else if (m.tab === 'main') {
        if (seerrOnly) {
          add(seerrSeasonsStop(v))
          add(byId('stage-cast'))
        } else if (type === 'BoxSet') collectionStops(v).forEach(add)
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
        else if (type === 'Playlist') listing = { title: $L('Items'), cells: trackCells(it, playlist, W, 1) }
        else if (type === 'Book' || type === 'AudioBook') {
          add(seriesBooksRow(v))
          if (type === 'AudioBook') add(chaptersRow(v))
          if (!sections.length) add(fallback())
        } else {
          add(chaptersRow(v))
          if (type === 'Season') add({ id: 'marquee-season-eps', title: $L('Episodes'), kind: 'extra', ...WIDE, entries: lists.episodes.map(episodeEntry(v, null)) })
          add(byId('stage-cast'))
          add(crew)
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
      let slot = 0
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
      sections.forEach((cfg) => {
        if (slot >= SLOTS) return
        const h = refs.rails[slot].draw({ ...cfg, ts, w: W, bleedRight: PAD_RIGHT })
        placed[slot] = { x: L, y: bottom, show: true }
        railRefs[cfg.id] = { slot, cfg }
        pos[cfg.id] = { y: bottom, h }
        stops.push(cfg.id)
        bottom += h + 30
        slot++
      })
      for (let i = slot; i < SLOTS; i++) {
        refs.rails[i].draw({ id: `none${i}`, kind: 'poster', entries: [], w: W, gap: 0, clearance: 0, titleGap: 0 })
        placed[i] = NONE
      }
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
      if (groupList.length) {
        txt(out, 'groupsTitle', L, bottom, groupTitle, ROW_TITLE, 'bold', theme().onSurface, { lh: ROW_LH })
        const laid = groupsTab(groupList, W + 168, frostColors(theme()))
        const card = wa(theme().onSurface, 0.06)
        const list = laid.list
        list.rects = laid.cards.map((c) => ({ k: `${c.k}bg`, x: c.x, y: c.y - 12, w: c.w, h: c.h + 24, r: 24, color: card })).concat(list.rects)
        const gh = laid.cards.reduce((h, c) => Math.max(h, c.y + c.h + 12 - 168), 0)
        setGroups({ list: finishList(list), x: L - 84, y: bottom + ROW_LH + 15 - 168 + 12 })
        pos[GROUPS_ID] = { y: bottom, h: ROW_LH + 15 + gh + 12 }
        stops.push(GROUPS_ID)
        bottom += ROW_LH + 15 + gh + 12
      } else setGroups({ list: emptyList(), x: 0, y: 0 })
      // A person's Details tab shows the whole biography, and Down pages through it.
      if (bioText) {
        txt(out, 'bioTitle', L, bottom, $L('Biography'), ROW_TITLE, 'bold', theme().onSurface, { lh: ROW_LH })
        const bioW = Math.min(1140, W)
        // shortcut: past 60 lines the biography is cut off, page it if bios that long turn up.
        const n = Math.min(60, wrapLines(bioText, 19.5, 'regular', bioW).length)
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
      }
    })

  const hasFocus = () => isInside(activeElement(), root)
  const refFor = (z) => {
    if (z === 'tabs') return refs.tabs
    if (z === 'strip') return refs.strip
    if (z === OVERVIEW_ID) return refs.overview
    if (z === TRACKS_ID) return refs.cells
    const rail = m.rails[z]
    return rail ? refs.rails[rail.slot] : null
  }
  const focusZone = (z) => {
    setZone(z)
    const c = refFor(z)
    if (c) c.setFocus()
    else if (root) root.setFocus()
  }
  const setChrome = (hidden) => {
    if (navOnLeft() || store.navVisible === !hidden) return
    store.navVisible = !hidden
  }
  const setScroll = (next) => {
    const max = Math.max(0, (m.contentH || VIEW_H) - VIEW_H)
    const s = Math.max(0, Math.min(max, next))
    setScrollTo(s)
    setChrome(s > TOOLBAR_HIDES_AT)
  }
  const activeBox = (id) => {
    const at = m.pos[id] || { y: 0, h: 0 }
    if (id === GROUPS_ID || id === BIO_ID) return { y: at.y, h: Math.min(at.h, 600) }
    if (id === TRACKS_ID) {
      const c = refs.cells && refs.cells.current()
      return c ? { y: m.cellsY + c.y, h: c.h } : at
    }
    const rail = m.rails[id] && refs.rails[m.rails[id].slot]
    const c = rail && rail.cards()[rail.cur()]
    if (!c) return at
    return { y: at.y + rail.trackY() + c.y, h: c.ch }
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
    if (id === 'marquee-chapters') return p.onCellSelect({ kind: 'chapter', ticks: raw.StartPositionTicks })
    if (id === 'stage-cast' || id === 'marquee-crew') return p.onCellSelect({ kind: 'person', item: raw })
    if (id === 'stage-extras') return p.playItem(raw, false)
    if (id === 'stage-seasons') return p.onSeerrSeasonSelect(raw.seasonNumber)
    if (id === 'marquee-seerr-collection') return p.onSeerrPiece('collection', raw._seerrCollection)
    if (id === 'marquee-season-eps') return p.onCellSelect({ kind: 'episode', item: raw })
    if (raw && raw._seerr) return p.onSeerrCardSelect(raw)
    p.open(raw)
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
  const onRailNearEnd = (id) => {
    const rail = m.rails[id]
    if (rail && rail.cfg.nearEnd) p.loadMoreTitles()
  }
  const onRetry = () => {
    p.loadSeriesEpisodes()
    m.focusEpisodes = true
  }

  if (page) createEffect(on(page.active, (a) => !a && setChrome(false), { defer: true }))
  onCleanup(() => {
    clearTimeout(settle)
    setChrome(false)
  })

  const tk = () => props.tokens || {}
  const view = (
    <view
      ref={(n) => (root = n)}
      onPointerFocus={(n) => {
        const zones = ['tabs', 'strip', OVERVIEW_ID, TRACKS_ID].concat(Object.keys(m.rails))
        for (let q = n; q; q = q.parent) {
          const z = zones.find((k) => refFor(k) === q)
          if (z === undefined) continue
          if (untrack(zone) !== z) focusZone(z)
          return true
        }
        return false
      }}
      width={1920}
      height={1080}
      alpha={painted() ? 1 : 0}
      onFocusChanged={(has) => has && setChrome(scroll() > TOOLBAR_HIDES_AT)}
      onUp={() => {
        move('up')
        return true
      }}
      onDown={() => {
        move('down')
        return true
      }}
      onLeft={() => {
        if ((zone() === OVERVIEW_ID || zone() === GROUPS_ID || zone() === BIO_ID || zone() === RETRY_ID) && navOnLeft()) focusNav()
        return true
      }}
      onRight={() => true}
      onEnter={() => {
        if (zone() === RETRY_ID) onRetry()
        return true
      }}
      onBack={() => {
        if (overviewExpanded()) {
          setOverviewExpanded(false)
          layout()
          return true
        }
        setChrome(false)
        return false
      }}
    >
      <view width={1920} height={1080} color={theme().page} />
      <view alpha={backdrop() ? 1 : 0} width={1920} height={1080} src={backdrop() || undefined} textureOptions={{ resizeMode: { type: 'cover' } }} />
      <view alpha={backdrop() ? dim() : 0} width={1920} height={1080} color="#000000ff" />
      <view alpha={scrim() ? 1 : 0} width={1920} height={1080} src={scrim() || undefined} />
      <view
        width={1}
        height={1}
        alpha={0.001}
        src={logoProbe() || undefined}
        onEvent={{
          loaded: (_, e) => onLogo(e && e.dimensions),
          failed: () => onLogoError(),
        }}
      />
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
          onOverviewToggle={() => {
            setOverviewExpanded(!overviewExpanded())
            layout()
          }}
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
        {SLOT_IDS.map((i) => (
          <StageRail
            ref={(n) => (refs.rails[i] = n)}
            x={slots()[i].x}
            y={slots()[i].y}
            tokens={tokens()}
            zoom={zoom()}
            onRailEdge={onRailEdge}
            onRailSelect={onRailSelect}
            onRailLong={onRailLong}
            onRailFocus={onRailFocus}
            onRailNearEnd={onRailNearEnd}
          />
        ))}
      </view>
    </view>
  )

  props.ref({
    paint,
    skeletonBoxes,
    setFocus: () => {
      setChrome(scroll() > TOOLBAR_HIDES_AT)
      focusZone(zone())
    },
  })
  return view
}
