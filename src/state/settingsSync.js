// Moonbase settings sync. Synced keys are pulled from the Moonfin plugin's profile envelope and
// pushed back to the active profile on every non-silent change (see the onChange at the end).
import { getFromStorage, saveToStorage } from '../services/storage.js'
import { getMoonfinResolvedProfile, getMoonfinSettings, saveMoonfinProfile, moonfinPing } from '../services/seerrApi.js'
import { getServerUrl, getApiKey, getServerType, getAuthHeader } from '../services/jellyfinApi.js'
import serverLogger from '../services/serverLogger.js'
import { defaultSettings } from '../context/defaultSettings.js'
import { normalizeRatingSources, ratingSourcesToServer } from '../utils/ratingSources.js'
import { SEASONAL_DENSITIES, normalizeSeasonalTheme } from '../utils/seasonalEffects.js'
import { normalizeSeasonalHiddenHolidays, normalizeSeasonalRowCountry } from '../utils/seasonalRow.js'
import { sharePending } from '../utils/sharePending.js'
import { isPlexServer } from '../utils/plexUrls.js'
import { isValidHexColor } from '../theme/themeSpec.js'
import { blurFromServer } from '../utils/blurScale.js'
import { resolveSortOrder } from '../utils/homeRowSorting.js'
import { findMissingTheme, hydrateServerThemes, refreshServerThemes, updateServerThemes } from './serverThemes.js'
import { LEGACY_MEDIA_BAR_SOURCES, MEDIA_BAR_SORT_ORDERS, MEDIA_BAR_SOURCES, NEW_MOVIE_DAYS, NEW_RELEASE_DAYS } from '../utils/mediaBarNewRelease.js'
import { DATE_FORMATS } from '../utils/dateFormat.js'
import { DETAIL_ORIGINAL_TITLE_MODES, LIBRARY_ORIGINAL_TITLE_MODES } from '../utils/originalTitle.js'
import { SUBTITLE_FONTS } from '../services/subtitleFonts.js'
import {
  hasSeenServerLayout,
  homeRowIdFromServer,
  homeRowIdToServer,
  homeRowImageTypesFromServer,
  homeRowImageTypesToServer,
  homeRowsFromProfile,
  rowImageTypeFromServer,
  homeRowsToRowOrder,
  homeRowsToSections,
} from '../utils/homeLayout.js'
import { decodeRowTypes, encodeRowTypes, readRowTypes, withRowTypesPatch, withServerFields } from '../utils/homeRowTypes.js'
import * as settings from './settings.js'
import { SETUP_QUESTION_KEYS, noteAnsweredSettings } from '../utils/setupWizardGate.js'
import { POSITION_LAYOUT, SIZE_LAYOUT, SPEED_MULTIPLIER } from '../ui/components/shell/loading/layout.js'

// The loading animation's choices. Sizes, speeds and positions are the keys of its layout tables.
const LOADING_IMAGES = ['none', 'moonfinLogo', 'spinner', 'runner', 'moonPhases', 'moonfinPhases', 'neonfinPhases']
const LOADING_SIZES = Object.keys(SIZE_LAYOUT)
const LOADING_SPEEDS = Object.keys(SPEED_MULTIPLIER)
const LOADING_POSITIONS = Object.keys(POSITION_LAYOUT)

const SERVER_TO_LOCAL = {
  mediaBarMode: 'featuredBarStyle',
  mediaBarItemCount: 'featuredItemCount',
  mediaBarTrailerPreview: 'featuredTrailerPreview',
  mediaBarAutoAdvance: 'autoAdvance',
  mediaBarIntervalMs: 'autoAdvanceInterval',
  mediaBarOpacity: 'mediaBarOverlayOpacity',
  mediaBarContentType: 'featuredContentType',
  mediaBarTrailerAudio: 'featuredTrailerMuted',
  mediaBarExcludedGenres: 'excludedGenres',
  enableMultiServerLibraries: 'unifiedLibraryMode',
  seasonalSurprise: 'seasonalTheme',
  detailsScreenBlur: 'backdropBlurDetail',
  browsingBlur: 'backdropBlurHome',
  homeBackdropEnabled: 'showHomeBackdrop',
  use24HourClock: 'clockDisplay',
  focusColor: 'focusBorderColor',
  cardFocusExpansion: 'cardFocusZoom',
  watchedIndicator: 'watchedIndicatorBehavior',
  posterSize: 'homeRowsPosterSize',
  homeImageUseSeriesImage: 'useSeriesThumbnails',
  mdblistShowRatingNames: 'showRatingLabels',
  mdblistShowRatingBadges: 'showRatingBadges',
  homeRowsMdblistShowRatingNames: 'homeRowsShowRatingLabels',
  homeRowsMdblistShowRatingBadges: 'homeRowsShowRatingBadges',
  mediaBarMdblistShowRatingNames: 'mediaBarShowRatingLabels',
  mediaBarMdblistShowRatingBadges: 'mediaBarShowRatingBadges',
  languageOverride: 'uiLanguage',
  syncPlayEnabled: 'syncplayEnabled',
  syncPlayAutoOpen: 'syncplayAutoOpen',
  clockBehavior: 'showClock',
  homeRowInfoOverlay: 'homeRowOverlay',
  autoplayNextEpisode: 'autoPlay',
  mediaSegmentCountdown: 'nextUpCountdownStyle',
  defaultAudioLanguage: 'audioLanguage',
  defaultSubtitleLanguage: 'subtitleLanguage',
  subtitlesTextWeight: 'subtitleBold',
  subtitlesHdrTextWeight: 'subtitleBoldHdr',
  subtitlesStrokeWidth: 'subtitleStrokeWidth',
  subtitlesShadow: 'subtitleDropShadow',
  subtitlesShadowIntensity: 'subtitleDropShadowIntensity',
  subtitlesShadowOffset: 'subtitleDropShadowOffset',
  subtitlesShadowBlur: 'subtitleDropShadowBlur',
  subtitlesFont: 'subtitleFont',
  unpauseRewindDuration: 'unpauseRewind',
  screensaverDimming: 'screensaverDimmingLevel',
  pgsDirectPlay: 'enablePgsRendering',
  confirmExit: 'exitConfirmation',
}
const LOCAL_TO_SERVER = Object.fromEntries(Object.entries(SERVER_TO_LOCAL).map(([s, l]) => [l, s]))

