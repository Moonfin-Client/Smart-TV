// Fire TV with the Prismatic Engine on and off: what the server is told, what plays as it is,
// and what the shell hears about a stream.
//   node --conditions=browser src/platform/vega/engine.check.mjs
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { dirname, join } from 'node:path'

const platform = join(dirname(fileURLToPath(import.meta.url)), '..')
registerHooks({
  resolve(spec, ctx, next) {
    if (spec === '@moonfin/platform-webos/video') return { url: 'stub:webos', shortCircuit: true }
    if (spec.startsWith('@moonfin/platform-')) spec = pathToFileURL(join(platform, spec.slice('@moonfin/platform-'.length))).href
    if (spec.startsWith('@moonfin/app/src/')) spec = pathToFileURL(join(platform, '..', spec.slice('@moonfin/app/src/'.length))).href
    if (/^(\.|file:)/.test(spec) && !/\.(m?js|json)$/.test(spec)) spec += '.js'
    return next(spec, ctx)
  },
  load(url, ctx, next) {
    if (url.endsWith('.json')) return next(url, { ...ctx, importAttributes: { type: 'json' } })
    if (url !== 'stub:webos') return next(url, ctx)
    const names = ['getSharedVideoElement', 'cleanupVideoElement', 'waitForDecoderRelease', 'getMimeType', 'canRenderEmbeddedPgsInBand', 'setupVisibilityHandler']
    return { format: 'module', shortCircuit: true, source: names.map((name) => `export const ${name} = () => ({})`).join('\n') }
  },
})

const sent = []
const element = () => Object.assign(new EventTarget(), {
  style: {},
  setAttribute() {},
  isConnected: false,
  remove() { this.isConnected = false },
  getBoundingClientRect() {
    const [left, top, width, height] = ['left', 'top', 'width', 'height'].map((side, i) => parseFloat(this.style[side]) * (/%$/.test(this.style[side]) ? [19.2, 10.8][i % 2] : 1))
    return { left, top, right: left + width, bottom: top + height }
  },
  // The WebView turns AV1 down, which the stick's decoder plays.
  canPlayType: (type) => (/hvc1|hev1|vp09|mpegurl/.test(type) ? 'probably' : ''),
})
const shell = { postMessage: (text) => sent.push(JSON.parse(text)) }
globalThis.window = Object.assign(new EventTarget(), {
  ReactNativeWebView: shell, screen: { width: 1920 }, innerWidth: 1920, innerHeight: 1080, requestAnimationFrame: () => 0,
  HTMLVideoElement: { prototype: { setAttribute() {}, removeAttribute() {} } },
})
globalThis.document = Object.assign(new EventTarget(), { createElement: element, body: { insertBefore: (node) => (node.isConnected = true) } })
Object.defineProperty(globalThis, 'navigator', { value: { userAgent: 'Mozilla/5.0 (Linux; AFTCR001)' }, configurable: true })

const { clearCapabilitiesCache, getDeviceCapabilities, getJellyfinDeviceProfile } = await import('./deviceProfile.js')
const video = await import('./video.js')
const build = async (nativePlayer) => {
  window.__MOONFIN_VEGA__ = { v: 1, os: { version: '2.0' }, display: { width: 3840, height: 2160, hdr: ['hdr10'] }, nativePlayer, nativePlayerAvailable: true }
  clearCapabilitiesCache()
  const caps = await getDeviceCapabilities()
  return { caps, profile: await getJellyfinDeviceProfile() }
}
const file = (Container, picture, sound, more) => ({
  Container, SupportsDirectPlay: true,
  MediaStreams: [picture && { Type: 'Video', Codec: picture, ...more }, { Type: 'Audio', Codec: sound }].filter(Boolean),
})
const videoProfiles = (profile) => profile.DirectPlayProfiles.filter((entry) => entry.Type === 'Video')
const methods = (profile, format) => profile.SubtitleProfiles.filter((entry) => entry.Format === format).map((entry) => entry.Method)

const without = await build(false)
assert.equal(without.caps.nativePlayer, false)
assert.equal(without.caps.nativePlayerAvailable, true, 'the setting shows while it is off')
assert.ok(!videoProfiles(without.profile).some((entry) => /(^|,)ts(,|$)/.test(entry.Container)))
assert.equal(video.getPlayMethod(file('ts', 'mpeg2video', 'ac3'), without.caps), 'Transcode')
assert.equal(video.getPlayMethod(file('mkv', 'h264', 'aac', { IsInterlaced: true }), without.caps), 'DirectPlay')
assert.equal(video.rendersSubtitleInHost('srt'), false)
assert.equal(video.showHostSubtitle(null, { index: 3, ordinal: 0, url: null }), false)
assert.equal(video.createSoundElement(), null)
assert.equal(video.getPlayMethod(file('m4a', null, 'alac'), without.caps), 'Transcode')
assert.equal(video.getPlayMethod(file('mkv', 'av1', 'opus'), without.caps), 'Transcode')
assert.ok(!videoProfiles(without.profile).some((entry) => /av1/.test(entry.VideoCodec)))
assert.deepEqual(sent, [])

