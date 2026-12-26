// node --conditions=browser src/platform/vidaa/keys.check.mjs
import assert from 'node:assert/strict'
import { KEY_MAP } from '../../app/keys.js'

process.env.REACT_APP_PLATFORM = 'vidaa'
const { KEYS, isBackKey, pageDirection, registerKeys, remoteShortcut } = await import('../../utils/keys.js')
globalThis.window = new EventTarget()
registerKeys()
const send = (props, type = 'keydown') => {
  const event = Object.assign(new Event(type), { keyCode: 0, which: 0 }, props)
  window.dispatchEvent(event)
  return event
}

for (const type of ['keydown', 'keyup']) {
  const back = send({ keyCode: 166, key: 'BrowserBack' }, type)
  assert.equal(back.keyCode, 461)
  assert.equal(back.which, 461)
  assert.ok(isBackKey(back))
  assert.ok(KEY_MAP.Back.includes(back.keyCode))
  assert.ok(isBackKey(send({ key: 'GoBack' }, type)))
  assert.equal(send({ key: 'OK' }, type).keyCode, KEY_MAP.Enter)
  assert.equal(send({ key: 'OK', which: 13 }, type).keyCode, KEY_MAP.Enter)
  assert.equal(send({ code: 'MediaPlayPause' }, type).keyCode, KEYS.PLAY_PAUSE)
  assert.equal(send({ keyCode: 179 }, type).keyCode, KEYS.PLAY_PAUSE)
  assert.equal(pageDirection(send({ keyCode: 177 }, type).keyCode), -1)
  assert.equal(pageDirection(send({ key: 'MediaTrackNext' }, type).keyCode), 1)
}
assert.equal(remoteShortcut(send({ keyCode: 458 })), 'guide')
assert.equal(KEYS.EXIT, 502)
for (const keyCode of [8, 229, ...Object.values(KEYS)]) {
  assert.equal(send({ keyCode, key: 'Back' }).keyCode, keyCode, 'keep native codes')
}
assert.equal(send({ key: 'OK', isComposing: true }).keyCode, 0)
assert.equal(send({ keyCode: 166, altKey: true }).keyCode, 166)

for (const platform of ['tizen', 'webos', 'vega', 'xbox', 'roku']) {
  process.env.REACT_APP_PLATFORM = platform
  globalThis.window = new EventTarget()
  registerKeys()
  assert.equal(send({ keyCode: 166 }).keyCode, 166, platform)
  assert.equal(send({ key: 'OK' }).keyCode, 0, platform)
}
