import $L from '../../services/i18n.js';
import {isRoku} from '../../platform.js';
import {SUBTITLE_FONTS} from '../../services/subtitleFonts';
import {languageTag, normalizeLanguageCode} from '../../utils/audioLanguage';

import {PLAYBACK_TIME_DISPLAYS, PLAYBACK_TIME_SLOTS} from '../../utils/playbackTimeLabels';
import {NEW_EPISODES, NEW_MOVIE, NEW_SEASON, NEW_SERIES} from '../../utils/mediaBarNewRelease';

// Every list is a function so $L runs when the settings screen opens rather than when
// this module is imported, which is before i18n has loaded its bundle.

export const getBitrateOptions = () => [
	{ value: 0, label: $L('Auto (Recommended)') },
	{ value: 120000000, label: $L('120 Mbps') },
	{ value: 80000000, label: $L('80 Mbps') },
	{ value: 60000000, label: $L('60 Mbps') },
	{ value: 40000000, label: $L('40 Mbps') },
	{ value: 20000000, label: $L('20 Mbps') },
	{ value: 10000000, label: $L('10 Mbps') },
	{ value: 5000000, label: $L('5 Mbps') }
];

export const getContentTypeOptions = () => [
	{ value: 'both', label: $L('Movies & TV Shows') },
	{ value: 'movies', label: $L('Movies Only') },
	{ value: 'tv', label: $L('TV Shows Only') }
];

export const getMediaBarSourceOptions = () => [
	{ value: 'random', label: $L('Random') },
	{ value: 'recentlyAdded', label: $L('Recently Added') },
	{ value: 'recentlyReleased', label: $L('Recently Released') },
	{ value: 'newReleases', label: $L('New Releases') }
];

export const getMediaBarSortOrderOptions = () => [
	{ value: 'default', label: $L('Source Default') },
	{ value: 'random', label: $L('Random') },
	{ value: 'dateAddedDesc', label: $L('Date Added (Newest First)') },
	{ value: 'dateAddedAsc', label: $L('Date Added (Oldest First)') },
	{ value: 'releaseDateDesc', label: $L('Release Date (Newest First)') },
	{ value: 'releaseDateAsc', label: $L('Release Date (Oldest First)') }
];

export const getDateFormatOptions = () => [
	{ value: 'system', label: $L('Locale Default') },
	{ value: 'monthDay', label: $L('Month / Day (Nov 10)') },
	{ value: 'dayMonth', label: $L('Day / Month (10 Nov)') }
];

export const getDetailOriginalTitleModeOptions = () => [
	{ value: 'off', label: $L('Off') },
	{ value: 'replace', label: $L('Show Original Title') },
	{ value: 'subtitle', label: $L('Show as Sub-Title') },
	{ value: 'parentheses', label: $L('Show in Parentheses') }
];

export const getLibraryOriginalTitleModeOptions = () => [
	{ value: 'off', label: $L('Off') },
	{ value: 'replace', label: $L('Show Original Title') },
	{ value: 'parentheses', label: $L('Show in Parentheses') }
];

export const getNewReleaseDaysOptions = () => [
	{ value: 7, label: $L('7 days') },
	{ value: 14, label: $L('14 days') },
	{ value: 30, label: $L('30 days') },
	{ value: 60, label: $L('60 days') },
	{ value: 90, label: $L('90 days') }
];

export const getNewMovieDaysOptions = () => [
	{ value: 30, label: $L('30 days') },
	{ value: 60, label: $L('60 days') },
	{ value: 90, label: $L('90 days') },
	{ value: 120, label: $L('120 days') },
	{ value: 180, label: $L('180 days') },
	{ value: 365, label: $L('365 days') }
];

export const getNewReleaseKindOptions = () => [
	{ value: NEW_SERIES, label: $L('New Series') },
	{ value: NEW_SEASON, label: $L('New Season') },
	{ value: NEW_EPISODES, label: $L('New Episodes') },
	{ value: NEW_MOVIE, label: $L('New Movie') }
];

export const getFeaturedBarStyleOptions = () => [
	{ value: 'moonfin', label: $L('Moonfin') },
	{ value: 'makd', label: $L('MakD') },
	{ value: 'bookshelf', label: $L('Bookshelf') },
	{ value: 'gallery', label: $L('Gallery') },
	{ value: 'banner', label: $L('Banner') },
	{ value: 'aya', label: $L('Aya') },
	{ value: 'off', label: $L('Off') }
];

// A length synced from another app that this list doesn't offer is kept as is
export const getAutoAdvanceIntervalOptions = (ctx) => {
	const stored = Number(ctx.settings.autoAdvanceInterval);
	const options = [
		{ value: 5, label: $L('5 seconds') },
		{ value: 10, label: $L('10 seconds') },
		{ value: 15, label: $L('15 seconds') },
		{ value: 30, label: $L('30 seconds') }
	];
	if (stored > 0 && !options.some((o) => o.value === stored)) options.push({ value: stored, label: `${stored}s` });
	return options.sort((a, b) => a.value - b.value);
};

export const getFeaturedItemCountOptions = () => [
	{ value: 5, label: $L('5 items') },
	{ value: 10, label: $L('10 items') },
	{ value: 15, label: $L('15 items') },
	{ value: 20, label: $L('20 items') },
	{ value: 25, label: $L('25 items') },
	{ value: 30, label: $L('30 items') }
];

