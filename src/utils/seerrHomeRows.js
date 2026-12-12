import $L from '../services/i18n.js';
import seerrApi from '../services/seerrApi';
import {getServerType} from '../services/jellyfinApi';
import {seerrGenreBackdrop} from './seerrGenreArt';
import hydrateRequestMediaItems, {hydrateRecentlyAddedItems, hydrateWatchlistItems} from './seerrHydration';
import {libraryIdOf} from './seerrTarget';
import {shuffled} from './shuffled';

const HOME_ROW_LIMIT = 20;
// One read stops after this many pages, so a row whose pages the filter keeps emptying doesn't read on.
const MAX_PAGES_PER_READ = 5;

// The networks and studios the other Moonfin clients show, in their order.
const STREAMING_NETWORKS = [
	{id: 213, name: 'Netflix', logo: 'wwemzKWzjKYJFfCeiB57q3r4Bcm.png'},
	{id: 2739, name: 'Disney+', logo: 'gJ8VX6JSu3ciXHuC2dDGAo2lvwM.png'},
	{id: 1024, name: 'Prime Video', logo: 'ifhbNuuVnlwYy5oXA5VIb2YR8AZ.png'},
	{id: 2552, name: 'Apple TV+', logo: '4KAy34EHvRM25Ih8wb82AuGU7zJ.png'},
	{id: 453, name: 'Hulu', logo: 'pqUTCleNUiTLAVlelGxUgWn1ELh.png'},
	{id: 49, name: 'HBO', logo: 'tuomPhY2UtuPTqqFnKMVHvSb724.png'},
	{id: 4353, name: 'Discovery+', logo: '1D1bS3Dyw4ScYnFWTlBOvJXC3nb.png'},
	{id: 2, name: 'ABC', logo: 'ndAvF4JLsliGreX87jAc9GdjmJY.png'},
	{id: 19, name: 'FOX', logo: '1DSpHrWyOORkL9N2QHX7Adt31mQ.png'},
	{id: 359, name: 'Cinemax', logo: '6mSHSquNpfLgDdv6VnOOvC5Uz2h.png'},
	{id: 174, name: 'AMC', logo: 'pmvRmATOCaDykE6JrVoeYxlFHw3.png'},
	{id: 67, name: 'Showtime', logo: 'Allse9kbjiP6ExaQrnSpIhkurEi.png'},
	{id: 318, name: 'Starz', logo: '8GJjw3HHsAJYwIWKIPBPfqMxlEa.png'},
	{id: 71, name: 'The CW', logo: 'ge9hzeaU7nMtQ4PjkFlc68dGAJ9.png'},
	{id: 6, name: 'NBC', logo: 'o3OedEP0f9mfZr33jz2BfXOUK5.png'},
	{id: 16, name: 'CBS', logo: 'nm8d7P7MJNiBLdgIzUK0gkuEA4r.png'},
	{id: 4330, name: 'Paramount+', logo: 'fi83B1oztoS47xxcemFdPMhIzK.png'},
	{id: 4, name: 'BBC One', logo: 'mVn7xESaTNmjBUyUtGNvDQd3CT1.png'},
	{id: 56, name: 'Cartoon Network', logo: 'c5OC6oVCg6QP4eqzW6XIq17CQjI.png'},
	{id: 80, name: 'Adult Swim', logo: '9AKyspxVzywuaMuZ1Bvilu8sXly.png'},
	{id: 13, name: 'Nickelodeon', logo: 'ikZXxg6GnwpzqiZbRPhJGaZapqB.png'},
	{id: 3353, name: 'Peacock', logo: 'gIAcGTjKKr0KOHL5s4O36roJ8p7.png'}
];

