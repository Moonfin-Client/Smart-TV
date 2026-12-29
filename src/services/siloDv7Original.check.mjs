// A Dolby Vision profile 7 file on the Xbox's console player. Silo sends one as it is only to a client that says what
// it does with the two layers, so the console player says so: Dolby Vision where the display has it, the HDR10 base
// layer otherwise. Silo takes no such word on a delivery that is off, so it goes when direct play is off or has failed.
//   node --conditions=browser src/services/siloDv7Original.check.mjs
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

registerHooks({
  resolve(spec, ctx, next) {
    if (spec.startsWith('.') && !/\.m?js$/.test(spec)) spec += '.js'
    return next(spec, ctx)
  },
})
const { createSiloPlayback, siloCapabilitiesFromDeviceProfile, siloTraitsFor } = await import('./siloPlayback.js')
const { siloItemMediaSources } = await import('./siloMediaSources.js')

const FEATURE = 'client_video_transformations_v1'
const HDR10 = 'SDR|HDR10|HDR10Plus|DOVIWithHDR10|DOVIWithHDR10Plus|DOVIWithEL|DOVIWithELHDR10Plus|DOVIInvalid'
const DOLBY_VISION = `${HDR10}|DOVI|DOVIWithHLG|DOVIWithSDR`
const profile = (ranges) => ({
  DirectPlayProfiles: [{ Type: 'Video', Container: 'mkv,mp4', VideoCodec: 'h264,hevc', AudioCodec: 'aac,ac3,eac3,truehd' }],
  TranscodingProfiles: [{ Type: 'Video', Protocol: 'hls', Container: 'mp4', VideoCodec: 'h264,hevc', AudioCodec: 'aac' }],
  CodecProfiles: [{ Type: 'Video', Codec: 'hevc', Conditions: [{ Condition: 'EqualsAny', Property: 'VideoRangeType', Value: ranges, IsRequired: false }] }],
})
const consolePlayer = { nativePlayer: true, selectsAnyAudioTrack: true, displayKnown: true, hdr10Plus: false }
const caps = (platform, device, ranges) => siloCapabilitiesFromDeviceProfile(profile(ranges), siloTraitsFor(platform, device), [], 'mkv')
const said = (c) => c.deliveries.original_http.transformations.map((t) => t.name)

// With the console's Dolby Vision the file is shown as Dolby Vision, and the feature that carries the word is sent.
const dolbyVision = caps('xbox', consolePlayer, DOLBY_VISION)
assert.deepEqual(dolbyVision.deliveries.original_http.transformations, [{
  name: 'client_dv7_to_dv81', executor: 'client', recipe_version: '1',
  validated_claims: ['profile7_rpu_converted_to_profile81', 'hdr10_base_layer_preserved', 'enhancement_layer_discarded'],
}])
assert.ok(dolbyVision.clientFeatures.includes(FEATURE))
// Without it, on an HDR10 display, the base layer plays.
const hdr10 = caps('xbox', consolePlayer, HDR10)
assert.deepEqual(said(hdr10), ['client_dv7_to_hdr10'])
assert.deepEqual(hdr10.deliveries.original_http.transformations[0].validated_claims, ['dolby_vision_metadata_removed', 'hdr10_base_layer_preserved', 'enhancement_layer_discarded'])
assert.ok(hdr10.clientFeatures.includes(FEATURE))
// Only the original file carries it.
for (const c of [dolbyVision, hdr10]) for (const name of ['progressive', 'hls']) assert.deepEqual(c.deliveries[name].transformations, [], name)

// An SDR display, a profile without the profile 7 range, the WebView's player and every other platform say nothing.
const silent = [
  caps('xbox', consolePlayer, 'SDR'),
  caps('xbox', consolePlayer, 'SDR|HDR10|HDR10Plus|DOVIWithHDR10'),
  caps('xbox', { nativePlayer: false }, HDR10),
  caps('xbox', undefined, DOLBY_VISION),
  ...['webos', 'tizen', 'vega'].flatMap((platform) => [caps(platform, null, HDR10), caps(platform, null, DOLBY_VISION)]),
]
for (const c of silent) {
  assert.deepEqual(c.deliveries.original_http.transformations, [])
  assert.ok(!c.clientFeatures.includes(FEATURE))
}

