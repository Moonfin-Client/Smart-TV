// Kids Mode strips the app back to what a child needs and locks the way out behind a PIN. The flag
// stays on this TV rather than synced, since a parent handing over the TV shouldn't put their phone
// in Kids Mode too.
import {foldForSearch} from './accentFolding.js';

export const isKidsMode = (settings) => settings?.kidsModeEnabled === true;

// The PIN is the whole boundary, so with none saved Exit Kids Mode leaves the mode on rather than
// opening it up.
export const kidsModeNeedsPin = (settings) => Boolean(settings?.kidsPinHash);

// The night sky every Kids Mode screen draws in, the same whichever theme the grown-ups picked.
export const KIDS_COLORS = {
	background: '#161936ff',
	panel: '#23285aff',
	key: '#2e3470ff',
	text: '#ffffffff',
	muted: '#b8bce6ff',
	accent: '#ffc933ff',
	onAccent: '#161936ff',
	play: '#2459c2ff',
	pink: '#ff9cc6ff',
	// The rings around the show faces, one color after another.
	rings: ['#7db9ffff', '#ff8a65ff', '#ffc933ff', '#ff9cc6ff', '#b79cffff', '#5fd3a8ff']
};

export const kidsRing = (i) => KIDS_COLORS.rings[i % KIDS_COLORS.rings.length];

// The ids an admin picked in the plugin, which come down as a list. None means everything the
// account can see.
export const kidsPickedIds = (value) => (Array.isArray(value) ? value.filter((id) => typeof id === 'string' && id) : []);

// The titles of the grown-ups a child can ask, from the plugin's [{userId, title}].
export const kidsGrownUpTitles = (value) => (Array.isArray(value) ? value : [])
	.map((entry) => (entry && typeof entry.title === 'string' ? entry.title.trim() : ''))
	.filter(Boolean);

// "Mom", "Mom or Dad", "Mom, Dad or Tio", where [or] is the '{first} or {last}' string.
export const kidsGrownUpNames = (titles, or) => (titles.length < 2
	? titles.join('')
	: or.replace('{first}', () => titles.slice(0, -1).join(', ')).replace('{last}', () => titles[titles.length - 1]));

// Items with the most plays first. Items with no plays keep their order after the rest.
const byPlays = (items, plays) => items
	.map((item, i) => ({item, i, n: plays[item.Id] || 0}))
	.sort((a, b) => b.n - a.n || a.i - b.i)
	.map((entry) => entry.item);

// A series has no play count of its own, so its recently played episodes stand in for how much it
// gets watched.
export const mostWatchedFirst = (shows, playedEpisodes) => {
	const plays = {};
	(playedEpisodes || []).forEach((episode) => {
		const id = episode && episode.SeriesId;
		if (!id) return;
		const count = episode.UserData && episode.UserData.PlayCount;
		plays[id] = (plays[id] || 0) + (count > 1 ? count : 1);
	});
	return byPlays(shows, plays);
};

export const mostPlayedFirst = (movies) => {
	const plays = {};
	movies.forEach((movie) => {
		const count = movie.UserData && movie.UserData.PlayCount;
		if (count > 0) plays[movie.Id] = count;
	});
	return byPlays(movies, plays);
};

// Spaces, dashes and other punctuation, written out since Chrome 38 has no Unicode property classes.
const NON_WORD = /[\s!-\/:-@\[-`{-~\u00a0-\u00bf\u2000-\u206f\u3000-\u303f]+/g;

// Blue's reads as blues and Spider-Man as spider man, so a child never has to find an apostrophe or
// a dash.
const spellKey = (text) => foldForSearch(String(text || '')).replace(/['\u2019]/g, '').replace(NON_WORD, ' ').trim();

// The items a child's letters from the Kids Mode letter pad could mean, in their own order. Any word
// in a name can match, so B finds Clifford the Big Red Dog too, and spaces don't count, so SPIDERMAN
// finds Spider-Man.
export const kidsSpellMatches = (items, letters) => {
	const query = spellKey(letters);
	if (!query) return items;
	const joined = query.replace(/ /g, '');
	return items.filter((item) => {
		const name = spellKey(item.Name);
		return (' ' + name).indexOf(' ' + query) >= 0 || name.replace(/ /g, '').indexOf(joined) === 0;
	});
};

// Applied on read rather than by rewriting the saved values, so turning the mode off gives the user
// their own details screen back. It also keeps the mode out of the sync payload, which is read from
// the stored settings and would otherwise carry a forced value to the parent's other devices.
const KIDS_MODE_DETAILS = {
	// The stripped back screen, which the mode always shows.
	detailScreenStyle: 'v5',
	detailExpandedTabs: false,
	detailShowTechnicalDetails: false,
	// Named for hiding, so the mode turns them on to leave every video page's description out.
	hideDetailsMediaDescription: true,
	hideDetailsMediaDescriptionMovie: true,
	hideDetailsMediaDescriptionShow: true,
	hideDetailsMediaDescriptionSeason: true,
	hideDetailsMediaDescriptionEpisode: true,
	hideDetailsMediaDescriptionBoxSet: true,
	detailUseSeriesThumbnails: false,
	// The online source is an outside catalog no parental rating reaches, so recommendations stay
	// inside the server's own library.
	recommendationSystemSource: 'local'
};

export const kidsModeSettings = (settings) =>
	(isKidsMode(settings) ? {...settings, ...KIDS_MODE_DETAILS} : settings);

// An allow list, so a row added later stays hidden until someone decides a child should see it.
// My Media rather than its small variant, since kids pick a library by its artwork. Continue
// Watching and Next Up read the account's own history, so anything an adult started shows up
// too, and blocked ratings are what hold that back.
const KIDS_MODE_ROWS = ['library-tiles', 'latest-media', 'resume', 'nextup'];

const LIBRARY_ROW = 'library-tiles';

// Ahead of every saved row, which start at zero.
const LEADING_ORDER = -1;

// Applied on read rather than by rewriting the saved rows, so turning the mode off gives the user
// their own layout back untouched.
export const kidsModeRows = (rows, kidsMode) => {
	if (!kidsMode) return rows;

	const kept = (rows || []).filter((row) => KIDS_MODE_ROWS.indexOf(row.id) >= 0);

	// The navbar loses its libraries entry in this mode, so My Media is the only way in and it
	// leads. Switched on in place rather than added again, so it never shows up twice.
	const existing = kept.find((row) => row.id === LIBRARY_ROW);
	if (existing) {
		return kept.map((row) => (
			row === existing ? {...row, enabled: true, order: LEADING_ORDER} : row
		));
	}
	return [{id: LIBRARY_ROW, name: 'My Media', enabled: true, order: LEADING_ORDER}, ...kept];
};

// Kids get one row to carry on from whatever the account chose. Applied on read, like the rows.
export const mergesContinueWatchingNextUp = (settings) =>
	isKidsMode(settings) || Boolean(settings?.mergeContinueWatchingNextUp);

// The only buttons Kids Mode offers besides play and restart. An allow list, so a button added later
// stays out until someone decides a child should have it. Anything that doesn't fit folds into a
// menu, which would hand back everything the mode meant to put away.
const KIDS_MODE_BUTTONS = ['shuffle', 'favorite'];

// The order here is the order on screen. The saved arrangement belongs to the parent, so it isn't
// consulted.
export const kidsModeButtons = (buttons, kidsMode) => {
	if (!kidsMode) return buttons;
	return KIDS_MODE_BUTTONS
		.map((id) => (buttons || []).find((button) => button.id === id))
		.filter(Boolean);
};
