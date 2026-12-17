import $L from '../../services/i18n.js'
import { For, Show, batch, createEffect, createMemo, createSignal, on, onCleanup, onMount } from 'solid-js'
import Spinner from '../../ui/components/Spinner.jsx'
import SeerrPill, { pillWidth } from '../../ui/components/seerr/SeerrPill.jsx'
import HomeRows from '../../ui/components/home/HomeRows.jsx'
import DetailSection from '../../ui/components/home/DetailSection.jsx'
import StackBackdrop from '../../ui/components/home/StackBackdrop.jsx'
import { homeLook } from '../../ui/components/home/look.js'
import { backdropFor, createBackdropFocus, createRowLooks, createRowPreview, infoBand, sameBand, shapeRows } from '../../ui/components/home/rowStack.js'
import { uiFont, cssShift } from '../../ui/text.js'
import { theme } from '../../ui/theme.js'
import { focusNav } from '../../app/focus.js'
import { router } from '../../app/router.js'
import { getStore } from '../../state/store.js'
import * as settings from '../../state/settings.js'
import { checkSeerr, seerrState } from '../../state/seerr.js'
import { loadHomeSection, pageRow } from '../../state/homeRows.js'
import * as seerrApi from '../../services/seerrApi.js'
import { isSupportedSlider, loadDiscoverSliders, sliderRow } from '../../utils/seerrSliders.js'
import { allRowsBand, rowTypesOf } from '../../utils/homeRowTypes.js'
import { openSeerrCard } from './seerrModels.js'

// Seerr's Discover draws its own rows, then the sliders a Seerr admin set up, as Home's rows in the
// All rows look, with the Search and Requests pills at the top right. Up from the first row reaches
// the pills, and Up from the pills the navbar.

// Home's Seerr sections, in Discover's order.
const SECTIONS = [
  'seerr_shortcuts', 'seerr_recent_requests', 'seerr_watchlist', 'seerr_recently_added', 'seerr_trending', 'seerr_popular_movies',
  'seerr_movie_genres', 'seerr_upcoming_movies', 'seerr_studios', 'seerr_popular_series', 'seerr_series_genres', 'seerr_upcoming_series',
  'seerr_networks',
]

// Where the pills sit at 1920 and where the rows start under them. The left rail lets both sit
// higher. Classic rows with details sit under the info area, where Home puts them.
const TOP_NAV_LAYOUT = { pillsTop: 139, rowsTop: 212 }
const SIDEBAR_LAYOUT = { pillsTop: 47, rowsTop: 120 }

// The pill count stays for a minute across visits, so coming back doesn't refetch it.
let cachedBadge = { count: 0, at: 0 }
const BADGE_TTL_MS = 60000
const CHECK_GRACE = 300

