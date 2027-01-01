// The sizes Silo gets: max_resolution from the panel or the user's Max Resolution, and a limit meant for one codec on
// that codec's video_decode entry.
//   node --conditions=browser src/services/siloMaxResolution.check.mjs
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

registerHooks({
  resolve(spec, ctx, next) {
    if (spec.startsWith('.') && !/\.m?js$/.test(spec)) spec += '.js'
    return next(spec, ctx)
  },
})
const { createSiloPlayback, siloCapabilitiesFromDeviceProfile } = await import('./siloPlayback.js')
const { siloItemMediaSources } = await import('./siloMediaSources.js')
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
const caps = (codecProfiles, capabilities, settings) =>
  siloCapabilitiesFromDeviceProfile(applyProfileTuning(profile(codecProfiles), settings, capabilities)).clientCapabilities
const sent = (...args) => caps(...args).max_resolution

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

// Silo compares the height alone, so an upright video that fits the panel turned on its side goes without a limit.
const forVideo = (Width, Height, capabilities, settings) =>
  siloCapabilitiesFromDeviceProfile(applyProfileTuning(profile([mpeg4]), settings, capabilities), undefined, [], null, { Width, Height }).clientCapabilities.max_resolution
assert.equal(forVideo(1080, 1920, FHD), undefined)
assert.equal(forVideo(2160, 3840, UHD), undefined)
assert.equal(forVideo(720, 1280, UHD, { maxVideoResolution: 'res720p' }), undefined)
// One that doesn't fit keeps it, and so does every landscape or square video.
assert.equal(forVideo(2160, 3840, FHD), '1080p')
assert.equal(forVideo(1080, 1920, UHD, { maxVideoResolution: 'res720p' }), '720p')
assert.equal(forVideo(3840, 2160, UHD), '2160p')
assert.equal(forVideo(1080, 1080, FHD), '1080p')

// Silo can play a title's other version under the same limits, so an upright one goes without only when it's alone or
// pinned, on a server that keeps to the pin.
const startLimit = async (sizes, { PinVersion = false, features = [] } = {}) => {
  const versions = sizes.map(([w, h], i) => ({
    file_id: String(i + 1), container: 'mp4', codec_video: 'h264', codec_audio: 'aac', duration: 60,
    video_tracks: [{ codec: 'h264', width: w, height: h }],
    audio_tracks: [{ codec: 'aac', channels: 2, default: true }],
  }))
  const item = { Id: 'clip', MediaSources: siloItemMediaSources({ type: 'movie', versions }, 'clip') }
  let body
  const silo = createSiloPlayback({
    call: async (path, opts = {}) => {
      if (path.endsWith('/playback/capabilities')) return { state: 'available', allowed: true, protocol_versions: [3], installation_id: 'install', features }
      body = opts.body
      throw Object.assign(new Error('stop here'), { status: 400 })
    },
    getBaseUrl: () => 'http://silo', getUserId: () => 'profile', getAccessToken: () => 'token',
    getDeviceInfo: () => ({ appVersion: '1.0.0' }), platform: 'tizen', getItem: async () => item, onPlaying: () => {},
  })
  const DeviceProfile = applyProfileTuning(profile([mpeg4]), { maxVideoResolution: 'res720p' }, UHD)
  await assert.rejects(silo.getPlaybackInfo('clip', { MediaSourceId: '1', DeviceProfile, PinVersion }, item), /stop here/)
  return body.client_capabilities.max_resolution
}
const both = [[720, 1280], [1920, 1080]]
const fixed = ['fixed_media_file_v1']
assert.equal(await startLimit([[720, 1280]]), undefined)
assert.equal(await startLimit([[1920, 1080]]), '720p')
assert.equal(await startLimit(both, { features: fixed }), '720p')
assert.equal(await startLimit(both, { PinVersion: true }), '720p')
assert.equal(await startLimit(both, { PinVersion: true, features: fixed }), undefined)

// A codec's own limit goes on that codec only, and the lowest counts.
const decode = (...rules) => caps(rules, UHD).video_decode
const size = (Width, Height) => Object.entries({ Width, Height }).filter(([, v]) => v)
  .map(([Property, Value]) => ({ Condition: 'LessThanEqual', Property, Value, IsRequired: false }))
assert.deepEqual(decode({ Type: 'Video', Codec: 'mpeg4', Conditions: size('1920', '1080') }), [{ codec: 'mpeg4', hardware: true, max_width: 1920, max_height: 1080 }])
assert.deepEqual(decode(mpeg4, width('1280', { Codec: 'mpeg4' })), [{ codec: 'mpeg4', hardware: true, max_width: 1280 }])
// Silo plays a file any entry for its codec takes, so the limit joins the entry that lists the profiles.
const main = { Condition: 'EqualsAny', Property: 'VideoProfile', Value: 'main|main 10', IsRequired: false }
assert.deepEqual(decode({ Type: 'Video', Codec: 'hevc', Conditions: [main, ...size('1920')] }), [{ codec: 'hevc', profiles: ['main', 'main 10'], hardware: true, max_width: 1920 }])
// The panel's limit, one under conditions and one for a codec the TV doesn't play add nothing.
assert.equal(decode(), undefined)
assert.equal(decode(width('1920', { Codec: 'h264', ApplyConditions: size('1088') })), undefined)
assert.equal(decode(width('1920', { Codec: 'av1' })), undefined)
console.log('siloMaxResolution ok')