// 0 to 25 like every client's blur. 3.1's 10 to 40 steps halve onto the same labels.
export const getBlurOptions = () => [
	{ value: 0, label: $L('Off') },
	{ value: 5, label: $L('Light') },
	{ value: 10, label: $L('Medium') },
	{ value: 15, label: $L('Strong') },
	{ value: 20, label: $L('Heavy') },
	{ value: 25, label: $L('Maximum') }
];

export const getDetailsOpacityOptions = () => [
	{ value: 0, label: '0%' },
	{ value: 5, label: '20%' },
	{ value: 10, label: '40%' },
	{ value: 15, label: '60%' },
	{ value: 20, label: '80%' },
	{ value: 25, label: '100%' }
];

export const getDetailButtonsMaxVisibleOptions = () => [
	{value: 0, label: $L('Auto (Theme Default)')},
	{value: 1, label: $L('1 (Play only)')},
	{value: 2, label: '2'},
	{value: 3, label: '3'},
	{value: 4, label: '4'},
	{value: 5, label: '5'},
	{value: 6, label: '6'},
	{value: 7, label: '7'},
	{value: 8, label: '8'},
	{value: 9, label: '9'},
	{value: 10, label: '10'},
	{value: -1, label: $L('All (Horizontal Scroll)')}
];

export const getPerformanceModeOptions = () => [
	{ value: 'auto', label: $L('Auto') },
	{ value: 'high', label: $L('High Quality') },
	{ value: 'mid', label: $L('Balanced') },
	{ value: 'low', label: $L('Performance') }
];

export const getSubtitleSizeOptions = () => [
	{ value: 'small', label: $L('Small'), fontSize: 36 },
	{ value: 'medium', label: $L('Medium'), fontSize: 44 },
	{ value: 'large', label: $L('Large'), fontSize: 52 },
	{ value: 'xlarge', label: $L('Extra Large'), fontSize: 60 }
];

export const getSubtitlePositionOptions = () => [
	{ value: 'bottom', label: $L('Bottom'), offset: 10 },
	{ value: 'lower', label: $L('Lower'), offset: 20 },
	{ value: 'middle', label: $L('Middle'), offset: 30 },
	{ value: 'higher', label: $L('Higher'), offset: 40 },
	{ value: 'absolute', label: $L('Absolute'), offset: 0 }
];

export const getSubtitleStrokeWidthOptions = () => [
	{ value: 100, label: $L('Default') },
	{ value: 150, label: $L('Medium') },
	{ value: 200, label: $L('Large') }
];

export const getSubtitleFontOptions = () => [
	{ value: '', label: $L('Default') },
	...SUBTITLE_FONTS.map(({family}) => ({ value: family, label: family }))
];

export {getSubtitleColorOptions, getSubtitleShadowColorOptions, getSubtitleBackgroundColorOptions} from '../../utils/subtitleConstants';

export const getSeekStepOptions = () => [
	{ value: 5, label: $L('5 seconds') },
	{ value: 10, label: $L('10 seconds') },
	{ value: 20, label: $L('20 seconds') },
	{ value: 30, label: $L('30 seconds') }
];

export const getUiScaleOptions = () => [
	{ value: 0.85, label: $L('Compact') },
	{ value: 0.9, label: $L('Small') },
	{ value: 0.95, label: $L('Slightly Small') },
	{ value: 1.0, label: $L('Default') },
	{ value: 1.05, label: $L('Slightly Large') },
	{ value: 1.1, label: $L('Large') },
	{ value: 1.15, label: $L('Extra Large') },
	{ value: 1.2, label: $L('Huge') },
	{ value: 1.3, label: $L('Maximum') }
];

export const getScreensaverBackdropOptions = () => [
	{ value: 'library', label: $L('Library Art') },
	{ value: 'black', label: $L('Black') },
	{ value: 'moonfin', label: $L('Moonfin') },
	{ value: 'calm', label: $L('Calm') },
	{ value: 'neonPulse', label: $L('Neon Pulse') },
	{ value: 'aurora', label: $L('Aurora') }
];

export const getScreensaverComponentOptions = () => [
	{ value: 'none', label: $L('None') },
	{ value: 'moonfinLogo', label: $L('Moonfin Logo') },
	{ value: 'clock', label: $L('Clock') },
	{ value: 'runner', label: $L('Runner') }
];

export const getScreensaverMovementOptions = () => [
	{ value: 'staticCorner', label: $L('Static') },
	{ value: 'slow', label: $L('Slow') },
	{ value: 'moderate', label: $L('Moderate') },
	{ value: 'fast', label: $L('Fast') },
	{ value: 'ultra', label: $L('Ultra') }
];

export const getScreensaverSizeOptions = () => [
	{ value: 'thumbnail', label: $L('Thumbnail') },
	{ value: 'small', label: $L('Small') },
	{ value: 'medium', label: $L('Medium') },
	{ value: 'large', label: $L('Large') }
];

export const getScreensaverPositionOptions = () => [
	{ value: 'topLeft', label: $L('Top-Left') },
	{ value: 'topCenter', label: $L('Top-Center') },
	{ value: 'topRight', label: $L('Top-Right') },
	{ value: 'middleLeft', label: $L('Middle-Left') },
	{ value: 'middle', label: $L('Middle') },
	{ value: 'middleRight', label: $L('Middle-Right') },
	{ value: 'bottomLeft', label: $L('Bottom-Left') },
	{ value: 'bottomCenter', label: $L('Bottom-Center') },
	{ value: 'bottomRight', label: $L('Bottom-Right') }
];

