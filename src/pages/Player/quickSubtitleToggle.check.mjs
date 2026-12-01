// Self-check for resolveQuickToggleSubtitle: node src/pages/Player/quickSubtitleToggle.check.mjs
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

registerHooks({
  resolve(spec, ctx, next) {
    if ((spec.startsWith('.') || spec.startsWith('file:')) && !/\.(m?js|json)$/.test(spec)) spec += '.js'
    return next(spec, ctx)
  },
  load(url, ctx, next) {
    if (url.endsWith('/services/subtitlePrefs.js')) {
      return {
        format: 'module',
        shortCircuit: true,
        source: 'export const getItemSubtitlePref = async () => undefined; export const getSeriesSubtitlePref = async () => null;',
      }
    }
    return next(url, ctx)
  },
})

const { resolveQuickToggleSubtitle } = await import('./initialSubtitle.js')

const multi = [
  { index: 10, language: 'eng', codec: 'subrip', isForced: true },
  { index: 11, language: 'fra', codec: 'subrip' },
  { index: 12, language: 'eng', codec: 'subrip' },
  { index: 13, language: 'ita', codec: 'subrip' },
]

// 1. Configured subtitle language wins over fallback, UI, and audio.
assert.equal(
  resolveQuickToggleSubtitle(multi, { subtitleLanguage: 'ita', fallbackSubtitleLanguage: 'fra', uiLanguage: 'en-US' }, { language: 'eng' })?.index,
  13,
  'configured subtitle language wins',
)

// 2. Missing configured language falls back to fallbackSubtitleLanguage before UI and English.
const noIta = multi.filter((s) => s.language !== 'ita')
assert.equal(
  resolveQuickToggleSubtitle(noIta, { subtitleLanguage: 'ita', fallbackSubtitleLanguage: 'fra', uiLanguage: 'en-US' }, { language: 'eng' })?.index,
  11,
  'fallbackSubtitleLanguage beats UI and English when configured is absent',
)

// 3. Missing configured and fallback falls back to UI language before English.
assert.equal(
  resolveQuickToggleSubtitle(noIta, { subtitleLanguage: 'ita', uiLanguage: 'fr-FR' }, { language: 'eng' })?.index,
  11,
  'UI language beats English when configured is absent',
)

// 4. When UI language is also absent, falls back to active audio language.
const nonEng = [
  { index: 20, language: 'spa', codec: 'subrip' },
  { index: 21, language: 'jpn', codec: 'subrip' },
]
assert.equal(
  resolveQuickToggleSubtitle(nonEng, { subtitleLanguage: '', uiLanguage: 'de-DE' }, { language: 'jpn' })?.index,
  21,
  'active audio language wins when configured and UI are absent',
)

// 5. Forced track is used only when no full track exists; empty returns null.
assert.equal(resolveQuickToggleSubtitle([multi[0]], { subtitleLanguage: 'ita' })?.index, 10, 'forced-only fallback')
assert.equal(resolveQuickToggleSubtitle([], { subtitleLanguage: 'ita' }), null, 'empty returns null')

console.log('quickSubtitleToggle checks passed')
