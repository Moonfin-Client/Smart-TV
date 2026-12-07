// The viewer's own rating of a title, which lives in the server's user data
// rather than anywhere local. The server keeps a score out of ten alongside a
// separate liked flag, and the chosen style only changes how that score is
// shown and entered.

const PERSONAL_RATING_STYLES = ['thumbs', 'stars', 'numeric'];

// How many points the 0 to 10 scale is split into. The default of 11 rates in half stars or whole
// numbers.
const DEFAULT_PERSONAL_RATING_INTERVALS = 11;

// The score at which a rating counts as liked.
const LIKED_RATING_THRESHOLD = 6.5;

export const normalizeRatingStyle = (style) => (
	PERSONAL_RATING_STYLES.indexOf(style) >= 0 ? style : 'thumbs'
);

// Only Jellyfin and Emby keep a score between whole points. Silo rounds it and Plex has no score,
// so those stay on the default steps.
export const fractionalRatings = (serverType) => serverType === 'jellyfin' || serverType === 'emby';

export const ratingIntervalsOn = (serverType, configured) => (
	fractionalRatings(serverType) ? configured : DEFAULT_PERSONAL_RATING_INTERVALS
);

// The configured count as one the style offers: 6, 11 or 21 for stars and 11, 21 or 41 for numbers.
export const effectivePersonalRatingIntervals = (style, configured) => {
	const n = Number(configured);
	const normalized = normalizeRatingStyle(style);
	if (normalized === 'stars') return n === 6 ? 6 : n === 21 || n === 41 ? 21 : 11;
	if (normalized === 'numeric') return n === 21 || n === 41 ? n : 11;
	return DEFAULT_PERSONAL_RATING_INTERVALS;
};

const ratingStep = (style, intervals) => 10 / (effectivePersonalRatingIntervals(style, intervals) - 1);

// How many decimals one step needs on the scale the rating shows in, which is out of five for stars.
export const personalRatingMaxDecimals = (style, intervals) => {
	const step = ratingStep(style, intervals) / (normalizeRatingStyle(style) === 'stars' ? 2 : 1);
	return step >= 1 ? 0 : step >= 0.5 ? 1 : 2;
};

// The rating moved to the nearest step, so the badge, the button and the dialog agree on a rating
// saved with finer steps. Every step is a quarter, half, one or two, so the result stays exact.
export const snapPersonalRatingToGrid = (rating, style, intervals) => {
	const step = ratingStep(style, intervals);
	return Math.round(clampRating(rating) / step) * step;
};

export const formatPersonalRatingNumber = (value, maxDecimals) => String(Number(value.toFixed(maxDecimals)));

export const formatPersonalRatingBadge = (rating, style, intervals) => {
	const snapped = snapPersonalRatingToGrid(rating, style, intervals);
	const decimals = personalRatingMaxDecimals(style, intervals);
	return normalizeRatingStyle(style) === 'stars'
		? `${formatPersonalRatingNumber(snapped / 2, decimals)}/5`
		: formatPersonalRatingNumber(snapped, decimals);
};

export const stepPersonalRating = (current, style, intervals, up) => {
	const step = ratingStep(style, intervals);
	return clampRating((up ? Math.floor(current / step) + 1 : Math.ceil(current / step) - 1) * step);
};

export const personalRatingOf = (userData) => {
	// Clearing a rating leaves a null behind, which Number would read as a score
	// of zero, so it has to be turned away before the conversion.
	const raw = userData?.Rating;
	if (raw === null || raw === undefined || raw === '') return null;
	const rating = Number(raw);
	return Number.isFinite(rating) ? rating : null;
};

// A thumb rating only stores the liked flag, so a score on its own has to stand
// in for one when the server never recorded it.
export const displayRatingLikes = (userData) => {
	if (typeof userData?.Likes === 'boolean') return userData.Likes;
	const rating = personalRatingOf(userData);
	return rating === null ? null : rating >= LIKED_RATING_THRESHOLD;
};

export const clampRating = (rating) => {
	if (!Number.isFinite(rating)) return 0;
	return Math.min(10, Math.max(0, rating));
};

export const starsFromRating = (rating) => (rating === null ? 0 : rating / 2);

// Full stars and a quarter, half or three quarter star on the configured steps, or empty for none.
export const starRatingLabel = (rating, intervals) => {
	const quarters = Math.round(snapPersonalRatingToGrid(rating, 'stars', intervals) * 2);
	return '★'.repeat(Math.floor(quarters / 4)) + ['', '¼', '½', '¾'][quarters % 4];
};

// The user data a rating leaves behind, applied before the server answers so the
// screen reacts at once.
export const thumbRatingPatch = (likes) => ({Likes: likes});

export const numericRatingPatch = (rating) => ({
	Rating: rating,
	Likes: rating >= LIKED_RATING_THRESHOLD
});

export const clearedRatingPatch = () => ({Rating: null, Likes: null});

// Types a personal rating can attach to. The server stores user data per item,
// so a series, season and episode each carry their own rating with no
// propagation between them. People, photos and playlists stay out.
const RATABLE_ITEM_TYPES = [
	'Movie',
	'Series',
	'Season',
	'Episode',
	'Video',
	'MusicVideo',
	'MusicAlbum',
	'MusicArtist',
	'Audio',
	'AudioBook',
	'Book',
	'BoxSet'
];

export const isRatableItemType = (type) => RATABLE_ITEM_TYPES.indexOf(type) >= 0;
