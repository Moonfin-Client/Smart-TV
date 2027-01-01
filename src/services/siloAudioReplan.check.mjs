// What a replan of a Silo title tells Silo about audio. The track the player plays is the plan's, or on the original
// file one the player switched to itself: asking for another is a track change, asking with that one again only
// moves the timeline, and only a failed stream (or the TV refusing the plan's own track) is a failure. Also what a
// start and a failure tell Silo about direct play and the subtitle.
//   node --conditions=browser src/services/siloAudioReplan.check.mjs
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

registerHooks({
  resolve(spec, ctx, next) {
    if (spec.startsWith('.') && !/\.m?js$/.test(spec)) spec += '.js'
    return next(spec, ctx)
  },
})
const { createSiloPlayback } = await import('./siloPlayback.js')
const { siloItemMediaSources } = await import('./siloMediaSources.js')

const ITEM = 'local-dual'
const audioTrack = (language, isDefault) => ({ language, codec: 'aac', layout: 'stereo', channels: 2, default: isDefault })
const version = {
  file_id: '235', container: 'mkv', codec_video: 'h264', codec_audio: 'aac', duration: 120,
  video_tracks: [{ codec: 'h264', width: 1280, height: 720 }],
  audio_tracks: [audioTrack('en', true), audioTrack('es', false)],
  subtitle_tracks: [{ language: 'en', codec: 'subrip', default: false }],
}
const item = { Id: ITEM, MediaSources: siloItemMediaSources({ type: 'movie', versions: [version] }, ITEM) }
const source = item.MediaSources[0]
const [english, spanish] = source.MediaStreams.filter((s) => s.Type === 'Audio').map((s) => s.Index)
const subtitle = source.MediaStreams.find((s) => s.Type === 'Subtitle').Index

const plan = (delivery, audio, n) => ({
  protocol_version: 3,
  plan_id: `plan:${n}`,
  plan_attempt_key: `v3:${n}`,
  session_id: 'session',
  delivery,
  stream: { url: `/api/v2/stream/session?st=${n}`, protocol: delivery === 'server_remux_hls' ? 'hls' : 'http_progressive', container: 'mkv', headers: {} },
  timeline: { source_start_seconds: 0, stream_origin_seconds: 0, player_start_seconds: 0, timeline_offset_seconds: 0, can_seek_anywhere: true },
  selected_tracks: { audio },
  requested_media_file_id: 235,
  effective_media_file_id: 235,
})

// Starts the title on a plan (direct play unless told), lets `before` act on the playing session, then sends each ask
// in turn and returns the replans Silo was sent. A reanchor keeps the route, and anything else answers with a remux.
const replansFor = async (bodies, { delivery = 'original_http', before, during, start = {} } = {}) => {
  const replans = []
  let current = delivery
  const call = async (path, opts = {}) => {
    if (path.endsWith('/playback/capabilities')) return { state: 'available', allowed: true, protocol_versions: [3], installation_id: 'install', features: ['playback_plan_v3'] }
    if (path.endsWith('/playback/start')) return { outcome: 'playable', session_id: 'session', playback_plan: plan(delivery, { id: 'file:235:audio:0', index: 0 }, 1) }
    if (path.endsWith('/replan')) {
      replans.push(opts.body)
      if (during && replans.length === 1) during(silo, 'session')
      if (opts.body.operation !== 'seek_reanchor') current = 'server_remux_hls'
      return { outcome: 'playable', session_id: 'session', playback_plan: { ...plan(current, opts.body.selected_tracks.audio, replans.length + 1), selected_tracks: opts.body.selected_tracks } }
    }
    throw new Error(`unexpected call ${path}`)
  }
  const silo = createSiloPlayback({
    call, getBaseUrl: () => 'http://silo', getUserId: () => 'profile', getAccessToken: () => 'token',
    getDeviceInfo: () => ({ appVersion: '1.0.0' }), platform: 'webos', getItem: async () => item, onPlaying: () => {},
  })
  const started = await silo.getPlaybackInfo(ITEM, { MediaSourceId: '235', ...start }, item)
  assert.equal(started.MediaSources[0].DefaultAudioStreamIndex, english, 'starts on the default audio')
  if (before) before(silo, started.PlaySessionId)
  for (const body of bodies) await silo.getPlaybackInfo(ITEM, { MediaSourceId: '235', StartTimeTicks: 300000000, DirectPlayFailed: false, ...body }, item)
  assert.equal(replans.length, bodies.length)
  return replans
}
const replanFor = async (body, opts) => (await replansFor([body], opts))[0]
// The player switched the original file to Spanish itself.
const switchedToSpanish = { before: (silo, id) => silo.noteAudioPlaying(id, spanish) }
const ENGLISH = { id: 'file:235:audio:0', index: 0 }
const SPANISH = { id: 'file:235:audio:1', index: 1 }

