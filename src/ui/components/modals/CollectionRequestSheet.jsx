import $L from '../../../services/i18n.js'
import { For, Show, createEffect, createMemo, createSignal, on, onCleanup } from 'solid-js'
import { Icons, Rects, Texts, oneLine } from './draw.jsx'
import { keyed } from '../library/pageKit.js'
import { fontFor, uiFont } from '../../text.js'
import { theme } from '../../theme.js'
import { hex } from '../../color.js'
import { lineCount } from '../player/look.js'
import { advancedLayout, moveFocus, pickerDialog } from '../seerr/SeerrDialogLayout.js'
import { advancedRows, resolveAdvanced } from '../seerr/SeerrDialogModels.js'
import { toast } from '../../../state/store.js'
import * as seerrApi from '../../../services/seerrApi.js'
import { focusScrollFor } from '../../../pages/Seerr/browseGrid.js'
import { firstSelectable, sheetLayout } from '../../../pages/Seerr/collectionParts.js'

// The Request Collection sheet: every part it can take ticked, a 4K switch, Advanced Options (the
// Radarr server, profile and folder) for a viewer allowed to pick them, and the quota. `request` is
// { parts, permissions, quota, servers } from the collection's Seerr overlay (pages/Details/seerr.js).
// onSheetDone() runs once requests went out, and onSheetClose() when it closes.
const NO_PICKS = { serverId: null, profileId: null, rootFolderId: null }
const NONE = []
// The dialog's body sits under its title and line, and keeps 33px of padding under it.
const BODY_TOP = 108
const BODY_MAX = 1000 - BODY_TOP - 34.4

