// The colors every preview draws with, read from the settings being looked at (a picker's tried
// value included), as '#rrggbbaa'. Radii are [topLeft, topRight, bottomRight, bottomLeft] for `rounded`.
import { resolveThemeById } from '../../../theme/themeRegistry.js'
import { isValidHexColor } from '../../../theme/themeSpec.js'
import { resolveOverlayColor } from '../../../theme/overlayColors.js'
import { applyOledMode } from '../../../utils/oledMode.js'
import { activeThemeId, navPillLook, navSurfaceFill, navSurfacePanel } from '../../theme.js'
import { lc, hex2 } from '../../themeColor.js'

// The color's own alpha is dropped for [a].
const withAlpha = (hex, a) => lc(hex).slice(0, 7) + hex2(Math.round(a * 1000) / 1000 * 255)

const corners = (r) => (r ? [r.topLeft, r.topRight, r.bottomRight, r.bottomLeft] : [0, 0, 0, 0])

let lastKey = null
let lastSpec = null
let last = null

export const previewPalette = (s) => {
  const id = activeThemeId(s)
  const key = [id, s.oledMode, s.focusBorderColor, s.navbarColor, s.navbarOpacity].join('|')
  // A server theme edited under the same id is a new spec.
  const spec = resolveThemeById(id)
  if (key === lastKey && spec === lastSpec && last) return last
  const theme = applyOledMode(spec, s.oledMode)
  const c = theme.colors
  const b = theme.borders
  const navbarHex = resolveOverlayColor(s.navbarColor) || '#6B7280'
  const navbarOpacity = Math.min(100, Math.max(0, Number(s.navbarOpacity != null ? s.navbarOpacity : 50))) / 100
  const navbarOverlay = withAlpha(navbarHex, navbarOpacity)
  last = {
    background: lc(c.background),
    surface: lc(c.surface),
    onSurface: lc(c.onSurface),
    accent: lc(c.accent),
    rangeTrack: lc(c.rangeTrack),
    rangeProgress: lc(c.rangeProgress),
    rangeThumb: lc(c.rangeThumb),
    scrim: lc(c.scrim),
    onSurfaceA: (a) => withAlpha(c.onSurface, a),
    accentA: (a) => withAlpha(c.accent, a),
    surfaceA: (a) => withAlpha(c.surface, a),
    // The rail backs onto the navbar color, and the top bar fills by the theme's navSurface (ui/theme.js).
    // The top pill fills and borders as the real one does, frosted under glass.
    navbarRail: navSurfacePanel(theme.navSurface, navbarOverlay),
    navbarSurface: navSurfaceFill(theme.navSurface, navbarOverlay),
    navPill: navPillLook(theme, navbarOverlay),
    navBorder: b.navBorder ? { w: b.navBorder.width, color: lc(b.navBorder.color) } : null,
    cardRadius: corners(b.cardRadius),
    focusBorderColor: lc(isValidHexColor(s.focusBorderColor) ? s.focusBorderColor : b.focusBorder.color),
  }
  lastKey = key
  lastSpec = spec
  return last
}
