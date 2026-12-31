import { theme } from '../../theme.js'
import { cssShift, displayFont, displaySpacing, fontFor, fontScale, hasDisplayFace, textWidth as uiWidth, themeSpacing } from '../../text.js'
import { BUBBLE } from './look.js'
import { rowFont } from './rowFont.js'
import { spacedLength } from '../../letterSpacing.js'

// The faces a settings screen sets its text in under the active theme. The rows stay in Roboto
// (rowFont.js). A theme with a face of its own puts its display face on a screen's title and its
// body face on the section titles and value bubbles. A clean screen uses a NotoSans title and
// Roboto body. A theme's text glow lights the title, and the pixel face shrinks the text set in it to
// 60 percent in the same line boxes. Sizes here are in px.

// The shift that keeps text of [size] in [font] in the line box laid out for [base] px Roboto.
export const reDy = (base, size, font) => cssShift(size, font) - cssShift(base, 'roboto')

export const settingsFaces = (clean, title = '') => {
  const t = theme()
  const themed = !!(t.bodyFontFamily || t.fontFamily) && !clean
  const glow = t.textGlow.length ? t.textGlow.map((g) => ({ color: g.color, x: g.x, y: g.y, blur: g.blur })) : undefined
  const noto = (text) => (rowFont(text) === 'roboto-web' ? 'noto-sans-web' : 'noto-sans')
  const titleFace = clean ? noto(title) : t.fontFamily && rowFont(title) === 'roboto' ? displayFont(hasDisplayFace() ? 'bold' : 'regular') : rowFont(title)
  const bodyFace = (text) => (themed ? fontFor(text, 'bold') : rowFont(text, 'bold'))
  const titleSize = 36.73 * fontScale(titleFace)
  const bodyFontScale = fontScale(bodyFace(''))
  const sectionSize = 20.03 * bodyFontScale
  const bubbleSize = 18.37 * bodyFontScale
  return {
    title: titleFace,
    titleSize,
    titleDy: reDy(36.73, titleSize, titleFace),
    titleSpacing: clean ? 0 : displaySpacing(),
    titleShadow: clean ? undefined : glow,
    // The title stays onSurface under every theme, and only the glow changes.
    titleColor: null,
    section: bodyFace(''),
    sectionSize,
    sectionLH: 28.65,
    sectionSpacing: (themed && themeSpacing()) || 2,
    sectionDy: reDy(20.03, sectionSize, bodyFace('')),
    bubble: bodyFace,
    bubbleSize,
    bubbleSpacing: (themed && themeSpacing()) || 0.83,
    bubbleDy: (text) => reDy(18.37, bubbleSize, bodyFace(text)),
  }
}

// A picker's title takes the theme's display face, and a checklist's stays in Roboto. Both take
// the theme's accent titles and text glow. [size] is the Roboto size.
const titleLook = (text, size, themedFace) => {
  const t = theme()
  const font = themedFace && t.fontFamily && rowFont(text, 'bold') === 'roboto-bold' ? displayFont('bold') : rowFont(text, 'bold')
  const sized = size * fontScale(font)
  return {
    font,
    size: sized,
    dy: reDy(size, sized, font),
    spacing: displaySpacing(),
    shadow: t.textGlow.length ? t.textGlow.map((g) => ({ color: g.color, x: g.x, y: g.y, blur: g.blur })) : undefined,
    color: t.accentTitles ? t.accent : null,
  }
}
export const dialogTitleLook = (text) => titleLook(text, 30.05, true)
export const checklistTitleLook = (text) => titleLook(text, 30.05, false)

// Only the value bubble draws in the theme's face. The row itself stays in Roboto.
export const rowLook = (clean) => {
  const t = theme()
  if (clean || !(t.bodyFontFamily || t.fontFamily)) return null
  const size = BUBBLE.size * fontScale(fontFor('', 'bold'))
  return {
    // Rajdhani brings its own spacing, the other faces keep the bubble's.
    bubble: {
      width: (text) => uiWidth(text, size, 'bold') + (themeSpacing() ? 0 : BUBBLE.spacing * spacedLength(text)),
    },
  }
}