const MOVIE_STUDIOS = [
	{id: 2, name: 'Disney', logo: 'wdrCwmRnLFJhEoH8GSfymY85KHT.png'},
	{id: 127928, name: '20th Century Studios', logo: 'h0rjX5vjW5r8yEnUBStFarjcLT4.png'},
	{id: 34, name: 'Sony Pictures', logo: 'GagSvqWlyPdkFHMfQ3pNq6ix9P.png'},
	{id: 174, name: 'Warner Bros. Pictures', logo: 'ky0xOc5OrhzkZ1N6KyUxacfQsCk.png'},
	{id: 33, name: 'Universal', logo: '8lvHyhjr8oUKOOy2dKXoALWKdp0.png'},
	{id: 4, name: 'Paramount', logo: 'fycMZt242LVjagMByZOLUGbCvv3.png'},
	{id: 3, name: 'Pixar', logo: '1TjvGVDMYsj6JBxOAkUHpPEwLf7.png'},
	{id: 521, name: 'DreamWorks', logo: 'kP7t6RwGz2AvvTkvnI1uteEwHet.png'},
	{id: 420, name: 'Marvel Studios', logo: 'hUzeosd33nzE5MCNsZxCGEKTXaQ.png'},
	{id: 9993, name: 'DC', logo: '2Tc1P3Ac8M479naPp1kYT3izLS5.png'},
	{id: 41077, name: 'A24', logo: '1ZXsGaFPgrgS6ZZGS37AqD5uU12.png'}
];

// TMDB's logo tinted white, so it reads on any tile.
export const seerrLogoUrl = (file) => seerrApi.getImageUrl('/' + file, 'w780_filter(duotone,ffffff,bababa)');

// Adult titles, going by TMDB's flag or these words.
const NSFW_PATTERNS = [
	/\bsex\b/i, /sexual/i, /\bporn\b/i, /erotic/i, /\bnude\b/i, /nudity/i,
	/\bxxx\b/i, /adult film/i, /prostitute/i, /stripper/i, /\bescort\b/i,
	/seduction/i, /\baffair\b/i, /threesome/i, /\borgy\b/i, /kinky/i,
	/fetish/i, /\bbdsm\b/i, /dominatrix/i
];
const isNsfw = (item) =>
	!!item?.adult || NSFW_PATTERNS.some((p) => p.test(`${item?.title || item?.name || ''} ${item?.overview || ''}`));

// The discovery rows leave out what's already in the library and what Seerr blocks. Recently Added,
// the requests and the watchlist are there to show what the viewer has, so they keep it. No row
// shows adult titles.
export const filterSeerrItems = (items = [], keepAvailable = false) =>
	items.filter((item) => {
		const status = item?.mediaInfo?.status;
		return (keepAvailable || (status !== 4 && status !== 5 && status !== 6)) && !isNsfw(item);
	});

// Silo isn't Seerr, and its issues show only while they're on.
const onSilo = () => getServerType() === 'silo';
const seerrBrowseTitle = () => (onSilo() ? $L('Browse') : $L('Seerr Browse'));

export const getSeerrHomeRowConfigs = () => [
	{id: 'shortcuts', title: seerrBrowseTitle(), type: 'shortcut', cardType: 'landscape'},
	{id: 'myRequests', title: $L('Recent Requests'), type: 'request', cardType: 'portrait'},
	{id: 'yourWatchlist', title: $L('Your Watchlist'), type: 'media', cardType: 'portrait'},
	{id: 'recentlyAdded', title: $L('Recently Added'), type: 'media', cardType: 'portrait'},
	{id: 'trending', title: $L('Trending Now'), type: 'media', cardType: 'portrait'},
	{id: 'popularMovies', title: $L('Popular Movies'), type: 'media', cardType: 'portrait'},
	{id: 'popularTv', title: $L('Popular TV Shows'), type: 'media', cardType: 'portrait'},
	{id: 'upcomingMovies', title: $L('Upcoming Movies'), type: 'media', cardType: 'portrait'},
	{id: 'upcomingTv', title: $L('Upcoming TV Shows'), type: 'media', cardType: 'portrait'},
	{id: 'genreMovies', title: $L('Browse Movies by Genre'), type: 'genre', mediaType: 'movie', cardType: 'landscape'},
	{id: 'genreTv', title: $L('Browse TV by Genre'), type: 'genre', mediaType: 'tv', cardType: 'landscape'},
	{id: 'studios', title: $L('Browse by Studio'), type: 'studio', cardType: 'logo'},
	{id: 'networks', title: $L('Browse by Network'), type: 'network', cardType: 'logo'}
];

