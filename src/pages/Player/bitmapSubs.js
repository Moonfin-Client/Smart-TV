// ASS tracks (libass-wasm) and PGS tracks (libpgs) drawn on the DOM canvas between the video and
// the app. Both run in canvas mode and follow the player's clock, so webOS and Tizen draw them the
// same way. One track at a time.
import {
  supportsAssRenderer,
  initAssCanvasRenderer,
  disposeAssRenderer,
  assTimelineEvents,
  setAssTime,
  followAssClock,
  holdAssTime,
  whenAssDrawn,
  keepShownTime,
  setAssFontScale,
  clearAssCanvas,
} from '../../utils/assRenderer.js'
import { initPgsCanvasRenderer, disposePgsRenderer } from '../../utils/pgsRenderer.js'
import { waitForAssReady } from '../../utils/assRendererReady.js'
import { createInBandPgsSource } from '../../utils/mkvPgsSource.js'
import { createSupWindowRenderer } from './supWindow.js'
import * as playback from '../../services/playback.js'
import { subtitleCanvas, subtitleRect, on as onEngine } from '../../state/videoEngine.js'

let ass = null
let pgs = null
let gen = 0
// Set once the ASS track gets its time from the player by itself, playing or paused.
let stopFollowing = null
let following = null
// The time the ASS track showed when that last ended, or null before its first.
let shownAt = null
const endFollowing = () => {
  if (stopFollowing) shownAt = stopFollowing()
  stopFollowing = null
}
const follow = (paused, seconds, readSeconds) => {
  endFollowing()
  following = { paused, readSeconds }
  const at = keepShownTime(shownAt, Math.max(0, seconds))
  stopFollowing = (paused ? holdAssTime : followAssClock)(ass, readSeconds, at)
}

// The canvas is hidden while a stream loads or a seek is on its way, until the line there is drawn. Each of
// the waits for that is given up after this long.
const REVEAL_LIMIT_MS = 1000
const REVEAL_CHECK_MS = 40
let hidden = false
// The reveal under way, or null. A newer seek or a stop replaces it.
let revealing = null
const setHidden = (value) => {
  revealing = null
  hidden = value
  subtitleCanvas().style.visibility = value ? 'hidden' : ''
}
export const hideForSeek = () => {
  if (ass) setHidden(true)
}
// What was on screen before a seek says nothing about where it landed, so the clock starts over.
const followAfresh = (seconds) => {
  endFollowing()
  shownAt = null
  follow(following.paused, seconds, following.readSeconds)
}
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const reveal = async (landed) => {
  const mine = (revealing = {})
  // The TV can name the target first and the spot it really plays from once its clock moves.
  const until = Date.now() + REVEAL_LIMIT_MS
  let now = landed
  while (!following.paused && now === landed && Date.now() < until) {
    await wait(REVEAL_CHECK_MS)
    if (mine !== revealing) return
    const reading = following.readSeconds()
    if (reading !== null) now = reading
  }
  if (now !== landed) followAfresh(now)
  await whenAssDrawn(ass, REVEAL_LIMIT_MS)
  if (mine === revealing) setHidden(false)
}
// A seek has landed at seconds.
export const showAt = (seconds) => {
  if (!ass || !following || revealing) return
  followAfresh(seconds)
  if (hidden) reveal(seconds)
}
// A stream that starts lands without a seek being heard to, so a position while hidden counts as landed too.
const showIfLanded = () => {
  if (!hidden || revealing || !following) return
  const now = following.readSeconds()
  if (now !== null) showAt(now)
}

export const canDrawAss = () => supportsAssRenderer()

export const stop = () => {
  gen++
  endFollowing()
  following = null
  shownAt = null
  if (ass) {
    if (hidden) setHidden(false)
    disposeAssRenderer(ass)
  }
  if (pgs) disposePgsRenderer(pgs)
  if (ass || pgs) clearAssCanvas(subtitleCanvas())
  ass = null
  pgs = null
}

// Resolves true once the track draws. A newer start or a stop in between throws this one away.
export const startAss = async (stream, fontScale, onError) => {
  stop()
  const mine = gen
  const url = playback.getAssSubtitleUrl(stream)
  if (!url) return false
  const r = await initAssCanvasRenderer(subtitleCanvas(), url, playback.getAssFontsUrl(stream), onError)
  if (mine !== gen) {
    disposeAssRenderer(r)
    return false
  }
  ass = r
  if (r) {
    // It can be ready long before the picture is, so it shows once the player has a position.
    setHidden(true)
    setAssFontScale(r, fontScale)
    fitAss(subtitleRect())
  }
  return !!r
}