// An audio change (a menu pick, or the player asking for the preferred track at start): a track change with the new
// track, and the direct route isn't ruled out.
const change = await replanFor({ AudioStreamIndex: spanish })
assert.equal(change.operation, 'track_change')
assert.deepEqual(change.selected_tracks.audio, SPANISH)
assert.equal(change.failure, undefined)
assert.deepEqual(change.attempted_plan_keys, [])

// Seeks and reloads after the player switched to Spanish itself: the original file still plays it and the player sets
// it again, so Silo only moves the timeline, each time.
const reanchors = await replansFor([{ AudioStreamIndex: spanish }, { AudioStreamIndex: spanish }], switchedToSpanish)
for (const r of reanchors) {
  assert.equal(r.operation, 'seek_reanchor')
  assert.deepEqual(r.selected_tracks.audio, ENGLISH)
}

// The player switches to Spanish itself while a reanchor asked with English waits: Spanish stays the playing track, so
// asking for English next is a track change.
const late = await replansFor([{ AudioStreamIndex: english }, { AudioStreamIndex: english }], { during: (silo, id) => silo.noteAudioPlaying(id, spanish) })
assert.equal(late[0].operation, 'seek_reanchor')
assert.equal(late[1].operation, 'track_change')

// A reload with the plan's own track (the original file plays its default, which the plan has): only the timeline moves.
const same = await replanFor({ AudioStreamIndex: english })
assert.equal(same.operation, 'seek_reanchor')

// Back to the plan's own track from the menu after that switch: a track change, which can stay on the original file.
const back = await replanFor({ AudioStreamIndex: english }, switchedToSpanish)
assert.equal(back.operation, 'track_change')
assert.deepEqual(back.selected_tracks.audio, ENGLISH)

// The same, on a TV that can't play the plan's own track from the file: a failure of the original file.
const refused = await replanFor({ AudioStreamIndex: english, AudioNotNative: true }, switchedToSpanish)
assert.equal(refused.operation, 'failure_recovery')
assert.deepEqual(refused.failure, { classification: 'playback_error' })
assert.deepEqual(refused.selected_tracks.audio, ENGLISH)
assert.equal(refused.client_playback_context.deliveries.original_http.enabled, false)

// Another track the TV can't play from the file: a track change that keeps Silo off the original file for it.
const refusedOther = await replanFor({ AudioStreamIndex: spanish, AudioNotNative: true })
assert.equal(refusedOther.operation, 'track_change')
assert.deepEqual(refusedOther.selected_tracks.audio, SPANISH)
assert.equal(refusedOther.client_playback_context.deliveries.original_http.enabled, false)
assert.equal(back.client_playback_context.deliveries.original_http.enabled, true)
// It stays off for the session, so a later quality change can't put the refused track back on the file.
const afterRefused = await replansFor([{ AudioStreamIndex: spanish, AudioNotNative: true }, { AudioStreamIndex: spanish, MaxStreamingBitrate: 1500000 }])
assert.equal(afterRefused[1].operation, 'quality_change')
assert.equal(afterRefused[1].client_playback_context.deliveries.original_http.enabled, false)

