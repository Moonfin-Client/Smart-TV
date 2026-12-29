// Fire TV with the Prismatic Engine in the build and without it: what the server is told, what plays as
// it is, and what the shell hears about a stream.
//   node --conditions=browser src/platform/vega/engine.check.mjs
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { dirname, join } from 'node:path'

const platform = join(dirname(fileURLToPath(import.meta.url)), '..')
registerHooks({
  resolve(spec, ctx, next) {
    if (spec === '@moonfin/platform-webos/video') return { url: 'stub:webos', shortCircuit: true }
    if (spec.startsWith('@moonfin/app/src/')) spec = pathToFileURL(join(platform, '..', spec.slice('@moonfin/app/src/'.length))).href
    if (/^(\.|file:)/.test(spec) && !/\.(m?js|json)$/.test(spec)) spec += '.js'
    return next(spec, ctx)
  },
  load(url, ctx, next) {
    if (url !== 'stub:webos') return next(url, ctx)
    const names = ['getSharedVideoElement', 'cleanupVideoElement', 'waitForDecoderRelease', 'getMimeType', 'canRenderEmbeddedPgsInBand', 'setupVisibilityHandler']
    return { format: 'module', shortCircuit: true, source: names.map((name) => `export const ${name} = () => ({})`).join('\n') }
  },
})

const sent = []
const element = () => Object.assign(new EventTarget(), {
  style: {},
  setAttribute() {},
  canPlayType: (type) => (/hvc1|hev1|av01|vp09|mpegurl/.test(type) ? 'probably' : ''),
})
const shell = { postMessage: (text) => sent.push(JSON.parse(text)) }
globalThis.window = Object.assign(new EventTarget(), {
  ReactNativeWebView: shell, screen: { width: 1920 }, requestAnimationFrame: () => 0,
  HTMLVideoElement: { prototype: { setAttribute() {}, removeAttribute() {} } },
})
globalThis.document = { createElement: element }
Object.defineProperty(globalThis, 'navigator', { value: { userAgent: 'Mozilla/5.0 (Linux; AFTCR001)' }, configurable: true })

const { clearCapabilitiesCache, getDeviceCapabilities, getJellyfinDeviceProfile } = await import('./deviceProfile.js')
const video = await import('./video.js')
const build = async (nativePlayer) => {
  window.__MOONFIN_VEGA__ = { v: 1, os: { version: '2.0' }, display: { width: 3840, height: 2160, hdr: ['hdr10'] }, nativePlayer }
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
assert.ok(!videoProfiles(without.profile).some((entry) => /(^|,)ts(,|$)/.test(entry.Container)))
assert.equal(video.getPlayMethod(file('ts', 'mpeg2video', 'ac3'), without.caps), 'Transcode')
assert.equal(video.getPlayMethod(file('mkv', 'h264', 'aac', { IsInterlaced: true }), without.caps), 'DirectPlay')
assert.equal(video.rendersSubtitleInHost('srt'), false)
assert.equal(video.showHostSubtitle(null, { index: 3, ordinal: 0, url: null }), false)
assert.deepEqual(sent, [])

const { caps, profile } = await build(true)
assert.equal(videoProfiles(profile).length, 1)
assert.match(videoProfiles(profile)[0].Container, /(^|,)ts(,|$)/)
assert.equal(video.getPlayMethod(file('ts', 'mpeg2video', 'ac3'), caps), 'DirectPlay')
assert.equal(video.getPlayMethod(file('ts', 'mpeg2video', 'ac3', { IsInterlaced: true }), caps), 'Transcode')
assert.equal(video.getPlayMethod(file('mkv', 'hevc', 'truehd', { VideoRangeType: 'HDR10' }), caps), 'DirectPlay')
assert.equal(video.getPlayMethod(file('mkv', 'vc1', 'dts'), caps), 'Transcode')
// Music stays with the web view, which can't open what the engine can.
assert.equal(video.getPlayMethod(file('m4a', null, 'aac'), caps), 'DirectPlay')
assert.equal(video.getPlayMethod(file('m4a', null, 'alac'), caps), 'Transcode')
// DVD bitmaps are read out of the file, and burned in when there's no file to read.
assert.deepEqual(methods(profile, 'dvdsub'), ['Embed', 'Encode'])
assert.equal(video.rendersSubtitleInHost('dvdsub', true), true)
assert.equal(video.rendersSubtitleInHost('dvdsub', false), false)
assert.equal(video.rendersSubtitleInHost('ass', false), true)

// A track asked for ahead of the stream goes out right behind it, and the sound track counts within the file.
const film = video.getSharedVideoElement()
const source = { MediaStreams: [{ Type: 'Video', Index: 0 }, { Type: 'Audio', Index: 1 }, { Type: 'Audio', Index: 4 }] }
video.showHostSubtitle(null, { index: 3, ordinal: 2, url: null })
video.chooseHostReader(film, null, { mediaSource: source, playMethod: 'DirectPlay', audio: { streamIndex: 4 } })
film.src = 'http://s/film.mkv'
film.load()
assert.deepEqual(sent.map((message) => message.type), ['PLAYER_OPEN', 'PLAYER_SELECT_SUBTITLE'])
const { session, audio, live, startSeconds } = sent[0].payload
assert.equal(audio, 1)
assert.equal(live, false)
assert.ok(startSeconds > 0, 'the engine joins a growing playlist at its end when told to start at 0')
assert.deepEqual(sent[1].payload, { session, second: false, index: 2 })

// The zoom goes out when it changes and again behind the next stream.
sent.length = 0
await video.setDisplayWindow({ mode: 'fill' })
await video.setDisplayWindow({ mode: 'fill' })
assert.deepEqual(sent.map(({ type, payload }) => [type, payload]), [['PLAYER_ZOOM', { session, zoom: 'fill' }]])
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
console.log('vega engine ok')
