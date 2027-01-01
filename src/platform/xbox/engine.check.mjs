// Xbox with the Prismatic Engine and without it: which player gets a film, what the server is told,
// and what the host hears about a stream. What the engine's streams share with Fire TV is checked there.
//   node --conditions=browser src/platform/xbox/engine.check.mjs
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
  getBoundingClientRect: () => ({ left: 0, top: 0, right: 1920, bottom: 1080 }),
  canPlayType: () => '',
})
const settings = {}
globalThis.window = Object.assign(new EventTarget(), {
  chrome: { webview: { postMessage: (text) => sent.push(JSON.parse(text)) } },
  screen: { width: 1920, height: 1080 }, innerWidth: 1920, innerHeight: 1080, requestAnimationFrame: () => 0,
  localStorage: { getItem: (key) => (key === 'moonfin_settings' ? JSON.stringify(settings) : null), setItem() {} },
  HTMLVideoElement: { prototype: { setAttribute() {}, removeAttribute() {} } },
})
globalThis.document = Object.assign(new EventTarget(), { createElement: element, body: { insertBefore: (node) => (node.isConnected = true) } })
const boot = (more) => (window.__MOONFIN_XBOX__ = { v: 1, nativePlayer: true, engine: true, protection: { hevc: true, uhd: true }, display: { hdr: ['hdr10'] }, ...more })
boot()

const { ENGINE_1080P_CODECS, getDeviceCapabilities, getJellyfinDeviceProfile } = await import('./deviceProfile.js')
const video = await import('./video.js')
const film = (Codec, more, Container = 'mkv') => ({
  Container, SupportsDirectPlay: true, MediaStreams: [{ Type: 'Video', Codec, Width: 1920, ...more }, { Type: 'Audio', Index: 1, Codec: 'aac' }, { Type: 'Audio', Index: 2, Codec: 'truehd' }],
})
const ranges = (profile) => profile.CodecProfiles.find((entry) => entry.Codec === 'hevc' && !entry.Container).Conditions.find((entry) => entry.Property === 'VideoRangeType').Value

// Off by default, and then nothing changes: the console's player plays, and only its formats.
let caps = await getDeviceCapabilities()
assert.equal(caps.engine, false)
assert.equal(caps.engineAvailable, true)
assert.equal(video.getPlayMethod(film('av1'), caps), 'Transcode')
assert.equal(video.playsHlsInHost(), false)
assert.equal(video.createSoundElement(), null)
assert.equal(video.rendersSubtitleInHost('srt', true), false)
assert.equal(video.rendersSubtitleInHost('dvdsub', true), true)
const consoles = video.getSharedVideoElement()

settings.xboxPrismaticEngine = true
caps = await getDeviceCapabilities()
assert.equal(caps.engine, true)
assert.equal(video.getPlayMethod(film('av1'), caps), 'DirectPlay')
assert.equal(video.getPlayMethod(film('av1', { Width: 3840 }), caps), 'Transcode')
assert.equal(video.getPlayMethod(film('mpeg2video', {}, 'vob'), caps), 'DirectPlay')
assert.equal(video.getPlayMethod(film('hevc', { VideoRangeType: 'DOVI' }), caps), 'DirectPlay')
assert.match(ranges(await getJellyfinDeviceProfile()), /HLG\|DOVI\|/)
// Silo hears that a 4K display takes 4K, and that the codecs the processor decodes stop at 1080p.
const { siloCapabilitiesFromDeviceProfile } = await import('../../services/siloPlayback.js')
const { applyProfileTuning } = await import('../../utils/deviceProfileTuning.js')
const toSilo = siloCapabilitiesFromDeviceProfile(applyProfileTuning(await getJellyfinDeviceProfile(), {}, caps)).clientCapabilities
assert.equal(toSilo.max_resolution, '2160p')
for (const codec of ENGINE_1080P_CODECS) assert.equal(toSilo.video_decode.find((entry) => entry.codec === codec)?.max_width, 1920, codec)
for (const codec of ['h264', 'hevc']) assert.equal(toSilo.video_decode?.find((entry) => entry.codec === codec)?.max_width, undefined, codec)
assert.equal(video.rendersSubtitleInHost('srt', false), true)
assert.equal(video.rendersSubtitleInHost('dvdsub', false), false)

// A console set to 1080p on a 4K display plays 4K, and one on a 1080p display has it converted.
const { clearCapabilitiesCache } = await import('./deviceProfile.js')
const plays4K = async (more) => {
  boot(more)
  clearCapabilitiesCache()
  return video.getPlayMethod(film('hevc', { Width: 3840 }), await getDeviceCapabilities())
}
const at1080p = { protection: { hevc: true, uhd: false } }
assert.equal(await plays4K({ ...at1080p, display: { hdr: ['hdr10'], modes: [{ width: 1920 }, { width: 3840 }] } }), 'DirectPlay')
assert.equal(await plays4K({ ...at1080p, display: { hdr: [], modes: [{ width: 1920 }] } }), 'Transcode')
await plays4K()

// The engine opens a film in HDR when its picture is, also one the server only repacks.
const open = (mediaSource, playMethod = 'DirectPlay', url = 'http://s/film') => {
  const session = { mediaSource, playMethod }
  video.chooseHostPlayer(session)
  const shown = video.getSharedVideoElement()
  video.chooseHostReader(shown, session, { ...session, url, audio: { streamIndex: 2 } })
  sent.length = 0
  shown.src = url
  shown.load()
  return { shown, payload: sent.find((message) => message.type === 'PLAYER_OPEN').payload }
}
const hdr = film('hevc', { VideoRangeType: 'HDR10' })
const { shown, payload } = open(hdr)
assert.notEqual(shown, consoles)
assert.deepEqual([payload.engine, payload.hdr10, payload.passthrough, payload.audio, payload.sound], [true, true, false, 1, false])
settings.xboxPassthrough = true
assert.deepEqual([open(film('h264')).payload.hdr10, open(film('h264')).payload.passthrough], [false, true])
settings.xboxPassthrough = false
assert.equal(open(film('hevc', { ExtendedVideoType: 'Hdr10' })).payload.hdr10, true)
const converted = (VideoCodec) => open({ ...hdr, TranscodingUrl: `/master.m3u8?VideoCodec=${VideoCodec}` }, 'Transcode', 'http://s/master.m3u8').payload.hdr10
assert.equal(converted('hevc'), true)
assert.equal(converted('h264'), false)
sent.length = 0
const song = video.createSoundElement()
song.src = 'http://s/song'
song.load()
const { engine, sound } = sent.find((message) => message.type === 'PLAYER_OPEN').payload
assert.deepEqual([engine, sound], [true, true])

// A console that shows Dolby Vision plays those films with its own player, whose subtitles the page draws.
const dolby = film('hevc', { VideoRangeType: 'DOVIWithHDR10' })
assert.equal(open(dolby).shown, shown)
boot({ display: { hdr: ['hdr10', 'dolbyvision'] }, dolbyVision: { effect: ['x'] } })
assert.equal(video.rendersSubtitleInHost('srt', true, dolby), false)
assert.equal(video.rendersSubtitleInHost('dvdsub', true, dolby), true)
const inDolby = open(dolby)
assert.equal(inDolby.shown, consoles)
assert.equal(inDolby.payload.engine, undefined)
assert.equal(inDolby.payload.dolbyVision, 8)
assert.equal(video.drawsSubtitlesInHost(), false)
assert.equal(open(dolby, 'Transcode', 'http://s/a.m3u8').shown, shown)
settings.xboxDolbyVision = false
assert.equal(open(dolby).shown, shown)
console.log('xbox engine ok')
