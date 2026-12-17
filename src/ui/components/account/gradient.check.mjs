// node src/ui/components/account/gradient.check.mjs
import assert from 'node:assert/strict'
import { cssShadow } from './gradient.js'
// 0 10px 26.7px on a 66.8 tile with 20 corners: the tile itself carries the CSS values.
const s = cssShadow(66.8, 66.8, 20, { y: 10, blur: 26.7, color: '#00a4dc59' })
assert.deepEqual([s.x, s.y, s.w, s.h, s.r], [0, 0, 66.8, 66.8, 20])
assert.deepEqual(s.shadow, { color: '#00a4dc59', x: 0, y: 10, blur: 26.7, spread: 0 })
// A radius past half the box clamps to a pill, as CSS does.
const t = cssShadow(100, 50, 40, { blur: 8, spread: 8, color: '#000000' })
assert.equal(t.r, 25)
console.log('shadow ok')