// Maps the plugin's home section names to the local Seerr row config ids
// so Seerr rows share the home layout with the built-in rows.
export const SEERR_SECTION_TO_CONFIG = {
	seerr_shortcuts: 'shortcuts',
	seerr_recent_requests: 'myRequests',
	seerr_watchlist: 'yourWatchlist',
	seerr_recently_added: 'recentlyAdded',
	seerr_trending: 'trending',
	seerr_popular_movies: 'popularMovies',
	seerr_popular_series: 'popularTv',
	seerr_upcoming_movies: 'upcomingMovies',
	seerr_upcoming_series: 'upcomingTv',
	seerr_movie_genres: 'genreMovies',
	seerr_series_genres: 'genreTv',
	seerr_studios: 'studios',
	seerr_networks: 'networks'
};

export const SEERR_CONFIG_TO_SECTION = Object.fromEntries(
	Object.entries(SEERR_SECTION_TO_CONFIG).map(([section, config]) => [config, section])
);

const yearOf = (item) => {
	const date = item.release_date || item.releaseDate || item.first_air_date || item.firstAirDate || '';
	const year = parseInt(String(date).slice(0, 4), 10);
	return Number.isFinite(year) ? year : undefined;
};

export const normalizeMediaItem = (item) => {
	const mediaType = item.media_type || item.mediaType || (item.title ? 'movie' : 'tv');
	const poster = item.poster_path || item.posterPath;
	const backdrop = item.backdrop_path || item.backdropPath;
	return {
		Id: `seerr-${mediaType}-${item.id}`,
		Name: item.title || item.name,
		Type: mediaType === 'movie' ? 'Movie' : 'Series',
		ProductionYear: yearOf(item),
		Overview: item.overview || '',
		CommunityRating: item.vote_average ?? item.voteAverage,
		Popularity: item.popularity,
		_externalPosterUrl: poster ? seerrApi.getImageUrl(poster, 'w342') : null,
		_externalBackdropUrl: backdrop ? seerrApi.getImageUrl(backdrop, 'w1280') : null,
		mediaInfo: {status: item.mediaInfo?.status},
		_seerrLibraryId: libraryIdOf(item.mediaInfo),
		_seerr: true,
		_seerrType: 'item',
		_seerrMediaType: mediaType,
		_seerrRaw: {mediaId: item.id, mediaType}
	};
};

const normalizeRequestItem = (request) => {
	const media = request.media || {};
	const mediaType = request.type || media.mediaType || 'movie';
	const poster = media.posterPath || media.poster_path;
	const backdrop = media.backdropPath || media.backdrop_path;
	return {
		// Per request, since a title asked for twice keeps a card for each.
		Id: `seerr-request-${request.id}`,
		Name: media.title || media.name || $L('Unknown'),
		Type: mediaType === 'movie' ? 'Movie' : 'Series',
		ProductionYear: yearOf(media),
		Overview: media.overview || request.overview || '',
		CommunityRating: media.voteAverage ?? media.vote_average,
		Popularity: media.popularity,
		_externalPosterUrl: poster ? seerrApi.getImageUrl(poster, 'w342') : null,
		_externalBackdropUrl: backdrop ? seerrApi.getImageUrl(backdrop, 'w1280') : null,
		mediaInfo: {status: media.status},
		_seerrLibraryId: libraryIdOf(media),
		_seerr: true,
		_seerrType: 'item',
		_seerrMediaType: mediaType,
		_seerrRaw: {mediaId: media.tmdbId, mediaType}
	};
};

// The jump tiles the shortcuts row holds. Static, so the row renders complete
// without a fetch.
const SEERR_SHORTCUTS = [
	{key: 'discover', name: () => $L('Discover')},
	{key: 'movies', name: () => $L('Movies')},
	{key: 'series', name: () => $L('Series')},
	{key: 'requests', name: () => $L('Requests')},
	{key: 'issues', name: () => $L('Issues')}
];

const seerrShortcuts = () => (onSilo() && !seerrApi.siloIssuesShown() ? SEERR_SHORTCUTS.filter((shortcut) => shortcut.key !== 'issues') : SEERR_SHORTCUTS);

// A tile is a fraction of the screen, so it asks for a still cut to its own size.
// The full size one is kept alongside, since focusing a tile is what paints the
// screen behind it.
const TILE_STILL = 'w300';
const BACKDROP_STILL = 'w780';

const normalizeShortcutItem = (shortcut, backdrop) => ({
	Id: `seerr-shortcut-${shortcut.key}`,
	Name: shortcut.name(),
	_externalTileUrl: backdrop ? seerrApi.getImageUrl(backdrop, TILE_STILL) : null,
	_externalBackdropUrl: backdrop ? seerrApi.getImageUrl(backdrop, BACKDROP_STILL) : null,
	_seerr: true,
	_seerrType: 'shortcut',
	_seerrRaw: {shortcut: shortcut.key}
});

