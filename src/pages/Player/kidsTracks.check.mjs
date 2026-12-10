// Self-check for Kids Mode's words and language picks: node --conditions=browser src/pages/Player/kidsTracks.check.mjs
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { stubUnloadable } from '../../../scripts/stubUnloadable.mjs'

stubUnloadable()
registerHooks({
  load(url, ctx, next) {
    if (url.endsWith('/services/subtitlePrefs.js'))
      return { format: 'module', shortCircuit: true, source: 'export const getItemSubtitlePref = async () => undefined; export const getSeriesSubtitlePref = async () => null' }
    return next(url, ctx)
  },
})
const { kidsSubtitle } = await import('./initialSubtitle.js')
const { kidsAudioChoices } = await import('../../utils/audioTrackSelection.js')
const { languageOwnName } = await import('../Settings/settingsOptions.js')

const subtitles = [
  { index: 3, language: 'jpn' },
  { index: 4, language: 'eng', isForced: true },
  { index: 5, language: 'eng' },
  { index: 6, language: 'spa' },
]
const settings = { audioLanguage: 'eng', subtitleLanguage: 'spa', fallbackSubtitleLanguage: '' }
const pick = (spoken, app = 'en', prefs = settings) => kidsSubtitle(subtitles, spoken, app, prefs, null)?.index ?? null

assert.equal(pick('eng'), 5, 'the voices win when the home speaks that language')
assert.equal(pick('jpn'), 6, 'the profile language wins when the voices are foreign')
const french = { ...settings, subtitleLanguage: 'fra' }
assert.equal(pick('jpn', 'en', french), 5, 'the app language comes last, skipping the forced track')
assert.equal(pick('jpn', 'de', french), null, 'nothing when no track matches the home')
assert.equal(kidsSubtitle(subtitles, 'eng', 'en', settings, 5)?.index ?? null, 6, 'the secondary track is left out')

const audio = [
  { index: 1, language: 'jpn' },
  { index: 2, language: 'eng' },
  { index: 3, language: 'eng', title: 'Commentary' },
  { index: 4, language: 'jpn' },
]
assert.deepEqual(kidsAudioChoices(audio).map((c) => c.index), [1, 2], 'one track per language, without commentary')
assert.deepEqual(kidsAudioChoices([{ index: 1, language: 'eng' }, { index: 2, language: 'en' }]), [], 'nothing to choose with one language')

assert.equal(languageOwnName('eng'), 'English')
assert.equal(languageOwnName('spa'), 'Español')
assert.equal(languageOwnName('ger'), 'Deutsch')

console.log('kidsTracks ok')