// Older names still read on a pull but never pushed. The current name wins when both are there.
const LEGACY_SERVER_KEYS = {
  detailsBackdropBlur: 'detailsScreenBlur',
  DetailMetadataOrderTv: 'detailMetadataOrderTv',
  HiddenDetailMetadataTv: 'hiddenDetailMetadataTv',
  HiddenDetailSectionsTv: 'hiddenDetailSectionsTv',
}

// This app keeps the built-in themes' snake ids, and visualTheme goes out under Core's camelCase names.
const VISUAL_THEME_NAMES = { moonfin: 'moonfin', neon_pulse: 'neonPulse', glass: 'glass', '8bit_hero': 'eightbitHero' }
const visualThemeFromServer = (v) =>
  Object.keys(VISUAL_THEME_NAMES).find((id) => id === v || VISUAL_THEME_NAMES[id].toLowerCase() === String(v).toLowerCase())

const blurSetting = { toServer: (v) => String(v), fromServer: blurFromServer }

// Synced values are all JSON, so comparing structure is enough. Key order and webOS's _id don't count.
const sameSyncedValue = (left, right) => {
  if (left === right) return true
  if (!left || !right || typeof left !== 'object' || typeof right !== 'object') return false
  if (Array.isArray(left) !== Array.isArray(right)) return false
  const keys = Object.keys(left).filter((key) => key !== '_id')
  if (keys.length !== Object.keys(right).filter((key) => key !== '_id').length) return false
  return keys.every((key) => sameSyncedValue(left[key], right[key]))
}

const normalizeHomeRowsStyle = (value) => {
  if (value === 'classic') return 'v1'
  if (value === 'modern') return 'v2'
  return value === 'v1' || value === 'v2' || value === 'carousel' ? value : 'v2'
}

const DETAIL_STYLE_NAMES = { v1: 'classic', v2: 'modern', v3: 'spotlight', v4: 'nouveau', v5: 'minimalist', v6: 'stage', v7: 'premiere', v8: 'quickLook', v9: 'frost', v10: 'marquee' }
const detailStyleFromServer = (value) =>
  Object.prototype.hasOwnProperty.call(DETAIL_STYLE_NAMES, value)
    ? value
    : Object.keys(DETAIL_STYLE_NAMES).find((key) => DETAIL_STYLE_NAMES[key] === value)
const normalizeDetailScreenStyle = (value) => detailStyleFromServer(value) || defaultSettings.detailScreenStyle

const normalizeGuid = (id) => {
  if (!id || typeof id !== 'string') return id
  const raw = id.replace(/-/g, '')
  if (raw.length !== 32) return id
  return `${raw.slice(0, 8)}-${raw.slice(8, 12)}-${raw.slice(12, 16)}-${raw.slice(16, 20)}-${raw.slice(20)}`
}
const normalizeGuidArray = (arr) => (Array.isArray(arr) ? arr.map(normalizeGuid) : arr)

// For choices the server names differently. This app's own names still read, since older builds
// sent them.
const words = (toServer) => {
  const fromServer = {}
  Object.keys(toServer).forEach((local) => {
    fromServer[local] = local
    fromServer[toServer[local]] = local
  })
  return { toServer: (v) => toServer[v], fromServer: (v) => fromServer[v] }
}

const contentType = words({ both: 'both', movies: 'movies', tv: 'tvshows' })
const rowSort = words({
  PlaylistOrder: 'playlistOrder', SortName: 'name', DateCreated: 'dateAdded', PremiereDate: 'premiereDate',
  OfficialRating: 'rating', Runtime: 'runtime', Random: 'random', CriticRating: 'criticRating', CommunityRating: 'communityRating',
})
const rowSortOrder = words({ Ascending: 'ascending', Descending: 'descending' })
// Each has a SortBy and a SortOrder that go together, since what Auto means depends on the sort.
const SORTED_ROWS = ['favoritesRow', 'collectionsRow', 'genresRow', 'playlistsRow', 'studiosRow', 'audioRows']

// An older word for no preference, which is stored empty.
const trackLanguage = { fromServer: (v) => (v === 'anyLanguage' ? '' : v) }

// The server only knows these minutes, so 30 and 90 seconds go out as the next one up.
const SCREENSAVER_MINUTES = [1, 2, 3, 5, 10, 15, 30]
const screensaverTimeout = {
  toServer: (v) => `m${SCREENSAVER_MINUTES.find((m) => m * 60 >= v) || 30}`,
  fromServer: (v) => {
    const minutes = SCREENSAVER_MINUTES.find((m) => `m${m}` === v)
    return minutes && minutes * 60
  },
}

// Below this a time is the seconds an older build sent, since nothing stored as milliseconds is this short.
const MIN_MS = 100
const seconds = {
  toServer: (v) => (typeof v === 'number' ? Math.round(v * 1000) : undefined),
  fromServer: (v) => (typeof v !== 'number' ? undefined : v < MIN_MS ? v : v / 1000),
}

// A choice this app doesn't offer is left out, so the one already picked stays.
const oneOf = (values) => ({ fromServer: (v) => (values.includes(v) ? v : undefined) })

const POSTER_SIZES_TO_SERVER = { default: 'medium', xlarge: 'extraLarge' }
const POSTER_SIZES_FROM_SERVER = { medium: 'default', extraLarge: 'xlarge' }
const posterSizeFromServer = oneOf(['small', 'default', 'large', 'xlarge', 'grandparents']).fromServer
const LIBRARY_POSTER_SIZES = ['small', 'medium', 'large', 'extraLarge']

// The other clients sync the focus color by name and this app keeps the hex it stands for.
const FOCUS_COLORS = {
  white: '#ffffff', black: '#000000', gray: '#808080', darkBlue: '#003366', purple: '#6a0dad',
  teal: '#008080', navy: '#000080', charcoal: '#36454f', brown: '#8b4513', darkRed: '#8b0000',
  darkGreen: '#006400', slate: '#708090', indigo: '#4b0082', moonfinCyan: '#00a4dc',
  neonPulseMagenta: '#ff2e92', eightBitGold: '#ffcd75',
}
const FOCUS_COLOR_NAMES = Object.keys(FOCUS_COLORS)

// The plugin's admin defaults store an unset list as empty, which would hide every rating.
const surfaceRatingSources = {
  toServer: ratingSourcesToServer,
  fromServer: (v) => (Array.isArray(v) && v.length === 0 ? undefined : normalizeRatingSources(v)),
}

const subtitleWeight = { toServer: (v) => (v ? 700 : 400), fromServer: (v) => v >= 600 }

