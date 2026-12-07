// Self-check for the JPEG requests legacy engines make in helpers.js: node src/utils/jpegFormat.check.mjs
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

// helpers.js names its imports without extensions, which the bundler resolves and Node doesn't.
registerHooks({
  resolve(spec, ctx, next) {
    if (spec.startsWith('.') && !/\.(m?js|json)$/.test(spec)) spec += '.js'
    return next(spec, ctx)
  },
  load(url, ctx, next) {
    return next(url, url.endsWith('.json') ? { ...ctx, importAttributes: { type: 'json' } } : ctx)
  },
})
// Node has no createImageBitmap, so this runs as a legacy engine.
assert.equal(typeof createImageBitmap, 'undefined')
const { getImageUrl, jpegFormat } = await import('./helpers.js')

// Landscape art is always opaque, with or without an index.
assert.equal(jpegFormat('Backdrop'), 'Jpg')
assert.equal(jpegFormat('Backdrop/2'), 'Jpg')
assert.equal(jpegFormat('Thumb'), 'Jpg')
// A logo, clear art or disc keeps its transparency.
assert.equal(jpegFormat('Logo'), undefined)
assert.equal(jpegFormat('Art'), undefined)
assert.equal(jpegFormat('Disc'), undefined)
// Primary only for items whose Primary is a photo or cover art, never a channel's or studio's logo.
assert.equal(jpegFormat('Primary', 'Movie'), 'Jpg')
assert.equal(jpegFormat('Primary', 'Episode'), 'Jpg')
assert.equal(jpegFormat('Primary', 'TvChannel'), undefined)
assert.equal(jpegFormat('Primary', 'Studio'), undefined)
assert.equal(jpegFormat('Primary'), undefined)

const S = 'http://jf'
assert.equal(getImageUrl(S, 'm', 'Backdrop', { maxWidth: 1280, tag: 't' }), 'http://jf/Items/m/Images/Backdrop?maxWidth=1280&tag=t&format=Jpg')
assert.equal(getImageUrl(S, 'm', 'Logo', { maxWidth: 600, tag: 't' }), 'http://jf/Items/m/Images/Logo?maxWidth=600&tag=t')
assert.equal(getImageUrl(S, 'm', 'Primary', { maxHeight: 360, tag: 't', format: jpegFormat('Primary', 'Series') }), 'http://jf/Items/m/Images/Primary?maxHeight=360&tag=t&format=Jpg')
// A caller's own format wins.
assert.equal(getImageUrl(S, 'm', 'Backdrop', { format: 'Png' }), 'http://jf/Items/m/Images/Backdrop?format=Png')
console.log('jpegFormat ok')
