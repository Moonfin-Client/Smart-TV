// Each Home row's type (Carousel, Modern or Classic), details and image type, as Core's
// home_rows.dart keeps them. The setting homeRowTypes is { all: { type, details, imageType },
// rows: { [row id]: { type, details, imageType } } }, and a row with no type follows All rows. It
// syncs as Core's JSON under the same name, see encodeRowTypes. The old single style, Info Overlay
// and My Media switches and image types are worked out from it for older apps, and until it's first
// saved they are what it's read from.
import { imageTypeRowId } from '../ui/components/home/rowPeek.js'

const KINDS = ['carousel', 'modern', 'classic']
const IMAGE_TYPES = ['poster', 'backdrop', 'logo', 'thumb', 'banner']
// Music rows and My Media have no Carousel panel and no Details or Image Type choice.
export const MUSIC_ROWS = ['audioartists', 'audioalbums', 'audioplaylists']
const MY_MEDIA_ROWS = ['library-tiles', 'librarybuttons']
const LEGACY_KEYS = ['homeRowsStyle', 'homeRowOverlay', 'modernCardsOnMyMediaRow', 'homeRowsImageType', 'homeRowImageTypes']

export const skipsCarousel = (id) => MUSIC_ROWS.indexOf(id) >= 0 || MY_MEDIA_ROWS.indexOf(id) >= 0

// Unknown values read as unset, since other apps and the admin page write this too.
const entryOf = (json) => {
  const out = {}
  if (!json || typeof json !== 'object' || Array.isArray(json)) return out
  if (KINDS.indexOf(json.type) >= 0) out.type = json.type
  if (typeof json.details === 'boolean') out.details = json.details
  if (IMAGE_TYPES.indexOf(json.imageType) >= 0) out.imageType = json.imageType
  return out
}
const isEmpty = (e) => !e.type && e.details === undefined && !e.imageType

// The stored value, or null when it isn't one.
export const readRowTypes = (value) => {
  if (!value || typeof value !== 'object' || !value.all) return null
  const all = entryOf(value.all)
  if (!all.type) return null
  const rows = {}
  Object.keys(value.rows || {}).forEach((id) => {
    const entry = entryOf(value.rows[id])
    if (!isEmpty(entry)) rows[id] = entry
  })
  return { all: { ...all, details: all.details !== false }, rows }
}

// The synced JSON: 'all' and each row under Core's stable id for it, a row that follows All rows
// with an empty type, and details and image type left out when unset. A built-in row's id is
// 'builtin:' and the server's name for it, and a plugin row's id already has its own ':' parts.
export const encodeRowTypes = (rt, idToServer = (id) => id) => {
  const json = { all: rt.all }
  Object.keys(rt.rows).forEach((id) => {
    json[id.indexOf(':') >= 0 ? id : 'builtin:' + idToServer(id)] = { ...rt.rows[id], type: rt.rows[id].type || '' }
  })
  return JSON.stringify(json)
}

// Undefined when [text] isn't the synced JSON, so the rows keep what they had.
export const decodeRowTypes = (text, idFromServer = (id) => id) => {
  if (typeof text !== 'string' || !text) return undefined
  let json
  try {
    json = JSON.parse(text)
  } catch (e) {
    return undefined
  }
  if (!json || typeof json !== 'object' || Array.isArray(json)) return undefined
  const rows = {}
  Object.keys(json).forEach((key) => {
    if (key !== 'all') rows[idFromServer(key.replace(/^builtin:/, ''))] = json[key]
  })
  return readRowTypes({ all: json.all, rows }) || undefined
}

const entryFor = (rt, id) => rt.rows[id] || {}

export const followsAll = (rt, id) => !entryFor(rt, id).type

// A row that can't draw Carousel draws Modern.
const drawable = (id, kind) => (kind === 'carousel' && skipsCarousel(id) ? 'modern' : kind)
export const kindFor = (rt, id) => drawable(id, entryFor(rt, id).type || rt.all.type)
export const followedKindFor = (rt, id) => drawable(id, rt.all.type)

export const detailsFor = (rt, id) => {
  const entry = entryFor(rt, id)
  if (!entry.type) return rt.all.details
  if (skipsCarousel(id)) return false
  return entry.details !== undefined ? entry.details : rt.all.details
}

export const imageTypeFor = (rt, id) => entryFor(rt, id).imageType || rt.all.imageType || 'poster'

// All rows with type, details or image type changed. A new image type clears the one on every row
// that follows All rows, so they all show it.
export const withAll = (rt, { type, details, imageType }) => {
  let rows = rt.rows
  if (imageType !== undefined) {
    rows = {}
    Object.keys(rt.rows).forEach((id) => {
      const entry = rt.rows[id]
      if (entry.type) rows[id] = entry
      else if (entry.details !== undefined) rows[id] = { details: entry.details }
    })
  }
  const all = { type: type || rt.all.type, details: details !== undefined ? details : rt.all.details }
  const image = imageType !== undefined ? imageType : rt.all.imageType
  if (image) all.imageType = image
  return { all, rows }
}

