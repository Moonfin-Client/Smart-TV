// The VideoProfile rules that reach Silo as video_decode, so a TV that plays H.264 High but not High 10 isn't sent a
// 10-bit copy.
//   node --conditions=browser src/services/siloVideoDecode.check.mjs
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

registerHooks({
  resolve(spec, ctx, next) {
    if (spec.startsWith('.') && !/\.m?js$/.test(spec)) spec += '.js'
    return next(spec, ctx)
  },
})
const { siloCapabilitiesFromDeviceProfile, siloTraitsFor } = await import('./siloPlayback.js')

const rule = (codec, value, extra = {}) => ({
  Type: 'Video',
  Codec: codec,
  Conditions: [{ Condition: 'EqualsAny', Property: 'VideoProfile', Value: value, IsRequired: false }],
  ...extra,
})
const profile = (codecProfiles) => ({
  DirectPlayProfiles: [{ Type: 'Video', Container: 'mkv,mp4', VideoCodec: 'h264,hevc', AudioCodec: 'aac' }],
  TranscodingProfiles: [],
  CodecProfiles: codecProfiles,
})
const decode = (p) => siloCapabilitiesFromDeviceProfile(p).clientCapabilities.video_decode

// webOS: H.264 without High 10, HEVC Main and Main 10.
assert.deepEqual(decode(profile([rule('h264', 'high|main|baseline|constrained baseline'), rule('hevc', 'main|main 10')])), [
  { codec: 'h264', profiles: ['high', 'main', 'baseline', 'constrained baseline'], hardware: true },
  { codec: 'hevc', profiles: ['main', 'main 10'], hardware: true },
])
// No profile rule: nothing narrows the codec list.
assert.equal(decode(profile([])), undefined)
// A rule for a codec the TV doesn't direct play, or one that only applies under conditions, isn't sent.
assert.equal(decode(profile([rule('av1', 'main')])), undefined)
assert.equal(decode(profile([rule('h264', 'high', { ApplyConditions: [{ Condition: 'GreaterThan', Property: 'Width', Value: '1920' }] })])), undefined)
// Silo packages HEVC encodes as fMP4 HLS. Tizen before 6 can't play that, so with MPEG-TS copies it sends its lowest
// HEVC level (Silo then encodes H.264), and without them HEVC leaves HLS altogether.
const hevcLevel = (value) => ({ Type: 'Video', Codec: 'hevc', Conditions: [{ Condition: 'LessThanEqual', Property: 'VideoLevel', Value: value, IsRequired: false }] })
const tsHls = { Type: 'Video', Protocol: 'hls', Container: 'ts', VideoCodec: 'hevc,h264', AudioCodec: 'aac' }
const withHls = (codecProfiles, hls = [tsHls]) => ({ ...profile(codecProfiles), TranscodingProfiles: hls })
const MPEGTS = ['hls_copy_mpegts_v1']
const caps = (platform, device, p, features = MPEGTS) => siloCapabilitiesFromDeviceProfile(p, siloTraitsFor(platform, device), features)
const onTizen = (version, p, features) => caps('tizen', { tizenVersion: version }, p, features).clientCapabilities.video_decode
assert.deepEqual(onTizen(5.5, withHls([hevcLevel('153')])), [{ codec: 'hevc', levels: [153], hardware: true }])
assert.deepEqual(onTizen(4, withHls([rule('hevc', 'main|main 10'), hevcLevel('123')])), [{ codec: 'hevc', profiles: ['main', 'main 10'], hardware: true, levels: [123] }])
// The lowest of several level rules, and a rule with no codec counts for HEVC too.
assert.deepEqual(onTizen(5, withHls([hevcLevel('153'), hevcLevel('123')])), [{ codec: 'hevc', levels: [123], hardware: true }])
assert.deepEqual(onTizen(5, withHls([{ ...hevcLevel('150'), Codec: undefined }])), [{ codec: 'hevc', levels: [150], hardware: true }])
// HLS stays as it was there; without MPEG-TS copies HEVC leaves HLS, and no level narrows direct play.
assert.deepEqual(caps('tizen', { tizenVersion: 5 }, withHls([hevcLevel('153')])).deliveries.hls.video_codecs, ['h264', 'hevc'])
assert.deepEqual(caps('tizen', { tizenVersion: 5 }, withHls([hevcLevel('153')]), []).deliveries.hls.video_codecs, ['h264'])
assert.equal(onTizen(5, withHls([hevcLevel('153')]), []), undefined)
// Tizen 6 and later, an unknown version, other platforms, no HLS and a TV without HEVC send no level.
assert.equal(onTizen(6, withHls([hevcLevel('153')])), undefined)
assert.equal(onTizen(undefined, withHls([hevcLevel('153')])), undefined)
assert.equal(caps('tizen', null, withHls([hevcLevel('153')])).clientCapabilities.video_decode, undefined)
assert.equal(caps('vega', { tizenVersion: 5 }, withHls([hevcLevel('153')])).clientCapabilities.video_decode, undefined)
assert.equal(onTizen(5, profile([hevcLevel('153')])), undefined)
assert.equal(onTizen(5, { ...withHls([hevcLevel('153')]), DirectPlayProfiles: [{ Type: 'Video', Container: 'mp4', VideoCodec: 'h264', AudioCodec: 'aac' }] }), undefined)
// webOS before 5 (TS HLS only) can't play fMP4 HLS at all: the same as Tizen before 6. webOS with fMP4 HLS sends nothing.
const onWebos = (hls, features) => caps('webos', null, withHls([hevcLevel('153')], hls), features)
assert.deepEqual(onWebos([tsHls]).clientCapabilities.video_decode, [{ codec: 'hevc', levels: [153], hardware: true }])
assert.deepEqual(onWebos([tsHls], []).deliveries.hls.video_codecs, ['h264'])
assert.equal(onWebos([{ ...tsHls, Container: 'mp4' }]).clientCapabilities.video_decode, undefined)
assert.deepEqual(onWebos([{ ...tsHls, Container: 'mp4' }]).deliveries.hls.video_codecs, ['h264', 'hevc'])
console.log('siloVideoDecode ok')
