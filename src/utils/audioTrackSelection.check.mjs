// Self-check for audioTrackSelection.js: node src/utils/audioTrackSelection.check.mjs
import assert from 'node:assert/strict'
import { register } from 'node:module'

register(
  'data:text/javascript,' +
    encodeURIComponent(`export async function resolve(spec, ctx, next) {
  if (spec.startsWith('.') && !/\\.m?js$/.test(spec)) return next(spec + '.js', ctx)
  return next(spec, ctx)
}`)
)

const { selectPreferredAudioStream } = await import('./audioTrackSelection.js')

const frenchFilmStreams = [
  { index: 2, language: 'pol', title: 'Polish AC3 5.1', channels: 6, isDefault: true, isOriginal: false },
  { index: 3, language: 'fre', title: 'French DTS-HD MA 5.1', channels: 6, isDefault: false, isOriginal: true },
  { index: 4, language: 'fre', title: 'French AC3 5.1', channels: 6, isDefault: false, isOriginal: true },
  { index: 5, language: 'eng', title: 'Komentarz reżysera', channels: 2, isDefault: false, isOriginal: false }
]

// originallanguage prefers IsOriginal over IsDefault and English commentary.
assert.equal(
  selectPreferredAudioStream(frenchFilmStreams, {
    audioLanguage: 'originallanguage',
    originalLanguage: 'fr'
  })?.index,
  3
)

// When no stream is flagged isOriginal, falls back to item originalLanguage metadata.
const unflagged = frenchFilmStreams.map((s) => ({ ...s, isOriginal: false }))
assert.equal(
  selectPreferredAudioStream(unflagged, {
    audioLanguage: 'OriginalLanguage',
    originalLanguage: 'fr'
  })?.index,
  3
)

// Falls through to fallbackAudioLanguage when neither isOriginal nor originalLanguage matches.
assert.equal(
  selectPreferredAudioStream(unflagged, {
    audioLanguage: 'originallanguage',
    fallbackAudioLanguage: 'pol'
  })?.index,
  2
)

// preferDefaultAudioTrack still takes precedence when explicitly enabled.
assert.equal(
  selectPreferredAudioStream(frenchFilmStreams, {
    audioLanguage: 'originallanguage',
    originalLanguage: 'fr',
    preferDefaultAudioTrack: true
  })?.index,
  2
)
