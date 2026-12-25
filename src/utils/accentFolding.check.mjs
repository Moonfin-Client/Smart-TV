// node src/utils/accentFolding.check.mjs
import assert from 'node:assert/strict'
import { foldAccents, foldForSearch } from './accentFolding.js'

const titles = ['Pokémon', 'Cançó', 'Dvořák', 'Łódź', 'Tiếng Việt', 'Phở', 'Ngô Bảo Châu', 'Mușat și Țepeș', 'Doğu Ekspresi', 'Señorita', 'Poke\u0301mon', '千と千尋の神隠し', 'Война']
const plain = ['pokemon', 'canco', 'dvorak', 'lodz', 'tieng viet', 'pho', 'ngo bao chau', 'musat si tepes', 'dogu ekspresi', 'senorita', 'pokemon', '千と千尋の神隠し', 'война']
assert.deepEqual(titles.map(foldForSearch), plain)
assert.equal(foldAccents('élan'), 'Elan')

// The same without normalize, as on a Roku.
const { normalize } = String.prototype
delete String.prototype.normalize
try {
	assert.deepEqual(titles.map(foldForSearch), plain)
} finally {
	Object.defineProperty(String.prototype, 'normalize', { value: normalize, writable: true, configurable: true })
}
console.log('accentFolding ok')
