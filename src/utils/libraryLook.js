import { isGameLibrary } from './gameLibrary.js'

const ICON_BY_COLLECTION_TYPE = {
  movies: 'movie_rounded',
  tvshows: 'tv_rounded',
  music: 'music_note_rounded',
  books: 'menu_book_rounded',
  audiobooks: 'menu_book_rounded',
  livetv: 'live_tv_rounded',
  homevideos: 'photo_library_rounded',
  photos: 'photo_library_rounded',
  boxsets: 'collections_bookmark_rounded',
  playlists: 'playlist_play_rounded',
}

// The two colors of the tile My Media draws for a library with no art.
const TILE_COLORS = {
  movies: ['#2D5E8F', '#123242'],
  tvshows: ['#2D8F8F', '#12423A'],
  music: ['#8F2D5E', '#421232'],
  books: ['#8F562D', '#421E12'],
  audiobooks: ['#8F562D', '#421E12'],
  livetv: ['#8E2932', '#41101D'],
  homevideos: ['#2D8F4E', '#12421A'],
  photos: ['#2D8F4E', '#12421A'],
  boxsets: ['#8F772D', '#422E12'],
  playlists: ['#8F2D8F', '#3A1242'],
}

export const libraryTile = (lib) => {
  const type = (lib.CollectionType || '').toLowerCase()
  if (isGameLibrary(lib.Id, lib.CollectionType, lib.Name)) return { icon: 'icons/nav_sports_esports.webp', colors: ['#593091', '#1F1443'] }
  return {
    icon: `icons/nav_${ICON_BY_COLLECTION_TYPE[type] || 'video_library_rounded'}.webp`,
    colors: TILE_COLORS[type] || ['#454E5E', '#1D242A'],
  }
}

export const libraryIcon = (lib) => libraryTile(lib).icon
