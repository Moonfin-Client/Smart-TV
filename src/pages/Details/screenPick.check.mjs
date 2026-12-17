// Which page draws each kind of item, with the theme's trees on and off.   node --conditions=browser src/pages/Details/screenPick.check.mjs
import assert from 'node:assert/strict'
import { stubUnloadable } from '../../../scripts/stubUnloadable.mjs'

stubUnloadable()
const { needsSeriesEpisodes, pickScreen, routeType } = await import('./screenPick.js')

const STYLES = ['v1', 'v3', 'v4', 'v5', 'v6', 'v7', 'v8', 'v9', 'v10', 'kids', 'layout', 'personLayout']
const has = (st) => STYLES.indexOf(st) >= 0
const pick = (type, style, o = {}) => pickScreen({ type, style, quickLook: false, kids: false, detailsTree: false, personTree: false, has, ...o })
const DETAILS = { detailsTree: true }
const BOTH = { detailsTree: true, personTree: true }
assert.equal(needsSeriesEpisodes(pick('Series', 'v8', { quickLook: true })), false)
assert.equal(needsSeriesEpisodes(pick('Series', 'v8')), true, 'Quick Look full page opens Modern with Episodes')
assert.equal(needsSeriesEpisodes(pick('Series', 'v9')), false, 'Frost loads lazily')
assert.equal(needsSeriesEpisodes(pick('Series', 'v9', DETAILS)), true, 'a tree uses Stage sections')

// kind, style, no tree, details tree only, details and person trees
const table = [
  ['Movie', 'v1', 'v1', 'layout', 'layout'],
  ['Movie', 'v2', 'v2', 'layout', 'layout'],
  ['Movie', 'v8', 'v2', 'layout', 'layout'],
  ['Series', 'v5', 'v5', 'layout', 'layout'],
  ['Episode', 'v10', 'v10', 'layout', 'layout'],
  ['BoxSet', 'v4', 'v4', 'layout', 'layout'],
  ['MusicVideo', 'v9', 'v9', 'layout', 'layout'],
  ['Person', 'v1', 'v1', 'v1', 'personLayout'],
  ['Person', 'v5', 'v3', 'v3', 'personLayout'],
  ['Person', 'v6', 'v2', 'v2', 'personLayout'],
  ['Person', 'v10', 'v10', 'v10', 'personLayout'],
  ['MusicAlbum', 'v1', 'v1', 'v1', 'v1'],
  ['MusicAlbum', 'v4', 'v2', 'v2', 'v2'],
  ['MusicArtist', 'v4', 'v2', 'v2', 'v2'],
  ['MusicArtist', 'v1', 'v1', 'v1', 'v1'],
  ['MusicAlbum', 'v5', 'v3', 'v3', 'v3'],
  ['MusicAlbum', 'v6', 'v2', 'v2', 'v2'],
  ['MusicAlbum', 'v10', 'v10', 'v10', 'v10'],
  ['Playlist', 'v1', 'v1', 'v1', 'v1'],
  ['Playlist', 'v3', 'v2', 'v2', 'v2'],
  ['Book', 'v10', 'v10', 'v10', 'v10'],
  ['Book', 'v7', 'v2', 'v2', 'v2'],
  ['Book', 'v4', 'v2', 'v2', 'v2'],
  ['AudioBook', 'v4', 'v2', 'v2', 'v2'],
  ['Audio', 'v10', 'v2', 'v2', 'v2'],
]
table.forEach(([type, style, none, details, both]) => {
  assert.equal(pick(type, style), none, `${type} ${style} without a tree`)
  assert.equal(pick(type, style, DETAILS), details, `${type} ${style} with a details tree`)
  assert.equal(pick(type, style, BOTH), both, `${type} ${style} with both trees`)
})

// A person tree alone takes people and leaves the rest to the style.
assert.equal(pick('Person', 'v4', { personTree: true }), 'personLayout')
assert.equal(pick('Movie', 'v4', { personTree: true }), 'v4')
// Before the item loads, a details tree draws the skeleton.
assert.equal(pick('', 'v4', DETAILS), 'layout')
assert.equal(pick('', 'v4'), 'v4')
// A route that names its type picks the screen that type gets before the record loads, so a person
// tree or a style's album page draws from the start rather than after a swap.
assert.equal(routeType('/person/:id'), 'Person')
assert.equal(routeType('/seerr/item/:mediatype/:id', 'person'), 'Person')
assert.equal(routeType('/seerr/item/:mediatype/:id', 'collection'), 'BoxSet')
assert.equal(routeType('/details/:id'), '')
assert.equal(pick(routeType('/person/:id'), 'v4', { personTree: true }), 'personLayout')
assert.equal(pick(routeType('/seerr/item/:mediatype/:id', 'person'), 'v6', { personTree: true }), 'personLayout')
assert.equal(pick(routeType('/album/:id'), 'v1', DETAILS), 'v1')
assert.equal(pick(routeType('/album/:id'), 'v4', DETAILS), 'v2')
assert.equal(pick(routeType('/artist/:id'), 'v4'), 'v2')
assert.equal(pick(routeType('/details/:id'), 'v4', DETAILS), 'layout')
// Quick Look's drawer stays its own whatever the trees say.
assert.equal(pick('Movie', 'v8', { ...BOTH, quickLook: true }), 'v8')
assert.equal(pick('Person', 'v8', { ...BOTH, quickLook: true }), 'v8')
// Kids Mode keeps its own page for shows and movies, and the trees are off there anyway.
assert.equal(pick('Movie', 'v6', { kids: true }), 'kids')
assert.equal(pick('Series', 'v1', { kids: true }), 'kids')
assert.equal(pick('Person', 'v1', { kids: true }), 'v1')
// A style without a component falls back to Modern.
assert.equal(pickScreen({ type: 'Movie', style: 'v4', has: () => false }), 'v2')

console.log('screenPick ok')
