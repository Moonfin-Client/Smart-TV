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
// Tizen before 6 can't play Silo's HEVC encodes (always fMP4 HLS), so it sends its HEVC level and Silo encodes H.264.
const hevcLevel = (value) => ({ Type: 'Video', Codec: 'hevc', Conditions: [{ Condition: 'LessThanEqual', Property: 'VideoLevel', Value: value, IsRequired: false }] })
const onTizen = (version, p) => siloCapabilitiesFromDeviceProfile(p, siloTraitsFor('tizen', { tizenVersion: version })).clientCapabilities.video_decode
assert.deepEqual(onTizen(5.5, profile([hevcLevel('153')])), [{ codec: 'hevc', levels: [153], hardware: true }])
assert.deepEqual(onTizen(4, profile([rule('hevc', 'main|main 10'), hevcLevel('123')])), [{ codec: 'hevc', profiles: ['main', 'main 10'], hardware: true, levels: [123] }])
// Tizen 6 and later, other platforms, and a TV without HEVC send no level.
assert.equal(onTizen(6, profile([hevcLevel('153')])), undefined)
assert.equal(onTizen(undefined, profile([hevcLevel('153')])), undefined)
assert.equal(siloCapabilitiesFromDeviceProfile(profile([hevcLevel('153')]), siloTraitsFor('webos', { tizenVersion: 5 })).clientCapabilities.video_decode, undefined)
assert.equal(onTizen(5, { ...profile([hevcLevel('153')]), DirectPlayProfiles: [{ Type: 'Video', Container: 'mp4', VideoCodec: 'h264', AudioCodec: 'aac' }] }), undefined)
console.log('siloVideoDecode ok')
