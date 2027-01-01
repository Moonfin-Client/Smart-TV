// A Dolby Vision profile 8 file on a TV without Dolby Vision: webOS, Tizen and Fire TV play its HDR10 base layer, so
// they claim client_dv8_base_layer_fallback_v1 and Silo can send the original file instead of a remux without the Dolby Vision.
// A failed original file drops the claim for the rest of the session. A direct play without the Dolby Vision names the
// lost range, and Details shows it under a direct play.
//   node --conditions=browser src/services/siloDv8BaseLayer.check.mjs
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

registerHooks({
  resolve(spec, ctx, next) {
    // Details asks for the set's device profile, which needs the TV.
    if (/detailPlaybackInfo/.test(ctx.parentURL || '') && /services\/deviceProfile$/.test(spec)) return { url: 'data:text/javascript,export const getDeviceProfile = async () => null; export const getDeviceCapabilities = async () => null', shortCircuit: true }
    if (spec.startsWith('.') && !/\.m?js$/.test(spec)) spec += '.js'
    return next(spec, ctx)
  },
})
const { createSiloPlayback, siloCapabilitiesFromDeviceProfile, siloTraitsFor } = await import('./siloPlayback.js')
const { siloItemMediaSources } = await import('./siloMediaSources.js')

const CLAIM = 'client_dv8_base_layer_fallback_v1'
// The HEVC ranges both TVs list (EqualsAny) on an HDR10 panel without Dolby Vision, and on an SDR panel.
const HDR10_NO_DV = 'SDR|HDR10|HDR10Plus|DOVIWithHDR10|DOVIWithHDR10Plus|DOVIInvalid'
const profile = (ranges, condition = 'EqualsAny') => ({
  DirectPlayProfiles: [{ Type: 'Video', Container: 'mkv,mp4', VideoCodec: 'h264,hevc', AudioCodec: 'aac,ac3,eac3' }],
  TranscodingProfiles: [{ Type: 'Video', Protocol: 'hls', Container: 'ts', VideoCodec: 'h264,hevc', AudioCodec: 'aac,ac3' }],
  CodecProfiles: [{ Type: 'Video', Codec: 'hevc', Conditions: [{ Condition: condition, Property: 'VideoRangeType', Value: ranges, IsRequired: false }] }],
})
const claims = (p, platform) => siloCapabilitiesFromDeviceProfile(p, siloTraitsFor(platform), [], 'mp4').deliveries.original_http.validated_claims

for (const platform of ['webos', 'tizen', 'vega']) {
  assert.ok(claims(profile(HDR10_NO_DV), platform).includes(CLAIM), `${platform} without Dolby Vision claims the base layer`)
  // A profile without the HDR10 base (Tizen on an SDR panel; webOS 4+ lists HDR10 on every set).
  assert.ok(!claims(profile('SDR'), platform).includes(CLAIM), `${platform} SDR-only profile doesn't`)
  // A profile that rules the HDR10 base layer out.
  assert.ok(!claims(profile('DOVIWithHDR10', 'NotEquals'), platform).includes(CLAIM), `${platform} ruled out`)
}
// webOS before 25 plays no Dolby Vision in MKV: its MKV profile lists dvh1 only from 25 on. Tizen has no such limit.
const mkvCaps = (p, platform, container) => siloCapabilitiesFromDeviceProfile(p, siloTraitsFor(platform), [], container).deliveries.original_http.validated_claims
const webos24 = { ...profile(HDR10_NO_DV), DirectPlayProfiles: [{ Type: 'Video', Container: 'mkv', VideoCodec: 'h264,hevc', AudioCodec: 'aac' }, { Type: 'Video', Container: 'mp4', VideoCodec: 'h264,hevc,dvh1', AudioCodec: 'aac' }] }
const webos25 = { ...webos24, DirectPlayProfiles: [{ ...webos24.DirectPlayProfiles[0], VideoCodec: 'h264,hevc,dvh1' }, webos24.DirectPlayProfiles[1]] }
assert.ok(!mkvCaps(webos24, 'webos', 'mkv').includes(CLAIM), 'webOS 24 MKV')
assert.ok(!mkvCaps(webos24, 'webos', 'matroska,webm').includes(CLAIM), 'webOS 24 Matroska')
assert.ok(mkvCaps(webos24, 'webos', 'mp4').includes(CLAIM), 'webOS 24 MP4')
assert.ok(!mkvCaps(webos24, 'webos', null).includes(CLAIM), 'webOS 24, container unknown')
assert.ok(mkvCaps(webos25, 'webos', null).includes(CLAIM), 'webOS 25, container unknown')
assert.ok(mkvCaps(webos25, 'webos', 'mkv').includes(CLAIM), 'webOS 25 MKV')
assert.ok(mkvCaps(webos24, 'tizen', 'mkv').includes(CLAIM), 'Tizen MKV')
// A TV with Dolby Vision doesn't, so Silo never takes the base layer over a remux that keeps the Dolby Vision.
for (const platform of ['webos', 'tizen']) assert.ok(!claims(profile(`${HDR10_NO_DV}|DOVI`), platform).includes(CLAIM), `${platform} with Dolby Vision`)
assert.ok(!claims(profile(HDR10_NO_DV), 'xbox').includes(CLAIM), "Xbox doesn't claim it")
// No HEVC, no claim.
const noHevc = { ...profile(HDR10_NO_DV), DirectPlayProfiles: [{ Type: 'Video', Container: 'mp4', VideoCodec: 'h264', AudioCodec: 'aac' }] }
assert.ok(!claims(noHevc, 'tizen').includes(CLAIM))