const VALUE_CONVERSIONS = {
  watchPartyService: oneOf(['moonbase', 'syncplay']),
  homeRowsPosterSize: {
    toServer: (v) => POSTER_SIZES_TO_SERVER[v] || v,
    fromServer: (v) => posterSizeFromServer(POSTER_SIZES_FROM_SERVER[v] || v),
  },
  clockDisplay: { toServer: (v) => v === '24-hour', fromServer: (v) => (v ? '24-hour' : '12-hour') },
  dateFormat: oneOf(DATE_FORMATS),
  focusBorderColor: {
    toServer: (v) => (v ? FOCUS_COLOR_NAMES.find((name) => FOCUS_COLORS[name] === v.toLowerCase()) : ''),
    fromServer: (v) => {
      if (v === '' || isValidHexColor(v)) return v
      const name = FOCUS_COLOR_NAMES.find((key) => key.toLowerCase() === String(v).toLowerCase())
      return name && FOCUS_COLORS[name]
    },
  },
  featuredTrailerMuted: { toServer: (v) => !v, fromServer: (v) => !v },
  mediaBarLibraryIds: { fromServer: normalizeGuidArray },
  mediaBarCollectionIds: { fromServer: normalizeGuidArray },
  screensaverLibraryIds: { fromServer: normalizeGuidArray },
  screensaverCollectionIds: { fromServer: normalizeGuidArray },
  featuredContentType: contentType,
  mediaBarSourceType: {
    fromServer: (v) => (MEDIA_BAR_SOURCES.includes(v) ? v : LEGACY_MEDIA_BAR_SOURCES.includes(v) ? 'random' : undefined),
  },
  mediaBarSortOrder: oneOf(MEDIA_BAR_SORT_ORDERS),
  mediaBarNewReleaseDays: oneOf(NEW_RELEASE_DAYS),
  mediaBarNewMovieDays: oneOf(NEW_MOVIE_DAYS),
  liveTvChannelSortBy: { fromServer: (v) => (['number', 'name', 'favoritesFirst'].includes(v) ? v : undefined) },
  loadingAnimationImage: oneOf(LOADING_IMAGES),
  loadingAnimationSize: oneOf(LOADING_SIZES),
  loadingAnimationPosition: oneOf(LOADING_POSITIONS),
  loadingAnimationSpeed: oneOf(LOADING_SPEEDS),
  seasonalTheme: { fromServer: normalizeSeasonalTheme },
  seasonalDensity: oneOf(SEASONAL_DENSITIES),
  libraryStyle: oneOf(['classic', 'modern', 'docked']),
  libraryPosterSize: oneOf(LIBRARY_POSTER_SIZES),
  playlistPosterSize: oneOf(LIBRARY_POSTER_SIZES),
  bookLibraryStyle: oneOf(['classic', 'readingRoom', 'bookstore']),
  musicLibraryStyle: oneOf(['classic', 'quickAccess', 'immersive']),
  keyboardStyle: oneOf(['native', 'classic', 'glass', 'docked']),
  seerrBadgeStyle: oneOf(['badge', 'banner']),
  mediaTypeBadgeBehavior: oneOf(['always', 'mixedRowsOnly', 'never']),
  seasonalRowCountry: { fromServer: normalizeSeasonalRowCountry },
  seasonalRowHiddenHolidays: { fromServer: normalizeSeasonalHiddenHolidays },
  screensaverContentType: contentType,
  // A toggle here and a three way choice elsewhere. Anything but "never" shows a clock.
  showClock: { toServer: (v) => (v ? 'always' : 'never'), fromServer: (v) => v !== 'never' },
  screensaverMode: { fromServer: (v) => (v === 'off' ? undefined : v) },
  nextUpTimeout: seconds,
  // Both sides label an empty preference Auto, but the other clients store the word.
  audioLanguage: { toServer: (v) => (v === '' ? 'auto' : v), fromServer: (v) => (v === 'auto' ? '' : v) },
  subtitleBold: subtitleWeight,
  subtitleBoldHdr: subtitleWeight,
  subtitleFont: oneOf(['', ...SUBTITLE_FONTS.map((font) => font.family)]),
  // This app predates the foreign mode and calls the flagged one default.
  subtitleMode: { toServer: (v) => (v === 'default' ? 'flagged' : v), fromServer: (v) => (v === 'flagged' ? 'default' : v) },
  unpauseRewind: seconds,
  videoStartDelay: seconds,
  // The admin's default says shows.
  shuffleContentType: { toServer: contentType.toServer, fromServer: (v) => contentType.fromServer(v === 'shows' ? 'tv' : v) },
  watchedIndicatorBehavior: words({ always: 'always', hideCount: 'hideUnwatched', episodesOnly: 'episodesOnly', never: 'never' }),
  genresRowItemFilter: words({ all: 'both', Movie: 'movies', Series: 'series' }),
  ...Object.fromEntries(SORTED_ROWS.map((row) => [`${row}SortBy`, rowSort])),
  ...Object.fromEntries(SORTED_ROWS.map((row) => [`${row}SortOrder`, rowSortOrder])),
  // The server only lists studios by name, so this row has fewer sorts.
  studiosRowSortBy: words({ SortName: 'name', Random: 'random' }),
  subtitleLanguage: trackLanguage,
  fallbackAudioLanguage: trackLanguage,
  fallbackSubtitleLanguage: trackLanguage,
  screensaverTimeout,
  autoAdvanceInterval: seconds,
  mdblistRatingSources: { toServer: ratingSourcesToServer, fromServer: normalizeRatingSources },
  homeRowsMdblistRatingSources: surfaceRatingSources,
  mediaBarMdblistRatingSources: surfaceRatingSources,
  homeRowImageTypes: { toServer: homeRowImageTypesToServer, fromServer: homeRowImageTypesFromServer },
  // Not homeRows, which is this app's row list. An unreadable value keeps the rows' own choices.
  homeRowTypes: {
    toServer: (v) => {
      const rt = readRowTypes(v)
      return rt ? encodeRowTypes(rt, homeRowIdToServer) : undefined
    },
    fromServer: (v) => decodeRowTypes(v, homeRowIdFromServer),
  },
  detailScreenStyle: { toServer: (v) => DETAIL_STYLE_NAMES[v], fromServer: detailStyleFromServer },
  visualTheme: { toServer: (v) => VISUAL_THEME_NAMES[v] || v, fromServer: visualThemeFromServer },
  backdropBlurDetail: blurSetting,
  backdropBlurHome: blurSetting,
  detailOriginalTitleMode: oneOf(DETAIL_ORIGINAL_TITLE_MODES),
  libraryOriginalTitleMode: oneOf(LIBRARY_ORIGINAL_TITLE_MODES),
  navbarPosition: oneOf(['top', 'left']),
  topNavbarStyle: oneOf(['classic', 'tabline', 'atlas']),
  sidebarStyle: oneOf(['classic', 'reel', 'mosaic']),
  featuredBarStyle: oneOf(['moonfin', 'makd', 'bookshelf', 'gallery', 'banner', 'aya', 'off']),
  homeRowsStyle: { fromServer: (v) => (['v1', 'v2', 'carousel', 'classic', 'modern'].includes(v) ? normalizeHomeRowsStyle(v) : undefined) },
  calendarStyle: oneOf(['agenda', 'countdown']),
  homeBackdropStyle: oneOf(['off', 'fullScreen', 'corner', 'top']),
  detailsBackdropEnabled: oneOf([true, false]),
  detailExpandedTabs: oneOf([true, false]),
  onEpisodeCompletion: oneOf(['episodeDetails', 'nextEpisode']),
  // homeRows is missing on purpose. The layout is two server fields that move together.
}

