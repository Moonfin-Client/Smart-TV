// The display Silo is told about. Silo plans HDR and Dolby Vision as they are only for a display reported exactly, and
// maps HDR down for an unknown one, which ends a 4K file on a server with 4K transcoding off. webOS and Tizen run on
// the panel. The Xbox's console player reads the display's HDMI modes and switches it for the stream, so it reports
// the display too, and claims the Dolby Vision profile 8 base layer where there's no Dolby Vision. Its Dolby Vision is
// for the original file only, so its remuxes are asked for without. The Xbox's WebView player and the Fire TV stay
// unknown.
//   node --conditions=browser src/services/siloDisplayHdr.check.mjs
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

const CLAIM = 'client_dv8_base_layer_fallback_v1'
const IDS = 'dv8_base_layer_compatibility_ids_v1'
// The HEVC ranges the Xbox's profile lists on an HDR10 display, with the console's Dolby Vision added, and without the
// console player.
const HDR10 = 'SDR|HDR10|HDR10Plus|DOVIWithHDR10|DOVIWithHDR10Plus|DOVIWithEL|DOVIWithELHDR10Plus|DOVIInvalid'
const DOLBY_VISION = `${HDR10}|DOVI|DOVIWithHLG|DOVIWithSDR`
const profile = (ranges) => ({
  DirectPlayProfiles: [{ Type: 'Video', Container: 'mkv,mp4', VideoCodec: 'h264,hevc', AudioCodec: 'aac,ac3,eac3,truehd' }],
  TranscodingProfiles: [{ Type: 'Video', Protocol: 'hls', Container: 'mp4', VideoCodec: 'h264,hevc', AudioCodec: 'aac' }],
  CodecProfiles: [{ Type: 'Video', Codec: 'hevc', Conditions: [{ Condition: 'EqualsAny', Property: 'VideoRangeType', Value: ranges, IsRequired: false }] }],
})
const NO_HDR = { hdr10: false, hdr10_plus: false, hlg: false, dolby_vision_profiles: [] }
const UNKNOWN = { hdr_details: NO_HDR, display: { hdr_evidence: 'unknown' } }

const ITEM = 'local-hdr'
const version = {
  file_id: '290', container: 'mkv', codec_video: 'hevc', codec_audio: 'truehd', duration: 120,
  video_tracks: [{ codec: 'hevc', width: 3840, height: 2160 }],
  audio_tracks: [{ language: 'en', codec: 'truehd', layout: '7.1', channels: 8, default: true }],
}
const item = { Id: ITEM, MediaSources: siloItemMediaSources({ type: 'movie', versions: [version] }, ITEM) }
const plan = {
  protocol_version: 3, plan_id: 'plan:1', plan_attempt_key: 'v3:1', session_id: 'session', delivery: 'original_http',
  stream: { url: '/api/v2/stream/session?st=1', protocol: 'http_progressive', container: 'mkv', headers: {} },
  timeline: { source_start_seconds: 0, stream_origin_seconds: 0, player_start_seconds: 0, timeline_offset_seconds: 0, can_seek_anywhere: true },
  selected_tracks: { audio: { id: 'file:290:audio:0', index: 0 } },
  requested_media_file_id: 290,
  effective_media_file_id: 290,
}
// What a start sends as its output and its original file's claims.
const started = async (platform, device, ranges) => {
  const sent = []
  const call = async (path, opts = {}) => {
    if (path.endsWith('/playback/capabilities')) return { state: 'available', allowed: true, protocol_versions: [3], installation_id: 'install', features: ['playback_plan_v3', IDS] }
    if (path.endsWith('/playback/start')) {
      sent.push(opts.body)
      return { outcome: 'playable', session_id: 'session', playback_plan: plan }
    }
    throw new Error(`unexpected call ${path}`)
  }
  const silo = createSiloPlayback({
    call, getBaseUrl: () => 'http://silo', getUserId: () => 'profile', getAccessToken: () => 'token',
    getDeviceInfo: () => ({ appVersion: '1.0.0' }), getCapabilities: async () => device, platform, getItem: async () => item, onPlaying: () => {},
  })
  await silo.getPlaybackInfo(ITEM, { MediaSourceId: '290', DeviceProfile: profile(ranges) }, item)
  const context = sent[0].client_playback_context
  const hdrOf = (name) => context.deliveries[name].hdr_details
  return {
    output: context.output, claims: context.deliveries.original_http.validated_claims, decodes: sent[0].client_capabilities.hdr_details,
    original: hdrOf('original_http'), progressive: hdrOf('progressive'), hls: hdrOf('hls'),
  }
}
const exact = (hdr) => ({ hdr_details: hdr, display: { hdr_evidence: 'exact', hdr_types: hdr } })

// The console player on an HDR10 display: the display is reported exactly, as what the profile says it shows.
const consolePlayer = { nativePlayer: true, selectsAnyAudioTrack: true, displayKnown: true, hdr10Plus: false }
const hdr10 = await started('xbox', consolePlayer, HDR10)
// The player takes an HDR10+ file and shows it as HDR10, so the display has no HDR10+ where the decoder does.
assert.deepEqual(hdr10.output, exact({ hdr10: true, hdr10_plus: false, hlg: false, dolby_vision_profiles: [] }))
assert.equal(hdr10.decodes.hdr10_plus, true, 'what the profile takes is left as it is')
// Without Dolby Vision a profile 8 file plays as its HDR10 base layer.
assert.ok(hdr10.claims.includes(CLAIM))
// With no Dolby Vision to keep out of a remux, no delivery narrows the display.
for (const name of ['original', 'progressive', 'hls']) assert.equal(hdr10[name], undefined, name)

