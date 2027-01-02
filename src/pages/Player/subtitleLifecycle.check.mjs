// Self-check for the text subtitle picture lifecycle: node src/pages/Player/subtitleLifecycle.check.mjs
// Feeds a full feature film's worth of cues through the real drawSubtitles + pictureData in the
// Tizen player's configuration (a subtitleRaster passed in, as Player.jsx passes it there) with
// a stub canvas that counts native allocations. A cue's picture lives in native memory three
// times over (canvas backing, the getImageData readback, the GPU texture), none of it in the JS
// heap, so what matters is how often the draw path goes back to the native allocator: a fresh
// canvas per cue sends it there at the cue rate for the whole film. The raster's own cap,
// temporary-canvas and retention behavior is covered by subtitleRaster.check.mjs.
import assert from 'node:assert/strict'
import { register } from 'node:module'

register(
  'data:text/javascript,' +
    encodeURIComponent(`export async function resolve(spec, ctx, next) {
  if (spec.startsWith('.') && !/\\.m?js$/.test(spec)) return next(spec + '.js', ctx)
  return next(spec, ctx)
}`)
)

const stats = { canvases: 0, allocEvents: 0, allocBytes: 0, readbacks: 0, readbackBytes: 0 }
const countAlloc = (c) => {
  stats.allocEvents++
  stats.allocBytes += c._w * c._h * 4
}
class FakeCtx {
  constructor(canvas) {
    this.canvas = canvas
    this.font = ''
  }
  measureText(s) {
    const m = /([\d.]+)px/.exec(this.font)
    const px = m ? parseFloat(m[1]) : 44
    return { width: String(s).length * px * 0.52 }
  }
  fillText() {}
  beginPath() {}
  moveTo() {}
  arcTo() {}
  closePath() {}
  fill() {}
  clearRect() {}
  getImageData(x, y, w, h) {
    // Stricter than a real canvas on purpose. A browser pads an overhanging
    // read with blank pixels instead of throwing, so an undersized backing
    // canvas would pass the readback assertions below while the upload
    // carried a blank band. The invariant this check exists to hold is that
    // the draw path never asks for pixels outside the backing canvas.
    if (x < 0 || y < 0 || x + w > this.canvas.width || y + h > this.canvas.height) {
      throw new RangeError(`getImageData ${w}x${h} at ${x},${y} exceeds backing canvas ${this.canvas.width}x${this.canvas.height}`)
    }
    stats.readbacks++
    stats.readbackBytes += w * h * 4
    return { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }
  }
}
class FakeCanvas {
  constructor() {
    stats.canvases++
    this._w = 300
    this._h = 150
    this._ctx = null
    countAlloc(this)
  }
  get width() {
    return this._w
  }
  set width(v) {
    this._w = v
    countAlloc(this)
  }
  get height() {
    return this._h
  }
  set height(v) {
    this._h = v
    countAlloc(this)
  }
  getContext() {
    return this._ctx || (this._ctx = new FakeCtx(this))
  }
}
const fakeElement = () => ({
  style: {},
  appendChild() {},
  getBoundingClientRect: () => ({ top: 0 }),
})
globalThis.document = {
  createElement: (tag) => (tag === 'canvas' ? new FakeCanvas() : fakeElement()),
  createTextNode: () => ({}),
  body: { appendChild() {}, removeChild() {} },
}

const { drawSubtitles, pictureData } = await import('./subtitleCanvas.js')
const { createSubtitleRaster } = await import('./subtitleRaster.js')
const raster = createSubtitleRaster()
const { defaultSettings: defaults } = await import('../../context/defaultSettings.js')
const { resolveSubtitleStyleSettings } = await import('../../utils/subtitleConstants.js')
const style = resolveSubtitleStyleSettings({ ...defaults }, false)

// A deterministic full-film cue stream: 1,200 cues over 100 minutes, dialogue-like lines.
let seed = 20261229
const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff
const WORDS = 'the of and a to in is you that it he was for on are as with his they I at be this have from or one had by words but not what all were we when your can said there use an each which she do how their if will up other about out many then them these so some her would make like him into time has look two more write go see number no way could people my than first water been call who oil its now find long down day did get come made may part'.split(' ')
const line = () => {
  const n = 2 + Math.floor(rnd() * 9)
  const words = []
  for (let i = 0; i < n; i++) words.push(WORDS[Math.floor(rnd() * WORDS.length)])
  return words.join(' ')
}
const cues = []
for (let i = 0; i < 1200; i++) cues.push(rnd() < 0.3 ? `${line()}\n${line()}` : line())

let backingBytes = 0
let firstPic = null
let twoLinePic = null
for (const text of cues) {
  const pic = drawSubtitles(text, null, style, false, null, { primary: 'en' }, raster)
  assert.ok(pic, 'every cue draws a picture')
  assert.equal(pic.temporary, false, 'no cue in an ordinary film needs a temporary canvas')
  const data = pictureData(pic)
  assert.ok(data, 'every picture reads back')
  assert.equal(data.width, pic.w, 'the readback is the picture width')
  assert.equal(data.height, pic.h, 'the readback is the picture height')
  assert.equal(data.data.length, pic.w * pic.h * 4)
  backingBytes += pic.w * pic.h * 4
  if (!firstPic) firstPic = pic
  if (!twoLinePic && text.includes('\n')) twoLinePic = pic
}
assert.ok(twoLinePic.h > firstPic.h || twoLinePic.w !== firstPic.w, 'the picture still follows the lines')

const perCue = (backingBytes + stats.readbackBytes) / cues.length
const minutes = 100
console.log(
  `subtitleLifecycle: ${cues.length} cues, ${stats.canvases} canvases, ${stats.allocEvents} canvas allocations, ` +
    `${(backingBytes / 1e6).toFixed(1)} MB of picture area drawn and ${(stats.readbackBytes / 1e6).toFixed(1)} MB read back over the film, ` +
    `${(perCue / 1024).toFixed(0)} KiB per cue before the GPU upload, ${(((backingBytes + stats.readbackBytes) / minutes) / 1e6).toFixed(1)} MB/min`
)

// The whole film's lines are drawn on the raster's one scratch canvas, taken back to the native
// allocator only to grow it: a handful of allocations, not one per cue.
assert.equal(stats.canvases, 1, 'one canvas for the whole film')
assert.ok(stats.allocEvents <= 40, `the scratch canvas grows a few times, not per cue (${stats.allocEvents} allocations)`)
console.log('subtitleLifecycle ok')
