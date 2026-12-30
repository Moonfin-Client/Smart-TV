// Sign-in state: restoring a saved session, signing in and out, and switching accounts.
import $L from '../services/i18n.js'
import * as jellyfinApi from '../services/jellyfinApi.js'
import * as multiServerManager from '../services/multiServerManager.js'
import { initStorage, getFromStorage, saveToStorage, removeFromStorage } from '../services/storage.js'
import { clearAnimeMarkerCache } from '../services/animeMarkersApi.js'
import { clearPosterBadges } from '../services/posterBadgesApi.js'
import { resetLibraryScope } from '../services/libraryScope.js'
import { resetBlockedContentGate } from '../services/blockedContentGate.js'
import { clearMergedTitleReads } from '../services/mergedTitleReads.js'
import { clearMembershipCache } from '../services/itemMembershipService.js'
import { forgetOpenedCopies } from '../utils/mergedCopies.js'
import * as serverSocket from '../services/serverSocket.js'
import * as userDataSync from '../services/userDataSync.js'
import * as remoteControl from '../services/remoteControl.js'
import { stopServerEvents } from './serverEvents.js'
import { bestPlexAddress } from '../services/plexTv.js'
import { loadSiloSessions, onSiloSessionEnded, onSiloTokensRotated, siloServerKey, siloSessionFor } from '../services/siloSession.js'
import { parseUrl } from '../utils/urlCompat.js'
import { noteProvedSignIn } from '../utils/signInPin.js'
import { getStore } from './store.js'
import { audio, stop as stopAudio } from './audioPlayer.js'
import { stopAccess } from './shell/access.js'
import { router } from '../app/router.js'
import { flushSettingsPush } from './settingsSync.js'
import { hydrateServerThemes } from './serverThemes.js'

let stopSession = null

// Set when Silo ended the signed-in profile's login, so sign-in opens for that server with the
// profile's name filled in: { server, username }.
let siloSignInAgain = null
export const takeSiloSignInAgain = () => {
  const again = siloSignInAgain
  siloSignInAgain = null
  return again
}

const store = () => getStore()

const serverNameFor = (url, name) => {
  if (name) return name
  try {
    return parseUrl(url).hostname
  } catch (e) {
    return $L('Media Server')
  }
}

export const loadServers = async () => {
  try {
    const [all, unique, active] = await Promise.all([
      multiServerManager.getAllServersArray(),
      multiServerManager.getUniqueServers(),
      multiServerManager.getActiveServer(),
    ])
    if (store()) store().servers = all
    return { all, unique, active }
  } catch (e) {
    console.error('[auth] loading servers failed', e)
    return { all: [], unique: [], active: null }
  }
}

const addressFor = (entry) =>
  entry && entry.serverType === 'plex'
    ? bestPlexAddress(entry, (best) => multiServerManager.updateServer(entry.serverId, { url: best }).then(loadServers))
    : Promise.resolve(entry && entry.url)

// The session socket, watched-state sync and remote control belong to whoever is signed in.
const startSession = () => {
  if (stopSession) stopSession()
  serverSocket.connect()
  userDataSync.bindTo(serverSocket.onMessage, jellyfinApi.getUserId())
  remoteControl.bindTo(serverSocket.onMessage)
  const stopReporting = serverSocket.onConnectionChange((open) => {
    if (open) jellyfinApi.reportCapabilities({ unlessRecent: true })
  })
  stopSession = () => {
    stopServerEvents()
    stopReporting()
    remoteControl.reset()
    userDataSync.reset()
    serverSocket.disconnect()
    stopSession = null
  }
}

// These hold one account's answers, and some are keyed by bare item id, so they'd follow the
// user onto the next server or account.
const clearSessionCaches = () => {
  clearAnimeMarkerCache()
  clearPosterBadges()
  resetLibraryScope()
  resetBlockedContentGate()
  clearMergedTitleReads()
  clearMembershipCache()
  forgetOpenedCopies()
}

