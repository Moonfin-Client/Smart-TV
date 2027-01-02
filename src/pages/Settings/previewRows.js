import {KIND, SETTINGS_SCHEMA, resolve, spotlightIdOf} from './settingsSchema.js';
import {ratingKey} from '../../utils/ratingSources.js';
import {SUBTITLE_SHARED_STYLE_KEYS, SUBTITLE_STYLE_KEYS, hdrKeyFor} from '../../utils/subtitleConstants.js';

// The ratings rows a surface keeps for itself, the links to its source list and reset among
// them. Episode ratings are left out since the previews draw a film.
const ratingRows = (surface) => ['mdblistEnabled', 'ratingSources', 'showRatingLabels', 'showRatingBadges', 'resetRatings']
	.map((name) => ratingKey(surface, name));

// Settings whose home preview is the media bar rather than the navbar and rows.
export const MEDIA_BAR_KEYS = [
	'featuredBarStyle', 'featuredItemCount', 'mediaBarRowPeek', 'mediaBarOverlayColor', 'mediaBarOverlayOpacity', 'mediaBarNewReleaseBanner',
	'mediaBarNewReleaseKinds', 'mediaBarNewMovieDetail', 'themeMediaBarLayout', ...ratingRows('mediaBar')
];

// The home rows' own ratings, which the modern rows draw under the focused card.
const FOCUSED_CARD_KEYS = ratingRows('homeRows');

export const NAV_BUTTON_KEYS = [
	'showShuffleButton', 'showGenresButton', 'showFavoritesButton', 'showLiveTvButton', 'showLibrariesInToolbar',
	'showLibrariesIndividually', 'syncplayEnabled', 'showSyncPlayButton', 'showSeerrButton', 'showCalendarButton', 'showServerMessagesButton',
	'showFriendsButton'
];

// The settings that change how the loading animation, the scrub thumbnails and the
// screensaver look, each drawn on the stage rather than in a preview of its own.
export const LOADING_KEYS = ['loadingAnimationImage', 'loadingAnimationSize', 'loadingAnimationPosition', 'loadingAnimationSpeed', 'showLoadingAnimationText'];
const TRICKPLAY_KEYS = ['trickPlayMode', 'trickPlayPreviewScale', 'trickPlayVerticalPosition', 'trickPlayFollowScrub', 'trickPlayPauseWhileScrubbing'];
// The subtitle appearance settings, drawn on the player's subtitle line. The HDR ones draw it in
// the HDR style.
export const SUBTITLE_HDR_KEYS = ['subtitleHdrSeparate', ...SUBTITLE_STYLE_KEYS.map(hdrKeyFor)];
const SUBTITLE_LOOK_KEYS = [...SUBTITLE_STYLE_KEYS, ...SUBTITLE_SHARED_STYLE_KEYS, ...SUBTITLE_HDR_KEYS];
const SCREENSAVER_KEYS = [
	'screensaverEnabled', 'screensaverDimmingLevel', 'screensaverBackdrop', 'screensaverComponent', 'screensaverMovement',
	'screensaverSize', 'screensaverPosition'
];
// The Calendar screen's settings and its Libraries link. Week start draws the month grid. The select
// action only acts on a press, so it's left out.
const CALENDAR_KEYS = [
	'calendarStyle', 'calendarWeekStart', 'calendarScope', 'calendarShowEpisodes', 'calendarShowMovies', 'calendarLibraries',
	'calendarIncludeUnmonitored', 'calendarShowSpecials', 'calendarShowBadges', 'calendarColorBy', 'calendarImageType',
	'calendarSpoilerSafe', 'calendarRequestButton', 'radarrCalendarShowCinema', 'radarrCalendarShowDigital', 'radarrCalendarShowPhysical'
];
// The seasonal effect's settings, which draw the effect over home with the follower on the card
// the preview holds in focus.
export const SEASONAL_KEYS = ['seasonalTheme', 'seasonalDensity', 'seasonalFollower'];
// The library settings. The music and book ones draw their own libraries and the rest the video library.
const LIBRARY_KEYS = [
	'libraryStyle', 'musicLibraryStyle', 'bookLibraryStyle', 'showBookDiscoverTab', 'groupItemsIntoCollections', 'showMediaDetailsOnLibraryPage',
	'libraryCardTitles', 'libraryOriginalTitleMode', 'hideBackdropsInLibraries', 'useDetailedSubHeadings'
];

