// Whether this server offers Seerr through the Moonfin plugin. The answer is kept per server and
// token, so a user switch asks again.
// shortcut: no Plex sign-in to Seerr, no settings stream and no useMoonfinPlugin gate (that
// setting never turns itself on here yet), add them with the Moonbase settings sync.
import * as seerrApi from '../services/seerrApi.js'
import { serverLogger } from '../services/serverLogger.js'
import { getServerUrl, getApiKey, getServerType } from '../services/jellyfinApi.js'

const NONE = {
  enabled: false,
  authenticated: false,
  available: false,
  issuesOnly: false,
  displayName: 'Seerr',
  user: null,
  pluginInfo: null,
}

let current = NONE
let checkedFor = ''
let pending = null
let askedAt = 0
// How long the answer launch asked for stays new enough for the sign-in to take.
const RECENT_MS = 10000

export const seerrState = () => current

const probe = async (server, token) => {
  const [status, ping, config] = await Promise.all([
    seerrApi.getMoonfinStatus().catch(() => null),
    seerrApi.moonfinPing(server, token).catch(() => null),
    seerrApi.getMoonfinConfig(server, token).catch(() => null),
  ])
  // Most Plex servers have no Moonbase for Plex, and Seerr only comes through one that answered.
  const enabled = !!(status && status.enabled) && (getServerType() !== 'plex' || !!ping)
  const authenticated = enabled && !!status.authenticated
  return {
    enabled,
    authenticated,
    available: authenticated,
    // Set for Silo with requests off but issues on, where the Seerr entry opens only the Issues tab.
    issuesOnly: !authenticated && !!(status && status.issuesOnly),
    displayName: (config && config.displayName) || 'Seerr',
    user: authenticated
      ? {
          displayName: status.displayName,
          seerrUserId: status.seerrUserId,
          permissions: status.permissions != null ? status.permissions : 0xffffffff,
        }
      : null,
    pluginInfo: ping || null,
  }
}

export const checkSeerr = (force = false) => {
  const server = getServerUrl()
  const token = getApiKey()
  if (!server || !token) return Promise.resolve(NONE)
  const key = `${server}|${token}`
  if (!force && key === checkedFor && pending) return pending
  checkedFor = key
  askedAt = Date.now()
  seerrApi.setMoonfinConfig(server, token)
  pending = probe(server, token).then(
    (result) => {
      if (checkedFor === key) {
        current = result
        if (!result.pluginInfo) askedAt = 0
        serverLogger.setClientLogSupported(!!(result.pluginInfo && result.pluginInfo.clientLogSupported === true))
      }
      return result
    },
    (e) => {
      console.warn('[seerr] availability check failed', e)
      return NONE
    }
  )
  return pending
}

// Launch asks moments before the sign-in does, so the sign-in takes that answer while it's recent.
export const checkSeerrOnSignIn = () => checkSeerr(Date.now() - askedAt > RECENT_MS)