// Kids Mode's picks and grown-ups, set by a server admin. They're read only, since a push from the
// device would overwrite the admin's choice.
const KIDS_MODE_PICKS = ['kidsModeShowIds', 'kidsModeMovieIds', 'kidsModeGameIds', 'kidsModeGrownUps']

export const SYNCABLE_KEYS = [
  'showShuffleButton', 'shuffleContentType', 'showGenresButton',
  'showFavoritesButton', 'showFriendsButton', 'showLiveTvButton', 'showLibrariesInToolbar', 'showLibrariesIndividually',
  'mergeContinueWatchingNextUp',
  'continueWatchingDefaultAction',
  'nextUpMaxDays',
  'hiddenContinueWatchingItems', 'hiddenNextUpSeries',
  'mdblistEnabled', 'mdblistRatingSources', 'tmdbEpisodeRatingsEnabled',
  'mdblistWatchingNowEnabled',
  'imdbTop250MoviesEnabled', 'imdbTop250TvShowsEnabled', 'imdbMostPopularMoviesEnabled',
  'imdbMostPopularTvShowsEnabled', 'imdbLowestRatedMoviesEnabled',
  'imdbRowsSortBy', 'imdbRowsSortOrder', 'tmdbRowsSortBy', 'tmdbRowsSortOrder', 'seerrRowsSortBy', 'seerrRowsSortOrder',
  'sinceYouWatchedSource', 'sinceYouWatchedSourceItem', 'sinceYouWatchedSourceType', 'sinceYouWatchedIncludeWatched',
  'rewatchIncludeMovies', 'rewatchIncludeShows', 'rewatchIncludeCollections', 'rewatchSortBy',
  'navbarPosition', 'topNavbarStyle', 'sidebarStyle', 'featuredBarStyle', 'mediaBarRowPeek', 'featuredContentType', 'featuredItemCount',
  'featuredTrailerPreview', 'featuredTrailerMuted', 'trailerVolume', 'mediaBarTrailerCaptions', 'unifiedLibraryMode', 'mergeLibrariesByType', 'seasonalTheme', 'seasonalDensity', 'seasonalFollower',
  'seasonalRowEnabled', 'seasonalRowCountry', 'seasonalRowHiddenHolidays', 'seasonalRowAllYear',
  'visualTheme', 'customThemeId',
  'showRatingLabels',
  'showRatingBadges',
  'homeRowsMdblistEnabled', 'homeRowsMdblistRatingSources', 'homeRowsTmdbEpisodeRatingsEnabled',
  'homeRowsShowRatingLabels', 'homeRowsShowRatingBadges',
  'mediaBarMdblistEnabled', 'mediaBarMdblistRatingSources', 'mediaBarShowRatingLabels', 'mediaBarShowRatingBadges',
  'themeMusicEnabled', 'themeMusicVolume', 'themeMusicOnHomeRows',
  'homeRowsImageType', 'homeRowImageTypes', 'showClock', 'clockDisplay', 'dateFormat',
  'homeRowOverlay',
  'excludedGenres',
  'autoAdvance', 'autoAdvanceInterval',
  'displayFavoritesRows', 'displayCollectionsRows', 'displayGenresRows', 'displayPlaylistsRows',
  'displayAudioRows', 'displayStudiosRows', 'displayRewatchRow', 'playlistsRowShowEpisodes',
  ...SORTED_ROWS.map((row) => `${row}SortBy`), ...SORTED_ROWS.map((row) => `${row}SortOrder`),
  'genresRowItemFilter', 'collectionsRowShowEpisodes',
  'displayAudioLatest', 'displayAudioLastPlayed', 'displayAudioFavorites', 'displayAudioPlaylists',
  'displayAudioAlbumArtists', 'displayAudioArtists', 'displayAudioAlbums', 'audioSortOption',
  'stillWatchingBehavior', 'watchedIndicatorBehavior', 'showPosterLabels',
  'playbackTimeAboveLeft', 'playbackTimeAboveCenter', 'playbackTimeAboveRight',
  'playbackTimeBelowLeft', 'playbackTimeBelowCenter', 'playbackTimeBelowRight',
  'musicPlaybackTimeDisplay', 'liveTvChannelSortBy',
  'autoPlay', 'onEpisodeCompletion', 'nextUpBehavior', 'nextUpTimeout', 'nextUpCountdownStyle',
  'replaceSkipOutroWithNextUp',
  'showHomeBackdrop', 'homeBackdropStyle', 'detailsBackdropEnabled', 'detailsBackdropShuffle', 'detailsBackdropIntervalMs', 'backdropBlurHome', 'backdropBlurDetail',
  'mediaBarSourceType', 'mediaBarSortOrder', 'mediaBarLibraryIds', 'mediaBarCollectionIds', 'mediaBarExternalLists',
  'mediaBarNewReleaseBanner', 'mediaBarNewReleaseDays', 'mediaBarNewReleaseKinds', 'mediaBarNewMovieDays', 'mediaBarNewMovieDetail', 'mediaBarFollowedFirst',
  'mediaBarOverlayColor', 'mediaBarOverlayOpacity',
  'homeRows', 'homeRowsStyle', 'homeRowTypes', 'modernCardsOnMyMediaRow', 'detailScreenStyle', 'detailOriginalTitleMode', 'detailExpandedTabs', 'fullScreenRows', 'homeRowsPosterSize', 'useSeriesThumbnails',
  'episodePreviewEnabled', 'mediaPreviewMode', 'previewAudioEnabled', 'previewVolume',
  'hideDetailsMediaDescription', 'detailUseSeriesThumbnails', 'detailShowFullDate', 'minimalistEpisodeDetails', 'hideHomeMediaDescription',
  'hideHomeWatchProgress', 'hideHomeUnwatchedCount', 'mediaTypeBadgeBehavior',
  'personPageSortOption', 'personPageGroupItems',
  'personalRatingStyle', 'personalRatingIntervals', 'recentlyReleasedSeriesType', 'mergeRecentRowsByType', 'hideWatchedInRecentRows', 'playlistsGroupByType', 'groupItemsIntoCollections',
  'useDetailedSubHeadings', 'showMediaDetailsOnLibraryPage', 'libraryCardTitles', 'libraryOriginalTitleMode', 'hideBackdropsInLibraries', 'hideLibraryWatchProgress', 'hideLibraryUnwatchedCount', 'libraryStyle', 'bookLibraryStyle', 'showBookDiscoverTab', 'bookFoldersAsSeries', 'musicLibraryStyle',
  'libraryPosterSize', 'playlistPosterSize',
  'keyboardStyle',
  'syncplayEnabled', 'syncplayAutoOpen',
  'showSyncPlayButton',
  'watchPartyService', 'watchPartyChatOverlay', 'watchPartyAlerts',
  'syncPlayAdvancedCorrectionEnabled', 'syncPlayEnableSyncCorrection',
  'syncPlayUseSkipToSync', 'syncPlayMinDelaySkipToSync', 'syncPlayExtraTimeOffset',
  'videoStartDelay', 'cinemaModeEnabled', 'cinemaModeEpisodesEnabled', 'cinemaModeSkipEnabled',
  'audioLanguage', 'fallbackAudioLanguage', 'preferDefaultAudioTrack', 'preferAudioDescription',
  'subtitleLanguage', 'fallbackSubtitleLanguage', 'preferSdhSubtitles', 'preferTextSubtitles', 'preferExternalSubtitles', 'subtitleMode',
  'quickSubtitleToggle', 'quickSubtitleToggleToast',
  'subtitleBold', 'subtitleBoldHdr', 'subtitleStrokeWidth', 'subtitleDropShadow', 'subtitleDropShadowIntensity',
  'subtitleDropShadowOffset', 'subtitleDropShadowBlur', 'subtitleFont',
  'assDirectPlay', 'enablePgsRendering',
  'resumeSubtractDuration', 'unpauseRewind', 'skipBackLength', 'skipForwardLength', 'showChapterMarkers', 'showDescriptionOnPause',
  'controlsHideDelay', 'hdrControlsDimming',
  'maxVideoResolution', 'playerZoomMode', 'mediaSegmentAutoHide',
  'exitConfirmation',
  'diagnosticLoggingEnabled', 'updateNotificationsEnabled',
  'uiLanguage',
  'mergeRadarrSonarrCalendars',
  'radarrCalendarShowCinema', 'radarrCalendarShowDigital', 'radarrCalendarShowPhysical',
  'radarrCalendarShowDate', 'sonarrCalendarShowDate', 'sonarrCalendarShowEpisodeInfo',
  'radarrCalendarHideDownloaded', 'sonarrCalendarHideDownloaded',
  'showSeerrButton', 'seerrShowMissingCollectionItems', 'showSeerrAvailabilityBadges', 'seerrBadgeStyle',
  'showCalendarButton', 'calendarStyle', 'calendarWeekStart', 'calendarScope', 'calendarShowEpisodes', 'calendarShowMovies',
  'calendarLibraryIds', 'calendarIncludeUnmonitored', 'calendarShowSpecials', 'calendarShowBadges', 'calendarColorBy',
  'calendarImageType', 'calendarSpoilerSafe', 'calendarSelectAction', 'calendarRequestButton', 'calendarRowSeeAll',
  'showNextAirDate',
  'showServerMessagesButton',
  'screensaverEnabled', 'screensaverTimeout', 'screensaverDimmingLevel', 'screensaverMode', 'screensaverClockMode',
  'screensaverBackdrop', 'screensaverComponent', 'screensaverMovement',
  'screensaverPosition', 'screensaverSize', 'screensaverContentType',
  'screensaverLibraryIds', 'screensaverCollectionIds', 'screensaverExcludedGenres',
  'screensaverDuringAudio', 'sleepAfterIdle',
  'loadingAnimationImage', 'loadingAnimationSize', 'loadingAnimationPosition', 'loadingAnimationSpeed',
  'showLoadingAnimationText',
  'navbarAlwaysExpanded', 'oledMode', 'themeMusicLoop',
  // Settings this app has no screen for ride along so another client's value survives.
  'showCastButton',
  'classicHomeRowsPadding', 'modernHomeRowsPadding',
  'detailShowTechnicalDetails',
  'hideDetailsMediaDescriptionMovie', 'hideDetailsMediaDescriptionShow', 'hideDetailsMediaDescriptionSeason',
  'hideDetailsMediaDescriptionEpisode', 'hideDetailsMediaDescriptionBoxSet',
  'recommendationSystemSource', 'recommendationsApplyParentalRatingCap',
  'calendarReminders',
  'detailButtonsMaxVisible',
  'detailButtonOrderTv', 'hiddenDetailButtonsTv', 'osdButtonOrderTv', 'hiddenOsdButtonsTv',
  'detailMetadataOrderTv', 'hiddenDetailMetadataTv',
  'hiddenDetailSectionsTv',
  'focusBorderColor',
  'cardFocusZoom',
  'navbarOpacity',
  'navbarColor',
]

