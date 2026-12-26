// What the VIDAA player takes as it is, by the viewer's passthrough switches. The playback service
// hands those over as a flat object, {dtsPassthrough: false}, while the device profile gets them
// under passthroughSettings.
//   node --conditions=browser src/platform/vidaa/video.check.mjs
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { dirname, join } from 'node:path'

const src = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
registerHooks({
  resolve(spec, ctx, next) {
    if (spec === '@moonfin/platform-webos/video') return { url: 'stub:webos-video', shortCircuit: true }
    if (spec.startsWith('@moonfin/app/src/')) spec = pathToFileURL(join(src, spec.slice('@moonfin/app/src/'.length))).href
    if ((spec.startsWith('.') || spec.startsWith('file:')) && !/\.(m?js|json)$/.test(spec)) spec += '.js'
    return next(spec, ctx)
  },
  load(url, ctx, next) {
    if (url !== 'stub:webos-video') return next(url, ctx)
    return {
      format: 'module',
      shortCircuit: true,
      source: `export const getSharedVideoElement = () => ({})
        export const getMimeType = () => ''
        export const canRenderEmbeddedPgsInBand = () => false
        export const cleanupVideoElement = async () => {}
        export const waitForDecoderRelease = async () => {}
        export const setupVisibilityHandler = () => () => {}`,
    }
  },
})
console.log = () => {}
const { isAudioStreamPlayable, isVideoAudioPlayable, getPlayMethod } = await import('./video.js')
const { clearCapabilitiesCache, getDeviceCapabilities, getJellyfinDeviceProfile, resolvePassthroughSettings } = await import('./deviceProfile.js')

const caps = { hevc: true, hdr10: true, ac3: true, eac3: true, dts: true, truehd: true }
const audio = (Codec) => ({ Type: 'Audio', Codec })

// Nothing switched off: every codec the TV has plays.
for (const codec of ['aac', 'ac3', 'eac3', 'dts', 'dca', 'truehd']) {
  assert.equal(isAudioStreamPlayable(audio(codec), caps), true, codec)
}

// One codec switched off takes that codec out and leaves the rest.
assert.equal(isAudioStreamPlayable(audio('dts'), caps, { dtsPassthrough: false }), false, 'DTS off')
assert.equal(isAudioStreamPlayable(audio('truehd'), caps, { dtsPassthrough: false }), true, 'TrueHD beside DTS off')
assert.equal(isAudioStreamPlayable(audio('truehd'), caps, { truehdPassthrough: false }), false, 'TrueHD off')
assert.equal(isAudioStreamPlayable(audio('eac3'), caps, { eac3Passthrough: false }), false, 'Dolby Digital Plus off')
assert.equal(isAudioStreamPlayable(audio('ac3'), caps, { ac3Passthrough: false }), false, 'Dolby Digital off')

// Passthrough off as a whole takes out the codecs only a receiver decodes.
const off = { passthroughEnabled: false }
assert.equal(isAudioStreamPlayable(audio('dts'), caps, off), false)
assert.equal(isAudioStreamPlayable(audio('truehd'), caps, off), false)
assert.equal(isAudioStreamPlayable(audio('ac3'), caps, off), true)

// A switch can't add a codec the TV lacks.
assert.equal(isAudioStreamPlayable(audio('dts'), { ...caps, dts: false }, { dtsPassthrough: true }), false)

// The same switches decide between playing a file as it is and asking the server to convert it.
const film = {
  Container: 'mkv',
  SupportsDirectPlay: true,
  SupportsDirectStream: true,
  MediaStreams: [{ Type: 'Video', Codec: 'hevc', BitRate: 20000000 }, audio('dts')],
}
assert.equal(getPlayMethod(film, caps, {}, {}), 'DirectPlay')
assert.equal(getPlayMethod(film, caps, {}, { dtsPassthrough: false }), 'Transcode')

// The device profile's side still reads them one level down.
assert.equal(resolvePassthroughSettings({ passthroughSettings: { dtsPassthrough: false } }).dtsPassthrough, false)
assert.equal(resolvePassthroughSettings({}).dtsPassthrough, true)

// VidaApp's local Web runtime uses the regular audio profile by default.
// The generic passthrough settings are separate from the MKV opt-ins.
globalThis.window = {location: {protocol: 'pkgapp:'}, screen: {width: 1920, height: 1080}}
globalThis.document = {createElement: () => ({canPlayType: (type) => type.includes('ac-3') ? 'probably' : ''})}
clearCapabilitiesCache()
const local = await getDeviceCapabilities()
assert.equal(local.ac3, true)
assert.equal(local.eac3, false)
assert.equal(local.truehd, false)
assert.equal(local.dts, false)
const localProfile = await getJellyfinDeviceProfile({passthroughSettings: {truehdPassthrough: true, dtsPassthrough: true}})
const mkvAudio = localProfile.DirectPlayProfiles.find((p) => p.Container === 'mkv').AudioCodec.split(',')
assert.ok(mkvAudio.includes('ac3'))
assert.ok(!mkvAudio.includes('truehd') && !mkvAudio.includes('dts'))
const optedIn = {vidaaTruehd: true, vidaaDts: true}
const enabled = await getJellyfinDeviceProfile({passthroughSettings: optedIn})
const enabledMkv = enabled.DirectPlayProfiles.find((p) => p.Container === 'mkv').AudioCodec.split(',')
assert.ok(['truehd', 'dts', 'dca', 'dtshd', 'dts-hd'].every((codec) => enabledMkv.includes(codec)))
assert.ok(!enabled.DirectPlayProfiles.find((p) => p.Container === 'mp4,m4v').AudioCodec.includes('truehd'))
assert.ok(!enabled.TranscodingProfiles.some((p) => p.AudioCodec.includes('truehd')))
assert.equal(isVideoAudioPlayable(audio('truehd'), local, optedIn, 'mkv'), true)
assert.equal(isVideoAudioPlayable(audio('dts'), local, {vidaaTruehd: true}, 'mkv'), false)
assert.equal(isVideoAudioPlayable(audio('truehd'), local, {vidaaDts: true}, 'mkv'), false)
assert.equal(isVideoAudioPlayable(audio('truehd'), local, optedIn, 'mp4'), false)
assert.equal(isAudioStreamPlayable(audio('truehd'), local, optedIn), false)
assert.equal(isVideoAudioPlayable(audio('truehd'), local, {...optedIn, passthroughEnabled: false}, 'mkv'), false)
window.location.protocol = 'http:'
clearCapabilitiesCache()
assert.equal((await getDeviceCapabilities()).truehd, true, 'the opkg runtime keeps its audio profile')
const rootedProfile = await getJellyfinDeviceProfile({passthroughSettings: optedIn})
assert.ok(!rootedProfile.DirectPlayProfiles.find((p) => p.Container === 'mkv').AudioCodec.split(',').includes('dtshd'))

console.info('vidaa video ok')
