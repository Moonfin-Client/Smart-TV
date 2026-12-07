// TrueHD on webOS is only offered on the opt-in, and only while a receiver takes the bitstream, with the
// Luna services stubbed:
//   node --conditions=browser src/platform/webos/truehdOptIn.check.mjs
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

const STUBS = {
  'LS2Request.js': `export default class LS2Request {
      // Like the TV, one key it doesn't know fails the whole request.
      send({ service, parameters, onSuccess, onFailure }) {
        if (service !== 'luna://com.webos.settingsservice') return onSuccess({})
        const sound = globalThis.__sound
        if (parameters.keys.some((k) => !(k in sound))) return onFailure({ returnValue: false, errorKey: parameters.keys })
        onSuccess({ settings: Object.fromEntries(parameters.keys.map((k) => [k, sound[k]])) })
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

// A stock set, sound to a receiver over eARC: no TrueHD, as before. An LG C4 names the digital
// output soundOutputDigital.
globalThis.__sound = { soundOutput: 'external_arc', soundOutputDigital: 'passThrough' }
assert.equal((await getDeviceCapabilities()).truehd, false)
assert.ok(!(await mkvAudio()).includes('truehd'))
assert.equal(isAudioStreamPlayable(truehd, await getDeviceCapabilities()), false)

// Opted in with a receiver: offered in MKV, and the track counts as one the TV plays.
store['moonfin.experimentalTruehd'] = 'true'
assert.equal((await getDeviceCapabilities()).truehd, true)
assert.ok((await mkvAudio()).includes('truehd'))
assert.equal(isAudioStreamPlayable(truehd, await getDeviceCapabilities()), true)
// MKV only: a TS file's TrueHD track still counts as unplayable, so a compatible second track is picked.
assert.equal(isAudioStreamPlayable(truehd, await getDeviceCapabilities(), {}, 'mkv'), true)
assert.equal(isAudioStreamPlayable(truehd, await getDeviceCapabilities(), {}, 'ts'), false)

// Passthrough switched off in Moonfin's own settings takes it away again.
const off = { passthroughSettings: { passthroughEnabled: false } }
assert.ok(!(await mkvAudio(off)).includes('truehd'))
assert.equal(isAudioStreamPlayable(truehd, await getDeviceCapabilities(), { passthroughEnabled: false }), false)

// TrueHD Passthrough switched off takes it away too.
const noTruehd = { passthroughSettings: { truehdPassthrough: false } }
assert.ok(!(await mkvAudio(noTruehd)).includes('truehd'))
assert.equal(isAudioStreamPlayable(truehd, await getDeviceCapabilities(), { truehdPassthrough: false }), false)

// Opted in but the TV speakers or a PCM output can't take the bitstream.
globalThis.__sound = { soundOutput: 'tv_speaker' }
assert.equal((await getDeviceCapabilities()).truehd, false)
globalThis.__sound = { soundOutput: 'external_arc', soundOutputDigital: 'pcm' }
assert.equal((await getDeviceCapabilities()).truehd, false)
assert.ok(!(await mkvAudio()).includes('truehd'))
// On Auto a set changed for TrueHD decodes it itself and keeps the picture direct playing, so it's still
// offered. A set that names neither key can't say.
globalThis.__sound = { soundOutput: 'external_arc', soundOutputDigital: 'auto' }
assert.equal((await getDeviceCapabilities()).truehd, true)
globalThis.__sound = { soundOutput: 'external_arc' }
assert.equal((await getDeviceCapabilities()).truehd, false)
// Sets that name it digitalSoundOutput are read as before.
globalThis.__sound = { soundOutput: 'external_arc', digitalSoundOutput: 'pcm' }
assert.equal((await getDeviceCapabilities()).truehd, false)
globalThis.__sound = { soundOutput: 'external_arc', digitalSoundOutput: 'passThrough' }
assert.equal((await getDeviceCapabilities()).truehd, true)

console.log('truehdOptIn ok')
