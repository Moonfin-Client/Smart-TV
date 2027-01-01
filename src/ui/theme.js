// The active theme as renderer colors ('#rrggbbaa'), resolved from visualTheme or customThemeId, the
// OLED crush, the focus color setting and the navbar color and opacity.
import { batch, createComputed, createRoot, createSignal, on, untrack } from 'solid-js'
import { resolveThemeById, isBuiltInThemeId, getAvailableThemes, getPreviewTheme, registerStoreTheme, removeStoreTheme, setPreviewTheme } from '../theme/themeRegistry.js'
import { isValidHexColor, relativeLuminance, contrastRatio, MIN_BUTTON_CONTRAST } from '../theme/themeSpec.js'
import { parseExternalTheme } from '../theme/externalTheme.js'
import { resolveOverlayColor } from '../theme/overlayColors.js'
import { applyOledMode } from '../utils/oledMode.js'
import { getFromStorage, saveToStorage } from '../services/storage.js'
import * as settings from '../state/settings.js'
import { getStore } from '../state/store.js'

import { hex2, lc, rgba, rgbTriplet, shadowColor } from './themeColor.js'

export { lc, rgba, shadowColor }

// The fill and edge of the details pages' facts panel, an accent outline over a clear fill where the theme asks for one.
export const factsPanel = () => {
  const t = theme()
  return t.outlinePanels ? { color: rgba(t.background, 0.25), bw: 1.2, bc: t.accentA(0.95) } : { color: t.os(0.03), bw: 1, bc: t.os(0.06) }
}

// Ink for text on a fill, black on a bright one and white on a dim one (themeSpec's inkOn).
const inkOn = (argb, a) => (relativeLuminance(argb) > 0.179 ? rgba('#000000', a) : rgba('#ffffff', a))
// Core's grid button takes black ink once Flutter's brightness estimate reads the fill as light.
const focusInk = (lum) => (lum + 0.05) * (lum + 0.05) > 0.15
// Two '#rrggbb' colors close enough in RGB to read as one.
const alike = (a, b) => [1, 3, 5].reduce((d, i) => d + (parseInt(a.slice(i, i + 2), 16) - parseInt(b.slice(i, i + 2), 16)) ** 2, 0) < 60 * 60

// An '#AARRGGBB' color laid over an opaque one, as an opaque '#FFRRGGBB'.
const over = (fg, bg) => {
  const a = parseInt(fg.slice(1, 3), 16) / 255
  const ch = (i) => hex2(parseInt(fg.slice(i, i + 2), 16) * a + parseInt(bg.slice(i, i + 2), 16) * (1 - a))
  return '#FF' + ch(3) + ch(5) + ch(7)
}

// The fill the renderer draws for glass, since it can't blur what's behind.
const GLASS_FILL = rgba('#ffffff', 0.08)
const alphaOf = (color) => parseInt(color.slice(7, 9) || 'ff', 16)

// A bar's own fill ('#rrggbbaa') for a theme's navSurface, from its solid fill.
export const navSurfaceFill = (surface, solid) => {
  if (surface === 'translucent') return solid.slice(0, 7) + hex2(alphaOf(solid) * 0.7)
  if (surface === 'transparent') return '#00000000'
  return surface === 'glass' ? GLASS_FILL : solid
}

// The backing a nav drawer or Tabline draws behind its labels, so they read over the page. Solid and
// transparent keep it as it is, translucent draws it at 70 percent and glass frosts it.
export const navSurfacePanel = (surface, color) => {
  if (surface === 'translucent') return color.slice(0, 7) + hex2(alphaOf(color) * 0.7)
  if (surface !== 'glass') return color
  const ch = (i) => hex2(parseInt(color.slice(i, i + 2), 16) * 0.92 + 255 * 0.08)
  return '#' + ch(1) + ch(3) + ch(5) + color.slice(7, 9)
}

