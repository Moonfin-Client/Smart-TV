// Self-check for notificationPrefs.js: node --conditions=browser src/services/notificationPrefs.check.mjs
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

const stub = (src) => `data:text/javascript,${encodeURIComponent(src)}`
const STUBS = {
  storage: stub('const m = {}; export const getFromStorage = async (k) => m[k] && JSON.parse(m[k]); export const saveToStorage = async (k, v) => { m[k] = JSON.stringify(v) }'),
  seerrApi: stub(`export const getMoonfinNotificationPrefs = (...a) => globalThis.__get(...a)
export const saveMoonfinNotificationPrefs = (...a) => globalThis.__save(...a)`),
}
registerHooks({
  resolve(spec, ctx, next) {
    const m = /\/(storage|seerrApi)(\.js)?$/.exec(spec)
    if (m) return { url: STUBS[m[1]], shortCircuit: true }
    if (spec.startsWith('.') && !/\.m?js$/.test(spec)) spec += '.js'
    return next(spec, ctx)
  },
})

let saves = []
let fail = false
let gets = 0
let server = {}
globalThis.__save = async (prefs) => {
  if (fail) throw new Error('offline')
  saves.push(prefs)
}
globalThis.__get = async () => {
  gets++
  return server
}
const P = await import('./notificationPrefs.js')
const S = 'http://jf:8096'

// A server with the notification center gets only the choice that changed.
await P.setNotificationPref(S, 't', 'u1', 'notifyOnNewMedia', true, true)
assert.deepEqual(saves, [{ notifyOnNewMedia: true }])
assert.equal((await P.loadNotificationPrefs(S, 'u1')).notifyOnNewMedia, true)

// An older plugin replaces all four, so it gets all four.
saves = []
await P.setNotificationPref(S, 't', 'u2', 'notifyOnIssues', false, false)
assert.deepEqual(saves, [{ notifyOnNewRequests: true, notifyOnLibraryAdded: true, notifyOnIssues: false, notifyOnNewMedia: false }])

// A save that failed goes up at the next sign in, alone, and the server's copy isn't read over it.
saves = []
fail = true
await P.setNotificationPref(S, 't', 'u3', 'newMediaScope', 'watching', true)
fail = false
server = { newMediaScope: 'all', notifyOnNewMedia: true }
await P.syncNotificationPrefs(S, 't', 'u3', true)
assert.deepEqual(saves, [{ newMediaScope: 'watching' }])
assert.equal(gets, 0)
assert.equal((await P.loadNotificationPrefs(S, 'u3')).newMediaScope, 'watching')

// With nothing waiting, sign in takes the server's copy, admin defaults filled in.
server = { notifyOnNewMedia: true, notifyOnRecordings: false, newMediaScope: 'watching', newMediaLibraryIds: ['abc'], quietHoursEnabled: true }
await P.syncNotificationPrefs(S, 't', 'u4', true)
const taken = await P.loadNotificationPrefs(S, 'u4')
assert.equal(taken.notifyOnNewMedia, true)
assert.equal(taken.notifyOnRecordings, false)
assert.deepEqual(taken.newMediaLibraryIds, ['abc'])
assert.equal('quietHoursEnabled' in taken, false)

// A choice changed again while its save was on the way stays flagged, so the newer value still goes up.
saves = []
let release
globalThis.__save = (prefs) => {
  saves.push(prefs)
  if (saves.length > 1) return Promise.resolve()
  return new Promise((resolve) => {
    release = resolve
  })
}
const first = P.setNotificationPref(S, 't', 'u5', 'newMediaLibraryIds', ['a'], true)
await new Promise((resolve) => setTimeout(resolve, 0))
const second = P.setNotificationPref(S, 't', 'u5', 'newMediaLibraryIds', ['a', 'b'], true)
await new Promise((resolve) => setTimeout(resolve, 0))
release()
await Promise.all([first, second])
assert.deepEqual(saves.at(-1), { newMediaLibraryIds: ['a', 'b'] })
assert.deepEqual((await P.loadNotificationPrefs(S, 'u5')).newMediaLibraryIds, ['a', 'b'])
saves = []
await P.syncNotificationPrefs(S, 't', 'u5', true)
assert.equal(saves.length, 0, 'nothing left to send')

assert.equal(P.notificationChoicesKept({ notificationCenter: true }, 'plex'), true)
assert.equal(P.notificationChoicesKept({}, 'plex'), false)
assert.equal(P.notificationChoicesKept({}, 'emby'), true)
assert.equal(P.notificationChoicesKept(null, 'jellyfin'), false)

console.log('notificationPrefs ok')
