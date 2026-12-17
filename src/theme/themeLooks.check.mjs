// The built-in looks come from theme fields, not ids: node --conditions=browser src/theme/themeLooks.check.mjs
// Each built-in draws what the id checks drew before, and a community copy of Neon Pulse with a purple
// accent gets Neon's look in purple.
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { stubUnloadable } from '../../scripts/stubUnloadable.mjs'

stubUnloadable()
const storage = fileURLToPath(new URL('../services/storage.js', import.meta.url))
registerHooks({
  load(url, ctx, next) {
    if (url.startsWith('file:') && fileURLToPath(url) === storage) {
      return { format: 'module', shortCircuit: true, source: 'export const getFromStorage = async () => null; export const saveToStorage = async () => true' }
    }
    return next(url, ctx)
  },
})

const settings = await import('../state/settings.js')
const { theme } = await import('../ui/theme.js')
const text = await import('../ui/text.js')
const { themeFonts } = await import('../ui/fonts.js')
const { registerStoreTheme, resolveThemeById } = await import('./themeRegistry.js')
const { parseThemeSpec } = await import('./themeSpec.js')
const { homeLook } = await import('../ui/components/home/look.js')
const { dialogTitleLook, settingsFaces } = await import('../ui/components/settings/faces.js')
const { libraryChrome } = await import('../ui/components/library/libraryChrome.js')

const asked = []
text.onThemeFonts((name) => asked.push(name))
const use = (id) => {
  settings.update({ visualTheme: id, customThemeId: id, focusBorderColor: '' })
  return theme()
}

// What the id checks in text.js, faces.js, home/look.js, TopBar.jsx and MiniPlayer.jsx drew before
// this moved to fields.
const OLD_FACES = {
  neon_pulse: { regular: 'neon-body', bold: 'neon-body-bold', display: 'neon-display-bold' },
  '8bit_hero': { regular: 'eightbit', bold: 'eightbit', display: 'eightbit' },
}
const oldLook = (id, t) => {
  const neon = id === 'neon_pulse'
  const faces = OLD_FACES[id] || { regular: 'roboto', bold: 'roboto-bold', display: 'roboto-bold' }
  return {
    title: neon ? t.accent : t.onSurface,
    secondary: neon ? t.onSurface : t.os(0.6),
    bodyFont: faces.regular,
    boldFont: faces.bold,
    titleFont: faces.display,
    textGlow: neon,
    edgeGlow: neon,
    bodySpacing: neon ? 0.6 : 0,
    titleSpacing: neon ? 0.4 : 0,
    textScale: t.isPixel ? 0.6 : 1,
    glass: id === 'glass',
    dialogTitle: { color: neon ? t.accent : null, spacing: neon ? 0.4 : 0, size: t.isPixel ? 30.05 * 0.6 : 30.05, glow: neon },
    sectionSpacing: neon ? 0.6 : 2,
  }
}
const newLook = (t) => {
  const home = homeLook(settings.all())
  const dialog = dialogTitleLook('Sort')
  return {
    title: home.title,
    secondary: home.secondary,
    bodyFont: text.uiFont('regular'),
    boldFont: text.uiFont('bold'),
    titleFont: text.displayFont('bold'),
    textGlow: !!t.titleGlow && !!settingsFaces(false).titleShadow,
    edgeGlow: t.edgeGlow,
    bodySpacing: text.themeSpacing(),
    titleSpacing: text.displaySpacing(),
    textScale: text.fontScale(text.uiFont()),
    glass: t.isGlass,
    dialogTitle: { color: dialog.color, spacing: dialog.spacing, size: dialog.size, glow: !!dialog.shadow },
    sectionSpacing: settingsFaces(false).sectionSpacing,
  }
}