// The top pill's fill, border ({ w, color } or null) and corners for a theme spec over its solid nav
// fill. A glass theme or surface frosts the pill instead of tinting it, and since the renderer can't
// blur what's behind, that's the frosted fill and a hairline. The theme's navBorder wins over the
// hairline, and a pixel theme squares the pill off.
export const navPillLook = (spec, solid) => {
  const glass = spec.isGlass || spec.navSurface === 'glass'
  const b = spec.borders.navBorder
  return {
    fill: glass ? GLASS_FILL : navSurfaceFill(spec.navSurface, solid),
    border: b ? { w: b.width, color: lc(b.color) } : glass ? { w: 1, color: rgba('#ffffff', 0.12) } : null,
    square: !!spec.isPixel,
  }
}

const corners = (r) => [r.topLeft, r.topRight, r.bottomRight, r.bottomLeft]

const shadows = (list) =>
  (list || []).map((s) => ({ color: lc(s.color), x: s.offsetX || 0, y: s.offsetY || 0, blur: s.blurRadius || 0, spread: s.spreadRadius || 0 }))

export const activeThemeId = (s) => {
  const preview = getPreviewTheme()
  if (preview) return preview.id
  const custom = s.customThemeId
  if (custom && getAvailableThemes()[custom]) return custom
  return isBuiltInThemeId(s.visualTheme) ? s.visualTheme : 'moonfin'
}

let cacheKey = null
let cached = null
let catalog = 0

// The settings build() reads. theme() only tells its readers when one of these changes, since nearly
// everything on screen reads it. themeFocus.check.mjs fails when build() reads one that isn't here.
export const THEME_KEYS = ['visualTheme', 'customThemeId', 'oledMode', 'navbarColor', 'navbarOpacity', 'focusBorderColor']
const [look, setLook] = createSignal(0)
const repaint = () => setLook((n) => n + 1)
createRoot(() => createComputed(on(THEME_KEYS.map((key) => () => settings.get(key)), repaint, { defer: true })))