export const profileToLocal = (serverProfile) => {
  if (!serverProfile) return {}
  const local = {}
  for (const [rawKey, value] of Object.entries(serverProfile)) {
    if (value === null || value === undefined) continue
    const current = LEGACY_SERVER_KEYS[rawKey]
    if (current && serverProfile[current] != null) continue
    const key = current || rawKey
    const localKey = SERVER_TO_LOCAL[key] || key
    if (SYNCABLE_KEYS.includes(localKey)) {
      const conv = VALUE_CONVERSIONS[localKey]
      const converted = conv && conv.fromServer ? conv.fromServer(value) : value
      // Undefined means the stored value makes no sense here, so keep what we have.
      if (converted === undefined) continue
      local[localKey] = converted
    }
  }
  // The old single switch stands in for the movie and episode switches until those are set.
  if (typeof local.hideDetailsMediaDescription === 'boolean') {
    if (local.hideDetailsMediaDescriptionMovie === undefined) local.hideDetailsMediaDescriptionMovie = local.hideDetailsMediaDescription
    if (local.hideDetailsMediaDescriptionEpisode === undefined) local.hideDetailsMediaDescriptionEpisode = local.hideDetailsMediaDescription
  }
  // Continue Watching syncs on its own server key, while this app keeps it with the other rows.
  const continueWatching = rowImageTypeFromServer(serverProfile.homeImageTypeContinueWatching)
  if (continueWatching) local.homeRowImageTypes = { ...local.homeRowImageTypes, resume: continueWatching }
  // The TMDB and MDBList keys are read only and never pushed back.
  if (serverProfile.tmdbApiKey !== undefined && serverProfile.tmdbApiKey !== null) local.tmdbApiKey = serverProfile.tmdbApiKey
  if (serverProfile.mdblistApiKey !== undefined && serverProfile.mdblistApiKey !== null) local.mdblistApiKey = serverProfile.mdblistApiKey
  KIDS_MODE_PICKS.forEach((key) => {
    if (Array.isArray(serverProfile[key])) local[key] = serverProfile[key]
  })
  return local
}