export const getLoadingAnimationImageOptions = () => [
	{ value: 'none', label: $L('None') },
	{ value: 'moonfinLogo', label: $L('Moonfin Logo') },
	{ value: 'spinner', label: $L('Spinner') },
	{ value: 'runner', label: $L('Runner') },
	{ value: 'moonPhases', label: $L('Moon Phases') },
	{ value: 'moonfinPhases', label: $L('Moonfin Phases') },
	{ value: 'neonfinPhases', label: $L('Neonfin Phases') }
];

export const getLoadingAnimationPositionOptions = () => [
	...getScreensaverPositionOptions(),
	{ value: 'bouncing', label: $L('Bouncing') }
];

export const getLoadingAnimationSpeedOptions = () =>
	getScreensaverMovementOptions().filter((option) => option.value !== 'staticCorner');

export const getScreensaverTimeoutOptions = () => [
	{ value: 30, label: $L('30 seconds') },
	{ value: 60, label: $L('1 minute') },
	{ value: 90, label: $L('90 seconds') },
	{ value: 120, label: $L('2 minutes') },
	{ value: 180, label: $L('3 minutes') },
	{ value: 300, label: $L('5 minutes') }
];

export const getScreensaverDimmingOptions = () => [
	{ value: 0, label: $L('Off') },
	{ value: 25, label: $L('25%') },
	{ value: 50, label: $L('50%') },
	{ value: 75, label: $L('75%') },
	{ value: 100, label: $L('100%') }
];

export const getSleepAfterIdleOptions = () => [
	{ value: 0, label: $L('Off') },
	...[15, 30, 60, 120].map((minutes) => ({ value: minutes, label: $L('{minutes} min').replace('{minutes}', minutes) }))
];

export const getWatchPartyServiceOptions = () => [
	{ value: 'moonbase', label: $L('Watch Party') },
	{ value: 'syncplay', label: $L('SyncPlay') }
];

export const getNavPositionOptions = () => [
	{ value: 'top', label: $L('Top Bar') },
	{ value: 'left', label: $L('Left Sidebar') }
];

export const getTopNavbarStyleOptions = () => [
	{ value: 'classic', label: $L('Classic') },
	{ value: 'tabline', label: $L('Tabline') },
	{ value: 'atlas', label: $L('Atlas') }
];

export const topNavbarStyleHint = (style) => ({
	classic: $L('The standard bar'),
	tabline: $L('Text tabs with an underline, no pill'),
	atlas: $L('Tabs open a panel with shortcuts and artwork')
})[style];

export const getSidebarStyleOptions = () => [
	{ value: 'classic', label: $L('Classic') },
	{ value: 'reel', label: $L('Reel') },
	{ value: 'mosaic', label: $L('Mosaic') }
];

export const sidebarStyleHint = (style) => ({
	classic: $L('The standard sidebar'),
	reel: $L('A wheel that turns through the destinations'),
	mosaic: $L('A panel of tiles with library artwork')
})[style];

export const getWatchedIndicatorOptions = () => [
	{ value: 'always', label: $L('Always') },
	{ value: 'hideCount', label: $L('Hide Unwatched Count') },
	{ value: 'episodesOnly', label: $L('Episodes Only') },
	{ value: 'never', label: $L('Never') }
];

export const getPosterSizeOptions = () => [
	{ value: 'small', label: $L('Small') },
	{ value: 'default', label: $L('Default') },
	{ value: 'large', label: $L('Large') },
	{ value: 'xlarge', label: $L('Extra Large') },
	{ value: 'grandparents', label: $L('Grandparents') }
];

export const getImageTypeOptions = () => [
	{ value: 'poster', label: $L('Poster') },
	{ value: 'backdrop', label: $L('Backdrop') },
	{ value: 'logo', label: $L('Logo') },
	{ value: 'thumb', label: $L('Thumb') },
	{ value: 'banner', label: $L('Banner') }
];

export const getHomeBackdropStyleOptions = () => [
	{ value: 'off', label: $L('Off') },
	{ value: 'fullScreen', label: $L('Full Screen') },
	{ value: 'corner', label: $L('Corner') },
	{ value: 'top', label: $L('Top') }
];

export const getMediaPreviewModeOptions = () => [
	{ value: 'off', label: $L('Off') },
	{ value: 'media', label: $L('Media Preview') },
	{ value: 'trailer', label: $L('Trailer Preview') }
];

export const getLibraryStyleOptions = () => [
	{ value: 'classic', label: $L('Classic') },
	{ value: 'modern', label: $L('Modern') },
	{ value: 'docked', label: $L('Docked') }
];

export const getBookLibraryStyleOptions = () => [
	{ value: 'classic', label: $L('Classic') },
	{ value: 'readingRoom', label: $L('Reading Room') },
	{ value: 'bookstore', label: $L('Bookstore') }
];

export const getMusicLibraryStyleOptions = () => [
	{ value: 'classic', label: $L('Classic') },
	{ value: 'quickAccess', label: $L('Quick Access') },
	{ value: 'immersive', label: $L('Immersive') }
];

export const getModernCardTransitionSpeedOptions = () => [
	{ value: 'extraSlow', label: $L('Extra Slow') },
	{ value: 'slow', label: $L('Slow') },
	{ value: 'medium', label: $L('Medium') },
	{ value: 'fast', label: $L('Fast') },
	{ value: 'off', label: $L('Off') }
];

