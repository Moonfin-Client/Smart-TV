// Self-check that a transcode caused only by the server's own bitrate limit names that limit, and
// doesn't tell the viewer to raise the app's setting or blame the device:
// node src/utils/bitrateLimit.check.mjs
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

registerHooks({
  resolve(spec, ctx, next) {
    if (spec === '../platform') return { url: 'data:text/javascript,export const isVega = () => false; export const isXbox = () => false', shortCircuit: true }
    if (spec.startsWith('.') && !/\.m?js$/.test(spec)) spec += '.js'
    return next(spec, ctx)
  },
})
const { buildDirectPlayReasonItems } = await import('./directPlayReasons.js')
const { buildPlaybackInfo, transcodeTargetBitrate } = await import('./playbackInfo.js')

const url = '/videos/1/master.m3u8?VideoBitrate=7808000&AudioBitrate=192000&TranscodeReasons=ContainerBitrateExceedsLimit'
assert.equal(transcodeTargetBitrate(url), 8000000)
assert.equal(transcodeTargetBitrate('/x?maxStreamingBitrate=4000000&VideoBitrate=1'), 4000000)
assert.equal(transcodeTargetBitrate(null), 0)

const reasons = (maxStreamingBitrate, TranscodingUrl = url) => buildDirectPlayReasonItems({
  serverReasons: ['ContainerBitrateExceedsLimit'],
  mediaSource: { Container: 'mkv', Bitrate: 20000000, MediaStreams: [], TranscodingUrl },
  settings: {},
  maxStreamingBitrate,
})

// The app allows 120 Mbps, so the server's 8 Mbps cap is what stops it. No hint to raise the app's.
const server = reasons(120000000)[0]
assert.match(server.description, /set on the server \(8\.0 Mbps\)/)
assert.match(server.description, /20\.0 Mbps/)
assert.equal(server.hint, undefined)
assert.equal(reasons(120000000, '/x')[0].description, 'File bitrate exceeds the streaming limit.')
assert.equal(reasons(null)[0].hint, undefined)

// The app's own 10 Mbps limit is under the file, so raising it would help.
const app = reasons(10000000)[0]
assert.match(app.description, /configured streaming limit \(10\.0 Mbps\)/)
assert.ok(app.hint)

const session = (reasonList, extra = {}) => ({
  playMethod: 'Transcode',
  session: { mediaSource: { Bitrate: 20000000, MediaStreams: [{ Type: 'Video', Codec: 'h264' }, { Type: 'Audio', Codec: 'aac', Index: 1 }], TranscodingUrl: `/x?VideoBitrate=7808000&AudioBitrate=192000&VideoCodec=h264&AudioCodec=aac&TranscodeReasons=${reasonList}` } },
  transcodingInfo: { IsVideoDirect: false, IsAudioDirect: true },
  ...extra,
})
const noteOf = (info) => JSON.stringify(info)
assert.match(noteOf(buildPlaybackInfo(session('ContainerBitrateExceedsLimit'))), /to stay under the streaming limit/)
assert.match(noteOf(buildPlaybackInfo(session('ContainerBitrateExceedsLimit,VideoCodecNotSupported'))), /so this device can play it/)
assert.match(noteOf(buildPlaybackInfo(session('ContainerBitrateExceedsLimit', { transcodeForced: true }))), /so this device can play it/)

console.log('bitrateLimit ok')