// Row [id] set to [entry]. Picking a type of its own starts the row with the details it showed
// while following.
export const withRow = (rt, id, entry) => {
  let next = entryOf(entry)
  if (next.type && followsAll(rt, id) && next.details === undefined) next = { ...next, details: detailsFor(rt, id) }
  const rows = { ...rt.rows }
  if (isEmpty(next)) delete rows[id]
  else rows[id] = next
  return { all: rt.all, rows }
}

// All rows or row [id] given [type] in the Row Type picker. Carousel turns Details on, since its
// panel is the details, and the other choices keep the details they had. Follow All rows keeps
// only the row's own image type.
export const withAllType = (rt, type) => withAll(rt, type === 'carousel' ? { type, details: true } : { type })
export const withRowType = (rt, id, type) => {
  const own = entryFor(rt, id)
  if (!type) return withRow(rt, id, { imageType: own.imageType })
  return withRow(rt, id, type === 'carousel' ? { ...own, type, details: true } : { ...own, type })
}

// The single style older apps read. Carousel without details is closest to Modern there.
const legacyStyle = (rt) => (rt.all.type === 'classic' ? 'v1' : rt.all.type === 'carousel' && rt.all.details ? 'carousel' : 'v2')
const legacyMyMediaModern = (rt) => kindFor(rt, 'library-tiles') !== 'classic'

// The old fields as [rt] works them out. Only Classic showed the overlay, so the switch keeps its
// value for when an older app goes back to Classic.
export const legacyFields = (rt) => {
  const own = {}
  Object.keys(rt.rows).forEach((id) => {
    if (rt.rows[id].imageType) own[id] = rt.rows[id].imageType
  })
  const out = {
    homeRowsStyle: legacyStyle(rt),
    modernCardsOnMyMediaRow: legacyMyMediaModern(rt),
    homeRowsImageType: rt.all.imageType || 'poster',
    homeRowImageTypes: own,
  }
  if (rt.all.type === 'classic') out.homeRowOverlay = rt.all.details
  return out
}

// The old fields from settings [s].
const legacyOf = (s) => ({
  style: s.homeRowsStyle === 'v1' || s.homeRowsStyle === 'carousel' ? s.homeRowsStyle : 'v2',
  overlay: s.homeRowOverlay !== false,
  myMediaModern: s.modernCardsOnMyMediaRow === true,
  imageType: IMAGE_TYPES.indexOf(s.homeRowsImageType) >= 0 ? s.homeRowsImageType : 'poster',
  rowImageTypes: s.homeRowImageTypes || {},
})

const withLegacyStyle = (rt, style, overlay) => {
  if (style === legacyStyle(rt)) return rt
  if (style === 'carousel') return withAll(rt, { type: 'carousel', details: true })
  if (style === 'v1') return withAll(rt, { type: 'classic', details: overlay })
  return withAll(rt, { type: 'modern', details: true })
}

// The My Media switch turned off in a Modern or Carousel Home kept still thumbnails, which a
// Classic My Media row draws there. It did nothing in a Classic Home.
const withLegacyMyMedia = (rt, modern) => {
  if (rt.all.type === 'classic' || modern === legacyMyMediaModern(rt)) return rt
  return MY_MEDIA_ROWS.reduce((acc, id) => {
    const own = entryFor(acc, id).imageType
    return withRow(acc, id, { type: modern ? undefined : 'classic', imageType: own || (modern ? undefined : 'thumb') })
  }, rt)
}

// Home as the old fields drew it. Every row follows All rows and keeps its own image type.
const fromLegacy = (old) => {
  const rows = {}
  Object.keys(old.rowImageTypes).forEach((id) => {
    if (IMAGE_TYPES.indexOf(old.rowImageTypes[id]) >= 0) rows[id] = { imageType: old.rowImageTypes[id] }
  })
  const type = old.style === 'v1' ? 'classic' : old.style === 'carousel' ? 'carousel' : 'modern'
  const all = { type, details: type === 'classic' ? old.overlay : true }
  if (old.imageType !== 'poster') all.imageType = old.imageType
  return withLegacyMyMedia({ all, rows }, old.myMediaModern)
}

// What an older app changed in the old fields, put on [rt]. Old fields that still match what [rt]
// works out to change nothing, so the choices only homeRowTypes can hold survive.
const withLegacyChanges = (rt, old) => {
  let out = withLegacyStyle(rt, old.style, old.overlay)
  if (out.all.type === 'classic' && out.all.details !== old.overlay) out = withAll(out, { details: old.overlay })
  out = withLegacyMyMedia(out, old.myMediaModern)
  if (old.imageType !== (out.all.imageType || 'poster')) out = withAll(out, { imageType: old.imageType === 'poster' ? null : old.imageType })
  Object.keys(old.rowImageTypes).forEach((id) => {
    const type = old.rowImageTypes[id]
    if (IMAGE_TYPES.indexOf(type) < 0 || type === imageTypeFor(out, id)) return
    out = withRow(out, id, { ...entryFor(out, id), imageType: type })
  })
  return out
}

