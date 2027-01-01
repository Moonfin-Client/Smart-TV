// The Details preview asks Silo with the panel's size and the viewer's Max Resolution, as playback does.
//   node --conditions=browser src/pages/Details/detailPlaybackInfo.check.mjs
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

const DEVICE = 'data:text/javascript,export const getDeviceProfile = async () => globalThis.tv.profile; export const getDeviceCapabilities = async () => globalThis.tv.capabilities'
const STORAGE = 'data:text/javascript,export const getFromStorage = async () => globalThis.tv.settings'
registerHooks({
  resolve(spec, ctx, next) {
    if (/detailPlaybackInfo/.test(ctx.parentURL || '')) {
      if (/services\/deviceProfile$/.test(spec)) return { url: DEVICE, shortCircuit: true }
      if (/services\/storage$/.test(spec)) return { url: STORAGE, shortCircuit: true }
    }
    if (spec.startsWith('.') && !/\.m?js$/.test(spec)) spec += '.js'
    return next(spec, ctx)
  },
})
const { fetchDetailPlaybackInfo } = await import('./detailPlaybackInfo.js')
const { siloCapabilitiesFromDeviceProfile } = await import('../../services/siloPlayback.js')

const profile = {
  DirectPlayProfiles: [{ Type: 'Video', Container: 'mkv,mp4', VideoCodec: 'h264,hevc', AudioCodec: 'aac' }],
  TranscodingProfiles: [],
  CodecProfiles: [],
}
const asked = async (serverType, tv) => {
  globalThis.tv = { profile, ...tv }
  let body
  const ask = async (itemId, sent) => {
    body = sent
    return { MediaSources: [{ Id: '1', SupportsDirectPlay: true }] }
  }
  await fetchDetailPlaybackInfo({ getPlaybackInfo: ask, ...(serverType === 'silo' ? { previewPlaybackInfo: ask } : null) }, { itemId: '1', serverType })
  return body.DeviceProfile
}
const toSilo = async (tv) => siloCapabilitiesFromDeviceProfile(await asked('silo', tv)).clientCapabilities.max_resolution
const UHD = { uhd: true, uhd8K: false }

assert.equal(await toSilo({ capabilities: { uhd: false, uhd8K: false }, settings: null }), '1080p')
assert.equal(await toSilo({ capabilities: UHD, settings: {} }), '2160p')
assert.equal(await toSilo({ capabilities: UHD, settings: { maxVideoResolution: 'res1080p' } }), '1080p')
// Other servers get the profile as it is.
assert.equal(await asked('jellyfin', { capabilities: UHD, settings: {} }), profile)
console.log('detailPlaybackInfo ok')
