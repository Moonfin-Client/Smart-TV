import { createMemo, createSignal, onMount } from 'solid-js'
import LivePreview from '../../settings/LivePreview.jsx'
import { describeRow, sceneOfRow } from '../../../../pages/Settings/previewRows.js'
import { previewSkips } from '../../../../pages/Settings/previewSkips.js'
import { rowOptionsBlockedReason } from '../../../../pages/Settings/rowOptionsBlocked.js'
import { seerrState } from '../../../../state/seerr.js'
import * as settings from '../../../../state/settings.js'
import { getStore } from '../../../../state/store.js'
import { theme } from '../../../theme.js'
import { palette } from '../../settings/palette.js'

// /lab/previews draws the settings live preview the way Settings does, without the panel, so each
// scene can be shot on its own.
// window.__labPreview has focus(sid), the row the list's focus is on, tryIt(key, value, index), a
// picker's focused choice (or tryIt() to stop), scene(id) and hide(on).
const VIDEO_TYPES = ['movies', 'tvshows', 'music', 'books', 'audiobooks']

export default function PreviewsLab(props) {
  const store = getStore()
  store.navVisible = false
  const [sid, setSid] = createSignal(props.sid || null)
  const [trying, setTrying] = createSignal(null)
  const [scene, setScene] = createSignal(props.scene || 'home')
  const [hidden, setHidden] = createSignal(false)
  const described = createMemo(() => {
    if (!sid()) return null
    const s = settings.all()
    const row = describeRow(sid(), s, {})
    if (!row) return null
    const tr = trying()
    const tried = tr && tr.key === row.key ? { ...s, [row.key]: tr.value } : s
    const blocked = row.key ? rowOptionsBlockedReason(row.key, tried, false) : null
    return { ...row, blocked, skipped: !!row.key && previewSkips(row.key, tried, store) }
  })
  const tryingHere = () => !!(trying() && described() && trying().key === described().key)
  const tried = () => (tryingHere() ? { [trying().key]: trying().value } : null)
  const live = () => (tryingHere() ? trying().index : described() ? described().saved : -1)
  const scenes = createMemo(() => {
    const list = ['home', 'details', 'player', 'search']
    const seerr = seerrState()
    if (seerr && seerr.pluginInfo && seerr.pluginInfo.calendarAvailable === true) list.push('calendar')
    if ((store.libraries || []).some((lib) => VIDEO_TYPES.indexOf(String(lib.CollectionType || '').toLowerCase()) >= 0)) list.push('library')
    return list
  })
  let node
  onMount(() => {
    window.__labNode = node
    window.__labPreview = {
      focus: (id) => {
        setSid(id)
        const next = sceneOfRow(describeRow(id, settings.all(), {}))
        if (next) setScene(next)
      },
      tryIt: (key, value, index) => setTrying(key ? { key, value, index: index || 0 } : null),
      scene: setScene,
      hide: setHidden,
      chips: () => node && node.setFocus(),
    }
    if (props.sid) window.__labPreview.focus(props.sid)
  })
  return (
    <view width={1920} height={1080} color="#101010ff">
      <LivePreview
        ref={(n) => (node = n)}
        left={782.6}
        top={42}
        bottom={1038}
        hidden={hidden()}
        glass={palette().glass}
        scenes={scenes()}
        scene={scene()}
        drawnScene={scene()}
        settings={settings.all()}
        row={described()}
        live={live()}
        tryingHere={tryingHere()}
        tried={tried()}
        accent={theme().accent}
        onPickScene={setScene}
        onLeaveChips={() => (window.__labEvent = 'leave')}
        onToggleHidden={() => setHidden(!hidden())}
      />
    </view>
  )
}
