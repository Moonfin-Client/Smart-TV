// Self-check of HDR output detection across direct play, audio-only remuxes and video transcodes:
//   node src/utils/videoRange.check.mjs
import assert from 'node:assert/strict'
import { isHdrOutput, isVideoCopiedTranscode } from './videoRange.js'

const dvStream = {
	Type: 'Video',
	Codec: 'hevc',
	VideoRange: 'HDR',
	VideoRangeType: 'DOVIWithHDR10Plus',
	Width: 3840,
	Height: 1600,
	BitRate: 14019133
}

const sdrStream = {
	Type: 'Video',
	Codec: 'hevc',
	VideoRange: 'SDR',
	VideoRangeType: 'SDR',
	Width: 1920,
	Height: 1080,
	BitRate: 8000000
}

const source = (videoStream, extra = {}) => ({MediaStreams: [videoStream], ...extra})

// Direct play and DirectStream preserve HDR on HDR sources and stay SDR on SDR sources.
assert.equal(isHdrOutput(source(dvStream), false), true, 'direct play HDR stays HDR')
assert.equal(isHdrOutput(source(sdrStream), false), false, 'direct play SDR stays SDR')

// Jellyfin/Emby audio-only remux: PlayMethod is Transcode, but video is copied untouched.
const audioRemux = source(dvStream, {
	TranscodingUrl: '/videos/1/master.m3u8?VideoCodec=hevc,h264&AudioCodec=aac&VideoBitrate=139744000&AudioBitrate=256000&TranscodeReasons=AudioCodecNotSupported'
})
assert.equal(isVideoCopiedTranscode(audioRemux), true)
assert.equal(isHdrOutput(audioRemux, true), true, 'audio-only remux on HDR source keeps HDR')
assert.equal(isHdrOutput(source(sdrStream, {TranscodingUrl: audioRemux.TranscodingUrl}), true), false, 'audio-only remux on SDR source stays SDR')

// Explicit copy codec, codec alias (dvhe -> hevc), and SubtitleMethod=Encode without a track index still copy video.
assert.equal(isHdrOutput(source(dvStream, {TranscodingUrl: '/videos/1/master.m3u8?VideoCodec=copy&AudioCodec=aac'}), true), true)
assert.equal(isHdrOutput(source({...dvStream, Codec: 'dvhe'}, {TranscodingUrl: '/videos/1/master.m3u8?VideoCodec=hevc,h264&AudioCodec=aac'}), true), true)
assert.equal(isHdrOutput(source(dvStream, {TranscodingUrl: '/videos/1/master.m3u8?VideoCodec=hevc,h264&SubtitleMethod=Encode&TranscodeReasons=AudioCodecNotSupported'}), true), true)

// Real video transcodes drop HDR metadata and resolve to SDR.
assert.equal(isHdrOutput(source(dvStream, {TranscodingUrl: '/videos/1/master.m3u8?VideoCodec=h264&AudioCodec=aac'}), true), false, 'codec change drops HDR')
assert.equal(isHdrOutput(source(dvStream, {TranscodingUrl: '/videos/1/master.m3u8?VideoCodec=hevc,h264&TranscodeReasons=VideoRangeTypeNotSupported'}), true), false, 'HDR range transcode drops HDR')
assert.equal(isHdrOutput(source(dvStream, {TranscodingUrl: '/videos/1/master.m3u8?VideoCodec=hevc,h264&VideoBitrate=3616000&TranscodeReasons=ContainerBitrateExceedsLimit'}), true), false, 'bitrate limit transcode drops HDR')
assert.equal(isHdrOutput(source(dvStream, {TranscodingUrl: '/videos/1/master.m3u8?VideoCodec=hevc,h264&AudioCodec=aac&VideoBitrate=15000000&TranscodeReasons=ContainerBitrateExceedsLimit'}), true), true, 'a container bitrate limit met by converting only the audio keeps HDR')
assert.equal(isHdrOutput(source(dvStream, {TranscodingUrl: '/videos/1/master.m3u8?VideoCodec=hevc,h264&TranscodeReasons=SubtitleCodecNotSupported'}), true), false, 'subtitle burn reason drops HDR')
assert.equal(isHdrOutput(source(dvStream, {TranscodingUrl: '/videos/1/master.m3u8?VideoCodec=hevc,h264&SubtitleMethod=Encode&SubtitleStreamIndex=3'}), true), false, 'subtitle burn params drop HDR')
assert.equal(isHdrOutput(source(dvStream, {TranscodingUrl: '/videos/1/master.m3u8?VideoCodec=hevc,h264&VideoBitrate=4000000'}), true), false, 'video bitrate cap drops HDR')
assert.equal(isHdrOutput(source(dvStream, {TranscodingUrl: '/videos/1/master.m3u8?VideoCodec=hevc,h264&MaxWidth=1920'}), true), false, 'downscale drops HDR')
assert.equal(isHdrOutput(source(dvStream, {TranscodingUrl: '/videos/1/master.m3u8?VideoCodec=hevc,h264&AllowVideoStreamCopy=false'}), true), false, 'disallowed video copy drops HDR')
assert.equal(isHdrOutput(source(dvStream, {TranscodingUrl: '/api/v2/stream/session?st=1'}), true), false, 'Silo transcode url without VideoCodec drops HDR')
assert.equal(isHdrOutput(source(dvStream), true), false, 'transcode without url drops HDR')

// Plex per-stream video decision on IsVideoDirect.
assert.equal(isHdrOutput(source(dvStream, {IsVideoDirect: true, TranscodingUrl: '/video/:/transcode/universal/start.m3u8?directStream=1'}), true), true, 'Plex copied video keeps HDR')
assert.equal(isHdrOutput(source(dvStream, {IsVideoDirect: false, TranscodingUrl: '/video/:/transcode/universal/start.m3u8?directStream=1'}), true), false, 'Plex transcoded video drops HDR')

console.log('videoRange ok')
