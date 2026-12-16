// Self-check for blurScale.js: node src/utils/blurScale.check.mjs
import assert from 'node:assert/strict'
import { blurFromServer, blurStep, migrateBlurs, snapBlur } from './blurScale.js'

assert.equal(snapBlur(12), 10)
assert.equal(snapBlur(-3), 0)
assert.equal(snapBlur(99), 25)

// Strings from Core and the plugin match the picker's numbers.
assert.equal(blurFromServer('10'), 10)
assert.equal(blurFromServer('25'), 25)
// A blur between the steps is kept, and draws at the nearest step.
assert.equal(blurFromServer(13), 13)
assert.equal(blurFromServer('12'), 12)
assert.equal(blurStep(12), 10)
assert.equal(blurStep(13), 15)
assert.equal(blurStep(undefined), 20)
// A 3.1 TV's Strong and Heavy.
assert.equal(blurFromServer(30), 15)
assert.equal(blurFromServer(40), 20)
assert.equal(blurFromServer('soft'), undefined)
assert.equal(blurFromServer(null), undefined)

// Classic's old steps halve onto the same labels, another style's opacity stays.
assert.deepEqual(migrateBlurs({ backdropBlurHome: 20, backdropBlurDetail: 40, detailScreenStyle: 'v2' }), { backdropBlurHome: 10, backdropBlurDetail: 20, detailScreenStyle: 'v2', blurScale: 25 })
assert.deepEqual(migrateBlurs({ backdropBlurHome: 0, backdropBlurDetail: 20, detailScreenStyle: 'v1' }), { backdropBlurHome: 0, backdropBlurDetail: 10, detailScreenStyle: 'v1', blurScale: 25 })
assert.equal(migrateBlurs({ backdropBlurHome: 25, backdropBlurDetail: 20, detailScreenStyle: 'v2' }).backdropBlurDetail, 20)
assert.equal(migrateBlurs({ backdropBlurHome: '12', backdropBlurDetail: 15, detailScreenStyle: 'v1' }).backdropBlurHome, 10)

console.log('blurScale ok')
