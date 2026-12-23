// Self-check for auth.js's Silo sign-in and Sign Out with the saved servers in memory and the server APIs stubbed:
//   node --conditions=browser src/state/auth.check.mjs
// Signing out of any profile of a Silo account takes the account's other profiles with it and ends
// the login on Silo once, while other accounts and servers stay saved. A Jellyfin or Emby user's
// token is ended on its server. Sign Out All Users ends every login.
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const src = join(dirname(fileURLToPath(import.meta.url)), '..')
const noop = (names) => names.map((n) => `export const ${n} = () => {}`).join('\n')
const STUBS = {
  'services/storage.js': `const data = (globalThis.__storage = {})
    export const initStorage = async () => {}
    export const getFromStorage = async (k) => (k in data ? JSON.parse(data[k]) : null)
    export const saveToStorage = async (k, v) => { const gate = globalThis.__saveGate; globalThis.__saveGate = null; await gate; data[k] = JSON.stringify(v); globalThis.__saves = (globalThis.__saves || 0) + 1 }
    export const removeFromStorage = async (k) => { delete data[k] }`,
  'services/secureFetch.js': `export const platformFetch = async () => ({ ok: false })`,
  'utils/connectionErrors.js': `export const detectServerType = () => null`,
  'services/jellyfinApi.js': `const auth = (globalThis.__auth = { url: null, type: 'jellyfin', userId: null, token: null })
    export const logouts = (globalThis.__logouts = [])
    export const setServer = (u) => { auth.url = u }
    export const setServerType = (t) => { auth.type = t }
    export const setAuth = (id, token) => { auth.userId = id; auth.token = token }
    export const getServerUrl = () => auth.url
    export const getServerType = () => auth.type
    export const getUserId = () => auth.userId
    export const getApiKey = () => auth.token
    export const reportCapabilities = () => {}
    export const initDeviceId = async () => {}
    export const readSavedSiloHouseholds = async () => { globalThis.__picture = globalThis.__nextPicture; return globalThis.__households || [] }
    export const getUserImageUrl = () => globalThis.__picture || null
    export const createApiForServer = (url, token, userId, type) => ({
      logout: async () => { logouts.push({ url, token, userId, type, loaded: globalThis.__sessionsLoaded === true, signedInAs: globalThis.__store?.userId }); await globalThis.__logoutGate },
    })
    export const api = { getUserConfiguration: async () => ({ Id: auth.userId, Name: 'user ' + auth.userId }) }`,
  'services/i18n.js': `export default (s) => s`,
  'services/animeMarkersApi.js': noop(['clearAnimeMarkerCache']),
  'services/posterBadgesApi.js': noop(['clearPosterBadges']),
  'services/libraryScope.js': noop(['resetLibraryScope']),
  'services/blockedContentGate.js': noop(['resetBlockedContentGate']),
  'services/mergedTitleReads.js': noop(['clearMergedTitleReads']),
  'services/itemMembershipService.js': noop(['clearMembershipCache']),
  'services/serverSocket.js': noop(['connect', 'disconnect', 'onMessage']) + '\nexport const onConnectionChange = () => () => {}',
  'services/userDataSync.js': noop(['bindTo', 'reset']),
  'services/remoteControl.js': noop(['bindTo', 'reset']) + '\nexport const runPlayerCommand = async () => {}',
  'services/plexTv.js': `export const bestPlexAddress = async (e) => e.url`,
  'services/siloSession.js': noop(['onSiloTokensRotated']) + `
    export const onSiloSessionEnded = (listener) => { globalThis.__endLogin = listener }
    export const siloServerKey = (u) => u
    export const loadSiloSessions = async () => { globalThis.__sessionsLoaded = true }
    export const siloSessionFor = (server, token) => (globalThis.__siloSessions || []).find((s) => s.server === server && (s.tokens.accessToken === token || s.aliases.includes(token))) || null`,
  'utils/signInPin.js': noop(['noteProvedSignIn']),
  'state/settingsSync.js': `export const flushes = (globalThis.__flushes = [])
    export const flushSettingsPush = async () => { flushes.push(globalThis.__auth.token) }`,
  'state/store.js': `const s = (globalThis.__store = {}); export const getStore = () => s`,
  'state/audioPlayer.js': `export const audio = { active: false }\nexport const stop = () => {}`,
  'state/shell/access.js': noop(['stopAccess']),
  'state/serverEvents.js': noop(['stopServerEvents']),
  'state/serverThemes.js': `export const hydrateServerThemes = async (url) => { globalThis.__hydrated = url }`,
  'app/router.js': `export const router = { to: () => {} }`,
}

