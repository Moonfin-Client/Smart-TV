import assert from 'node:assert/strict'
import {deliveredAudioIndex, directDvProfile, isProgressiveMkv, mkvAt, newMkvSessionId, originalAudioRequest, originalAudioSource} from './mkv.js'

const source = {
  Id: 'source', Container: 'mkv', Bitrate: 27000000,
  MediaStreams: [
    {Type: 'Video', Codec: 'hevc', DvProfile: 5},
    {Type: 'Audio', Index: 1, Codec: 'ac3', Channels: 6, IsDefault: true},
    {Type: 'Audio', Index: 2, Codec: 'aac', Channels: 2},
    {Type: 'Subtitle', Index: 3, Codec: 'dvdsub'},
  ],
}
const profile = {
  DirectPlayProfiles: [{Type: 'Video', Container: 'mkv', VideoCodec: 'hevc', AudioCodec: 'ac3,aac'}],
  TranscodingProfiles: [{Container: 'mp4', Protocol: 'hls'}],
  CodecProfiles: [{Codec: 'hevc', Conditions: [{Property: 'VideoRangeType', Value: 'SDR|HDR10'}]}],
}
const offer = {source, caps: {mkv: true}, settings: {vidaaDolbyVisionDirectPlay: true}, playable: () => true, profile}
const original = directDvProfile(offer)
assert.equal(original.CodecProfiles[0].Conditions[0].Value, 'SDR|HDR10|DOVI|DOVIWithEL|DOVIWithELHDR10Plus')
assert.equal(original.TranscodingProfiles, profile.TranscodingProfiles)
assert.equal(profile.CodecProfiles[0].Conditions[0].Value, 'SDR|HDR10')
for (const options of [{settings: {}}, {audioIndex: 2}, {subtitleIndex: 3}, {maxBitrate: 10000000}, {playable: () => false}]) {
  assert.equal(directDvProfile({...offer, ...options}), null)
}

const mkvAudio = {
  ...offer,
  caps: {mkv: true, localPackage: true},
  source: {...source, MediaStreams: source.MediaStreams.map((stream) => stream.Index === 2 ? {...stream, Codec: 'truehd'} : stream)},
  profile: {...profile, DirectPlayProfiles: [{...profile.DirectPlayProfiles[0], AudioCodec: 'ac3,truehd'}]},
  audioIndex: 2,
}
const copy = originalAudioRequest(mkvAudio, {vidaaTruehd: true})
assert.equal(copy.AudioStreamIndex, 2)
assert.equal(copy.EnableTranscoding, false)
assert.equal(copy.DeviceProfile.TranscodingProfiles[0].Container, 'mkv')
assert.equal(originalAudioRequest(mkvAudio, {vidaaDts: true}), null)
assert.equal(originalAudioRequest({...mkvAudio, caps: {mkv: true}}, {vidaaTruehd: true}), null)
assert.equal(originalAudioRequest({...mkvAudio, subtitleIndex: 3}, {vidaaTruehd: true}), null)
const offeredCopy = '/Videos/id/stream.mkv?AudioStreamIndex=2&VideoCodec=hevc&AudioCodec=truehd&api_key=a%2Bb'
const response = (url) => ({MediaSources: [{Id: source.Id, TranscodingUrl: url}]})
assert.match(originalAudioSource(response(offeredCopy), copy).DirectStreamUrl, /VideoCodec=copy&AudioCodec=copy&api_key=a%2Bb$/)
assert.equal(originalAudioSource(response(offeredCopy.replace('Index=2', 'Index=1')), copy), null)
assert.equal(originalAudioSource(response(offeredCopy + '&AllowAudioStreamCopy=false'), copy), null)

const url = 'https://tv.test/base/Videos/id/stream?AudioStreamIndex=2&api_key=a%2Bb%2F%3D&Container=mkv'
assert.equal(isProgressiveMkv(url, source), true)
assert.equal(isProgressiveMkv(url + '&Static=true', source), false)
assert.equal(isProgressiveMkv(url + '&TranscodingProtocol=HLS', source), false)
assert.equal(isProgressiveMkv(url.replace('Container=mkv', 'Container=mp4'), source), false)
assert.equal(isProgressiveMkv(url.replace('&Container=mkv', ''), {...source, TranscodingSubProtocol: 'http'}), true)
assert.equal(isProgressiveMkv(url.replace('/Videos/', '/Audio/'), source), false)
assert.equal(deliveredAudioIndex(url, [{index: 1}, {index: 2}]), 2)
assert.equal(deliveredAudioIndex(url, [{index: 1}]), null)
const sliced = mkvAt(url + '&starttimeticks=1&PlaySessionId=first#t=5', 133000000, 'next')
assert.equal(sliced, url.replace('?', '?StartTimeTicks=133000000&PlaySessionId=next&'))
assert.equal(mkvAt(sliced, 0, 'start'), url.replace('?', '?PlaySessionId=start&'))
assert.match(newMkvSessionId(), /^[0-9a-f]{32}$/)
console.log('vidaa progressive MKV ok')