export const getDetailScreenStyleOptions = () => [
	{ value: 'v2', label: $L('Modern') },
	{ value: 'v3', label: $L('Spotlight') },
	{ value: 'v4', label: $L('Nouveau') },
	{ value: 'v5', label: $L('Minimalist') },
	{ value: 'v6', label: $L('Stage') },
	{ value: 'v7', label: $L('Premiere') },
	{ value: 'v8', label: $L('Quick Look') },
	{ value: 'v9', label: $L('Frost') },
	{ value: 'v10', label: $L('Marquee') },
	{ value: 'v1', label: $L('Classic') }
];

export const getPersonalRatingStyleOptions = () => [
	{ value: 'thumbs', label: $L('Like / dislike') },
	{ value: 'stars', label: $L('5 stars') },
	{ value: 'numeric', label: $L('Numeric score out of 10') }
];

export const getPersonalRatingIntervalOptions = (style) => {
	const [whole, half, quarter] = style === 'stars' ? [6, 11, 21] : [11, 21, 41];
	return [
		{ value: whole, label: $L('Whole (1)') },
		{ value: half, label: $L('Half (0.5)') },
		{ value: quarter, label: $L('Quarter (0.25)') }
	];
};

export const getHomeRowSortOptions = () => [
	{ value: 'SortName', label: $L('Name') },
	{ value: 'DateCreated', label: $L('Date Added') },
	{ value: 'PremiereDate', label: $L('Premiere Date') },
	{ value: 'OfficialRating', label: $L('Rating') },
	{ value: 'Runtime', label: $L('Runtime') },
	{ value: 'Random', label: $L('Random') },
	{ value: 'CriticRating', label: $L('Critic rating') },
	{ value: 'CommunityRating', label: $L('Community Rating') }
];

// Jellyfin lists studios by name only, so these are the orders the Studios row can give.
export const getStudioSortOptions = () => [
	{ value: 'SortName', label: $L('Name') },
	{ value: 'Random', label: $L('Random') }
];

// Playlist and collection rows can also follow the curated arrangement
export const getPlaylistCollectionSortOptions = () => [
	{ value: 'PlaylistOrder', label: $L('Playlist Order') },
	...getHomeRowSortOptions()
];

export const getGenresRowItemFilterOptions = () => [
	{ value: 'all', label: $L('Movies & TV Shows') },
	{ value: 'Movie', label: $L('Movies') },
	{ value: 'Series', label: $L('TV Shows') }
];

export const getRecommendationSystemSourceOptions = () => [
	{ value: 'local', label: $L('Moonfin Recommends') },
	{ value: 'server', label: $L('Server Recommends') },
	{ value: 'online', label: $L('TMDb Similarity') },
	{ value: 'hybrid', label: $L('Hybrid') }
];

// The details row and the home rows offer the same three engines.
export const getSinceYouWatchedSourceOptions = getRecommendationSystemSourceOptions;

export const getSinceYouWatchedSourceItemOptions = () => [
	{ value: 'recentlyWatched', label: $L('Recently Watched') },
	{ value: 'favorites', label: $L('Favorites') },
	{ value: 'random', label: $L('Random') }
];

export const getSinceYouWatchedSourceTypeOptions = () => [
	{ value: 'movies', label: $L('Movies') },
	{ value: 'shows', label: $L('TV Shows') },
	{ value: 'both', label: $L('Movies & TV Shows') }
];

export const getRewatchSortOptions = () => [
	{ value: 'recentlyWatched', label: $L('Recently Watched') },
	{ value: 'random', label: $L('Random') }
];

export const getServerSortOptions = () => [
	{ value: 'name', label: $L('Server name') },
	{ value: 'recent', label: $L('Recently Used') },
	{ value: 'added', label: $L('Date Added') }
];

export const getContinueWatchingDefaultActionOptions = () => [
	{ value: 'details', label: $L('Go to Details') },
	{ value: 'play', label: $L('Play immediately') }
];

export const getNextUpMaxDaysOptions = () => [
	{ value: 0, label: $L('No limit') },
	{ value: 30, label: $L('30 days') },
	{ value: 90, label: $L('90 days') },
	{ value: 180, label: $L('180 days') },
	{ value: 365, label: $L('365 days') },
	{ value: 730, label: $L('730 days') }
];

