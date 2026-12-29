// Self-check for engineSubtitleStyle.js: node src/pages/Player/engineSubtitleStyle.check.mjs
import assert from 'node:assert/strict'
import { register } from 'node:module'

register(
  'data:text/javascript,' +
    encodeURIComponent(`export async function resolve(spec, ctx, next) {
  if (spec.startsWith('.') && !/\\.m?js$/.test(spec)) return next(spec + '.js', ctx)
  return next(spec, ctx)
}`)
)

const { engineSubtitleStyles, engineClearance } = await import('./engineSubtitleStyle.js')
const { defaultSettings: defaults } = await import('../../context/defaultSettings.js')
const near = (value, wanted) => assert.ok(Math.abs(value - wanted) < 0.01, `${value} is not ${wanted}`)
const whole = { top: 0, height: 1 }

// The page's 44 pixels out of 1080, as a line of text in a picture 720 lines tall.
const [plain, second] = engineSubtitleStyles({ ...defaults }, false, whole)
near(plain.size, (44 * 1.2 * 720) / 1080)
assert.equal(plain.color, 0xffffffff)
assert.equal(plain.outlineColor, 0xff000000)
assert.equal(plain.boxed, false)
// The page keeps the text's box a tenth of the screen off its bottom edge, and its last line sits a bit above that.
near(plain.margin, ((108 + 8 + 4.4) * 720) / 1080)
assert.ok(second.margin > 0 && second.margin < plain.margin, 'the second margin is the gap to the first track')

// In a wide picture the black bar takes up part of the way, and the text keeps its size on the screen.
const wide = { top: 0.128, height: 0.744 }
const [inWide] = engineSubtitleStyles({ ...defaults }, false, wide)
near(inWide.size * wide.height, plain.size)
near(inWide.margin, 12 / 1080 / wide.height * 720)

// The overlay's opacity goes into every color, and a box stands in for the outline and the shadow.
const [boxed] = engineSubtitleStyles({ ...defaults, subtitleOpacity: 50, subtitleBackground: 60, subtitleDropShadow: true, subtitleColor: '#ffff00' }, false, whole)
assert.equal(boxed.color, 0x80ffff00)
assert.equal(boxed.boxed, true)
assert.equal(boxed.backColor, 0x4d000000)
assert.equal(boxed.blur, 0)

// The second track moves both of them by its offset, and takes its own size and color.
const [moved, other] = engineSubtitleStyles({ ...defaults, secondarySubtitleOffset: defaults.secondarySubtitleOffset + 10, secondarySubtitleSize: 30, secondarySubtitleColor: '#00ff00' }, true, whole)
near(moved.margin - plain.margin, 72)
near(other.size, (30 * 1.2 * 720) / 1080)
assert.equal(other.color, 0xff00ff00)

// What the controls cover of the screen, as a share of the picture above the black bar.
near(engineClearance(0.2, whole), 0.2)
near(engineClearance(0.2, wide), (0.2 - 0.128) / 0.744)
assert.equal(engineClearance(0.1, wide), 0)
console.log('engineSubtitleStyle ok')