registerHooks({
  resolve(spec, ctx, next) {
    if ((spec.startsWith('.') || spec.startsWith('file:')) && !/\.(m?js|json)$/.test(spec)) spec += '.js'
    return next(spec, ctx)
  },
  load(url, ctx, next) {
    const rel = url.startsWith('file:') ? fileURLToPath(url).slice(src.length + 1) : ''
    if (STUBS[rel]) return { format: 'module', shortCircuit: true, source: STUBS[rel] }
    return next(url, ctx)
  },
})
const auth = await import('./auth.js')
const msm = await import('../services/multiServerManager.js')
const { logouts } = await import('../services/jellyfinApi.js')

const SILO = 'http://silo.test'
const JELLYFIN = 'http://jellyfin.test'
const EMBY = 'http://emby.test'
const PLEX = 'http://plex.test'

// A Silo account with two profiles, a second Silo account on the same server, and a Jellyfin user.
const seed = async () => {
  for (const k of Object.keys(globalThis.__storage)) delete globalThis.__storage[k]
  logouts.length = 0
  globalThis.__store.authenticated = false
  globalThis.__store.userId = ''
  const silo = await msm.addServer(SILO, 'Silo', 'main', 'Main', 'tok-a', null, 'silo')
  await msm.addServer(SILO, 'Silo', 'kid', 'Kid', 'tok-a', null, 'silo')
  await msm.addServer(SILO, 'Silo', 'other', 'Other', 'tok-b', null, 'silo')
  for (const [id, account] of [['main', 'acct-a'], ['kid', 'acct-a'], ['other', 'acct-b']]) {
    await msm.updateServer(silo.serverId, null, id, { siloAccountId: account })
  }
  const jf = await msm.addServer(JELLYFIN, 'Jellyfin', 'jf', 'Jelly', 'tok-j', null, 'jellyfin')
  return { silo: silo.serverId, jf: jf.serverId }
}

const signInAs = async (serverId, userId) => assert.equal(await auth.switchUser(serverId, userId), true)
const savedUsers = async () => (await msm.getAllServersArray()).map((e) => e.userId).sort()

let failures = 0
const test = async (name, fn) => {
  try {
    await fn()
    console.log(`ok   ${name}`)
  } catch (e) {
    failures++
    console.log(`FAIL ${name}\n  ${e.message}`)
  }
}

await test('Startup hydrates the pinned server without switching accounts or contacting it', async () => {
  const ids = await seed()
  await msm.setActiveServer(ids.silo, 'main')
  const settings = { customThemeId: 'community', autoLoginBehavior: 'currentUser', autoLoginServerId: ids.jf, autoLoginUserId: 'jf' }
  await auth.hydrateStartupThemes(settings)
  assert.equal(globalThis.__hydrated, JELLYFIN)
  assert.equal((await msm.getActiveServer()).userId, 'main')
  globalThis.__hydrated = null
  await auth.hydrateStartupThemes({ ...settings, alwaysAuthenticate: true })
  assert.equal(globalThis.__hydrated, null)
})

for (const who of ['main', 'kid']) {
  await test(`Sign Out on the ${who} profile removes the whole Silo account and ends its login once`, async () => {
    const ids = await seed()
    await signInAs(ids.silo, who)
    await auth.logout()
    assert.deepEqual(await savedUsers(), ['jf', 'other'])
    assert.deepEqual(logouts.map((l) => [l.url, l.token, l.type]), [[SILO, 'tok-a', 'silo']])
    assert.equal(globalThis.__store.authenticated, true)
    assert.notEqual(globalThis.__store.userId, 'main')
    assert.notEqual(globalThis.__store.userId, 'kid')
  })
}

const profile = (id, pin = false) => ({ Id: id, Name: id, SiloHasPin: pin })
const household = (...profiles) => ({ User: profiles[0], AccessToken: 'tok-a', SiloAccountId: 'acct-a', SiloUsers: profiles })
const clear = () => {
  for (const k of Object.keys(globalThis.__storage)) delete globalThis.__storage[k]
  Object.assign(globalThis.__store, { authenticated: false, userId: '', user: null })
  globalThis.__auth.userId = null
}
const silo = { serverType: 'silo' }