// With a key list only those keys go out, since every value sent outranks the admin's later
// defaults. Without one the whole profile goes.
export const localToProfile = (localSettings, keys) => {
  const wanted = keys ? new Set(keys) : null
  const sorts = SORTED_ROWS.map((row) => [`${row}SortBy`, `${row}SortOrder`]).filter((pair) => !wanted || pair.some((key) => wanted.has(key)))
  if (wanted) sorts.forEach((pair) => pair.forEach((key) => wanted.add(key)))
  const profile = {}
  for (const key of SYNCABLE_KEYS) {
    if (key === 'homeRows') continue
    if (wanted && !wanted.has(key)) continue
    const value = localSettings[key]
    if (value === undefined || value === null) continue
    const serverKey = LOCAL_TO_SERVER[key] || key
    const conv = VALUE_CONVERSIONS[key]
    const converted = conv && conv.toServer ? conv.toServer(value) : value
    if (converted === undefined) continue
    profile[serverKey] = converted
  }
  // Auto has no name on the server, so it goes out as the direction it gives the row.
  sorts.forEach(([by, order]) => {
    if (localSettings[order] !== undefined) profile[order] = rowSortOrder.toServer(resolveSortOrder(localSettings[by], localSettings[order]))
  })
  // Sent even when unset, so a cleared Continue Watching doesn't come back from the server.
  if (profile.homeRowImageTypes !== undefined) {
    profile.homeImageTypeContinueWatching = localSettings.homeRowImageTypes.resume || ''
  }
  // Both layout fields or neither. homeRowOrder alone makes the server drop the stored
  // homeSections, and before we've read the server's layout we can't preserve its plugin rows.
  const sendsLayout = !wanted || wanted.has('homeRows')
  if (sendsLayout && Array.isArray(localSettings.homeRows) && hasSeenServerLayout()) {
    profile.homeSections = homeRowsToSections(localSettings.homeRows)
    profile.homeRowOrder = homeRowsToRowOrder(localSettings.homeRows)
  }
  return profile
}

const SYNC_PROFILES = ['global', 'desktop', 'mobile', 'tv']
const DEVICE_SYNC_PROFILE = 'tv'
export const activeSyncProfile = (syncProfile) => (SYNC_PROFILES.includes(syncProfile) ? syncProfile : DEVICE_SYNC_PROFILE)

// The active profile wins, then global, then the admin defaults.
export const resolveFromEnvelope = (envelope, adminDefaults, profile) => {
  const active = activeSyncProfile(profile)
  const sources =
    active === 'global'
      ? [envelope && envelope.global, adminDefaults]
      : [envelope && envelope[active], envelope && envelope.global, adminDefaults]
  const layers = sources.map((source) => profileToLocal(source))
  const firstWith = (key) => layers.find((layer) => layer[key] !== undefined)

  const resolved = {}
  for (const key of SYNCABLE_KEYS) {
    const layer = firstWith(key)
    if (layer) resolved[key] = layer[key]
  }
  // A direction from another profile than the sort's was picked for a different sort.
  SORTED_ROWS.forEach((row) => {
    const layer = firstWith(`${row}SortBy`)
    if (layer) resolved[`${row}SortOrder`] = layer[`${row}SortOrder`]
  })
  const firstStored = (key) => {
    const source = sources.find((s) => s && s[key] != null)
    return source ? source[key] : undefined
  }
  const rowImageTypes = profileToLocal({
    homeRowImageTypes: firstStored('homeRowImageTypes'),
    homeImageTypeContinueWatching: firstStored('homeImageTypeContinueWatching'),
  }).homeRowImageTypes
  if (rowImageTypes) resolved.homeRowImageTypes = rowImageTypes
  else delete resolved.homeRowImageTypes
  // Core always sends its universal image type, which only applies with its override on. The row
  // types carry All rows' own.
  if (resolved.homeRowTypes && firstStored('homeRowsImageTypeOverride') === false) delete resolved.homeRowsImageType
  const tmdbLayer = firstWith('tmdbApiKey')
  if (tmdbLayer) resolved.tmdbApiKey = tmdbLayer.tmdbApiKey
  const mdblistLayer = firstWith('mdblistApiKey')
  if (mdblistLayer) resolved.mdblistApiKey = mdblistLayer.mdblistApiKey
  // An admin clearing a list sends no key at all, so a missing one clears this device's copy.
  KIDS_MODE_PICKS.forEach((key) => {
    const layer = firstWith(key)
    resolved[key] = layer ? layer[key] : []
  })

  // The first profile with any layout supplies all of it.
  const enabledById = {
    seasonal: resolved.seasonalRowEnabled === true,
    mdblist_watching_now: resolved.mdblistWatchingNowEnabled === true,
  }
  let homeRows
  for (const source of sources) {
    homeRows = homeRowsFromProfile(source, enabledById)
    if (homeRows !== undefined) break
  }
  if (homeRows !== undefined) resolved.homeRows = homeRows
  return resolved
}

// A burst of changes goes out as one request a second later, carrying the newest values.
const PUSH_DEBOUNCE_MS = 1000
let pushTimer = null
let pendingPush = null
let inFlightPush = null
// Keys changed here that the server hasn't taken yet. A pull landing in between keeps them.
const unpushedKeys = new Set()
// Bumped when the marks are thrown away, so a late send leaves newer marks alone.
let markGeneration = 0
// A push sent while the login pull resolves would lay fresh-install defaults over the profile.
let holdPushesForLoginSync = false
let creds = null