const { caps, profile } = await build(true)
assert.equal(videoProfiles(profile).length, 1)
assert.match(videoProfiles(profile)[0].Container, /(^|,)ts(,|$)/)
assert.equal(video.getPlayMethod(file('ts', 'mpeg2video', 'ac3'), caps), 'DirectPlay')
assert.equal(video.getPlayMethod(file('ts', 'mpeg2video', 'ac3', { IsInterlaced: true }), caps), 'Transcode')
assert.equal(video.getPlayMethod(file('mkv', 'hevc', 'truehd', { VideoRangeType: 'HDR10' }), caps), 'DirectPlay')
assert.equal(video.getPlayMethod(file('mkv', 'vc1', 'dts'), caps), 'Transcode')
// The stick's decoder takes 4096 by 1716 but not 4096 by 2160, and the server is told the same.
const size = (Width, Height) => video.getPlayMethod(file('mkv', 'hevc', 'aac', { Width, Height }), caps)
assert.deepEqual([size(3840, 2160), size(4096, 1716), size(4096, 2160), size(3996, 2160)], ['DirectPlay', 'DirectPlay', 'Transcode', 'Transcode'])
const wide = profile.CodecProfiles.find((entry) => entry.ApplyConditions)
assert.deepEqual([wide.ApplyConditions[0].Value, wide.Conditions[0].Value], ['3841', '2025'])
assert.equal(video.getPlayMethod(file('mkv', 'av1', 'opus'), caps), 'DirectPlay')
assert.match(videoProfiles(profile)[0].VideoCodec, /(^|,)av1(,|$)/)
assert.equal(video.getPlayMethod(file('m4a', null, 'alac'), caps), 'DirectPlay')
assert.equal(video.getPlayMethod(file('mpc', null, 'mpc8'), caps), 'Transcode')
// DVD bitmaps are read out of the file, and burned in when there's no file to read.
assert.deepEqual(methods(profile, 'dvdsub'), ['Embed', 'Encode'])
assert.equal(video.rendersSubtitleInHost('dvdsub', true), true)
assert.equal(video.rendersSubtitleInHost('dvdsub', false), false)
assert.equal(video.rendersSubtitleInHost('vobsub', true), true)
// DivX bitmaps only come out of the file, and the server isn't asked to burn them in.
assert.deepEqual(methods(profile, 'xsub'), ['Embed'])
assert.equal(video.rendersSubtitleInHost('xsub', true), true)
assert.equal(video.rendersSubtitleInHost('xsub', false), false)
assert.equal(video.rendersSubtitleInHost('ass', false), true)

// The tracks asked for ahead of the stream go out right behind it, and the sound track counts within the file.
const film = video.getSharedVideoElement()
const source = { MediaStreams: [{ Type: 'Video', Index: 0 }, { Type: 'Audio', Index: 1 }, { Type: 'Audio', Index: 4 }] }
video.showHostSubtitle(null, { index: 3, ordinal: 2, url: null })
video.chooseHostReader(film, null, { mediaSource: source, playMethod: 'DirectPlay', audio: { streamIndex: 4 } })
// The page boxes a wide film in, which the engine does itself.
Object.assign(film.style, { top: '138px', height: '804px' })
film.src = 'http://s/film.mkv'
film.load()
assert.deepEqual(sent.map((message) => message.type), ['PLAYER_SET_RECT', 'PLAYER_OPEN', 'PLAYER_SELECT_AUDIO', 'PLAYER_SELECT_SUBTITLE'])
assert.deepEqual(sent.shift().payload, { session: 1, x: 0, y: 0, width: 100, height: 100 })
const { session, live, startSeconds, sound } = sent[0].payload
assert.equal(sound, false)
assert.equal(live, false)
assert.ok(startSeconds > 0, 'the engine joins a growing playlist at its end when told to start at 0')
assert.deepEqual(sent[1].payload, { session, index: 1 })
assert.deepEqual(sent[2].payload, { session, second: false, index: 2 })

// The zoom goes out when it changes and again behind the next stream.
sent.length = 0
await video.setDisplayWindow({ mode: 'fill' })
await video.setDisplayWindow({ mode: 'fill' })
assert.deepEqual(sent.map(({ type, payload }) => [type, payload]), [['PLAYER_ZOOM', { session, zoom: 'fill' }]])
video.chooseHostReader(film, null, { mediaSource: source, playMethod: 'DirectPlay' })
film.load()
assert.deepEqual(sent.slice(1).filter(({ type }) => type === 'PLAYER_ZOOM').map(({ payload }) => payload.zoom), ['fill'])
for (const [Width, Height, whole] of [[3840, 1608, true], [1920, 1080, false]]) {
  video.chooseHostReader(film, null, { mediaSource: { MediaStreams: [{ Type: 'Video', Width, Height }] }, playMethod: 'DirectPlay' })
  assert.equal(video.keepsPictureWhole(), whole)
}

