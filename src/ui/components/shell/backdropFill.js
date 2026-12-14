// What BackdropLayer draws when the canvas's clear can stand in for its layers (ui/clearFill.js),
// with no imports so its check runs in node. `fill`: the backdrop covers the screen and nothing plays
// under it. `flat`: the page color under the scrim, opaque. `picture`: a picture is in the layers.
// `cover`: the picture fills the screen. Gives the clear color (null keeps the canvas transparent and
// the quads drawn), the picture's tint, and whether the scrim quad still draws.
import { hex2 } from '../../themeColor.js'

export const backdropFill = ({ fill, flat, picture, cover, bg, scrim }) => {
  const none = { clear: null, tint: '#ffffffff', scrim: true }
  if (!fill || !flat) return none
  if (!picture) return { clear: flat, tint: '#ffffffff', scrim: false }
  // A black scrim over a full-screen picture is the picture darkened by its alpha; a colored one
  // adds its own color, which a tint can't, so it keeps its quad.
  const a = parseInt(scrim.slice(7, 9) || 'ff', 16) / 255
  if (cover && scrim.slice(1, 7).toLowerCase() === '000000')
    return { clear: flat, tint: '#' + hex2(255 * (1 - a)).repeat(3) + 'ff', scrim: false }
  return { clear: bg, tint: '#ffffffff', scrim: true }
}