export const getAudioLanguageOptions = () => [
	{ value: '', label: $L('Auto') },
	{ value: 'originallanguage', label: $L('Original Language') },
	{ value: 'eng', label: $L('English') },
	{ value: 'spa', label: $L('Spanish') },
	{ value: 'fra', label: $L('French') },
	{ value: 'deu', label: $L('German') },
	{ value: 'ita', label: $L('Italian') },
	{ value: 'por', label: $L('Portuguese') },
	{ value: 'jpn', label: $L('Japanese') },
	{ value: 'kor', label: $L('Korean') },
	{ value: 'zho', label: $L('Chinese') },
	{ value: 'afr', label: $L('Afrikaans') },
	{ value: 'ara', label: $L('Arabic') },
	{ value: 'bel', label: $L('Belarusian') },
	{ value: 'ben', label: $L('Bengali') },
	{ value: 'bul', label: $L('Bulgarian') },
	{ value: 'cat', label: $L('Catalan') },
	{ value: 'ces', label: $L('Czech') },
	{ value: 'cym', label: $L('Welsh') },
	{ value: 'dan', label: $L('Danish') },
	{ value: 'ell', label: $L('Greek') },
	{ value: 'est', label: $L('Estonian') },
	{ value: 'fas', label: $L('Persian') },
	{ value: 'fin', label: $L('Finnish') },
	{ value: 'glg', label: $L('Galician') },
	{ value: 'heb', label: $L('Hebrew') },
	{ value: 'hin', label: $L('Hindi') },
	{ value: 'hrv', label: $L('Croatian') },
	{ value: 'hun', label: $L('Hungarian') },
	{ value: 'ind', label: $L('Indonesian') },
	{ value: 'kan', label: $L('Kannada') },
	{ value: 'kaz', label: $L('Kazakh') },
	{ value: 'lav', label: $L('Latvian') },
	{ value: 'lit', label: $L('Lithuanian') },
	{ value: 'mal', label: $L('Malayalam') },
	{ value: 'mkd', label: $L('Macedonian') },
	{ value: 'mon', label: $L('Mongolian') },
	{ value: 'nld', label: $L('Dutch') },
	{ value: 'nob', label: $L('Norwegian') },
	{ value: 'pan', label: $L('Punjabi') },
	{ value: 'pol', label: $L('Polish') },
	{ value: 'ron', label: $L('Romanian') },
	{ value: 'rus', label: $L('Russian') },
	{ value: 'sin', label: $L('Sinhala') },
	{ value: 'slk', label: $L('Slovak') },
	{ value: 'slv', label: $L('Slovenian') },
	{ value: 'sqi', label: $L('Albanian') },
	{ value: 'srp', label: $L('Serbian') },
	{ value: 'swa', label: $L('Swahili') },
	{ value: 'swe', label: $L('Swedish') },
	{ value: 'tam', label: $L('Tamil') },
	{ value: 'tel', label: $L('Telugu') },
	{ value: 'tgl', label: $L('Tagalog') },
	{ value: 'tha', label: $L('Thai') },
	{ value: 'tur', label: $L('Turkish') },
	{ value: 'uig', label: $L('Uyghur') },
	{ value: 'ukr', label: $L('Ukrainian') },
	{ value: 'vie', label: $L('Vietnamese') }
];

export const getSubtitleLanguageOptions = () => [
	{ value: '', label: $L('None') },
	...getAudioLanguageOptions().filter((o) => o.value && o.value !== 'originallanguage')
];

// The stored values are what the player acts on, so Flagged keeps the value 'default'. It asks
// the server which track its own subtitle preferences flag.
export const getSubtitleModeOptions = () => [
	{ value: 'default', label: $L('Flagged') },
	{ value: 'always', label: $L('Always') },
	{ value: 'foreign', label: $L('Foreign') },
	{ value: 'forced', label: $L('Forced') },
	{ value: 'none', label: $L('None') }
];

// What each subtitle mode does, under its name in the picker
export const subtitleModeHint = (mode) => ({
	default: $L('Plays tracks internally flagged in the media file\'s metadata as "default" or "forced".'),
	always: $L('Automatically loads and displays subtitles every time a video starts.'),
	foreign: $L('Automatically turns on subtitles if the default audio track is in a foreign language.'),
	forced: $L('Only loads subtitles explicitly tagged with the forced metadata flag.'),
	none: $L('Completely disables automatic subtitle loading.')
})[mode];

export const getSortOrderOptions = () => [
	{ value: 'auto', label: $L('Auto') },
	{ value: 'Ascending', label: $L('Ascending') },
	{ value: 'Descending', label: $L('Descending') }
];

export const getExternalRowSortByOptions = () => [
	{ value: 'none', label: $L('Default (List Order)') },
	{ value: 'name', label: $L('Name') },
	{ value: 'releaseDate', label: $L('Release Date') },
	{ value: 'rating', label: $L('Rating') },
	{ value: 'popularity', label: $L('Popularity') },
	{ value: 'shuffle', label: $L('Shuffle') }
];

export const getExternalRowSortOrderOptions = () => [
	{ value: 'ascending', label: $L('Ascending') },
	{ value: 'descending', label: $L('Descending') }
];

export const getSeerrBadgeStyleOptions = () => [
	{ value: 'badge', label: $L('Badge') },
	{ value: 'banner', label: $L('Banner') }
];

export const getMediaTypeBadgeOptions = () => [
	{ value: 'always', label: $L('Always') },
	{ value: 'mixedRowsOnly', label: $L('Mixed Rows Only') },
	{ value: 'never', label: $L('Never') }
];

export const getOledModeOptions = () => [
	{ value: 'off', label: $L('Off') },
	{ value: 'subtle', label: $L('Subtle') },
	{ value: 'vivid', label: $L('Vivid') }
];

export const getAutoLoginOptions = () => [
	{ value: 'disabled', label: $L('Disabled') },
	{ value: 'lastUser', label: $L('Last User') },
	{ value: 'currentUser', label: $L('Current User') }
];

export const getResumeRewindOptions = () => [
	{ value: '0', label: $L('Disabled') },
	{ value: '5', label: $L('5 seconds') },
	{ value: '10', label: $L('10 seconds') },
	{ value: '15', label: $L('15 seconds') },
	{ value: '30', label: $L('30 seconds') }
];

