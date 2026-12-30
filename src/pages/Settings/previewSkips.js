// The settings a preview claims by their scene (previewRows.js) but draws nothing of in the styles
// picked now, so the card under the preview says they aren't shown.
import { navEntries, navVisibility } from '../../ui/components/nav/navEntries.js'
import { previewPalette } from '../../ui/components/previews/palette.js'
import { NEW_MOVIE, newReleaseKindsOf } from '../../utils/mediaBarNewRelease.js'
import { detailSettingsStyle, drawnBarStyle } from '../../state/themeTrees.js'
import { homeRowSpacing } from '../../ui/components/home/modernCardLayout.js'
import { isMdblistEnabled, ratingSettingsFor } from '../../services/mdblistApi.js'
import { ratingKey } from '../../utils/ratingSources.js'
import { MEDIA_BAR_KEYS, NAV_BUTTON_KEYS } from './previewRows.js'

const CLOCK_KEYS = ['showClock', 'clockDisplay', 'timeOffsetHours']
const NAV_FILL_KEYS = ['navbarColor', 'navbarOpacity']

const BOOKS = ['books', 'audiobooks']
// What the Library preview needs a library of to draw.
const LIBRARY_KEYS = { musicLibraryStyle: ['music'], bookLibraryStyle: BOOKS, showBookDiscoverTab: BOOKS }

// What each details style leaves out: Minimalist's film page has no facts or description, Quick Look and
// Frost keep one shade over their backdrop and leave the names off their ratings, Frost the badges too, and
// Marquee has no technical line.
const DETAILS_WITHOUT = {
  v5: /^detailShow(TechnicalDetails|FullDate)$|^hideDetailsMediaDescription/,
  v8: /^(backdropBlurDetail|showRatingLabels)$/,
  v9: /^(backdropBlurDetail|showRatingLabels|showRatingBadges)$/,
  v10: /^detailShowTechnicalDetails$/,
}

const skipsNav = (key, s, store) => {
  const left = s.navbarPosition === 'left'
  // Reel and Mosaic keep to one button until they're opened.
  if (left && ['reel', 'mosaic'].indexOf(s.sidebarStyle) >= 0) return true
  if (CLOCK_KEYS.indexOf(key) >= 0) return key !== 'showClock' && s.showClock === false
  const style = left ? 'classic' : s.topNavbarStyle
  if (key === 'navbarAlwaysExpanded') return left || style === 'tabline' || style === 'atlas'
  if (NAV_FILL_KEYS.indexOf(key) >= 0) {
    if (style === 'tabline') return true
    const fill = (value) => {
      const look = previewPalette({ ...s, [key]: value })
      return left ? look.navbarRail : style === 'atlas' ? look.navbarSurface : look.navPill.fill
    }
    const [a, b] = key === 'navbarOpacity' ? [20, 80] : ['black', 'gray']
    return fill(a) === fill(b)
  }
  const buttons = (value) =>
    navEntries(navVisibility(store, 0, { ...s, [key]: value }), { side: left })
      .map((entry) => entry.key)
      .join()
  return buttons(true) === buttons(false)
}

const skipsMediaBar = (key, s) => {
  const style = drawnBarStyle(s)
  if (key === 'featuredBarStyle') return false
  if (style === 'off') return true
  // MakD and Gallery only ever mark the first five titles.
  if (key === 'featuredItemCount') return style === 'makd' || style === 'gallery'
  if (key === 'mediaBarNewReleaseBanner') return style === 'bookshelf'
  if (key !== 'mediaBarNewReleaseKinds' && key !== 'mediaBarNewMovieDetail') return false
  if (style === 'bookshelf' || !s.mediaBarNewReleaseBanner) return true
  return key === 'mediaBarNewMovieDetail' && newReleaseKindsOf(s.mediaBarNewReleaseKinds).indexOf(NEW_MOVIE) < 0
}

// With Additional Ratings on and every source off there are no ratings to put names or badges on. With
// it off the server's own critic score still shows.
const noRatings = (key, s) =>
  ['', 'homeRows', 'mediaBar'].some((surface) => {
    const own = ratingSettingsFor(s, surface)
    return (
      ['showRatingLabels', 'showRatingBadges'].some((name) => ratingKey(surface, name) === key) &&
      isMdblistEnabled(s, surface) &&
      Array.isArray(own.mdblistRatingSources) &&
      !own.mdblistRatingSources.length
    )
  })

export const previewSkips = (key, s, store) => {
  if (noRatings(key, s)) return true
  const without = DETAILS_WITHOUT[detailSettingsStyle(s)]
  if (without && without.test(key)) return true
  if (MEDIA_BAR_KEYS.indexOf(key) >= 0) return skipsMediaBar(key, s)
  // Of Home's rows only Classic's cards grow with focus.
  if (key === 'cardFocusZoom') return s.homeRowsStyle !== 'v1'
  // Expanded Rows only takes the row padding away.
  if (key === 'fullScreenRows') return !homeRowSpacing({ ...s, fullScreenRows: false })
  // Requests are for the titles Radarr and Sonarr don't monitor.
  if (key === 'calendarRequestButton') return !s.calendarIncludeUnmonitored
  if (LIBRARY_KEYS[key]) return !(store.libraries || []).some((lib) => LIBRARY_KEYS[key].indexOf(String(lib.CollectionType || '').toLowerCase()) >= 0)
  if (CLOCK_KEYS.concat(NAV_FILL_KEYS, NAV_BUTTON_KEYS, 'navbarAlwaysExpanded').indexOf(key) >= 0) return skipsNav(key, s, store)
  return false
}
