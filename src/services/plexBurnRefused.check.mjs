// A Plex server that won't re-encode video turns down a subtitle burned into a transcode. The refusal carries Plex's
// reason and puts the part's stored subtitle back.   node --conditions=browser src/services/plexBurnRefused.check.mjs
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

registerHooks({
  resolve(spec, ctx, next) {
    if (spec.startsWith('.') && !/\.m?js$/.test(spec)) spec += '.js'
    return next(spec, ctx)
  },
  load(url, ctx, next) {
    if (url.endsWith('/src/services/storage.js')) {
      return {
        format: 'module',
        shortCircuit: true,
        source: 'export const initStorage = async () => true, getFromStorage = async () => null, saveToStorage = async () => true, removeFromStorage = async () => true, clearAllStorage = async () => true',
      }
    }
    return next(url, ctx)
  },
})

const stream = (id, streamType, codec, extra) => ({ id, index: id - 100, streamType, codec, ...extra })
const movie = {
  ratingKey: '7',
  key: '/library/metadata/7',
  type: 'movie',
  title: 'Film',
  duration: 1000,
  Media: [{ id: 1, duration: 1000, Part: [{ id: 11, key: '/library/parts/11/file.mkv', duration: 1000, Stream: [
    stream(100, 1, 'mpeg2video'),
    stream(101, 2, 'ac3', { selected: true }),
    stream(102, 3, 'srt', { selected: true }),
    stream(103, 3, 'vobsub'),
  ] }] }],
}
const general = 'Neither direct play nor conversion is available.'
const why = 'The server cannot convert video.'
let refuseAll = false
const puts = []
globalThis.fetch = async (url, init = {}) => {
  const at = new URL(url)
  let body = {}
  if (at.pathname === '/library/metadata/7') body = { Metadata: [movie] }
  if (init.method === 'PUT') puts.push(at.searchParams.get('subtitleStreamID'))
  if (at.pathname === '/video/:/transcode/universal/decision') {
    body = refuseAll || at.searchParams.get('subtitles') === 'burn'
      ? { generalDecisionText: general, transcodeDecisionText: why, Metadata: [{ Media: [{ Part: [{}] }] }] }
      : { Metadata: [{ Media: [{ Part: [{ decision: 'transcode' }] }] }] }
  }
  return new Response(JSON.stringify({ MediaContainer: body }), { status: 200 })
}

const { createPlexApi } = await import('./plexApi.js')
const plex = createPlexApi({
  getBaseUrl: () => 'http://plex:32400',
  getToken: () => 'tok',
  getUserId: () => 'user-1',
  getDeviceInfo: () => ({ appName: 'Moonfin', appVersion: '1', deviceName: 'TV', deviceId: 'dev-1' }),
})

// Picking the VobSub stores it on the part, Plex turns the burn down, and the SRT it had goes back.
const refusal = await plex.getPlaybackInfo('7', { SubtitleStreamIndex: 3, EnableDirectPlay: false }).then(() => null, (e) => e)
assert.ok(refusal, 'the refused burn rejects')
assert.equal(refusal.refused, true)
assert.equal(refusal.reason, why, 'the toast gets the transcode text alone')
assert.equal(refusal.message, `${general} ${why}`, 'the error screen gets both')
assert.deepEqual(puts, ['103', '102'])

// Without a pick the part's own subtitle is burned and nothing was stored, so nothing goes back.
puts.length = 0
movie.Media[0].Part[0].Stream[2].selected = false
movie.Media[0].Part[0].Stream[3].selected = true
await assert.rejects(plex.getPlaybackInfo('7', { EnableDirectPlay: false }), (e) => e.refused === true)
assert.deepEqual(puts, [])

// Subtitles off is an explicit pick that plays.
const off = await plex.getPlaybackInfo('7', { SubtitleStreamIndex: -1, EnableDirectPlay: false })
assert.equal(off.MediaSources[0].DefaultSubtitleStreamIndex, -1)
assert.deepEqual(puts, ['0'])

// A refusal that has nothing to do with a burn leaves the stored pick alone.
puts.length = 0
refuseAll = true
await assert.rejects(plex.getPlaybackInfo('7', { SubtitleStreamIndex: 2, EnableDirectPlay: false }), (e) => e.refused === true)
assert.deepEqual(puts, ['102'])
console.log('plexBurnRefused ok')