// With the console's Dolby Vision the display carries the profiles, and the base layer isn't claimed over them.
const dolbyVision = await started('xbox', consolePlayer, DOLBY_VISION)
assert.deepEqual(dolbyVision.output, exact({ hdr10: true, hdr10_plus: false, hlg: false, dolby_vision_profiles: [5, 7, 8] }))
assert.ok(!dolbyVision.claims.includes(CLAIM))
// Only a file the host opens itself reaches the console's Dolby Vision processor, so the remuxes keep the HDR and
// leave the Dolby Vision out. Silo then sends a profile 7 file as HDR10 instead of an HLS copy converted to profile 8.
const HDR10_ONLY = { hdr10: true, hdr10_plus: false, hlg: false, dolby_vision_profiles: [] }
assert.equal(dolbyVision.original, undefined)
assert.deepEqual(dolbyVision.progressive, HDR10_ONLY)
assert.deepEqual(dolbyVision.hls, HDR10_ONLY)
assert.deepEqual(dolbyVision.decodes.dolby_vision_profiles, [5, 7, 8], 'the narrowing leaves the profile list alone')

// An SDR display is reported exactly too, as one that shows no HDR.
const sdr = await started('xbox', consolePlayer, 'SDR')
assert.deepEqual(sdr.output, exact(NO_HDR))
assert.ok(!sdr.claims.includes(CLAIM))

// The WebView's player shows no HDR and doesn't switch the display, so its display stays unknown. So does a console
// whose capabilities couldn't be read.
const webView = await started('xbox', { nativePlayer: false, selectsAnyAudioTrack: false, displayKnown: true }, 'SDR')
assert.deepEqual(webView.output, UNKNOWN)
assert.ok(!webView.claims.includes(CLAIM))
assert.deepEqual((await started('xbox', null, HDR10)).output, UNKNOWN)
// A display the host couldn't read is unknown, where one it read as having no HDR is an SDR display.
assert.deepEqual((await started('xbox', { ...consolePlayer, displayKnown: false }, 'SDR')).output, UNKNOWN)
assert.deepEqual((await started('xbox', { nativePlayer: true, selectsAnyAudioTrack: true }, 'SDR')).output, UNKNOWN)
// A TV's display shows what its profile takes, HDR10+ included.
assert.equal((await started('tizen', null, HDR10)).output.hdr_details.hdr10_plus, true)

// The TVs report their own panel, and a stick still can't see its display.
for (const platform of ['webos', 'tizen']) assert.equal((await started(platform, null, HDR10)).output.display.hdr_evidence, 'exact', platform)
// A TV plays Dolby Vision in a remux too, so its deliveries stay as they were.
for (const platform of ['webos', 'tizen']) {
  const tv = await started(platform, null, DOLBY_VISION)
  assert.deepEqual(tv.output.hdr_details.dolby_vision_profiles, [5, 7, 8], platform)
  for (const name of ['original', 'progressive', 'hls']) assert.equal(tv[name], undefined, `${platform} ${name}`)
}
assert.deepEqual((await started('vega', null, HDR10)).output, UNKNOWN)
// Another platform's console-player flag changes nothing.
assert.deepEqual((await started('vega', consolePlayer, HDR10)).output, UNKNOWN)

// The claim follows the console player, not the platform.
const claims = (device, features = [IDS]) => siloCapabilitiesFromDeviceProfile(profile(HDR10), siloTraitsFor('xbox', device), features, 'mkv').deliveries.original_http.validated_claims
assert.ok(claims(consolePlayer).includes(CLAIM))
assert.ok(!claims({ nativePlayer: false }).includes(CLAIM))
assert.ok(!claims(undefined).includes(CLAIM))
// It plays the HDR10 base layer only, and says so to a server that reads the list. A server that doesn't would take
// the claim for every base layer, so there it isn't made. A TV's claim stays for every base, on either server.
assert.ok(!claims(consolePlayer, []).includes(CLAIM), 'no list, no claim')
for (const platform of ['webos', 'tizen']) assert.ok(siloCapabilitiesFromDeviceProfile(profile(HDR10), siloTraitsFor(platform), [], 'mp4').deliveries.original_http.validated_claims.includes(CLAIM), platform)
const baseLayers = (platform, device, ranges, features) => siloCapabilitiesFromDeviceProfile(profile(ranges), siloTraitsFor(platform, device), features, 'mkv').deliveries.original_http.dv8_base_layer_compatibility_ids
assert.deepEqual(baseLayers('xbox', consolePlayer, HDR10, [IDS]), [1])
assert.equal(baseLayers('xbox', consolePlayer, HDR10, []), undefined, 'a server that does not read the list')
assert.equal(baseLayers('xbox', consolePlayer, DOLBY_VISION, [IDS]), undefined, 'no claim, no list')
for (const platform of ['webos', 'tizen']) assert.equal(baseLayers(platform, null, HDR10, [IDS]), undefined, platform)

console.log('ok siloDisplayHdr')
