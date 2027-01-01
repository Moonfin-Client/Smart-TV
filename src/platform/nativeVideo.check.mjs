// Self-check for nativeVideo.js with a host's player that only writes down what it's asked, and as
// much of a DOM as the element needs.
import assert from 'node:assert/strict'

const node = () => Object.assign(new EventTarget(), { style: {}, setAttribute() {}, removeAttribute() {} })
globalThis.document = { createElement: node }
globalThis.window = { HTMLVideoElement: { prototype: { setAttribute() {}, removeAttribute() {} } }, requestAnimationFrame: () => 0 }

const { createNativeSound, createNativeVideo } = await import('./nativeVideo.js')

const asked = []
let tell = null
const player = { onPlayerEvent: () => {}, ...Object.fromEntries(['openStream', 'closeStream', 'play', 'pause', 'seek', 'setVolume', 'selectAudio', 'selectSubtitle'].map((name) => [name, (...args) => {
  asked.push([name, ...args])
  return Promise.resolve()
}])) }
const native = createNativeVideo({ ...player, onPlayerEvent: (handler) => (tell = handler) })
const video = native.getElement()
const heard = []
for (const name of ['loadedmetadata', 'loadeddata', 'canplay', 'play', 'playing', 'pause', 'waiting', 'timeupdate', 'seeked', 'ended', 'error', 'subtitleerror', 'audiounsupported', 'audiowaiting', 'audioresumed']) {
  video.addEventListener(name, () => heard.push(name))
}

// A film that starts in the middle, with the place taken off the address.
video.src = 'http://s/film.mkv#t=90.5'
video.autoplay = true
video.load()
const first = native.session()
assert.equal(asked[0][0], 'openStream')
assert.equal(asked[0][2].url, 'http://s/film.mkv')
assert.equal(asked[0][2].startSeconds, 90.5)
assert.equal(asked[0][2].hls, false)
assert.equal(asked[0][2].autoplay, true)
assert.equal(video.currentTime, 90.5)
const started = video.play()
tell({ session: first, event: 'opened', duration: 3600, audioTracks: [{ language: 'eng' }, { language: 'ger' }], selectedAudio: 0 })
assert.equal(video.duration, 3600)
tell({ session: first, event: 'playing', position: 90.5 })
await started
assert.deepEqual(heard.splice(0), ['loadedmetadata', 'loadeddata', 'canplay', 'playing'])

// Its sound tracks, and news of a subtitle that couldn't be read and of the sound.
video.audioTracks[1].enabled = true
assert.deepEqual(asked.at(-1), ['selectAudio', first, 1])
assert.deepEqual(video.audioTracks.map((track) => track.enabled), [false, true])
heard.length = 0
for (const event of ['subtitleFailed', 'audioUnsupported', 'audioWaiting', 'audioResumed']) tell({ session: first, event })
assert.deepEqual(heard.splice(0), ['subtitleerror', 'audiounsupported', 'audiowaiting', 'audioresumed'])

// The place holds at a seek's target until the seek settles.
video.currentTime = 200
assert.deepEqual(asked.at(-1), ['seek', first, 200])
tell({ session: first, event: 'timeupdate', position: 200 })
assert.equal(video.currentTime, 200)
assert.equal(video.seeking, true)
tell({ session: first, event: 'seeked', position: 200 })
assert.equal(video.seeking, false)

// A stream that replaces it hears nothing of the last one, and opened paused it shows its first picture.
video.pause()
video.autoplay = false
video.src = 'http://s/live/main.m3u8?a=1'
video.load()
const second = native.session()
assert.notEqual(second, first)
assert.equal(asked.at(-1)[2].hls, true)
assert.equal(asked.at(-1)[2].autoplay, false)
heard.length = 0
tell({ session: first, event: 'ended', position: 3600 })
assert.equal(video.ended, false)
tell({ session: second, event: 'opened', duration: null })
assert.equal(video.duration, Infinity)
tell({ session: second, event: 'loadeddata', position: 0 })
assert.deepEqual(heard.splice(0), ['loadedmetadata', 'loadeddata', 'canplay'])
assert.equal(video.paused, true)

// A play that's waiting when the player closes is turned down, as a page expects.
const cut = video.play()
await Promise.all([assert.rejects(cut, { name: 'AbortError' }), native.close()])
assert.deepEqual(asked.at(-1), ['closeStream', second])
assert.equal(native.session(), 0)

// hls.js can't feed a player outside the page.
video.src = 'blob:null/1'
video.load()
await new Promise((done) => video.addEventListener('error', done, { once: true }))
assert.equal(video.error.code, 4)

// A jump is over when the stream fails, so a later play doesn't wait for it.
video.src = 'http://s/gone.mkv'
video.load()
const gone = native.session()
video.currentTime = 30
assert.equal(video.seeking, true)
tell({ session: gone, event: 'error', code: 2, message: 'engine failure 7' })
assert.deepEqual([video.seeking, video.error.code], [false, 2])

// A place asked for before the stream opens is where it starts, and a new address ends the stream before it.
video.src = 'http://s/trailer.m3u8'
video.currentTime = 12
const ended = video.play().catch(() => {})
const third = native.session()
assert.equal(asked.find(([name, session]) => name === 'openStream' && session === third)[2].startSeconds, 12)
tell({ session: third, event: 'opened', duration: 60 })
video.src = 'http://s/trailer-360.mp4'
await ended
assert.deepEqual(asked.at(-1), ['closeStream', third])
assert.equal(native.session(), 0)
video.currentTime = 75
video.play().catch(() => {})
assert.equal(asked.findLast(([name]) => name === 'openStream')[2].startSeconds, 75, "the last stream's length doesn't hold it back")

// The app going away lets go of the stream, and playing again opens it at the same place.
tell({ session: native.session(), event: 'playing', position: 80 })
tell({ session: native.session(), event: 'waiting', position: 81 })
heard.length = 0
video.leaveNative()
assert.deepEqual(heard.splice(0), ['pause'])
assert.equal(native.session(), 0)
assert.equal(video.currentTime, 81)
video.play().catch(() => {})
assert.equal(asked.findLast(([name]) => name === 'openStream')[2].startSeconds, 81)

// Sound has streams of its own, and one that loops starts over without saying that it ended.
let tellSound = null
const sound = createNativeSound({ ...player, onPlayerEvent: (handler) => (tellSound = handler) })
sound.src = 'http://s/theme.mp3'
assert.equal(sound.getAttribute('src'), 'http://s/theme.mp3')
sound.loop = true
sound.addEventListener('ended', () => assert.fail('a song that loops has no end'))
sound.play().catch(() => {})
const song = asked.findLast(([name]) => name === 'openStream')[1]
assert.notEqual(song, native.session())
tellSound({ session: song, event: 'playing', position: 0 })
tellSound({ session: song, event: 'ended', position: 90 })
const again = asked.findLast(([name]) => name === 'openStream')
assert.notEqual(again[1], song)
assert.equal(again[2].autoplay, true)
assert.equal(again[2].startSeconds, 0)
console.log('nativeVideo ok')