export const getSkipLengthOptions = () => [
	{ value: 1000, label: $L('1 second') },
	{ value: 3000, label: $L('3 seconds') },
	{ value: 5000, label: $L('5 seconds') },
	{ value: 10000, label: $L('10 seconds') },
	{ value: 15000, label: $L('15 seconds') },
	{ value: 30000, label: $L('30 seconds') },
	{ value: 45000, label: $L('45 seconds') },
	{ value: 60000, label: $L('60 seconds') }
];

export const getControlsHideDelayOptions = () => [
	{ value: 1000, label: $L('1 second') },
	{ value: 3000, label: $L('3 seconds') },
	{ value: 5000, label: $L('5 seconds') }
];

export const getMaxResolutionOptions = () => [
	{ value: 'auto', label: $L('Auto') },
	{ value: 'res480p', label: $L('480p') },
	{ value: 'res720p', label: $L('720p') },
	{ value: 'res1080p', label: $L('1080p') },
	{ value: 'res2160p', label: $L('2160p (4K)') }
];

export const getTrickplayModeOptions = () => [
	{ value: 'disabled', label: $L('Disabled') },
	{ value: 'single', label: $L('Single Thumbnail') },
	{ value: 'strip', label: $L('Filmstrip') },
	{ value: 'full', label: $L('Full Screen') }
];

// Roku's player always keeps the picture's shape, so it has no Stretch.
export const getZoomModeOptions = () => [
	{ value: 'fit', label: $L('Fit') },
	{ value: 'autoCrop', label: $L('Zoom to Fill') },
	...(isRoku() ? [] : [{ value: 'stretch', label: $L('Stretch') }])
];

export const getMediaSegmentAutoHideOptions = () => [
	{ value: 's5', label: $L('5 seconds') },
	{ value: 's10', label: $L('10 seconds') },
	{ value: 'off', label: $L('Off') }
];

// The row's chip has room for the value, and the picker for the explanation
export const getPassthroughModeOptions = () => [
	{ value: 'auto', label: $L('Auto (match detected device support)'), chip: $L('Auto') },
	{ value: 'manual', label: $L('Manual (choose formats below)'), chip: $L('Manual') },
	{ value: 'disabled', label: $L('Disabled (always decode on this device)'), chip: $L('Disabled') }
];

export const getMaxAudioChannelsOptions = () => [
	{ value: 0, label: $L('Auto Detect (Hardware Default)'), chip: $L('Auto Detect') },
	{ value: 1, label: $L('Mono') },
	{ value: 2, label: $L('Stereo') },
	{ value: 3, label: $L('3.0') },
	{ value: 4, label: $L('4.0') },
	{ value: 5, label: $L('5.0') },
	{ value: 6, label: $L('5.1') },
	{ value: 7, label: $L('6.1') },
	{ value: 8, label: $L('7.1') }
];

// Codec names stay as they are in every language.
export const getTranscodeAudioCodecOptions = () => [
	{ value: 'aac', label: 'AAC' },
	{ value: 'ac3', label: 'AC3' },
	{ value: 'eac3', label: 'EAC3' },
	{ value: 'dts', label: 'DTS' },
	{ value: 'truehd', label: 'TrueHD' },
	{ value: 'flac', label: 'FLAC' },
	{ value: 'alac', label: 'ALAC' },
	{ value: 'mp3', label: 'MP3' },
	{ value: 'mp2', label: 'MP2' },
	{ value: 'opus', label: 'Opus' },
	{ value: 'vorbis', label: 'Vorbis' },
	{ value: 'pcm', label: 'PCM' }
];

export const getRatingSourceOptions = () => [
	{ value: 'personal', label: $L('My Rating') },
	{ value: 'stars', label: $L('Community Rating') },
	{ value: 'imdb', label: $L('IMDb') },
	{ value: 'tmdb', label: $L('TMDB') },
	{ value: 'tomatoes', label: $L('Rotten Tomatoes (Critics)') },
	{ value: 'tomatoes_audience', label: $L('Rotten Tomatoes (Audience)') },
	{ value: 'metacritic', label: $L('Metacritic') },
	{ value: 'metacriticuser', label: $L('Metacritic (User)') },
	{ value: 'trakt', label: $L('Trakt') },
	{ value: 'letterboxd', label: $L('Letterboxd') },
	{ value: 'rogerebert', label: $L('Roger Ebert') },
	{ value: 'myanimelist', label: $L('MyAnimeList') }
];

export const getOnEpisodeCompletionOptions = () => [
	{ value: 'episodeDetails', label: $L('Episode Details') },
	{ value: 'nextEpisode', label: $L('Next Episode') }
];

export const getNextUpBehaviorOptions = () => [
	{ value: 'extended', label: $L('Extended') },
	{ value: 'minimal', label: $L('Minimal') },
	{ value: 'disabled', label: $L('Disabled') }
];