const setSignedIn = ({ url, name, type, user }) => {
  clearSessionCaches()
  const s = store()
  s.serverUrl = url
  s.serverName = name || ''
  s.serverType = type || 'jellyfin'
  s.user = user
  s.userId = user ? user.Id : ''
  s.authenticated = !!user
  if (!user) return
  startSession()
}

const setSignedOut = () => {
  clearSessionCaches()
  if (stopSession) stopSession()
  stopAccess()
  const s = store()
  s.authenticated = false
  s.user = null
  s.userId = ''
}

const restoreTarget = (settings, { all, active }) => {
  const behavior = settings.autoLoginBehavior || (settings.autoLogin === false ? 'disabled' : 'lastUser')
  const autoLogin = behavior !== 'disabled' && settings.alwaysAuthenticate !== true

  let target = active
  if (behavior === 'currentUser' && settings.autoLoginUserId) {
    const pinned = all.find((s) => s.serverId === settings.autoLoginServerId && s.userId === settings.autoLoginUserId)
    if (pinned) target = pinned
  }
  return autoLogin ? target : null
}

// Runs before the first frame, so it only reads local storage.
export const hydrateStartupThemes = async (settings) => {
  if (!settings.customThemeId) return
  const target = restoreTarget(settings, await loadServers())
  if (target) await hydrateServerThemes(target.url)
}

// Restores the saved session, the active account or a pinned one, unless auto login is off.
// `readSignInAhead` sends what signing in will read along with the user's own read.
export const restore = async (readSignInAhead) => {
  await initStorage()
  await jellyfinApi.initDeviceId()
  const servers = await loadServers()
  const settings = (await getFromStorage('settings')) || {}
  let target = restoreTarget(settings, servers)
  if (!target) return false
  if (target !== servers.active) await multiServerManager.setActiveServer(target.serverId, target.userId)
  target = { ...target, url: await addressFor(target) }
  const stored = target.serverType || 'jellyfin'
  const signIn = (type) => {
    jellyfinApi.setServer(target.url)
    jellyfinApi.setServerType(type)
    jellyfinApi.setAuth(target.userId, target.accessToken)
    if (readSignInAhead) readSignInAhead()
    return jellyfinApi.api.getUserConfiguration()
  }
  // The user is read while the server says what it is, which changes only when it was switched
  // between Jellyfin and Emby. Then it's read again.
  const first = signIn(stored)
  first.catch(() => {})
  target.serverType = await multiServerManager.checkServerType(target.serverId, target.url, stored)
  try {
    const user = await (target.serverType === stored ? first : first.catch(() => null).then(() => signIn(target.serverType)))
    setSignedIn({ url: target.url, name: target.name, type: target.serverType, user })
    return true
  } catch (e) {
    console.warn('[auth] saved token no longer works, sign-in needed')
    jellyfinApi.setAuth(null, null)
    return false
  }
}

// Boot starts the restore before it builds the app, so the server answers while the screen is being
// made.
let restoring = null
export const startRestore = (readSignInAhead) => {
  restoring = restore(readSignInAhead)
  // The startup page handles a failure, which can come before that page is listening.
  restoring.catch(() => {})
}
// Roku has its own boot, which doesn't start one.
export const startedRestore = () => restoring || restore()

// A Silo household: every profile is saved as a user of the server, sharing the account's token, so
// the profile picker is the Who's watching list.
const saveSiloHousehold = async (server, name, serverId, result, serverType, serverVersion) => {
  if (!result.SiloAccountId) return
  const profiles = result.SiloUsers || [result.User]
  for (const profile of profiles) {
    if (profile.Id !== result.User.Id) {
      await multiServerManager.addServer(server, name, profile.Id, profile.Name, result.AccessToken, profile.PrimaryImageTag, serverType, serverVersion)
    }
    await multiServerManager.updateServer(serverId, null, profile.Id, { siloAccountId: result.SiloAccountId, siloHasPin: profile.SiloHasPin === true })
  }
}

// Don't save the profile list during a sign-in, a profile switch or a sign-out.
// It could bring back a profile that was just signed out.
let saving = Promise.resolve()
let changing = 0
const changesAccounts = (change) => async (...args) => {
  changing++
  try {
    await saving
    return await change(...args)
  } finally {
    changing--
  }
}