// The row types in settings [s], or the old fields' when none were saved yet.
export const rowTypesOf = (s) => readRowTypes(s.homeRowTypes) || fromLegacy(legacyOf(s))

// [synced] from the server with what an older app changed in the old fields there on top. [fields]
// are the server's old fields that were sent (undefined when not), and [s] the settings here.
export const withServerFields = (synced, fields, s) => {
  const sent = {}
  LEGACY_KEYS.forEach((key) => {
    if (fields[key] !== undefined) sent[key] = fields[key]
  })
  return withLegacyChanges(synced, legacyOf({ ...s, ...legacyFields(synced), ...sent }))
}

// [patch] for settings [prev], with homeRowTypes and the old fields kept in step: saved row types
// write the old fields, and the old fields written by a theme, the setup wizard or a sync change
// saved row types. Before any are saved, the old fields are left as they are.
export const withRowTypesPatch = (prev, patch) => {
  if ('homeRowTypes' in patch) {
    const rt = readRowTypes(patch.homeRowTypes)
    return rt ? { ...patch, homeRowTypes: rt, ...legacyFields(rt) } : patch
  }
  const rt = readRowTypes(prev.homeRowTypes)
  if (!rt || !LEGACY_KEYS.some((key) => key in patch)) return patch
  const next = withLegacyChanges(rt, legacyOf({ ...prev, ...patch }))
  return { ...patch, homeRowTypes: next, ...legacyFields(next) }
}

// The id a Home row's type is kept under. Per library rows share their section's, and Continue
// Watching merged with Next Up is Continue Watching's.
export const rowTypeId = (row) => {
  const id = imageTypeRowId(row)
  return id === 'continue-nextup' ? 'resume' : id
}

// The copies rowSettings made, by settings object. Rows drawn alike share one, since copying every
// setting for each row is slow on webOS 3.
const rowLooks = new WeakMap()

// Settings [s] as Home's row helpers read them for row [id]: its type as the old single style, and
// its details as the overlay switch. A Classic My Media row in a Modern or Carousel Home keeps the
// still thumbnails it had there with Modern cards off. Music and My Media keep their short info.
export const rowSettings = (s, rt, id) => {
  const kind = kindFor(rt, id)
  const still = kind === 'classic' && MY_MEDIA_ROWS.indexOf(id) >= 0 && rt.all.type !== 'classic'
  const details = kind === 'classic' ? detailsFor(rt, id) : skipsCarousel(id) || detailsFor(rt, id)
  const style = kind === 'classic' && !still ? 'v1' : kind === 'carousel' && details ? 'carousel' : 'v2'
  const looks = rowLooks.get(s) || {}
  rowLooks.set(s, looks)
  const key = `${kind === 'classic'}|${style}|${details}`
  return looks[key] || (looks[key] = { ...s, homeRowsStyle: style, homeRowOverlay: details, modernCardsOnMyMediaRow: kind !== 'classic' })
}

// Whether All rows or a row with a type of its own is drawn as [test] says, from its kind and
// details. Settings that only some kinds of row use are offered while one is.
export const anyRowIs = (rt, test) =>
  test(rt.all.type, rt.all.details) || Object.keys(rt.rows).some((id) => !followsAll(rt, id) && test(kindFor(rt, id), detailsFor(rt, id)))

// Whether row [id] shows its focused item's details in the band at the top of Home.
export const showsBand = (rt, id) => kindFor(rt, id) === 'classic' && detailsFor(rt, id)

// Whether All rows are Classic with details, which puts the info area above them.
export const allRowsBand = (rt) => rt.all.type === 'classic' && rt.all.details

// Whether every row on Home shows the band, so the space between rows is the band's. With no row
// on, All rows' look decides.
export const everyRowShowsBand = (s) => {
  const rt = rowTypesOf(s)
  const on = (s.homeRows || []).filter((r) => r.enabled)
  return on.length ? on.every((r) => showsBand(rt, r.id)) : allRowsBand(rt)
}

// Whether a row on Home gets its padding from the slider All rows don't use: a Classic row on a
// Modern or Carousel Home, or the other way round. A Classic My Media row keeps Modern spacing.
export const mixesSpacing = (s) => {
  const rt = rowTypesOf(s)
  const classic = rt.all.type === 'classic'
  return (s.homeRows || []).some((r) => r.enabled && (rowSettings(s, rt, r.id).homeRowsStyle === 'v1') !== classic)
}
