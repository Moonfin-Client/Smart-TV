import { theme } from '../../theme.js'
import { hex } from '../../color.js'

// The round toolbar button the Genres and Favorites screens share, as a ChromeControl.
export const roundButton = (id, icon, x, y, ms, extra) => {
  const t = theme()
  return {
    id, group: 'toolbar', kind: 'button', x, y, w: 52, h: 52, r: 26, ms, zoom: 1.12,
    base: t.os(0.08), fill: t.accentA(0.3), ring: true, ringBorder: { w: 1, color: hex(t.focus) },
    icon, ix: 13, iy: 13, isz: 26, iconOff: t.onSurface, inkOn: t.onSurface, iconAlpha: 1,
    next: { down: 'out' },
    ...extra,
  }
}