for (const [what, result] of [
  ['several profiles', household(profile('main'), profile('kid'))],
  ['one profile with a PIN', household(profile('main', true))],
]) {
  await test(`A Silo sign-in with ${what} saves the household and signs nobody in`, async () => {
    clear()
    const done = await auth.finishSignIn(SILO, result, silo)
    assert.equal(globalThis.__store.authenticated, false)
    assert.equal(globalThis.__auth.userId, null)
    const saved = (await msm.getAllServersArray()).map((e) => [e.userId, e.siloAccountId, e.siloHasPin]).sort()
    assert.deepEqual(saved, result.SiloUsers.map((p) => [p.Id, 'acct-a', p.SiloHasPin]).sort())
    assert.equal(await msm.getActiveServer(), null)
    assert.equal(await msm.getActiveServerId(), done.pickOnServer)
    assert.equal(await auth.restore(), false, 'a restart signs nobody in either')
  })
}

await test('A Silo sign-in with one unlocked profile goes straight in', async () => {
  clear()
  const done = await auth.finishSignIn(SILO, household(profile('main')), silo)
  assert.equal(done.pickOnServer, undefined)
  assert.equal(globalThis.__store.userId, 'main')
  assert.equal((await msm.getActiveServer()).userId, 'main')
})

await test('Adding a Silo household leaves the signed-in user active until the pick', async () => {
  const ids = await seed()
  await signInAs(ids.jf, 'jf')
  const done = await auth.finishSignIn(SILO, household(profile('main'), profile('kid'), profile('new', true)), silo)
  assert.equal(done.pickOnServer, ids.silo)
  assert.deepEqual(await savedUsers(), ['jf', 'kid', 'main', 'new', 'other'])
  assert.equal(globalThis.__store.userId, 'jf')
  assert.equal(globalThis.__auth.userId, 'jf')
  assert.equal((await msm.getActiveServer()).userId, 'jf')
})

await test('A switch to a Silo profile whose PIN was set on another device leads to the PIN, not the sign-in', async () => {
  const ids = await seed()
  const { api } = await import('../services/jellyfinApi.js')
  const read = api.getUserConfiguration
  // Silo refuses to give out a locked profile's settings until its PIN is entered.
  api.getUserConfiguration = async () => {
    throw Object.assign(new Error('locked'), { code: 'profile_verification_required' })
  }
  try {
    await signInAs(ids.silo, 'kid')
    assert.equal((await msm.getActiveServer()).siloHasPin, true)
    // Found locked even when saving that fails.
    const saved = { ...(await msm.getActiveServer()), siloHasPin: false }
    assert.equal(auth.siloProfileLocked(saved), true)
    assert.equal(auth.siloProfileLocked({ ...saved, serverId: 'another server' }), false)
  } finally {
    api.getUserConfiguration = read
  }
})

await test('A Silo profile follows a PIN removed on another device, and keeps its flag when Silo does not answer', async () => {
  const ids = await seed()
  await signInAs(ids.silo, 'kid')
  await auth.saveSiloHasPin(ids.silo, 'kid', true)
  assert.equal((await msm.getActiveServer()).siloHasPin, true)
  await auth.saveSiloHasPin(ids.silo, 'kid', null)
  assert.equal((await msm.getActiveServer()).siloHasPin, true)
  await auth.saveSiloHasPin(ids.silo, 'other', false)
  assert.equal((await msm.getActiveServer()).siloHasPin, true)
  await auth.saveSiloHasPin('another server', 'kid', false)
  assert.equal((await msm.getActiveServer()).siloHasPin, true)
  await auth.saveSiloHasPin(ids.silo, 'kid', false)
  assert.equal((await msm.getActiveServer()).siloHasPin, false)
})

await test('Back from a locked profile returns to the account from before, once', async () => {
  const ids = await seed()
  await signInAs(ids.jf, 'jf')
  await signInAs(ids.silo, 'kid')
  assert.equal(await auth.returnToPrevious(), true)
  assert.equal(globalThis.__store.userId, 'jf')
  assert.equal(await auth.returnToPrevious(), false)
})