export default function CollectionRequestSheet(props) {
  const req = () => props.request || { parts: [], permissions: null, quota: null, servers: null }
  const parts = () => req().parts
  const quota = () => req().quota
  const canUse4k = () => seerrApi.canRequest4kMovies(req().permissions)
  const titleFont = uiFont('bold')
  const bodyFont = uiFont()
  const buttonFont = uiFont('bold')
  const sheetTitle = $L('Request Collection')
  let alive = true
  let spinner
  onCleanup(() => (alive = false))

  const servers = req().servers
  const advancedState = servers ? { loading: true, servers: null } : null
  const [sheet, setSheet] = createSignal({
    is4k: false, selected: firstSelectable(parts(), false, quota()), focusId: 'all', listScroll: 0, bodyScroll: 0, busy: false,
    advanced: advancedState, picks: NO_PICKS, expanded: false, picker: null,
  })
  // Each opening loads the servers' profiles and folders again.
  if (servers) {
    Promise.all(servers.map((sv) => seerrApi.getRadarrServerDetails(sv.id))).catch(() => null).then((list) => {
      const s = sheet()
      if (!alive || s.advanced !== advancedState) return
      setSheet({ ...s, advanced: { loading: false, servers: list } })
    })
  }

  // Where the request goes: the viewer's picks, with each server's defaults filling the rest.
  const resolved = createMemo(() => {
    const s = sheet()
    return resolveAdvanced(s.advanced && s.advanced.servers, s.picks, { is4k: !!s.is4k })
  })
  const advanced = createMemo(() => {
    const s = sheet()
    if (!s.advanced) return null
    const a = { expanded: s.expanded, loading: s.advanced.loading, rows: s.advanced.loading ? [] : advancedRows(s.advanced.servers, resolved()) }
    return { ...advancedLayout({ t: theme(), a, w: 652.4, focusId: s.picker ? null : s.focusId }), rows: a.rows }
  })
  const advSpin = () => {
    const sp = advanced() && advanced().spinners[0]
    return sp ? { x: sp.x, y: sp.y, w: sp.size, h: sp.size } : null
  }
  // The option list a selector row opens, over the sheet.
  const picker = createMemo(() => {
    const p = sheet().picker
    return p ? pickerDialog({ t: theme(), title: p.title, labels: p.labels, selectedIndex: p.selected, focusId: p.focus }) : null
  })
  const layout = createMemo(() => {
    const s = sheet()
    return sheetLayout({
      parts: parts(),
      is4k: s.is4k,
      selected: s.selected,
      quota: quota(),
      canUse4k: canUse4k(),
      wraps: (label, trailing) => lineCount(label, 23.37, 'regular', trailing ? 468 : 567),
      advanced: advanced(),
    })
  })
  const sheetH = () => Math.min(1000, BODY_TOP + layout().bodyH + 34.4)
  const sheetY = () => Math.max(40, (1080 - sheetH()) / 2)
  const bodyView = () => Math.min(BODY_MAX, layout().bodyH)
  // Every row the sheet draws, placed in the body, the parts inside their own window.
  const sheetRows = createMemo(() => {
    const l = layout()
    const s = sheet()
    return l.rows.map((r) => {
      const inList = r.kind === 'part'
      const focused = s.focusId === r.id
      const t = theme()
      return {
        ...r,
        key: r.id,
        y: inList ? l.listTop + r.listY - s.listScroll : r.y,
        hidden: inList && (r.listY + r.h <= s.listScroll || r.listY >= s.listScroll + l.listH),
        focused,
        ink: focused ? t.navFocusInk : r.enabled ? t.onSurface : t.os(0.38),
        font: fontFor(r.label),
        icon: r.kind === 'toggle' ? (r.on ? 'toggleOn' : 'toggleOff') : r.on ? 'checkBox' : 'checkBoxBlank',
        iconColor: focused ? t.navFocusInk : r.on ? t.accent : t.os(0.38),
        labelX: r.kind === 'all' ? 71 : r.kind === 'toggle' || r.kind === 'quota' ? 14 : 70,
        labelW: r.kind === 'toggle' ? 547 : r.trailing ? 468 : 567,
        trailingColor: focused ? t.navFocusInk : r.available ? '#81c784ff' : '#90caf9ff',
      }
    })
  })
  const sheetParts = keyed(() => sheetRows().filter((r) => r.kind === 'part' && !r.hidden), (r) => r.key)
  const sheetFixed = keyed(() => sheetRows().filter((r) => r.kind !== 'part' && r.kind !== 'adv'), (r) => r.key)
  const sheetButtons = () => {
    const l = layout()
    const s = sheet()
    const count = s.selected.length
    const off = count === 0 || l.overCap
    // Focused, Request takes the focused-button fill: a focus ring the color of the indigo fill would vanish.
    const on = s.focusId === 'request'
    const t = theme()
    return [
      { key: 'cancel', x: 0, label: $L('Cancel'), fill: t.os(0.1), ink: t.onSurface, focused: s.focusId === 'cancel' },
      {
        key: 'request', x: 336, label: $L('Request {count} movies').replace('{count}', count),
        fill: off ? t.os(0.12) : on ? t.buttonFocused : '#6366f1ff', ink: off ? t.os(0.38) : on ? t.onButtonFocused : '#ffffffff', focused: on,
      },
    ]
  }

  const close = () => props.onSheetClose && props.onSheetClose()
  const openPicker = (key) => {
    const row = advanced().rows.find((r) => r.key === key)
    if (!row) return
    setSheet({ ...sheet(), picker: { key, title: row.label, labels: row.labels, ids: row.ids, selected: row.index, focus: `opt${row.index}` } })
  }
  // Server picks only fill a blank, so a new server starts its profile and folder over.
  const pick = (index) => {
    const s = sheet()
    const p = s.picker
    const id = p.ids[index]
    let picks = { ...s.picks, rootFolderId: id }
    if (p.key === 'server') picks = { serverId: id, profileId: null, rootFolderId: null }
    else if (p.key === 'profile') picks = { ...s.picks, profileId: id }
    setSheet({ ...s, picks, picker: null })
  }
  const pickerKey = (dir) => {
    const s = sheet()
    if (dir === 'enter') {
      if (s.picker.focus === 'cancel') return setSheet({ ...s, picker: null })
      return pick(Number(s.picker.focus.slice(3)))
    }
    const next = moveFocus(picker().focusables, s.picker.focus, dir)
    if (next) setSheet({ ...s, picker: { ...s.picker, focus: next } })
  }
  const sheetOrder = () => layout().rows.filter((r) => r.enabled).map((r) => r.id).concat(['cancel', 'request'])
  // Scrolls the focused row into view, first inside the parts list, then the dialog body.
  const sheetFocus = (id) => {
    const l = layout()
    const s = { ...sheet(), focusId: id }
    const row = l.rows.find((r) => r.id === id)
    let top
    let h
    if (row && row.kind === 'part') {
      s.listScroll = focusScrollFor(row.listY, row.h, s.listScroll, l.listH, Math.max(0, l.listFull - l.listH))
      top = l.listTop + row.listY - s.listScroll
      h = row.h
    } else if (row) {
      top = row.y
      h = row.h
    } else {
      top = l.buttonsY
      h = 82.5
    }
    s.bodyScroll = focusScrollFor(top, h, s.bodyScroll, bodyView(), Math.max(0, l.bodyH - bodyView()))
    setSheet(s)
  }
  const sheetMove = (delta) => {
    const s = sheet()
    const order = sheetOrder()
    let at = order.indexOf(s.focusId)
    if (s.focusId === 'request' && delta < 0) at = order.indexOf('cancel')
    if (s.focusId === 'cancel' && delta > 0) return
    const next = order[at + delta]
    if (next) sheetFocus(next)
  }
  // One movie at a time. A duplicate counts as done and a quota refusal stops the run, since the
  // rest would fail the same way.
  const submit = async () => {
    const s = sheet()
    const r = resolved()
    const target = { serverId: r.serverId, profileId: r.profileId, rootFolder: r.rootFolder }
    setSheet({ ...s, busy: true })
    let ok = 0
    let failed = 0
    let quotaStopped = false
    for (let i = 0; i < s.selected.length; i++) {
      try {
        await seerrApi.requestMovie(s.selected[i], { is4k: s.is4k, ...target })
        ok++
      } catch (e) {
        if (e && e.status === 409) ok++
        else if (e && e.status === 403 && /quota/i.test(e.message || '')) {
          quotaStopped = true
          break
        } else failed++
      }
    }
    if (!alive) return
    const summary = [quotaStopped ? $L('Request limit reached') : $L('Request Collection'), `${ok} ${$L('requested')}`]
    if (failed > 0) summary.push(`${failed} ${$L('failed')}`)
    toast(summary.join(' · '))
    close()
    if (props.onSheetDone) props.onSheetDone()
  }
  const sheetSelect = () => {
    const s = sheet()
    const l = layout()
    if (s.busy) return
    if (s.focusId === 'cancel') return close()
    if (s.focusId === 'request') {
      if (!s.selected.length || l.overCap) return
      return submit()
    }
    if (s.focusId === 'all') {
      setSheet({ ...s, selected: l.rows[0].on ? [] : firstSelectable(parts(), s.is4k, quota()) })
    } else if (s.focusId === '4k') {
      setSheet({ ...s, is4k: !s.is4k, selected: firstSelectable(parts(), !s.is4k, quota()), picks: NO_PICKS })
    } else if (s.focusId === 'advanced') {
      setSheet({ ...s, expanded: !s.expanded })
    } else if (s.focusId.indexOf('adv:') === 0) {
      openPicker(s.focusId.slice(4))
    } else {
      const row = l.rows.find((r) => r.id === s.focusId)
      if (!row || !row.enabled) return
      const on = s.selected.indexOf(row.partId) >= 0
      if (on) setSheet({ ...s, selected: s.selected.filter((id) => id !== row.partId) })
      else if (s.selected.length < l.cap) setSheet({ ...s, selected: s.selected.concat([row.partId]) })
    }
  }

  createEffect(
    on(advSpin, (sp) => {
      if (!sp || !spinner) return
      spinner.rotation = 0
      spinner.animate({ rotation: Math.PI * 2 }, { duration: 1000, easing: 'linear', loop: true }).start()
    }),
  )

  return (
    <view
      ref={props.ref}
      width={1920}
      height={1080}
      onUp={() => (sheet().picker ? pickerKey('up') : sheetMove(-1), true)}
      onDown={() => (sheet().picker ? pickerKey('down') : sheetMove(1), true)}
      onLeft={() => {
        const s = sheet()
        if (!s.picker && s.focusId === 'request') sheetFocus('cancel')
        return true
      }}
      onRight={() => {
        const s = sheet()
        if (!s.picker && s.focusId === 'cancel') sheetFocus('request')
        return true
      }}
      onEnter={() => (sheet().picker ? pickerKey('enter') : sheetSelect(), true)}
      onBack={() => {
        if (sheet().picker) setSheet({ ...sheet(), picker: null })
        else close()
        return true
      }}
    >
      <view width={1920} height={1080} color="#0000008a" />
      <view x={592.7} y={sheetY()} width={734.6} height={sheetH()} borderRadius={33.39} color={theme().surface.slice(0, 7) + 'e6'} border={{ width: 1, color: hex(theme().accentA(0.33)) }}>
        <text x={40.07} y={35.39} fontFamily={titleFont} fontSize={33.39} lineHeight={39.07} color={theme().onSurface}>
          {sheetTitle}
        </text>
        <view x={1} y={92.5} width={732.6} height={1.67} color={theme().os(0.08)} />
        <view x={1} y={BODY_TOP} width={732.6} height={bodyView()} clipping>
          <view x={40.07} y={-sheet().bodyScroll} width={652.4} height={layout().bodyH}>
            <view y={layout().listTop} width={652.4} height={layout().listH} clipping>
              <view y={-layout().listTop} width={652.4} height={layout().listTop + layout().listFull}>
                <For each={sheetParts.keys()}>
                  {(k) => {
                    const row = sheetParts.item(k)
                    return (
                      <view y={row().y} width={652.4} height={row().h}>
                        <view width={652.4} height={row().h} borderRadius={13.36} color={theme().navFocusFill} border={{ width: 1.67, color: hex(theme().accent) }} alpha={row().focused ? 1 : 0} />
                        <view x={13} y={(row().h - 37) / 2} width={37} height={37} src={'icons/' + row().icon + '.webp'} color={row().iconColor} />
                        <text
                          x={row().labelX}
                          y={(row().h - (row().h > 80 ? 66.84 : 33.42)) / 2 + 2}
                          fontFamily={row().font}
                          fontSize={23.37}
                          lineHeight={33.42}
                          letterSpacing={0.417}
                          maxWidth={row().labelW}
                          maxLines={2}
                          color={row().ink}
                        >
                          {row().label}
                        </text>
                        <text x={639.4} mountX={1} y={(row().h - 27.46) / 2 + 2} fontFamily={bodyFont} fontSize={19.2} lineHeight={27.46} letterSpacing={0.417} color={row().trailingColor}>
                          {row().trailing}
                        </text>
                      </view>
                    )
                  }}
                </For>
              </view>
            </view>
            <For each={sheetFixed.keys()}>
              {(k) => {
                const f = sheetFixed.item(k)
                return (
                  <view y={f().y} width={652.4} height={f().h}>
                    <view width={652.4} height={f().h} borderRadius={13.36} color={theme().navFocusFill} border={{ width: 1.67, color: hex(theme().accent) }} alpha={f().focused ? 1 : 0} />
                    <Show when={f().kind === 'quota'}>
                      <view width={652.4} height={f().h} borderRadius={13.36} color={theme().os(0.08)} />
                    </Show>
                    <Show when={f().kind === 'all'}>
                      <view x={14} y={21} width={37} height={37} src={'icons/' + f().icon + '.webp'} color={f().iconColor} />
                    </Show>
                    <Show when={f().kind === 'toggle'}>
                      <view x={581} y={21} width={57} height={57} src={'icons/' + f().icon + '.webp'} color={f().iconColor} />
                    </Show>
                    <text
                      x={f().labelX}
                      y={(f().h - 33.42) / 2 + 2}
                      fontFamily={f().font}
                      fontSize={f().kind === 'quota' ? 20.87 : 23.37}
                      lineHeight={33.42}
                      letterSpacing={0.417}
                      maxWidth={f().labelW}
                      maxLines={1}
                      color={f().kind === 'quota' ? (f().blocked ? '#ef4444ff' : theme().os(0.7)) : f().ink}
                    >
                      {f().label}
                    </text>
                  </view>
                )
              }}
            </For>
            <view y={layout().listTop - 1.67} width={652.4} height={1.67} color={theme().os(0.12)} />
            <view y={layout().advTop} width={652.4} height={advanced() ? advanced().h : 0}>
              <Rects list={advanced() ? advanced().rects : NONE} />
              <Rects list={advanced() ? advanced().rings : NONE} />
              <Icons list={advanced() ? advanced().icons : NONE} />
              <Texts list={advanced() ? oneLine(advanced().texts) : NONE} />
              <Texts list={advanced() ? oneLine(advanced().spaced) : NONE} />
              <view>
                <Show when={advSpin()} keyed>
                  {(sp) => <view ref={spinner} x={sp.x} y={sp.y} width={sp.w} height={sp.h} pivot={0.5} src="spinner/arc.webp" color={theme().accent} />}
                </Show>
              </view>
            </view>
            <For each={sheetButtons()}>
              {(b) => (
                <view x={b.x} y={layout().buttonsY} width={316.2} height={82.5}>
                  <view width={316.2} height={82.5} borderRadius={16.7} color={b.fill} />
                  <view width={316.2} height={82.5} borderRadius={16.7} color="#00000000" border={{ width: 3.34, color: hex(theme().focus) }} alpha={b.focused ? 1 : 0} />
                  <text x={158.1} mountX={0.5} y={25.35} fontFamily={buttonFont} fontSize={25.04} lineHeight={35.81} letterSpacing={0.417} color={b.ink}>
                    {b.label}
                  </text>
                </view>
              )}
            </For>
          </view>
        </view>
      </view>
      <view>
        <Rects list={picker() ? picker().rects : NONE} />
        <Rects list={picker() ? picker().rings : NONE} />
        <Icons list={picker() ? picker().icons : NONE} />
        <Texts list={picker() ? oneLine(picker().texts) : NONE} />
        <Texts list={picker() ? oneLine(picker().spaced) : NONE} />
      </view>
    </view>
  )
}
