// Self-check for siloSession.js's refresh during a sign-out, with the network stubbed:
//   node --conditions=browser src/services/siloSession.check.mjs
// A refused refresh ends the login and sends the app to sign-in, except while that login is being
// signed out, so ending an expired login on Silo doesn't bounce the app to sign-in.
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const src = join(dirname(fileURLToPath(import.meta.url)), '..')
const STUBS = {
  'services/storage.js': `export const getFromStorage = async () => null
    export const saveToStorage = async (key, value) => globalThis.__save?.(key, value)`,
  'services/secureFetch.js': `export const corsFreeFetch = (url, init) => globalThis.__fetch(url, init)`,
  'utils/requestQueue.js': `export const mediaServerQueue = { run: (fn) => fn() }`,
  'utils/connectionErrors.js': `export const classifyError = () => 'network'`,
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
const silo = await import('./siloSession.js')

const SILO = 'http://silo.test'
const refused = async () => ({ ok: false, status: 401, headers: { get: () => null }, text: async () => '{}', json: async () => ({}) })
globalThis.__fetch = refused

let ended = 0
silo.onSiloSessionEnded(() => { ended++ })
const open = () => silo.openSiloSession(SILO, 'acct', { accessToken: 'a', refreshToken: 'r', expiresAt: Date.now() - 1000, lifetimeMs: 3600000 })

let failed = 0
const test = async (name, fn) => {
  try {
    await fn()
    console.log(`ok - ${name}`)
  } catch (e) {
    failed++
    console.log(`not ok - ${name}\n  ${e.stack}`)
  }
}

await test('a refused refresh ends the login and tells the app', async () => {
  ended = 0
  const session = open()
  assert.equal(await silo.refreshSiloSession(session), false)
  assert.equal(session.tokens, null)
  assert.equal(ended, 1)
})

await test('a refused refresh while the login is signed out ends it quietly', async () => {
  ended = 0
  const session = open()
  session.signingOut = session.identity
  assert.equal(await silo.refreshSiloSession(session), false)
  assert.equal(session.tokens, null)
  assert.equal(ended, 0)
})

await test('a login opened again after a sign-out is told about its own refused refresh', async () => {
  ended = 0
  const session = open()
  session.signingOut = session.identity
  const again = open()
  assert.equal(again, session)
  assert.equal(await silo.refreshSiloSession(again), false)
  assert.equal(ended, 1)
})

await test('session writes land in order, so a slow one cannot bring back a closed login', async () => {
  const first = silo.openSiloSession(SILO, 'one', { accessToken: 'a1', refreshToken: 'r1' })
  const second = silo.openSiloSession(SILO, 'two', { accessToken: 'a2', refreshToken: 'r2' })
  await new Promise((resolve) => setTimeout(resolve, 0))
  let stored = null
  let calls = 0
  // The first write is the slowest, the way a DB8 del that runs to its timeout is.
  globalThis.__save = (key, value) => {
    const delay = calls++ === 0 ? 30 : 0
    return new Promise((resolve) => setTimeout(() => { stored = value; resolve(true) }, delay))
  }
  silo.closeSiloSession(first)
  silo.closeSiloSession(second)
  await new Promise((resolve) => setTimeout(resolve, 60))
  delete globalThis.__save
  assert.equal(calls, 2)
  assert.ok(!stored.some((entry) => entry.accountId === 'one' || entry.accountId === 'two'))
})

await test('the profiles of every saved account are read with their own login and never refresh it', async () => {
  const { siloImageUrl } = await import('../utils/siloUrls.js')
  const asked = []
  const answer = (status, body) => async (url, init) => {
    asked.push(`${init.method} ${url} ${init.headers.Authorization}`)
    return { ok: status < 400, status, headers: { get: () => null }, text: async () => JSON.stringify(body) }
  }
  const hour = 3600000
  const fresh = silo.openSiloSession(SILO, 'house', { accessToken: 'h1', refreshToken: 'hr', expiresAt: Date.now() + hour, lifetimeMs: hour })
  silo.openSiloSession(SILO, 'stale', { accessToken: 's1', refreshToken: 'sr', expiresAt: Date.now() - 1000, lifetimeMs: hour })
  const accounts = [
    { serverType: 'silo', serverId: 'srv', url: SILO, siloAccountId: 'house', userId: 'p1' },
    { serverType: 'silo', url: SILO, siloAccountId: 'house', userId: 'p2' },
    { serverType: 'silo', url: SILO, siloAccountId: 'stale', userId: 'p3' },
    { serverType: 'jellyfin', url: SILO, userId: 'j' },
  ]
  globalThis.__fetch = answer(200, { items: [{ id: 7, name: 'Kid', has_pin: true, avatar_url: '/avatars/7.png?sig=1' }, { id: 8, name: 'Plain' }] })
  const read = await silo.readSiloHouseholds(accounts)
  assert.equal(read.length, 1)
  assert.equal(read[0].serverId, 'srv')
  assert.equal(read[0].siloAccountId, 'house')
  assert.deepEqual(read[0].profiles.map((p) => [p.id, p.name, p.hasPin, !!p.imageTag]), [['7', 'Kid', true, true], ['8', 'Plain', false, false]])
  assert.deepEqual(asked, [`GET ${SILO}/api/v2/profiles Bearer h1`], 'one read per account, none for an expired login')
  assert.equal(siloImageUrl(SILO, '7', 'Primary'), `${SILO}/avatars/7.png?sig=1`)
  globalThis.__fetch = answer(200, { items: [{ id: 7, name: 'Kid' }] })
  assert.equal((await silo.readSiloHouseholds(accounts))[0].profiles[0].imageTag, null)
  assert.equal(siloImageUrl(SILO, '7', 'Primary'), null, 'a removed picture is forgotten')

  // Due for a refresh and refused: still no refresh, and the login stays.
  asked.length = 0
  fresh.tokens = { ...fresh.tokens, expiresAt: Date.now() + 30000 }
  const tokens = fresh.tokens
  globalThis.__fetch = answer(401, {})
  assert.deepEqual(await silo.readSiloHouseholds(accounts), [])
  assert.deepEqual(asked, [`GET ${SILO}/api/v2/profiles Bearer h1`])
  assert.equal(fresh.tokens, tokens)
  globalThis.__fetch = refused
})

if (failed) process.exit(1)
