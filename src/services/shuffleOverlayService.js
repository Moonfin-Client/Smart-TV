import * as connectionPool from './connectionPool';
import {shuffled} from '../utils/shuffled';
import {TYPES, clientFits, exactCount, isSet, nextRelax, queryFor} from './shufflePick.js';

const PICK_FIELDS = 'Overview,Genres,RunTimeTicks,ProductionYear,OfficialRating,CommunityRating,ImageTags,BackdropImageTags,UserData,RecursiveItemCount,PrimaryImageAspectRatio,ProviderIds';
const ART_FIELDS = 'Genres,BackdropImageTags,ProviderIds';

const EXCLUDED_LIBRARY_TYPES = new Set(['books', 'playlists', 'livetv', 'boxsets', 'music', 'homevideos', 'photos']);
const EXCLUDED_LIBRARY_NAMES = new Set(['folders', 'recordings']);
// A mixed content library holds movies and shows together, and the server says so by sending
// no collection type. Its count decides whether it shows.
const MIXED_LIBRARY_TYPES = new Set(['', 'mixed', 'unknown']);

const typeOfLibrary = (library) => String(library?.CollectionType || '').trim().toLowerCase();

const isCandidate = (library) => {
	const collectionType = typeOfLibrary(library);
	if (EXCLUDED_LIBRARY_TYPES.has(collectionType)) return false;
	if (EXCLUDED_LIBRARY_NAMES.has(String(library?.Name || '').trim().toLowerCase())) return false;
	return MIXED_LIBRARY_TYPES.has(collectionType) || collectionType === 'movies' || collectionType === 'tvshows';
};

const totalOf = (result) => (result && typeof result.TotalRecordCount === 'number' ? result.TotalRecordCount : null);

const countQuery = (type, parentId) => ({
	IncludeItemTypes: TYPES[type],
	Recursive: true,
	Limit: 0,
	EnableTotalRecordCount: true,
	...(parentId ? {ParentId: parentId} : null)
});

// Movies and shows the viewer can reach, for the first question's hints. Null where a server can't say.
export const fetchTypeCounts = async ({api, unifiedMode}) => {
	const count = async (type) => {
		if (!unifiedMode) return totalOf(await api.getItems(countQuery(type)).catch(() => null));
		const answers = await connectionPool.executeAll((poolApi) => poolApi.getItems(countQuery(type)));
		const totals = answers.map(totalOf).filter((n) => n != null);
		return totals.length ? totals.reduce((sum, n) => sum + n, 0) : null;
	};
	const [movie, show] = await Promise.all([count('movie'), count('show')]);
	return {movie, show, either: movie != null && show != null ? movie + show : null};
};

// Every library that can hold movies or shows, counted once for what it can hold: `_movies` and `_shows`
// (null when its server wouldn't say), `_mixed` for one that holds both, and the server's name on it
// when several servers are read together. librariesFor picks the ones for a type.
export const fetchPickLibraries = async ({api, unifiedMode}) => {
	const all = unifiedMode
		? await connectionPool.getLibrariesFromAllServers()
		: ((await api.getLibraries()) || {}).Items || [];
	const counted = await Promise.all(all.filter(isCandidate).map(async (library) => {
		const libraryApi = connectionPool.getApiForItem(library) || api;
		const collectionType = typeOfLibrary(library);
		const mixed = MIXED_LIBRARY_TYPES.has(collectionType);
		const count = (type) => libraryApi.getItems(countQuery(type, library.Id)).then(totalOf, () => null);
		const [movies, shows] = await Promise.all([
			mixed || collectionType === 'movies' ? count('movie') : 0,
			mixed || collectionType === 'tvshows' ? count('show') : 0
		]);
		if (movies === 0 && shows === 0) return null;
		return {...library, _movies: movies, _shows: shows, _mixed: mixed, _shuffleLabel: unifiedMode ? `${library.Name} (${library._serverName})` : library.Name};
	}));
	return counted.filter(Boolean);
};

