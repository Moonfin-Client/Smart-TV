// ASS subtitles through a pause, a seek and a resume, with the renderer and the engine stubbed.
//   node --conditions=browser src/pages/Player/bitmapSubs.check.mjs
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { fileURLToPath } from 'node:url'
import { dirname, join, relative, sep } from 'node:path'

const src = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
let clears = 0
const canvas = { style: {}, getContext: () => ({ clearRect: () => clears++ }) }
const sent = []
const listeners = new Set()
// The last frame the renderer was asked to say it drew, and its answer.
let asked = null
const draw = async () => {
  assert.ok(asked, 'asked for the frame')
  listeners.forEach((fn) => fn({ data: { target: 'ready', drawn: asked } }))
  asked = null
  await wait(5)
}
globalThis.__canvas = canvas
const engine = (globalThis.__engine = {})
globalThis.__renderer = {
  worker: {
    postMessage: (m) => (m.target === 'draw-now' ? (asked = m.id) : sent.push(['clock', m.seconds])),
    addEventListener: (name, fn) => listeners.add(fn),
    removeEventListener: (name, fn) => listeners.delete(fn),
  },
  dispose: () => {},
  setIsPaused: (paused, seconds) => sent.push([paused ? 'paused' : 'playing', seconds]),
  setCurrentTime: (seconds) => sent.push(['time', seconds]),
}
const STUBS = {
  'services/playback.js': `export const getAssSubtitleUrl = () => 'u'
    export const getAssFontsUrl = () => []`,
  'state/videoEngine.js': `export const subtitleCanvas = () => globalThis.__canvas
    export const subtitleRect = () => null
    export const on = (name, fn) => (globalThis.__engine[name] = fn)`,
  'utils/mkvPgsSource.js': 'export const createInBandPgsSource = () => null',
  'utils/pgsRenderer.js': `export const initPgsCanvasRenderer = async () => null
    export const disposePgsRenderer = () => {}`,
  'pages/Player/supWindow.js': 'export const createSupWindowRenderer = async () => null',
}
registerHooks({
  load(url, ctx, next) {
    const rel = url.startsWith('file:') ? relative(src, fileURLToPath(url)).split(sep).join('/') : ''
    if (STUBS[rel]) return { format: 'module', shortCircuit: true, source: STUBS[rel] }
    const loaded = next(url, ctx)
    if (rel !== 'utils/assRenderer.js') return loaded
    // The real clock with a renderer that only records.
    const source = String(loaded.source).replace('export const initAssCanvasRenderer = async (', 'export const initAssCanvasRenderer = async () => globalThis.__renderer;\nconst unused = async (')
    return { ...loaded, source }
  },
})
globalThis.window = globalThis
globalThis.requestAnimationFrame = (fn) => setTimeout(fn, 0)
const subs = await import('./bitmapSubs.js')
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const last = (kind) => sent.filter((m) => m[0] === kind).at(-1)

let position = null
const read = () => position
assert.equal(await subs.startAss({}, 1), true)
// Ready before the stream: the line at the resume point must not sit on a black screen.
subs.setPaused(true, 62, read)
await wait(200)
assert.equal(canvas.style.visibility, 'hidden')
subs.setPaused(false, 62, read)
await wait(200)
assert.equal(canvas.style.visibility, 'hidden', 'playing, but nowhere yet')
// The file starts at the keyframe before.
position = 60
subs.tick(60)
await wait(100)
assert.equal(asked, null, 'waits for the clock to move')
position = 60.2
await wait(60)
assert.equal(canvas.style.visibility, 'hidden', 'until the line there is drawn')
await draw()
assert.equal(canvas.style.visibility, '')
const drawn = last('clock')[1]
assert.ok(drawn > 60 && drawn <= 60.5, 'from where the picture is, running on between readings')

// Pausing keeps what is on screen, since the player's last time is a little behind it.
subs.setPaused(true, 60.2, read)
const heldAt = last('time')[1]
assert.ok(heldAt >= drawn)

// A seek while paused: hidden on the way, then the line at its target.
engine.seeking()
position = null
assert.equal(canvas.style.visibility, 'hidden')
subs.tick(20)
assert.equal(canvas.style.visibility, 'hidden', 'the target is known before it lands')
position = 20
engine.seeked()
assert.equal(last('time')[1], 20)
assert.equal(canvas.style.visibility, 'hidden', 'until the line there is drawn')
await draw()
assert.equal(canvas.style.visibility, '')
// The TV settles somewhere else without a word.
position = 17
await wait(300)
assert.equal(last('time')[1], 17)

// Playing on after a rewind, which waits for its seek.
engine.seeking()
position = null
subs.setPaused(false, 7, read)
assert.equal(canvas.style.visibility, 'hidden')
assert.equal(last('playing')[1], 7)
position = 7
engine.seeked()
// It really plays from the keyframe before, which the first line shown has to be for.
position = 5
await wait(60)
assert.ok(Math.abs(last('clock')[1] - 5) < 0.3)
// A second seek before the first is shown: the first one's answer shows nothing.
const first = asked
engine.seeking()
position = null
listeners.forEach((fn) => fn({ data: { target: 'ready', drawn: first } }))
await wait(10)
assert.equal(canvas.style.visibility, 'hidden')
position = 90
engine.seeked()
position = 90.2
await wait(60)
await draw()
assert.equal(canvas.style.visibility, '')

// The worker never answers: the line from before the seek is wiped rather than shown again.
engine.seeking()
position = 30
engine.seeked()
position = 30.2
await wait(1200)
assert.equal(canvas.style.visibility, '')
assert.equal(clears, 1)

// A stream that opens paused has a position without a tick.
engine.seeking()
subs.setPaused(true, 44, () => null)
position = 44
subs.setPaused(true, 44, read)
engine.held()
await draw()
assert.equal(canvas.style.visibility, '')

engine.seeking()
subs.stop()
assert.equal(canvas.style.visibility, '', 'another track is not left hidden')
assert.deepEqual(globalThis.__renderer.renderFramesData, { canvases: [] }, 'a frame still to be drawn draws nothing')
console.log('bitmap subs ok')
process.exit(0)