// Picks one still per shortcut so the tiles carry artwork rather than a flat
// color. Movies and TV Shows get one of their own kind, the rest take what's
// left, and nothing repeats while there's still art to go round.
const pickShortcutBackdrops = (shortcuts, results) => {
	const pathOf = (item) => item.backdrop_path || item.backdropPath;
	const ofType = (type) => results
		.filter((item) => (item.media_type || item.mediaType) === type && pathOf(item))
		.map(pathOf);
	const movies = ofType('movie');
	const tv = ofType('tv');
	const mixed = [];
	for (let i = 0; i < Math.max(movies.length, tv.length); i++) {
		if (i < tv.length) mixed.push(tv[i]);
		if (i < movies.length) mixed.push(movies[i]);
	}

	const used = new Set();
	const take = (...pools) => {
		for (const pool of pools) {
			for (const path of pool) {
				if (!used.has(path)) {
					used.add(path);
					return path;
				}
			}
		}
		return null;
	};

	// Movies and TV Shows claim first, so a short pool can't leave them bare
	// while a tile with no kind of its own takes the only still.
	const picked = {};
	shortcuts.forEach((shortcut) => {
		if (shortcut.key === 'movies') picked[shortcut.key] = take(movies, tv);
		else if (shortcut.key === 'series') picked[shortcut.key] = take(tv, movies);
	});
	shortcuts.forEach((shortcut) => {
		if (picked[shortcut.key] === undefined) picked[shortcut.key] = take(mixed);
	});
	return picked;
};

const normalizeGenreItem = (genre, mediaType) => {
	// The duotone art gives every genre its own color, and the Genre type puts
	// the name across the card the way the library genre row draws it.
	const art = seerrGenreBackdrop(genre.id, genre.backdrops);
	const artUrl = art ? seerrApi.getImageUrl(art.path, art.size) : null;
	return {
		Id: `seerr-genre-${mediaType}-${genre.id}`,
		Name: genre.name,
		Type: 'Genre',
		_externalTileUrl: artUrl,
		_externalBackdropUrl: artUrl,
		_seerr: true,
		_seerrType: 'genre',
		_seerrMediaType: mediaType,
		_seerrRaw: {genreId: genre.id, genreName: genre.name, mediaType}
	};
};

const normalizeStudioItem = (studio) => ({
	Id: `seerr-studio-${studio.id}`,
	Name: studio.name,
	_externalLogoUrl: seerrLogoUrl(studio.logo),
	_seerr: true,
	_seerrType: 'studio',
	_seerrRaw: {studioId: studio.id, studioName: studio.name}
});

const normalizeNetworkItem = (network) => ({
	Id: `seerr-network-${network.id}`,
	Name: network.name,
	_externalLogoUrl: seerrLogoUrl(network.logo),
	_seerr: true,
	_seerrType: 'network',
	_seerrRaw: {networkId: network.id, networkName: network.name}
});

// A paged Seerr list as a row's readHead (utils/rowPaging.js). A longer head reads only the pages
// it hasn't yet, and `prepare` turns each page into cards, sorted on their own so the cards already
// drawn keep their places. A title an earlier page had is left out. It hands back every card read
// so far, so a page is never cut in two.
export const seerrPagedHead = (readPage, prepare) => {
	const got = [];
	const seen = new Set();
	let page = 0;
	let pages = 1;
	return async (limit) => {
		for (let n = 0; got.length < limit && page < pages && n < MAX_PAGES_PER_READ; n++) {
			const body = await readPage(page + 1);
			const cards = await prepare(body?.results || []);
			page += 1;
			pages = Math.max(page, body?.totalPages || body?.pageInfo?.pages || page);
			cards.forEach((card) => {
				if (seen.has(card.Id)) return;
				seen.add(card.Id);
				got.push(card);
			});
		}
		return {Items: got.slice(), hasMore: page < pages};
	};
};

// A paged Seerr list as a row: its first page, and its readHead for the pages after.
export const pagedSeerrRow = async (readPage, prepare) => {
	const readHead = seerrPagedHead(readPage, prepare);
	const result = await readHead(1);
	return {items: result.Items, readHead, result};
};

