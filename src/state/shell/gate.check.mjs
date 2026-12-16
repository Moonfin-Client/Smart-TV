// Self-check for gate.js's PIN check on a Silo profile, with the server and the saved profiles stubbed:
//   node --conditions=browser src/state/shell/gate.check.mjs
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const src = join(dirname(fileURLToPath(import.meta.url)), '../..')
const noop = (names) => names.map((n) => `export const ${n} = async () => {}`).join('\n')
const STUBS = {
  'services/i18n.js': `export default (s) => s`,
  'services/jellyfinApi.js': `export const getApiKey = () => 'token'`,
  'services/multiServerManager.js': `export const getActiveServer = async () => globalThis.__saved
    export const setServerWithoutUser = async () => {}`,
  'services/serverPinApi.js': `export const PIN_VALID = 'valid', PIN_WRONG = 'wrong', PIN_LOCKED = 'locked', PIN_NONE = 'none', PIN_UNAVAILABLE = 'unavailable'
    export const getServerPinStatus = async () => globalThis.__status
    export const signInPinStillUnlocked = async () => false
    export const verifyServerPin = async () => globalThis.__verdict
    ${noop(['removeServerPin', 'removeServerPinFor', 'setServerPin'])}`,
  'utils/setupWizardGate.js': `export const shouldRun = async () => false
    export const deferThisLaunch = () => {}`,
  'state/settings.js': `const values = (globalThis.__settings = {})
    export const all = () => values
    export const update = (changes) => Object.assign(values, changes)`,
  'state/store.js': `const s = { authenticated: true, serverUrl: 'http://silo.test', serverType: 'silo', userId: 'kid', user: { Id: 'kid', Policy: {} } }
    export const getStore = () => s`,
  'state/auth.js': `export const saves = (globalThis.__saves = [])
    export const saveSiloHasPin = async (...args) => { saves.push(args) }
    export const siloProfileLocked = (saved) => !!saved && saved.serverType === 'silo' && saved.siloHasPin
    ${noop(['forgetPrevious', 'leaveSession', 'readUser', 'returnToPrevious'])}`,
  'state/session.js': noop(['afterSignIn', 'settingsRead']),
  'state/shell/shellState.js': `export const shellApp = () => null`,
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
const { enterApp, submitPin } = await import('./gate.js')

const settle = () => new Promise((r) => setImmediate(r))
// Where enterApp sends the viewer, for a saved profile and Silo's answer on its PIN (null: no answer).
const enter = async (siloHasPin, status) => {
  globalThis.__saved = { serverId: 'silo-1', userId: 'kid', serverType: 'silo', siloHasPin }
  globalThis.__status = status
  globalThis.__saves.length = 0
  for (const k of Object.keys(globalThis.__settings)) delete globalThis.__settings[k]
  const went = []
  await enterApp({ to: (path) => went.push(path) })
  await settle()
  return went[0]
}

let failures = 0
const test = async (name, fn) => {
  try {
    await fn()
    console.log('ok  ', name)
  } catch (e) {
    failures++
    console.log('FAIL', name, '\n', e)
  }
}

await test('A profile known to have a PIN asks for it when Silo does not answer', async () => {
  assert.equal(await enter(true, null), '/pin')
})

await test('A profile known to have a PIN asks for it when Silo says so, and keeps that PIN as the server\'s', async () => {
  assert.equal(await enter(true, true), '/pin')
  assert.equal(globalThis.__settings.userPins.kid.server, true)
})

await test('A PIN only Silo holds is not judged here while Silo can\'t be reached', async () => {
  assert.equal(await enter(true, null), '/pin')
  globalThis.__verdict = { result: 'unavailable' }
  assert.equal(await submitPin('1234'), 'Unable to connect to server')
  assert.equal(globalThis.__settings.userPins.kid.failed, 0)
  globalThis.__verdict = { result: 'valid' }
  assert.equal(await submitPin('1234'), null)
})

await test('A PIN removed on another device opens the profile and is saved as gone', async () => {
  assert.equal(await enter(true, false), '/home')
  assert.deepEqual(globalThis.__saves, [['silo-1', 'kid', false]])
})

await test('A profile without a PIN opens when Silo does not answer', async () => {
  assert.equal(await enter(false, null), '/home')
})

console.log(failures ? `\n${failures} failed` : '\nall passed')
process.exit(failures ? 1 : 0)
