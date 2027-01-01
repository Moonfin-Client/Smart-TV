import $L from '../../services/i18n.js'
import { For, Show, createEffect, createMemo, createSignal, lazy, on, onCleanup, onMount, untrack } from 'solid-js'
import { getRenderer } from '@solidtv/solid'
import { router } from '../../app/router.js'
import { showPageUnder } from '../../app/PageStack.jsx'
import { OverNav } from '../../ui/layers.jsx'
import { getStore } from '../../state/store.js'
import * as settings from '../../state/settings.js'
import { pageTimers } from '../../ui/components/library/pageKit.js'
import { cssShift, fontScale, uiFont, faceDy, textReady, textWidth as uiWidth, themeSpacing } from '../../ui/text.js'
import { hex } from '../../ui/color.js'
import { theme } from '../../ui/theme.js'
import { highMs, perfTier } from '../../ui/tier.js'
import { afterDraw } from '../../ui/afterDraw.js'
import Keyboard from '../../ui/components/Keyboard.jsx'
import { openNativeInput, usesNativeKeyboard } from '../../ui/components/account/nativeInput.js'
import { fontsReady } from '../../ui/components/party/measure.js'
import { reDy, rowLook } from '../../ui/components/settings/faces.js'
import SettingsList from '../../ui/components/settings/SettingsList.jsx'
import OptionsDialog from '../../ui/components/settings/OptionsDialog.jsx'
import ChecklistDialog from '../../ui/components/settings/ChecklistDialog.jsx'
import ClearDataDialog from '../../ui/components/settings/ClearDataDialog.jsx'
import { dp, textWidth } from '../../ui/components/settings/look.js'
import { palette } from '../../ui/components/settings/palette.js'
import { layoutRows, setColumnWidth, COLUMN_W } from '../../ui/components/settings/layoutRows.js'
import { searchBlock } from '../../ui/components/settings/blocks.js'
import { wholeItems } from '../../ui/components/previews/chipRow.js'
import { SETTINGS_SCHEMA, SCHEMA_BY_KEY, KIND, resolve, spotlightIdOf } from './settingsSchema.js'
import { screenEntries, navEntry, toLightning } from './schemaEntries.js'
import { SCENE_BY_KEY, describeRow, sceneOfRow } from './previewRows.js'
import { MIN_QUERY_LENGTH, buildSettingsIndex, matchSettings, resultSpotlightId } from './settingsSearch.js'
import { buildCtx, loadCtx } from './settingsCtx.js'
import { SCREENS, CUSTOM } from './screens/index.js'
import { previewSkips } from './previewSkips.js'
import { rowOptionsBlockedReason } from './rowOptionsBlocked.js'
import { fx, EASE_OUT } from '../../ui/components/settings/fx.js'

// Settings over its live preview. The screen the focused setting changes fills the display, and a
// glass panel on the left holds the search field, the categories in a row and the chosen one's
// screens. The preview's own bar picks the scene and hides the panel, and its card spells the
// setting out.
//
// The screen modules (screens/*.js, settingsCtx.js) call the page through `page` below.

// The previews are most of this screen's code, so they load once the list is up.
const LivePreview = lazy(() => import('../../ui/components/settings/LivePreview.jsx'))

const PANEL = { x: 48, y: 42, h: 996 }
const PANEL_R = 33.39
const PAD = 26.71
const TITLE_FS = dp(21)
const SEARCH = { y: 20, h: 60, max: dp(240) }
const PILL = { x: 14, y: 94, h: 50 }
const PILL_FS = dp(12.5)
const PILL_PAD_X = dp(11)
const PILL_GAP = dp(2)
// The arrow at each end of the categories, and the room it takes from them.
const PILL_ARROW = 44
const PILL_INSET = 54
// The list under the categories, clear of the panel's rounded foot.
const LIST_Y = 154
const LIST_H = PANEL.h - LIST_Y - 16
const ENTER_MS = 160
const LEAVE_MS = 130
const HIDE_MS = 160
const EASE = 'cubic-bezier(0.33, 1, 0.68, 1)'
const TOAST_EASE = 'cubic-bezier(0.25, 0.1, 0.25, 1)'
const FADE_MS = 220
// Longer than the gap between the presses a held key sends.
const PREVIEW_REST_MS = 200
// Longer in a picker, where every choice can be a whole page to build again.
const CHOICE_REST_MS = 350
// The Friends drawer, which is Settings opened on one screen at the right edge.
const DRAWER_W = dp(420)
const DRAWER_R = [dp(16), 0, 0, dp(16)]
const DRAWER_SLIDE = { x: { duration: FADE_MS, easing: EASE }, alpha: { duration: FADE_MS, easing: EASE } }
const SCRIM_FADE = { alpha: { duration: FADE_MS, easing: 'ease' } }

// A picker or checklist is drawn over the screen it was opened from.
const isOverlay = (view) => view.view === 'options' || view.view === 'checklist'