export const build = (s) => {
  const theme = applyOledMode(resolveThemeById(activeThemeId(s)), s.oledMode)
  const c = theme.colors
  const b = theme.borders
  const os = (a) => lc(c.onSurface, a)
  const ob = (a) => lc(c.onBackground, a)
  // Label ink on a status fill: the theme's onSurface, or black/white when that would be too faint (like buttonInk).
  const inkFor = (fill) => (contrastRatio(fill, c.onSurface) >= MIN_BUTTON_CONTRAST ? lc(c.onSurface) : inkOn(fill, 0.92))
  const overlay = resolveOverlayColor(s.navbarColor)
  const navOpacity = (s.navbarOpacity == null ? 50 : s.navbarOpacity) / 100
  const navSolid = lc('#FF' + overlay.slice(1), navOpacity)
  // A previewed theme shows its own focus color, as picking it would: a built-in pick writes its
  // named color, which is the one its focus border has.
  const ownFocus = !!getPreviewTheme()
  const focus = isValidHexColor(s.focusBorderColor) && !ownFocus ? lc(s.focusBorderColor) : lc(b.focusBorder.color)
  const buttonInk =
    contrastRatio(c.buttonFocused, c.onButtonFocused) >= MIN_BUTTON_CONTRAST ? lc(c.onButtonFocused) : inkOn(c.buttonFocused, 0.92)
  // Label ink on a buttonActive fill laid over the page: onAccent where it reads at 3:1, else black or white.
  // Built-ins keep onAccent, since Moonfin's white on its cyan is only 2.86:1.
  const activeFill = over(c.buttonActive, over(c.background, '#FF000000'))
  const activeReads = isBuiltInThemeId(theme.id) || contrastRatio(over(c.onAccent, activeFill), activeFill) >= MIN_BUTTON_CONTRAST
  const activeInk = activeReads ? lc(c.onAccent) : inkOn(activeFill, 1)
  const cycle = theme.navColorCycle.map((x) => lc(x))
  return {
    id: theme.id,
    isGlass: theme.isGlass,
    isPixel: theme.isPixel,
    fontFamily: theme.fontFamily,
    bodyFontFamily: theme.bodyFontFamily,
    transparentNavbarSurface: theme.transparentNavbarSurface,
    accentTitles: theme.accentTitles,
    edgeGlow: theme.edgeGlow,
    outlinePanels: theme.outlinePanels,
    navSurface: theme.navSurface,
    // How much a focused card grows, or null for each card's own growth.
    cardFocusScale: theme.card.focusScale,
    cardFocusEffect: theme.card.focusEffect,
    textGlow: shadows(theme.textGlow),
    // The glow a title in the accent wears when the theme glows its display text.
    titleGlow: theme.textGlow.length ? { color: lc(c.accent, 0.35), x: 0, y: 0, blur: 8 } : null,
    oled: s.oledMode === 'subtle' || s.oledMode === 'vivid' ? s.oledMode : '',

    // A light theme's ink would vanish on a fill that stays dark, so such a fill gives way to the theme's own.
    isLight: relativeLuminance(c.background) > 0.179,
    darkFill: (fixed, themed = lc(c.background)) => (relativeLuminance(c.background) > 0.179 ? themed : fixed),

    background: lc(c.background),
    // The background as an opaque page, and as the "r, g, b" a baked fade blends into.
    page: lc(over(c.background, '#FF000000')),
    pageRgb: rgbTriplet(lc(over(c.background, '#FF000000'))),
    // surfaceVariant as it looks over the page, for a fill that has to be opaque.
    variantOnPage: lc(over(c.surfaceVariant, over(c.background, '#FF000000'))),
    surfaceOnPage: lc(over(c.surface, over(c.background, '#FF000000'))),
    onBackground: lc(c.onBackground),
    surface: lc(c.surface),
    onSurface: lc(c.onSurface),
    surfaceVariant: lc(c.surfaceVariant),
    scrim: lc(c.scrim),
    // The scrim's color at a site's own alpha, and as the "r, g, b" a baked scrim layer takes.
    scrimA: (a) => rgba(lc(c.scrim), a),
    scrimRgb: rgbTriplet(lc(c.scrim)),
    accent: lc(c.accent),
    accentA: (a) => lc(c.accent, a),
    accentSecondary: lc(c.accentSecondary),
    accentSecondaryA: (a) => lc(c.accentSecondary, a),
    onAccent: lc(c.onAccent),
    buttonNormal: lc(c.buttonNormal),
    buttonFocused: lc(c.buttonFocused),
    buttonDisabled: lc(c.buttonDisabled),
    buttonActive: lc(c.buttonActive),
    onButtonActive: activeInk,
    onButtonNormal: lc(c.onButtonNormal),
    onButtonFocused: buttonInk,
    onButtonDisabled: lc(c.onButtonDisabled),
    inputBackground: lc(c.inputBackground),
    inputFocused: lc(c.inputFocused),
    inputBorder: lc(c.inputBorder),
    inputBorderFocused: lc(c.inputBorderFocused),
    rangeTrack: lc(c.rangeTrack),
    rangeProgress: lc(c.rangeProgress),
    rangeThumb: lc(c.rangeThumb),
    seekbarBuffered: lc(c.seekbarBuffered),
    badgeBackground: lc(c.badgeBackground),
    onBadge: lc(c.onBadge),
    badgeUnplayed: lc(c.badgeUnplayed),
    badgeWatched: lc(c.badgeWatched),
    recordingActive: lc(c.recordingActive),
    recordingScheduled: lc(c.recordingScheduled),
    error: lc(c.error || '#FFCF6679'),
    // A card's own fill, the theme's surface when it doesn't set one.
    card: lc(c.card || c.surface),
    status: {
      available: lc(theme.semantic.statusAvailable),
      requested: lc(theme.semantic.statusRequested),
      pending: lc(theme.semantic.statusPending),
      downloading: lc(theme.semantic.statusDownloading),
      error: lc(theme.semantic.statusError),
      movie: lc(theme.semantic.mediaTypeBadgeMovie),
      show: lc(theme.semantic.mediaTypeBadgeShow),
    },
    // The book screens' own colors, as the theme's '#AARRGGBB'.
    book: theme.book,
    statusInk: {
      available: inkFor(theme.semantic.statusAvailable),
      downloading: inkFor(theme.semantic.statusDownloading),
    },

    textPrimary: lc(c.onBackground),
    textSecondary: os(0.7),
    textMuted: os(0.45),
    os,
    ob,

    // Focus: the ring color (the Focus Color setting wins over the theme's), its width, and the
    // theme's glow, as a list of { color, x, y, blur, spread } (empty for most themes).
    focus,
    // Ink on a Focus Color fill, black or onSurface as Core's grid button picks it.
    onFocus: focusInk(relativeLuminance('#FF' + focus.slice(1, 7))) ? '#000000ff' : lc(c.onSurface),
    // The Focus Color as a ring on or beside an accent mark. Where the two match, as on Moonfin, the
    // ring takes the page's ink so it still shows.
    focusOnAccent: alike(focus, lc(c.accent)) ? lc(c.onBackground) : focus,
    focusWidth: b.focusBorder.width,
    // A focused card's ring, Core's max(3, width) on this canvas. That's 4px for every built-in.
    focusRing: Math.max(4, Math.round((b.focusBorder.width * 4) / 3)),
    // The theme's glow around a focused card, for a card.focusEffect of glow.
    cardGlow: theme.card.focusEffect === 'glow' ? shadows(b.focusGlow) : [],
    // The focus ring an edge-glow theme draws where others draw a fixed one, in the focus color: twice
    // the theme's width on this canvas, in whole pixels.
    edgeRingW: Math.round(b.focusBorder.width * 2),
    focusGlow: shadows(b.focusGlow),
    cardRadius: b.cardRadius.topLeft,
    chipRadius: b.chipRadius.topLeft,
    // Every card corner, as the renderer's [topLeft, topRight, bottomRight, bottomLeft].
    cardRadii: corners(b.cardRadius),
    chipBackground: lc(b.chipBackground),
    chipBorder: { w: b.chipBorder.width, color: lc(b.chipBorder.color) },
    cardBorder: { w: b.cardBorder.width, color: lc(b.cardBorder.color) },
    navBorder: b.navBorder ? { w: b.navBorder.width, color: lc(b.navBorder.color) } : null,

    // The nav. A bar's fill (the top pill, Atlas and the mini player) follows the theme's navSurface
    // from the Navbar Color at the Navbar Opacity. The classic sidebar's drawer backs onto that color
    // and the other drawers onto their own (navPanel). A glass theme or surface frosts the top pill
    // and the mini player (navPill). Then the resting item color (onSurface at 60 percent, or the
    // theme's per-slot cycle), and the focused fill and ink.
    navOverlay: navSurfacePanel(theme.navSurface, navSolid),
    navFill: navSurfaceFill(theme.navSurface, navSolid),
    navGlass: theme.isGlass || theme.navSurface === 'glass',
    navPill: navPillLook(theme, navSolid),
    navPanel: (color) => navSurfacePanel(theme.navSurface, color),
    navItem: os(0.6),
    navCycle: cycle,
    navSlot: (slot) => (cycle.length ? cycle[(slot - 1) % cycle.length] : os(0.6)),
    navFocusFill: lc(c.onSurface),
    navFocusInk: inkOn(c.onSurface, 0.92),
    navActiveSide: lc(c.accent, 0.24),
    navActiveTop: lc(c.accent, 0.28),
  }
}

