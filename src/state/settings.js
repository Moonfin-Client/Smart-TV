// Local settings, stored under the 'settings' key earlier versions used. all() reads
// store.settingsVersion, which bumps on every change, and get() follows its own key alone, so a memo
// or JSX that reads a setting runs again when it changes. Listeners (settingsSync) hear every change
// except silent ones, which are values pulled from the server.
import { batch, createSignal, getListener } from 'solid-js'
import { defaultSettings } from '../context/defaultSettings.js'
import { getFromStorage, saveToStorage } from '../services/storage.js'
import { withoutRetiredRows } from '../utils/homeLayout.js'
import { migrateBlurs } from '../utils/blurScale.js'
import { withRowTypesPatch } from '../utils/homeRowTypes.js'
import { getStore } from './store.js'

let settings = { ...defaultSettings }
let saveTimer = null
const listeners = []

export const onChange = (fn) => {
  listeners.push(fn)
}

const tell = (keys, options) => {
  if (options && options.silent) return
  listeners.forEach((fn) => fn(keys))
}

const track = () => getStore().settingsVersion
// A signal for each key something has read with get().
const signals = {}
const trackKey = (key) => {
  if (!getListener()) return
  if (!signals[key]) signals[key] = createSignal(0)
  signals[key][0]()
}

// The Tizen and webOS playback code reads these opt-ins from localStorage, since it can't reach this store.
const mirrorOptIns = () => {
  try {
    for (const key of ['experimentalTruehd', 'experimentalDts']) {
      if (settings[key]) window.localStorage.setItem(`moonfin.${key}`, 'true')
      else window.localStorage.removeItem(`moonfin.${key}`)
    }
  } catch (e) {}
}

const bump = (keys) =>
  batch(() => {
    const s = getStore()
    s.settingsVersion = s.settingsVersion + 1
    keys.forEach((key) => signals[key] && signals[key][1]((n) => n + 1))
  })

export const loadSettings = async () => {
  const stored = await getFromStorage('settings')
  settings = { ...defaultSettings, ...(stored || {}) }
  settings.homeRows = withoutRetiredRows(settings.homeRows)
  if (stored && stored.blurScale !== 25) {
    settings = migrateBlurs(settings)
    persist()
  }
  if (stored && stored.hideDetailsMediaDescription === true) {
    if (stored.hideDetailsMediaDescriptionMovie === undefined) settings.hideDetailsMediaDescriptionMovie = true
    if (stored.hideDetailsMediaDescriptionEpisode === undefined) settings.hideDetailsMediaDescriptionEpisode = true
  }
  // The media bar used to follow the screens switch, so settings saved before it had its own start from that.
  if (stored && stored.themeMediaBarLayout === undefined) settings.themeMediaBarLayout = stored.themeScreenLayouts === true
  mirrorOptIns()
  // Anything computed from the defaults before this ran computes again.
  bump(Object.keys(signals))
  return settings
}

export const get = (key) => {
  trackKey(key)
  return settings[key]
}
export const all = () => {
  track()
  return settings
}

const persist = () => {
  clearTimeout(saveTimer)
  saveTimer = setTimeout(() => saveToStorage('settings', settings), 300)
}

export const set = (key, value, options) => {
  if (settings[key] === value) return
  update({ [key]: value }, options)
}

// Home's row types and the old row style fields are kept in step, see homeRowTypes.js.
export const update = (patch, options) => {
  patch = withRowTypesPatch(settings, patch)
  const before = settings
  settings = { ...settings, ...patch }
  mirrorOptIns()
  persist()
  bump(Object.keys(patch).filter((key) => settings[key] !== before[key]))
  tell(Object.keys(patch), options)
}
