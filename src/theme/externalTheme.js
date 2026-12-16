// Checks a theme from the server or the Theme Store as it arrives, before themeSpec fills in defaults.
// The built-ins skip this, since their ids are the reserved ones.
import { CATALOGS, parse } from './screenLayout.js'
import { isBuiltInThemeId } from './themeRegistry.js'
import { parseThemeSpec } from './themeSpec.js'

const invalid = (field) => {
  throw new Error(`Invalid theme field: ${field}`)
}

const MAX_BYTES = 256 * 1024

export const parseExternalTheme = (raw) => {
  const spec = parseThemeSpec(raw)
  const json = JSON.stringify(raw)
  // The size in UTF-8 bytes, counted this way because older TVs have no TextEncoder.
  if (json.length > MAX_BYTES || (json.length > MAX_BYTES / 3 && encodeURIComponent(json).replace(/%../g, '.').length > MAX_BYTES)) invalid('size')
  if (isBuiltInThemeId(spec.id)) invalid('id')
  if (/<[^>]+>/.test(spec.displayName)) invalid('displayName')
  for (const key of Object.keys(spec.colors)) {
    const color = raw.colors[key]
    if (color != null && !/^#(?:[a-f0-9]{6}|[a-f0-9]{8})$/i.test(color)) invalid(`colors.${key}`)
  }
  if (raw.navSurface != null && raw.navSurface !== spec.navSurface) invalid('navSurface')
  if (raw.card && raw.card.focusScale != null && spec.card.focusScale === null) invalid('card.focusScale')
  for (const key of ['isGlass', 'isPixel', 'edgeGlow', 'outlinePanels', 'accentTitles', 'transparentNavbarSurface']) {
    if (raw[key] != null && typeof raw[key] !== 'boolean') invalid(key)
  }
  for (const scope of ['global', 'tv']) {
    const position = spec.layout && spec.layout[scope] && spec.layout[scope].navbarPosition
    if (position != null && !['top', 'left', 'bottom'].includes(position)) invalid(`layout.${scope}.navbarPosition`)
    for (const screen of Object.keys(CATALOGS)) {
      const trees = spec.screens && spec.screens[screen]
      if (!trees || !Object.prototype.hasOwnProperty.call(trees, scope)) continue
      const result = parse(trees[scope], CATALOGS[screen], `screens.${screen}.${scope}`)
      if (!result.root) invalid(result.errors.join('; '))
    }
  }
  return spec
}
