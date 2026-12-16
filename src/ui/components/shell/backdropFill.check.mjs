import assert from 'node:assert/strict'
import { backdropFill } from './backdropFill.js'

const base = { fill: true, flat: '#030303ff', picture: false, cover: true, bg: '#101010ff', scrim: '#000000cc' }

assert.deepEqual(backdropFill({ ...base, fill: false }), { clear: null, tint: '#ffffffff', scrim: true })
assert.deepEqual(backdropFill(base), { clear: '#030303ff', tint: '#ffffffff', scrim: false })
// A black scrim at 0.8 leaves the picture at 0.2.
assert.deepEqual(backdropFill({ ...base, picture: true }), { clear: '#030303ff', tint: '#333333ff', scrim: false })
// A colored scrim, or a picture that doesn't fill the screen, keeps the scrim's layer.
assert.deepEqual(backdropFill({ ...base, picture: true, scrim: '#0b0420cc' }), { clear: '#101010ff', tint: '#ffffffff', scrim: true })
assert.deepEqual(backdropFill({ ...base, picture: true, cover: false }), { clear: '#101010ff', tint: '#ffffffff', scrim: true })
console.log('backdropFill ok')
