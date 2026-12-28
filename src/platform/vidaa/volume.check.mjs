// The VIDAA volume calls against a faked window. The browser's setters return before the TV has
// answered and say nothing when it refuses, so a write counts only once the setting reads back.
//   node --conditions=browser src/platform/vidaa/volume.check.mjs
import assert from 'node:assert/strict'

const { getVolumeState, setVolume, setMuted } = await import('./volume.js')

// The TV as a page sees it: writes land a moment later, and the volume one can be refused.
const tv = { volume: 8, mute: 0, takesVolume: true }
globalThis.window = {
  Hisense_GetVolume: () => tv.volume,
  Hisense_GetMute: () => tv.mute,
  Hisense_SetVolume: (level) => { if (tv.takesVolume) setTimeout(() => { tv.volume = level }, 50) },
  TvInfo_setParam: (key, value) => {
    setTimeout(() => { if (key === 'soundMute') tv.mute = Number(value) }, 50)
    return true
  },
}

assert.deepEqual(await getVolumeState(), { volume: 8, muted: false })

assert.equal(await setMuted(true), true, 'mute lands')
assert.equal(tv.mute, 1)
assert.deepEqual(await getVolumeState(), { volume: 8, muted: true })
assert.equal(await setMuted(false), true, 'unmute lands')
assert.equal(tv.mute, 0)

assert.equal(await setVolume(20.4), true, 'a level the TV takes')
assert.equal(tv.volume, 20)
assert.equal(await setVolume(250), true, 'a level past the top is the top')
assert.equal(tv.volume, 100)

// What firmware U09.60 does with a web app's write of the volume: nothing, without a word.
tv.takesVolume = false
assert.equal(await setVolume(30), false, 'a refused level is reported as not set')
assert.equal(tv.volume, 100)

// A browser without the calls.
delete globalThis.window.TvInfo_setParam
assert.equal(await setMuted(true), false, 'no setter to mute with')
globalThis.window = {}
assert.equal(await getVolumeState(), null)
assert.equal(await setVolume(10), false)

delete globalThis.window
console.log('vidaa volume ok')