await test('When the account from before no longer signs in, the household being left stays the one in use', async () => {
  const ids = await seed()
  await signInAs(ids.jf, 'jf')
  await signInAs(ids.silo, 'kid')
  const { api } = await import('../services/jellyfinApi.js')
  const read = api.getUserConfiguration
  const tried = []
  api.getUserConfiguration = async () => {
    tried.push(globalThis.__auth.userId)
    throw new Error('down')
  }
  try {
    assert.equal(await auth.returnToPrevious(), false)
    assert.deepEqual(tried, ['jf'])
  } finally {
    api.getUserConfiguration = read
  }
  assert.equal((await msm.getActiveServer()).userId, 'kid')
})

await test('Giving up a sign-in on another server puts the api back on the signed-in one', async () => {
  const ids = await seed()
  await signInAs(ids.jf, 'jf')
  Object.assign(globalThis.__auth, { url: SILO, type: 'silo' })
  auth.resumeServer()
  assert.deepEqual([globalThis.__auth.url, globalThis.__auth.type], [JELLYFIN, 'jellyfin'])
})

await test('Sign Out ends the login before the next user signs in', async () => {
  const ids = await seed()
  await signInAs(ids.silo, 'main')
  let release
  globalThis.__logoutGate = new Promise((resolve) => { release = resolve })
  let done
  try {
    done = auth.logout()
    for (let i = 0; i < 50 && !logouts.length; i++) await new Promise((resolve) => setTimeout(resolve, 0))
    assert.equal(logouts.length, 1, 'the logout has started')
    assert.equal(logouts[0].signedInAs, 'main')
    await new Promise((resolve) => setTimeout(resolve, 0))
    assert.equal(globalThis.__store.userId, 'main', 'the next user waited on the logout')
  } finally {
    release()
    await done
    delete globalThis.__logoutGate
  }
  assert.ok(!['main', 'kid'].includes(globalThis.__store.userId))
})

await test('Sign Out of a Jellyfin user ends its token on the server and leaves the Silo profiles and logins alone', async () => {
  const ids = await seed()
  await signInAs(ids.jf, 'jf')
  await auth.logout()
  assert.deepEqual(await savedUsers(), ['kid', 'main', 'other'])
  assert.deepEqual(logouts.map((l) => [l.url, l.token, l.type]), [[JELLYFIN, 'tok-j', 'jellyfin']])
  assert.equal(logouts[0].signedInAs, 'jf', 'ended before the next user signed in')
})

await test('Sign Out of an Emby user ends its token on the server', async () => {
  await seed()
  const emby = await msm.addServer(EMBY, 'Emby', 'em', 'Em', 'tok-e', null, 'emby')
  await signInAs(emby.serverId, 'em')
  await auth.logout()
  assert.deepEqual(logouts.map((l) => [l.url, l.token, l.type]), [[EMBY, 'tok-e', 'emby']])
})

await test('A Jellyfin token another saved entry still holds is not ended', async () => {
  const ids = await seed()
  await msm.addServer('http://jellyfin-alias.test', 'Jellyfin 2', 'jf', 'Jelly', 'tok-j', null, 'jellyfin')
  await (await auth.removeSavedServer(ids.jf)).loggedOut
  assert.equal(logouts.length, 0)
})

await test('Removing a Plex server ends no login on the server', async () => {
  await seed()
  const plex = await msm.addServer(PLEX, 'Plex', 'px', 'Px', 'tok-p', null, 'plex')
  await (await auth.removeSavedServer(plex.serverId)).loggedOut
  assert.equal(logouts.length, 0)
})

await test('A profile saved before its account, sharing only the token, still goes with it', async () => {
  const ids = await seed()
  await msm.addServer(SILO, 'Silo', 'teen', 'Teen', 'tok-a', null, 'silo')
  await signInAs(ids.silo, 'main')
  await auth.logout()
  assert.deepEqual(await savedUsers(), ['jf', 'other'])
})