// Reads the profiles from Silo again. Updates the saved profiles, and the name and picture in the top bar.
// Returns false if it couldn't.
export const refreshSiloHouseholds = async (accounts) => {
  // Silo's picture URLs get a new signature on every read, so compare them without it.
  const picture = () => String(jellyfinApi.getUserImageUrl(store().serverUrl, store().userId, null, 'silo')).replace(/\?[^#]*/, '')
  const before = picture()
  const read = await jellyfinApi.readSavedSiloHouseholds(accounts)
  if (changing || !read.length) return false
  const save = saving.then(() => saveSiloHouseholds(read, () => picture() !== before))
  saving = save.catch(() => {})
  await save
  return true
}

const saveSiloHouseholds = async (read, newPicture) => {
  const active = store().authenticated ? await multiServerManager.getActiveServer() : null
  for (const { serverId, siloAccountId, profiles } of read) {
    const signedIn = active && active.serverId === serverId ? active.userId : null
    profiles.forEach((p) => !p.hasPin && lockedHere.delete(lockKey(serverId, p.id)))
    await multiServerManager.syncSiloHousehold(serverId, siloAccountId, profiles, signedIn)
    const { user } = store()
    const me = user && profiles.find((p) => p.id === signedIn)
    if (me && (me.name !== user.Name || me.imageTag !== user.PrimaryImageTag || newPicture())) store().user = { ...user, Name: me.name, PrimaryImageTag: me.imageTag }
  }
}

export const finishSignIn = changesAccounts(async (server, result, options = {}) => {
  const { serverName, serverType = 'jellyfin', serverVersion = null } = options
  const name = serverNameFor(server, serverName)
  // A Silo account with one unlocked profile goes straight in. Any other household picks a profile
  // first, and nobody new is signed in until then.
  const profiles = result.SiloUsers || []
  const picks = profiles.length > 1 || profiles.some((p) => p.SiloHasPin)
  if (!picks) {
    previous = null
    jellyfinApi.setAuth(result.User.Id, result.AccessToken)
  }
  const saved = await multiServerManager.addServer(
    server, name, result.User.Id, result.User.Name, result.AccessToken, result.User.PrimaryImageTag, serverType, serverVersion
  )
  await saveSiloHousehold(server, name, saved.serverId, result, serverType, serverVersion)
  if (picks) {
    // Adding a user leaves the one signed in as they are until the pick.
    if (!store().authenticated) await multiServerManager.setServerWithoutUser(saved.serverId)
    return { ...result, pickOnServer: saved.serverId }
  }
  await multiServerManager.setActiveServer(saved.serverId, result.User.Id)
  await saveToStorage('auth', { serverUrl: server, userId: result.User.Id, token: result.AccessToken, user: result.User })
  loadServers()
  setSignedIn({ url: server, name, type: serverType, user: result.User })
  return result
})

export const login = async (server, username, password, options = {}) => {
  jellyfinApi.setServer(server)
  jellyfinApi.setServerType(options.serverType || 'jellyfin')
  const result = await jellyfinApi.api.authenticateByName(username, password)
  const done = await finishSignIn(server, result, options)
  if (password && !done.pickOnServer) noteProvedSignIn(server, result.User.Id)
  return done
}

// Signs in with a Quick Connect code the caller has seen approved. Doesn't ask for the state again: Silo hands an
// approval out once, so a second poll answers "expired" and the sign-in would never finish.
export const completeQuickConnect = async (server, secret, options = {}) => {
  jellyfinApi.setServer(server)
  const result = await jellyfinApi.api.authenticateQuickConnect(secret)
  const done = await finishSignIn(server, result, options)
  if (!done.pickOnServer) noteProvedSignIn(server, result.User.Id)
  return done
}

// Music belongs to whoever started it, so a change of account stops it.
const stopMusic = () => {
  if (audio.active) stopAudio()
}

// Who was signed in before the last switch, for Back from the next account's PIN.
let previous = null
export const forgetPrevious = () => {
  previous = null
}

// Signs the account from before the switch back in. Answers whether it did.
export const returnToPrevious = async () => {
  const back = previous
  if (!back) return false
  const from = await multiServerManager.getActiveServer()
  const ok = await switchUser(back.serverId, back.userId)
  // Back from that account's own PIN doesn't come here again.
  previous = null
  // If that account can't sign in, the locked profile stays the saved one, so its household is what shows.
  if (!ok && from) await multiServerManager.setActiveServer(from.serverId, from.userId)
  return ok
}

// The api goes back to the signed-in account's server, after a sign-in elsewhere was given up.
export const resumeServer = () => {
  jellyfinApi.setServer(store().serverUrl)
  jellyfinApi.setServerType(store().serverType)
}

// A locked Silo profile is read in full only once its PIN unlocked it.
export const readUser = async () => {
  store().user = await jellyfinApi.api.getUserConfiguration()
}

export const switchUser = changesAccounts(async (serverId, userId) => {
  const before = store().authenticated ? await multiServerManager.getActiveServer() : null
  previous = before && (before.serverId !== serverId || before.userId !== userId) ? before : null
  await remoteControl.runPlayerCommand('stop')
  stopMusic()
  const ok = await multiServerManager.setActiveServer(serverId, userId)
  if (!ok) return false
  const saved = await multiServerManager.getActiveServer()
  if (!saved) return false
  const active = { ...saved, url: await addressFor(saved) }
  active.serverType = await multiServerManager.checkServerType(active.serverId, active.url, active.serverType || 'jellyfin')
  jellyfinApi.setServer(active.url)
  jellyfinApi.setServerType(active.serverType)
  jellyfinApi.setAuth(active.userId, active.accessToken)
  let user
  try {
    user = await jellyfinApi.api.getUserConfiguration()
  } catch (e) {
    // A PIN set on another device after this one saved the profile: Silo asks for it, so the profile is saved as locked.
    if (active.serverType === 'silo' && e?.code === 'profile_verification_required' && !active.siloHasPin) {
      active.siloHasPin = true
      lockedHere.add(lockKey(active.serverId, active.userId))
      await multiServerManager.updateServer(active.serverId, null, active.userId, { siloHasPin: true })
        .catch((err) => console.warn('[auth] the PIN was not saved', err))
    }
    // A Silo profile with a PIN answers nothing until the PIN gate, next, unlocks it.
    if (active.serverType !== 'silo' || !active.siloHasPin) {
      jellyfinApi.setAuth(null, null)
      setSignedOut()
      return false
    }
    user = { Id: active.userId, Name: active.username }
  }
  setSignedIn({ url: active.url, name: active.name, type: active.serverType, user })
  return true
})

// Silo profiles known to have a PIN. The app keeps this list until it closes, in case saving the flag failed.
const lockedHere = new Set()
const lockKey = (serverId, userId) => `${serverId}|${userId}`
// Whether the saved profile is a Silo profile with a PIN.
export const siloProfileLocked = (saved) => !!saved && saved.serverType === 'silo' && (saved.siloHasPin || lockedHere.has(lockKey(saved.serverId, saved.userId)))

// Saves whether Silo says the signed-in profile has a PIN, so a PIN set or removed on another device counts here too.
export const saveSiloHasPin = async (serverId, userId, has) => {
  const active = await multiServerManager.getActiveServer().catch(() => null)
  if (typeof has !== 'boolean' || active?.serverType !== 'silo' || active.serverId !== serverId || active.userId !== userId) return
  if (!has) lockedHere.delete(lockKey(serverId, userId))
  if (active.siloHasPin === has) return
  await multiServerManager.updateServer(active.serverId, null, userId, { siloHasPin: has })
    .catch((err) => console.warn('[auth] the PIN was not saved', err))
}

// Leaves the account without forgetting it, so it can be picked again (Time's up, Forgot PIN).
export const leaveSession = () => {
  previous = null
  stopMusic()
  jellyfinApi.setAuth(null, null)
  setSignedOut()
}

// Server types whose logins can be ended on the server. Plex has no sign-out there.
const ENDS_LOGIN = new Set(['silo', 'jellyfin', 'emby'])

// Ends a login on the server: Jellyfin and Emby revoke the access token, Silo retires its refresh
// token too. Silo's stored sessions are read first, since a start on another server type never
// needed them. Sign-out doesn't wait more than a few seconds on a server it can't reach (a Silo
// refresh before the logout can take longer).
const endLogin = async (entry) => {
  let timer
  const ending = (async () => {
    if (entry.serverType === 'silo') await loadSiloSessions()
    await jellyfinApi.createApiForServer(entry.url, entry.accessToken, entry.userId, entry.serverType).logout()
  })()
  try {
    await Promise.race([ending, new Promise((resolve) => { timer = setTimeout(resolve, LOGOUT_WAIT_MS) })])
  } catch (e) {
    console.warn('[auth] Ending the login on the server failed:', e)
  } finally {
    clearTimeout(timer)
  }
}
const LOGOUT_WAIT_MS = 5000

// A login ends only with the last saved entry using it. A Jellyfin or Emby token is per user. A
// Silo login is the account's, shared by its household profiles, and `entry` may be from before a
// refresh moved the kept entries to a new token, so each is matched by the session its token
// belongs to, current or earlier.
export const endLoginIfLast = async (entry) => {
  if (!ENDS_LOGIN.has(entry?.serverType) || !entry.accessToken) return
  if (entry.serverType === 'silo') await loadSiloSessions()
  const saved = await multiServerManager.getAllServersArray()
  const session = entry.serverType === 'silo' ? siloSessionFor(entry.url, entry.accessToken) : null
  const shared = saved.some((other) => other.accessToken === entry.accessToken ||
    (Boolean(session) && other.serverType === 'silo' && siloSessionFor(other.url, other.accessToken) === session))
  if (!shared) await endLogin(entry)
}

export const logout = changesAccounts(async () => {
  await remoteControl.runPlayerCommand('stop')
  stopMusic()
  const active = await multiServerManager.getActiveServer()
  if (active) {
    // Signing out of a Silo profile signs its whole account out: every profile of the household
    // goes, whichever one is in use.
    const saved = active.serverType === 'silo' ? await multiServerManager.getAllServersArray() : []
    const self = saved.find((e) => e.serverId === active.serverId && e.userId === active.userId)
    const household = saved.filter((e) => e !== self && multiServerManager.sameSiloHousehold(e, self))
    for (const entry of household) await multiServerManager.removeServer(entry.serverId, entry.userId)
    await multiServerManager.removeServer(active.serverId, active.userId, { keepServer: true })
    // Ended before the next user signs in, since Jellyfin ends every session of this device with the token.
    await endLoginIfLast(active).catch((e) =>
      console.warn('[auth] Reading the saved servers to end the login failed:', e)
    )
  }
  await signInNextOrSignOut()
})

// After the signed-in user's entries are gone: the next saved user takes over, or nobody is signed in.
const signInNextOrSignOut = async () => {
  const remaining = await multiServerManager.getTotalUserCount()
  if (remaining > 0) {
    const next = await multiServerManager.getActiveServer()
    if (next && (await switchUser(next.serverId, next.userId))) return
  }
  await removeFromStorage('auth')
  jellyfinApi.setAuth(null, null)
  await loadServers()
  setSignedOut()
}

// Every saved server goes, including ones kept after their last user signed out, and every login
// with them. Then Sign Out finds nobody left and signs out. A second call while one runs
// waits on that one.
let signingOutAll = null
export const signOutAll = () => {
  if (!signingOutAll) signingOutAll = runSignOutAll().finally(() => { signingOutAll = null })
  return signingOutAll
}
const runSignOutAll = changesAccounts(async () => {
  // Playback reports its stop while the logins still work.
  await remoteControl.runPlayerCommand('stop')
  stopMusic()
  const saved = await multiServerManager.getAllServersArray().catch(() => [])
  const unique = await multiServerManager.getUniqueServers().catch(() => [])
  for (const server of unique) await multiServerManager.removeServer(server.serverId)
  await Promise.all(serverLogins(saved).map(endLogin))
  await logout()
})

// One saved entry per distinct login that can be ended on its server.
const serverLogins = (saved) => saved.filter((e, i) => ENDS_LOGIN.has(e.serverType) && e.accessToken &&
  saved.findIndex((o) => ENDS_LOGIN.has(o.serverType) && o.accessToken === e.accessToken) === i)

// Remove Server on the sign-in screen: the server goes with every user saved on it, and each of
// their logins ends unless another saved entry still uses it. Removing the signed-in user's
// server signs out like Sign Out does: playback stops and settings are pushed first, then the next
// saved user takes over, or nobody. Resolves once that is done, with `wasActive` set when it was
// that user's server. `loggedOut` settles when the server has been told, which an unreachable server can
// hold up for a few seconds. Only a switch to the next user waits on it, as in Sign Out.
export const removeSavedServer = changesAccounts(async (serverId) => {
  const active = store().authenticated ? await multiServerManager.getActiveServer() : null
  const wasActive = Boolean(active) && active.serverId === serverId
  if (wasActive) {
    await remoteControl.runPlayerCommand('stop')
    stopMusic()
    await flushSettingsPush()
  }
  // Read after the push, which may have rotated the tokens.
  const saved = (await multiServerManager.getAllServersArray()).filter((e) => e.serverId === serverId)
  await multiServerManager.removeServer(serverId)
  const loggedOut = Promise.all(serverLogins(saved).map((e) => endLoginIfLast(e))).catch((e) =>
    console.warn('[auth] Ending the logins of a removed server failed:', e)
  )
  if (wasActive) {
    await loggedOut
    await signInNextOrSignOut()
  }
  return { wasActive, loggedOut }
})

// Silo rotates an account's tokens on every refresh, so the saved profiles holding the old access
// token move to the new one.
onSiloTokensRotated(changesAccounts(async (session, previousToken) => {
  const next = session.tokens.accessToken
  const stale = (await multiServerManager.getAllServersArray()).filter((e) => e.serverType === 'silo' && e.accessToken === previousToken)
  for (const entry of stale) await multiServerManager.updateServer(entry.serverId, null, entry.userId, { accessToken: next })
  if (stale.length) loadServers()
}))

// Silo refused the refresh because the password changed or the account's sessions were signed
// out. The login was the whole household's, so every saved profile of the account goes, and
// sign-in opens for it with the name filled in.
onSiloSessionEnded((session) => {
  if (jellyfinApi.getServerType() !== 'silo' || siloServerKey(jellyfinApi.getServerUrl()) !== session.server) return
  console.warn('[auth] Silo refused the session refresh, sign-in needed')
  const token = jellyfinApi.getApiKey()
  const userId = jellyfinApi.getUserId()
  const signedIn = !!(store() && store().authenticated)
  jellyfinApi.setAuth(null, null)
  return forgetEndedLogin(session, { token, userId, signedIn })
})
const forgetEndedLogin = changesAccounts(async (session, { token, userId, signedIn }) => {
  try {
    const saved = (await multiServerManager.getAllServersArray()).filter(
      (e) => e.serverType === 'silo' && siloServerKey(e.url) === session.server
    )
    const self = saved.find((e) => e.userId === userId)
    const household = self
      ? saved.filter((e) => multiServerManager.sameSiloHousehold(e, { ...self, siloAccountId: session.accountId }, token))
      : saved.filter((e) => e.siloAccountId === session.accountId)
    if (self) {
      siloSignInAgain = {
        server: { serverId: self.serverId, url: self.url, name: self.name, serverType: 'silo', version: null },
        username: self.username,
      }
    }
    for (const entry of household) await multiServerManager.removeServer(entry.serverId, entry.userId)
    await removeFromStorage('auth')
  } catch (e) {
    console.error('[auth] forgetting the ended Silo login failed', e)
  } finally {
    // Signed out whatever the storage did, or the screens stay up sending requests without a token.
    await loadServers()
    leaveSession()
    if (signedIn) router.to('/login', {}, { inHistory: false })
  }
})
