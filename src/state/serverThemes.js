// The server's own themes (GET /Moonfin/Themes), cached per server so they show before the fetch
// lands. A theme picked on another device that neither the server nor this TV has is saved from the
// Theme Store catalog by id. When that fails too the TV shows visualTheme and never changes or pushes
// the stored choice.
import { getFromStorage, saveToStorage } from '../services/storage.js'
import { getMoonfinThemes } from '../services/seerrApi.js'
import { fetchCatalogTheme } from '../services/themeStoreApi.js'
import { getAvailableThemes, replaceCustomThemes } from '../theme/themeRegistry.js'
import { parseExternalTheme } from '../theme/externalTheme.js'
import { noteThemesChanged, saveStoreTheme } from '../ui/theme.js'
import * as settings from './settings.js'

const CACHE_KEY = 'customThemes'
const serverKey = (serverUrl) => (serverUrl || '').replace(/^https?:\/\//i, '').replace(/\/+$/, '').toLowerCase()

// What's registered, as JSON, so a list that didn't change doesn't repaint the app.
let shown = null
const show = (list) => {
  const specs = []
  const raws = list.filter((raw) => {
    try {
      specs.push(parseExternalTheme(raw))
      return true
    } catch (e) {
      return false
    }
  })
  const json = JSON.stringify(raws)
  if (json === shown) return raws
  shown = json
  replaceCustomThemes(specs)
  noteThemesChanged()
  return raws
}

// The last list this server gave, or none for a server never synced. Runs at sign-in, so a switch
// to another server drops the previous one's themes.
export const hydrateServerThemes = async (serverUrl) => {
  const all = await getFromStorage(CACHE_KEY).catch(() => null)
  const cached = all && typeof all === 'object' ? all[serverKey(serverUrl)] : null
  show(Array.isArray(cached) ? cached : [])
}

// A failed fetch keeps the cached list. A theme edited under the same id repaints.
export const refreshServerThemes = async (serverUrl, token) => {
  const list = await getMoonfinThemes(serverUrl, token).catch(() => null)
  if (!list) return
  const raws = show(list)
  const all = (await getFromStorage(CACHE_KEY).catch(() => null)) || {}
  all[serverKey(serverUrl)] = raws
  await saveToStorage(CACHE_KEY, all).catch(() => {})
}

// Ids the catalog answered without, so a resume doesn't ask again. A failed request asks next time.
const notInCatalog = new Set()

// The catalog's copy is saved to the Theme Store, so it stays on this TV like one saved there.
export const findMissingTheme = async () => {
  const id = settings.get('customThemeId')
  if (!id || getAvailableThemes()[id] || notInCatalog.has(id)) return
  let raw
  try {
    raw = await fetchCatalogTheme(id)
  } catch (e) {
    return
  }
  let spec = null
  try {
    if (raw) spec = parseExternalTheme(raw)
  } catch (e) {}
  if (!spec || spec.id !== id) {
    notInCatalog.add(id)
    return
  }
  if (getAvailableThemes()[id]) return
  await saveStoreTheme(raw).catch(() => {})
  noteThemesChanged()
}

export const updateServerThemes = (serverUrl, token) =>
  refreshServerThemes(serverUrl, token).then(findMissingTheme).catch(() => {})