const flushProfilePush = () => {
  if (pushTimer) {
    clearTimeout(pushTimer)
    pushTimer = null
  }
  if (!pendingPush) return inFlightPush || Promise.resolve()
  const { serverUrl, token, profile } = pendingPush
  pendingPush = null
  const sent = Array.from(unpushedKeys)
  if (sent.length === 0) return inFlightPush || Promise.resolve()
  const generation = markGeneration
  inFlightPush = saveMoonfinProfile(profile, localToProfile(settings.all(), sent), serverUrl, token)
    .then(() => {
      if (generation !== markGeneration) return
      sent.forEach((key) => unpushedKeys.delete(key))
    })
    .catch((e) => console.warn(`[settingsSync] pushing the ${profile} profile failed:`, e.message))
  return inFlightPush
}

const forgetUnpushedMarks = () => {
  unpushedKeys.clear()
  markGeneration += 1
}

// Settles even when the server is unreachable, so a reload after it always happens.
export const flushSettingsPush = (timeoutMs = 2000) =>
  Promise.race([
    Promise.resolve().then(flushProfilePush),
    new Promise((resolve) => setTimeout(resolve, timeoutMs)),
  ]).catch(() => {})

const noteChanged = (keys) => {
  const synced = keys.filter((key) => SYNCABLE_KEYS.includes(key))
  if (!synced.length || !settings.get('useMoonfinPlugin')) return
  const profile = activeSyncProfile(settings.get('syncProfile'))
  if (pendingPush && pendingPush.profile !== profile) {
    flushProfilePush()
    forgetUnpushedMarks()
  }
  synced.forEach((key) => unpushedKeys.add(key))
  if (!creds) return
  pendingPush = { serverUrl: creds.serverUrl, token: creds.token, profile }
  if (holdPushesForLoginSync) return
  if (pushTimer) clearTimeout(pushTimer)
  pushTimer = setTimeout(flushProfilePush, PUSH_DEBOUNCE_MS)
}

// Whether the server's value is just what this device sent, so 90 seconds and Auto stay as picked.
const comesFromHere = (key, incoming, prev, resolved) => {
  if (key === 'screensaverTimeout') return screensaverTimeout.toServer(prev[key]) === screensaverTimeout.toServer(incoming)
  if (!key.endsWith('SortOrder') || prev[key] !== 'auto') return false
  const by = key.replace('SortOrder', 'SortBy')
  return resolveSortOrder(resolved[by] || prev[by], 'auto') === incoming
}

// Reads the plugin's profile and applies what changed. Only reads from the server.
const pullFromServer = async (serverUrl, token) => {
  try {
    creds = { serverUrl, token }
    const before = settings.all()
    let adminDefaults = null
    let pluginAnswered = false
    try {
      const ping = await moonfinPing(serverUrl, token, activeSyncProfile(before.syncProfile))
      pluginAnswered = !!ping && ping.installed !== false && ping.settingsSyncEnabled !== false
      if (ping && ping.defaultSettings) adminDefaults = ping.defaultSettings
    } catch (e) {
      // the ping is optional
    }
    // The server's themes land first, so a theme the profile picks is there to draw.
    const [serverData] = await Promise.all([getMoonfinSettings(serverUrl, token), refreshServerThemes(serverUrl, token)])
    if (!serverData && !adminDefaults) return pluginAnswered ? 'empty' : 'unavailable'

    const resolved = resolveFromEnvelope(serverData, adminDefaults, settings.get('syncProfile'))
    const hasServerValues =
      resolved.tmdbApiKey !== undefined || resolved.mdblistApiKey !== undefined || SYNCABLE_KEYS.some((key) => resolved[key] !== undefined)
    if (!hasServerValues) return pluginAnswered ? 'empty' : 'unavailable'
    // A value the profile carries was chosen somewhere, so the setup wizard won't ask about it.
    noteAnsweredSettings(SETUP_QUESTION_KEYS.filter((key) => resolved[key] !== undefined))

    const prev = settings.all()
    // An older app only changes the old row style fields, so where they no longer say what the
    // server's row types work out to, that change goes on top.
    if (resolved.homeRowTypes) resolved.homeRowTypes = withServerFields(resolved.homeRowTypes, resolved, prev)
    const patch = {}
    for (const key of SYNCABLE_KEYS) {
      const incoming = key === 'homeRowImageTypes' && resolved[key] ? { ...prev[key], ...resolved[key] } : resolved[key]
      if (incoming === undefined || unpushedKeys.has(key) || sameSyncedValue(incoming, prev[key])) continue
      // Changed here while the server's answer was on its way.
      if (prev[key] !== before[key] || comesFromHere(key, incoming, prev, resolved)) continue
      patch[key] = incoming
    }
    if (resolved.tmdbApiKey !== undefined && resolved.tmdbApiKey !== prev.tmdbApiKey) patch.tmdbApiKey = resolved.tmdbApiKey
    if (resolved.mdblistApiKey !== undefined && resolved.mdblistApiKey !== prev.mdblistApiKey) patch.mdblistApiKey = resolved.mdblistApiKey
    KIDS_MODE_PICKS.forEach((key) => {
      if (!sameSyncedValue(resolved[key], prev[key])) patch[key] = resolved[key]
    })
    const homeRowsStyle = normalizeHomeRowsStyle('homeRowsStyle' in patch ? patch.homeRowsStyle : prev.homeRowsStyle)
    if (homeRowsStyle !== prev.homeRowsStyle) patch.homeRowsStyle = homeRowsStyle
    else delete patch.homeRowsStyle
    const detailScreenStyle = normalizeDetailScreenStyle('detailScreenStyle' in patch ? patch.detailScreenStyle : prev.detailScreenStyle)
    if (detailScreenStyle !== prev.detailScreenStyle) patch.detailScreenStyle = detailScreenStyle
    else delete patch.detailScreenStyle
    // An old row field can differ from the server's and still work out to the row types already here.
    // Applying that would draw the whole app again at every launch for nothing.
    const result = withRowTypesPatch(prev, patch)
    if (Object.keys(result).some((key) => !sameSyncedValue(result[key], prev[key]))) settings.update(patch, { silent: true })
    findMissingTheme()
    return 'applied'
  } catch (e) {
    console.warn('[settingsSync] pull failed:', e.message)
    return 'error'
  }
}

const syncFromServer = sharePending((serverUrl, token) => `${serverUrl}|${token}`, pullFromServer)