await test('Sign Out All Users removes everything and ends each login once, Silo ones after reading the stored sessions', async () => {
  const ids = await seed()
  await signInAs(ids.jf, 'jf')
  globalThis.__sessionsLoaded = false
  await auth.signOutAll()
  assert.deepEqual(await savedUsers(), [])
  assert.deepEqual(logouts.map((l) => [l.token, l.type]).sort(), [['tok-a', 'silo'], ['tok-b', 'silo'], ['tok-j', 'jellyfin']])
  assert.ok(logouts.filter((l) => l.type === 'silo').every((l) => l.loaded), 'stored sessions are read before each Silo logout')
  assert.equal(globalThis.__store.authenticated, false)
})

await test('The Silo login is not ended while another saved entry still holds its token', async () => {
  await seed()
  await auth.endLoginIfLast({ serverType: 'silo', url: SILO, accessToken: 'tok-b', userId: 'x' })
  assert.equal(logouts.filter((l) => l.token === 'tok-b').length, 0)
  await auth.endLoginIfLast({ serverType: 'silo', url: SILO, accessToken: 'tok-gone', userId: 'x' })
  assert.equal(logouts.filter((l) => l.token === 'tok-gone').length, 1)
})

await test('The Silo login is not ended when the entry still holding it moved to a refreshed token', async () => {
  await seed()
  globalThis.__siloSessions = [
    { server: SILO, tokens: { accessToken: 'tok-b' }, aliases: ['tok-b-old'] },
    { server: SILO, tokens: { accessToken: 'tok-c' }, aliases: ['tok-c-old'] },
  ]
  try {
    await auth.endLoginIfLast({ serverType: 'silo', url: SILO, accessToken: 'tok-b-old', userId: 'x' })
    // A session no saved entry holds still ends.
    await auth.endLoginIfLast({ serverType: 'silo', url: SILO, accessToken: 'tok-c-old', userId: 'x' })
  } finally {
    globalThis.__siloSessions = null
  }
  assert.equal(logouts.filter((l) => l.token === 'tok-b-old').length, 0)
  assert.equal(logouts.filter((l) => l.token === 'tok-c-old').length, 1)
})

await test('Remove Server drops every user on that server and ends each of its Silo logins once', async () => {
  const ids = await seed()
  globalThis.__sessionsLoaded = false
  const { loggedOut } = await auth.removeSavedServer(ids.silo)
  assert.deepEqual(await savedUsers(), ['jf'])
  await loggedOut
  assert.deepEqual(logouts.map((l) => [l.url, l.token, l.type]).sort(), [[SILO, 'tok-a', 'silo'], [SILO, 'tok-b', 'silo']])
  assert.ok(logouts.every((l) => l.loaded), 'stored sessions are read before each logout')
})

await test('Remove Server on a Jellyfin server ends its token and no Silo login', async () => {
  const ids = await seed()
  await (await auth.removeSavedServer(ids.jf)).loggedOut
  assert.deepEqual(await savedUsers(), ['kid', 'main', 'other'])
  assert.deepEqual(logouts.map((l) => [l.url, l.token, l.type]), [[JELLYFIN, 'tok-j', 'jellyfin']])
})

await test('Removing the signed-in user\'s Silo server pushes settings first, then switches to the next saved user', async () => {
  const ids = await seed()
  await signInAs(ids.silo, 'main')
  globalThis.__flushes.length = 0
  const { wasActive, loggedOut } = await auth.removeSavedServer(ids.silo)
  await loggedOut
  assert.equal(wasActive, true)
  assert.deepEqual(globalThis.__flushes, ['tok-a'], 'settings pushed once, while still signed in')
  assert.deepEqual(await savedUsers(), ['jf'])
  assert.equal(globalThis.__store.authenticated, true)
  assert.equal(globalThis.__store.userId, 'jf')
  assert.deepEqual(logouts.map((l) => l.token).sort(), ['tok-a', 'tok-b'])
  assert.ok(logouts.every((l) => l.signedInAs === 'main'), 'ended before the next user signed in')
})

await test('Removing the only server while signed in to it signs out', async () => {
  const ids = await seed()
  await (await auth.removeSavedServer(ids.jf)).loggedOut
  await signInAs(ids.silo, 'kid')
  const { wasActive, loggedOut } = await auth.removeSavedServer(ids.silo)
  await loggedOut
  assert.equal(wasActive, true)
  assert.deepEqual(await savedUsers(), [])
  assert.equal(globalThis.__store.authenticated, false)
})

