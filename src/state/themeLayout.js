// A theme's layout block, offered when the user picks the theme on the theme screens and never on a
// sync. Its keys are synced setting names in wire form, so they go through the sync mapping, and Use
// its layout writes them like a manual change. The values it replaced stay on this TV, unsynced, per
// server and user, for Restore my previous layout.
import { getFromStorage, saveToStorage } from '../services/storage.js'
import { getServerUrl, getUserId } from '../services/jellyfinApi.js'
import { homeBackdropSettings, homeBackdropStyle } from '../utils/homeBackdropStyle.js'
import { profileToLocal } from './settingsSync.js'
import { MEDIA_BAR_SWITCH, SWITCH } from './themeTrees.js'
import * as settings from './settings.js'

// SCHEMA.md's layout keys. Anything else in the block is ignored.
const LAYOUT_KEYS = [
  'navbarPosition', 'topNavbarStyle', 'sidebarStyle', 'bottomNavbarStyle', 'detailScreenStyle', 'homeRowsStyle', 'libraryStyle',
  'musicLibraryStyle', 'bookLibraryStyle', 'calendarStyle', 'mediaBarMode', 'mediaBarRowPeek', 'homeBackdropStyle', 'detailsBackdropEnabled',
  'detailsScreenBlur', 'browsingBlur', 'detailExpandedTabs', 'posterSize',
]
const STORAGE_KEY = 'themeLayoutSnapshots'

const scope = (layout, name) => {
  const block = layout && layout[name]
  return block && typeof block === 'object' && !Array.isArray(block) ? block : {}
}

// The local settings the layout would change on this TV, global then tv, or null when it would
// change nothing. A key or value this app lacks drops out in profileToLocal.
export const themeLayoutChanges = (layout, current) => {
  const merged = { ...scope(layout, 'global'), ...scope(layout, 'tv') }
  const wire = {}
  LAYOUT_KEYS.forEach((key) => {
    if (key in merged) wire[key] = merged[key]
  })
  const changes = {}
  Object.entries(profileToLocal(wire)).forEach(([key, value]) => {
    const now = key === 'homeBackdropStyle' ? homeBackdropStyle(current) : current[key]
    if (value !== now) changes[key] = value
  })
  return Object.keys(changes).length ? changes : null
}

let snapshots = null
const owner = () => `${(getServerUrl() || '').toLowerCase()}|${getUserId() || ''}`

export const loadLayoutSnapshots = async () => {
  if (!snapshots) snapshots = (await getFromStorage(STORAGE_KEY).catch(() => null)) || {}
  return snapshots
}
export const layoutSnapshotsLoaded = () => snapshots !== null
export const hasLayoutSnapshot = () => !!(snapshots && snapshots[owner()])

const keep = async (values) => {
  const next = { ...(await loadLayoutSnapshots()) }
  if (values) next[owner()] = values
  else delete next[owner()]
  snapshots = next
  await saveToStorage(STORAGE_KEY, next).catch(() => {})
}

// Home's backdrop is two settings, written together the way its picker writes them.
export const applyThemeLayout = async (changes) => {
  const patch = { ...changes }
  if (patch.homeBackdropStyle !== undefined) Object.assign(patch, homeBackdropSettings(patch.homeBackdropStyle))
  const all = settings.all()
  const before = {}
  Object.keys(patch).forEach((key) => {
    before[key] = all[key]
  })
  // The style alone can't bring back each row's own type.
  if ('homeRowsStyle' in patch) before.homeRowTypes = all.homeRowTypes
  await keep(before)
  settings.update(patch)
}

export const restoreThemeLayout = async () => {
  const before = (await loadLayoutSnapshots())[owner()]
  if (!before) return
  await keep(null)
  settings.update(before)
}

// Keep mine, for a theme whose trees would draw: the switches in `keys` turn off. Both switches are
// saved first so Restore can bring them back, unless an earlier snapshot already holds them.
export const declineThemeLayout = async (keys) => {
  const all = settings.all()
  await loadLayoutSnapshots()
  if (!hasLayoutSnapshot()) await keep({ [SWITCH]: all[SWITCH], [MEDIA_BAR_SWITCH]: all[MEDIA_BAR_SWITCH] })
  const off = {}
  keys.forEach((key) => {
    off[key] = false
  })
  settings.update(off)
}
