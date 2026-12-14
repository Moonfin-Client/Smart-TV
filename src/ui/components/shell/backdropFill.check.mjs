import assert from 'node:assert/strict'
import { backdropFill } from './backdropFill.js'

const base = { fill: true, flat: '#030303ff', picture: false, cover: true, bg: '#101010ff', scrim: '#000000cc' }
const drawn = { clear: null, tint: '#ffffffff', scrim: true }

// Not covering the screen (a hole, a fade, another page) or no flat color: every quad draws.
assert.deepEqual(backdropFill({ ...base, fill: false }), drawn)
assert.deepEqual(backdropFill({ ...base, flat: undefined }), drawn)
// No picture: the clear is the flat color and no quad draws.
assert.deepEqual(backdropFill(base), { clear: '#030303ff', tint: '#ffffffff', scrim: false })
// A full-screen picture under a black scrim at 0.8: the picture at 0.2 over the flat color.
assert.deepEqual(backdropFill({ ...base, picture: true }), { clear: '#030303ff', tint: '#333333ff', scrim: false })
// A colored scrim, or a picture that doesn't fill the screen: the page color clears, the scrim draws.
assert.deepEqual(backdropFill({ ...base, picture: true, scrim: '#0b0420cc' }), { clear: '#101010ff', tint: '#ffffffff', scrim: true })
assert.deepEqual(backdropFill({ ...base, picture: true, cover: false }), { clear: '#101010ff', tint: '#ffffffff', scrim: true })
console.log('backdropFill ok')