// Start, then replans: a seek keeps the claim, a failed original file drops it, and it stays dropped.
const ITEM = 'local-dv8'
const version = {
  file_id: '235', container: 'mkv', codec_video: 'hevc', codec_audio: 'eac3', duration: 120,
  video_tracks: [{ codec: 'hevc', width: 3840, height: 2160 }],
  audio_tracks: [{ language: 'en', codec: 'eac3', layout: '5.1', channels: 6, default: true }],
}
const item = { Id: ITEM, MediaSources: siloItemMediaSources({ type: 'movie', versions: [version] }, ITEM) }
const AUDIO = { id: 'file:235:audio:0', index: 0 }
const plan = (delivery, n, extra = {}) => ({
  protocol_version: 3,
  plan_id: `plan:${n}`,
  plan_attempt_key: `v3:${n}`,
  session_id: 'session',
  delivery,
  stream: { url: `/api/v2/stream/session?st=${n}`, protocol: delivery === 'server_remux_hls' ? 'hls' : 'http_progressive', container: 'mkv', headers: {} },
  timeline: { source_start_seconds: 0, stream_origin_seconds: 0, player_start_seconds: 0, timeline_offset_seconds: 0, can_seek_anywhere: true },
  selected_tracks: { audio: AUDIO },
  requested_media_file_id: 235,
  effective_media_file_id: 235,
  ...extra,
})
const sent = []
let delivery = 'original_http'
const call = async (path, opts = {}) => {
  if (path.endsWith('/playback/capabilities')) return { state: 'available', allowed: true, protocol_versions: [3], installation_id: 'install', features: ['playback_plan_v3'] }
  if (path.endsWith('/playback/start')) {
    sent.push(opts.body)
    return { outcome: 'playable', session_id: 'session', playback_plan: plan('original_http', 1, { decision_reason: 'client_dv8_base_layer' }) }
  }
  if (path.endsWith('/replan')) {
    sent.push(opts.body)
    if (opts.body.operation === 'failure_recovery') delivery = 'server_remux_hls'
    return { outcome: 'playable', session_id: 'session', playback_plan: plan(delivery, sent.length, delivery === 'original_http' ? { decision_reason: 'client_dv8_base_layer' } : { degradation_warnings: [{ code: 'dolby_vision_removed' }] }) }
  }
  throw new Error(`unexpected call ${path}`)
}
const silo = createSiloPlayback({
  call, getBaseUrl: () => 'http://silo', getUserId: () => 'profile', getAccessToken: () => 'token',
  getDeviceInfo: () => ({ appVersion: '1.0.0' }), platform: 'tizen', getItem: async () => item, onPlaying: () => {},
})
const DeviceProfile = profile(HDR10_NO_DV)
const original = (body) => body.client_playback_context.deliveries.original_http
const started = await silo.getPlaybackInfo(ITEM, { MediaSourceId: '235', DeviceProfile }, item)
assert.ok(original(sent[0]).validated_claims.includes(CLAIM))
// The base layer plays as the original file, and says the Dolby Vision is left out.
assert.equal(started.MediaSources[0].SupportsDirectPlay, true)
assert.deepEqual(started.MediaSources[0].TranscodeReasons, ['VideoRangeTypeNotSupported'])

