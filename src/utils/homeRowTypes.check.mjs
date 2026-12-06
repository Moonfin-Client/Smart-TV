// Self-check for homeRowTypes.js: node --conditions=browser src/utils/homeRowTypes.check.mjs
import assert from 'node:assert/strict'
import {
  anyRowIs, decodeRowTypes, detailsFor, everyRowShowsBand, encodeRowTypes, followsAll, imageTypeFor, kindFor, legacyFields, mixesSpacing, readRowTypes, rowSettings,
  rowTypeId, rowTypesOf, showsBand, withAll, withAllType, withRow, withRowType, withRowTypesPatch, withServerFields,
} from './homeRowTypes.js'
import { rowBox } from '../ui/components/home/rowLayout.js'
import { homeRowSpacing, isCarouselRow, isStaticLibraryCard } from '../ui/components/home/modernCardLayout.js'
import { rowCardType, rowImageType } from '../ui/components/home/rowPeek.js'

// The rows that cover every special case: watching rows, a per library row, both My Media rows,
// music, Studios and a plain row.
const ROWS = [
  { id: 'continue-nextup', type: 'landscape' },
  { id: 'nextup', type: 'landscape' },
  { id: 'latest-lib1', isLatestRow: true, type: 'portrait' },
  { id: 'library-tiles', isLibraryRow: true, isTileRow: true, type: 'landscape' },
  { id: 'librarybuttons', isButtonRow: true },
  { id: 'audioalbums', type: 'square' },
  { id: 'studios', type: 'landscape' },
  { id: 'collections', type: 'portrait' },
]

// How Home drew a row from settings [s], as the row helpers read them before per-row types.
const look = (s) => ({ style: s.homeRowsStyle === 'v1' ? 'classic' : s.homeRowsStyle === 'carousel' ? 'carousel' : 'modern', spacing: homeRowSpacing(s), modernItemsBottom: 24 })
const drawn = (row, s, details) => {
  const L = look(s)
  const carousel = L.style === 'carousel' && isCarouselRow(row, s)
  const still = L.style !== 'classic' && isStaticLibraryCard(!!row.isLibraryRow, s)
  return {
    box: rowBox({ ...row, cards: [] }, L, s),
    still,
    imageType: rowImageType(row, s),
    cardType: rowCardType(row, s),
    // Library Buttons draws buttons, not cards.
    cardDetails: L.style !== 'classic' && !carousel && !still && !row.isButtonRow && details,
  }
}
const before = (row, s) => ({ ...drawn(row, s, true), band: s.homeRowsStyle === 'v1' && s.homeRowOverlay !== false })
const after = (row, s) => {
  const rt = rowTypesOf(s)
  const id = rowTypeId(row)
  const rs = rowSettings({ ...s, ...legacyFields(rt) }, rt, id)
  return { ...drawn(row, rs, rs.homeRowOverlay), band: showsBand(rt, id) }
}

// Updating changes nobody's Home, for every saved state, with the row types read from the old
// fields and with them saved.
let states = 0
for (const style of ['v1', 'v2', 'carousel']) {
  for (const overlay of [undefined, true, false]) {
    for (const myMedia of [undefined, true, false]) {
      for (const imageType of ['poster', 'thumb', 'banner', 'logo']) {
        for (const rowTypes of [{}, { 'latest-media': 'thumb', resume: 'poster', collections: 'banner', 'library-tiles': 'poster' }]) {
          const s = { homeRowsPosterSize: 'default', homeRowsStyle: style, homeRowOverlay: overlay, modernCardsOnMyMediaRow: myMedia, homeRowsImageType: imageType, homeRowImageTypes: rowTypes }
          const saved = withRowTypesPatch(s, { homeRowTypes: rowTypesOf(s) })
          ROWS.forEach((row) => {
            const label = `${JSON.stringify(s)} ${row.id}`
            assert.deepEqual(after(row, s), before(row, s), label)
            assert.deepEqual(after(row, { ...s, ...saved }), before(row, s), label + ' saved')
          })
          // Its old fields work out to the ones it came from, so the mirror changes nothing.
          assert.deepEqual(withRowTypesPatch({ ...s, ...saved }, legacyFields(saved.homeRowTypes)).homeRowTypes, saved.homeRowTypes)
          states++
        }
      }
    }
  }
}
assert.equal(states, 216)

