import $L from '../../services/i18n.js'
import { For, Show, batch, createEffect, createMemo, createSelector, on, onCleanup, onMount } from 'solid-js'
import GuidePopup from '../../ui/components/livetv/GuidePopup.jsx'
import Spinner from '../../ui/components/Spinner.jsx'
import IncompleteBadge from '../../ui/components/home/IncompleteBadge.jsx'
import { keyed } from '../../ui/components/library/pageKit.js'
import { cssShift, displayFont, displaySpacing, fontFor, hasDisplayFace, normalShift, textWidth, uiFont } from '../../ui/text.js'
import { theme, themeColorKey } from '../../ui/theme.js'
import { hex } from '../../ui/color.js'
import { reactive } from '../../state/reactive.js'
import { getStore, toast } from '../../state/store.js'
import { router } from '../../app/router.js'
import { configureIncomplete } from '../../ui/components/livetv/incompleteSetup.js'
import * as settings from '../../state/settings.js'
import { api, canRejectRedirects, getServerType, getServerUrl, sessionGuard } from '../../services/jellyfinApi.js'
import {
  canKeepAsComplete, incompleteRecordingFor, keepAsComplete, onIncompleteRecordings, refreshIncompleteRecordings,
} from '../../services/incompleteRecordings.js'
import { incompleteText } from '../Details/detailMarks.js'
import { canManageLiveTv, isLiveTvLibrary } from '../../utils/liveTvLibrary.js'
import { formatDayLabel } from '../../utils/clock.js'
import { formatDuration, getImageUrl } from '../../utils/helpers.js'
import { parseServerDate } from '../../utils/serverDate.js'
import { seriesChoiceFlags, seriesChoiceOf } from '../../utils/liveTvGuide.js'
import { LH, addText, popupModel } from '../../ui/components/livetv/guideModels.js'
import { BTN, REC_DANGER, seriesPopup, sharedPopup } from '../../ui/components/livetv/livetvPopups.js'
import {
  claimRecording, freshOtherOwners, isMine, loadRecordingsScope, lookupOwners, mineView, onRecordingOwners, ownerBadge, ownerLineText,
  othersOf, ownersOf, ownersSupported, ownsAnything, readMine, readOwnItems, saveRecordingsScope,
} from '../../services/recordingOwners.js'
import { nextStop } from '../../ui/components/settings/focusStops.js'

// The Recordings, Schedule and Series Recordings tabs as rails of cards, and the popups a card opens
// (play or delete a recording, cancel a timer, a series rule's settings).

const BODY_Y = 95
const BODY_H = 1080 - BODY_Y
// A focused card scales 1.08 about its middle, so its lane leaves room above and below it.
const CARD_ROOM = 10
const LANE_H = 244 + 2 * CARD_ROOM
const RAIL_H = 18 + LH + 12 + LANE_H
const CARD_STEP = 318
const COVER = { resizeMode: { type: 'cover' } }
// The owner badge's pictures: the user's own ringed in the accent cyan, which never reads as focus here,
// and everyone else's thinly outlined so a dark picture still shows on dark artwork.
// The titles take the theme's display face, spacing and text glow, accent titles put them in the
// accent and the subtitles in accentSecondary, and an edge-glow theme rings focus in the focus color.
const titleInk = () => (theme().accentTitles ? theme().accent : theme().onSurface)
const subInk = (plain) => (theme().accentTitles ? theme().accentSecondary : plain)
const ring = () => (theme().edgeGlow ? { width: theme().edgeRingW, color: hex(theme().focus) } : { width: 3, color: hex(theme().focus) })
// The dialog titles get the same look.
const themedTitle = () => {
  const face = hasDisplayFace()
  return {
    measure: face ? displayFont('bold') : 'regular',
    font: (ln) => (face ? displayFont('bold', ln) : fontFor(ln, 'regular')),
    color: titleInk(),
    spacing: displaySpacing(),
    shadow: theme().titleGlow || undefined,
  }
}

// A canceled, finished or failed timer, or one whose showing is over, has nothing left to record.
const HIDDEN_TIMER_STATUSES = ['Cancelled', 'Completed', 'Error']
const isUpcomingTimer = (timer, now) => {
  const end = parseServerDate(timer.EndDate)
  return HIDDEN_TIMER_STATUSES.indexOf(timer.Status) < 0 && !(end && end.getTime() <= now)
}

const joinParts = (...parts) => parts.filter(Boolean).join(' • ')

// A Thumb tag goes through the backdrop endpoint, then comes the primary image, then the parent's
// backdrop, and finally the placeholder icon.
const recordingImageUrl = (serverUrl, item) => {
  if (!item) return ''
  if (item.ImageTags && item.ImageTags.Thumb) return getImageUrl(serverUrl, item.Id, 'Backdrop/0', { maxWidth: 600 })
  if (item.ImageTags && item.ImageTags.Primary) return getImageUrl(serverUrl, item.Id, 'Primary', { maxHeight: 450, tag: item.ImageTags.Primary })
  if (item.ParentThumbItemId) return getImageUrl(serverUrl, item.ParentThumbItemId, 'Backdrop/0', { maxWidth: 600 })
  return ''
}