// The Row Options settings for the rows they sort, which draw Home with the D-pad on the first
// row they change.
export const AUDIO_ROW_OPTION_KEYS = ['displayAudioRows', 'audioRowsSortBy', 'audioRowsSortOrder'];
export const COLLECTIONS_ROW_OPTION_KEYS = ['displayCollectionsRows', 'collectionsRowSortBy', 'collectionsRowSortOrder', 'collectionsRowShowEpisodes'];
export const FAVORITES_ROW_OPTION_KEYS = ['displayFavoritesRows', 'favoritesRowSortBy', 'favoritesRowSortOrder'];
export const GENRES_ROW_OPTION_KEYS = ['displayGenresRows', 'genresRowSortBy', 'genresRowSortOrder', 'genresRowItemFilter'];
export const PLAYLISTS_ROW_OPTION_KEYS = ['displayPlaylistsRows', 'playlistsRowSortBy', 'playlistsRowSortOrder', 'playlistsRowShowEpisodes'];
export const STUDIOS_ROW_OPTION_KEYS = ['displayStudiosRows', 'studiosRowSortBy', 'studiosRowSortOrder'];
const ROW_OPTION_KEYS = [
	...AUDIO_ROW_OPTION_KEYS, ...COLLECTIONS_ROW_OPTION_KEYS, ...FAVORITES_ROW_OPTION_KEYS, ...GENRES_ROW_OPTION_KEYS,
	...PLAYLISTS_ROW_OPTION_KEYS, ...STUDIOS_ROW_OPTION_KEYS
];

// The settings that change which of Home's rows show, what's in them or how their cards look. The
// links stand in for the Rows, image type and Seasonal Row screens.
const HOME_LOOK_KEYS = [
	'homeRows', 'homeRowTypes', 'seasonalRow', 'mergeContinueWatchingNextUp', 'enableRewatchingNextUp', 'mergeRecentRowsByType', 'hideWatchedInRecentRows',
	'displayRewatchRow', 'watchedIndicatorBehavior', 'useSeriesThumbnails', 'cardFocusZoom', 'classicHomeRowsPadding',
	'modernHomeRowsPadding', 'fullScreenRows', 'showPosterLabels', 'mediaTypeBadgeBehavior',
	'hideHomeWatchProgress', 'hideHomeUnwatchedCount', 'nextUpMaxDays', 'recentlyReleasedSeriesType',
	'rewatchSortBy', 'rewatchIncludeMovies', 'rewatchIncludeShows', 'rewatchIncludeCollections',
	'sinceYouWatchedSource', 'sinceYouWatchedSourceType', 'sinceYouWatchedSourceItem', 'sinceYouWatchedIncludeWatched'
];

// The screens and sections whose every tile keeps the stage on one look, with the scene it's
// drawn on. A tile there that doesn't change the look still keeps it up and says it isn't shown.
const STAGES = {
	loading: {scene: 'player', screens: ['appearance.loadingAnimation'], links: ['loadingAnimation']},
	screensaver: {scene: 'home', screens: ['appearance.screensaver'], links: ['screensaver']},
	trickplay: {scene: 'player', screens: ['playback.player.trickPlay'], links: []},
	subtitles: {scene: 'player', screens: ['playback.subtitleCustomization'], links: ['subtitleCustomization']}
};

const stageFor = (place) => Object.keys(STAGES).find((stage) => (
	STAGES[stage].screens.indexOf(place) >= 0 || STAGES[stage].links.indexOf(place) >= 0
)) || null;

const sceneFor = (keys, scene) => Object.fromEntries(keys.map((key) => [key, scene]));

