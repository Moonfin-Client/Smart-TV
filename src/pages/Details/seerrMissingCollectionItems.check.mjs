// Self-check for the rule that lets a box set take on a TMDB collection: node src/pages/Details/seerrMissingCollectionItems.check.mjs
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

const stub = (src) => `data:text/javascript,${encodeURIComponent(src)}`
const STUBS = {
  'services/seerrApi': stub('export default {}'),
  'utils/seerrStatus': stub('export const MEDIA_STATUS = {}\nexport const hiddenSeerrItem = () => false'),
  'utils/kidsMode': stub('export const isKidsMode = () => false'),
}
registerHooks({
  resolve(spec, ctx, next) {
    const m = /\/(services\/seerrApi|utils\/seerrStatus|utils\/kidsMode)(\.js)?$/.exec(spec)
    if (m) return { url: STUBS[m[1]], shortCircuit: true }
    return next(spec, ctx)
  },
})
const { collectionFits } = await import('./seerrMissingCollectionItems.js')

// A franchise box set takes its collection.
assert.equal(collectionFits({ overlap: 1, movieCount: 1 }), true)
assert.equal(collectionFits({ overlap: 2, movieCount: 2 }), true)
assert.equal(collectionFits({ overlap: 2, movieCount: 3 }), true)
assert.equal(collectionFits({ overlap: 3, movieCount: 6 }), true)

// A hand made list doesn't adopt a franchise it barely holds, even with its own TMDB id.
assert.equal(collectionFits({ overlap: 2, movieCount: 247 }), false)
assert.equal(collectionFits({ overlap: 2, movieCount: 5 }), false)
assert.equal(collectionFits({ overlap: 1, movieCount: 2 }), false)
assert.equal(collectionFits({ overlap: 0, movieCount: 0 }), false)

console.log('seerrMissingCollectionItems ok')
