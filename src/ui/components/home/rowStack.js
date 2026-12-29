// What a page hosting Home's rows (Home, Seerr's Discover) shares: the rows shaped in their looks,
// the backdrop a focused title shows, and the card previews.
import { batch, createEffect, createMemo, createSignal, on, onCleanup, untrack } from 'solid-js'
import { homeLook, rowBox } from './look.js'
import { shapeRow } from './cards.js'
import { shapeTileRow, tileRowBox } from './tileCards.js'
import { shapeWatchingRow, watchingRowBox } from './WatchingNowRow.jsx'
import { createCardPreview } from './cardPreview.js'
import { rowPeekHeight } from './rowPeek.js'
import { rowSettings, rowTypeId, showsBand } from '../../../utils/homeRowTypes.js'
import { getBackdropId, getBackdropTag, getImageUrl } from '../../../utils/helpers.js'
import { mediaPreviewMode } from '../../../utils/mediaPreviewMode.js'
import { api, getServerUrl } from '../../../services/jellyfinApi.js'
import { mediaPreviewAllowedOnDevice } from '../../../services/mediaPreviewSource.js'
import { getDeviceCapabilities } from '../../../services/deviceProfile.js'
import * as gamesApi from '../../../services/gamesApi.js'
import * as cache from '../../../state/browseCache.js'
import * as settings from '../../../state/settings.js'
import { holdScreensaver } from '../../../state/shell/idle.js'
import { shell } from '../../../state/shell/shellState.js'
import { getPlatform, isLegacyTizen } from '../../../platform.js'

// The backdrop a focused title shows behind the rows, none with Home's backdrop turned off.
export const backdropFor = (it) => {
  if (!it || settings.all().showHomeBackdrop === false) return ''
  if (it._externalBackdropUrl) return it._externalBackdropUrl
  if (it.isGame) return gamesApi.gameThumbUrl(it._library && it._library.Id, it.id, 'snap') || ''
  const target = it.Type === 'Genre' && it._representative ? it._representative : it
  const id = getBackdropId(target)
  return id ? getImageUrl(target._serverUrl || getServerUrl(), id, 'Backdrop', { maxWidth: 1280, quality: 80, tag: getBackdropTag(target) }) : ''
}

// Where the rows sit under Classic's info area, keeping the top navbar's 130px clearance.
export const infoBand = (left) => ({ y: 461, h: 619, padTop: left ? 0 : 130, pin: left ? 0 : 20 })

// How much of [row], Home's first, shows along the bottom of a bar drawn as [style].
export const barPeek = (row, s, rt, style) =>
  row ? rowPeekHeight({ ...rowSettings(s, rt, rowTypeId(row)), featuredBarStyle: style }, { ...row, type: row.type === 'poster' ? 'portrait' : row.type }) : 0

// Where the rows sit while the bar is up: below it, or along the bottom of it by [peek].
export const barBand = (style, share, peek, left) => {
  // A tree's bar takes its share of the screen, and a peeking row's cards meet its bottom edge
  if (share < 1) {
    const y = Math.round(share * 1080) - peek
    return { y, h: 1080 - y, padTop: 0, pin: peek ? 0 : 40 }
  }
  if (peek) return { y: 1080 - peek, h: peek, padTop: 0, pin: 0 }
  if (style === 'banner') return { y: 556, h: 524, padTop: 0, pin: 0 }
  if (style === 'aya') {
    const y = left ? 766 : 856
    return { y, h: 1080 - y, padTop: 0, pin: 40 }
  }
  return { y: 1080, h: 1080, padTop: 0, pin: 40 }
}
export const barRowsMargin = (style, peek) => (peek || style === 'banner' ? 0 : 40)
export const sameBand = (a, b) => a.y === b.y && a.h === b.h && a.padTop === b.padTop && a.pin === b.pin

const BACKDROP_SETTLE_MS = 250

// A focused card's title goes to the info area when its row shows it, and otherwise to the
// backdrop once focus stops moving. Returns focus(item, band, detail).
export const createBackdropFocus = (setItem) => {
  let timer = null
  onCleanup(() => clearTimeout(timer))
  return (item, band, detail) => {
    clearTimeout(timer)
    if (band && detail) return detail.focusItem(item)
    // A title the info area still has on its way from a band row would replace this backdrop.
    if (detail) detail.cancel()
    timer = setTimeout(() => setItem(item), BACKDROP_SETTLE_MS)
  }
}