await test('Removing another server while signed in leaves the signed-in user alone', async () => {
  const ids = await seed()
  await signInAs(ids.jf, 'jf')
  globalThis.__flushes.length = 0
  const { wasActive, loggedOut } = await auth.removeSavedServer(ids.silo)
  await loggedOut
  assert.equal(wasActive, false)
  assert.equal(globalThis.__flushes.length, 0)
  assert.equal(globalThis.__store.userId, 'jf')
  assert.deepEqual(await savedUsers(), ['jf'])
})

await test('Remove Server keeps a Silo login another saved server still uses', async () => {
  const ids = await seed()
  const copy = await msm.addServer('http://silo-alias.test', 'Silo 2', 'main2', 'Main', 'tok-a', null, 'silo')
  assert.notEqual(copy.serverId, ids.silo)
  await (await auth.removeSavedServer(ids.silo)).loggedOut
  assert.deepEqual(logouts.map((l) => l.token), ['tok-b'])
})

// What Silo lists for account acct-a now: Main renamed with a PIN, Kid gone, New added.
const reread = async (serverId, profiles) => {
  globalThis.__households = [{ serverId, siloAccountId: 'acct-a', profiles }]
  try {
    return await auth.refreshSiloHouseholds(await msm.getAllServersArray())
  } finally {
    globalThis.__households = null
  }
}
const now = [{ id: 'main', name: 'Renamed', imageTag: 'pic', hasPin: true }, { id: 'new', name: 'New', imageTag: null, hasPin: false }]

await test('The saved profiles of a Silo account follow the ones Silo lists', async () => {
  const ids = await seed()
  await signInAs(ids.silo, 'main')
  assert.equal(await reread(ids.silo, now), true)
  const saved = await msm.getAllServersArray()
  assert.deepEqual(saved.map((e) => e.userId).sort(), ['jf', 'main', 'new', 'other'], 'other accounts stay')
  const main = saved.find((e) => e.userId === 'main')
  assert.deepEqual([main.username, main.primaryImageTag, main.siloHasPin, main.accessToken], ['Renamed', 'pic', true, 'tok-a'])
  const added = saved.find((e) => e.userId === 'new')
  assert.deepEqual([added.username, added.siloAccountId, added.siloHasPin, added.accessToken], ['New', 'acct-a', false, 'tok-a'])
  assert.equal((await msm.getActiveServer()).userId, 'main')
})

await test('Silo profiles that did not change are not saved again', async () => {
  const ids = await seed()
  await signInAs(ids.silo, 'main')
  globalThis.__saves = 0
  await reread(ids.silo, now)
  assert.equal(globalThis.__saves, 1)
  await reread(ids.silo, now)
  assert.equal(globalThis.__saves, 1)
})

await test('The signed-in Silo profile stays saved after Silo loses it, and goes once another is signed in', async () => {
  const ids = await seed()
  await signInAs(ids.silo, 'kid')
  await reread(ids.silo, now)
  assert.ok((await savedUsers()).includes('kid'))
  assert.equal((await msm.getActiveServer()).userId, 'kid')
  await signInAs(ids.silo, 'main')
  await reread(ids.silo, now)
  assert.ok(!(await savedUsers()).includes('kid'))
})

await test('The signed-in Silo profile gets its new name and picture, and is left alone when nothing changed', async () => {
  const ids = await seed()
  await signInAs(ids.silo, 'main')
  const store = globalThis.__store
  store.user = { Id: 'main', Name: 'Renamed', PrimaryImageTag: 'pic', Policy: { a: 1 } }
  const { user } = store
  globalThis.__picture = '/7/avatar?sig=a#v=1'
  globalThis.__nextPicture = '/7/avatar?sig=b#v=1'
  await reread(ids.silo, now)
  assert.equal(store.user, user, 'only signed anew')
  globalThis.__nextPicture = '/7/avatar?sig=b#v=2'
  await reread(ids.silo, now)
  assert.notEqual(store.user, user, 'another picture at the same address')
  globalThis.__nextPicture = null
  await reread(ids.silo, [{ ...now[0], name: 'Again', imageTag: null }])
  assert.deepEqual(store.user, { Id: 'main', Name: 'Again', PrimaryImageTag: null, Policy: { a: 1 } })
})

