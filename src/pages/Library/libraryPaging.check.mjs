// Which library pages count and how big they are.   node --conditions=browser src/pages/Library/libraryPaging.check.mjs
import assert from 'node:assert/strict'
import { stubUnloadable } from '../../../scripts/stubUnloadable.mjs'

stubUnloadable()
const { libraryPaging } = await import('./libraryModel.js')

const base = { serverType: 'jellyfin', merged: false, own: false, sortKey: 'SortName', collapsed: false, walk: false, fetched: 0 }
const at = (o) => libraryPaging({ ...base, ...o })

// A plain browse keeps its own paging, and a page scrolled to still counts.
assert.equal(at({}), null)
assert.equal(at({ fetched: 150 }), null)
// A collapsed browse takes 300 at a time and counts only the first page.
assert.deepEqual(at({ collapsed: true }), { limit: 300, skipCount: false })
assert.deepEqual(at({ collapsed: true, fetched: 300 }), { limit: 300, skipCount: true })
// A walk takes 300 until the first thousand are in, then 1000.
assert.deepEqual(at({ walk: true, fetched: 150 }), { limit: 300, skipCount: true })
assert.deepEqual(at({ walk: true, fetched: 1050 }), { limit: 1000, skipCount: true })
assert.deepEqual(at({ walk: true, collapsed: true, fetched: 999 }), { limit: 300, skipCount: true })
// A walk's first page counts.
assert.deepEqual(at({ walk: true }), { limit: 300, skipCount: false })
// Emby pages the same way. Plex, Silo, merged libraries, artist lists and the rating sort don't.
assert.deepEqual(at({ serverType: 'emby', collapsed: true }), { limit: 300, skipCount: false })
assert.equal(at({ serverType: 'plex', walk: true, fetched: 150 }), null)
assert.equal(at({ serverType: 'silo', collapsed: true }), null)
assert.equal(at({ merged: true, walk: true }), null)
assert.equal(at({ own: true, walk: true }), null)
assert.equal(at({ sortKey: 'MyRating', walk: true }), null)
console.log('library paging ok')