// The mock screen each setting changes, and the links whose screens edit what a preview
// draws. Settings missing here leave the preview on whatever it was showing.
export const SCENE_BY_KEY = {
	showClock: 'home',
	clockDisplay: 'home',
	timeOffsetHours: 'home',
	navbarPosition: 'home',
	topNavbarStyle: 'home',
	sidebarStyle: 'home',
	navbarAlwaysExpanded: 'home',
	...sceneFor(NAV_BUTTON_KEYS, 'home'),
	navbarColor: 'home',
	navbarOpacity: 'home',
	focusBorderColor: 'home',
	oledMode: 'home',
	uiScale: 'home',
	backdropBlurHome: 'home',
	homeRowsStyle: 'home',
	homeRowsPosterSize: 'home',
	hideHomeMediaDescription: 'home',
	homeBackdropStyle: 'home',
	...sceneFor(MEDIA_BAR_KEYS, 'home'),
	...sceneFor(FOCUSED_CARD_KEYS, 'home'),
	...sceneFor([...ROW_OPTION_KEYS, ...HOME_LOOK_KEYS], 'home'),
	detailScreenStyle: 'details',
	themeScreenLayouts: 'details',
	personalRatingStyle: 'details',
	personalRatingIntervals: 'details',
	detailsBackdropEnabled: 'details',
	backdropBlurDetail: 'details',
	detailButtons: 'details',
	detailButtonsMaxVisible: 'details',
	detailMetadata: 'details',
	detailSections: 'details',
	detailExpandedTabs: 'details',
	detailShowTechnicalDetails: 'details',
	detailShowFullDate: 'details',
	detailOriginalTitleMode: 'details',
	mediaDescriptionVisibility: 'details',
	hideDetailsMediaDescriptionMovie: 'details',
	hideDetailsMediaDescriptionShow: 'details',
	hideDetailsMediaDescriptionSeason: 'details',
	hideDetailsMediaDescriptionEpisode: 'details',
	hideDetailsMediaDescriptionBoxSet: 'details',
	...sceneFor(ratingRows(''), 'details'),
	playerZoomMode: 'player',
	showDescriptionOnPause: 'player',
	showChapterMarkers: 'player',
	osdButtons: 'player',
	skipBackLength: 'player',
	skipForwardLength: 'player',
	...sceneFor([
		'progressBarTime', 'playbackTimeAboveLeft', 'playbackTimeAboveCenter', 'playbackTimeAboveRight',
		'playbackTimeBelowLeft', 'playbackTimeBelowCenter', 'playbackTimeBelowRight'
	], 'player'),
	subtitleMode: 'player',
	subtitleLanguage: 'player',
	secondarySubtitlesEnabled: 'player',
	preferredSecondarySubtitleLanguage: 'player',
	...sceneFor([
		'introAction', 'outroAction', 'nextUpBehavior', 'nextUpCountdownStyle', 'nextUpTimeout', 'replaceSkipOutroWithNextUp', 'showNextAirDate',
		'dateFormat'
	], 'player'),
	...sceneFor([...LOADING_KEYS, 'loadingAnimation', ...TRICKPLAY_KEYS], 'player'),
	...sceneFor([...SUBTITLE_LOOK_KEYS, 'subtitleCustomization'], 'player'),
	...sceneFor([...SCREENSAVER_KEYS, 'screensaver'], 'home'),
	keyboardStyle: 'search',
	...sceneFor(SEASONAL_KEYS, 'home'),
	...sceneFor(CALENDAR_KEYS, 'calendar'),
	...sceneFor(LIBRARY_KEYS, 'library')
};

let rowsBySpotlightId = null;

// The screens built outside the schema report their rows as the link that opens them.
const SCREEN_LINKS = [
	[/^homerows?-/, 'setting-homeRows'],
	[/^seasonal-|^setting-seasonalRow(Enabled|AllYear)$/, 'setting-seasonalRow'],
	[/^detail-section-(logo|poster|cast|studios|chapters|extras|moreLikeThis)$/, 'setting-detailSections']
];
// Rows of the editors that more than one link opens. Each stands for the link it was opened from.
const OPENER_ROWS = /^(layoutbtn|rating-sources?)-/;

