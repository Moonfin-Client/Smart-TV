// Self-check for nativeVideo.js with a host's player that only writes down what it's asked, and as
// much of a DOM as the element needs.
import assert from 'node:assert/strict'

const node = () => Object.assign(new EventTarget(), { style: {}, setAttribute() {}, removeAttribute() {} })
globalThis.document = { createElement: node }
globalThis.window = { HTMLVideoElement: { prototype: { setAttribute() {}, removeAttribute() {} } }, requestAnimationFrame: () => 0 }

const { createNativeVideo } = await import('./nativeVideo.js')

const asked = []
let tell = null
const player = Object.fromEntries(['openStream', 'closeStream', 'play', 'pause', 'seek', 'setVolume', 'selectAudio', 'selectSubtitle'].map((name) => [name, (...args) => {
  asked.push([name, ...args])
  return Promise.resolve()
}]))
const native = createNativeVideo({ ...player, onPlayerEvent: (handler) => (tell = handler) })
const video = native.getElement()
const heard = []
for (const name of ['loadedmetadata', 'loadeddata', 'canplay', 'play', 'playing', 'pause', 'waiting', 'timeupdate', 'seeked', 'ended', 'error', 'subtitleerror']) {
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

// Its sound tracks and a subtitle that couldn't be read.
video.audioTracks[1].enabled = true
assert.deepEqual(asked.at(-1), ['selectAudio', first, 1])
assert.deepEqual(video.audioTracks.map((track) => track.enabled), [false, true])
heard.length = 0
tell({ session: first, event: 'subtitleFailed' })
assert.deepEqual(heard.splice(0), ['subtitleerror'])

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
console.log('nativeVideo ok')