const again = (extra) => silo.getPlaybackInfo(ITEM, { MediaSourceId: '235', DeviceProfile, StartTimeTicks: 300000000, DirectPlayFailed: false, ...extra }, item)
await again({})
assert.equal(sent[1].operation, 'seek_reanchor')
assert.ok(original(sent[1]).validated_claims.includes(CLAIM), 'a seek keeps the claim')

const fallback = await again({ DirectPlayFailed: true })
assert.equal(sent[2].operation, 'failure_recovery')
assert.ok(!original(sent[2]).validated_claims.includes(CLAIM), 'a failed original file drops the claim')
assert.equal(original(sent[2]).enabled, false, 'and the original file is off for the rest of the session')
assert.ok(original(sent[2]).validated_claims.includes('client_selected_audio_track_v1'), 'other claims stay')
assert.equal(fallback.MediaSources[0].SupportsDirectPlay, false)
assert.deepEqual(fallback.MediaSources[0].TranscodeReasons, ['VideoRangeTypeNotSupported'])

await again({ MaxStreamingBitrate: 20000000 })
assert.equal(sent[3].operation, 'quality_change')
assert.ok(!original(sent[3]).validated_claims.includes(CLAIM), 'and stays dropped')
// The start's offer is untouched for later sessions.
assert.ok(original(sent[0]).validated_claims.includes(CLAIM))

// Fire TV says what the TV it's plugged into shows, or Silo maps HDR down for it. A console can't say. With the
// Prismatic Engine a copy is asked for as HLS, since the engine takes a progressive one to be as long as its first piece.
const startOn = async (platform, ranges, nativePlayer) => {
  sent.length = 0
  const player = createSiloPlayback({
    call, getBaseUrl: () => 'http://silo', getUserId: () => 'profile', getAccessToken: () => 'token', getCapabilities: async () => ({ nativePlayer }),
    getDeviceInfo: () => ({ appVersion: '1.0.0' }), platform, getItem: async () => item, onPlaying: () => {},
  })
  await player.getPlaybackInfo(ITEM, { MediaSourceId: '235', DeviceProfile: profile(ranges) }, item)
  const { output, deliveries } = sent[0].client_playback_context
  return [output.display.hdr_evidence, output.hdr_details.hdr10, deliveries.progressive.supported_on_device]
}
assert.deepEqual(await startOn('vega', HDR10_NO_DV, false), ['exact', true, true])
assert.deepEqual(await startOn('vega', HDR10_NO_DV, true), ['exact', true, false])
assert.deepEqual(await startOn('vega', 'SDR', true), ['exact', false, false])
assert.deepEqual(await startOn('xbox', HDR10_NO_DV, true), ['unknown', false, true])

// Details reads a direct play's reasons from the source, and only from a direct play's own list.
const { fetchDetailPlaybackInfo } = await import('../pages/Details/detailPlaybackInfo.js')
const preview = (source, result = {}) => fetchDetailPlaybackInfo({ getPlaybackInfo: async () => ({ ...result, MediaSources: [source] }) }, { itemId: ITEM, serverType: 'jellyfin' })
const reasonsOf = async (source, result) => (await preview(source, result)).directPlayReasons
assert.deepEqual(await reasonsOf({ Id: '1', SupportsDirectPlay: true, TranscodeReasons: ['VideoRangeTypeNotSupported'] }), ['VideoRangeTypeNotSupported'])
assert.deepEqual(await reasonsOf({ Id: '1', SupportsDirectPlay: true }), [])
// Plex puts an empty list on the result; a server's reasons for a transcode stay out of the direct play line.
assert.deepEqual(await reasonsOf({ Id: '1', SupportsDirectPlay: true }, { TranscodeReasons: ['ContainerNotSupported'] }), [])
assert.deepEqual(await reasonsOf({ Id: '1', SupportsDirectPlay: false, TranscodeReasons: ['ContainerNotSupported'] }), [])

console.log('ok siloDv8BaseLayer')
