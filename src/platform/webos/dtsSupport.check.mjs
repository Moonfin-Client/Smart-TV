// Which containers get DTS offered by webOS version: LG's 2020 and 2021 sets (webOS 5 and 6) have no DTS although the
// docs list it in MKV, so there the engine's answer or the opt-in decides. From webOS 23 the tv.model.edidType key
// decides, and the opt-in stands in for it where the set refuses it.
//   node --conditions=browser src/platform/webos/dtsSupport.check.mjs
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

registerHooks({
  resolve(spec, ctx, next) {
    if (spec.startsWith('.') && !/\.m?js$/.test(spec)) spec += '.js'
    return next(spec, ctx)
  },
})
const { getDtsContainerSupport } = await import('./deviceProfile.js')

const engine = (answer) => {
  globalThis.document = { createElement: () => ({ canPlayType: (type) => (/dts/.test(type) ? answer : '') }) }
}

// An LG C1 (webOS 6) answers "" for DTS: no DTS anywhere.
engine('')
for (const v of [5, 6]) assert.deepEqual(getDtsContainerSupport(v), { mkv: false, mp4: false, ts: false, avi: false }, `webOS ${v}, engine without DTS`)
// The same versions keep MKV when the engine says it plays DTS.
engine('probably')
for (const v of [5, 6]) assert.equal(getDtsContainerSupport(v).mkv, true, `webOS ${v}, engine with DTS`)
// webOS 22 and webOS 4 keep the documented support whatever the engine says.
engine('')
assert.deepEqual(getDtsContainerSupport(22), { mkv: true, mp4: false, ts: false, avi: false })
assert.deepEqual(getDtsContainerSupport(4), { mkv: true, mp4: false, ts: false, avi: true })

// From webOS 23 the key decides. An LG C5 refuses it and its engine says no, so it gets no DTS (#625).
const none = { mkv: false, mp4: false, ts: false, avi: false }
const all = { mkv: true, mp4: true, ts: true, avi: false }
assert.deepEqual(getDtsContainerSupport(26, 'TrueHD+dts'), all)
assert.deepEqual(getDtsContainerSupport(26, 'TrueHD'), none)
assert.deepEqual(getDtsContainerSupport(26), none)
// A rooted LG C2 on webOS 26 plays DTS but looks the same from here, so its owner can opt in (#860).
globalThis.window = { localStorage: { getItem: (key) => (key === 'moonfin.experimentalDts' ? 'true' : null) } }
assert.deepEqual(getDtsContainerSupport(26), all)
// A set that lets the key be read is still believed.
assert.deepEqual(getDtsContainerSupport(26, 'TrueHD'), none)
// On webOS 5 and 6 the opt-in brings back MKV, the one container LG lists there. The rest go by the version alone.
for (const v of [5, 6]) assert.deepEqual(getDtsContainerSupport(v), { ...none, mkv: true }, `webOS ${v}, opted in`)
assert.deepEqual(getDtsContainerSupport(22), { ...none, mkv: true })
assert.deepEqual(getDtsContainerSupport(4), { ...none, mkv: true, avi: true })
delete globalThis.window
delete globalThis.document
console.log('dtsSupport ok')
