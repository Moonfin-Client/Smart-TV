// Self-check for how playback.js names and releases a live stream, with the server APIs stubbed:
//   node --conditions=browser src/services/playback.check.mjs
// Jellyfin and Emby count viewers, so each open is released once: by the stop when the start named the
// stream, and by a close when it didn't.
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const src = join(dirname(fileURLToPath(import.meta.url)), '..')
const STUBS = {
  'services/jellyfinApi.js': `const log = (globalThis.__log = [])
    const state = (globalThis.__state = { type: 'jellyfin', stream: 'a', plays: 0, failStop: false })
    const report = (kind) => async (data) => {
      log.push([kind, data.LiveStreamId ?? null])
      if (kind === 'stop' && state.failStop) throw new Error('offline')
    }
    export const api = {
      getPlaybackInfo: async (_id, body) => {
        state.profile = body.DeviceProfile
        return { PlaySessionId: 'p' + ++state.plays, MediaSources: [
          { Id: 'm', LiveStreamId: state.stream, SupportsDirectPlay: state.transcodingUrl ? false : true, SupportsTranscoding: !!state.transcodingUrl, TranscodingUrl: state.transcodingUrl || undefined, Container: 'ts', MediaStreams: state.streams || [] }] }
      },
      reportPlaybackStart: report('start'),
      reportPlaybackProgress: report('progress'),
      reportPlaybackStopped: report('stop'),
      closeLiveStream: async (id) => { log.push(['close', id]) },
    }
    export const createApiForServer = () => api
    export const getServerType = () => state.type
    export const getServerUrl = () => 'http://server'
    export const getApiKey = () => 'key'
    export const getDeviceId = () => 'device'
    export const getTokenParam = () => 'ApiKey'
    export const getAuthHeader = () => ''
    export const getAuthHeaderFor = () => ''`,
  'services/deviceProfile.js': `export const getDeviceProfile = async () => ({})
    export const getDeviceCapabilities = async () => ({})`,
  'services/video.js': `export const getPlayMethod = (ms) => ms?.TranscodingUrl ? 'Transcode' : 'DirectPlay'
    export const getMimeType = () => 'video/mp2t'
    export const isAudioStreamPlayable = () => true
    export const isVideoAudioPlayable = () => true
    export const canRenderEmbeddedPgsInBand = () => false
    export const rendersSubtitleInHost = () => false`,
  'services/storage.js': `export const getFromStorage = async () => null`,
  'services/serverLogger.js': `export const serverLogger = { playback() {} }`,
  'services/systemVolume.js': `export const getVolumeState = async () => null
    export const lastVolumeState = () => null`,
  'services/shellBridge.js': `export const loadShellBridge = async () => null`,
  'services/linkBitrate.js': `export const linkBitrate = async () => null`,
  'services/secureFetch.js': `export const corsFreeFetch = async () => null`,
  'services/siloSession.js': `export const siloServerKey = (u) => u`,
  'services/siloPlayback.js': `export const siloEndedOnServer = () => new Error('ended')`,
  'platform.js': `export const isTizen = () => false
    export const isWebOS = () => !!globalThis.__webos`,
}
registerHooks({
  resolve(spec, ctx, next) {
    if (spec.startsWith('.') && !/\.(m?js|json)$/.test(spec)) spec += '.js'
    const url = spec.startsWith('.') ? new URL(spec, ctx.parentURL).href : ''
    if (url && STUBS[fileURLToPath(url).slice(src.length + 1)]) return { url, shortCircuit: true }
    return next(spec, ctx)
  },
  load(url, ctx, next) {
    const rel = url.startsWith('file:') ? fileURLToPath(url).slice(src.length + 1) : ''
    if (STUBS[rel]) return { format: 'module', shortCircuit: true, source: STUBS[rel] }
    return next(url, ctx)
  },
})

const beacons = []
Object.defineProperty(globalThis, 'navigator', {
  value: { sendBeacon: (url, body) => (beacons.push(body), true) },
  configurable: true,
})
const playback = await import('./playback.js')
const { __log: log, __state: state } = globalThis

const open = (stream = 'a', creds = {}) => {
  state.stream = stream
  return playback.getPlaybackInfo('channel', { isLiveTV: true, maxBitrate: 1000000, ...creds })
}
const taken = () => log.splice(0)

// Every report names the stream, and the stop is what releases it.
await open()
await playback.reportStart(0)
await playback.reportProgress(1)
await playback.reportStop(1)
assert.deepEqual(taken(), [['start', 'a'], ['progress', 'a'], ['stop', 'a']])

// A stream no start named is closed instead.
await open()
await playback.reportStop(0)
assert.deepEqual(taken(), [['stop', null], ['close', 'a']])

// The same channel opened again gives the old open back, and the new stop names the stream even when its
// own start never went out.
await open()
await playback.reportStart(0)
await open()
await playback.reportStop(0)
assert.deepEqual(taken(), [['start', 'a'], ['close', 'a'], ['stop', 'a']])

// Another stream has to be named by its own start.
await open()
await playback.reportStart(0)
await open('b')
await playback.reportStop(0)
assert.deepEqual(taken(), [['start', 'a'], ['close', 'a'], ['stop', null], ['close', 'b']])