// Tracks which servers went through the first plugin detection, so a server without the
// plugin isn't probed on every sign-in.
const PLUGIN_SYNC_INIT_KEY = 'pluginSyncInitialized'
const PLUGIN_SYNC_MARK = 2
const normalizeServerKey = (serverUrl) => (serverUrl || '').replace(/^https?:\/\//i, '').replace(/\/+$/, '').toLowerCase()

const isServerSyncInitialized = async (serverUrl) => {
  const key = normalizeServerKey(serverUrl)
  if (!key) return false
  const map = await getFromStorage(PLUGIN_SYNC_INIT_KEY)
  const mark = map && map[key]
  // A Plex server marked before Moonbase for Plex existed is looked at once more.
  return isPlexServer(serverUrl) ? mark === PLUGIN_SYNC_MARK : Boolean(mark)
}

const markServerSyncInitialized = async (serverUrl) => {
  const key = normalizeServerKey(serverUrl)
  if (!key) return
  const map = (await getFromStorage(PLUGIN_SYNC_INIT_KEY)) || {}
  if (map[key] === PLUGIN_SYNC_MARK) return
  map[key] = PLUGIN_SYNC_MARK
  await saveToStorage(PLUGIN_SYNC_INIT_KEY, map)
}

const running = {}

// The first time a server is seen it detects the plugin and, when it answers, turns sync on and
// pulls. After that it pulls only while sync stays on.
export const syncOnLogin = async (serverUrl = getServerUrl(), token = getApiKey()) => {
  if (!serverUrl || !token) return
  if (!creds || creds.serverUrl !== serverUrl) forgetUnpushedMarks()
  creds = { serverUrl, token }
  const key = normalizeServerKey(serverUrl)
  if (!key || running[key]) return
  running[key] = true
  holdPushesForLoginSync = true
  try {
    await hydrateServerThemes(serverUrl)
    if (await isServerSyncInitialized(serverUrl)) {
      if (settings.get('useMoonfinPlugin')) await syncFromServer(serverUrl, token)
      // With sync off the theme list still refreshes, and nothing is pulled or pushed.
      else updateServerThemes(serverUrl, token)
      return
    }
    const outcome = await syncFromServer(serverUrl, token)
    if (outcome === 'applied' || outcome === 'empty') {
      settings.set('useMoonfinPlugin', true, { silent: true })
      await markServerSyncInitialized(serverUrl)
    } else if (outcome === 'unavailable') {
      await markServerSyncInitialized(serverUrl)
    }
  } finally {
    running[key] = false
    holdPushesForLoginSync = false
    // Anything queued while the pull ran goes out now with the merged settings.
    if (pendingPush && !pushTimer) pushTimer = setTimeout(flushProfilePush, PUSH_DEBOUNCE_MS)
    applyLogging()
  }
}

// Takes in what other devices changed. Whatever waits here goes out first, so the pull can't bring an
// older value back over it.
let latestPull = Promise.resolve()
export const pullLatestSettings = () => {
  latestPull = latestPull.catch(() => {}).then(async () => {
    if (!creds || holdPushesForLoginSync) return
    if (!settings.get('useMoonfinPlugin')) {
      updateServerThemes(creds.serverUrl, creds.token)
      return
    }
    await flushProfilePush()
    await syncFromServer(creds.serverUrl, creds.token)
    applyLogging()
  })
  return latestPull
}

const currentCreds = () => creds || { serverUrl: getServerUrl(), token: getApiKey() }

// Picking a profile only moves where automatic sync points. A change still waiting goes to the old
// profile first, and nothing is fetched, so the device keeps what it shows until the next sync or
// a Load.
export const selectSyncProfile = (profile) => {
  if (!SYNC_PROFILES.includes(profile)) return
  if (activeSyncProfile(settings.get('syncProfile')) !== profile) {
    flushProfilePush()
    forgetUnpushedMarks()
  }
  settings.set('syncProfile', profile === DEVICE_SYNC_PROFILE ? '' : profile)
}

// Load and Save on the profile sync follows. Load lays the server's profile over this device
// without sending anything back, so a queued push of the values it replaces is dropped. Resolves
// false when the profile holds nothing.
// shortcut: no Reset, which deletes the profile on the server. Add resetProfile if it's wanted.
export const loadSyncProfile = async () => {
  const c = currentCreds()
  const [resolved] = await Promise.all([
    getMoonfinResolvedProfile(activeSyncProfile(settings.get('syncProfile')), c.serverUrl, c.token),
    refreshServerThemes(c.serverUrl, c.token),
  ])
  if (!resolved) return false
  if (pushTimer) clearTimeout(pushTimer)
  pushTimer = null
  pendingPush = null
  forgetUnpushedMarks()
  const local = profileToLocal(resolved)
  // As on a pull, an older app's change to the old row style fields goes on top of the row types,
  // leaving out Core's universal image type while its override is off.
  if (local.homeRowTypes) {
    const fields = resolved.homeRowsImageTypeOverride === false ? { ...local, homeRowsImageType: undefined } : local
    local.homeRowTypes = withServerFields(local.homeRowTypes, fields, settings.all())
  }
  const homeRows = homeRowsFromProfile(resolved, {
    seasonal: local.seasonalRowEnabled === true,
    mdblist_watching_now: local.mdblistWatchingNowEnabled === true,
  })
  if (homeRows !== undefined) local.homeRows = homeRows
  settings.update(local, { silent: true })
  findMissingTheme()
  applyLogging()
  return true
}

export const saveSyncProfile = () => {
  const c = currentCreds()
  return saveMoonfinProfile(activeSyncProfile(settings.get('syncProfile')), localToProfile(settings.all()), c.serverUrl, c.token)
}

// The logging switches reach the logger here rather than from the Settings screen, so one turned
// on survives a restart. Values pulled from the server arrive silently, so the login sync and a
// Load apply them too.
let loggerReady = false
const LOGGING_KEYS = ['serverLogging', 'diagnosticLoggingEnabled']
const applyLogging = () => {
  if (!loggerReady) {
    loggerReady = true
    serverLogger.init({
      getAuth: () => ({ serverUrl: getServerUrl(), accessToken: getApiKey(), serverType: getServerType(), authHeader: getAuthHeader() }),
    })
  }
  serverLogger.setEnabled(settings.get('serverLogging') === true)
  serverLogger.setRecording(settings.get('diagnosticLoggingEnabled') === true)
}

// Changes made anywhere in the app go out to the profile, values pulled from it don't.
settings.onChange((keys) => {
  noteChanged(keys)
  if (keys.some((k) => LOGGING_KEYS.includes(k))) applyLogging()
})
