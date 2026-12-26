// Self-check for how playback.js names and releases a live stream, with the server APIs stubbed:
//   node --conditions=browser src/services/playback.check.mjs
// Jellyfin and Emby count viewers, so each open is released once: by the stop when the start named the
// stream, and by a close when it didn't.
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { fileURLToPath } from 'node:url'
import { dirname, join, sep } from 'node:path'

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
        state.request = body
        state.profile = body.DeviceProfile
        let source = state.source
        if (body.AllowAudioStreamCopy && body.EnableTranscoding === false) {
          state.copyRequest = body
          source = state.copySource || source
        } else if (body.EnableDirectPlay && body.EnableDirectStream === false && body.EnableTranscoding === false) {
          source = state.originalSource || source
        }
        return { PlaySessionId: 'p' + ++state.plays, MediaSources: [
          source || { Id: 'm', LiveStreamId: state.stream, SupportsDirectPlay: true, Container: 'ts', MediaStreams: state.streams || [] }] }
      },
      reportPlaybackStart: report('start'),
      reportPlaybackProgress: report('progress'),
      reportPlaybackStopped: report('stop'),
      closeLiveStream: async (id) => { log.push(['close', id]) },
      stopActiveEncodings: async (id) => { log.push(['stop-encoding', id]) },
      getOwnSessions: async () => {
        state.sessionReads++
        return [{TranscodingInfo: state.transcodingInfo}]
      },
    }
    export const createApiForServer = () => api
    export const getServerType = () => state.type
    export const getServerUrl = () => 'http://server'
    export const getApiKey = () => 'key'
    export const getDeviceId = () => 'device'
    export const getTokenParam = () => 'ApiKey'
    export const getAuthHeader = () => ''
    export const getAuthHeaderFor = () => ''`,
  'services/deviceProfile.js': `export const getDeviceProfile = async () => globalThis.__state.deviceProfile || ({})
    export const getDeviceCapabilities = async () => globalThis.__state.capabilities || ({})`,
  'services/video.js': `import { jellyfinPlayback } from '../platform/vidaa/playback.js'
    export const getJellyfinPlayback = () => globalThis.__state.vidaa ? jellyfinPlayback : undefined
    export const getPlayMethod = () => globalThis.__state.source?.SupportsDirectStream ? 'DirectStream' : 'DirectPlay'
    export const getMimeType = (container) => ({mkv: 'video/x-matroska', mp4: 'video/mp4'})[container] || 'video/mp2t'
    export const isAudioStreamPlayable = () => true
    export const isVideoAudioPlayable = () => true
    export const canRenderEmbeddedPgsInBand = () => false
    export const rendersSubtitleInHost = () => false`,
  'services/storage.js': `export const getFromStorage = async (key) => key === 'settings' ? globalThis.__state.settings : null`,
  'services/serverLogger.js': `export const serverLogger = { playback() {} }`,
  'services/systemVolume.js': `export const getVolumeState = async () => null
    export const lastVolumeState = () => null`,
  'services/shellBridge.js': `export const loadShellBridge = async () => null`,
  'services/linkBitrate.js': `export const linkBitrate = async () => null`,
  'services/secureFetch.js': `export const corsFreeFetch = async () => null`,
  'services/siloSession.js': `export const siloServerKey = (u) => u`,
  'services/siloPlayback.js': `export const siloEndedOnServer = () => new Error('ended')`,
  'platform.js': `export const isTizen = () => false`,
}
registerHooks({
  resolve(spec, ctx, next) {
    if (spec.startsWith('.') && !/\.(m?js|json)$/.test(spec)) spec += '.js'
    const url = spec.startsWith('.') ? new URL(spec, ctx.parentURL).href : ''
    if (url && STUBS[fileURLToPath(url).slice(src.length + 1).split(sep).join('/')]) return { url, shortCircuit: true }
    return next(spec, ctx)
  },
  load(url, ctx, next) {
    const rel = url.startsWith('file:') ? fileURLToPath(url).slice(src.length + 1).split(sep).join('/') : ''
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

// Text subtitles come from the server's .js conversion. An Emby-compatible server that sends the file as
// it is, or can't convert at all, still gets its cues read from the SRT.
state.type = 'emby'
state.streams = []
await movie()
const SRT = '1\n00:00:40,416 --> 00:00:41,584\n<i>Hello</i>\n'
const cue = [{ StartPositionTicks: 404160000, EndPositionTicks: 415840000, Text: 'Hello' }]
const realFetch = globalThis.fetch
const served = (routes) => {
  const asked = []
  globalThis.fetch = async (url) => {
    const name = new URL(url).pathname.split('/').pop()
    asked.push(name)
    const body = routes[name]
    const status = typeof body === 'number' ? body : body == null ? 404 : 200
    return { ok: status === 200, status, text: async () => body, json: async () => JSON.parse(body) }
  }
  return asked
}
const subs = () => playback.fetchSubtitleData({ index: 3, isTextBased: true })
let asked = served({ 'Stream.js': JSON.stringify({ TrackEvents: cue }) })
assert.deepEqual((await subs()).TrackEvents, cue)
assert.deepEqual(asked, ['Stream.js'])
asked = served({ 'Stream.js': SRT })
assert.deepEqual((await subs()).TrackEvents, cue)
assert.deepEqual(asked, ['Stream.js'])
asked = served({ 'Stream.srt': SRT })
assert.deepEqual((await subs()).TrackEvents, cue)
assert.deepEqual(asked, ['Stream.js', 'Stream.srt'])
asked = served({ 'Stream.js': JSON.stringify({ Error: 'no' }), 'Stream.srt': SRT })
assert.deepEqual((await subs()).TrackEvents, cue)
assert.deepEqual(asked, ['Stream.js', 'Stream.srt'])
// An empty cue list from .js tries the file, and is kept when the file has no cues either.
asked = served({ 'Stream.js': JSON.stringify({ TrackEvents: [] }), 'Stream.srt': SRT })
assert.deepEqual((await subs()).TrackEvents, cue)
assert.deepEqual(asked, ['Stream.js', 'Stream.srt'])
asked = served({ 'Stream.js': JSON.stringify({ TrackEvents: [] }), 'Stream.srt': '' })
assert.deepEqual((await subs()).TrackEvents, [])
assert.deepEqual(asked, ['Stream.js', 'Stream.srt'])
// Nothing to show is a failure, so the player can say so or draw the track from the file.
const error = console.error
console.error = () => {}
try {
  served({})
  assert.equal(await subs(), null)
  served({ 'Stream.srt': '<html>error</html>' })
  assert.equal(await subs(), null)
  // A server that failed to extract the track isn't asked to do it again.
  asked = served({ 'Stream.js': 500, 'Stream.srt': SRT })
  assert.equal(await subs(), null)
  assert.deepEqual(asked, ['Stream.js'])
  // A proxy's 502 or a 501 for the .js conversion still leaves the file itself.
  asked = served({ 'Stream.js': 502, 'Stream.srt': SRT })
  assert.deepEqual((await subs()).TrackEvents, cue)
  assert.deepEqual(asked, ['Stream.js', 'Stream.srt'])
} finally {
  console.error = error
  globalThis.fetch = realFetch
}

// The remux URL owns the audio index, and each server seek owns a fresh job.
playback.discardCurrentSession()
taken()
state.type = 'jellyfin'
state.vidaa = true
state.source = {
  Id: 'mkv', Container: 'mkv', SupportsDirectStream: true, DefaultAudioStreamIndex: 1,
  DirectStreamUrl: '/Videos/movie/stream?Container=mkv&AudioStreamIndex=2',
  MediaStreams: [
    {Type: 'Video', Index: 0, Codec: 'hevc', VideoRangeType: 'DOVIWithHDR10'},
    {Type: 'Audio', Index: 1, Codec: 'ac3'},
    {Type: 'Audio', Index: 2, Codec: 'aac'},
  ],
}
const mkv = await movie({audioStreamIndex: 1, startPositionTicks: 150000000})
assert.equal(mkv.serverSeek, true)
assert.equal(mkv.mimeType, 'video/x-matroska')
assert.match(mkv.url, /[?&]StartTimeTicks=150000000&PlaySessionId=/)
assert.equal(mkv.selectedAudioStreamIndex, 2)
assert.equal(playback.getCurrentSession().audioStreamIndex, 2)
state.sessionReads = 0
state.transcodingInfo = {IsAudioDirect: false, AudioCodec: 'aac'}
assert.equal(await playback.getTranscodingInfo(), state.transcodingInfo)
assert.equal(state.sessionReads, 1)
playback.openedPlaybackStream(mkv.playSessionId)
const slice = await playback.reanchorAt(420000000, mkv)
assert.notEqual(slice.playSessionId, mkv.playSessionId)
assert.match(slice.url, /[?&]StartTimeTicks=420000000/)
assert.equal(slice.selectedAudioStreamIndex, 2)
assert.deepEqual(taken(), [], 'the TV still has the first stream attached')
playback.openedPlaybackStream(slice.playSessionId)
assert.deepEqual(taken(), [['stop-encoding', mkv.playSessionId]])
assert.equal(await playback.reanchorAt(10000000, mkv), null, 'a stale seek cannot replace the playing stream')
const zero = await playback.reanchorAt(0, slice)
assert.doesNotMatch(zero.url, /StartTimeTicks/i)
await playback.reportStop(0)
assert.deepEqual(taken(), [['stop-encoding', slice.playSessionId], ['stop', null]])

state.vidaa = false
const webos = await movie({audioStreamIndex: 1, startPositionTicks: 150000000})
assert.equal(webos.serverSeek, false)
assert.equal(await playback.reanchorAt(10000000, mkv), null, 'a stale progressive seek cannot replace a different stream')
assert.doesNotMatch(webos.url, /StartTimeTicks|PlaySessionId/)
assert.equal(webos.selectedAudioStreamIndex, 1)
assert.equal(await playback.getTranscodingInfo(), null)
assert.equal(state.sessionReads, 1, 'ordinary direct streams do not ask for transcoding details')

// A static file can only deliver the TV's own default without audioTracks.
// An explicit selection must then be sent to the server for a remux.
state.vidaa = true
const remux = state.source
state.source = {...remux, SupportsDirectPlay: true, SupportsDirectStream: false, DefaultAudioStreamIndex: 2}
const staticFile = await movie({audioStreamIndex: 2})
assert.equal(staticFile.serverSelectsAudio, true)
assert.equal(staticFile.selectedAudioStreamIndex, 1)
assert.equal(await playback.getTranscodingInfo(), null)
assert.equal(state.sessionReads, 1, 'a static file needs no server audio report')
state.source = remux
const changed = await playback.changeAudioStream(2, 170000000)
assert.equal(state.request.EnableDirectPlay, false)
assert.equal(state.request.AudioStreamIndex, 2)
assert.equal(changed.selectedAudioStreamIndex, 2)
assert.match(changed.url, /StartTimeTicks=170000000/)
const playing = playback.getCurrentSession()
assert.equal(await playback.changeAudioStream(1, 200000000, false, () => true), null)
assert.equal(playback.getCurrentSession(), playing, 'an obsolete audio reply cannot replace the playing session')
playback.discardCurrentSession()
state.capabilities = {canSwitchAudio: true}
state.source = staticFile.mediaSource
const switchable = await movie({audioStreamIndex: 2})
assert.equal(switchable.serverSelectsAudio, false)
assert.equal(switchable.selectedAudioStreamIndex, 2)
delete state.capabilities
state.source = remux
assert.equal((await movie({serverType: 'emby'})).serverSeek, false)
assert.equal((await movie({item: {Type: 'Audio'}})).serverSelectsAudio, false)
const live = await movie({isLiveTV: true})
assert.equal(live.isLiveTV, true)
assert.equal(live.serverSeek, undefined)
playback.discardCurrentSession()

// Keep the Dolby Vision codec hints used by the rooted VIDAA build in #847.
state.vidaa = true
for (const [container, mimeType, range, codec] of [
  ['mp4', 'video/mp4', 'DOVI', 'dvhe.05'],
  ['mp4', 'video/mp4', 'DOVIWithHDR10', 'dvh1.08'],
  ['mkv', 'video/x-matroska', 'DOVIWithHDR10', 'dvh1.08'],
]) {
  state.source = {
    Id: 'dolby-vision', Container: container, SupportsDirectPlay: true,
    MediaStreams: [{Type: 'Video', Codec: 'hevc', VideoRangeType: range}],
  }
  const rooted = await movie()
  assert.equal(rooted.playMethod, playback.PlayMethod.DirectPlay)
  assert.equal(rooted.mimeType, `${mimeType}; codecs="${codec}"`)

  state.capabilities = {localPackage: true}
  assert.equal((await movie()).mimeType, mimeType)
  delete state.capabilities
}

// A saved VidaApp opt-in requests an MKV copy of the explicitly selected track.
playback.discardCurrentSession()
state.capabilities = {mkv: true, localPackage: true}
state.settings = {vidaaDts: true}
state.deviceProfile = {
  DirectPlayProfiles: [{Type: 'Video', Container: 'mkv', VideoCodec: 'hevc', AudioCodec: 'ac3,dts'}],
  TranscodingProfiles: [{Container: 'mp4', Protocol: 'hls'}],
}
state.source = {
  Id: 'mkv-dts', Container: 'mkv', SupportsDirectStream: true, DefaultAudioStreamIndex: 1,
  DirectStreamUrl: '/Videos/movie/main.m3u8?AudioStreamIndex=2',
  MediaStreams: [
    {Type: 'Video', Index: 0, Codec: 'hevc', DvProfile: 7},
    {Type: 'Audio', Index: 1, Codec: 'ac3'},
    {Type: 'Audio', Index: 2, Codec: 'dts'},
  ],
}
const copyUrl = '/Videos/movie/stream.mkv?VideoCodec=hevc&AudioCodec=dts&AudioStreamIndex=2'
state.copySource = {...state.source, TranscodingUrl: copyUrl}
const vidaaMovie = (options = {}) => playback.getPlaybackInfo('movie', {maxBitrate: 50000000, audioStreamIndex: 2, ...options})
const copied = await vidaaMovie()
assert.equal(state.copyRequest.AudioStreamIndex, 2)
assert.equal(copied.serverSeek, true)
assert.match(copied.url, /VideoCodec=copy&AudioCodec=copy&AudioStreamIndex=2/)
assert.equal(copied.selectedAudioStreamIndex, 2)

state.copySource.TranscodingUrl = copyUrl.replace('Index=2', 'Index=1')
const declined = await vidaaMovie()
assert.match(declined.url, /main\.m3u8/)
assert.equal(declined.selectedAudioStreamIndex, 2)

delete state.copyRequest
state.settings.downmixToStereo = true
assert.match((await vidaaMovie()).url, /main\.m3u8/)
assert.equal(state.copyRequest, undefined)
state.settings.downmixToStereo = false
state.settings.transcodeAudioCodecs = ['dts']
await vidaaMovie()
assert.equal(state.copyRequest, undefined)
delete state.settings.transcodeAudioCodecs
await vidaaMovie({enableDirectStream: false})
assert.equal(state.copyRequest, undefined)
state.capabilities.localPackage = false
assert.match((await vidaaMovie()).url, /main\.m3u8/)
assert.equal(state.copyRequest, undefined)

// An original Dolby Vision file that failed can retry once with the opted-in track remuxed.
playback.discardCurrentSession()
state.capabilities.localPackage = true
state.settings.vidaaDolbyVisionDirectPlay = true
state.source.DefaultAudioStreamIndex = 2
state.source.MediaStreams = [state.source.MediaStreams[0], state.source.MediaStreams[2], state.source.MediaStreams[1]]
state.source.MediaStreams.push({Type: 'Subtitle', Index: 3, Codec: 'srt'})
state.source.DefaultSubtitleStreamIndex = 3
state.originalSource = {...state.source, SupportsDirectPlay: true, DefaultSubtitleStreamIndex: -1}
state.copySource = {...state.source, TranscodingUrl: copyUrl}
assert.equal((await vidaaMovie({subtitleStreamIndex: -1})).defaultSubtitleStreamIndex, -1, 'explicitly disabled')
const original = await vidaaMovie()
assert.equal(original.originalMkv, true)
assert.equal(state.request.SubtitleStreamIndex, -1)
assert.equal(original.defaultSubtitleStreamIndex, 3, 'retain the server preference across the DV probe')
assert.equal(playback.getCurrentSession().mediaSource.DefaultSubtitleStreamIndex, 3)
const retried = await vidaaMovie({directRefused: true, startPositionTicks: 150000000})
assert.equal(retried.audioRemux, true)
assert.match(retried.url, /VideoCodec=copy&AudioCodec=copy/)
assert.match(retried.url, /StartTimeTicks=150000000/)
delete state.copyRequest
assert.match((await vidaaMovie({directRefused: true})).url, /main\.m3u8/)
assert.equal(state.copyRequest, undefined)

console.log('playback.check: ok')
