import { drawsStage } from './stage/stageRules.js'
import { drawsMinimalist } from './minimalist/minimalistRules.js'
import { drawsMarquee } from './marquee/marqueeRules.js'

const ROUTE_TYPES = { '/person/:id': 'Person', '/album/:id': 'MusicAlbum', '/artist/:id': 'MusicArtist' }
const SEERR_TYPES = { movie: 'Movie', tv: 'Series', person: 'Person', collection: 'BoxSet' }
const NOUVEAU_HANDS_ON = ['MusicAlbum', 'MusicArtist', 'Book', 'AudioBook']

// The screens that draw a show's episodes as soon as they open. Frost reads them once its Episodes tab
// opens, and Quick Look's drawer only needs the seasons.
export const needsSeriesEpisodes = (screen) => ['v2', 'v4', 'v5', 'v6', 'v7', 'v10', 'layout'].includes(screen)

// The item type a details route already names before its record loads, from its pattern and a Seerr
// route's media type, or empty when only the record can tell.
export const routeType = (pattern, mediatype) => (mediatype ? SEERR_TYPES[mediatype] : ROUTE_TYPES[pattern]) || ''

// Which page draws an item on the details screen, whichever way it was opened: a style by its
// setting value ('v1' to 'v10', where 'v2' is Modern), 'kids', 'layout' for the theme's details tree
// or 'personLayout' for its person tree. `type` is the item's type, or the route's before it loads,
// and `has(style)` says whether a style has a component of its own.
export const pickScreen = ({ type, style, quickLook, kids, detailsTree, personTree, has }) => {
  // Quick Look draws its drawer only for what Stage draws, and its full page is Modern.
  if (quickLook) return has('v8') ? 'v8' : 'v2'
  if ((type === 'Series' || type === 'Movie') && kids) return 'kids'
  // A theme's trees take what they lay out and leave everything else to the picked style.
  if (type === 'Person' && personTree) return 'personLayout'
  if (detailsTree && (!type || drawsStage(type))) return 'layout'
  if (style === 'v2' || style === 'v8' || (type === 'Playlist' && style !== 'v1' && style !== 'v10')) return 'v2'
  // Nouveau has no track list or book page, so albums, artists and books go to Modern too.
  if (style === 'v4' && NOUVEAU_HANDS_ON.indexOf(type) >= 0) return 'v2'
  // Minimalist hands what it doesn't draw to Spotlight, and Stage, Premiere and Frost to Modern.
  if (type && style === 'v5' && !drawsMinimalist(type)) return has('v3') ? 'v3' : 'v2'
  if (type && (style === 'v6' || style === 'v7' || style === 'v9') && !drawsStage(type)) return 'v2'
  if (type && style === 'v10' && !drawsMarquee(type)) return 'v2'
  return has(style) ? style : 'v2'
}