// A paged list of Seerr titles as a row, filtered and then put in `sort`'s order a page at a time.
export const seerrTitleRow = (readPage, sort, {keepAvailable = false, hydrate = null} = {}) =>
	pagedSeerrRow(readPage, async (results) => sort(filterSeerrItems(hydrate ? await hydrate(results) : results, keepAvailable).map(normalizeMediaItem)));

// Seerr's own pages for Recently Added check this permission, so it's checked here too. An account
// that couldn't be read keeps the row.
const canViewRecentlyAdded = (user) =>
	user?.permissions == null || seerrApi.hasPermission(user.permissions, seerrApi.PERMISSIONS.RECENT_VIEW);
const canViewAllRequests = (user) =>
	seerrApi.hasPermission(user?.permissions, seerrApi.PERMISSIONS.MANAGE_REQUESTS) ||
	seerrApi.hasPermission(user?.permissions, seerrApi.PERMISSIONS.REQUEST_VIEW);

// A row's cards from Seerr as {items}, with {readHead, result} too for a row that pages. `user()`
// gives Seerr's account for the permission gates, `userId` the account the status call knows,
// `sort` orders each page's cards, and `withoutDiscover` leaves the Discover tile off the shortcuts
// for Discover itself.
export const fetchSeerrHomeRow = async (rowId, {userId, user = async () => null, sort = (items) => items, withoutDiscover = false} = {}) => {
	const media = (readPage, opts) => seerrTitleRow(readPage, sort, opts);
	try {
		switch (rowId) {
			case 'shortcuts': {
				// Artwork is the only thing the read adds, so a failure still
				// leaves a usable row.
				const shortcuts = seerrShortcuts().filter((shortcut) => !withoutDiscover || shortcut.key !== 'discover');
				const trending = await seerrApi.trending(1).catch(() => ({results: []}));
				const backdrops = pickShortcutBackdrops(shortcuts, shuffled(trending.results || []));
				return {items: shortcuts.map((shortcut) => normalizeShortcutItem(shortcut, backdrops[shortcut.key]))};
			}
			case 'trending':
				return await media(seerrApi.trending);
			case 'popularMovies':
				return await media(seerrApi.trendingMovies);
			case 'popularTv':
				return await media(seerrApi.trendingTv);
			case 'upcomingMovies':
				return await media(seerrApi.upcomingMovies);
			case 'upcomingTv':
				return await media(seerrApi.upcomingTv);
			case 'yourWatchlist':
				return await media(seerrApi.getWatchlist, {keepAvailable: true, hydrate: hydrateWatchlistItems});
			case 'recentlyAdded':
				if (!canViewRecentlyAdded(await user())) return {items: []};
				return await media(
					(page) => seerrApi.getRecentlyAdded(HOME_ROW_LIMIT, (page - 1) * HOME_ROW_LIMIT),
					{keepAvailable: true, hydrate: hydrateRecentlyAddedItems}
				);
			case 'genreMovies':
				return {items: sort(((await seerrApi.getGenreSliderMovies()) || []).map((g) => normalizeGenreItem(g, 'movie')))};
			case 'genreTv':
				return {items: sort(((await seerrApi.getGenreSliderTv()) || []).map((g) => normalizeGenreItem(g, 'tv')))};
			case 'studios':
				return {items: sort(MOVIE_STUDIOS.map(normalizeStudioItem))};
			case 'networks':
				return {items: sort(STREAMING_NETWORKS.map(normalizeNetworkItem))};
			case 'myRequests': {
				// Everyone's requests for an account allowed to see them, otherwise its own.
				const account = await user();
				const everyone = canViewAllRequests(account);
				const by = everyone ? null : account?.id ?? userId;
				if (!everyone && by == null) return {items: []};
				return await pagedSeerrRow(
					(page) => seerrApi.getRecentRequests(by, HOME_ROW_LIMIT, (page - 1) * HOME_ROW_LIMIT),
					async (requests) => {
						const hydrated = await hydrateRequestMediaItems(requests.filter((r) => r?.media?.tmdbId));
						return sort(hydrated.filter((r) => !isNsfw(r.media)).map(normalizeRequestItem));
					}
				);
			}
			default:
				return {items: []};
		}
	} catch {
		return {items: []};
	}
};
