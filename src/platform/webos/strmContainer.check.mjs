// .strm pointer files report Container "strm" from some servers (e.g. Emby bridges), which is not
// a container format. getPlayMethod must treat them like an unknown container and DirectPlay
// when codecs are supported instead of falling back to Transcode.
//   node --conditions=browser src/platform/webos/strmContainer.check.mjs
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

const STUBS = {
  'serverLogger': `export default { playback() {} }`,
  'videoRange': `export const videoRangeTypeOf = (s) => s?.VideoRangeType || ''`,
  'webosVersion.js': `export const detectWebOSVersion = () => 25`,
}
const stubFor = (spec) => {
  if (spec.endsWith('webosVersion.js')) return 'webosVersion.js'
  if (spec.includes('serverLogger')) return 'serverLogger'
  if (spec.includes('videoRange')) return 'videoRange'
  return null
}
registerHooks({
  resolve(spec, ctx, next) {
    if (spec.startsWith('.') && !/\.m?js$/.test(spec)) spec += '.js'
    const stub = stubFor(spec)
    if (stub) return { url: `stub:${stub}`, shortCircuit: true }
    return next(spec, ctx)
  },
  load(url, ctx, next) {
    if (url.startsWith('stub:')) return { format: 'module', shortCircuit: true, source: STUBS[url.slice(5)] }
    return next(url, ctx)
  },
})

globalThis.window = { webOS: {} }
const { getPlayMethod, isAudioStreamPlayable } = await import('./video.js')

const capabilities = {
  hevc: true, av1: false, vp9: false,
  ac3: true, eac3: true, opus: true,
  dts: { mkv: true, mp4: true, ts: true, avi: true },
  dtshd: true, truehd: true,
  dolbyVision: true, hdr10: true, hdr10Plus: false, hlg: true,
  mkv: true, avi: true, webm: true, nativeHls: false,
  uhd: true, uhd8K: false, webosVersion: 25,
}

const makeSource = (container, audioCodec = 'eac3', extra = {}) => ({
  Container: container,
  SupportsDirectPlay: true,
  SupportsDirectStream: true,
  SupportsTranscoding: false,
  MediaStreams: [
    { Type: 'Video', Codec: 'hevc', Width: 3840, Height: 2160, BitRate: 24617583 },
    { Type: 'Audio', Codec: audioCodec, Channels: 6 },
  ],
  ...extra,
})

// STRM pointer containers direct play for supported audio codecs.
assert.equal(getPlayMethod(makeSource('strm', 'eac3'), capabilities), 'DirectPlay')
assert.equal(getPlayMethod(makeSource('STRM', 'eac3'), capabilities), 'DirectPlay')
assert.equal(getPlayMethod(makeSource('strm', 'ac3'), capabilities), 'DirectPlay')
assert.equal(getPlayMethod(makeSource('strm', 'dts'), capabilities), 'DirectPlay')
assert.equal(getPlayMethod(makeSource('strm', 'truehd'), capabilities), 'DirectPlay')

// Audio track checks receive 'strm' directly from playback.js and must also normalize it.
assert.equal(isAudioStreamPlayable({ Codec: 'dts' }, capabilities, undefined, 'strm'), true)
assert.equal(isAudioStreamPlayable({ Codec: 'truehd' }, capabilities, undefined, 'strm'), true)

// Codec and non-playable-container rules are still enforced.
assert.equal(getPlayMethod(makeSource('strm', 'eac3'), { ...capabilities, hevc: false }), 'Transcode')
assert.equal(getPlayMethod(makeSource('rmvb', 'eac3'), capabilities), 'Transcode')
assert.equal(getPlayMethod(makeSource('mp4', 'eac3'), capabilities), 'DirectPlay')
assert.equal(getPlayMethod(makeSource('mkv', 'eac3'), capabilities), 'DirectPlay')
assert.equal(getPlayMethod(makeSource('strm', 'eac3'), capabilities, { maxBitrate: 20000000 }), 'Transcode')

// Older webOS (< 25) cannot decode Dolby Vision MKV directly: an STRM label must not bypass that guard.
const dvSource = (container, extra = {}) => ({
  ...makeSource(container, 'eac3', extra),
  MediaStreams: [
    { Type: 'Video', Codec: 'hevc', Width: 3840, Height: 2160, BitRate: 24617583, VideoRangeType: 'DOVI' },
    { Type: 'Audio', Codec: 'eac3', Channels: 6 },
  ],
})
assert.equal(getPlayMethod(dvSource('strm'), { ...capabilities, webosVersion: 22 }), 'Transcode')
assert.equal(getPlayMethod(dvSource('strm'), { ...capabilities, webosVersion: 25 }), 'DirectPlay')
assert.equal(getPlayMethod(dvSource('mp4'), { ...capabilities, webosVersion: 22 }), 'DirectPlay')
// A non-DV HDR10 STRM on webOS 22 still direct plays.
assert.equal(getPlayMethod(makeSource('strm', 'eac3'), { ...capabilities, webosVersion: 22 }), 'DirectPlay')

// STRM without DirectStreamUrl must not take bare DirectStream (playback.js has no missing-URL retry for it).
const dsNoUrl = makeSource('strm', 'eac3', { SupportsDirectPlay: false, SupportsDirectStream: true, DirectStreamUrl: null })
assert.equal(getPlayMethod(dsNoUrl, capabilities), 'Transcode')
const dsWithUrl = makeSource('strm', 'eac3', { SupportsDirectPlay: false, SupportsDirectStream: true, DirectStreamUrl: '/Videos/1/stream' })
assert.equal(getPlayMethod(dsWithUrl, capabilities), 'DirectStream')

console.log('strmContainer ok')