// A box-shadow ({ color, x, y, blur, spread }) as the renderer's shadow shader props. The shader fades
// a shadow across the spread box's edge over the blur, within half a percent of Chrome's Gaussian,
// and the patched shader draws none under the node's own box. Put it on a clear node under the box
// it glows around, with the box's own size and radius. A box much smaller than its blur glows a
// little stronger than in CSS. Each comes back as { key, shadow }.
export const glowShadow = (s, i = 0) => ({
  key: `${i}:${s.color}`,
  shadow: { color: shadowColor(s.color), x: s.x, y: s.y, blur: s.blur, spread: s.spread },
})

// The resolved tokens for the current settings, rebuilt only when a setting they're made from changes.
export const theme = () => {
  look()
  const s = untrack(settings.all)
  if (cached === null || cached._catalog !== catalog || (s !== cacheKey && THEME_KEYS.some((key) => s[key] !== cacheKey[key]))) {
    cached = build(s)
    cached._catalog = catalog
  }
  cacheKey = s
  return cached
}

// The theme's colors as one string, for a page that redraws only when they change.
export const themeColorKey = () => {
  const t = theme()
  return [t.id, t.oled, t.focus, t.accent, t.background, t.surface, t.onSurface].join('|')
}

// Repaints with the theme list as it is now, after a theme was added, removed or edited under its id,
// and lays text out again once a theme's face has loaded.
export const noteThemesChanged = () => {
  catalog++
  batch(() => {
    repaint()
    const st = getStore()
    if (st) st.settingsVersion = st.settingsVersion + 1
  })
}

