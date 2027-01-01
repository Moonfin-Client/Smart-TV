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
    const state = (globalThis.__state = { type: 'jellyfin', stream: 'a', plays: 0, failStop: false, toShell: [] })
    const report = (kind) => async (data) => {
      log.push([kind, data.LiveStreamId ?? null])
      if (kind === 'stop' && state.failStop) throw new Error('offline')
    }
    export const api = {
      getPlaybackInfo: async (_id, body) => {
        state.profile = body.DeviceProfile
        state.direct = body.EnableDirectPlay
        state.failed = body.PlaybackFailed === true
        state.copyAllowed = body.AllowVideoStreamCopy
        if (state.gate) {
          const gate = state.gate
          state.gate = null
          await gate
        }
        return { PlaySessionId: 'p' + ++state.plays, MediaSources: [
          { Id: 'm', LiveStreamId: state.stream, SupportsDirectPlay: true, Container: 'ts',
            ...(typeof state.videoDirect === 'boolean' ? { IsVideoDirect: state.videoDirect } : {}),
            ...(state.transcodingUrl ? { TranscodingUrl: state.transcodingUrl } : {}),
            MediaStreams: state.streams || [] }] }
      },
      reportPlaybackStart: report('start'),
      reportPlaybackProgress: report('progress'),
      reportPlaybackStopped: report('stop'),
      closeLiveStream: async (id) => { log.push(['close', id]) },
      stopActiveEncodings: async () => {},
    }
    export const createApiForServer = () => api
    export const getServerType = () => state.type
    export const getServerUrl = () => 'http://server'
    export const getApiKey = () => 'key'
    export const getDeviceId = () => 'device'
    export const getTokenParam = () => 'ApiKey'
    export const getAuthHeader = () => ''
    export const getAuthHeaderFor = () => ''`,
  'services/deviceProfile.js': `export const getDeviceProfile = async () => globalThis.__state.tvProfile || {}
    export const getDeviceCapabilities = async () => ({})`,
  'services/video.js': `export const getPlayMethod = () => globalThis.__state.playMethod || 'DirectPlay'
    export const getMimeType = () => 'video/mp2t'
    export const isAudioStreamPlayable = () => true
    export const isVideoAudioPlayable = () => true
    export const canRenderEmbeddedPgsInBand = () => false
    export const rendersSubtitleInHost = () => globalThis.__state.drawsInHost === true`,
  'services/storage.js': `export const getFromStorage = async () => globalThis.__state.settings || null`,
  'services/serverLogger.js': `export const serverLogger = { playback() {} }`,
  'services/systemVolume.js': `export const getVolumeState = async () => null
    export const lastVolumeState = () => null`,
  'services/shellBridge.js': `export const loadShellBridge = async () => ({ postToShell: (type, payload) => globalThis.__state.toShell.push([type, payload]) })`,
  'services/linkBitrate.js': `export const linkBitrate = async () => null`,
  'services/secureFetch.js': `export const corsFreeFetch = async () => null`,
  'services/siloSession.js': `export const siloServerKey = (u) => u`,
  'services/siloPlayback.js': `export const siloEndedOnServer = () => new Error('ended')`,
  'platform.js': `export const isTizen = () => globalThis.__state.tizen === true
    export const isVega = () => globalThis.__state.vega === true`,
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

// Fire TV's shell sends that stop, and only once.
await open()
await playback.reportStart(0)
state.vega = true
state.toShell.length = 0
playback.reportBackgroundStop(9)
await playback.reportStop(10)
state.vega = false
const [[, handed], ...more] = state.toShell.filter(([type]) => type === 'PLAYBACK_STOP')
assert.match(handed.stopUrl, /\/Sessions\/Playing\/Stopped\?/)
assert.equal(JSON.parse(handed.body).PositionTicks, 9)
assert.deepEqual(more, [])
assert.equal(beacons.length, 1)
assert.deepEqual(taken(), [['start', 'a']])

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
// instead of copying the AV1 into it again, and keeps it out for the rest of the item when the
// failed stream was that copied AV1 remux. Any other codec keeps it.
state.type = 'jellyfin'
const profile = { TranscodingProfiles: [{ Container: 'ts', VideoCodec: 'hevc,h264' }, { Container: 'mp4', VideoCodec: 'av1' }] }
const movie = (o) => playback.getPlaybackInfo('movie', { deviceProfile: profile, ...o })
const offered = () => state.profile.TranscodingProfiles.map((p) => p.VideoCodec)
state.playMethod = 'Transcode'
state.videoDirect = true
state.transcodingUrl = 'http://server/Videos/m/master.m3u8?VideoCodec=av1'
state.streams = [{ Type: 'Video', Codec: 'av1' }]
await movie()
assert.deepEqual(offered(), ['hevc,h264', 'av1'])
await movie({ directRefused: true })
assert.deepEqual(offered(), ['hevc,h264'])
await movie()
assert.deepEqual(offered(), ['hevc,h264'], 'stays out while the refused AV1 remux plays')
// The refusal stays on the item when Silo moves it to an H.264 source.
state.videoDirect = false
state.streams = [{ Type: 'Video', Codec: 'h264' }]
await movie()
await movie()
assert.deepEqual(offered(), ['hevc,h264'], 'stays out after the source switches to H.264')
await playback.reportStop(1)
// A concurrent request that read the session before the refusal was recorded doesn't clear it.
state.videoDirect = true
state.streams = [{ Type: 'Video', Codec: 'av1' }]
await movie()
let release
state.gate = new Promise((resolve) => (release = resolve))
const pending = movie()
await movie({ directRefused: true })
release()
await pending
await movie()
assert.deepEqual(offered(), ['hevc,h264'], 'a stale concurrent reply keeps the refusal')
// A direct route refused for another reason only sits the AV1 profile out of that fallback request.
await playback.reportStop(1)
state.videoDirect = false
await movie()
await movie({ directRefused: true })
assert.deepEqual(offered(), ['hevc,h264'])
await movie()
assert.deepEqual(offered(), ['hevc,h264', 'av1'])
await playback.reportStop(1)
state.playMethod = null
state.videoDirect = null
state.transcodingUrl = null
state.streams = [{ Type: 'Video', Codec: 'hevc' }]
await movie()
await movie({ directRefused: true })
assert.deepEqual(offered(), ['hevc,h264', 'av1'])

// A fallback after a video-copy failure turns stream copy off for the rest of the item,
// and an ordinary request leaves it on.
state.type = 'jellyfin'
state.streams = [{ Type: 'Video', Codec: 'hevc' }]
await playback.getPlaybackInfo('copy', { deviceProfile: profile, allowVideoStreamCopy: false })
assert.equal(state.copyAllowed, false)
await playback.getPlaybackInfo('copy', { deviceProfile: profile })
assert.equal(state.copyAllowed, false, 'keeps video copy off for the item')
await playback.reportStop(1)
await playback.getPlaybackInfo('copy', { deviceProfile: profile })
assert.equal(state.copyAllowed, undefined)

// A request whose caller says it is no longer current doesn't replace the playing session.
await playback.reportStop(1)
await playback.getPlaybackInfo('stale-check', { deviceProfile: profile })
const current = playback.getCurrentSession()
const staleInfo = await playback.getPlaybackInfo('stale-check', { deviceProfile: profile, isCurrent: () => false })
assert.equal(playback.getCurrentSession(), current)
assert.ok(staleInfo && staleInfo.url)
await playback.reportStop(1)
// A stale live request gives back the stream the server opened for it.
state.stream = 'stale-live'
taken()
await playback.getPlaybackInfo('channel', { isLiveTV: true, maxBitrate: 1000000, isCurrent: () => false })
assert.ok(taken().some(([kind, id]) => kind === 'close' && id === 'stale-live'))

// A PGS track with a file of its own. Emby's address for it answers with an empty file, so it's asked for as .sup.
// Silo burns one in only when it isn't drawn here.
const pgsTrack = async (type) => {
  state.type = type
  state.streams = [{ Type: 'Subtitle', Codec: 'PGSSUB', Index: 3, DeliveryMethod: 'External', DeliveryUrl: '/Videos/m/Subtitles/3/0/Stream.pgssub?k=1' }]
  const { subtitleStreams: [track] } = await movie()
  return [track.deliveryUrl.split('/').pop(), track.isBurnIn]
}
assert.deepEqual(await pgsTrack('emby'), ['Stream.sup?k=1', false])
assert.deepEqual(await pgsTrack('jellyfin'), ['Stream.pgssub?k=1', false])
assert.deepEqual(await pgsTrack('silo'), ['Stream.pgssub?k=1', false])
state.settings = { enablePgsRendering: false }
assert.deepEqual(await pgsTrack('silo'), ['Stream.pgssub?k=1', true])
state.settings = null

// Plex can't hand out a DVD track, which it calls vobsub. A player that draws it from the file keeps the direct play,
// and everywhere else, Tizen included, Plex burns it in.
state.type = 'plex'
state.streams = [{ Type: 'Subtitle', Codec: 'vobsub', Index: 3 }]
const dvdTrack = async (tv) => {
  Object.assign(state, tv)
  const { subtitleStreams: [track] } = await playback.getPlaybackInfo('dvd', { mediaSource: { Id: 'm', MediaStreams: state.streams }, subtitleStreamIndex: 3 })
  Object.assign(state, { tizen: false, drawsInHost: false })
  return [state.direct, track.isBurnIn]
}
assert.deepEqual(await dvdTrack({ drawsInHost: true }), [true, false])
assert.deepEqual(await dvdTrack({ tizen: true }), [false, true])
assert.deepEqual(await dvdTrack({}), [false, true])

// A track the player couldn't decode is converted for as long as the item plays, and the other tracks are left as they are.
state.tvProfile = { TranscodingProfiles: [{ Type: 'Video', Context: 'Streaming', AudioCodec: 'aac,wmapro' }] }
for (const type of ['jellyfin', 'emby', 'plex', 'silo']) {
  state.type = type
  state.streams = [{ Type: 'Video', Codec: 'h264' }, { Type: 'Audio', Codec: 'wmapro', Index: 1 }, { Type: 'Audio', Codec: 'aac', Index: 2 }]
  const asked = async (ask) => {
    await ask
    return [state.direct !== false, state.profile.TranscodingProfiles[0].AudioCodec]
  }
  const again = (audioStreamIndex) => asked(playback.getPlaybackInfo('film', { audioStreamIndex }))
  // Silo hears about the original file another way.
  const direct = type === 'silo'
  assert.deepEqual(await again(1), [true, 'aac,wmapro'])
  assert.deepEqual(await asked(playback.changeAudioStream(1, 0, true, 'wmapro')), [direct, 'aac'])
  assert.equal(state.failed, direct)
  assert.deepEqual(await again(1), [direct, 'aac'])
  assert.equal(state.failed, false)
  assert.deepEqual(await again(2), [true, 'aac,wmapro'])
  assert.deepEqual(await again(1), [direct, 'aac'])
  await playback.reportStop(0)
  assert.deepEqual(await again(1), [true, 'aac,wmapro'])
}
state.tvProfile = null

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

console.log('playback.check: ok')