// The look for a row's settings, one per row style, built again when the page's look changes.
export const createRowLooks = (look) =>
  createMemo(() => {
    look()
    const looks = {}
    return (st) => {
      const k = st.homeRowsStyle + '|' + st.homeRowOverlay
      return looks[k] || (looks[k] = homeLook(st))
    }
  })

// Each row's cards for the look they were built in, so a section landing doesn't rebuild every row.
const shapedRows = new WeakMap()

// [rows] with their cards and boxes, each drawn in its own type's look from settings [s] and row
// types [rt]. A page that keeps every row to All rows passes row types without per-row entries.
export const shapeRows = (rows, s, rt, lookOf) =>
  rows.map((r) => {
    const id = rowTypeId(r)
    const st = rowSettings(s, rt, id)
    const L = lookOf(st)
    const kept = shapedRows.get(r)
    if (kept && kept.look === L) return kept.row
    const tiles = r.isTileRow || r.isGameRow
    const watching = r.isWatchingNowRow
    const row = tiles ? shapeTileRow(r, L, st) : watching ? shapeWatchingRow(r, L, st) : r.isPlaceholder ? { ...r, cards: [], seeAll: null } : shapeRow(r, L, st)
    row.box = tiles ? tileRowBox(row, st) : watching ? watchingRowBox(row, L) : rowBox(row, L, st)
    row.look = L
    row.band = showsBand(rt, id)
    shapedRows.set(r, { look: L, row })
    return row
  })

// The rows' card previews. They follow the setting and the device gate, and stop whenever `shown()`
// turns false, the screensaver comes up or the app goes to the background. `previewKey()` is the
// card playing ('rowKey|cardKey') and `cardHole()` its art's rect, cleared so the video shows.
export const createRowPreview = (shown) => {
  const [previewKey, setPreviewKey] = createSignal('')
  const [cardHole, setCardHole] = createSignal(null)
  const platform = getPlatform()
  let webosVersion = null
  let focus = ''
  const preview = createCardPreview({
    getSettings: () => settings.all(),
    api,
    platform,
    onPhase: (key, phase, rect) => {
      const playing = phase === 'playing'
      const r = playing && rect && rect()
      batch(() => {
        setPreviewKey(playing ? key : '')
        // On whole pixels, or the bands around it leave a seam where the video shows.
        setCardHole(r ? { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.w), h: Math.round(r.h), r: r.r } : null)
      })
    },
    onActive: (on) => holdScreensaver('preview', on),
  })
  const sync = () => {
    const st = settings.all()
    const allowed = mediaPreviewAllowedOnDevice({ platform, legacyTizen: isLegacyTizen(), webosVersion, performanceMode: st.performanceMode })
    preview.setEnabled(mediaPreviewMode(st) !== 'off' && allowed && untrack(shown) && !cache.appHidden() && !shell.saver && !shell.timesUp)
    preview.setAudioEnabled(st.previewAudioEnabled !== false)
  }
  if (platform === 'webos') {
    getDeviceCapabilities()
      .then((caps) => {
        webosVersion = caps && typeof caps.webosVersion === 'number' ? caps.webosVersion : null
        sync()
      })
      .catch(() => {})
  }
  createEffect(on(shown, sync))
  createEffect(on([() => shell.saver, () => shell.timesUp, () => settings.all()], sync, { defer: true }))
  const offVisible = cache.watchAppVisible((hidden) => {
    if (hidden) preview.stop('hidden')
    sync()
  })
  onCleanup(() => {
    offVisible()
    preview.stop('unmount')
  })
  const onCardPreview = (rowKey, card, rect) => {
    if (card) {
      focus = `${rowKey}|${card.key}`
      preview.schedule(focus, card.raw, rect)
    } else if (focus && focus.indexOf(rowKey + '|') === 0) {
      preview.cancel(focus)
    }
  }
  return { previewKey, cardHole, onCardPreview, stop: (why) => preview.stop(why) }
}
