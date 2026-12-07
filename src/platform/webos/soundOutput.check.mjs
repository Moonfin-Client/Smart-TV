// The sound path is read from the settings service, which fails a whole request over one key it
// doesn't know, with the Luna services stubbed:
//   node --conditions=browser src/platform/webos/soundOutput.check.mjs
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

const STUBS = {
  'LS2Request.js': `export default class LS2Request {
      send({ service, parameters, onSuccess, onFailure }) {
        if (service !== 'luna://com.webos.settingsservice') return onSuccess({})
        const sound = globalThis.__sound
        if (parameters.keys.some((k) => !(k in sound))) return onFailure({ returnValue: false, errorKey: parameters.keys })
        onSuccess({ settings: Object.fromEntries(parameters.keys.map((k) => [k, sound[k]])) })
      }
    }`,
  'lunaDeviceInfo.js': `export default (cb) => cb({ modelName: 'OLED65C4AUA', sdkVersion: '10.3.1', version: '10.3.1', uhd: true })`,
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

globalThis.window = {}
globalThis.document = { createElement: () => ({ canPlayType: () => '' }) }
const { getDeviceCapabilities } = await import('./deviceProfile.js')
const receiver = async () => (await getDeviceCapabilities()).externalAudioPathActive

// An LG C4 names the digital output soundOutputDigital and refuses digitalSoundOutput.
globalThis.__sound = { soundOutput: 'external_arc', soundOutputDigital: 'passThrough' }
assert.equal(await receiver(), true)
globalThis.__sound = { soundOutput: 'external_arc', soundOutputDigital: 'pcm' }
assert.equal(await receiver(), false)
// Sets that name it digitalSoundOutput are read as before.
globalThis.__sound = { soundOutput: 'external_arc', digitalSoundOutput: 'passThrough' }
assert.equal(await receiver(), true)
globalThis.__sound = { soundOutput: 'external_arc', digitalSoundOutput: 'pcm' }
assert.equal(await receiver(), false)
// A set that knows neither name can't say whether it bitstreams.
globalThis.__sound = { soundOutput: 'external_arc' }
assert.equal(await receiver(), false)
// The TV speakers are no receiver.
globalThis.__sound = { soundOutput: 'tv_speaker', soundOutputDigital: 'passThrough' }
assert.equal(await receiver(), false)

console.log('soundOutput ok')