// The canvas covers the picture on the <video> path, so the renderer draws at its size.
const fitAss = (rect) => {
  if (ass && rect && ass.resize) ass.resize(Math.max(1, rect.w), Math.max(1, rect.h))
}
onEngine('geometry', fitAss)

// libpgs reads a subtitle by url, so the in-band bytes reach it through a fetch that answers one url nobody else
// asks for, for as long as its constructor fetches (pgsRenderer.js does the same for its video mode).
let inBandCount = 0
const answerFetch = (url, readable) => {
  const original = globalThis.fetch
  globalThis.fetch = (input, init) =>
    (typeof input === 'string' ? input : input && input.url) === url
      ? Promise.resolve(new Response(readable, { headers: { 'Content-Type': 'application/octet-stream' } }))
      : original(input, init)
  return () => (globalThis.fetch = original)
}

// An embedded PGS track read out of the file near the playhead, so the server never has to read the whole file
// to extract it. Drawn on the canvas at the player's clock.
let clock = 0
const startInBandPgs = async (canvas, stream, at) => {
  const source = createInBandPgsSource({
    streamUrl: stream.inBand.streamUrl,
    subtitleOrdinal: stream.inBand.ordinal,
    getTime: () => clock,
    startTime: at,
  })
  if (!source) return null
  try {
    if (!(await source.ready)) {
      source.dispose()
      return null
    }
    const { PgsRenderer } = await import('libpgs')
    const url = `moonfin-inband-pgs://${++inBandCount}`
    const restore = answerFetch(url, source.readable)
    let r
    try {
      r = new PgsRenderer({ canvas, subUrl: url, mode: 'mainThread' })
    } finally {
      restore()
    }
    return {
      renderAtTimestamp: (t) => r.renderAtTimestamp(t),
      // libpgs can't rewind past what it has parsed, so a seek back behind it needs a new renderer.
      needsRestart: (t) => source.needsRestart(t),
      dispose: () => {
        source.dispose()
        r.dispose()
      },
    }
  } catch (e) {
    source.dispose()
    return null
  }
}

let pgsStream = null

// at is the player's clock in seconds, where an in-band track starts reading.
export const startPgs = async (stream, at = 0) => {
  stop()
  const mine = gen
  clock = Math.max(0, at)
  let r = stream.inBand ? await startInBandPgs(subtitleCanvas(), stream, clock) : null
  // The server's extracted file stands in when the container can't be read here, a window at a time
  // where the server answers ranges.
  if (!r && mine === gen && stream.deliveryUrl) {
    const { PgsRenderer } = await import('libpgs')
    if (mine === gen) r = await createSupWindowRenderer({ url: stream.deliveryUrl, canvas: subtitleCanvas(), PgsRenderer, at: clock })
  }
  if (!r && mine === gen && stream.deliveryUrl) r = await initPgsCanvasRenderer(subtitleCanvas(), stream)
  if (mine !== gen) {
    disposePgsRenderer(r)
    return false
  }
  pgs = r
  pgsStream = r ? stream : null
  return !!r
}

export const tick = (seconds) => {
  clock = Math.max(0, seconds)
  if (ass) {
    if (!stopFollowing) setAssTime(ass, seconds)
    showIfLanded()
  } else if (pgs) {
    if (pgs.needsRestart && pgs.needsRestart(clock)) {
      const stream = pgsStream
      startPgs(stream, clock)
      return
    }
    pgs.renderAtTimestamp(clock)
  }
}

// The ASS track gets its time from the player by itself from here on, more often than it ticks, so
// animated lines move smoothly. readSeconds returns null while the player has no position.
export const setPaused = (paused, seconds, readSeconds) => {
  if (!ass) return
  follow(paused, seconds, readSeconds)
  showIfLanded()
}

// The ASS track's lines, for the offset strip's timeline.
export const assEvents = () => (ass ? assTimelineEvents(ass) : null)

// Resolves once the ASS track has read its script and fonts, or after ms, or once keepWaiting() says no.
export const ready = (ms, keepWaiting) => (ass ? waitForAssReady(ass, ms, keepWaiting) : Promise.resolve(false))

export const setFontScale = (scale) => {
  if (ass) setAssFontScale(ass, scale)
}