// A beacon has already released the stream, so nothing after it names or closes it again.
await open()
await playback.reportStart(0)
assert.equal(playback.reportStopBeacon(5), true)
assert.equal(JSON.parse(await beacons[0].text()).LiveStreamId, 'a')
await playback.reportStart(0)
await playback.reportProgress(6)
await playback.reportStop(7)
assert.deepEqual(taken(), [['start', 'a'], ['start', null], ['progress', null], ['stop', null]])

// A stop that failed may still have reached the server, so there's no close after it.
await open()
await playback.reportStart(0)
state.failStop = true
const warn = console.warn
console.warn = () => {}
await playback.reportStop(1)
console.warn = warn
state.failStop = false
assert.deepEqual(taken(), [['start', 'a'], ['stop', 'a']])

// Emby is told the stream the same way.
state.type = 'emby'
await open()
await playback.reportStart(0)
await playback.reportProgress(1)
await playback.reportStop(1)
assert.deepEqual(taken(), [['start', 'a'], ['progress', 'a'], ['stop', 'a']])

// A channel's own server decides, whichever one is signed in.
state.type = 'plex'
const item = { Id: 'channel', Type: 'TvChannel', _serverUrl: 'http://other', _serverAccessToken: 't', _serverUserId: 'u', _serverType: 'jellyfin' }
await open('a', { item })
await playback.reportStart(0)
await playback.reportStop(1)
assert.deepEqual(taken(), [['start', 'a'], ['stop', 'a']])

// A fallback from AV1 the TV refused leaves out the AV1 only profile, so the server encodes the video
// instead of copying the AV1 into it again. Any other codec keeps it.
state.type = 'jellyfin'
const profile = { TranscodingProfiles: [{ Container: 'ts', VideoCodec: 'hevc,h264' }, { Container: 'mp4', VideoCodec: 'av1' }] }
const movie = (o) => playback.getPlaybackInfo('movie', { deviceProfile: profile, ...o })
const offered = () => state.profile.TranscodingProfiles.map((p) => p.VideoCodec)
state.streams = [{ Type: 'Video', Codec: 'av1' }]
await movie()
assert.deepEqual(offered(), ['hevc,h264', 'av1'])
await movie({ directRefused: true })
assert.deepEqual(offered(), ['hevc,h264'])
state.streams = [{ Type: 'Video', Codec: 'hevc' }]
await movie()
await movie({ directRefused: true })
assert.deepEqual(offered(), ['hevc,h264', 'av1'])

// A combined fMP4 HLS profile (webOS 5+) also drops av1 on directRefused while keeping hevc,h264 and audio entries.
const combined = { TranscodingProfiles: [{ Container: 'mp4', VideoCodec: 'hevc,h264,av1' }, { Container: 'mp3', Type: 'Audio' }] }
state.streams = [{ Type: 'Video', Codec: 'av1' }]
await playback.getPlaybackInfo('movie', { deviceProfile: combined })
assert.deepEqual(offered(), ['hevc,h264,av1', undefined])
await playback.getPlaybackInfo('movie', { deviceProfile: combined, directRefused: true })
assert.deepEqual(offered(), ['hevc,h264', undefined])

// On webOS + Jellyfin, an AV1 audio-only remux opens /main.m3u8 directly so Starfish doesn't skip
// CODECS="av01.*" in master.m3u8 and fall back to Jellyfin's avc1 transcode variant.
globalThis.__webos = true
state.type = 'jellyfin'
state.streams = [{ Type: 'Video', Codec: 'av1' }]
state.transcodingUrl = '/videos/1/master.m3u8?VideoCodec=hevc,h264,av1&AudioCodec=aac,ac3&TranscodeReasons=AudioCodecNotSupported'
let res = await playback.getPlaybackInfo('movie', { deviceProfile: combined })
assert.ok(res.url.includes('/videos/1/main.m3u8?'), `expected /main.m3u8, got ${res.url}`)

// Bitrate-limited AV1, non-AV1, and Emby all keep /master.m3u8.
state.transcodingUrl = '/videos/1/master.m3u8?VideoCodec=hevc,h264,av1&AudioCodec=aac&TranscodeReasons=AudioCodecNotSupported,ContainerBitrateExceedsLimit'
res = await playback.getPlaybackInfo('movie', { deviceProfile: combined })
assert.ok(res.url.includes('/videos/1/master.m3u8?'), 'bitrate-limited AV1 keeps master.m3u8')

state.streams = [{ Type: 'Video', Codec: 'hevc' }]
state.transcodingUrl = '/videos/1/master.m3u8?VideoCodec=hevc,h264,av1&AudioCodec=aac&TranscodeReasons=AudioCodecNotSupported'
res = await playback.getPlaybackInfo('movie', { deviceProfile: combined })
assert.ok(res.url.includes('/videos/1/master.m3u8?'), 'HEVC keeps master.m3u8')

state.type = 'emby'
state.streams = [{ Type: 'Video', Codec: 'av1' }]
res = await playback.getPlaybackInfo('movie', { deviceProfile: combined })
assert.ok(res.url.includes('/videos/1/master.m3u8?'), 'Emby keeps master.m3u8')
state.transcodingUrl = null
delete globalThis.__webos

console.log('playback.check: ok')