const friendlyDate = (date) => {
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const day = new Date(date)
  day.setHours(0, 0, 0, 0)
  const diff = Math.round((day - today) / 86400000)
  if (diff === 0) return $L('Today')
  if (diff === 1) return $L('Tomorrow')
  if (diff === -1) return $L('Yesterday')
  return formatDayLabel(date)
}

const dayKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

export default function Recordings(props) {
  const store = getStore()
  const sameSession = sessionGuard()
  const font = uiFont()
  const st = reactive({
    loading: true,
    tab: 'recordings',
    pills: [],
    pillCur: 0,
    // Nothing holds focus until the first key.
    zone: 'none',
    railTitles: [],
    lanes: [],
    rail: 0,
    col: 0,
    scrollY: 0,
    emptyText: '',
    trackH: BODY_H,
    popup: null,
    // The Mine | Everyone switch's track, while the plugin keeps recording owners.
    track: null,
  })
  const my = {
    rows: { recent: [], series: [], movies: [], sports: [], kids: [] },
    timers: [],
    seriesTimers: [],
    reads: { started: 0, applied: 0 },
    rails: [],
    lanes: [],
    scrollX: null,
    sel: null,
    // What the user owns, while the plugin keeps owners. Null hides Mine, My Recordings and the owner badges.
    mine: null,
    myItems: [],
    scope: 'everyone',
    ownersOn: false,
    loads: 0,
    reading: false,
  }
  let root
  let popupRef = null
  const active = () => !props.page || props.page.active()
  const pills = keyed(() => st.pills, (p) => p.k)
  const railTitles = keyed(() => st.railTitles, (t) => t.k)
  const lanes = keyed(() => st.lanes, (l) => l.k)
  // A popup takes focus off the card, which settles back to its resting size and dim.
  const focusKey = () => (st.zone === 'rails' && !st.popup ? `${st.rail}-${st.col}` : '')
  const isFocused = createSelector(focusKey)
  const pillOn = (i) => st.zone === 'pills' && st.pillCur === i

  const enter = () => {
    const lib = (store.libraries || []).find(isLiveTvLibrary)
    if (lib) store.navSection = lib.Id
  }
  // The schedule is read again whenever a series rule changes, and reads can finish out of order,
  // so only one newer than the last applied replaces the list.
  const reloadTimers = () => {
    const read = ++my.reads.started
    return api.getLiveTvTimers().then((result) => {
      if (read < my.reads.applied) return
      my.reads.applied = read
      const now = Date.now()
      my.timers = ((result && result.Items) || []).filter((t) => isUpcomingTimer(t, now))
      if (!st.loading) build()
    }, () => {})
  }
  const load = async () => {
    const run = ++my.loads
    st.loading = true
    my.ownersOn = ownersSupported()
    const [recent, series, movies, sports, kids, seriesTimers, , mine, saved] = await Promise.all([
      api.getLiveTvRecordings({ limit: 40 }).catch(() => null),
      api.getLiveTvRecordings({ limit: 60, isSeries: true }).catch(() => null),
      api.getLiveTvRecordings({ limit: 60, isMovie: true }).catch(() => null),
      api.getLiveTvRecordings({ limit: 60, isSports: true }).catch(() => null),
      api.getLiveTvRecordings({ limit: 60, isKids: true }).catch(() => null),
      api.getLiveTvSeriesTimers().catch(() => null),
      reloadTimers(),
      readMine(),
      loadRecordingsScope(),
    ])
    if (run !== my.loads) return
    const items = (r) => (r && r.Items) || []
    my.rows = { recent: items(recent), series: items(series), movies: items(movies), sports: items(sports), kids: items(kids) }
    my.seriesTimers = items(seriesTimers)
    const myItems = mine ? await readOwnItems(mine.itemIds) : []
    if (run !== my.loads) return
    my.mine = mine
    my.myItems = myItems
    // A first visit opens on Mine only when the user owns something the server still has.
    my.scope = !mine ? 'everyone' : saved || (ownsAnything(mine, my.timers, my.seriesTimers) ? 'mine' : 'everyone')
    st.loading = false
    build()
    lookupAll()
  }
  // One owners read for everything the page shows.
  const lookupAll = () => {
    if (!my.mine) return
    const r = my.rows
    const itemIds = []
    ;[r.recent, r.series, r.movies, r.sports, r.kids, my.myItems].forEach((list) => list.forEach((it) => itemIds.push(it.Id)))
    lookupOwners({ timerIds: my.timers.map((t) => t.Id), seriesTimerIds: my.seriesTimers.map((t) => t.Id), itemIds })
  }
  // A claim changes what the user owns, so My Recordings and Mine read it again.
  const refreshMine = async () => {
    const run = my.loads
    const mine = await readMine()
    if (!mine || run !== my.loads) return
    const items = await readOwnItems(mine.itemIds)
    if (run !== my.loads) return
    my.mine = mine
    my.myItems = items
    build()
  }
  const mineOnly = () => !!my.mine && my.scope === 'mine'
  const shown = () => (mineOnly() ? mineView(my.mine, my.myItems, my.timers, my.seriesTimers) : { rows: my.rows, timers: my.timers, seriesTimers: my.seriesTimers })
  // Everyone's view names every owner on a card, Mine only the others, so cards that are only yours stay clean.
  // The badge sits in the thumbnail's bottom right corner, clear of the incomplete badge top left.
  const badgeFor = (it) => {
    if (!my.mine) return { badge: [], badgeX: 0 }
    const kind = it.kind === 'recording' ? 'item' : it.kind === 'timer' ? 'timer' : 'series'
    const b = mineOnly() ? ownerBadge(othersOf(kind, it.payload.Id)) : ownerBadge(ownersOf(kind, it.payload.Id), { me: true })
    return { badge: b.badge, badgeX: 300 - 9 - b.width }
  }
  const railsFor = () => {
    const server = getServerUrl()
    const rec = (r) => ({ payload: r, kind: 'recording', image: recordingImageUrl(server, r), title: r.Name, sub: joinParts(r.ChannelName, r.EpisodeTitle) })
    const timer = (t) => ({ payload: t, kind: 'timer', image: recordingImageUrl(server, t.ProgramInfo), title: t.Name, sub: joinParts(t.ChannelName, t.ProgramInfo && t.ProgramInfo.EpisodeTitle) })
    const view = shown()
    if (st.tab === 'recordings') {
      const cutoff = Date.now() + 86400000
      const soon = view.timers.filter((t) => t.StartDate && new Date(t.StartDate).getTime() < cutoff)
      const r = view.rows
      // Everyone's view starts with the user's own. In Mine every row is already theirs.
      return [
        { title: $L('My Recordings'), items: my.mine && !mineOnly() ? my.myItems.map(rec) : [] },
        { title: $L('Scheduled in Next 24 Hours'), items: soon.map(timer) },
        { title: $L('Recent Recordings'), items: r.recent.map(rec) },
        { title: $L('TV Series'), items: r.series.map(rec) },
        { title: $L('Movies'), items: r.movies.map(rec) },
        { title: $L('Sports'), items: r.sports.map(rec) },
        { title: $L('Kids'), items: r.kids.map(rec) },
      ].filter((rail) => rail.items.length > 0)
    }
    if (st.tab === 'schedule') {
      const groups = {}
      view.timers.forEach((t) => {
        if (!t.StartDate) return
        const start = new Date(t.StartDate)
        const key = dayKey(start)
        if (!groups[key]) groups[key] = { key, date: start, items: [] }
        groups[key].items.push(t)
      })
      return Object.keys(groups).sort().map((k) => ({ title: friendlyDate(groups[k].date), items: groups[k].items.map(timer) }))
    }
    if (!view.seriesTimers.length) return []
    return [{
      title: '',
      items: view.seriesTimers.map((s) => ({
        payload: s, kind: 'seriesTimer', image: '', series: true, title: s.Name,
        sub: joinParts(s.RecordAnyChannel ? $L('All channels') : s.ChannelName, s.DayPattern),
      })),
    }]
  }
  const build = () => {
    const view = shown()
    const r = view.rows
    // A recording can sit in several rows, Recent and TV Series say, so each counts once.
    const seen = {}
    ;[r.recent, r.series, r.movies, r.sports, r.kids, mineOnly() ? [] : my.myItems].forEach((list) => list.forEach((it) => (seen[it.Id] = true)))
    const labels = [
      { id: 'recordings', label: `${$L('Recordings')} (${Object.keys(seen).length})` },
      { id: 'schedule', label: `${$L('Schedule')} (${view.timers.length})` },
      { id: 'series', label: `${$L('Series Recordings')} (${view.seriesTimers.length})` },
    ]
    // Right aligned: 12 between the tab pills and 18 before the back arrow.
    let x = 1884 - 69 - 18
    const tabs = labels.slice().reverse().map((l) => {
      const w = Math.round(textWidth(l.label, 20) + 42)
      x -= w
      const p = { k: l.id, id: l.id, x, y: 31.5, w, h: 44, label: l.label, on: st.tab === l.id, ty: 10 + normalShift(20) }
      x -= 12
      return p
    }).reverse()
    tabs.forEach((p, i) => {
      p.i = i
    })
    // Mine | Everyone sit on one track left of the tabs, so they read as a switch rather than two
    // more tabs. They take 4 and 5, since 3 is the back arrow.
    let track = null
    if (my.mine) {
      x -= 12
      const right = x
      ;[{ id: 'everyone', label: $L('Everyone'), i: 5 }, { id: 'mine', label: $L('Mine'), i: 4 }].forEach((l) => {
        const w = Math.round(textWidth(l.label, 20) + 42)
        x -= w
        tabs.unshift({ k: l.id, id: l.id, i: l.i, x, y: 31.5, w, h: 44, label: l.label, on: my.scope === l.id, quiet: true, ty: 10 + normalShift(20) })
      })
      track = { x: x - 2, w: right - x + 4 }
    }
    const rails = railsFor()
    my.rails = rails
    const titles = []
    my.scrollX = my.scrollX && my.scrollX.length === rails.length ? my.scrollX : rails.map(() => 0)
    const lanes = rails.map((rail, ri) => {
      const top = ri * RAIL_H + 18
      let railTop = top
      if (rail.title) {
        titles.push({ k: `t${ri}`, text: rail.title, font: fontFor(rail.title, 'bold'), y: top + cssShift(27) })
        railTop += LH + 12
      }
      return { k: `r${ri}`, top: railTop, cards: rail.items.map((it, ci) => cardModel(it, ri, ci)) }
    })
    my.lanes = lanes
    batch(() => {
      st.pills = tabs
      st.track = track
      st.railTitles = titles
      st.lanes = lanes
      st.trackH = Math.max(BODY_H, rails.length * RAIL_H + 18)
      const noRecordings = mineOnly() ? $L('Recordings you schedule will show up here.') : $L('No recordings found')
      st.emptyText = rails.length ? '' : st.tab === 'recordings' ? noRecordings : st.tab === 'schedule' ? $L('No scheduled recordings') : $L('No series recordings')
      if (st.zone === 'pills' && st.pillCur > 3 && !track) focusPills(0)
      else if (st.zone === 'rails' && !rails.length) focusPills(st.pillCur)
      else if (st.zone === 'rails') focusCard(Math.min(st.rail, rails.length - 1), st.col)
    })
  }
  const cardModel = (it, ri, ci) => ({
    ...badgeFor(it),
    k: `${ri}-${it.payload.Id}`, fk: `${ri}-${ci}`, c: ci, x: 90 + ci * CARD_STEP - my.scrollX[ri],
    // The card is as tall as its lines: the 168 thumb, 8 and a 33 title line, then 2 and a 33 subtitle line.
    h: it.sub ? 244 : 209,
    image: it.image, series: !!it.series, icon: it.series ? 'icons/smart_record.webp' : 'icons/dvr.webp', iconColor: it.series ? theme().os(0.15) : theme().os(0.2),
    title: it.title || '', titleFont: hasDisplayFace() ? displayFont('bold', it.title || '') : fontFor(it.title || '', 'medium'), tShift: cssShift(20),
    sub: it.sub || '', subFont: fontFor(it.sub || ''), sShift: cssShift(16),
    incomplete: it.kind === 'recording' && !!incompleteRecordingFor(it.payload.Id),
  })
  const focusPills = (i) => {
    batch(() => {
      st.zone = 'pills'
      st.pillCur = Math.max(0, Math.min(5, i))
    })
  }
  // Focus scrolls the card into view by the least it takes, keeping the row's 90 side margin so a
  // scaled card's ring stays on screen, then its row.
  const focusCard = (ri, ci) => {
    const lane = my.lanes[ri]
    if (!lane) return
    ci = Math.max(0, Math.min(lane.cards.length - 1, ci))
    batch(() => {
      st.zone = 'rails'
      st.rail = ri
      st.col = ci
      const left = 90 + ci * CARD_STEP - my.scrollX[ri]
      let sx = my.scrollX[ri]
      if (left < 90) sx += left - 90
      else if (left + 300 > 1830) sx += left + 300 - 1830
      if (sx !== my.scrollX[ri]) {
        my.scrollX[ri] = sx
        const next = { ...lane, cards: lane.cards.map((c) => ({ ...c, x: 90 + c.c * CARD_STEP - sx })) }
        my.lanes = my.lanes.map((l, i) => (i === ri ? next : l))
        st.lanes = my.lanes
      }
      // The row's box starts below its 18 margin and ends at the rail's bottom.
      const top = ri * RAIL_H + 18
      const bottom = (ri + 1) * RAIL_H
      if (top < st.scrollY) st.scrollY = top
      else if (bottom > st.scrollY + BODY_H) st.scrollY = bottom - BODY_H
    })
  }
  // Every arrow goes to the nearest pill or card that way, across rails and up to the pills, measured
  // with the focused card scaled 1.08 about its middle.
  const stops = () => {
    const out = st.pills.map((p) => ({ sid: `p${p.i}`, pill: p.i, x: p.x, y: p.y, w: p.w, h: p.h }))
    out.push({ sid: 'p3', pill: 3, x: 1815, y: 30, w: 69, h: 47 })
    my.lanes.forEach((lane, ri) => {
      lane.cards.forEach((c) => {
        const x = c.x
        const y = BODY_Y + lane.top + CARD_ROOM - st.scrollY
        const on = st.zone === 'rails' && st.rail === ri && st.col === c.c
        const grow = on ? 0.04 : 0
        out.push({ sid: c.fk, r: ri, c: c.c, x: x - 300 * grow, y: y - c.h * grow, w: 300 * (1 + 2 * grow), h: c.h * (1 + 2 * grow) })
      })
    })
    return out
  }
  // With focus lost after a popup, the next key puts focus back on the card.
  // shortcut: this ignores where the Magic Remote's pointer last was. Track the pointer if that case matters.
  const move = (dir) => {
    if (st.zone === 'none') return focusPills(0)
    if (st.zone === 'lost') return focusCard(st.rail, st.col)
    const all = stops()
    const sid = st.zone === 'pills' ? `p${st.pillCur}` : `${st.rail}-${st.col}`
    const to = nextStop(all, all.find((s) => s.sid === sid), dir)
    if (!to) return
    if (to.pill != null) focusPills(to.pill)
    else focusCard(to.r, to.c)
  }
  const selectCard = () => {
    const it = my.rails[st.rail] && my.rails[st.rail].items[st.col]
    if (!it) return
    // A timer or series rule only opens for a user who may manage recordings, since all it offers is changing it.
    if (it.kind !== 'recording' && !canManageLiveTv()) return
    if (it.kind === 'timer') return warnFirst('timer', it.payload, 'sharedTimer', () => openPopup('timer', it.payload))
    openPopup(it.kind, it.payload)
  }
  // Other users who own it get the shared warning in place of the usual popup or change. Backing out
  // of the popup while the owners are read drops both.
  const warnFirst = async (kind, item, shared, otherwise) => {
    if (my.reading) return
    my.reading = true
    const sel = my.sel
    const others = await freshOtherOwners(kind, item.Id)
    my.reading = false
    if (!active() || my.sel !== sel) return
    if (others.length) openPopup(shared, item, others)
    else await otherwise()
  }
  const shareWarning = (kind, others) =>
    sharedPopup(kind === 'sharedDelete' ? 'delete' : kind === 'sharedChange' ? 'change' : 'cancel', others, REC_DANGER())
  const openPopup = (kind, item, others = []) => {
    my.sel = { kind, item }
    let m
    if (kind.indexOf('shared') === 0) {
      m = shareWarning(kind, others)
    } else if (kind === 'recording') {
      const buttons = [{ id: 'play', label: $L('Play'), ...BTN() }]
      const incomplete = incompleteText(incompleteRecordingFor(item.Id), settings.get('clockDisplay'))
      if (my.mine && canManageLiveTv() && isMine('item', item.Id) === false) buttons.push({ id: 'claim', label: $L('Add to My Recordings'), ...BTN() })
      if (incomplete && canKeepAsComplete()) buttons.push({ id: 'keep', label: $L('Keep as Complete'), ...BTN() })
      const canDelete = canRejectRedirects(getServerType())
      if (canDelete) buttons.push({ id: 'delete', label: $L('Delete'), ...REC_DANGER() })
      buttons.push({ id: 'close', label: $L('Close'), ...BTN() })
      m = popupModel({
        width: 840, title: item.Name || '', titleStyle: themedTitle(), titleGap: 18, buttons,
        body: (ctx) => {
          let y = 0
          if (item.EpisodeTitle) y = addText(ctx, 'sub', y, item.EpisodeTitle, { size: 21, color: subInk(theme().os(0.7)) })
          if (item.Overview) y = addText(ctx, 'ov', y + 12, item.Overview, { size: 20, lh: 30, color: theme().os(0.6) })
          const meta = joinParts(item.ChannelName, item.RunTimeTicks ? formatDuration(item.RunTimeTicks) : '')
          y = addText(ctx, 'meta', y + 12, meta || ' ', { size: 18, color: theme().os(0.5) })
          if (!canDelete) y = addText(ctx, 'unsupported', y + 12, $L('This TV cannot safely delete recordings. Use another device.'), { size: 20, color: theme().os(0.8) })
          return incomplete ? addText(ctx, 'inc', y + 12, incomplete, { size: 18, weight: 'bold', color: '#e0a33c' }) : y
        },
      })
      m.focus = 'play'
    } else if (kind === 'timer') {
      m = popupModel({
        width: 700, bg: theme().darkFill('#1a1a2e', theme().surface), title: $L('Cancel Recording?'), titleStyle: themedTitle(), titleGap: 18,
        buttons: [{ id: 'no', label: $L('No'), ...BTN() }, { id: 'yes', label: $L('Yes, Cancel'), ...REC_DANGER() }],
        body: (ctx) => addText(ctx, 'q', 0, $L('Cancel scheduled recording of "{name}"?').replace('{name}', item.Name || ''), { size: 21, color: theme().os(0.8) }),
      })
      // No is the default so a stray OK can't cancel anything.
      m.focus = 'no'
    } else if (kind === 'seriesTimer') {
      // Someone not recording the series is offered to join it in place of its settings.
      const offerJoin = !!my.mine && isMine('series', item.Id) === false
      const line = my.mine ? ownerLineText(othersOf('series', item.Id)) : ''
      m = popupModel({
        width: 700, bg: theme().darkFill('#1a1a2e', theme().surface), title: item.Name || '', titleStyle: themedTitle(), titleGap: 18,
        buttons: [
          { id: 'close', label: $L('Close'), ...BTN() },
          offerJoin ? { id: 'joinSeries', label: $L('Add Series to My Recordings'), ...BTN() } : { id: 'settings', label: $L('Series Settings'), ...BTN() },
          { id: 'cancelSeries', label: $L('Cancel Series Recording'), ...REC_DANGER() },
        ],
        body: line ? (ctx) => addText(ctx, 'owners', 0, line, { size: 21, color: theme().os(0.7) }) : undefined,
      })
      m.focus = 'close'
    } else if (kind === 'seriesChoice') {
      m = seriesPopup(seriesChoiceOf(item), themedTitle())
    }
    st.popup = m
    if (popupRef) popupRef.setFocus()
  }
  // Closing a popup doesn't put focus back, so nothing shows focus until the next key.
  const closePopup = () => {
    batch(() => {
      st.popup = null
      if (st.zone === 'rails') st.zone = 'lost'
    })
    my.sel = null
    if (root && active()) root.setFocus()
  }
  const deleteRecording = async (item) => {
    if (!sameSession() || !active()) throw new Error('Cannot confirm the original recording account')
    const popup = my.sel
    await api.deleteItem(item.Id)
    // Play can cover this page while the delete is pending. Back reuses its rows.
    if (!sameSession()) return
    Object.keys(my.rows).forEach((k) => {
      my.rows[k] = my.rows[k].filter((r) => r.Id !== item.Id)
    })
    my.myItems = my.myItems.filter((r) => r.Id !== item.Id)
    if (my.sel === popup) closePopup()
    build()
  }
  const cancelTimer = async (item) => {
    await api.cancelLiveTvTimer(item.Id)
    // A read started before the cancel can still return the canceled timer.
    my.reads.applied = ++my.reads.started
    my.timers = my.timers.filter((t) => t.Id !== item.Id)
    closePopup()
    build()
  }
  const cancelSeries = async (item) => {
    await api.cancelLiveTvSeriesTimer(item.Id)
    my.seriesTimers = my.seriesTimers.filter((s) => s.Id !== item.Id)
    reloadTimers()
    closePopup()
    build()
  }
  const join = (kind, item, done, failed) => {
    closePopup()
    return claimRecording(kind, item.Id).then(() => {
      toast(done)
      refreshMine()
    }, () => toast(failed))
  }
  const onPopup = async (id) => {
    const sel = my.sel
    if (!sel) return
    const item = sel.item
    if (id === 'back' || id === 'close' || id === 'no' || (id === 'keep' && sel.kind.indexOf('shared') === 0)) return closePopup()
    try {
      if (sel.kind === 'recording') {
        if (id === 'play') {
          closePopup()
          router.to(`/player/${item.Id}`)
        } else if (id === 'delete') {
          await warnFirst('item', item, 'sharedDelete', () => deleteRecording(item))
        } else if (id === 'claim') {
          await join('item', item, $L('Added to My Recordings'), $L('Unable to create recording'))
        } else if (id === 'keep') {
          await keepAsComplete(item.Id)
          closePopup()
        }
      } else if (sel.kind === 'sharedDelete' && id === 'go') {
        await deleteRecording(item)
      } else if ((sel.kind === 'timer' && id === 'yes') || (sel.kind === 'sharedTimer' && id === 'go')) {
        await cancelTimer(item)
      } else if (sel.kind === 'seriesTimer') {
        if (id === 'settings') await warnFirst('series', item, 'sharedChange', () => openPopup('seriesChoice', item))
        else if (id === 'joinSeries') await join('series', item, $L('Series set to record'), $L('Unable to create series recording'))
        else if (id === 'cancelSeries') await warnFirst('series', item, 'sharedSeries', () => cancelSeries(item))
      } else if (sel.kind === 'sharedChange' && id === 'go') {
        openPopup('seriesChoice', item)
      } else if (sel.kind === 'sharedSeries' && id === 'go') {
        await cancelSeries(item)
      } else if (sel.kind === 'seriesChoice') {
        if (seriesChoiceOf(item) !== id) {
          const updated = { ...item, ...seriesChoiceFlags(id) }
          await api.updateLiveTvSeriesTimer(item.Id, updated)
          my.seriesTimers = my.seriesTimers.map((s) => (s.Id === item.Id ? updated : s))
          reloadTimers()
        }
        closePopup()
        build()
      }
    } catch (err) {
      if (id === 'delete' || sel.kind === 'sharedDelete') toast($L('Failed to delete item'))
      console.error('[recordings] action failed', err)
    }
  }

  // The Magic Remote's cursor (app/pointer.js): a pill takes focus on hover. Focus scrolls the rails
  // to a card, so the cursor rings a card and a click focuses it and opens it.
  const pointPill = (i) => !st.popup && !(st.zone === 'pills' && st.pillCur === i) && focusPills(i)
  const pointCard = (ri, ci) => {
    if (st.popup || !my.lanes[ri]) return false
    focusCard(ri, ci)
    return true
  }
  const enterKey = () => {
    if (st.zone === 'none') return
    if (st.zone === 'lost') return focusCard(st.rail, st.col)
    if (st.zone === 'rails') return selectCard()
    if (st.pillCur === 3) return router.back()
    const p = st.pills.find((x) => x.i === st.pillCur)
    if (!p) return
    if (p.quiet) {
      if (p.id !== my.scope) {
        my.scope = p.id
        saveRecordingsScope(p.id)
        my.scrollX = null
        st.scrollY = 0
        build()
      }
    } else if (p.id !== st.tab) {
      st.tab = p.id
      my.scrollX = null
      st.scrollY = 0
      build()
    }
  }
  const handle = (fn) => () => {
    fn()
    return true
  }

  let offIncomplete = null
  let offOwners = null
  onMount(() => {
    enter()
    configureIncomplete(store.user)
    load()
    refreshIncompleteRecordings()
    // The incomplete list lands after the cards, and the badges follow it.
    offIncomplete = onIncompleteRecordings(() => {
      if (!st.loading) build()
    })
    // Owner badges follow the owners as they're read. The plugin's support can arrive or go after the
    // page opened, which changes what it loads.
    offOwners = onRecordingOwners(() => {
      if (ownersSupported() !== my.ownersOn) load()
      else if (!st.loading) build()
    })
    // A lazy page isn't there when the stack focuses its root, so it takes focus itself.
    if (root && active()) root.setFocus()
  })
  createEffect(on(active, (on) => on && enter(), { defer: true }))
  createEffect(on(createMemo(themeColorKey), () => !st.loading && build(), { defer: true }))
  onCleanup(() => {
    if (offIncomplete) offIncomplete()
    if (offOwners) offOwners()
  })

  return (
    <view
      ref={root}
      width={1920}
      height={1080}
      color={theme().darkFill('#000000')}
      forwardFocus={() => {
        if (!st.popup || !popupRef) return false
        popupRef.setFocus()
        return true
      }}
      onUp={handle(() => move('up'))}
      onDown={handle(() => move('down'))}
      onLeft={handle(() => move('left'))}
      onRight={handle(() => move('right'))}
      onEnter={handle(enterKey)}
      onBack={handle(() => router.back())}
    >
      <Spinner x={928} y={508} size={64} alpha={st.loading ? 1 : 0} />
      <view alpha={st.loading ? 0 : 1}>
        <text
          fontFamily={hasDisplayFace() ? displayFont('bold') : uiFont('bold')}
          fontSize={39}
          x={36}
          y={hasDisplayFace() ? 35.5 : 37 + 3.5}
          lineHeight={33}
          letterSpacing={displaySpacing()}
          color={titleInk()}
          textShadow={theme().titleGlow || undefined}
        >
          {$L('Recordings')}
        </text>
        <view x={st.track ? st.track.x : 0} y={29.5} width={st.track ? st.track.w : 0} height={48} borderRadius={30} color={theme().os(0.1)} alpha={st.track ? 1 : 0} />
        <view>
          <For each={pills.keys()}>
            {(k) => {
              const p = pills.item(k)
              return (
                <view x={p().x} y={p().y} width={p().w} height={p().h} onPointerOver={() => pointPill(p().i)}>
                  <view
                    width={p().w}
                    height={p().h}
                    borderRadius={30}
                    color={p().on ? theme().accentA(0.7) : p().quiet ? '#00000000' : theme().os(0.1)}
                    alpha={pillOn(p().i) ? 0 : 1}
                  />
                  <view width={p().w} height={p().h} borderRadius={30} color={theme().accent} alpha={pillOn(p().i) ? 1 : 0} />
                  <text fontFamily={font} fontSize={20} x={21} y={p().ty} lineHeight={1} color={p().on || pillOn(p().i) ? theme().onAccent : theme().os(0.8)}>
                    {p().label}
                  </text>
                </view>
              )
            }}
          </For>
        </view>
        <view x={1815} y={30} width={69} height={47} onPointerOver={() => pointPill(3)}>
          <view width={69} height={47} borderRadius={30} color={theme().os(0.1)} alpha={pillOn(3) ? 0 : 1} />
          <view width={69} height={47} borderRadius={30} color={theme().accent} alpha={pillOn(3) ? 1 : 0} />
          <view x={21} y={10} width={27} height={27} src="icons/arrow_back.webp" color={pillOn(3) ? theme().onAccent : theme().os(0.8)} />
        </view>

        <view y={BODY_Y} width={1920} height={BODY_H} clipping>
          <view
            transition={{ y: { duration: 250, easing: 'ease-out' } }}
            y={-st.scrollY}
            width={1920}
            height={st.trackH}
          >
            <view>
              <For each={railTitles.keys()}>
                {(k) => {
                  const rt = railTitles.item(k)
                  return (
                    <text fontFamily={rt().font} fontSize={27} x={90} y={rt().y} lineHeight={33} color={theme().onSurface}>
                      {rt().text}
                    </text>
                  )
                }}
              </For>
            </view>
            <view>
              <For each={lanes.keys()}>
                {(lk) => {
                  const lane = lanes.item(lk)
                  const cards = keyed(() => lane().cards, (c) => c.k)
                  return (
                    <view y={lane().top} width={1920} height={LANE_H} clipping>
                      <view y={CARD_ROOM} width={1920} height={244}>
                        <For each={cards.keys()}>
                          {(k) => {
                            const c = cards.item(k)
                            const on = () => isFocused(c().fk)
                            return (
                              <view
                                transition={{ x: { duration: 250, easing: 'ease-out' }, scale: { duration: 150 }, alpha: { duration: 150 } }}
                                x={c().x}
                                width={300}
                                height={c().h}
                                pivot={0.5}
                                scale={on() ? 1.08 : 1}
                                alpha={on() ? 1 : 0.75}
                                pointerRing={6}
                                onPointerClick={() => pointCard(my.lanes.findIndex((l) => l.k === lk), c().c)}
                              >
                                <view width={300} height={168} borderRadius={6} color={theme().os(0.06)} />
                                <view
                                  x={114}
                                  y={48}
                                  width={72}
                                  height={72}
                                  src={c().icon}
                                  alpha={c().image ? 0 : 1}
                                  color={c().series && on() ? theme().os(0.4) : c().iconColor}
                                />
                                <view x={3} y={3} width={294} height={162} borderRadius={3} src={c().image} textureOptions={COVER} alpha={c().image ? 1 : 0} />
                                <view width={300} height={168} borderRadius={6} color="#00000000" border={ring()} alpha={on() ? 1 : 0} />
                                <view>
                                  <Show when={c().incomplete}>
                                    <IncompleteBadge x={8} y={8} />
                                  </Show>
                                </view>
                                <view x={c().badgeX} y={99}>
                                  <For each={c().badge}>
                                    {(o) => (
                                      <view x={o.x} width={60} height={60}>
                                        <view width={60} height={60} borderRadius={30} color={o.plus ? '#000000cc' : o.color} />
                                        <text fontFamily={fontFor(o.plus || o.initial, 'bold')} fontSize={24} x={30} y={13.5 + cssShift(24)} mountX={0.5} lineHeight={33} color="#ffffff">
                                          {o.plus || o.initial}
                                        </text>
                                        <view width={60} height={60} borderRadius={30} src={o.url || ''} textureOptions={COVER} alpha={o.url ? 1 : 0} />
                                        <view width={60} height={60} borderRadius={30} color="#00000000" border={o.ring ? { width: 3, color: hex(theme().accent) } : { width: 1.5, color: hex(theme().os(0.5)) }} alpha={o.plus ? 0 : 1} />
                                      </view>
                                    )}
                                  </For>
                                </view>
                                <text fontFamily={c().titleFont} fontSize={20} y={176 + c().tShift} lineHeight={33} maxWidth={300} maxLines={1} letterSpacing={displaySpacing()} color={titleInk()} textShadow={theme().titleGlow || undefined}>
                                  {c().title}
                                </text>
                                <text fontFamily={c().subFont} fontSize={16} y={211 + c().sShift} lineHeight={33} maxWidth={300} maxLines={1} color={subInk(theme().os(0.5))}>
                                  {c().sub}
                                </text>
                              </view>
                            )
                          }}
                        </For>
                      </view>
                    </view>
                  )
                }}
              </For>
            </view>
          </view>
        </view>
        <text fontFamily={font} fontSize={21} x={960} y={215 + 2} mountX={0.5} lineHeight={33} color={theme().os(0.5)} alpha={st.emptyText ? 1 : 0}>
          {st.emptyText}
        </text>
      </view>
      <GuidePopup ref={(n) => (popupRef = n)} m={st.popup} alpha={st.popup ? 1 : 0} onPopup={onPopup} />
    </view>
  )
}