// A track the player has no decoder for: its codec is gone from the profile the app asks with, and from all Silo is
// told, or Silo copies the track into the next stream. That holds on the original file and on a stream that copied the
// track, and for as long as the app asks for it. Another track brings the codec back.
const playing = (codecs) => ({ DeviceProfile: {
  DirectPlayProfiles: [{ Type: 'Video', Container: 'mkv', VideoCodec: 'h264', AudioCodec: codecs }],
  TranscodingProfiles: [{ Type: 'Video', Protocol: 'hls', Container: 'mp4', VideoCodec: 'h264', AudioCodec: codecs }],
} })
const told = (body) => [
  body.client_capabilities.codecs_audio,
  ...['original_http', 'progressive', 'hls'].map((name) => body.client_playback_context.deliveries[name].audio_decode_codecs),
]
const every = (codecs) => [codecs, codecs, codecs, codecs]
for (const delivery of ['original_http', 'server_remux_hls']) {
  const [converted, lowered, other] = await replansFor([
    { AudioStreamIndex: english, AudioNotNative: true, PlaybackFailed: true, ...playing('aac') },
    { AudioStreamIndex: english, MaxStreamingBitrate: 1500000, ...playing('aac') },
    { AudioStreamIndex: spanish, MaxStreamingBitrate: 1500000, ...playing('aac,ac3') },
  ], { delivery, start: playing('aac,ac3') })
  assert.equal(converted.operation, 'failure_recovery')
  assert.deepEqual(converted.attempted_plan_keys, ['v3:1'])
  assert.deepEqual(told(converted), every(['aac']))
  assert.equal(lowered.operation, 'quality_change')
  assert.deepEqual(told(lowered), every(['aac']))
  assert.equal(other.operation, 'track_change')
  assert.deepEqual(told(other), every(['aac', 'ac3']))
  assert.equal(other.client_playback_context.deliveries.original_http.enabled, false)
}

// Tizen keeps saying a track isn't native after Silo moved off the file for it, which is no failure of that stream.
const burned = await replanFor({ AudioStreamIndex: english, AudioNotNative: true, SubtitleStreamIndex: subtitle }, { delivery: 'server_remux_hls' })
assert.equal(burned.operation, 'track_change')

// Direct play off from the start stays off in every later replan.
const neverDirect = await replanFor({ AudioStreamIndex: spanish }, { delivery: 'server_remux_hls', start: { DirectPlayFailed: true } })
assert.equal(neverDirect.client_playback_context.deliveries.original_http.enabled, false)

// A quality change after the switch carries the track the player plays.
const quality = await replanFor({ AudioStreamIndex: spanish, MaxStreamingBitrate: 1500000 }, switchedToSpanish)
assert.equal(quality.operation, 'quality_change')
assert.deepEqual(quality.selected_tracks.audio, SPANISH)

// fallbackStream after the switch: the original file failed. Still a playback error (a track-change class would tell
// Silo the route didn't fail, and it could plan it again), and it keeps Spanish.
const failure = await replanFor({ AudioStreamIndex: spanish, DirectPlayFailed: true }, switchedToSpanish)
assert.equal(failure.operation, 'failure_recovery')
assert.deepEqual(failure.failure, { classification: 'playback_error' })
assert.deepEqual(failure.attempted_plan_keys, ['v3:1'])
assert.deepEqual(failure.selected_tracks.audio, SPANISH)

// A failure with the plan's own track names it.
const plain = await replanFor({ AudioStreamIndex: english, DirectPlayFailed: true })
assert.equal(plain.operation, 'failure_recovery')
assert.deepEqual(plain.selected_tracks.audio, ENGLISH)

// On a remux only the server's track plays, so another track is a track change.
const remux = await replanFor({ AudioStreamIndex: spanish }, { delivery: 'server_remux_hls' })
assert.equal(remux.operation, 'track_change')
assert.deepEqual(remux.selected_tracks.audio, SPANISH)