// The defaults: Carousel with details on, and My Media's still thumbnails as a Classic row.
const fresh = rowTypesOf({ homeRowsStyle: 'carousel', homeRowOverlay: true, modernCardsOnMyMediaRow: false, homeRowsImageType: 'poster', homeRowImageTypes: {} })
assert.deepEqual(fresh, {
  all: { type: 'carousel', details: true },
  rows: { 'library-tiles': { type: 'classic', details: true, imageType: 'thumb' }, librarybuttons: { type: 'classic', details: true, imageType: 'thumb' } },
})
// Classic with the overlay off and one row's image type: the row follows All rows with its type.
const classic = rowTypesOf({ homeRowsStyle: 'v1', homeRowOverlay: false, homeRowsImageType: 'poster', homeRowImageTypes: { 'latest-media': 'thumb' } })
assert.deepEqual(classic, { all: { type: 'classic', details: false }, rows: { 'latest-media': { imageType: 'thumb' } } })
assert.equal(followsAll(classic, 'latest-media'), true)
assert.equal(imageTypeFor(classic, 'latest-media'), 'thumb')
assert.equal(imageTypeFor(classic, 'collections'), 'poster')

// The synced JSON, under Core's stable ids for the rows, as Core writes it.
const toServer = (id) => ({ 'latest-media': 'latestmedia', 'library-tiles': 'smalllibrarytiles' })[id] || id
const fromServer = (id) => ({ latestmedia: 'latest-media', smalllibrarytiles: 'library-tiles' })[id] || id
const mixed = withRow(withRow(withAll(classic, { type: 'carousel', details: true }), 'nextup', { type: 'classic', details: false, imageType: 'thumb' }), 'resume', { imageType: 'thumb' })
const json = encodeRowTypes(mixed, toServer)
assert.deepEqual(JSON.parse(json), {
  all: { type: 'carousel', details: true },
  'builtin:latestmedia': { type: '', imageType: 'thumb' },
  'builtin:nextup': { type: 'classic', details: false, imageType: 'thumb' },
  'builtin:resume': { type: '', imageType: 'thumb' },
})
assert.deepEqual(decodeRowTypes(json, fromServer), mixed)
// A plugin row's id goes back as it came.
const plugin = 'pluginDynamic:seerr:s1:trending:movie'
assert.deepEqual(JSON.parse(encodeRowTypes(decodeRowTypes(`{"all":{"type":"modern"},"${plugin}":{"type":"classic"}}`))), {
  all: { type: 'modern', details: true },
  [plugin]: { type: 'classic' },
})
// Unreadable values are ignored, and unknown types and image types read as unset.
assert.equal(decodeRowTypes('not json'), undefined)
assert.equal(decodeRowTypes('{"nextup":{"type":"classic"}}'), undefined)
assert.equal(decodeRowTypes(''), undefined)
assert.deepEqual(decodeRowTypes('{"all":{"type":"modern"},"nextup":{"type":"grid","imageType":"square"},"resume":{"details":false}}'), {
  all: { type: 'modern', details: true },
  rows: { resume: { details: false } },
})

// A row's effective values: its own type, else All rows'. Details are its own with its own type.
assert.equal(kindFor(mixed, 'nextup'), 'classic')
assert.equal(kindFor(mixed, 'collections'), 'carousel')
assert.equal(detailsFor(mixed, 'nextup'), false)
assert.equal(detailsFor(mixed, 'collections'), true)
// Music and My Media can't be Carousel, and with a type of their own show no details.
assert.equal(kindFor(mixed, 'audioalbums'), 'modern')
assert.equal(detailsFor(withRow(mixed, 'audioalbums', { type: 'modern' }), 'audioalbums'), false)
// Picking a type starts the row with the details it showed while following.
assert.deepEqual(withRow(mixed, 'collections', { type: 'modern' }).rows.collections, { type: 'modern', details: true })
// Following again with nothing else set drops the row.
assert.equal(withRow(mixed, 'nextup', {}).rows.nextup, undefined)
// A new All rows image type clears the one on every row that follows All rows.
assert.deepEqual(withAll(mixed, { imageType: 'banner' }).rows, { nextup: mixed.rows.nextup })
assert.equal(rowTypeId({ id: 'continue-nextup' }), 'resume')
assert.equal(rowTypeId({ id: 'latest-abc', isLatestRow: true }), 'latest-media')

// The old fields older apps read.
assert.deepEqual(legacyFields(mixed), { homeRowsStyle: 'carousel', modernCardsOnMyMediaRow: true, homeRowsImageType: 'poster', homeRowImageTypes: { 'latest-media': 'thumb', nextup: 'thumb', resume: 'thumb' } })
assert.equal(legacyFields(withAll(mixed, { details: false })).homeRowsStyle, 'v2')
assert.deepEqual(legacyFields(withAll(mixed, { type: 'classic', details: false })).homeRowOverlay, false)

