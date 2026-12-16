// Self-check for themeSpec.js: node src/theme/themeSpec.check.mjs
import assert from 'node:assert/strict'
import { parseThemeSpec } from './themeSpec.js'

const COLOR_KEYS = [
  'background', 'onBackground', 'surface', 'onSurface', 'surfaceVariant', 'scrim', 'accent', 'onAccent',
  'buttonNormal', 'buttonFocused', 'buttonDisabled', 'buttonActive', 'onButtonNormal', 'onButtonFocused',
  'onButtonDisabled', 'inputBackground', 'inputFocused', 'inputBorder', 'inputBorderFocused', 'rangeTrack',
  'rangeProgress', 'rangeThumb', 'seekbarBuffered', 'badgeBackground', 'onBadge', 'badgeUnplayed', 'badgeWatched',
  'recordingActive', 'recordingScheduled',
]
const base = (extra = {}) => ({
  id: 'check_theme',
  displayName: 'Check',
  colors: Object.fromEntries(COLOR_KEYS.map((k) => [k, '#FF112233'])),
  borders: {
    cardBorder: { color: '#00000000', width: 1 },
    chipBorder: { color: '#FF445566', width: 1 },
    focusBorder: { color: '#FF00A4DC', width: 2 },
    cardRadius: 8,
    chipRadius: 999,
    chipBackground: '#1F8EC8F0',
  },
  ...extra,
})

// Version 1 with nothing optional reads every version 2 field at its default.
const v1 = parseThemeSpec(base())
assert.equal(v1.schemaVersion, 1)
assert.equal(v1.colors.accentSecondary, v1.colors.accent)
assert.equal(v1.colors.card, null)
assert.equal(v1.navSurface, 'solid')
assert.deepEqual(v1.card, { focusScale: null, focusEffect: 'ring' })
assert.equal(v1.layout, null)
assert.equal(v1.author, '')
assert.equal(v1.bodyFontFamily, null)
assert.equal(v1.accentTitles || v1.edgeGlow || v1.outlinePanels || v1.isGlass || v1.isPixel, false)

// Version 2 fields.
const v2 = parseThemeSpec(base({
  schemaVersion: 2,
  author: ' Someone ',
  bodyFontFamily: 'NeonPulseBody',
  accentTitles: true,
  edgeGlow: true,
  outlinePanels: true,
  navSurface: 'translucent',
  card: { focusScale: 1.1, focusEffect: 'glow' },
  layout: { tv: { sidebarStyle: 'reel' } },
  colors: { ...base().colors, accentSecondary: '#00E5FF', card: '#FF161E34' },
}))
assert.equal(v2.schemaVersion, 2)
assert.equal(v2.author, 'Someone')
assert.equal(v2.bodyFontFamily, 'NeonPulseBody')
assert.equal(v2.accentTitles && v2.edgeGlow && v2.outlinePanels, true)
assert.equal(v2.navSurface, 'translucent')
assert.equal(v2.transparentNavbarSurface, false)
assert.deepEqual(v2.card, { focusScale: 1.1, focusEffect: 'glow' })
assert.deepEqual(v2.layout, { tv: { sidebarStyle: 'reel' } })
assert.equal(v2.colors.accentSecondary, '#FF00E5FF')
assert.equal(v2.colors.card, '#FF161E34')

// The version 1 flag reads as a transparent nav, and a transparent or glass nav sets the flag.
assert.equal(parseThemeSpec(base({ transparentNavbarSurface: true })).navSurface, 'transparent')
assert.equal(parseThemeSpec(base({ schemaVersion: 2, navSurface: 'glass' })).transparentNavbarSurface, true)

// Flags count only when exactly true.
const strings = parseThemeSpec(base({ isGlass: 'false', isPixel: 'true', transparentNavbarSurface: 1, edgeGlow: 'yes' }))
assert.equal(strings.isGlass, false)
assert.equal(strings.isPixel, false)
assert.equal(strings.transparentNavbarSurface, false)
assert.equal(strings.edgeGlow, false)

// A bad optional field is ignored, never the theme.
const sloppy = parseThemeSpec(base({
  schemaVersion: 2,
  textGlow: 'glow',
  navColorCycle: ['#nothex'],
  navSurface: 'frosted',
  card: { focusScale: 2, focusEffect: 'sparkle' },
  layout: ['not', 'an', 'object'],
  semantic: { statusAvailable: 'green', mediaTypeBadgeMovie: '#FF010203' },
  book: { accent: 12, placeholderPalette: ['#zz'] },
  colors: { ...base().colors, error: 'red', card: 'blue', accentSecondary: '#12' },
  borders: { ...base().borders, focusGlow: 'soft', navBorder: { color: 'none' } },
}))
assert.deepEqual(sloppy.textGlow, [])
assert.deepEqual(sloppy.navColorCycle, [])
assert.equal(sloppy.navSurface, 'solid')
assert.deepEqual(sloppy.card, { focusScale: null, focusEffect: 'ring' })
assert.equal(sloppy.layout, null)
assert.equal(sloppy.semantic.statusAvailable, '#FF22C55E')
assert.equal(sloppy.semantic.mediaTypeBadgeMovie, '#FF010203')
assert.equal(sloppy.book.accent, '#FF32B9E8')
assert.equal(sloppy.book.placeholderPalette.length, 10)
assert.equal(sloppy.colors.error, null)
assert.equal(sloppy.colors.card, null)
assert.equal(sloppy.colors.accentSecondary, sloppy.colors.accent)
assert.deepEqual(sloppy.borders.focusGlow, [])
assert.equal(sloppy.borders.navBorder, null)

// Four corners stay apart.
const corners = parseThemeSpec(base({ borders: { ...base().borders, cardRadius: { topLeft: 12, topRight: 12, bottomLeft: 4, bottomRight: 4 } } }))
assert.deepEqual(corners.borders.cardRadius, { topLeft: 12, topRight: 12, bottomRight: 4, bottomLeft: 4 })

// Required fields and versions still refuse.
assert.throws(() => parseThemeSpec(base({ schemaVersion: 3 })), /schemaVersion/)
assert.throws(() => parseThemeSpec(base({ schemaVersion: 0 })), /schemaVersion/)
assert.throws(() => parseThemeSpec(base({ schemaVersion: '2' })), /schemaVersion/)
assert.throws(() => parseThemeSpec(base({ schemaVersion: true })), /schemaVersion/)
assert.throws(() => parseThemeSpec(base({ schemaVersion: 1.5 })), /schemaVersion/)
assert.throws(() => parseThemeSpec(base({ id: 'Upper' })), /id/)
assert.throws(() => parseThemeSpec(base({ id: 'a' })), /id/)
assert.throws(() => parseThemeSpec(base({ id: 'x'.repeat(41) })), /id/)
assert.throws(() => parseThemeSpec(base({ colors: { ...base().colors, accent: undefined } })), /colors.accent/)
assert.throws(() => parseThemeSpec(base({ borders: undefined })), /borders/)

console.log('themeSpec ok')
