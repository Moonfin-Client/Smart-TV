// The plugin's live events for whoever is signed in. Emby sends them on the session socket as
// MoonfinEvent frames, the Jellyfin plugin and Moonbase for Plex on the settings stream. A
// notification shows as a banner, a broadcast reloads the admin's messages and a settings change
// made on another device is pulled in.
import * as serverSocket from '../services/serverSocket.js'
import { getApiKey, getServerType, getServerUrl } from '../services/jellyfinApi.js'
import { moonbaseAssetUrl } from '../services/moonbaseEndpoint.js'
import { loadMessages } from './shell/messages.js'
import { updateServerThemes } from './serverThemes.js'
import { shellApp } from './shell/shellState.js'

const RETRY_MS = 60000

let stop = null

// Jellyfin answers 503 while settings sync is off, and Moonbase for Plex only runs the stream with
// the notification center.
const streamUrl = (info) => {
  const token = getApiKey()
  if (getServerType() === 'jellyfin' && info.settingsSyncEnabled === true) return `${getServerUrl()}/Moonfin/Settings/Stream?ApiKey=${encodeURIComponent(token)}`
  if (getServerType() === 'plex' && info.notificationCenter === true) return moonbaseAssetUrl(getServerUrl(), '/Moonfin/Settings/Stream', token)
  return null
}

const onEvent = (event, onSettings) => {
  if (!event || typeof event !== 'object') return
  if (event.type === 'seerrNotification') {
    if (shellApp()) shellApp().showStreamNotification(event)
  } else if (event.type === 'adminMessage') loadMessages().catch(() => {})
  else if (event.type === 'themesChanged') updateServerThemes(getServerUrl(), getApiKey())
  else if (event.type === 'settingsUpdated') onSettings()
}

export const stopServerEvents = () => {
  if (stop) stop()
  stop = null
}

// pluginInfo is the plugin's ping for the signed-in server.
export const startServerEvents = (pluginInfo, onSettings) => {
  stopServerEvents()
  if (!pluginInfo) return
  let source = null
  let retry = null
  const stopSocket = serverSocket.onMessage((message) => {
    if (message && message.MessageType === 'MoonfinEvent') onEvent(message.Data, onSettings)
  })
  const url = typeof EventSource !== 'undefined' ? streamUrl(pluginInfo) : null
  const open = () => {
    source = new EventSource(url)
    source.onmessage = (e) => {
      try {
        onEvent(JSON.parse(e.data), onSettings)
      } catch (err) {
        // Not an event this app reads.
      }
    }
    // A dropped stream reconnects by itself, but a refused one (an error page, a lost sign-in)
    // closes for good, so it's tried again a minute later.
    source.onerror = () => {
      if (!source || source.readyState !== 2) return
      source = null
      retry = setTimeout(open, RETRY_MS)
    }
  }
  if (url) open()
  stop = () => {
    stopSocket()
    clearTimeout(retry)
    if (source) source.close()
    source = null
  }
}
