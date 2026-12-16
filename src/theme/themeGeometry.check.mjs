// Theme geometry: node --conditions=browser src/theme/themeGeometry.check.mjs
// Each built-in draws the card focus, nav fills and detail scrims it drew before. A community theme's
// card, navSurface, scrim and font values come out as SCHEMA.md says, and so does Neon Pulse in purple
// with a glass nav and a glowing card focus. A built-in pick writes its named focus color.
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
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
const { theme, navSurfaceFill, navSurfacePanel } = await import('../ui/theme.js')
const text = await import('../ui/text.js')
const { FONTS, fontOnDemand, rendererFonts, themeFonts } = await import('../ui/fonts.js')
const { builtInFocusColor, registerStoreTheme, resolveThemeById } = await import('./themeRegistry.js')
const { parseThemeSpec } = await import('./themeSpec.js')
const { homeLook } = await import('../ui/components/home/look.js')
const { getAccentColorOptions } = await import('../pages/Settings/settingsOptions.js')
const { alphaHex } = await import('../ui/themeColor.js')
const { previewPalette } = await import('../ui/components/previews/palette.js')

const use = (id, extra) => {
  settings.update({ visualTheme: 'moonfin', customThemeId: id, focusBorderColor: '', navbarColor: 'gray', navbarOpacity: 50, cardFocusZoom: true, ...extra })
  return theme()
}
const BUILT_INS = ['moonfin', 'neon_pulse', 'glass', '8bit_hero']
const GRAY = '#6b728080'
const CLEAR = '#00000000'
// The fixed backings Tabline, Reel and Mosaic drew before.
const BACKINGS = ['#000000bf', '#00000059', '#08090bf5', '#08090be0']
// The scrim alphas the detail styles draw at, for the blur settings a user can pick.
const SCRIM_ALPHAS = [0, 0.16, 0.32, 0.4, 0.64, 0.8, 0.5, 0.75, 1]

// Glass and 8-bit Hero draw their focus glow around every focused card.
const GLOWS = ['glass', '8bit_hero']

// What the built-ins drew when ui/theme.js, home/look.js, TopBar.jsx and the detail styles' black
// scrims had these values fixed.
const before = (id, t) => {
  const spec = resolveThemeById(id)
  return {
    focusRing: 4,
    cardScale: 1.05,
    cardGlow: GLOWS.includes(id) ? t.cardGlow : [],
    navFill: spec.transparentNavbarSurface ? CLEAR : GRAY,
    navOverlay: GRAY,
    pillFill: spec.isGlass ? '#ffffff14' : spec.transparentNavbarSurface ? CLEAR : GRAY,
    pillBorder: spec.isGlass ? { w: 1, color: '#ffffff1f' } : t.navBorder,
    backings: BACKINGS,
    mosaic: t.background,
  }
}
const now = (t) => {
  const home = homeLook(settings.all())
  return {
    focusRing: home.focusRing,
    cardScale: home.focusScale,
    cardGlow: home.cardGlow,
    navFill: t.navFill,
    navOverlay: t.navOverlay,
    // TopBar.jsx and the mini player: a glass theme or surface frosts the pill, and navBorder wins
    // over the glass hairline.
    pillFill: t.navPill.fill,
    pillBorder: t.navPill.border,
    backings: BACKINGS.map(t.navPanel),
    mosaic: t.navPanel(t.background),
  }
}