// The same again changes nothing, and a stream the server makes gets the track as a file of its own.
sent.length = 0
video.showHostSubtitle(null, { index: 3, ordinal: 2, url: null })
assert.deepEqual(sent, [])
video.showHostSubtitle(null, { index: 3, ordinal: -1, url: 'http://s/3.srt' })
assert.deepEqual(sent.map(({ type, payload }) => [type, payload.url]), [['PLAYER_SUBTITLE_FILE', 'http://s/3.srt']])

// A trailer gets none of what the player asked for its films. It fills the box the page gives it, cut off at the
// screen's edge, and on the whole screen it's shown whole.
const tell = (payload) => window.dispatchEvent(Object.assign(new Event('moonfin:vega'), { detail: { v: 1, type: 'PLAYER_EVENT', payload } }))
const names = () => sent.map(({ type, payload }) => (type === 'PLAYER_ZOOM' ? payload.zoom : type))
film.load()
film.src = ''
Object.assign(film.style, { top: '0', height: '100%' })
sent.length = 0
film.addEventListener('loadedmetadata', () => Object.assign(film.style, { left: '-96px', top: '54px', width: '1056px', height: '594px' }))
film.src = 'http://s/trailer.mp4'
film.currentTime = 4
film.play().catch(() => {})
assert.deepEqual(names(), ['PLAYER_OPEN', 'fit', 'PLAYER_PLAY'])
assert.equal(sent[0].payload.startSeconds, 4)
const trailer = sent[0].payload.session
sent.length = 0
tell({ event: 'opened', session: trailer, duration: 90, position: 4, buffered: 6 })
assert.deepEqual(names(), ['PLAYER_SET_RECT', 'fill'])
assert.deepEqual(sent[0].payload, { session: trailer, x: 0, y: 5, width: 50, height: 55 })

// Only a pause that nobody asked for counts as the engine's own.
let unasked = 0
film.addEventListener('pausedbyitself', () => unasked++)
tell({ event: 'playing', session: trailer, position: 4 })
film.pause()
tell({ event: 'paused', session: trailer, position: 4 })
assert.equal(unasked, 0)
film.play().catch(() => {})
tell({ event: 'playing', session: trailer, position: 4 })
tell({ event: 'paused', session: trailer - 1, position: 4 })
assert.equal(unasked, 0)
tell({ event: 'paused', session: trailer, position: 90 })
assert.equal(unasked, 1)
assert.equal(film.paused, true)
film.play().catch(() => {})
tell({ event: 'playing', session: trailer, position: 90 })

// Music plays beside it, and both are let go of when the app leaves the screen.
const music = video.createSoundElement()
music.src = 'http://s/song.flac'
music.play().catch(() => {})
const song = sent.find(({ type }) => type === 'PLAYER_OPEN').payload
assert.equal(song.sound, true)
sent.length = 0
document.hidden = true
document.dispatchEvent(new Event('visibilitychange'))
assert.deepEqual(sent.filter(({ type }) => type === 'PLAYER_CLOSE').map(({ payload }) => payload.session), [trailer, song.session])

// The page is solid without the element, which is back on it when the trailer plays on.
await new Promise((done) => setTimeout(done))
assert.equal(film.isConnected, false)
sent.length = 0
tell({ event: 'paused', session: 0, position: 4 })
assert.deepEqual(sent, [], 'news of no stream moves nothing')
film.play().catch(() => {})
assert.equal(film.isConnected, true)
assert.ok(sent.find(({ type }) => type === 'PLAYER_OPEN').payload.startSeconds >= 4)

// YouTube's manifest is cut down to the best H.264 picture and the soundtrack the trailer was made with.
const { hostManifestUrl, isManifestUrl } = await import('../../services/youtubeTrailer.js')
const rung = (codec, group, bits, name) => [`#EXT-X-STREAM-INF:BANDWIDTH=${bits},CODECS="${codec},mp4a.40.2",AUDIO="${group}"`, `https://m/${name}`]
const sounds = (group) => [['de', 'German'], ['en', 'English, UK (original)']].map(([code, name]) => `#EXT-X-MEDIA:URI="https://m/${group}-${code}",TYPE=AUDIO,GROUP-ID="${group}",LANGUAGE="${code}",NAME="${name}"`)
const cut = hostManifestUrl(['#EXTM3U', ...sounds('233'), ...sounds('234'), ...rung('avc1.4D401E', '233', 300, 'small'), ...rung('avc1.640028', '234', 900, 'best'), ...rung('vp09.00.51', '234', 9000, 'vp9')].join('\n'), 'en-US')
assert.ok(isManifestUrl(cut))
assert.deepEqual(decodeURIComponent(cut.slice(cut.indexOf(',') + 1)).split('\n'), ['#EXTM3U', sounds('234')[1], ...rung('avc1.640028', '234', 900, 'best')])
assert.equal(hostManifestUrl('<MPD/>', 'en'), null)
console.log('vega engine ok')