export default function Settings(props) {
  const store = getStore()
  const timer = pageTimers()
  const intervals = []
  // Opened on one screen (the nav's Friends), Settings is a side drawer over the page, with the
  // categories under that screen so Back walks out the usual way.
  const drawer = Boolean(props.initial && SCREENS[props.initial])
  setColumnWidth(drawer ? DRAWER_W : dp(440))
  onCleanup(() => setColumnWidth(dp(440)))
  const colH = drawer ? 1080 : PANEL.h
  const listY = drawer ? 0 : LIST_Y
  const listH = drawer ? 1080 : LIST_H
  const [zone, setZone] = createSignal(drawer ? 'list' : 'pill')
  const [category, setCategoryId] = createSignal('')
  const [stack, setStack] = createSignal([])
  const [rowSid, setRowSid] = createSignal(null)
  const [scene, setScene] = createSignal('home')
  const [hidden, setHidden] = createSignal(false)
  const [trying, setTrying] = createSignal(null)
  const [query, setQueryText] = createSignal('')
  const [enterX, setEnterX] = createSignal(0)
  const [enterMs, setEnterMs] = createSignal(0)
  const [leave, setLeave] = createSignal(null)
  const [leaveX, setLeaveX] = createSignal(0)
  const [leaveMs, setLeaveMs] = createSignal(0)
  const [loaded, setLoaded] = createSignal(0)
  // What the preview draws, which follows the screen once the presses stop.
  const [seen, setSeen] = createSignal(null)
  const [tick, setTick] = createSignal(0)
  const [kbFrom, setKbFrom] = createSignal('')
  const [clearAsk, setClearAsk] = createSignal(null)
  const [toast, setToast] = createSignal(null)
  const [toastY, setToastY] = createSignal(0)
  const [toastAlpha, setToastAlpha] = createSignal(0)
  const [toastMs, setToastMs] = createSignal(0)
  const [fontsIn, setFontsIn] = createSignal(false)
  const [shown, setShown] = createSignal(perfTier() === 'low')
  const [closing, setClosing] = createSignal(false)
  let topEl
  let listRef
  let leaveRef
  let optionsRef
  let checklistRef
  let previewRef
  let clearRef
  let kb
  let kbOpts = null
  let lastSid = null
  let chipsFrom = 'list'
  let clearFrom = null
  let toasts = 0

  // The surface the screen modules call. Its methods are added further down, once they're defined.
  const page = { $store: store, $router: router, $setTimeout: timer }
  Object.defineProperties(page, {
    ctx: { get: () => ctx() },
    p: { get: () => p() },
    stack: { get: () => stack() },
    zone: { get: () => zone() },
    current: { get: () => current() },
    loaded: { get: () => untrack(loaded), set: (v) => setLoaded(v) },
  })

  // Widths are estimates until the measuring faces load, so the layouts measure again once they have.
  Promise.all([fontsReady(), textReady()]).then(() => setFontsIn(true))

  const s = () => settings.all()
  const p = createMemo(() => palette())
  const ctx = createMemo(() => buildCtx(page, s(), loaded() + tick()))
  const categories = createMemo(() => {
    const all = s()
    return SETTINGS_SCHEMA.filter((c) => !c.when || c.when({ settings: all })).map((c) => ({ id: c.id, label: resolve(c.label) }))
  })
  const heading = $L('Settings')
  // The title with the search field beside it, and the categories under them. They take the theme's face.
  const top = createMemo(() => {
    fontsIn()
    store.settingsVersion
    let x = 0
    const pill = categories().map((c, i) => {
      const out = { ...c, i, x, w: uiWidth(c.label, PILL_FS, 'bold') + 2 * PILL_PAD_X }
      x += out.w + PILL_GAP
      return out
    })
    const searchW = Math.min(SEARCH.max, COLUMN_W - 2 * PAD - uiWidth(heading, TITLE_FS, 'bold') - dp(16))
    return { pill, pillW: x - PILL_GAP, searchX: COLUMN_W - 20 - searchW, searchW, kids: !!s().kidsModeEnabled }
  })
  const pillCur = () => categories().findIndex((c) => c.id === category())
  const pillRoom = () => COLUMN_W - 2 * PILL.x
  // Categories wider than the panel show between two arrows, whole names only, from the first one shown.
  const pillView = createMemo((before) => {
    const tp = top()
    const inset = tp.pillW > pillRoom() ? PILL_INSET : 0
    const shown = wholeItems(tp.pill, before ? before.first : 0, Math.max(0, pillCur()), pillRoom() - 2 * inset)
    return { ...shown, inset, x: tp.pill[shown.first].x }
  })
  const current = () => {
    const st = stack()
    return st[st.length - 1] || { view: 'category', id: category() }
  }
  const base = () => {
    const st = stack()
    if (!st.length) return { view: 'category', id: category() }
    return isOverlay(st[st.length - 1]) ? st[st.length - 2] || st[0] : st[st.length - 1]
  }

  // The page a category opens on: its one screen when it has only one, else its menu.
  const rootViewFor = (id) => {
    const cat = SETTINGS_SCHEMA.find((c) => c.id === id)
    const c = untrack(ctx)
    const visible = ((cat && cat.subcategories) || []).filter((sub) => sub.menu !== false && (!sub.when || sub.when(c)))
    if (visible.length === 1 && !cat.alwaysMenu) {
      const only = visible[0]
      const label = resolve(only.label, c)
      return only.opensView ? { view: only.opensView, label } : { view: 'subcategory', categoryId: id, subcategoryId: only.id, label }
    }
    return { view: 'category', id }
  }
  const subcategoriesOf = (catId) => {
    const cat = SETTINGS_SCHEMA.find((c) => c.id === catId)
    if (!cat) return []
    const c = ctx()
    return cat.subcategories
      .filter((sub) => sub.menu !== false && (!sub.when || sub.when(c)))
      .map((sub) => ({
        id: sub.id,
        label: resolve(sub.label, c),
        description: resolve(sub.description, c),
        section: resolve(sub.section, c),
        icon: sub.icon,
        opensView: sub.opensView,
      }))
  }
  const searchScreen = () => {
    const q = query().trim()
    const index = buildSettingsIndex(SETTINGS_SCHEMA, ctx(), { resolve, spotlightIdOf })
    const results = q.length >= MIN_QUERY_LENGTH ? matchSettings(index, q) : []
    const entries = results.length
      ? results.map((r) => ({
          type: 'card',
          sid: resultSpotlightId(r),
          result: r,
          title: r.title,
          sub: r.breadcrumb,
          subTone: 'caption',
          icon: r.icon,
          iconStyle: 'tile',
          trail: 'chevron',
        }))
      : [{ type: 'text', k: 'none', text: $L('No settings found') }]
    // The results take the place of the categories, under their root title.
    return { title: $L('Settings'), root: true, entries }
  }
  // The drawer's root: the search field over the categories, or over what a query finds.
  // shortcut: the field scrolls with the list instead of staying under the title. Only a long
  // list of results scrolls, so pin it if that shows up on TVs.
  const categoriesScreen = () => {
    const kids = !!s().kidsModeEnabled
    const head = kids ? [] : [searchBlock('settings-search', { sid: 'settings-search-input', value: query(), live: (text) => setQueryText(text) })]
    if (!kids && query().trim()) {
      const found = searchScreen()
      return { ...found, entries: head.concat(found.entries) }
    }
    const entries = categories().map((cat) => {
      const schema = SETTINGS_SCHEMA.find((c) => c.id === cat.id) || {}
      return navEntry('cat-' + cat.id, cat.label, resolve(schema.description, ctx()), schema.icon, { cat })
    })
    return { title: $L('Settings'), root: true, entries: head.concat(entries) }
  }
  // What a view draws: its title, the title's action and its entries.
  const screenFor = (view) => {
    const c = ctx()
    if (view.view === 'category') {
      const subs = subcategoriesOf(view.id)
      const entries = []
      subs.forEach((sub, i) => {
        if (sub.section && sub.section !== (subs[i - 1] && subs[i - 1].section)) entries.push({ type: 'section', k: 'sec-' + sub.section, text: sub.section })
        entries.push(navEntry('subcat-' + sub.id, sub.label, sub.description, sub.icon, { subcat: sub }))
      })
      const cat = categories().find((x) => x.id === view.id)
      const schemaCat = SETTINGS_SCHEMA.find((x) => x.id === view.id)
      return { title: cat ? cat.label : $L('Settings'), clean: !!(schemaCat && schemaCat.clean), entries }
    }
    if (view.view === 'subcategory') {
      const screen = SCHEMA_BY_KEY[`${view.categoryId}.${view.subcategoryId}`]
      if (!screen) return { title: view.label || '', entries: [] }
      const action = screen.appBarAction
      return {
        title: view.label || resolve(screen.label, c),
        action: action ? action.icon : null,
        clean: !!screen.clean,
        entries: screenEntries(screen.rows, c, p(), (row) => (CUSTOM[row.render] ? CUSTOM[row.render](page, row, c) : null)),
      }
    }
    if (view.view === 'searchResults') return searchScreen()
    if (view.view === 'categories') return categoriesScreen()
    const handler = SCREENS[view.view]
    if (handler) {
      return {
        title: handler.title ? handler.title(page, view) : view.label || '',
        action: handler.action ? handler.action(page, view) : null,
        clean: !!handler.clean,
        entries: handler.entries(page, view) || [],
      }
    }
    return { title: view.label || '', entries: [] }
  }
  const screen = createMemo(() => screenFor(base()))
  // The lit category already names its own page, so only a page with an action keeps its title there.
  const listTitle = () => (!drawer && base() === stack()[0] && !screen().action ? null : screen().title)
  const layout = createMemo(() => {
    fontsIn()
    const st = stack()
    const sc = screen()
    return layoutRows(sc.entries, !st.length || base() === st[0], rowLook(sc.clean))
  })
  // Rebuilds the screen after a change that isn't a setting.
  const refresh = () => setTick(tick() + 1)

  // The saved settings with what an editor holds until it closes laid over them.
  const edited = createMemo(() => {
    tick()
    const view = base()
    const handler = view && SCREENS[view.view]
    const edits = handler && handler.edits && handler.edits(page, view)
    return edits ? { ...s(), ...edits } : s()
  })
  const looking = createMemo(() => ({ sid: rowSid(), trying: trying(), s: edited(), scene: scene() }))
  // Drawing the preview can take longer than the gap between presses, so it waits for a pause and
  // the list never waits on it. The wait starts once the list is drawn, as building the list can
  // take longer than the wait.
  let rest
  let drawn
  const stopNext = () => {
    if (drawn) drawn()
    clearTimeout(rest)
  }
  const showNext = () => {
    stopNext()
    drawn = afterDraw(getRenderer(), () => {
      rest = setTimeout(() => setSeen(looking()), trying() ? CHOICE_REST_MS : PREVIEW_REST_MS)
    })
  }
  createEffect(on(looking, showNext, { defer: true }))
  onCleanup(stopNext)
  const describe = (sid, all) => describeRow(sid, all, ctx(), (base() || {}).returnFocusTo)
  const described = createMemo(() => {
    const { sid, s: all, trying: tr } = seen() || {}
    if (!sid) return null
    const row = describe(sid, all)
    if (!row) return null
    // Judged with the value a picker is trying, as the preview draws it.
    const judged = tr && tr.key === row.key ? { ...all, [row.key]: tr.value } : all
    const blocked = row.key ? rowOptionsBlockedReason(row.key, judged, ctx().hasMultipleServers) : null
    return { ...row, blocked, skipped: !!row.key && previewSkips(row.key, judged, store) }
  })
  const scenes = createMemo(() => {
    const list = ['home', 'details', 'player', 'search']
    const c = ctx()
    if (c.seerr && c.seerr.pluginInfo && c.seerr.pluginInfo.calendarAvailable === true) list.push('calendar')
    if (c.hasLibrary) list.push('library')
    return list
  })
  const tryingHere = () => {
    const row = described()
    const tr = row && seen().trying
    return !!(tr && tr.key === row.key)
  }
  // The value a picker has focus on, which the preview draws before it's saved.
  const tried = createMemo(() => (tryingHere() ? { [seen().trying.key]: seen().trying.value } : null))
  const live = () => {
    const row = described()
    return tryingHere() ? seen().trying.index : row ? row.saved : -1
  }

  // A pushed screen slides in over the one it opened from, on every tier but the lowest.
  const slideIn = () => {
    if (perfTier() === 'low') return
    setEnterMs(0)
    setEnterX(COLUMN_W)
    timer(() => {
      setEnterMs(ENTER_MS)
      setEnterX(0)
    }, 16)
  }
  // The screen being left slides out over the one it goes back to, as a copy.
  const slideOut = () => {
    if (perfTier() === 'low' || !listRef) return
    const sc = screen()
    const lay = layout()
    setLeaveMs(0)
    setLeaveX(0)
    setLeave({ title: sc.title, clean: !!sc.clean, rows: lay.rows, height: lay.height })
    if (leaveRef) {
      leaveRef.setSid(listRef.getSid())
      leaveRef.setActive(true)
      leaveRef.setScroll(listRef.getScroll())
    }
    timer(() => {
      setLeaveMs(LEAVE_MS)
      setLeaveX(COLUMN_W)
    }, 16)
    timer(() => {
      setLeave(null)
      setLeaveMs(0)
      setLeaveX(0)
    }, LEAVE_MS + 40)
  }
  const push = (view) => {
    if (!isOverlay(view)) slideIn()
    setStack([...stack(), view])
    setTrying(null)
    if (!isOverlay(view)) timer(() => focusList(view.focusSid || null), 0)
  }
  const pop = () => {
    const st = stack()
    if (st.length <= 1) {
      if (drawer) close()
      else toPill()
      return
    }
    const popped = st[st.length - 1]
    if (!isOverlay(popped)) {
      const handler = SCREENS[popped.view]
      if (handler && handler.leave) handler.leave(page, popped)
      slideOut()
    }
    setStack(st.slice(0, -1))
    setTrying(null)
    timer(() => focusList(popped.returnFocusTo || null), 0)
  }
  // Back to the category's own page, as Kids Mode going on or off does.
  const resetStack = () => {
    if (drawer) {
      setStack([{ view: 'categories' }])
      focusList(null)
      return
    }
    setStack([rootViewFor(category())])
    toPill()
  }

  const focusZone = () => {
    const z = zone()
    if (z === 'list') focusList()
    else if (z === 'chips' && previewRef) previewRef.setFocus()
    else if (z === 'options' && optionsRef) optionsRef.setFocus()
    else if (z === 'checklist' && checklistRef) checklistRef.setFocus()
    else if (z === 'keyboard' && kb && kbOpts && !usesNativeKeyboard()) kb.setFocus()
    else if (z === 'clear' && clearRef) clearRef.setFocus()
    else if (topEl) topEl.setFocus()
  }
  // Focus on the list, on [sid] when it's there, else where it was or its first row.
  const focusList = (sid, still) => {
    if (!listRef) return
    setZone('list')
    listRef.setFocus()
    listRef.setActive(true)
    if (sid && listRef.stopBySid(sid)) listRef.focusSid(sid, false, still)
    else if (sid && listRef.focusNearest && listRef.focusNearest(sid)) return
    else if (sid === null || !listRef.stopBySid(listRef.getSid())) listRef.focusFirst()
    else listRef.focusSid(listRef.getSid())
  }
  // Focus for a screen whose list came in after it opened, unless the user has moved on by then.
  const landOn = (view, sid) => timer(() => current() === view && zone() === 'list' && focusList(sid), 0)
  const toPill = () => {
    setZone('pill')
    setRowSid('cat-' + category())
    setTrying(null)
    if (topEl) topEl.setFocus()
  }
  // The Magic Remote's cursor focuses the pills, the search field and the list's settings, and OK
  // then uses them (app/pointer.js), but not past a dialog or the keyboard.
  const pointable = () => ['list', 'pill', 'search', 'chips'].indexOf(zone()) >= 0
  const toSearch = () => {
    setZone('search')
    if (topEl) topEl.setFocus()
  }
  const setCategory = (id, force) => {
    if (id === category() && !force) return
    // The drawer has no pill: its categories are a screen of their own.
    if (drawer) return setCategoryId(id)
    setCategoryId(id)
    setTrying(null)
    if (query()) setQueryText('')
    setStack([rootViewFor(id)])
    if (listRef) {
      listRef.setSid('')
      listRef.setScroll(0)
    }
  }

  const onListFocus = (sid, stop) => {
    lastSid = sid
    if (stop && stop.onFocus) stop.onFocus(page)
    // A custom row like Check for Updates has no description, so the inspector clears instead of keeping the last row.
    setRowSid(sid)
    const row = describe(sid, s())
    if (!row) return
    const next = sceneOfRow(row)
    if (next) setScene(next)
  }
  const onListEdge = (dir) => {
    if (drawer) return
    if (dir === 'up') toPill()
    else if (dir === 'right') toChips()
  }
  const stepSlider = (model, dir) => {
    const row = model.row
    const step = row.step
    const now = s()[row.key] == null ? row.min : s()[row.key]
    const next = Math.min(row.max, Math.max(row.min, Math.round((now + dir * step) / step) * step))
    const tidy = Number(next.toFixed(4))
    if (tidy !== now) settings.set(row.key, tidy)
  }
  const onListSide = (sid, dir, stop) => {
    const sider = stop && (stop.side || (stop.row && stop.row.side))
    if (sider && sider(page, dir) !== false) return true
    const view = base()
    const handler = SCREENS[view.view]
    if (handler && handler.side && handler.side(page, sid, dir, stop, view)) return true
    const model = stop && stop.row
    if (model && model.shape === 'slider') {
      stepSlider(model, dir === 'right' ? 1 : -1)
      return true
    }
    // The list moves focus first, and Right that finds nothing in the list goes over to the scene
    // chips through onListEdge.
    return false
  }
  const onListAction = () => {
    const view = base()
    if (view.view === 'subcategory') {
      const sc = SCHEMA_BY_KEY[`${view.categoryId}.${view.subcategoryId}`]
      if (sc && sc.appBarAction) sc.appBarAction.action(ctx())
      return
    }
    const handler = SCREENS[view.view]
    if (handler && handler.onAction) handler.onAction(page, view)
  }
  const openOptions = (picker) => {
    setStack([...stack(), { view: 'options', ...picker }])
    setZone('options')
    const index = Math.max(0, picker.options.findIndex((o) => o.value === picker.value))
    timer(() => {
      if (!optionsRef || zone() !== 'options') return
      optionsRef.setFocus()
      optionsRef.start(index)
    }, 0)
  }
  const onListEnter = (sid, stop) => {
    const view = base()
    const entry = stop && stop.row
    if (stop && stop.press) {
      stop.press(page)
      return
    }
    if (view.view === 'category' && entry && entry.subcat) {
      const sub = entry.subcat
      push(
        sub.opensView
          ? { view: sub.opensView, label: sub.label, returnFocusTo: sid }
          : { view: 'subcategory', categoryId: view.id, subcategoryId: sub.id, label: sub.label, returnFocusTo: sid }
      )
      return
    }
    if (view.view === 'categories' && entry && entry.cat) {
      push({ ...rootViewFor(entry.cat.id), returnFocusTo: sid })
      return
    }
    if ((view.view === 'searchResults' || view.view === 'categories') && entry && entry.result) {
      const r = entry.result
      push({ view: 'subcategory', categoryId: r.categoryId, subcategoryId: r.subcategoryId, label: r.subcategoryLabel, returnFocusTo: sid, focusSid: r.spotlightId })
      return
    }
    const handler = SCREENS[view.view]
    if (handler && handler.enter && handler.enter(page, sid, stop, view)) return
    if (entry && entry.press) {
      entry.press(page)
      return
    }
    const row = entry && entry.row
    if (!row) return
    const c = ctx()
    if (row.disabled && row.disabled(c)) return
    if (row.kind === KIND.TOGGLE) {
      if (row.onToggle) row.onToggle(c)
      else settings.set(row.key, !s()[row.key])
    } else if (row.kind === KIND.OPTION) {
      const options = row.options(c)
      const value = row.value ? row.value(c) : s()[row.key]
      openOptions({
        title: resolve(row.label, c),
        options: options.map((o) => ({
          value: o.value,
          label: o.label,
          hint: row.subtitleOf ? row.subtitleOf(o.value) : '',
          swatch: row.swatchOf ? toLightning(row.swatchOf(o.value)) : null,
          swatchEdge: row.swatchOf && row.swatchEdge ? null : undefined,
        })),
        settingKey: row.key,
        value,
        onSelect: row.onSelect ? (picked) => row.onSelect(c, picked) : null,
        returnFocusTo: sid,
      })
    } else if (row.kind === KIND.NAV) {
      if (row.action) row.action(c)
    } else if (row.kind === KIND.INFO) {
      if (row.onSelect) row.onSelect(c)
    }
  }

  const onOptionFocus = (index) => {
    const cv = current()
    if (cv.view !== 'options' || !cv.settingKey) return
    const option = cv.options[index]
    if (!option) return
    // A picker over part of a setting tries the whole value the choice gives.
    setTrying({ key: cv.settingKey, value: cv.tryValue ? cv.tryValue(option.value) : option.value, index })
    if (SCENE_BY_KEY[cv.settingKey]) setScene(SCENE_BY_KEY[cv.settingKey])
  }
  const applySetting = (key, value) => {
    const c = ctx()
    if (key === 'autoLoginBehavior' && value === 'currentUser') {
      const active = c.activeServer
      settings.update({ autoLoginServerId: (active && active.serverId) || '', autoLoginUserId: (active && active.userId) || '' })
    }
    settings.set(key, value)
    if (key === 'uiLanguage' && c.actions.changeLanguage) c.actions.changeLanguage(value)
  }
  const onOptionPick = (index) => {
    const cv = current()
    const option = cv.options && cv.options[index]
    if (!option) return
    if (cv.onSelect) cv.onSelect(option.value)
    else if (cv.settingKey) applySetting(cv.settingKey, option.value)
    pop()
  }
  const openChecklist = (list) => {
    setStack([...stack(), { view: 'checklist', ...list }])
    setZone('checklist')
    timer(() => {
      if (!checklistRef || zone() !== 'checklist') return
      checklistRef.start(list.options, list.picked || [], list.max, list.sortByLabel)
      checklistRef.setFocus()
    }, 0)
  }
  const onChecklistSave = (picked) => {
    const cv = current()
    if (cv.onSave) cv.onSave(picked)
    pop()
  }

  const toChips = () => {
    if (!previewRef || top().kids) return
    if (zone() !== 'chips') chipsFrom = zone()
    setZone('chips')
    setTrying(null)
    previewRef.setFocus()
  }
  const onLeaveChips = () => {
    if (chipsFrom === 'pill') toPill()
    else if (chipsFrom === 'search') toSearch()
    else focusList(lastSid || null)
  }
  const onToggleHidden = () => {
    setHidden(!hidden())
    if (!hidden()) onLeaveChips()
  }
  const setQuery = (value) => {
    setQueryText(value)
    if (value.trim()) setStack([{ view: 'searchResults' }])
    else setStack([rootViewFor(category())])
  }
  // Where the focused field sits on the stage, for the TV's keyboard to rise over.
  const fieldRect = () => {
    const stop = listRef && listRef.current()
    if (!stop) return { x: 80, y: 250, w: 681, h: 67 }
    const at = drawer ? { x: 1920 - DRAWER_W, y: 0 } : PANEL
    return { x: at.x + stop.x, y: at.y + listY + (listTitle() === null ? 0 : 93.5) + stop.y - listRef.getScroll(), w: stop.w, h: stop.h }
  }
  const onKeyboardChange = (text) => {
    const o = kbOpts
    const value = o && o.maxLength ? String(text).slice(0, o.maxLength) : String(text)
    if (o) o.value = value
    if (o && o.live) o.live(value)
  }
  // Closing hands focus back to the field, and Down out of the TV's own keyboard goes on into the list.
  const onKeyboardClose = (submitted, key) => {
    const o = kbOpts || {}
    const from = kbFrom()
    kbOpts = null
    if (submitted && o.done) o.done(o.value || '')
    if (from === 'search') {
      if (key === 'down') focusList(null)
      else toSearch()
    } else focusList()
  }
  const openNativeKeyboard = () => {
    const o = kbOpts || {}
    setZone('keyboard')
    openNativeInput({
      value: o.value || '',
      password: !!o.secret,
      maxLength: o.maxLength,
      rect: o.rect || fieldRect(),
      onChange: (text) => onKeyboardChange(text),
      onClose: (submitted, key) => onKeyboardClose(submitted, key),
    })
  }
  // Text typed for search and the screens that take it: the TV's own keyboard when Keyboard Style
  // is Native, else the on-screen keyboard. [o] is {value, secret, purpose, maxLength, rect,
  // live(text), done(text)}: live hears every change and done the text when it's submitted.
  const openKeyboard = (o) => {
    setKbFrom(zone())
    kbOpts = { ...o, value: o.value || '' }
    if (usesNativeKeyboard()) {
      openNativeKeyboard()
      return
    }
    setZone('keyboard')
    kb.open({ value: kbOpts.value, purpose: o.purpose || 'text', password: !!o.secret, maxLength: o.maxLength, recents: [] })
    kb.setFocus()
  }

  const openAsk = (ask) => {
    clearFrom = lastSid
    setZone('clear')
    setClearAsk({ ask })
    timer(() => zone() === 'clear' && clearRef && clearRef.setFocus(), 0)
  }
  // A canceled Clear All Data hands focus to the pill, and the other asks hand it back to the row.
  const onClearDataCancel = () => {
    const open = clearAsk()
    setClearAsk(null)
    if (open && open.ask && open.ask.onCancel) open.ask.onCancel()
    if (open && open.ask) focusList(clearFrom || null)
    else if (drawer) focusList(lastSid || null)
    else toPill()
  }
  const onClearDataConfirm = () => {
    const open = clearAsk()
    const ask = open && open.ask
    setClearAsk(null)
    if (ask) {
      focusList(clearFrom || null)
      ask.onConfirm()
      return
    }
    if (SCREENS.clearAllData) SCREENS.clearAllData(page)
  }

  // A message over the bottom of the screen for four seconds. It rises as it fades in and sinks
  // as it fades out.
  const showToast = (text) => {
    const restY = 1080 - 60 - 49.09
    const n = ++toasts
    setToastMs(0)
    setToastAlpha(0)
    setToastY(restY + 16)
    setToast({ text, w: textWidth(text, 18, 'medium') + 56 })
    timer(() => {
      if (n !== toasts) return
      setToastMs(320)
      setToastAlpha(1)
      setToastY(restY)
    }, 16)
    timer(() => {
      if (n !== toasts) return
      setToastMs(680)
      setToastAlpha(0)
      setToastY(restY + 16)
    }, 3320)
    timer(() => {
      if (n === toasts) setToast(null)
    }, 4000)
  }

  // Leaves Settings for wherever it was opened from, fading out over that screen when it's still
  // there to show (a page kept alive).
  const goBack = () => {
    if (!router.back()) {
      store.navSection = 'home'
      router.to('/home')
    }
  }
  const close = () => {
    if (untrack(closing)) return
    store.navVisible = true
    if (perfTier() === 'low' || !showPageUnder(true)) return goBack()
    setClosing(true)
    timer(goBack, FADE_MS)
  }

  Object.assign(page, {
    $setInterval: (fn, ms) => {
      const id = setInterval(fn, ms)
      intervals.push(id)
      return id
    },
    $clearInterval: (id) => clearInterval(id),
    refresh,
    push,
    pop,
    resetStack,
    focusList,
    landOn,
    openOptions,
    openChecklist,
    openKeyboard,
    openClearData: () => openAsk(null),
    openConfirm: (ask) => openAsk(ask),
    showToast,
  })

  // Kids Mode coming or going swaps the categories out from under the one that was open.
  createEffect(
    on(
      categories,
      (list) => {
        if (!list.some((c) => c.id === untrack(category))) setCategory(list[0].id, true)
      },
      { defer: true }
    )
  )

  {
    const first = untrack(categories)
    const id = (first[0] && first[0].id) || 'account'
    setCategoryId(id)
    // Back from the drawer's screen lands on the first category, past the search field over them.
    setStack(drawer ? [{ view: 'categories' }, { view: props.initial, returnFocusTo: 'cat-' + id }] : [rootViewFor(id)])
    setRowSid('cat-' + id)
    // The lowest tier draws the list alone first.
    if (perfTier() === 'low') showNext()
    else setSeen(untrack(looking))
  }

  onMount(() => {
    store.navSection = 'settings'
    // The drawer leaves the nav up under its scrim.
    if (!drawer) store.navVisible = false
    loadCtx(page)
    if (!shown()) {
      // The screen it opened over shows through while it fades in.
      timer(() => {
        if (showPageUnder(true) && !drawer) timer(() => showPageUnder(false), FADE_MS)
        setShown(true)
      }, 16)
    }
    if (drawer) {
      // The page it opened on stays drawn under the scrim the whole time.
      // shortcut: a page that isn't kept alive (Search) is already gone, so the scrim covers the
      // app's background there. Keep the opener alive under the drawer if that shows up on TVs.
      showPageUnder(true)
      timer(() => focusList(null), 0)
      return
    }
    focusZone()
  })
  onCleanup(() => {
    // An ask left open, like a theme preview, ends the way Back would.
    const open = untrack(clearAsk)
    if (open && open.ask && open.ask.onCancel) open.ask.onCancel()
    intervals.forEach(clearInterval)
    if (page._romm && page._romm.timer) clearInterval(page._romm.timer)
    if (typeof page._prefsSub === 'function') page._prefsSub()
    store.navVisible = true
  })

  // The category [dir] over from the chosen one, or false past either end.
  const stepCategory = (dir) => {
    const next = categories()[pillCur() + dir]
    if (!next) return false
    setCategory(next.id)
    setRowSid('cat-' + next.id)
    return true
  }

  // Keys from the top bar and whatever the zones leave.
  const onLeft = () => {
    if (zone() === 'pill') stepCategory(-1)
    return true
  }
  const onRight = () => {
    if (zone() === 'search' || (zone() === 'pill' && !stepCategory(1))) toChips()
    return true
  }
  const onUp = () => {
    if (zone() === 'pill' && !top().kids) toSearch()
    return true
  }
  const onDown = () => {
    if (zone() === 'pill' || (zone() === 'search' && query())) focusList(null)
    else if (zone() === 'search') toPill()
    return true
  }
  const onEnter = () => {
    // The query filters as it's typed.
    if (zone() === 'search') {
      const tp = top()
      openKeyboard({
        value: query(),
        purpose: 'text',
        rect: { x: PANEL.x + tp.searchX, y: PANEL.y + SEARCH.y, w: tp.searchW, h: SEARCH.h },
        live: (text) => setQuery(text),
        done: (text) => setQuery(text),
      })
    }
    return true
  }
  const onBack = () => {
    const z = zone()
    if (z === 'keyboard') {
      if (kb && kbOpts && !usesNativeKeyboard()) kb.close(false)
      else onKeyboardClose(false)
      return true
    }
    if (z === 'pill') {
      close()
      return true
    }
    if (z === 'search') {
      if (query()) setQuery('')
      else toPill()
      return true
    }
    if (z === 'chips') {
      onLeaveChips()
      return true
    }
    if (isOverlay(current())) {
      pop()
      return true
    }
    if (stack().length <= 1) {
      // A query is its own layer to back out of before leaving the screen.
      if (query() && drawer) {
        setQueryText('')
        focusList('settings-search-input')
        return true
      }
      if (query()) {
        setQuery('')
        toSearch()
        return true
      }
      if (drawer) close()
      else toPill()
      return true
    }
    pop()
    return true
  }

  const pillLit = () => (zone() === 'pill' ? pillCur() : -1)
  // The field keeps its focused look while its keyboard is up.
  const searchFocused = () => zone() === 'search' || (zone() === 'keyboard' && kbFrom() === 'search')
  const fade = () => highMs(90)
  const slideMs = () => highMs(300)
  const scrollMs = () => highMs(120)
  const titleFont = () => uiFont('bold')
  const pillFont = () => uiFont('bold')
  const searchFont = () => uiFont()
  const searchSize = () => 22 * fontScale(searchFont())
  const overlayView = () => (isOverlay(current()) ? current() : null)
  // The arrows only show there are more categories that way, and the Magic Remote can click them.
  const pillArrow = (dir) => (
    <view
      x={dir < 0 ? PILL.x : COLUMN_W - PILL.x - PILL_ARROW}
      y={PILL.y + (PILL.h - PILL_ARROW) / 2}
      width={PILL_ARROW}
      height={PILL_ARROW}
      borderRadius={PILL_ARROW / 2}
      color={theme().os(0.12)}
      alpha={!pillView().inset ? 0 : (dir < 0 ? pillView().first > 0 : pillView().last < top().pill.length - 1) ? 1 : 0.35}
      pointerRing
      onPointerClick={() => {
        if (!pointable()) return
        stepCategory(dir)
        if (zone() !== 'pill') toPill()
      }}
    >
      <view x={5} y={5} width={34} height={34} src={dir < 0 ? 'icons/chevron_left.webp' : 'icons/chevron_right.webp'} color={theme().onSurface} />
    </view>
  )
  // The list column: the screen, the copy of the one being left, and the pickers over them.
  const column = () => (
    <view width={COLUMN_W} height={colH}>
      <view y={listY} width={COLUMN_W} height={listH} clipping>
        <SettingsList
          ref={(n) => (listRef = n)}
          onListPointer={(sid) => {
            if (!pointable()) return
            if (zone() !== 'list' || listRef.getSid() !== sid) focusList(sid, true)
          }}
          x={enterX()}
          xMs={enterMs()}
          title={listTitle()}
          root={!drawer || screen().root}
          action={screen().action}
          clean={screen().clean}
          screen={base()}
          rows={layout().rows}
          height={layout().height}
          p={p()}
          fade={fade()}
          slide={slideMs()}
          scrollMs={scrollMs()}
          viewH={listH}
          corners={drawer ? DRAWER_R : undefined}
          clear={!drawer}
          onListFocus={onListFocus}
          onListEnter={onListEnter}
          onListSide={onListSide}
          onListEdge={onListEdge}
          onListAction={onListAction}
        />
        {/* With no fill to cover the screen it goes back to, the panel's copy fades as it leaves. */}
        <SettingsList
          ref={(n) => (leaveRef = n)}
          alpha={leave() && (drawer || !leaveMs()) ? 1 : 0}
          x={leaveX()}
          xMs={leaveMs()}
          title={leave() ? leave().title : ''}
          root={!drawer}
          clean={leave() ? leave().clean : false}
          rows={leave() ? leave().rows : []}
          height={leave() ? leave().height : 0}
          p={p()}
          fade={0}
          slide={0}
          scrollMs={0}
          viewH={listH}
          corners={drawer ? DRAWER_R : undefined}
          clear={!drawer}
        />
      </view>
      <view>
        <Show when={overlayView() && overlayView().view === 'options' ? overlayView() : null} keyed>
          {(view) => (
            <OptionsDialog
              ref={(n) => (optionsRef = n)}
              title={view.title}
              options={view.options}
              current={view.value}
              p={p()}
              colH={colH}
              onOptionFocus={onOptionFocus}
              onOptionPick={onOptionPick}
            />
          )}
        </Show>
      </view>
      <view>
        <Show when={overlayView() && overlayView().view === 'checklist' ? overlayView() : null} keyed>
          {(view) => (
            <ChecklistDialog
              ref={(n) => (checklistRef = n)}
              title={view.title}
              p={p()}
              colH={colH}
              onChecklistSave={onChecklistSave}
              onChecklistCancel={pop}
            />
          )}
        </Show>
      </view>
    </view>
  )
  // Clear All Data and the toast, over everything the page draws.
  const overlays = () => (
    <view>
      <view>
        <Show when={clearAsk()} keyed>
          {(open) => (
            <ClearDataDialog
              ref={(n) => (clearRef = n)}
              ask={open.ask}
              onClearDataCancel={onClearDataCancel}
              onClearDataConfirm={onClearDataConfirm}
            />
          )}
        </Show>
      </view>
      <view>
        <Show when={toast()}>
          {(tt) => (
            <view
              transition={fx('y,alpha', toastMs(), TOAST_EASE)}
              x={960 - tt().w / 2}
              y={toastY()}
              width={tt().w}
              height={49.09}
              borderRadius={12}
              color="#1e1e28f2"
              alpha={toastAlpha()}
            >
              <text fontFamily={uiFont('medium')} fontSize={18} lineHeight={21.09} x={28} y={15.53} color="#ffffffff">
                {tt().text}
              </text>
            </view>
          )}
        </Show>
      </view>
    </view>
  )
  if (drawer) {
    const open = () => shown() && !closing()
    return (
      <view
        width={1920}
        height={1080}
        forwardFocus={() => {
          focusZone()
          return true
        }}
      >
        {/* Over the nav: focus stays inside, and Back walks out. */}
        <OverNav>
          <view width={1920} height={1080} onLeft={() => true} onRight={() => true} onUp={() => true} onDown={() => true} onEnter={() => true} onBack={onBack}>
            <view transition={SCRIM_FADE} width={1920 - DRAWER_W} height={1080} color="#0000008a" alpha={open() ? 1 : 0} />
            <view transition={DRAWER_SLIDE} x={open() ? 1920 - DRAWER_W : 1920} width={DRAWER_W} height={1080} alpha={open() ? 1 : 0}>
              <view width={DRAWER_W} height={1080} borderRadius={DRAWER_R} color={p().page} />
              {column()}
            </view>
            {overlays()}
          </view>
        </OverNav>
        <Keyboard
          ref={(n) => (kb = n)}
          overlay
          onKeyboardChange={(text) => onKeyboardChange(text)}
          onKeyboardClose={(submitted) => onKeyboardClose(submitted)}
          onKeyboardNative={() => openNativeKeyboard()}
        />
      </view>
    )
  }
  return (
    <view
      width={1920}
      height={1080}
      color={theme().page}
      transition={fx('alpha', shown() ? FADE_MS : 0, 'ease')}
      alpha={shown() && !closing() ? 1 : 0}
      forwardFocus={() => {
        focusZone()
        return true
      }}
      onLeft={onLeft}
      onRight={onRight}
      onUp={onUp}
      onDown={onDown}
      onEnter={onEnter}
      onBack={onBack}
    >
      <view>
        {/* Kids Mode has no preview, so the full app's rows don't show through. */}
        <Show when={seen() && !top().kids}>
          <LivePreview
            ref={(n) => (previewRef = n)}
            left={PANEL.x + COLUMN_W}
            top={PANEL.y}
            bottom={PANEL.y + PANEL.h}
            scenes={scenes()}
            scene={scene()}
            drawnScene={seen().scene}
            settings={seen().s}
            row={described()}
            live={live()}
            tryingHere={tryingHere()}
            tried={tried()}
            accent={p().accent}
            glass={p().glass}
            hidden={hidden()}
            multiServer={ctx().hasMultipleServers}
            onPickScene={setScene}
            onLeaveChips={onLeaveChips}
            onToggleHidden={onToggleHidden}
            onPointerChips={toChips}
          />
        </Show>
      </view>

      <view x={PANEL.x - (hidden() ? PAD : 0)} y={PANEL.y} width={COLUMN_W} height={PANEL.h} alpha={hidden() ? 0 : 1} transition={fx('x,alpha', highMs(HIDE_MS), EASE_OUT)}>
        <view width={COLUMN_W} height={PANEL.h} borderRadius={PANEL_R} color={p().glass} border={{ width: 1, color: hex(theme().os(0.14)) }} />
        <view ref={(n) => (topEl = n)} width={COLUMN_W} height={LIST_Y}>
          <text
            fontFamily={titleFont()}
            fontSize={TITLE_FS}
            lineHeight={33}
            x={PAD}
            y={SEARCH.y + (SEARCH.h - 33) / 2 + cssShift(TITLE_FS) + faceDy(TITLE_FS, false, titleFont())}
            letterSpacing={themeSpacing()}
            color={theme().onSurface}
          >
            {heading}
          </text>
          <view
            x={top().searchX}
            y={SEARCH.y}
            width={top().searchW}
            height={SEARCH.h}
            alpha={top().kids ? 0 : 1}
            onPointerOver={() => pointable() && zone() !== 'search' && toSearch()}
          >
            <view width={top().searchW} height={SEARCH.h} borderRadius={SEARCH.h / 2} color={searchFocused() ? p().tileFocusFill : p().surfaceVariant} />
            <view x={18} y={13} width={34} height={34} src="icons/settings/search.webp" color={searchFocused() ? p().onButtonFocused : p().caption} />
            <text
              fontFamily={searchFont()}
              fontSize={searchSize()}
              lineHeight={33}
              letterSpacing={themeSpacing() || 0.42}
              x={64}
              y={(SEARCH.h - 33) / 2 + 2 + reDy(22, searchSize(), searchFont())}
              maxWidth={Math.max(1, top().searchW - 84)}
              maxLines={1}
              color={query() ? (searchFocused() ? p().onButtonFocused : p().onSurface) : searchFocused() ? p().soft : p().os55}
            >
              {query() || $L('Search settings')}
            </text>
          </view>
          {pillArrow(-1)}
          {pillArrow(1)}
          <view x={PILL.x + pillView().inset} y={PILL.y} width={pillRoom() - 2 * pillView().inset} height={PILL.h} clipping>
            <view x={-pillView().x} width={top().pillW} height={PILL.h} transition={fx('x', scrollMs(), EASE_OUT)}>
              <For each={top().pill}>
                {(it) => (
                  <view
                    onPointerOver={() => {
                      if (!pointable()) return
                      const c = categories()[it.i]
                      if (c) setCategory(c.id)
                      if (zone() !== 'pill') toPill()
                    }}
                    x={it.x}
                    width={it.w}
                    height={PILL.h}
                    alpha={it.i < pillView().first || it.i > pillView().last ? 0 : 1}
                    transition={fx('alpha', scrollMs(), EASE_OUT)}
                    borderRadius={PILL.h / 2}
                    color={it.i === pillLit() ? theme().onSurface : it.id === category() ? p().accent : '#00000000'}
                  >
                    <text
                      fontFamily={pillFont()}
                      fontSize={PILL_FS}
                      lineHeight={33}
                      x={PILL_PAD_X}
                      y={(PILL.h - 33) / 2 + cssShift(PILL_FS) + faceDy(PILL_FS, false, pillFont())}
                      letterSpacing={themeSpacing()}
                      color={it.i === pillLit() ? theme().page : it.id === category() ? theme().onAccent : theme().os(0.78)}
                    >
                      {it.label}
                    </text>
                  </view>
                )}
              </For>
            </view>
          </view>
        </view>
        {column()}
      </view>

      {overlays()}
      <Keyboard
        ref={(n) => (kb = n)}
        overlay
        onKeyboardChange={(text) => onKeyboardChange(text)}
        onKeyboardClose={(submitted) => onKeyboardClose(submitted)}
        onKeyboardNative={() => openNativeKeyboard()}
      />
    </view>
  )
}