// Built-in parity. Moonfin and 8-bit Hero are solid, Neon Pulse and Glass transparent.
const SURFACES = { moonfin: 'solid', neon_pulse: 'transparent', glass: 'transparent', '8bit_hero': 'solid' }
for (const id of BUILT_INS) {
  const t = use(id)
  assert.equal(t.id, id)
  assert.equal(t.navSurface, SURFACES[id], `${id} navSurface`)
  assert.equal(t.cardFocusScale, null, `${id} focusScale`)
  assert.equal(t.cardFocusEffect, GLOWS.includes(id) ? 'glow' : 'ring', `${id} focusEffect`)
  assert.equal(t.cardGlow.length > 0, GLOWS.includes(id), `${id} glow`)
  assert.deepEqual(now(t), before(id, t), id)
  // The card ring is 4px for every built-in's width (2, 1.4, 2 and 3).
  assert.equal(t.focusRing, 4)
  // A built-in pick writes its named focus color, the one its focus border already has.
  const named = builtInFocusColor(id)
  assert.equal(named, t.focus.slice(0, 7), `${id} named focus color`)
  assert.ok(getAccentColorOptions().some((o) => o.value === named), `${id} focus color is a picker value`)
  assert.equal(use(id, { focusBorderColor: named }).focus, t.focus)
}
assert.equal(builtInFocusColor('dracula'), undefined)
// Settings' live preview draws the same top pill, so Glass frosts there too.
for (const id of BUILT_INS) {
  const t = use(id)
  assert.deepEqual(previewPalette(settings.all()).navPill, t.navPill, `${id} preview pill`)
}
assert.equal(use('glass').navPill.fill, '#ffffff14')
assert.deepEqual(BUILT_INS.map((id) => use(id).navPill.square), [false, false, false, true])

// Detail scrims take the scrim's RGB at each site's own alpha. Moonfin's is black, so it draws what
// the hardcoded black did. The others now tint their detail scrims with their scrim RGB.
const SCRIM_RGB = { moonfin: '0, 0, 0', neon_pulse: '11, 4, 32', glass: '6, 8, 16', '8bit_hero': '26, 28, 44' }
for (const id of BUILT_INS) {
  const t = use(id)
  assert.equal(t.scrimRgb, SCRIM_RGB[id], `${id} scrim rgb`)
  for (const a of SCRIM_ALPHAS) assert.equal(t.scrimA(a), t.scrim.slice(0, 7) + alphaHex(a))
}
const moonfin = use('moonfin')
for (const a of SCRIM_ALPHAS) assert.equal(moonfin.scrimA(a), `#000000${alphaHex(a)}`)

// Fonts: the built-ins keep their faces and only 8-bit Hero's pixel face draws at 0.6.
const scales = () => [text.fontScale(text.displayFont()), text.fontScale(text.uiFont())]
use('moonfin')
assert.deepEqual(scales(), [1, 1])
use('8bit_hero')
assert.deepEqual(scales(), [0.6, 0.6])
assert.equal(text.uiFont('regular'), 'eightbit')

// A community theme: Moonfin's fields with the ones under test changed.
const MOONFIN = resolveThemeById('moonfin')
const community = (id, extra, borders) => {
  const spec = parseThemeSpec(JSON.parse(JSON.stringify({ ...MOONFIN, id, displayName: id, ...extra, borders: { ...MOONFIN.borders, ...borders } })))
  registerStoreTheme(spec)
  return spec
}

// navSurface: solid is the Navbar Color at its opacity, translucent the same at 70 percent of that
// alpha, transparent no fill and glass the frosted fill. A version 1 transparent flag reads as
// transparent. The drawers keep their backing for solid and transparent.
community('nav_solid', { navSurface: 'solid' })
community('nav_translucent', { navSurface: 'translucent' })
community('nav_transparent', { navSurface: 'transparent' })
community('nav_glass', { navSurface: 'glass' })
community('nav_flag', { schemaVersion: 1, transparentNavbarSurface: true, navSurface: undefined })
const NAV = {
  nav_solid: { fill: GRAY, glass: false, overlay: GRAY, tabline: '#000000bf', reel: '#08090bf5' },
  nav_translucent: { fill: '#6b72805a', glass: false, overlay: '#6b72805a', tabline: '#00000086', reel: '#08090bac' },
  nav_transparent: { fill: CLEAR, glass: false, overlay: GRAY, tabline: '#000000bf', reel: '#08090bf5' },
  nav_glass: { fill: '#ffffff14', glass: true, overlay: '#777d8a80', tabline: '#141414bf', reel: '#1c1d1ff5' },
  nav_flag: { fill: CLEAR, glass: false, overlay: GRAY, tabline: '#000000bf', reel: '#08090bf5' },
}
for (const id of Object.keys(NAV)) {
  const t = use(id)
  const want = NAV[id]
  assert.deepEqual(
    { fill: t.navFill, glass: t.navGlass, overlay: t.navOverlay, tabline: t.navPanel('#000000bf'), reel: t.navPanel('#08090bf5') },
    want,
    id,
  )
}
// The user's Navbar Color and Opacity carry through every surface.
assert.equal(use('nav_translucent', { navbarColor: 'purple', navbarOpacity: 100 }).navFill, '#4a148cb3')
assert.equal(navSurfaceFill('solid', '#4a148cff'), '#4a148cff')
assert.equal(navSurfacePanel('glass', '#00000000'), '#14141400')