// Each row keeps the labels on its way: the category, every screen opened to reach it the
// way the search breadcrumb names them, and the section it sits under.
const indexRows = () => {
	const index = {};
	SETTINGS_SCHEMA.forEach((category) => {
		index[`cat-${category.id}`] = {kind: 'category', label: category.label, desc: category.description};
		const subsById = {};
		category.subcategories.forEach((sub) => {
			subsById[sub.id] = sub;
		});
		category.subcategories.forEach((sub) => {
			const screens = [category.label];
			for (let parent = subsById[sub.parent]; parent; parent = subsById[parent.parent]) {
				screens.splice(1, 0, parent.label);
			}
			index[`subcat-${sub.id}`] = {kind: 'subcategory', label: sub.label, path: screens.slice()};
			screens.push(sub.label);
			const screen = `${category.id}.${sub.id}`;
			let section = null;
			(sub.rows || []).forEach((row) => {
				if (row && row.kind === KIND.SECTION) {
					section = row;
				} else if (row && (row.key || row.id) && row.kind !== KIND.DIVIDER) {
					index[spotlightIdOf(row)] = {
						...row,
						path: section ? [...screens, section] : screens,
						stage: stageFor(row.id) || stageFor(screen) || (section && stageFor(`${screen}.${section.id}`))
					};
				}
			});
		});
	});
	return index;
};

const safeResolve = (value, ctx, fallback) => {
	try {
		const resolved = resolve(value, ctx);
		return resolved == null ? fallback : resolved;
	} catch (e) {
		return fallback;
	}
};

// A section only counts while it's drawn, and the path never repeats a label or ends on the
// setting's own name.
const pathText = (parts, title, ctx) => {
	const labels = [];
	parts.forEach((part) => {
		const section = part && part.kind === KIND.SECTION;
		if (section && part.when && !safeResolve(part.when, ctx, true)) return;
		const label = safeResolve(section ? part.label : part, ctx, '');
		if (label && label !== labels[labels.length - 1]) labels.push(label);
	});
	if (labels[labels.length - 1] === title) labels.pop();
	return labels.join(' › ');
};

// What the inspector shows for the row with [spotlightId]: its name, the path to it, its scene,
// and for a picker every choice with the saved one marked. A category keeps its description,
// and stage names the look its screen keeps on the preview. [schema] is the context Settings
// resolves its rows with, so labels like the Seerr name and the platform read the same here.
// [opener] is the row that opened the screen it's on.
// The index only keeps the schema's own rows, so every label is resolved fresh on each call.
export const describeRow = (spotlightId, settings, schema = null, opener = null) => {
	if (!spotlightId) return null;
	if (!rowsBySpotlightId) rowsBySpotlightId = indexRows();
	const link = rowsBySpotlightId[spotlightId] ? null : SCREEN_LINKS.find(([pattern]) => pattern.test(spotlightId));
	const row = rowsBySpotlightId[link ? link[1] : OPENER_ROWS.test(spotlightId) ? opener : spotlightId];
	if (!row) return null;
	const ctx = {...schema, settings};
	// A row on Rows or its own page is named for the Home row, under the screen's own name.
	const rowId = (/^homerow-([^/]+)/.exec(spotlightId) || [])[1] || null;
	const homeRow = rowId && (settings.homeRows || []).find((entry) => entry.id === rowId);
	const resolved = row.kind === KIND.OPTION ? safeResolve(row.options, ctx, []) : [];
	const options = Array.isArray(resolved) ? resolved : [];
	// A link the preview draws stands in for the settings its screen edits. The row type pickers
	// and switches try the row types whole.
	const key = /^homerows-(type|details|image)-all$|^homerow-[^/]+\/(type|details|image)$/.test(spotlightId)
		? 'homeRowTypes'
		: row.key || (SCENE_BY_KEY[row.id] ? row.id : null);
	const title = homeRow ? homeRow.name : safeResolve(row.label, ctx, '');
	// A picker that reads more than one setting marks the choice it shows in the list.
	const current = row.value ? safeResolve(row.value, ctx, settings[row.key]) : settings[row.key];
	const path = homeRow ? [...row.path, row.label] : row.path;
	return {
		key,
		title,
		description: row.kind === 'category' ? safeResolve(row.desc, ctx, '') : '',
		path: path ? pathText(path, title, ctx) : '',
		scene: key ? SCENE_BY_KEY[key] || null : null,
		stage: row.stage || null,
		options,
		saved: options.findIndex((option) => option.value === current),
		rowId: homeRow ? rowId : null
	};
};

// The scene the stage switches to for a described row: its stage's, else its own.
export const sceneOfRow = (row) => (row && row.stage ? STAGES[row.stage].scene : (row && row.scene) || null);