// webOS and Tizen put any track of the original file on themselves, so Silo is told so and can direct play a
// non-default track picked before playback. A platform that can't still gets the file only on its default track.
const startDelivery = async (platform, extra = {}, device) => {
  let start
  const call = async (path, opts = {}) => {
    if (path.endsWith('/playback/capabilities')) return { state: 'available', allowed: true, protocol_versions: [3], installation_id: 'install', features: ['playback_plan_v3'] }
    if (path.endsWith('/playback/start')) {
      start = opts.body
      return { outcome: 'playable', session_id: 'session', playback_plan: plan('original_http', SPANISH, 1) }
    }
    throw new Error(`unexpected call ${path}`)
  }
  const silo = createSiloPlayback({
    call, getBaseUrl: () => 'http://silo', getUserId: () => 'profile', getAccessToken: () => 'token',
    getDeviceInfo: () => ({ appVersion: '1.0.0' }), getCapabilities: async () => device, platform, getItem: async () => item, onPlaying: () => {},
  })
  await silo.getPlaybackInfo(ITEM, { MediaSourceId: '235', AudioStreamIndex: spanish, ...extra }, item)
  assert.equal(start.audio_track_index, 1)
  return start.client_playback_context.deliveries.original_http
}
const startClaims = async (platform, device) => (await startDelivery(platform, {}, device)).validated_claims
assert.ok((await startClaims('webos')).includes('client_selected_audio_track_v1'))
assert.ok((await startClaims('tizen')).includes('client_selected_audio_track_v1'))
assert.ok((await startClaims('tizen', { tizenVersion: 5 })).includes('client_selected_audio_track_v1'))
assert.ok(!(await startClaims('vega')).includes('client_selected_audio_track_v1'))
// The Xbox switches tracks only through the console player, which its capabilities report.
assert.ok((await startClaims('xbox', { selectsAnyAudioTrack: true })).includes('client_selected_audio_track_v1'))
assert.ok(!(await startClaims('xbox', { selectsAnyAudioTrack: false })).includes('client_selected_audio_track_v1'))
assert.ok(!(await startClaims('xbox')).includes('client_selected_audio_track_v1'))

// A new session starts without the original file where direct play is off for the title, or it failed here.
assert.equal((await startDelivery('webos', { DirectPlayFailed: true })).enabled, false)
assert.equal((await startDelivery('webos', { DirectPlayFailed: false })).enabled, true)
// Or the TV can't play the asked track from the file.
assert.equal((await startDelivery('tizen', { AudioNotNative: true })).enabled, false)

const original = (body) => body.client_playback_context.deliveries.original_http

// A remux that fails is a failure too, and its plan isn't tried again.
const remuxFailed = await replanFor({ DirectPlayFailed: true, PlaybackFailed: true }, { delivery: 'server_remux_hls' })
assert.equal(remuxFailed.operation, 'failure_recovery')
assert.deepEqual(remuxFailed.failure, { classification: 'playback_error' })
assert.deepEqual(remuxFailed.attempted_plan_keys, ['v3:1'])
// With direct play off for the item, a seek on a remux only moves the timeline.
const transcodeSeek = await replanFor({ DirectPlayFailed: true }, { delivery: 'server_remux_hls' })
assert.equal(transcodeSeek.operation, 'seek_reanchor')

// Once the original file failed, later replans don't offer it again.
const [beforeFailure, directFailed, afterFailure] = await replansFor([{}, { DirectPlayFailed: true, PlaybackFailed: true }, { AudioStreamIndex: spanish }])
assert.equal(original(beforeFailure).enabled, true)
assert.equal(original(directFailed).enabled, false)
assert.equal(afterFailure.operation, 'track_change')
assert.equal(original(afterFailure).enabled, false)

// A failure keeps the subtitle the viewer has, but can't turn one off.
const [withSubtitle, offInFailure] = await replansFor([
  { DirectPlayFailed: true, PlaybackFailed: true, SubtitleStreamIndex: subtitle },
  { DirectPlayFailed: true, PlaybackFailed: true, SubtitleStreamIndex: -1 },
])
assert.equal(withSubtitle.operation, 'failure_recovery')
assert.deepEqual(withSubtitle.selected_tracks.subtitle, { id: 'file:235:subtitle:0', index: 0 })
assert.equal(offInFailure.operation, 'failure_recovery')
assert.deepEqual(offInFailure.selected_tracks.subtitle, { id: 'file:235:subtitle:0', index: 0 })

console.log('ok siloAudioReplan')