// navBorder draws on the top pill whenever it's set, over a glass theme's own hairline.
community('nav_glass_border', { navSurface: 'glass' }, { navBorder: { color: '#FF9B30FF', width: 2 } })
const glassBorder = use('nav_glass_border')
assert.deepEqual(now(glassBorder).pillBorder, { w: 2, color: '#9b30ffff' })
assert.equal(now(use('nav_glass')).pillBorder.color, '#ffffff1f')

// card.focusScale replaces the 5 percent while Focus Expansion is on, and nothing grows with it off.
community('card_scale', { card: { focusScale: 1.1 } })
use('card_scale')
const home = homeLook(settings.all())
assert.equal(home.zoom, true)
assert.equal(home.focusScale, 1.1)
assert.equal(theme().cardFocusScale, 1.1)
use('card_scale', { cardFocusZoom: false })
assert.equal(homeLook(settings.all()).zoom, false)
community('card_scale_bad', { card: { focusScale: 1.3 } })
use('card_scale_bad')
assert.equal(homeLook(settings.all()).focusScale, 1.05)

// card.focusEffect glow draws the theme's focusGlow around the focused card, ring draws none.
const glowSpec = community('card_glow', { card: { focusEffect: 'glow' } }, { focusGlow: [{ color: '#80FF0000', blurRadius: 10, spreadRadius: 1 }] })
assert.deepEqual(use('card_glow').cardGlow, [{ color: '#ff000080', x: 0, y: 0, blur: 10, spread: 1 }])
assert.deepEqual(homeLook(settings.all()).cardGlow, use('card_glow').cardGlow)
assert.equal(glowSpec.card.focusEffect, 'glow')
community('card_ring', { card: { focusEffect: 'ring' } }, { focusGlow: [{ color: '#80FF0000', blurRadius: 10 }] })
assert.deepEqual(use('card_ring').cardGlow, [])

// The card ring is max(4, round(width * 4 / 3)) on this canvas.
for (const [w, ring] of [[1, 4], [2, 4], [3, 4], [3.4, 5], [4.5, 6], [6, 8]]) {
  community(`ring_${String(w).replace('.', '_')}`, {}, { focusBorder: { color: '#FFFFFFFF', width: w } })
  assert.equal(use(`ring_${String(w).replace('.', '_')}`).focusRing, ring, `width ${w}`)
}

// colors.scrim's RGB tints every detail scrim, at each site's own alpha.
community('tinted_scrim', { colors: { ...MOONFIN.colors, scrim: '#B3102030' } })
const tinted = use('tinted_scrim')
assert.equal(tinted.scrimA(0.5), '#10203080')
assert.equal(tinted.scrimRgb, '16, 32, 48')

