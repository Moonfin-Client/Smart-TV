// node --conditions=browser src/platform/vidaa/storage.check.mjs
import assert from 'node:assert/strict'
import { initStorage, getFromStorage, saveToStorage, removeFromStorage, clearAllStorage, getAllKeys } from './storage.js'

// An earlier install left JSON accounts and settings, but a plain device ID.
const users = { first: { accessToken: 'sample-a' }, second: { accessToken: 'sample-b' } }
const servers = { home: { url: 'https://media.example.org', users } }
const settings = { vidaaTruehd: true, vidaaDts: false }
const other = [['other_art_cache', 'image'], ['moonfin2_settings', 'unrelated']]
const data = new Map([
  ...other,
  ['moonfin__deviceId', 'sample-device'],
  ['moonfin_jellyfin_servers', JSON.stringify(servers)],
  ['moonfin_jellyfin_active_server', '"home"'],
  ['moonfin_jellyfin_active_user', '"second"'],
  ['moonfin_settings', JSON.stringify(settings)],
])

let attempts = 0
let full = false
const storage = {
  get length() { return data.size },
  key: i => [...data.keys()][i] ?? null,
  getItem: key => data.get(key) ?? null,
  removeItem: key => data.delete(key),
  setItem(key, value) {
    attempts++
    if (full || data.has('moonfin_art_cache')) throw new DOMException('Full', 'QuotaExceededError')
    data.set(key, String(value))
  },
}

// Some Node versions expose a getter that throws without a storage file.
const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: storage })
try {
  assert.equal(await initStorage(), true)
  assert.equal(await getFromStorage('_deviceId'), 'sample-device')
  assert.deepEqual(await getFromStorage('settings'), settings)
  assert.equal(await getFromStorage('missing'), null)

  const kept = [...data]
  for (const key of ['art_cache', 'subtitle_temp', 'poster_preview']) data.set('moonfin_' + key, 'temporary')
  assert.equal(await saveToStorage('language', 'en'), true)
  assert.equal(attempts, 2)
  assert.equal(data.get('moonfin_language'), '"en"')
  assert.equal(await removeFromStorage('language'), true)
  assert.deepEqual([...data], kept)

  full = true
  attempts = 0
  const error = console.error
  try {
    console.error = (_, cause) => assert.equal(cause.name, 'QuotaExceededError')
    assert.equal(await saveToStorage('settings', { vidaaDts: true }), false)
  } finally {
    console.error = error
  }
  assert.equal(attempts, 2)
  assert.deepEqual([...data], kept)
  assert.deepEqual(await getFromStorage('jellyfin_servers'), servers)
  assert.equal(await getFromStorage('jellyfin_active_server'), 'home')
  assert.equal(await getFromStorage('jellyfin_active_user'), 'second')
  assert.deepEqual((await getAllKeys()).sort(), ['_deviceId', 'jellyfin_active_server', 'jellyfin_active_user', 'jellyfin_servers', 'settings'])
  assert.equal(await clearAllStorage(), true)
  assert.deepEqual([...data], other)
} finally {
  if (original) Object.defineProperty(globalThis, 'localStorage', original)
  else delete globalThis.localStorage
}
console.log('vidaa storage ok')