await test('The nav gets a picture Moonfin had already read elsewhere', async () => {
  const ids = await seed()
  await signInAs(ids.silo, 'main')
  globalThis.__store.user = { Id: 'main', Name: 'Renamed', PrimaryImageTag: 'old' }
  globalThis.__picture = globalThis.__nextPicture = '/new'
  await reread(ids.silo, now)
  assert.equal(globalThis.__store.user.PrimaryImageTag, 'pic')
})

await test('A profile with the same id on another server is not the signed-in one', async () => {
  const ids = await seed()
  await signInAs(ids.jf, 'jf')
  await msm.updateServer(ids.silo, null, 'kid', { siloAccountId: 'acct-a' })
  const copy = await msm.addServer('http://copy.test', 'Copy', 'main', 'Main', 'tok-c', null, 'silo')
  await signInAs(copy.serverId, 'main')
  const { user } = globalThis.__store
  await reread(ids.silo, [now[1]])
  assert.equal(globalThis.__store.user, user)
  assert.deepEqual((await msm.getAllServersArray()).filter((e) => e.serverId === ids.silo).map((e) => e.userId).sort(), ['new', 'other'])
})

// A held __saveGate stops the next save only.
const held = (key) => {
  let release
  globalThis[key] = new Promise((resolve) => { release = resolve })
  return () => { globalThis[key] = null; release() }
}
const later = () => new Promise((resolve) => setTimeout(resolve, 5))

await test('Sign Out while the Silo profiles are being saved takes the whole account', async () => {
  const ids = await seed()
  await signInAs(ids.silo, 'main')
  const release = held('__saveGate')
  const read = reread(ids.silo, now)
  await later()
  const out = auth.logout()
  await later()
  release()
  await Promise.all([read, out])
  assert.deepEqual(await savedUsers(), ['jf', 'other'])
  assert.deepEqual(logouts.map((l) => l.token), ['tok-a'])
})

await test('Silo profiles read during Sign Out are not saved', async () => {
  const ids = await seed()
  await signInAs(ids.silo, 'main')
  const release = held('__logoutGate')
  const out = auth.logout()
  await later()
  assert.equal(await reread(ids.silo, now), false)
  release()
  await out
  assert.deepEqual(await savedUsers(), ['jf', 'other'])
})

await test('A login Silo ended during a save goes even when another server is opened meanwhile', async () => {
  const ids = await seed()
  await signInAs(ids.silo, 'main')
  const api = await import('../services/jellyfinApi.js')
  const { siloServerKey } = await import('../services/siloSession.js')
  const release = held('__saveGate')
  const read = reread(ids.silo, now)
  await later()
  const ended = globalThis.__endLogin({ server: siloServerKey(api.getServerUrl()), accountId: 'acct-a' })
  api.setServer('http://elsewhere.test')
  release()
  await Promise.all([read, ended])
  assert.deepEqual(await savedUsers(), ['jf', 'other'])
})

await test('A failed save of the Silo profiles does not stop a later Sign Out', async () => {
  const ids = await seed()
  await signInAs(ids.silo, 'main')
  globalThis.__saveGate = Promise.reject(new Error('full'))
  await assert.rejects(reread(ids.silo, now))
  await auth.logout()
  assert.deepEqual(await savedUsers(), ['jf', 'other'])
})

await test('With nobody signed in, a lost Silo profile that was used last leaves its server without a user', async () => {
  const ids = await seed()
  await msm.setActiveServer(ids.silo, 'kid')
  await reread(ids.silo, now)
  assert.ok(!(await savedUsers()).includes('kid'))
  assert.equal(await msm.getActiveServer(), null)
  assert.equal(await msm.getActiveServerId(), ids.silo)
})

await test('An empty answer, a failed read or an account signed out meanwhile changes nothing', async () => {
  const ids = await seed()
  await reread(ids.silo, [])
  assert.deepEqual(await savedUsers(), ['jf', 'kid', 'main', 'other'])
  assert.equal(await auth.refreshSiloHouseholds([]), false)
  assert.deepEqual(await savedUsers(), ['jf', 'kid', 'main', 'other'])
  await signInAs(ids.silo, 'main')
  await auth.logout()
  await reread(ids.silo, now)
  assert.deepEqual(await savedUsers(), ['jf', 'other'])
})

if (failures) {
  console.log(`\n${failures} failing`)
  process.exit(1)
}
console.log('\nall passed')
