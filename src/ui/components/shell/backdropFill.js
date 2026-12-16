// Which of BackdropLayer's full-screen layers the canvas's clear can paint instead (`clear`), and what
// is left to draw. A black scrim only darkens the picture, which a tint on the picture does too.
import { hex2 } from '../../themeColor.js'

const WHITE = '#ffffffff'

export const backdropFill = ({ fill, flat, picture, cover, bg, scrim }) => {
  if (!fill) return { clear: null, tint: WHITE, scrim: true }
  if (!picture) return { clear: flat, tint: WHITE, scrim: false }
  if (cover && scrim.slice(1, 7) === '000000') {
    return { clear: flat, tint: '#' + hex2(255 - parseInt(scrim.slice(7, 9), 16)).repeat(3) + 'ff', scrim: false }
  }
  return { clear: bg, tint: WHITE, scrim: true }
}