// Every language Moonfin ships, each named in itself. The labels skip $L on purpose, since a
// language picker that renames the entries into the current language is useless to anyone
// looking for their own.
export const getUiLanguageOptions = () => [
	{ value: 'af', label: 'Afrikaans' },
	{ value: 'id', label: 'Bahasa Indonesia' },
	{ value: 'ca', label: 'Català' },
	{ value: 'cy', label: 'Cymraeg' },
	{ value: 'da', label: 'Dansk' },
	{ value: 'de', label: 'Deutsch' },
	{ value: 'et', label: 'Eesti' },
	{ value: 'en-GB', label: 'English (UK)' },
	{ value: 'en-US', label: 'English (US)' },
	{ value: 'es', label: 'Español' },
	{ value: 'es-419', label: 'Español (América Latina)' },
	{ value: 'es-AR', label: 'Español (Argentina)' },
	{ value: 'es-MX', label: 'Español (México)' },
	{ value: 'es-DO', label: 'Español (República Dominicana)' },
	{ value: 'eo', label: 'Esperanto' },
	{ value: 'fr', label: 'Français' },
	{ value: 'gl', label: 'Galego' },
	{ value: 'hr', label: 'Hrvatski' },
	{ value: 'it', label: 'Italiano' },
	{ value: 'sw', label: 'Kiswahili' },
	{ value: 'lv', label: 'Latviešu' },
	{ value: 'lt', label: 'Lietuvių' },
	{ value: 'hu', label: 'Magyar' },
	{ value: 'nl', label: 'Nederlands' },
	{ value: 'nb', label: 'Norsk Bokmål' },
	{ value: 'pl', label: 'Polski' },
	{ value: 'pt', label: 'Português' },
	{ value: 'pt-BR', label: 'Português (Brasil)' },
	{ value: 'pt-PT', label: 'Português (Portugal)' },
	{ value: 'ro', label: 'Română' },
	{ value: 'sq', label: 'Shqip' },
	{ value: 'sk', label: 'Slovenčina' },
	{ value: 'sl', label: 'Slovenščina' },
	{ value: 'fi', label: 'Suomi' },
	{ value: 'sv', label: 'Svenska' },
	{ value: 'tl', label: 'Tagalog' },
	{ value: 'vi', label: 'Tiếng Việt' },
	{ value: 'tr', label: 'Türkçe' },
	{ value: 'cs', label: 'Čeština' },
	{ value: 'el', label: 'Ελληνικά' },
	{ value: 'be', label: 'Беларуская' },
	{ value: 'bg', label: 'Български' },
	{ value: 'mk', label: 'Македонски' },
	{ value: 'mn', label: 'Монгол' },
	{ value: 'ru', label: 'Русский' },
	{ value: 'sr', label: 'Српски' },
	{ value: 'uk', label: 'Українська' },
	{ value: 'kk', label: 'Қазақша' },
	{ value: 'he', label: 'עברית' },
	{ value: 'ug', label: 'ئۇيغۇرچە' },
	{ value: 'ar', label: 'العربية' },
	{ value: 'fa', label: 'فارسی' },
	{ value: 'hi', label: 'हिन्दी' },
	{ value: 'bn', label: 'বাংলা' },
	{ value: 'pa', label: 'ਪੰਜਾਬੀ' },
	{ value: 'ta', label: 'தமிழ்' },
	{ value: 'te', label: 'తెలుగు' },
	{ value: 'kn', label: 'ಕನ್ನಡ' },
	{ value: 'ml', label: 'മലയാളം' },
	{ value: 'si', label: 'සිංහල' },
	{ value: 'th', label: 'ไทย' },
	{ value: 'zh', label: '中文' },
	{ value: 'zh-Hant', label: '中文 (繁體)' },
	{ value: 'ja', label: '日本語' },
	{ value: 'yue-CN', label: '粤语 (简体)' },
	{ value: 'yue', label: '粵語' },
	{ value: 'yue-HK', label: '粵語 (繁體)' },
	{ value: 'ko', label: '한국어' }
];

// A track's language in its own name, like Español, for Kids Mode's language button.
export const languageOwnName = (code) => {
	const two = languageTag(code);
	const own = two && getUiLanguageOptions().find((o) => o.value.split('-')[0] === two);
	if (own) return own.label.replace(/\s*\(.*\)$/, '');
	const english = getAudioLanguageOptions().find((o) => o.value && o.value === normalizeLanguageCode(code));
	return english ? english.label : code;
};

export const getNextUpCountdownStyleOptions = () => [
	{ value: 'progressBar', label: $L('Progress Bar') },
	{ value: 'timer', label: $L('Timer') },
	{ value: 'both', label: $L('Both') },
	{ value: 'none', label: $L('None') }
];

export const getStillWatchingBehaviorOptions = () => [
	{ value: 'disabled', label: $L('Off') },
	{ value: 'short_', label: $L('2 episodes') },
	{ value: 'medium', label: $L('3 episodes') },
	{ value: 'long_', label: $L('5 episodes') },
	{ value: 'veryLong', label: $L('8 episodes') }
];

// Built from the lists the formatter switches on, so nothing can be offered here that
// renders as nothing. A value with no label of its own is left out rather than shown
// under someone else's.
const PLAYBACK_TIME_LABELS = {
	none: () => $L('Hidden'),
	elapsed: () => $L('Time elapsed'),
	totalDuration: () => $L('Total duration'),
	timeRemaining: () => $L('Time remaining'),
	endsAt: () => $L('Ends at'),
	time: () => $L('Current Time')
};

const playbackTimeOptions = (values) => values
	.filter((value) => PLAYBACK_TIME_LABELS[value])
	.map((value) => ({ value, label: PLAYBACK_TIME_LABELS[value]() }));

export const getPlaybackTimeSlotOptions = () => playbackTimeOptions(PLAYBACK_TIME_SLOTS);

export const getPlaybackTimeDisplayOptions = () => playbackTimeOptions(PLAYBACK_TIME_DISPLAYS);

