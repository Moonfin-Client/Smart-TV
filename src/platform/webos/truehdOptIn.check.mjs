// TrueHD on webOS is only offered on the opt-in, and only while a receiver takes the bitstream, with the
// Luna services stubbed:
//   node --conditions=browser src/platform/webos/truehdOptIn.check.mjs
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

const STUBS = {
  'LS2Request.js': `export default class LS2Request {
      send({ service, onSuccess }) {
        onSuccess(service === 'luna://com.webos.settingsservice' ? { settings: globalThis.__sound } : {})
      }
    }`,
  'lunaDeviceInfo.js': `export default (cb) => cb({ modelName: 'OLED65C4AUA', sdkVersion: '10.3.1', version: '10.3.1', uhd: true })`,
  serverLogger: `export default { playback() {} }`,
  videoRange: `export const videoRangeTypeOf = (s) => s?.VideoRangeType`,
}
const stubFor = (spec) => Object.keys(STUBS).find((k) => spec.endsWith(k))
registerHooks({
  resolve(spec, ctx, next) {
    const stub = stubFor(spec)
    if (stub) return { url: `stub:${stub}`, shortCircuit: true }
    if (spec.startsWith('.') && !/\.m?js$/.test(spec)) spec += '.js'
    return next(spec, ctx)
  },
  load(url, ctx, next) {
    if (url.startsWith('stub:')) return { format: 'module', shortCircuit: true, source: STUBS[url.slice(5)] }
    return next(url, ctx)
  },
})

const store = {}
globalThis.window = { localStorage: { getItem: (k) => store[k] ?? null } }
globalThis.document = { createElement: () => ({ canPlayType: () => '' }) }
const { getDeviceCapabilities, getJellyfinDeviceProfile } = await import('./deviceProfile.js')
const { isAudioStreamPlayable } = await import('./video.js')

const mkvAudio = async (options = {}) =>
  (await getJellyfinDeviceProfile(options)).DirectPlayProfiles.filter((p) => p.Container === 'mkv').flatMap((p) => p.AudioCodec.split(','))
const truehd = { Codec: 'truehd' }
const eac3 = (channels, bitrate) => ({ Codec: 'eac3', Channels: channels, BitRate: bitrate })

// A stock set, sound to a receiver over eARC: no TrueHD, as before.
globalThis.__sound = { soundOutput: 'external_arc', soundOutputDigital: 'passThrough' }
assert.equal((await getDeviceCapabilities()).truehd, false)
assert.ok(!(await mkvAudio()).includes('truehd'))
assert.equal(isAudioStreamPlayable(truehd, await getDeviceCapabilities()), false)
// webOS 25+ bitstreams E-AC-3 7.1 up to 768 kbps. Blu-ray 7.1 (Mad Max is 1536 kbps) is stereo PCM.
const webos26 = { eac3: true, ac3: true, webosVersion: 26 }
assert.equal(isAudioStreamPlayable(eac3(6, 1536000), webos26), true)
assert.equal(isAudioStreamPlayable(eac3(8, 640000), webos26), true)
assert.equal(isAudioStreamPlayable(eac3(8, 768000), webos26), true)
assert.equal(isAudioStreamPlayable(eac3(8, 1536000), webos26), false)
assert.equal(isAudioStreamPlayable(eac3(8), webos26), false)
assert.equal(isAudioStreamPlayable({ Codec: 'eac3' }, webos26), true)
assert.equal(isAudioStreamPlayable(eac3(8, 1536000), { eac3: true, webosVersion: 6 }), true)

// Opted in with a receiver: offered in MKV, and the track counts as one the TV plays.
store['moonfin.experimentalTruehd'] = 'true'
assert.equal((await getDeviceCapabilities()).truehd, true)
assert.ok((await mkvAudio()).includes('truehd'))
assert.equal(isAudioStreamPlayable(truehd, await getDeviceCapabilities()), true)
// MKV only: a TS file's TrueHD track still counts as unplayable, so a compatible second track is picked.
assert.equal(isAudioStreamPlayable(truehd, await getDeviceCapabilities(), {}, 'mkv'), true)
assert.equal(isAudioStreamPlayable(truehd, await getDeviceCapabilities(), {}, 'ts'), false)
// Jellyfin sends MP4 as a list, and DTS in it still counts as playable on a set that takes DTS in MP4.
assert.equal(isAudioStreamPlayable({ Codec: 'dts' }, { dts: { mp4: true } }, {}, 'mov,mp4,m4a,3gp,3g2,mj2'), true)

// Passthrough switched off in Moonfin's own settings takes it away again.
const off = { passthroughSettings: { passthroughEnabled: false } }
assert.ok(!(await mkvAudio(off)).includes('truehd'))
assert.equal(isAudioStreamPlayable(truehd, await getDeviceCapabilities(), { passthroughEnabled: false }), false)

// TrueHD Passthrough switched off takes it away too.
const noTruehd = { passthroughSettings: { truehdPassthrough: false } }
assert.ok(!(await mkvAudio(noTruehd)).includes('truehd'))
assert.equal(isAudioStreamPlayable(truehd, await getDeviceCapabilities(), { truehdPassthrough: false }), false)

// Opted in, but a PCM output can't take the bitstream. On Auto a set changed for TrueHD decodes it itself and
// keeps the picture direct playing, so it's still offered.
globalThis.__sound = { soundOutput: 'external_arc', soundOutputDigital: 'pcm' }
assert.equal((await getDeviceCapabilities()).truehd, false)
assert.ok(!(await mkvAudio()).includes('truehd'))
globalThis.__sound = { soundOutput: 'external_arc', soundOutputDigital: 'auto' }
assert.equal((await getDeviceCapabilities()).truehd, true)

console.log('truehdOptIn ok')