// The font atlases load by the names the active theme sets text in, never by its id.
const FONT_ASKS = { moonfin: [], neon_pulse: ['NeonPulseBody', 'NeonPulseDisplay'], glass: [], '8bit_hero': ['EightBitHero'] }
for (const id of ['moonfin', 'neon_pulse', 'glass', '8bit_hero']) {
  const t = use(id)
  assert.equal(t.id, id)
  const before = asked.length
  assert.deepEqual(newLook(t), oldLook(id, t), id)
  assert.deepEqual(asked.slice(before).sort(), FONT_ASKS[id], `${id} font atlases`)
}
assert.deepEqual(themeFonts('NeonPulseBody').map((f) => f.fontFamily), ['neon-body', 'neon-body-bold'])
assert.deepEqual(themeFonts('NeonPulseDisplay').map((f) => f.fontFamily), ['neon-display', 'neon-display-bold'])
assert.deepEqual(themeFonts('EightBitHero').map((f) => f.fontFamily), ['eightbit'])
assert.deepEqual(themeFonts('neon_pulse'), [])

// Neon Pulse but purple: Neon's fields as a community theme with a purple accent.
const neon = use('neon_pulse')
const neonLook = { home: homeLook(settings.all()), dialog: dialogTitleLook('Sort'), chrome: libraryChrome({ style: 'classic', title: 'Films', titleFont: 'x', count: 3, show: true, ms: 0 }) }
const NEON_SPEC = resolveThemeById('neon_pulse')
const purpleSpec = parseThemeSpec(JSON.parse(JSON.stringify({ ...NEON_SPEC, id: 'neon_purple', displayName: 'Neon Purple', colors: { ...NEON_SPEC.colors, accent: '#FF9B30FF' } })))
registerStoreTheme(purpleSpec)
const purple = use('neon_purple')
assert.equal(purple.id, 'neon_purple')
const chrome = libraryChrome({ style: 'classic', title: 'Films', titleFont: 'x', count: 3, show: true, ms: 0 })
const home = chrome.controls.find((c) => c.id === 'home')
const neonHome = neonLook.chrome.controls.find((c) => c.id === 'home')
assert.equal(neonLook.home.title, '#ff2e92ff')
assert.equal(homeLook(settings.all()).title, '#9b30ffff')
assert.equal(neon.titleGlow.color, '#ff2e9259')
assert.equal(purple.titleGlow.color, '#9b30ff59')
assert.equal(neonLook.dialog.color, '#ff2e92ff')
assert.equal(dialogTitleLook('Sort').color, '#9b30ffff')
assert.equal(neonHome.fill, '#ff2e9226')
assert.equal(home.fill, '#9b30ff26')
assert.equal(neonLook.chrome.texts.find((x) => x.k === 'title').color, '#ff2e92ff')
assert.equal(chrome.texts.find((x) => x.k === 'title').color, '#9b30ffff')
assert.equal(neon.accentA(0.4), '#ff2e9266')
assert.equal(purple.accentA(0.4), '#9b30ff66')
// Everything that isn't the accent stays Neon's: the cyan second color, the faces, the spacing and
// the glow and title switches.
assert.equal(purple.accentSecondary, neon.accentSecondary)
assert.equal(purple.accentSecondary, '#00e5ffff')
assert.equal(home.inkOn, neonHome.inkOn)
const purpleLook = newLook(purple)
const neonOld = oldLook('neon_pulse', neon)
for (const k of ['secondary', 'bodyFont', 'boldFont', 'titleFont', 'textGlow', 'edgeGlow', 'bodySpacing', 'titleSpacing', 'textScale', 'glass', 'sectionSpacing']) {
  assert.deepEqual(purpleLook[k], neonOld[k], k)
}

// A selected tab's label on buttonActive: the built-ins keep onAccent, and a catalog theme whose onAccent
// vanishes on its fill gets black or white, as a copy of Moonfin does. Dracula's dark onAccent reads on
// its pink, so it stays.
for (const id of ['moonfin', 'neon_pulse', 'glass', '8bit_hero']) assert.equal(use(id).onButtonActive, use(id).onAccent, id)
const fixture = (name) => parseThemeSpec(JSON.parse(readFileSync(new URL(`./fixtures/good/${name}.theme.json`, import.meta.url), 'utf8')))
const INKS = { bluesneyplus: '#ffffffff', midnight: '#ffffffff', purplier: '#ffffffff', fixture_moonfin: '#000000ff', dracula: '#282a36ff' }
for (const [id, ink] of Object.entries(INKS)) {
  registerStoreTheme(fixture(id))
  assert.equal(use(id).onButtonActive, ink, id)
}

console.log('themeLooks ok')
