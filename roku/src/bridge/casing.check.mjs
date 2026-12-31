// node src/bridge/casing.check.mjs
import assert from 'node:assert/strict'
import { patchCase } from './casing.js'

// Node does it all itself, so it's held against that. For the patch, String does what a Roku's does.
const { toLowerCase, toUpperCase } = String.prototype
const own = {}
patchCase(own, true)
assert.deepEqual(Object.keys(own), [])
const roku = (native) =>
  function () {
    return /[^\x00-\x7f]/.test(this) ? String(this) : native.call(this)
  }
String.prototype.toLowerCase = roku(toLowerCase)
String.prototype.toUpperCase = roku(toUpperCase)
patchCase(own, 'É'.toLowerCase() === 'é')
String.prototype.toLowerCase = toLowerCase
String.prototype.toUpperCase = toUpperCase

const same = (text) => {
  assert.equal(own.toLowerCase.call(text), text.toLowerCase(), `${JSON.stringify(text)} in lower case`)
  assert.equal(own.toUpperCase.call(text), text.toUpperCase(), `${JSON.stringify(text)} in capitals`)
}
const titles = ['Pokémon', 'ÉLITE', 'Amélie', 'straße', 'İstanbul', 'Łódź', 'Señorita', 'Žižek', 'Dvořák', 'Οδύσσεια', 'ВОЙНА и мир', 'Ёлка', 'Tiếng Việt', '千と千尋の神隠し', 'Emoji \u{1f600} ÀB', 'plain', '', 'Poke\u0301MON']
for (const text of titles) same(text)

// Every letter of the blocks it covers, alone and in a word. A capital sigma that ends a word is left as any other.
const blocks = [[0, 0x17f], [0x1cd, 0x1dc], [0x1f8, 0x21f], [0x386, 0x38f], [0x391, 0x3af], [0x3b1, 0x3ce], [0x400, 0x52f], [0x1e00, 0x1e95], [0x1ea0, 0x1eff]]
let letters = 0
for (const [first, last] of blocks) {
  for (let c = first; c <= last; c++) {
    const letter = String.fromCharCode(c)
    // The micro sign and 'n are no letters of a word.
    if (letter === 'µ' || letter === 'ŉ') continue
    same(letter)
    same(`É${letter}b`)
    letters++
  }
}
console.log(`casing ok (${letters} characters)`)
