// Values shared by the sign-in screens, the account switcher, the PIN gate and the keyboard, at
// 1920x1080, where one design point is 1.66957 px. Text in these screens sits 0.0918 x its size
// lower than the renderer puts it: the renderer centers Roboto's 1 em typo box in the line height,
// where CSS centers its 1.17 em hhea box.
import { untrack } from 'solid-js'
import { resolveThemeById } from '../../../theme/themeRegistry.js'
import { contrastRatio, inkOn, MIN_BUTTON_CONTRAST } from '../../../theme/themeSpec.js'
import { applyOledMode } from '../../../utils/oledMode.js'
import { hex } from '../../color.js'
import { activeThemeId, lc, rgba, theme } from '../../theme.js'
import * as settings from '../../../state/settings.js'
import { tier } from '../../tier.js'
import { isVega } from '../../../platform.js'
import { faceDy, textWidth as baseTextWidth } from '../../text.js'
import { spacedLength } from '../../letterSpacing.js'

export const DP = 1.66957

// The legacy tier drops the carousel slide, the pill fades and the keyboard glows. Fire TV drops the glows and the
// panel shadow too: the stick's GPU took about 250 ms a frame on the sign-in screens with them.
export const motion = !tier.legacy
export const glows = !tier.legacy && !isVega()

// The active theme's raw colors (#AARRGGBB), with OLED mode applied.
export const rawTheme = () => {
  // theme() wakes readers for every setting this reads.
  theme()
  const s = untrack(settings.all)
  return applyOledMode(resolveThemeById(activeThemeId(s)), s.oledMode)
}

// The Switch User screen's colors: the theme accent, white or the theme's own onSurface on the
// dark scrim, and a badge ink that reads on the accent.
export const switcherColors = () => {
  const c = rawTheme().colors
  const base = inkOn(c.onSurface) === '0, 0, 0' ? lc(c.onSurface) : '#ffffff'
  const badgeInk = contrastRatio(c.accent, c.onAccent) >= MIN_BUTTON_CONTRAST
    ? lc(c.onAccent)
    : (inkOn(c.accent) === '0, 0, 0' ? '#000000eb' : '#ffffffeb')
  return { accent: lc(c.accent), base: base.slice(0, 7), badgeInk }
}

// The Moonfin theme keeps the sign-in screens' own navy and dark inks, as in Core. Other themes draw them in their colors.
export const loginColors = () => {
  const t = theme()
  const own = t.id === 'moonfin'
  return {
    // Six digits, since the sign-in controls add their own alpha.
    accent: t.accent.slice(0, 7),
    base: t.onSurface.slice(0, 7),
    badgeInk: own ? '#04131a' : t.onAccent.slice(0, 7),
    page: own ? [0x0a0a0aff, 0x1a1a2eff, 0x16213eff] : [t.page, t.variantOnPage, t.surfaceOnPage].map(hex),
    card: own ? '#111528cc' : rgba(t.surface, 0.8),
    cardBorder: own ? { width: 1, color: hex('#ffffff33') } : { width: t.cardBorder.w, color: hex(t.cardBorder.color) },
    panel: own ? '#1d2130f0' : rgba(t.surface, 0.94),
    error: own ? '#ef4444' : t.status.requested,
  }
}

// One line's width from ui/text.js, an estimate until textReady() resolves.
export const textWidth = (str, size, weight = 'regular', spacing = 0) =>
  baseTextWidth(str, size, weight) + spacing * spacedLength(str)

// Where a paragraph breaks into lines at a width.
export const wrapLines = (str, size, weight, maxW) => {
  const words = String(str || '').split(/\s+/).filter(Boolean)
  const lines = []
  let line = ''
  words.forEach((word) => {
    const next = line ? `${line} ${word}` : word
    if (line && textWidth(next, size, weight) > maxW) {
      lines.push(line)
      line = word
    } else line = next
  })
  if (line) lines.push(line)
  return lines
}

// A theme with a face of its own (8-bit Hero, Neon Pulse) sets these screens in that face. Text
// placed for Roboto moves by the face's own line box, and Neon Pulse's body face carries 0.6px of
// letter spacing. Both are zero for Roboto.
export const themeDy = (size, font) => faceDy(size, false, font)
export const spacingFor = (font) => (/^neon-/.test(String(font || '')) ? 0.6 : 0)