// A start, a start with direct play off, and a replan after the original file failed.
const ITEM = 'local-dv7'
const version = {
  file_id: '290', container: 'mkv', codec_video: 'hevc', codec_audio: 'truehd', duration: 120,
  video_tracks: [{ codec: 'hevc', width: 3840, height: 2160 }],
  audio_tracks: [{ language: 'en', codec: 'truehd', layout: '7.1', channels: 8, default: true }],
}
const item = { Id: ITEM, MediaSources: siloItemMediaSources({ type: 'movie', versions: [version] }, ITEM) }
const plan = (delivery, n, extra = {}) => ({
  protocol_version: 3, plan_id: `plan:${n}`, plan_attempt_key: `v3:${n}`, session_id: 'session', delivery,
  stream: { url: `/api/v2/stream/session?st=${n}`, protocol: 'http_progressive', container: 'mkv', headers: {} },
  timeline: { source_start_seconds: 0, stream_origin_seconds: 0, player_start_seconds: 0, timeline_offset_seconds: 0, can_seek_anywhere: true },
  selected_tracks: { audio: { id: 'file:290:audio:0', index: 0 } },
  requested_media_file_id: 290,
  effective_media_file_id: 290,
  ...extra,
})
const playback = (reason) => {
  const sent = []
  const call = async (path, opts = {}) => {
    if (path.endsWith('/playback/capabilities')) return { state: 'available', allowed: true, protocol_versions: [3], installation_id: 'install', features: ['playback_plan_v3'] }
    if (path.endsWith('/playback/start')) {
      sent.push(opts.body)
      return { outcome: 'playable', session_id: 'session', playback_plan: plan('original_http', 1, { decision_reason: reason }) }
    }
    if (path.endsWith('/replan')) {
      sent.push(opts.body)
      return { outcome: 'playable', session_id: 'session', playback_plan: plan('server_remux_progressive', sent.length) }
    }
    throw new Error(`unexpected call ${path}`)
  }
  const silo = createSiloPlayback({
    call, getBaseUrl: () => 'http://silo', getUserId: () => 'profile', getAccessToken: () => 'token',
    getDeviceInfo: () => ({ appVersion: '1.0.0' }), getCapabilities: async () => consolePlayer, platform: 'xbox', getItem: async () => item, onPlaying: () => {},
  })
  return { sent, silo }
}
const original = (body) => body.client_playback_context.deliveries.original_http
const DeviceProfile = profile(DOLBY_VISION)

const { sent, silo } = playback('client_dv7_to_dv81')
const started = await silo.getPlaybackInfo(ITEM, { MediaSourceId: '290', DeviceProfile }, item)
assert.deepEqual(original(sent[0]).transformations.map((t) => t.name), ['client_dv7_to_dv81'])
assert.ok(sent[0].client_features.includes(FEATURE))
// Shown as Dolby Vision, it is a direct play with nothing left out.
assert.equal(started.MediaSources[0].SupportsDirectPlay, true)
assert.deepEqual(started.MediaSources[0].TranscodeReasons || [], [])
// The original file failed: it goes off, and takes what was said about it along.
await silo.getPlaybackInfo(ITEM, { MediaSourceId: '290', DeviceProfile, StartTimeTicks: 300000000, DirectPlayFailed: true }, item)
assert.equal(sent[1].operation, 'failure_recovery')
assert.equal(original(sent[1]).enabled, false)
assert.deepEqual(original(sent[1]).transformations, [])
// The start's own offer is untouched for later sessions.
assert.deepEqual(original(sent[0]).transformations.map((t) => t.name), ['client_dv7_to_dv81'])

// A start with direct play off says nothing either.
const off = playback('client_dv7_to_dv81')
await off.silo.getPlaybackInfo(ITEM, { MediaSourceId: '290', DeviceProfile, EnableDirectPlay: false }, item)
assert.equal(original(off.sent[0]).enabled, false)
assert.deepEqual(original(off.sent[0]).transformations, [])

// Played as its HDR10 base layer, the direct play names the range it leaves out.
const base = playback('client_dv7_to_hdr10')
const baseLayer = await base.silo.getPlaybackInfo(ITEM, { MediaSourceId: '290', DeviceProfile: profile(HDR10) }, item)
assert.deepEqual(original(base.sent[0]).transformations.map((t) => t.name), ['client_dv7_to_hdr10'])
assert.equal(baseLayer.MediaSources[0].SupportsDirectPlay, true)
assert.deepEqual(baseLayer.MediaSources[0].TranscodeReasons, ['VideoRangeTypeNotSupported'])

console.log('ok siloDv7Original')