// A theme or the setup wizard writing the old style changes All rows, and a row keeps its own type.
const themed = withRowTypesPatch({ homeRowTypes: mixed, ...legacyFields(mixed) }, { homeRowsStyle: 'v1' })
assert.equal(themed.homeRowTypes.all.type, 'classic')
assert.equal(themed.homeRowsStyle, 'v1')
assert.deepEqual(themed.homeRowTypes.rows.nextup, mixed.rows.nextup)
// Before the row types are saved the old fields are left alone.
assert.deepEqual(withRowTypesPatch({ homeRowsStyle: 'v2' }, { homeRowsStyle: 'v1' }), { homeRowsStyle: 'v1' })
// A value that isn't row types leaves them unsaved, so the old fields stand for them.
assert.deepEqual(withRowTypesPatch({}, { homeRowTypes: undefined }), { homeRowTypes: undefined })
assert.equal(readRowTypes({ all: { type: 'grid' } }), null)

// From the server: old fields sent with the row types and matching them change nothing. One an
// older app changed goes on All rows, and the rows keep their own types.
assert.deepEqual(withServerFields(mixed, legacyFields(mixed), {}), mixed)
assert.deepEqual(withServerFields(mixed, {}, {}), mixed)
const older = withServerFields(mixed, { ...legacyFields(mixed), homeRowsStyle: 'v1', homeRowOverlay: true }, {})
assert.deepEqual(older.all, { type: 'classic', details: true })
assert.deepEqual(older.rows.nextup, mixed.rows.nextup)

// Modern Cards Transition Speed is offered while any row is drawn Modern or Carousel.
const modernRow = (kind) => kind !== 'classic'
const allClassic = withAll(classic, { type: 'classic', details: false })
assert.equal(anyRowIs(allClassic, modernRow), false)
assert.equal(anyRowIs(withRow(allClassic, 'nextup', { type: 'modern' }), modernRow), true)
// A row that follows All rows counts as All rows.
assert.equal(anyRowIs(withRow(allClassic, 'nextup', { imageType: 'thumb' }), modernRow), false)
assert.equal(anyRowIs(mixed, (kind, details) => kind === 'classic' && !details), true)

// Picking Carousel turns Details on. The other choices keep the details they had.
assert.equal(withAllType(allClassic, 'carousel').all.details, true)
assert.equal(withAllType(allClassic, 'modern').all.details, false)
assert.deepEqual(withRowType(allClassic, 'nextup', 'carousel').rows.nextup, { type: 'carousel', details: true })
assert.deepEqual(withRowType(allClassic, 'nextup', 'modern').rows.nextup, { type: 'modern', details: false })
// Switching Details off afterwards sticks.
const offAgain = withRow(withRowType(allClassic, 'nextup', 'carousel'), 'nextup', { type: 'carousel', details: false })
assert.equal(detailsFor(offAgain, 'nextup'), false)
// Follow All rows keeps only the row's own image type.
assert.deepEqual(withRowType(withRow(allClassic, 'nextup', { type: 'carousel', details: true, imageType: 'banner' }), 'nextup', '').rows.nextup, { imageType: 'banner' })

// Row Padding stays on unless every row on Home shows the band.
const bandAll = { homeRowTypes: withAll(allClassic, { type: 'classic', details: true }), homeRows: [{ id: 'resume', enabled: true }, { id: 'latest-media', enabled: true }, { id: 'nextup', enabled: false }] }
assert.equal(everyRowShowsBand(bandAll), true)
const oneOff = { ...bandAll, homeRowTypes: withRow(withAll(allClassic, { type: 'classic', details: true }), 'resume', { type: 'classic', details: false }) }
assert.equal(everyRowShowsBand(oneOff), false)
// A disabled row doesn't count, and with no row on All rows decides.
const offDisabled = { ...bandAll, homeRowTypes: withRow(withAll(allClassic, { type: 'classic', details: true }), 'nextup', { type: 'modern' }) }
assert.equal(everyRowShowsBand(offDisabled), true)
assert.equal(everyRowShowsBand({ ...bandAll, homeRows: [] }), true)

// The other padding slider shows while an enabled row takes its padding from it. A Classic My Media
// row on a Modern Home keeps Modern spacing.
const onHome = [{ id: 'library-tiles', enabled: true }, { id: 'resume', enabled: true }, { id: 'nextup', enabled: false }]
const modernHome = { all: { type: 'modern', details: true }, rows: { 'library-tiles': { type: 'classic' }, nextup: { type: 'classic' } } }
assert.equal(mixesSpacing({ homeRows: onHome, homeRowTypes: modernHome }), false)
assert.equal(mixesSpacing({ homeRows: onHome, homeRowTypes: withRowType(modernHome, 'resume', 'classic') }), true)
assert.equal(mixesSpacing({ homeRows: onHome, homeRowTypes: { all: { type: 'classic', details: false }, rows: { resume: { type: 'carousel' } } } }), true)
assert.equal(mixesSpacing({ homeRows: onHome, homeRowTypes: { all: { type: 'classic', details: false }, rows: {} } }), false)

console.log('homeRowTypes ok')