// Draws [spec]'s looks without saving anything, until it's called with null.
export const previewTheme = (spec) => {
  setPreviewTheme(spec)
  noteThemesChanged()
}

// A Theme Store theme is kept as its raw JSON, so it's validated again on the next launch.
export const saveStoreTheme = async (raw) => {
  const spec = parseExternalTheme(raw)
  registerStoreTheme(spec)
  const existing = (await getFromStorage('storeThemes')) || {}
  existing[spec.id] = raw
  await saveToStorage('storeThemes', existing)
  return spec
}

export const deleteStoreTheme = async (id) => {
  const existing = (await getFromStorage('storeThemes')) || {}
  delete existing[id]
  await saveToStorage('storeThemes', existing)
  removeStoreTheme(id)
  // The empty pick syncs, or the next pull would bring the id back and save the theme again.
  if (settings.get('customThemeId') === id && !getAvailableThemes()[id]) settings.set('customThemeId', '')
  noteThemesChanged()
}

// The Theme Store themes saved on this TV. The server's themes come with the sign-in (state/serverThemes.js).
export const loadSavedThemes = async () => {
  const stored = await getFromStorage('storeThemes').catch(() => null)
  if (stored && typeof stored === 'object') {
    Object.keys(stored).forEach((k) => {
      try {
        registerStoreTheme(parseExternalTheme(stored[k]))
      } catch (e) {
        // A malformed theme is skipped.
      }
    })
  }
  noteThemesChanged()
}

// The classic sidebar's rail, collapsed and open.
export const SIDEBAR_W = 78
export const SIDEBAR_OPEN_W = 280

// Where the nav sits, for pages that offset their content for it:
// - navOnLeft(): the nav is a sidebar, so Left at a page's left edge hands focus to it, and Up at
//   the top edge doesn't. With a top bar it's the other way around.
// - sideNavRoom(): 'rail' for the classic sidebar (a 78px rail down the whole left edge),
//   'control' for Reel and Mosaic (a small control at the top left until they open), null for a
//   top bar. Each page picks its own padding for these.
const pick = (s, key) => (s ? s[key] : settings.get(key))
export const navOnLeft = (s) => pick(s, 'navbarPosition') === 'left'
export const sideNavRoom = (s) => {
  if (!navOnLeft(s)) return null
  const style = pick(s, 'sidebarStyle')
  return style === 'reel' || style === 'mosaic' ? 'control' : 'rail'
}

// The default theme's fixed colors, for callers that don't follow the active theme.
export const colors = {
  accent: '#00a4dc',
}