// One random batch for the answers, as {items, total, fetched}. A picked library is read on its own server.
const fetchBatch = async ({api, unifiedMode, a, skip, library, fields}) => {
	const q = queryFor(a, skip, fields);
	if (!unifiedMode) {
		const result = (await api.getItems(q)) || {};
		const items = result.Items || [];
		return {items, total: totalOf(result) ?? items.length, fetched: items.length};
	}
	let total = 0;
	let fetched = 0;
	const items = await connectionPool.executeAll(async (poolApi, server) => {
		if (q.ParentId && library && server.serverId !== library._serverId) return [];
		const result = (await poolApi.getItems(q)) || {};
		const list = result.Items || [];
		fetched += list.length;
		total += totalOf(result) ?? list.length;
		return list;
	}, {shuffle: true, dedupe: 'provider'});
	return {items, total, fetched};
};

export const fetchGenreNames = async ({api, unifiedMode, a, library}) => {
	const types = TYPES[a.type] || TYPES.either;
	const libraryId = library ? library.Id : null;
	const list = !unifiedMode
		? ((await api.getGenres(libraryId, types)) || {}).Items || []
		: await connectionPool.executeAll(async (poolApi, server) => {
			if (library && server.serverId !== library._serverId) return [];
			return ((await poolApi.getGenres(libraryId, types)) || {}).Items || [];
		}, {dedupe: 'Name'});
	const names = [];
	list.forEach((genre) => {
		const name = genre && genre.Name;
		if (name && names.indexOf(name) < 0) names.push(name);
	});
	return names.sort((x, y) => x.localeCompare(y));
};

// A random sample for the type and library to draw the genre tiles with.
export const fetchGenreSample = ({api, unifiedMode, a, library}) =>
	fetchBatch({api, unifiedMode, a: {type: a.type, library: a.library}, skip: {}, library, fields: ART_FIELDS})
		.then((batch) => batch.items.filter((it) => it.BackdropImageTags && it.BackdropImageTags.length), () => []);

// Each genre with a title from it, preferring one no other tile has taken yet.
export const genreTiles = (names, sample) => {
	const used = {};
	return names.map((name) => {
		const has = (it) => (it.Genres || []).indexOf(name) >= 0;
		let item = null;
		for (let i = 0; i < sample.length && !item; i++) if (has(sample[i]) && !used[sample[i].Id]) item = sample[i];
		for (let i = 0; i < sample.length && !item; i++) if (has(sample[i])) item = sample[i];
		if (item) used[item.Id] = true;
		return {name, item};
	});
};

// The ids of the shows the viewer is partway through: those in Next Up and those with an episode to resume
// (Silo's Next Up can be empty while its continue watching holds the episode). A list that fails counts as empty.
const fetchNextUpShows = async ({api, unifiedMode}) => {
	const items = (result) => (result && result.Items) || [];
	const read = (poolApi) => Promise.all([
		poolApi.getNextUp(100).then(items, () => []),
		poolApi.getResumeItems(100).then(items, () => [])
	]).then((lists) => lists[0].concat(lists[1]));
	const list = unifiedMode ? await connectionPool.executeAll(read) : await read(api);
	const ids = {};
	list.forEach((it) => {
		if (it && it.SeriesId) ids[it.SeriesId] = true;
	});
	return ids;
};

// The pick for the answers: matches in random order, how many there are when that's certain, and the
// answers dropped to find any. Answers drop one at a time until something matches or none are left.
export const fetchPick = async ({api, unifiedMode, a, library}) => {
	const skip = {};
	const relaxed = [];
	const nextUp = isSet(a.progress) ? fetchNextUpShows({api, unifiedMode}) : Promise.resolve(null);
	for (;;) {
		const [batch, shows] = await Promise.all([fetchBatch({api, unifiedMode, a, skip, library, fields: PICK_FIELDS}), nextUp]);
		const matches = batch.items.filter((it) => clientFits(it, a, skip, shows));
		const k = matches.length ? null : nextRelax(a, skip);
		const started = !skip.progress && a.progress === 'started';
		if (!k) return {matches: started ? shuffled(matches) : matches, count: exactCount(a, skip, batch, matches.length, unifiedMode), relaxed};
		skip[k] = true;
		relaxed.push(k);
	}
};
