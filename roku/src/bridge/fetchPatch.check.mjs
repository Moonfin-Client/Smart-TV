// node src/bridge/fetchPatch.check.mjs
import assert from 'node:assert/strict'
import { utf8 } from './fetchPatch.js'

const bytes = (t) => new Uint8Array(new TextEncoder().encode(t))
for (const t of ['', 'plain', '80’s', 'é ß ñ', 'Мир 世界 한국', '\u{1f600} \u{10ffff} \u{10000}', '\u007f\u0080\u07ff\u0800\uffff', '{"a":"\\u00e9"}']) {
  assert.equal(utf8(bytes(t)), t)
}

// Characters of every width land across the 8192 byte chunks the bytes are read in.
for (let pad = 8188; pad <= 8193; pad++) {
  const t = 'x'.repeat(pad) + '\u{1f600}世é’' + 'y'.repeat(9000) + '\u{1f600}'
  assert.equal(utf8(bytes(t)), t)
}

// Broken UTF-8 comes back as something, never as an error.
for (const b of [[0xff], [0xf4, 0x90, 0x80, 0x80], [0xe2, 0x80], [0x80, 0x41], [0xf0, 0x9f]]) assert.equal(typeof utf8(new Uint8Array(b)), 'string')
console.log('fetchPatch ok')