export default function Discover(props) {
  const store = getStore()
  const [rows, setRows] = createSignal([])
  const [loading, setLoading] = createSignal(true)
  const [enabled, setEnabled] = createSignal(true)
  const [authenticated, setAuthenticated] = createSignal(true)
  // The spinner waits CHECK_GRACE for the Seerr check, so an unconfigured setup doesn't flash it
  // before its notice, and then shows anyway.
  const [checked, setChecked] = createSignal(false)
  const [checkSlow, setCheckSlow] = createSignal(false)
  // 'rows' or 'pills', where focus goes when the page takes it.
  const [zone, setZone] = createSignal('rows')
  const [inPage, setInPage] = createSignal(false)
  const [pillCur, setPillCur] = createSignal(0)
  const [backItem, setBackItem] = createSignal(null)
  const [badge, setBadge] = createSignal(cachedBadge.count)
  const noticeFont = uiFont()
  const paging = {}
  let alive = true
  let root
  let list
  let detail
  let checkTimer = null
  onCleanup(() => {
    alive = false
    clearTimeout(checkTimer)
  })

  // Every row follows All rows, so a type, details or image type a row has on Home doesn't carry over.
  const s = props.page.whenDrawn(() => ({ ...settings.all(), homeRowImageTypes: {} }))
  const look = props.page.whenDrawn(() => homeLook(s()))
  const rowTypes = createMemo(() => ({ all: rowTypesOf(s()).all, rows: {} }))
  const rowLooks = createRowLooks(look)
  const shaped = props.page.whenDrawn(() => shapeRows(rows(), s(), rowTypes(), rowLooks()))
  const L = () => (look().left ? SIDEBAR_LAYOUT : TOP_NAV_LAYOUT)
  const hasBand = () => allRowsBand(rowTypes())
  const band = createMemo(
    () => (hasBand() ? infoBand(look().left) : { y: L().rowsTop, h: 1080 - L().rowsTop, padTop: 0, pin: 0 }),
    undefined,
    { equals: sameBand },
  )
  const rowPreview = createRowPreview(() => props.page.active() && zone() === 'rows')
  const backdrop = () => backdropFor(backItem())
  const showRows = () => !loading() && shaped().length > 0

  const pills = createMemo(() => {
    const labels = [
      { id: 'search', label: $L('Search'), icon: 'search', badge: 0 },
      { id: 'requests', label: $L('Requests'), icon: 'moveToInboxOutlined', badge: badge() },
    ]
    let right = 1920 - 40
    const placed = []
    for (let i = labels.length - 1; i >= 0; i--) {
      const w = pillWidth(labels[i].label, labels[i].badge)
      right -= w
      placed.unshift({ ...labels[i], x: right, i })
      right -= 17
    }
    return placed
  })
  const showPills = () => !loading() && enabled() && authenticated()
  // With the top navbar the info area's title shares its line with the pills, so it stops short of them.
  const titleRight = () => (look().left || !showPills() ? 60 : 1920 - pills()[0].x + 24)
  const notice = () => {
    if (!enabled()) return { a: $L('Seerr is not enabled.'), b: $L('Go to Settings to configure Seerr.') }
    if (!authenticated()) return { a: $L('Seerr is not authenticated.'), b: $L('Go to Settings to log in to Seerr.') }
    if (!loading() && !showRows()) return { a: $L('No content found'), b: '' }
    return null
  }

  const loadBadge = async (userRead) => {
    if (Date.now() - cachedBadge.at < BADGE_TTL_MS) return setBadge(cachedBadge.count)
    const u = await userRead
    const perms = u && u.permissions
    let count = 0
    if (seerrApi.canManageRequests(perms)) count += await seerrApi.getRequestCount().then((c) => (c && c.pending) || 0).catch(() => 0)
    if (seerrApi.canManageIssues(perms)) count += await seerrApi.getIssueCount().then((c) => (c && c.open) || 0).catch(() => 0)
    cachedBadge = { count, at: Date.now() }
    if (alive) setBadge(count)
  }

  // The sliders a Seerr admin set up, two at a time after Discover's own rows. A missing or failing
  // endpoint leaves them out.
  const loadSliders = async (ctx) => {
    const sliders = await loadDiscoverSliders({ force: true })
      .then((all) => all.filter(isSupportedSlider))
      .catch(() => [])
    for (let i = 0; i < sliders.length && alive; i += 2) {
      const group = sliders.slice(i, i + 2).map((slider) => sliderRow(slider))
      const got = await Promise.all(group.map((section) => loadHomeSection(section, ctx)))
      if (alive) setRows(rows().concat(...got))
    }
  }

  const load = async () => {
    checkTimer = setTimeout(() => setCheckSlow(true), CHECK_GRACE)
    const seerr = await checkSeerr(!seerrState().available)
    clearTimeout(checkTimer)
    if (!alive) return
    batch(() => {
      setEnabled(!!seerr.enabled)
      setAuthenticated(!!seerr.authenticated)
      setChecked(true)
    })
    if (!seerr.available) {
      setLoading(false)
      return
    }
    // The badge and the rows read the same account.
    const ctx = { s: settings.all(), tried: true, seerr: Promise.resolve(seerr), seerrUser: seerrApi.getUser().catch(() => null), withoutDiscover: true }
    loadBadge(ctx.seerrUser)
    const got = await Promise.all(SECTIONS.map((id) => loadHomeSection({ id }, ctx)))
    if (!alive) return
    batch(() => {
      setRows([].concat(...got))
      setLoading(false)
      setZone('rows')
    })
    setTimeout(() => alive && props.page.active() && focusZone(), 0)
    loadSliders(ctx)
  }

  // A row near its last cards reads its next page (utils/rowPaging.js). A failed read keeps the
  // row's hasMore, so the next focus near the end tries again.
  const onRowLoadMore = (key) => {
    const r = rows().find((x) => x.key === key)
    if (!r || !r.hasMore || typeof r.readHead !== 'function' || paging[key]) return
    paging[key] = true
    pageRow(r)
      .then((next) => {
        delete paging[key]
        if (alive) setRows(rows().map((x) => (x === r ? next : x)))
      })
      .catch((e) => {
        delete paging[key]
        console.warn('[seerr] more of', key, 'failed', e)
      })
  }
  const backdropFocus = createBackdropFocus(setBackItem)
  const onRowFocus = (card) => backdropFocus(card.raw, hasBand(), detail)
  const onRowSelect = (card) => {
    rowPreview.stop('select')
    openSeerrCard(router, card.raw || {})
  }
  const openPill = (id) => {
    if (id === 'search') router.to('/search', { preferRequests: true })
    else router.to('/seerr/requests', { tab: 'requests' })
  }

  const focusZone = () => {
    if (zone() === 'rows' && list && showRows()) list.setFocus()
    else if (root) root.setFocus()
  }
  const toRows = () => {
    setZone('rows')
    if (list && showRows()) list.focusRow(0)
  }

  createEffect(on(props.page.active, (a) => a && (store.navSection = 'seerr')))
  onMount(() => {
    store.navSection = 'seerr'
    focusZone()
    load()
  })

  return (
    <view
      ref={root}
      width={1920}
      height={1080}
      onFocusChanged={setInPage}
      // The rows the Magic Remote's cursor focuses take over from the pills (app/pointer.js).
      onPointerFocus={(n) => {
        for (let p = n; p; p = p.parent) if (list && p === list) setZone('rows')
        return false
      }}
      forwardFocus={() => {
        if (zone() !== 'rows' || !list || !showRows()) return false
        list.setFocus()
        return true
      }}
      // The rows handle Up between themselves, and Up from the first one lands on Requests.
      onUp={() => {
        if (zone() === 'rows' && showPills()) {
          batch(() => {
            setZone('pills')
            setPillCur(pills().length - 1)
          })
          focusZone()
          return true
        }
        return focusNav()
      }}
      onDown={() => {
        if (zone() === 'pills') toRows()
        return true
      }}
      onLeft={() => {
        if (zone() === 'pills' && pillCur() > 0) {
          setPillCur(pillCur() - 1)
          return true
        }
        if (look().left) return focusNav()
        return true
      }}
      onRight={() => {
        if (zone() === 'pills' && pillCur() < pills().length - 1) setPillCur(pillCur() + 1)
        return true
      }}
      onEnter={() => {
        if (zone() === 'pills' && showPills()) openPill(pills()[pillCur()].id)
        return true
      }}
      // Back below the first row returns the list to it before it leaves.
      onBack={() => {
        if (zone() === 'rows' && list && list.cur() > 0) {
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
        hole={rowPreview.cardHole()}
      />
      <view>
        <Show when={hasBand() && showRows()}>
          <DetailSection ref={(n) => (detail = n)} visible left={look().left} titleRight={titleRight()} onFocusedItemChange={setBackItem} />
        </Show>
      </view>
      <view>
        <Show when={showRows()}>
          <HomeRows
            ref={(n) => (list = n)}
            rows={shaped()}
            look={look()}
            band={band()}
            firstMargin={hasBand() ? 40 : 0}
            preview={rowPreview.previewKey()}
            onRowFocus={onRowFocus}
            onRowSelect={onRowSelect}
            onRowLoadMore={onRowLoadMore}
            onCardPreview={rowPreview.onCardPreview}
          />
        </Show>
      </view>

      <view
        // The Magic Remote's cursor focuses a pill, and OK then opens it (app/pointer.js).
        onPointerChildOver={(i) => {
          if (zone() !== 'pills') {
            setZone('pills')
            focusZone()
          }
          if (pillCur() !== i) setPillCur(i)
        }}
      >
        <Show when={showPills()}>
          <For each={pills()}>
            {(p) => (
              <SeerrPill
                x={p.x}
                y={L().pillsTop}
                label={p.label}
                icon={p.icon}
                badge={p.badge}
                focused={inPage() && zone() === 'pills' && pillCur() === p.i}
                ring={theme().focus}
              />
            )}
          </For>
        </Show>
      </view>
      <view>
        <Show when={loading() && enabled() && authenticated() && (checked() || checkSlow())}>
          <Spinner x={924} y={504} size={72} />
        </Show>
      </view>
      <view>
        <Show when={notice()}>
          {(n) => (
            <view>
              <text x={960} y={532 - 41 + cssShift(24)} mountX={0.5} fontFamily={noticeFont} fontSize={24} lineHeight={33} color={theme().os(0.7)}>
                {n().a}
              </text>
              <text x={960} y={532 + 8 + cssShift(24)} mountX={0.5} fontFamily={noticeFont} fontSize={24} lineHeight={33} color={theme().os(0.7)}>
                {n().b}
              </text>
            </view>
          )}
        </Show>
      </view>
    </view>
  )
}