export const getMediaSegmentActionOptions = () => [
	{ value: 'ask', label: $L('Ask to Skip') },
	{ value: 'auto', label: $L('Auto Skip') },
	{ value: 'none', label: $L("Don't Skip") }
];

export const getSeasonalThemeOptions = () => [
	{ value: 'none', label: $L('None') },
	{ value: 'snow', label: $L('Snow') },
	{ value: 'christmas', label: $L('Christmas') },
	{ value: 'fireworks', label: $L('Fireworks') },
	{ value: 'confetti', label: $L('Confetti') },
	{ value: 'petals', label: $L('Spring Petals') },
	{ value: 'fireflies', label: $L('Fireflies') },
	{ value: 'leaves', label: $L('Falling Leaves') },
	{ value: 'halloween', label: $L('Halloween') },
	{ value: 'valentines', label: $L("Valentine's Day") },
	{ value: 'easter', label: $L('Easter') },
	{ value: 'pride', label: $L('Pride') },
	{ value: 'lunar', label: $L('Lunar New Year') },
	{ value: 'diwali', label: $L('Diwali') }
];

export const getSeasonalDensityOptions = () => [
	{ value: 'light', label: $L('Light') },
	{ value: 'normal', label: $L('Normal') },
	{ value: 'heavy', label: $L('Heavy') }
];

export const getAccentColorOptions = () => [
	{ value: '', label: $L('Theme Default') },
	{ value: '#ffffff', label: $L('White') },
	{ value: '#000000', label: $L('Black') },
	{ value: '#808080', label: $L('Gray') },
	{ value: '#003366', label: $L('Dark Blue') },
	{ value: '#6a0dad', label: $L('Purple') },
	{ value: '#008080', label: $L('Teal') },
	{ value: '#000080', label: $L('Navy') },
	{ value: '#36454f', label: $L('Charcoal') },
	{ value: '#8b4513', label: $L('Brown') },
	{ value: '#8b0000', label: $L('Dark Red') },
	{ value: '#006400', label: $L('Dark Green') },
	{ value: '#708090', label: $L('Slate') },
	{ value: '#4b0082', label: $L('Indigo') },
	{ value: '#00a4dc', label: $L('Moonfin Cyan') },
	{ value: '#ff2e92', label: $L('Neon Magenta') },
	{ value: '#ffcd75', label: $L('8-bit Gold') }
];

// The color the navigation and media bar surfaces tint themselves with.
export const getOverlayColorOptions = () => [
	{ value: 'gray', label: $L('Gray') },
	{ value: 'black', label: $L('Black') },
	{ value: 'dark_blue', label: $L('Dark Blue') },
	{ value: 'purple', label: $L('Purple') },
	{ value: 'teal', label: $L('Teal') },
	{ value: 'navy', label: $L('Navy') },
	{ value: 'charcoal', label: $L('Charcoal') },
	{ value: 'brown', label: $L('Brown') },
	{ value: 'dark_red', label: $L('Dark Red') },
	{ value: 'dark_green', label: $L('Dark Green') },
	{ value: 'slate', label: $L('Slate') },
	{ value: 'indigo', label: $L('Indigo') },
	{ value: 'moonfinCyan', label: $L('Moonfin Cyan') },
	{ value: 'neonPulseMagenta', label: $L('Neon Magenta') }
];

export const getAgeRatingOptions = () => [
	{ value: 0, label: $L('G') },
	{ value: 7, label: $L('PG') },
	{ value: 13, label: $L('PG-13') },
	{ value: 17, label: $L('R') },
	{ value: 18, label: $L('NC-17') }
];

export const getLabel = (options, value, fallback) => {
	const option = options.find((o) => o.value === value);
	return option?.label || fallback;
};

// What a picker row shows on its chip, the short form when an option has one
export const getChipLabel = (options, value, fallback) => {
	const option = options.find((o) => o.value === value);
	return option?.chip || option?.label || fallback;
};

export const getEnabledRatingSourcesSummary = (sources) => {
	const enabled = Array.isArray(sources) ? sources : [];
	if (enabled.length === 0) return $L('None');
	return getRatingSourceOptions()
		.filter((option) => enabled.includes(option.value))
		.map((option) => option.label)
		.join(', ');
};

export const getRecentlyReleasedSeriesTypeOptions = () => [
	{ value: 'series', label: $L('Series') },
	{ value: 'season', label: $L('Season') },
	{ value: 'episode', label: $L('Episode') }
];

export const getCalendarStyleOptions = () => [
	{ value: 'agenda', label: $L('Agenda') },
	{ value: 'countdown', label: $L('Countdown') }
];

export const getCalendarWeekStartOptions = () => [
	{ value: 'locale', label: $L('Auto') },
	{ value: 'sunday', label: $L('Sunday') },
	{ value: 'monday', label: $L('Monday') }
];

export const getCalendarScopeOptions = () => [
	{ value: 'everything', label: $L('Everything') },
	{ value: 'myShows', label: $L('My shows') }
];

export const getCalendarColorByOptions = () => [
	{ value: 'type', label: $L('Type') },
	{ value: 'status', label: $L('Status') }
];

export const getCalendarImageTypeOptions = () => [
	{ value: 'poster', label: $L('Poster') },
	{ value: 'thumb', label: $L('Thumbnail') }
];

export const getCalendarSelectActionOptions = () => [
	{ value: 'details', label: $L('Open details') },
	{ value: 'play', label: $L('Play when in library') }
];
