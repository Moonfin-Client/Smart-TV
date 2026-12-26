// Self-check for getPrimaryImageTag in helpers.js and the tags of favorite cards: node src/utils/primaryImageTag.check.mjs
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

// The sources name their imports without extensions, which the bundler resolves and Node doesn't.
registerHooks({
  resolve(spec, ctx, next) {
    if (spec.startsWith('.') && !/\.(m?js|json)$/.test(spec)) spec += '.js'
    return next(spec, ctx)
  },
  load(url, ctx, next) {
    return next(url, url.endsWith('.json') ? { ...ctx, importAttributes: { type: 'json' } } : ctx)
  },
})
const { getPrimaryImageId, getPrimaryImageTag } = await import('./helpers.js')
const { favoriteCardImage } = await import('../pages/Library/favoriteTabs.js')

// The id and the tag always belong to the same item.
const pick = (item) => [getPrimaryImageId(item), getPrimaryImageTag(item)]
const own = { Id: 'e', Type: 'Episode', ImageTags: { Primary: 'own' }, SeriesId: 's', SeriesPrimaryImageTag: 'series' }
const bare = { ...own, ImageTags: {} }
assert.deepEqual(pick(own), ['e', 'own'])
assert.deepEqual(pick(bare), ['s', 'series'])
assert.deepEqual(pick({ ...bare, Type: 'Season' }), ['s', 'series'])
// Only an episode or season borrows its series' poster.
assert.deepEqual(pick({ ...bare, Type: 'Movie' }), [null, undefined])
assert.deepEqual(pick(null), [null, undefined])

const song = { Id: 't', Type: 'Audio', ImageTags: {}, AlbumId: 'a', AlbumPrimaryImageTag: 'album' }
assert.deepEqual(favoriteCardImage(song, 'square'), { imageId: 'a', imageType: 'Primary', tag: 'album' })
assert.deepEqual(favoriteCardImage({ ...song, ImageTags: { Primary: 'own' } }, 'square'), { imageId: 't', imageType: 'Primary', tag: 'own' })
const show = { Id: 'x', Type: 'Series', ImageTags: { Primary: 'p', Thumb: 'th' } }
assert.deepEqual(favoriteCardImage(show, 'landscape'), { imageId: 'x', imageType: 'Thumb', tag: 'th' })
assert.deepEqual(favoriteCardImage(show, 'portrait'), { imageId: 'x', imageType: 'Primary', tag: 'p' })
console.log('primaryImageTag ok')
