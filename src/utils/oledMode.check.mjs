// Self-check of which colors OLED mode darkens and how far: node src/utils/oledMode.check.mjs
import assert from 'node:assert/strict'
import { applyOledMode } from './oledMode.js'

const theme = {
	isGlass: false,
	colors: {
		background: '#FF202020', surface: '#CC404040', surfaceVariant: '#FF303030', card: '#FF202020',
		inputBackground: '#FF2A2A2A', inputFocused: '#FF333333', buttonNormal: '#FF3A3A3A', buttonDisabled: '#40FFFFFF',
		inputBorder: '#FF404040', accent: '#FF00A4DC', onBackground: '#FFFFFFFF'
	},
	book: {background: '#FF101010'}
}

const vivid = applyOledMode(theme, 'vivid')
for (const name of ['background', 'surface', 'surfaceVariant', 'card', 'inputBackground', 'inputFocused', 'buttonNormal', 'buttonDisabled']) {
	assert.equal(vivid.colors[name], '#FF000000', `${name} goes all the way to black, alpha included`)
}
assert.equal(vivid.colors.inputBorder, '#FF555555', 'input borders lift halfway toward the grey')
assert.equal(vivid.colors.accent, '#FF00A4DC', 'accents keep their color')
assert.equal(vivid.book.background, '#FF101010', "the book page keeps its own background")

// Glass keeps its surface, takes half the crush, and still darkens its background fully.
const glass = applyOledMode({...theme, isGlass: true}, 'subtle')
assert.equal(glass.colors.background, '#FF060606')
assert.equal(glass.colors.surface, '#CC404040')
assert.equal(glass.colors.surfaceVariant, '#FF1D1D1D')
assert.equal(glass.colors.buttonDisabled, '#8C464646', 'a translucent white darkens on screen rather than turning grey')
assert.equal(glass.colors.inputBorder, '#FF484848')

assert.equal(applyOledMode(theme, 'off'), theme)
console.log('oledMode ok')
