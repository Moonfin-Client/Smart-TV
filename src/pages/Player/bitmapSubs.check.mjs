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
globalThis.__canvas = canvas
globalThis.__renderer = {
  worker: {
    postMessage: (m) => sent.push(['clock', m.seconds]),
  },
  dispose: () => {},
  setIsPaused: (paused, seconds) => sent.push([paused ? 'paused' : 'playing', seconds]),
  setCurrentTime: (seconds) => sent.push(['time', seconds]),
}
const STUBS = {
  'services/playback.js': `export const getAssSubtitleUrl = () => 'u'
    export const loadAssFonts = async (stream) => (stream.fonts ? ['blob:' + stream.fonts] : [])
    export const releaseAssFonts = (urls) => globalThis.__released.push(...urls)`,
  'state/videoEngine.js': `export const subtitleCanvas = () => globalThis.__canvas
    export const subtitleRect = () => null
    export const on = () => {}`,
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
    const source = String(loaded.source).replace('const createRenderer = async (', `const createRenderer = async (options) => {
      globalThis.__created.push(options.fonts)
      return globalThis.__renderer
    }
    const unused = async (`)
    return { ...loaded, source }
  },
})
const released = (globalThis.__released = [])
// The fonts each renderer was made with.
const created = (globalThis.__created = [])
globalThis.window = { fetch: async () => new Response('') }
const subs = await import('./bitmapSubs.js')
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const last = (kind) => sent.filter((m) => m[0] === kind).at(-1)

assert.equal(await subs.startAss({}, 1), true)
subs.setPaused(false, 60)
assert.deepEqual(sent, [['clock', 60], ['playing', 60]])
subs.tick(60.2)
await wait(100)
const drawn = last('clock')[1]
assert.ok(drawn > 60 && drawn <= 60.5, 'from where the player is, running on between ticks')
assert.equal(last('time'), undefined, 'ticks leave a playing track to its clock')

// Pausing keeps what is on screen, since the player's last time is a little behind it.
subs.setPaused(true, 60.2)
const heldAt = last('time')[1]
assert.ok(heldAt >= drawn && heldAt <= 60.5)
assert.equal(sent.at(-2)[0], 'paused', 'the time goes after the pause')
subs.tick(60.2)
assert.equal(last('time')[1], heldAt, 'a tick just behind does not bring back the line before')
const clocks = sent.filter((m) => m[0] === 'clock').length
await wait(100)
assert.equal(sent.filter((m) => m[0] === 'clock').length, clocks, 'a paused track has no clock')

// A seek while paused is followed, and playing on starts from where the player is by then.
subs.tick(20)
assert.equal(last('time')[1], 20)
subs.setPaused(false, 7)
assert.deepEqual(sent.slice(-2), [['clock', 7], ['playing', 7]])

subs.stop()
const sentBy = sent.length
await wait(100)
assert.equal(sent.length, sentBy, 'a stopped track has no clock')
assert.equal(clears, 1)
assert.deepEqual(globalThis.__renderer.renderFramesData, { canvases: [] }, 'a frame still to be drawn draws nothing')

// Fonts are given back when their track stops, when it was stopped before they came, and once the worker has read them.
created.length = 0
assert.equal(await subs.startAss({ fonts: 'a' }, 1), true)
assert.deepEqual(created, [['blob:a']])
assert.deepEqual(released, [])
subs.stop()
assert.deepEqual(released, ['blob:a'])
const overtaken = subs.startAss({ fonts: 'b' }, 1)
subs.stop()
assert.equal(await overtaken, null, 'not a failure, which the player would answer with plain text')
assert.equal(created.length, 1, 'an overtaken start makes no renderer')
assert.deepEqual(released, ['blob:a', 'blob:b'])
await subs.startAss({ fonts: 'c' }, 1)
globalThis.__renderer.getEvents = (onAnswer, onError) => onError(new Error('broken'))
assert.equal(await subs.ready(1000), false)
assert.deepEqual(released, ['blob:a', 'blob:b'], 'a worker that never answered may still be reading them')
globalThis.__renderer.getEvents = (onAnswer) => onAnswer([])
assert.equal(await subs.ready(1000), true)
assert.deepEqual(released, ['blob:a', 'blob:b', 'blob:c'])
subs.stop()
assert.equal(released.length, 3, 'nothing is given back twice')
globalThis.__renderer = null
assert.equal(await subs.startAss({ fonts: 'd' }, 1), false)
assert.equal(released.at(-1), 'blob:d', 'nothing reads the fonts of a renderer that did not start')
console.log('bitmap subs ok')
process.exit(0)
