// The max_resolution Silo gets: the panel size or the user's Max Resolution, never a limit meant for one codec.
//   node --conditions=browser src/services/siloMaxResolution.check.mjs
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

registerHooks({
  resolve(spec, ctx, next) {
    if (spec.startsWith('.') && !/\.m?js$/.test(spec)) spec += '.js'
    return next(spec, ctx)
  },
})
const { siloCapabilitiesFromDeviceProfile } = await import('./siloPlayback.js')
const { applyProfileTuning } = await import('../utils/deviceProfileTuning.js')

const width = (value, extra = {}) => ({
  Type: 'Video',
  Conditions: [{ Condition: 'LessThanEqual', Property: 'Width', Value: value, IsRequired: false }],
  ...extra,
})
const mpeg4 = width('1920', { Codec: 'mpeg4' })
const profile = (codecProfiles) => ({
  DirectPlayProfiles: [{ Type: 'Video', Container: 'mkv,mp4', VideoCodec: 'h264,hevc,mpeg4', AudioCodec: 'aac' }],
  TranscodingProfiles: [],
  CodecProfiles: codecProfiles,
})
const sent = (codecProfiles, capabilities, settings) =>
  siloCapabilitiesFromDeviceProfile(applyProfileTuning(profile(codecProfiles), settings, capabilities)).clientCapabilities.max_resolution

const FHD = { uhd: false, uhd8K: false }
const UHD = { uhd: true, uhd8K: false }
const UHD_8K = { uhd: true, uhd8K: true }

// The panel decides, with or without Samsung's MPEG-4 rule.
for (const rules of [[], [mpeg4]]) {
  assert.equal(sent(rules, FHD), '1080p')
  assert.equal(sent(rules, UHD), '2160p')
  assert.equal(sent(rules, UHD_8K), undefined)
}
// The Max Resolution setting lowers it and never raises it.
assert.equal(sent([mpeg4], UHD, { maxVideoResolution: 'res2160p' }), '2160p')
assert.equal(sent([mpeg4], UHD, { maxVideoResolution: 'res1080p' }), '1080p')
assert.equal(sent([mpeg4], UHD, { maxVideoResolution: 'res720p' }), '720p')
assert.equal(sent([mpeg4], UHD, { maxVideoResolution: 'res480p' }), '480p')
assert.equal(sent([mpeg4], UHD_8K, { maxVideoResolution: 'res2160p' }), '2160p')
assert.equal(sent([mpeg4], FHD, { maxVideoResolution: 'res2160p' }), '1080p')
// The lowest of several limits for every codec.
assert.equal(sent([width('1280')], UHD), '720p')
console.log('siloMaxResolution ok')
