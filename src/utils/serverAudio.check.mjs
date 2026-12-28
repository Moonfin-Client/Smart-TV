// Distinguish the track Jellyfin delivered from the one requested in the player.
// node src/utils/serverAudio.check.mjs
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

registerHooks({
  resolve(spec, ctx, next) {
    if (spec === '../platform') return { url: 'data:text/javascript,export const isVega = () => false; export const isXbox = () => false', shortCircuit: true }
    if (spec.startsWith('.') && !/\.m?js$/.test(spec)) spec += '.js'
    return next(spec, ctx)
  },
})
const { buildPlaybackInfo } = await import('./playbackInfo.js')
const rows = (requested, transcodingInfo, serverAudio = true) => {
  const mediaSource = {
    DirectStreamUrl: '/videos/1/stream.mkv?AudioCodec=' + requested,
    MediaStreams: [
      { Type: 'Video', Codec: 'hevc', Index: 0 },
      { Type: 'Audio', Codec: 'aac', Index: 1, Channels: 2 },
      { Type: 'Audio', Codec: 'truehd', Index: 2, Channels: 8 },
    ],
  }
  const session = { playMethod: 'DirectStream', audioStreamIndex: 2, mediaSource, serverAudio }
  const sections = buildPlaybackInfo({ session, selectedAudioIndex: 1, transcodingInfo })
  const audio = sections.find((section) => section.id === 'audio')
  return Object.fromEntries(audio.rows.map((row) => [row.label, row.value]))
}

assert.equal(rows('copy')['Server audio'], 'Original track')
assert.match(rows('copy').Format, /TrueHD/i)
assert.equal(rows('aac,ac3')['Server audio'], 'Unknown')
assert.equal(rows('copy', { IsAudioDirect: false, AudioCodec: 'aac' })['Server audio'], 'Converted track')
assert.equal(rows('aac,ac3', { IsAudioDirect: true })['Server audio'], 'Original track')
assert.equal(rows('copy', null, false)['Server audio'], undefined)
assert.match(rows('copy', null, false).Format, /AAC/i)
