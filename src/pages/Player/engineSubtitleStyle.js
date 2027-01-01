// The subtitle settings as the Prismatic Engine draws them. The page draws on a screen 1080 pixels
// tall and the engine inside the picture, which it counts as 720 lines tall whatever its size.
import { overlayPlace, subtitleLook } from './subtitleCanvas.js'
import { getAssFontScale } from '../../utils/subtitleConstants.js'

// The engine goes by the height of a line of text, 1.2 times the size CSS goes by in Roboto.
const LINE_HEIGHT = 1.2
// The page's lines are 1.4 times the size apart, in a box padded by 8 with a gap of 8 to the next.
const spareBelow = (look) => 8 + 0.1 * look.size
const GAP = 8
const LOWEST = 12

const argb = (color, alpha) => {
  const [r, g, b, a] = color.match(/[\d.]+/g).map(Number)
  return Math.round(a * alpha * 255) * 0x1000000 + r * 0x10000 + g * 0x100 + b
}

// The first track's style and the second one's. picture is where the picture is on the screen, as
// shares of its height: {top, height}.
export const engineSubtitleStyles = (settings, secondOn, picture) => {
  const lines = (px) => (px / 1080 / picture.height) * 720
  const place = overlayPlace(settings, secondOn)
  const looks = [subtitleLook(settings, false), subtitleLook(settings, true)]
  const fromEdge = (picture.top + picture.height) * 1080 - place.bottom + spareBelow(looks[0])
  const margins = [Math.max(LOWEST, fromEdge), GAP + spareBelow(looks[0]) + spareBelow(looks[1])]
  return looks.map((look, i) => {
    const boxed = !/, 0\)$/.test(look.bg)
    const drop = boxed ? null : look.drop
    return {
      size: lines(look.size * LINE_HEIGHT),
      font: look.family,
      bold: look.bold,
      color: argb(look.color, place.alpha),
      outlineColor: argb(look.shadow, place.alpha),
      // Half again as wide as the page's, whose edge the blur around it widens.
      outline: lines(1.5 * look.stroke),
      boxed,
      backColor: argb(boxed ? look.bg : drop ? drop.color : 'rgba(0, 0, 0, 0)', place.alpha),
      shadow: lines(boxed ? spareBelow(look) : drop ? drop.offset : 0),
      // A CSS blur is twice the deviation the engine takes.
      blur: drop ? lines(drop.blur / 2) : 0,
      margin: lines(margins[i]),
      scriptScale: getAssFontScale(settings),
    }
  })
}

// How much of the picture's height, from its bottom, is covered by what covers this share of the screen's.
export const engineClearance = (cover, picture) => Math.min(1, Math.max(0, (picture.top + picture.height - 1 + cover) / picture.height))