// Fonts: ArchivoNarrow works as fontFamily or bodyFontFamily, and its atlases load when text first asks.
community('archivo', { fontFamily: 'ArchivoNarrow' })
use('archivo')
assert.equal(text.uiFont('regular'), 'archivo-narrow')
assert.equal(text.uiFont('medium'), 'archivo-narrow-medium')
assert.equal(text.uiFont('bold'), 'archivo-narrow-bold')
assert.equal(text.fontFor('Hello', 'bold'), 'archivo-narrow-bold')
// A glyph its atlas lacks draws with its canvas twin.
assert.equal(text.fontFor('Ā', 'regular'), 'archivo-narrow-web')
assert.equal(text.displayFont('bold'), 'archivo-narrow-bold')
assert.equal(text.themeSpacing(), 0)
assert.deepEqual(scales(), [1, 1])
assert.deepEqual(text.faceMetrics('archivo-narrow-medium-web'), { asc: 1.035, desc: 0.312, sdfAsc: 1.035, shift: 0 })
assert.equal(text.cssShift(24, 'archivo-narrow-bold'), 0)
assert.deepEqual(themeFonts('ArchivoNarrow'), [])
const launched = rendererFonts(false).map((f) => f.fontFamily)
for (const face of ['archivo-narrow', 'archivo-narrow-medium', 'archivo-narrow-bold']) {
  assert.ok(!launched.includes(face), face)
  assert.equal(fontOnDemand(face).fontFamily, face)
}
assert.equal(fontOnDemand('archivo-narrow-web'), null)
for (const face of ['archivo-narrow-web', 'archivo-narrow-medium-web', 'archivo-narrow-bold-web']) assert.ok(FONTS.some((f) => f.family === face), face)
community('archivo_body', { fontFamily: 'NeonPulseDisplay', bodyFontFamily: 'ArchivoNarrow' })
use('archivo_body')
assert.equal(text.uiFont('regular'), 'archivo-narrow')
assert.equal(text.displayFont('bold'), 'neon-display-bold')
// The 0.6 scale goes only to text set in the pixel face, titles or body.
const { dialogTitleLook, rowLook, settingsFaces } = await import('../ui/components/settings/faces.js')
community('pixel_body', { bodyFontFamily: 'EightBitHero' })
use('pixel_body')
assert.deepEqual(scales(), [0.6, 0.6])
community('pixel_titles', { fontFamily: 'EightBitHero', bodyFontFamily: 'ArchivoNarrow' })
use('pixel_titles')
assert.deepEqual(scales(), [0.6, 1])
assert.equal(settingsFaces(false, 'Store').titleSize, 36.73 * 0.6)
assert.equal(settingsFaces(true, 'Store').titleSize, 36.73)
assert.equal(settingsFaces(false, '映画').titleSize, 36.73)
assert.equal(dialogTitleLook('映画').size, 30.05)
community('pixel_body_only', { fontFamily: 'NeonPulseDisplay', bodyFontFamily: 'EightBitHero' })
use('pixel_body_only')
assert.deepEqual(scales(), [1, 0.6])
assert.equal(settingsFaces(false, 'Store').sectionSize, 20.03 * 0.6)
assert.equal(settingsFaces(true, 'Store').bubbleSize, 18.37)
assert.equal(rowLook(true), null)
community('unknown_font', { fontFamily: 'Comic Sans' })
use('unknown_font')
assert.equal(text.uiFont('regular'), 'roboto')
assert.equal(text.uiFont('bold'), 'roboto-bold')

// Neon Pulse but purple, with a glass nav and a glowing card focus.
const NEON = resolveThemeById('neon_pulse')
registerStoreTheme(
  parseThemeSpec(
    JSON.parse(
      JSON.stringify({
        ...NEON,
        id: 'purple_neon',
        displayName: 'Purple Neon',
        colors: { ...NEON.colors, accent: '#FF9B30FF' },
        navSurface: 'glass',
        card: { focusEffect: 'glow' },
      }),
    ),
  ),
)
const purple = use('purple_neon')
assert.equal(purple.navSurface, 'glass')
assert.equal(purple.accent, '#9b30ffff')
assert.deepEqual(now(purple), {
  focusRing: 4,
  cardScale: 1.05,
  cardGlow: [
    { color: '#ff2e9299', x: 0, y: 0, blur: 8, spread: 0.5 },
    { color: '#00e5ff66', x: 0, y: 0, blur: 5, spread: 0 },
  ],
  navFill: '#ffffff14',
  navOverlay: '#777d8a80',
  pillFill: '#ffffff14',
  pillBorder: { w: 1, color: '#ff2e92cc' },
  backings: ['#141414bf', '#14141459', '#1c1d1ff5', '#1c1d1fe0'],
  mosaic: '#1f1832ff',
})
// Neon's own stays transparent with a plain ring.
const neon = use('neon_pulse')
assert.equal(neon.navFill, CLEAR)
assert.deepEqual(neon.cardGlow, [])

console.log('themeGeometry ok')
