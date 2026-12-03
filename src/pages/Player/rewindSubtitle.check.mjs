// Self-check for Subtitles on Short Rewind in initialSubtitle.js: node src/pages/Player/rewindSubtitle.check.mjs
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

registerHooks({
  resolve(spec, ctx, next) {
    if ((spec.startsWith('.') || spec.startsWith('file:')) && !/\.(m?js|json)$/.test(spec)) spec += '.js'
    return next(spec, ctx)
  },
  load(url, ctx, next) {
    if (url.endsWith('/services/subtitlePrefs.js'))
      return { format: 'module', shortCircuit: true, source: 'export const getItemSubtitlePref = async () => undefined; export const getSeriesSubtitlePref = async () => null' }
    return next(url, ctx)
  },
})
const { rewindSeek, rewindSubtitle } = await import('./initialSubtitle.js')

// Only a rewind of more than 0 and up to 30 s brings subtitles up.
assert.equal(rewindSeek(100, 90, null), 'show')
assert.equal(rewindSeek(100, 70, null), 'show', '30 s is still short')
assert.equal(rewindSeek(100, 69.9, null), null, 'over 30 s is not')
assert.equal(rewindSeek(100, 100, null), null)
assert.equal(rewindSeek(100, 110, null), null, 'a skip forward is not a rewind')
// While they're up, until the spot the rewind started from.
assert.equal(rewindSeek(95, 85, 100), null, 'another short rewind keeps them up')
assert.equal(rewindSeek(95, 98, 100), null, 'a skip that stays short of the start keeps them up')
assert.equal(rewindSeek(95, 100, 100), 'end', 'reaching the start ends them')
assert.equal(rewindSeek(95, 60, 100), 'end', 'a long rewind ends them')

const streams = [
  { index: 2, language: 'eng', isForced: true, isTextBased: true },
  { index: 3, language: 'eng', isImageBased: true, codec: 'pgssub' },
  { index: 4, language: 'eng', isTextBased: true, codec: 'subrip' },
  { index: 5, language: 'spa', isTextBased: true, codec: 'subrip' },
  { index: 6, language: 'eng', isBurnIn: true, codec: 'dvdsub' },
]
const prefs = { subtitleLanguage: 'eng', subtitleMode: 'none' }
// The ranking puts PGS first when the player draws it, and never a forced or burned-in track.
assert.equal(rewindSubtitle(streams, prefs, null).index, 3)
assert.equal(rewindSubtitle(streams, { ...prefs, enablePgsRendering: false }, null).index, 4, 'no image track without PGS rendering')
assert.equal(rewindSubtitle(streams, { ...prefs, enablePgsRendering: false }, 4).index, 5, 'the secondary track is left alone')
assert.equal(rewindSubtitle(streams, { ...prefs, subtitleLanguage: 'spa' }, null).index, 5, 'the subtitle language decides first')
assert.equal(rewindSubtitle([streams[0], streams[4]], prefs, null), null, 'nothing usable is no track')
assert.equal(rewindSubtitle([], prefs, null), null)

console.log('rewindSubtitle ok')
