// Focus inks and the theme color key: node --conditions=browser src/ui/themeFocus.check.mjs
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { fileURLToPath } from 'node:url'
import { stubUnloadable } from '../../scripts/stubUnloadable.mjs'

stubUnloadable()
const storage = fileURLToPath(new URL('../services/storage.js', import.meta.url))
registerHooks({
  load(url, ctx, next) {
    if (url.startsWith('file:') && fileURLToPath(url) === storage) {
      return { format: 'module', shortCircuit: true, source: 'export const getFromStorage = async () => null\nexport const saveToStorage = async () => true' }
    }
    return next(url, ctx)
  },
})

const settings = await import('../state/settings.js')
const { THEME_KEYS, build, theme, themeColorKey } = await import('./theme.js')
const { createComputed, createRoot } = await import('solid-js')
const use = (id, focusBorderColor = '') => {
  settings.update({ visualTheme: id, customThemeId: id, focusBorderColor })
  return theme()
}

// Moonfin's and Neon Pulse's Focus Color is their accent, so a ring on an accent mark takes the page's ink.
let t = use('moonfin')
assert.equal(t.focus, t.accent)
assert.equal(t.focusOnAccent, t.onBackground)
t = use('neon_pulse')
assert.equal(t.focus, t.accent)
assert.equal(t.focusOnAccent, t.onBackground)
assert.notEqual(t.focusOnAccent, t.accent)
// Glass rings in white, which already stands apart from its blue accent.
t = use('glass')
assert.equal(t.focusOnAccent, t.focus)
// A Focus Color set apart from the accent is kept.
t = use('moonfin', '#ff9800')
assert.equal(t.focusOnAccent, '#ff9800ff')

// Core's grid button reads Moonfin's cyan as dark, so its ink is white. A bright orange takes black.
assert.equal(use('moonfin').onFocus, '#ffffffff')
assert.equal(use('moonfin', '#ff9800').onFocus, '#000000ff')
assert.equal(use('moonfin', '#ffffff').onFocus, '#000000ff')

// A setting the theme isn't made from leaves theme() and its readers alone. A theme change moves both.
const before = use('moonfin')
const key = themeColorKey()
let runs = 0
let ownRuns = 0
createRoot(() => {
  createComputed(() => (theme(), runs++))
  createComputed(() => (settings.get('homeRowsStyle'), ownRuns++))
})
settings.update({ homeRowsSpacing: 'compact' })
assert.equal(theme(), before)
assert.equal(themeColorKey(), key)
assert.deepEqual([runs, ownRuns], [1, 1], 'an unrelated setting wakes neither')
settings.update({ homeRowsStyle: 'classic' })
assert.deepEqual([runs, ownRuns], [1, 2], 'get() follows its own key')
for (const [k, v] of [['visualTheme', 'glass'], ['customThemeId', 'glass'], ['focusBorderColor', '#123456'], ['oledMode', 'vivid'], ['navbarColor', 'teal'], ['navbarOpacity', 71]]) {
  const was = [runs, theme()]
  settings.update({ [k]: v })
  assert.equal(runs, was[0] + 1, k + ' wakes the theme')
  assert.notEqual(theme(), was[1], k + ' rebuilds the theme')
}
const read = new Set()
build(new Proxy({ ...settings.all() }, { get: (all, k) => (read.add(k), all[k]) }))
assert.deepEqual([...read].filter((k) => THEME_KEYS.indexOf(k) < 0), [], 'THEME_KEYS holds every setting build() reads')
settings.update({ oledMode: '', navbarColor: 'black', navbarOpacity: 50 })
use('neon_pulse')
assert.notEqual(themeColorKey(), key)
use('moonfin', '#ff9800')
assert.notEqual(themeColorKey(), key)

console.log('themeFocus ok')
