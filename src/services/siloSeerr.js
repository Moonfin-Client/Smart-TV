// The request screens on Silo, through Silo's own requests feature instead of a Seerr server. The screens speak
// Seerr's API, so each Seerr path is answered with Silo's reply rewritten into the JSON Seerr would have sent, and what
// Silo has no counterpart for answers empty. Seerr's ids are integers, while Silo's request ids are 64-bit numbers sent
// as text and its genres and cast have no ids, so the ids handed to the screens are looked up in tables that map them back.

import {siloImageUrl} from '../utils/siloUrls';

const MEDIA_UNKNOWN = 1;
const MEDIA_PENDING = 2;
const MEDIA_PROCESSING = 3;
const MEDIA_PARTIAL = 4;
const MEDIA_AVAILABLE = 5;

const REQUEST_PENDING = 1;
const REQUEST_APPROVED = 2;
const REQUEST_DECLINED = 3;
const REQUEST_FAILED = 4;
const REQUEST_COMPLETED = 5;

// Seerr's permission bits.
const PERM_MANAGE_REQUESTS = 16;
const PERM_REQUEST = 32;
const PERM_REQUEST_MOVIE = 262144;
const PERM_REQUEST_TV = 524288;
const PERM_MANAGE_ISSUES = 1048576;
const PERM_VIEW_ISSUES = 2097152;

const ISSUE_OPEN = 1;
const ISSUE_RESOLVED = 2;
const ISSUE_VIDEO = 1;
const ISSUE_AUDIO = 2;
const ISSUE_SUBTITLES = 3;
const ISSUE_OTHER = 4;

// Silo's six built-in rows are the app's own trending, popular and upcoming rows.
const BUILT_IN_ROWS = ['trending_movies', 'trending_series', 'popular_movies', 'popular_series', 'upcoming_movies', 'on_air_series'];
// Title rows Silo serves through /requests/discover/rows/{key}.
const TITLE_ROW_TYPES = ['tmdb_chart', 'tmdb_discover', 'tmdb_list', 'mdblist'];
// What a slider made from a Silo row carries as its search query, which Seerr never sends with this prefix.
const SILO_ROW_PREFIX = 'silo-row:';
// Seerr's search slider type.
const SLIDER_SEARCH = 17;

const EMPTY_PAGE = {page: 1, totalPages: 0, totalResults: 0, results: []};
const EMPTY_LIST = {pageInfo: {pages: 0, pageSize: 20, results: 0, page: 1}, results: []};

const seerrType = (kind) => (kind === 'series' ? 'tv' : 'movie');
const siloType = (type) => (type === 'tv' ? 'series' : 'movie');
const intOf = (v) => {
	const n = typeof v === 'number' ? v : parseInt(v, 10);
	return Number.isFinite(n) ? n : null;
};
const list = (v) => (Array.isArray(v) ? v : []);
// A query string's values by name. Old Tizen engines have no URLSearchParams.
const parseQuery = (query) => {
	const values = {};
	String(query || '').split('&').forEach((pair) => {
		if (!pair) return;
		const at = pair.indexOf('=');
		const name = decodeURIComponent((at < 0 ? pair : pair.slice(0, at)).replace(/\+/g, ' '));
		if (!(name in values)) values[name] = at < 0 ? '' : decodeURIComponent(pair.slice(at + 1).replace(/\+/g, ' '));
	});
	return {get: (name) => (name in values ? values[name] : null)};
};
const pageOf = (take, skip) => (take > 0 ? Math.floor(skip / take) + 1 : 1);

// A 31-bit FNV-1a hash, the same on every run, for ids made from names (genres, cast, row keys).
const stableId = (text) => {
	let h = 0x811c9dc5;
	for (let i = 0; i < text.length; i++) {
		h ^= text.charCodeAt(i);
		h = Math.imul(h, 0x01000193) >>> 0;
	}
	return h & 0x7fffffff;
};

const mediaStatusOf = (availability, state) => {
	if (availability === 'available') return MEDIA_AVAILABLE;
	switch (state) {
		case 'pending': return MEDIA_PENDING;
		case 'approved': case 'processing': return MEDIA_PROCESSING;
		case 'partially_available': return MEDIA_PARTIAL;
		// A fulfilled request counts only while the title is still there: a partly available one stays partial, and
		// one whose files are gone (missing) can be requested again.
		case 'available':
			if (availability === 'partial') return MEDIA_PARTIAL;
			return availability === 'missing' ? MEDIA_UNKNOWN : MEDIA_AVAILABLE;
		default: return availability === 'partial' ? MEDIA_PARTIAL : MEDIA_UNKNOWN;
	}
};

const requestStatusOf = (state) => {
	switch (state) {
		case 'pending': return REQUEST_PENDING;
		case 'declined': case 'cancelled': return REQUEST_DECLINED;
		case 'failed': return REQUEST_FAILED;
		case 'available': return REQUEST_COMPLETED;
		default: return REQUEST_APPROVED;
	}
};

// Seerr's list filters as Silo's admin queue views.
const adminView = (filter) => ({
	pending: 'needs_approval', approved: 'in_progress', processing: 'in_progress', failed: 'failed', available: 'done',
	completed: 'done'
})[filter] || null;

// Whether a mapped request passes a Seerr list filter.
const matches = (request, filter) => {
	const media = request.media.status;
	switch (filter) {
		case 'pending': return request.status === REQUEST_PENDING;
		case 'approved': return request.status === REQUEST_APPROVED;
		case 'processing': return media === MEDIA_PROCESSING;
		case 'available': return media === MEDIA_AVAILABLE || media === MEDIA_PARTIAL;
		case 'unavailable': return media !== MEDIA_AVAILABLE;
		case 'failed': return request.status === REQUEST_FAILED;
		case 'completed': return request.status === REQUEST_COMPLETED;
		default: return true;
	}
};

const siloSort = (sortBy) => {
	const field = String(sortBy || '').split('.')[0];
	if (field === 'vote_average') return 'vote_average';
	if (field === 'primary_release_date' || field === 'first_air_date') return 'release_date';
	return 'popularity';
};

const shuffle = (items, random) => {
	for (let i = items.length - 1; i > 0; i--) {
		const j = Math.floor(random() * (i + 1));
		[items[i], items[j]] = [items[j], items[i]];
	}
	return items;
};

const DAY_MS = 24 * 60 * 60 * 1000;
const isoDay = (d) => d.toISOString().slice(0, 10);

/**
 * `call(path, options)` is a Silo request as the signed-in profile (siloApi's `siloCall`), throwing Silo's errors with
 * `status`. `library()` answers the library's Jellyfin-shaped Silo api, for the people a cast member is matched to.
 * `baseUrl` makes Silo's relative artwork links whole. `random` is for tests.
 */
export const createSiloSeerr = ({call, library = null, baseUrl = '', random = Math.random}) => {
	// Silo request id by the integer the screens were given.
	const requestIds = {};
	const requestKeys = {};
	const genreSlugs = {};
	let admin = null;
	// Whether this Silo offers removeFailedRequest, from its request status.
	let removeFailed = null;
	let me = 0;
	let myName = null;
	const accountNames = {};
	let accountNamesReadAt = 0;
	// Pages skipped at the start of a row on this visit, so the trending and popular rows don't open on the same titles
	// every time.
	const pageShift = {};

	const get = async (path, query) => (await call(`/api/v2${path}`, {query})) || {};

	const intId = (id) => {
		const n = Number(id);
		// Past 2^53 a number loses its last digits, so two requests could share one. Those get a key of their own.
		const key = Number.isSafeInteger(n) && String(n) === id ? n : (requestKeys[id] || (requestKeys[id] = 0x10000000000 + Object.keys(requestKeys).length));
		requestIds[key] = id;
		return key;
	};
	const requestId = (key) => encodeURIComponent(requestIds[key] || String(key));

	// Whether the viewer can manage Silo's requests, which only Silo's acting admin can. Asked once.
	const isAdmin = async () => {
		if (admin != null) return admin;
		try {
			await call('/api/v2/admin/requests/capabilities');
			admin = true;
		} catch (err) {
			if (err.status !== 401 && err.status !== 403) throw err;
			admin = false;
		}
		return admin;
	};

	const accountName = (id) => accountNames[id] || (id === me ? myName : null);

	// Silo's requests name their requester by account id only. An admin, who sees everyone's, reads the account names
	// when one isn't known yet, at most once a minute.
	const addRequesterNames = async (shown) => {
		const unknown = shown.some((r) => r.requestedBy && !accountName(r.requestedBy.id));
		if (unknown && Date.now() - accountNamesReadAt > 60000 && await isAdmin()) {
			accountNamesReadAt = Date.now();
			try {
				let cursor = null;
				do {
					// eslint-disable-next-line no-await-in-loop
					const body = await get('/admin/users', {limit: 100, cursor});
					list(body.items).forEach((u) => {
						const id = intOf(u?.id);
						if (id != null && typeof u.username === 'string') accountNames[id] = u.username;
					});
					cursor = body.page?.next_cursor || null;
				} while (cursor);
			} catch {
				// The requests still list, as by an unknown requester.
			}
		}
		shown.forEach((r) => {
			const name = r.requestedBy && accountName(r.requestedBy.id);
			if (name) r.requestedBy.displayName = name;
		});
	};

	// Silo records requests against the account, while the app's user is a profile, so the account is the requests user.
	const currentUser = async () => {
		const manage = await isAdmin();
		const [account, issues] = await Promise.all([
			get('/account/me'),
			issueStatus().catch(() => ISSUES_OFF)
		]);
		me = intOf(account.id) || 0;
		myName = account.username == null ? null : String(account.username);
		let permissions = PERM_REQUEST | PERM_REQUEST_MOVIE | PERM_REQUEST_TV;
		if (manage) permissions |= PERM_MANAGE_REQUESTS;
		// The Issues tab follows the list's rule: the admin's queue whenever issues are on, a viewer's reports while
		// allowed. Reporting stays Silo's own (the details page asks issueStatus), so Seerr's create bit is never given.
		if (issues.available && (manage || issues.allowed)) permissions |= PERM_VIEW_ISSUES | (manage ? PERM_MANAGE_ISSUES : 0);
		return {id: me, displayName: account.username, permissions};
	};

	const status = async () => {
		const answer = await get('/requests/status');
		removeFailed = answer.remove_failed_supported === true;
		const enabled = answer.requests_enabled === true;
		const authenticated = enabled && answer.allowed !== false;
		const user = enabled ? await currentUser() : null;
		// Silo keeps issues apart from requests, so with requests off they can still be on, and then only the Issues
		// tab shows. Only a status Silo actually answered can turn it on.
		const issuesOnly = !authenticated && await issueStatus().then((s) => s.allowed, () => false);
		return {
			enabled,
			authenticated,
			issuesOnly,
			seerrUserId: user?.id ?? null,
			displayName: user?.displayName ?? null,
			permissions: user?.permissions ?? 0
		};
	};

	const mediaInfo = (result) => {
		const req = result.request || {};
		const id = req.request_id == null ? '' : String(req.request_id);
		const state = req.state == null ? null : String(req.state);
		const info = {
			id: result.tmdb_id,
			tmdbId: result.tmdb_id,
			status: mediaStatusOf(result.availability, state),
			jellyfinMediaId: result.library_content_id,
			requests: id ? [{
				id: intId(id),
				status: requestStatusOf(state),
				type: seerrType(result.media_type),
				is4k: false,
				...(req.requested_by_viewer === true ? {requestedBy: {id: me}} : null)
			}] : []
		};
		if (Array.isArray(result.seasons)) {
			info.seasons = result.seasons.filter(Boolean).map((s) => ({
				seasonNumber: s.season_number,
				status: {available: MEDIA_AVAILABLE, partial: MEDIA_PARTIAL}[s.availability] ||
					(s.requested === true ? MEDIA_PROCESSING : MEDIA_UNKNOWN)
			}));
		}
		return info;
	};

	const discoverItem = (result) => {
		const type = seerrType(result.media_type);
		const item = {
			id: result.tmdb_id,
			mediaType: type,
			posterPath: result.poster_path,
			backdropPath: result.backdrop_path,
			overview: result.overview,
			voteAverage: result.vote_average,
			popularity: result.popularity,
			genreIds: [],
			adult: false,
			mediaInfo: mediaInfo(result)
		};
		if (type === 'tv') {
			item.name = result.title;
			item.firstAirDate = result.release_date;
		} else {
			item.title = result.title;
			item.releaseDate = result.release_date;
		}
		return item;
	};

	// `shift` is how many pages the row was moved on by.
	const page = (body, shift = 0) => {
		const results = list(body.results);
		const at = typeof body.page === 'number' ? body.page : 1;
		// Silo names the page to read next when page+1 would repeat titles, and the screens ask for page+1.
		const next = typeof body.next_page === 'number' ? body.next_page - 1 : at;
		const total = typeof body.total_pages === 'number' ? body.total_pages : 1;
		return {
			page: next - shift,
			totalPages: Math.max(total - shift, 1),
			totalResults: body.total_results ?? results.length,
			results: results.filter(Boolean).map(discoverItem)
		};
	};

	const section = async (key, at) => page(await get(`/requests/discover/${key}`, {page: at}));

	// One page of a Discover row. A shuffled row opens a random one of its first three pages, in a random order, so it's
	// different on each visit. Later pages carry on from there.
	const row = async (key, path, at, shuffled = false) => {
		if (shuffled && at === 1) pageShift[key] = Math.floor(random() * 3);
		let shift = shuffled ? pageShift[key] || 0 : 0;
		let body = await get(path, {page: at + shift});
		if (shift > 0 && Array.isArray(body.results) && !body.results.length) {
			// A row shorter than the skip opens on its first page after all.
			pageShift[key] = shift = 0;
			body = await get(path, {page: at});
		}
		const out = page(body, shift);
		if (shuffled) shuffle(out.results, random);
		return out;
	};

	const builtIn = (key, at) => row(key, `/requests/discover/${key}`, at, true);

	// Trending films and series together, as Seerr's trending row has them.
	const trending = async (at) => {
		const pages = await Promise.all([builtIn('trending_movies', at), builtIn('trending_series', at)]);
		const results = shuffle([...pages[0].results, ...pages[1].results], random);
		return {
			page: Math.min(pages[0].page, pages[1].page),
			totalPages: Math.min(pages[0].totalPages, pages[1].totalPages),
			totalResults: results.length,
			results
		};
	};

	// Titles fully in the library are left out, as Silo's web app does: search lists them under the library's own
	// results. A partly available series stays, so its missing seasons can be requested.
	const search = async (query, at) => {
		if (query.startsWith(SILO_ROW_PREFIX)) {
			const key = query.slice(SILO_ROW_PREFIX.length);
			return row(key, `/requests/discover/rows/${encodeURIComponent(key)}`, at, true);
		}
		const body = await get('/requests/search', {q: query, media_type: 'all', page: at});
		return page({...body, results: list(body.results).filter((r) => r &&
			(r.availability == null ? r.library_content_id == null : r.availability !== 'available'))});
	};

	// The rows an admin added to Silo's Discover page, as search sliders. Their ids come from the row key, so a Home row
	// made from one keeps finding it.
	const sliders = async () => {
		const body = await get('/requests/discover');
		return list(body.row_order)
			.filter((r) => r && typeof r.key === 'string' && !BUILT_IN_ROWS.includes(r.key) && TITLE_ROW_TYPES.includes(r.type))
			.map((r) => ({id: stableId(r.key), type: SLIDER_SEARCH, enabled: true, title: r.title == null ? '' : String(r.title), data: `${SILO_ROW_PREFIX}${r.key}`}));
	};

	const genres = async () => {
		const body = await get('/requests/discover/genres');
		return list(body.items).filter((g) => g && typeof g.slug === 'string').map((g) => {
			const id = stableId(g.slug);
			genreSlugs[id] = g.slug;
			return {id, name: g.display_name || g.slug, backdrops: []};
		});
	};

	// Silo browses by one genre, studio or network at a time, and the other filters have no counterpart.
	const browseGenre = async (genre, type, sortBy, at) => {
		const slug = genreSlugs[intOf(genre)];
		if (!slug) return section(type === 'tv' ? 'popular_series' : 'popular_movies', at);
		return page(await get(`/requests/discover/browse/genre/${encodeURIComponent(slug)}`, {
			media_type: siloType(type), sort: siloSort(sortBy), page: at
		}));
	};

	// A studio or network by its TMDB id, browsed through the slug Silo lists it under.
	const browseBrand = async (kind, tmdbId, sortBy, at) => {
		const brands = await get(`/requests/discover/${kind}s`);
		const brand = list(brands.items).find((b) => b && intOf(b.tmdb_id) === intOf(tmdbId));
		if (!brand) return EMPTY_PAGE;
		return page(await get(`/requests/discover/browse/${kind}/${encodeURIComponent(String(brand.slug))}`, {
			sort: siloSort(sortBy), page: at
		}));
	};

	const discover = (type, params, at) => {
		const brand = params.get(type === 'tv' ? 'network' : 'studio');
		if (brand) return browseBrand(type === 'tv' ? 'network' : 'studio', brand, params.get('sortBy'), at);
		return browseGenre(params.get('genre'), type, params.get('sortBy'), at);
	};

	const detail = (type, tmdbId) => get(`/requests/detail/${siloType(type)}/${encodeURIComponent(tmdbId)}`);

	// Silo's request cast has no person ids, so a cast member is known by name. The person Silo's library has by that
	// exact name gives the biography and the titles, and anyone else shows with their name and photo.
	const people = {};
	const libraryPeople = {};

	const personId = (name, profilePath) => {
		const id = stableId(name);
		people[id] = {name, profilePath: typeof profilePath === 'string' ? profilePath : people[id]?.profilePath};
		return id;
	};

	// The library person for a cast member, or null. Only a find is remembered, so a search that was down or a person
	// added since is asked about again.
	const libraryIdFor = (id) => {
		const name = people[id]?.name || '';
		if (!name || !library) return Promise.resolve(null);
		const key = name.toLowerCase();
		if (!libraryPeople[key]) {
			libraryPeople[key] = (async () => {
				let found = null;
				try {
					const results = await library().searchPeople(name, 10);
					found = list(results?.Items).find((p) => p && String(p.Name || '').toLowerCase() === key)?.Id || null;
				} catch {
					// Shown with the name and photo only.
				}
				if (!found) delete libraryPeople[key];
				return found;
			})();
		}
		return libraryPeople[key];
	};

	const dateOnly = (date) => (typeof date === 'string' && date.length >= 10 ? date.slice(0, 10) : null);

	const person = async (id) => {
		const known = people[id];
		const details = {id, name: known?.name || '', profilePath: known?.profilePath};
		const libraryId = await libraryIdFor(id);
		if (!libraryId) return details;
		let p;
		try {
			p = await library().getPerson(libraryId);
		} catch {
			return details;
		}
		const places = list(p?.ProductionLocations);
		return {
			...details,
			biography: p?.Overview,
			birthday: dateOnly(p?.PremiereDate),
			deathday: dateOnly(p?.EndDate),
			placeOfBirth: places.length ? places[0] : null,
			// The library's portrait, for a cast entry Seerr has no photo for. It's a Silo URL, not a TMDB path.
			libraryImageUrl: !details.profilePath && p?.ImageTags?.Primary
				? siloImageUrl(baseUrl, p.Id, 'Primary', {tag: p.ImageTags.Primary})
				: null
		};
	};

	// A library title as a Seerr credit, keyed by its TMDB id so it opens the same request page. Its poster is the
	// library's own.
	const libraryCredit = (item) => {
		const tmdb = intOf(item?.ProviderIds?.Tmdb);
		if (tmdb == null || typeof item.Id !== 'string') return null;
		const series = item.Type === 'Series';
		const day = dateOnly(item.PremiereDate);
		const poster = siloImageUrl(baseUrl, item.Id, 'Primary', {tag: item.ImageTags?.Primary});
		return {
			id: tmdb,
			mediaType: series ? 'tv' : 'movie',
			[series ? 'name' : 'title']: item.Name,
			[series ? 'firstAirDate' : 'releaseDate']: day,
			overview: item.Overview,
			...(poster ? {posterPath: poster} : null),
			mediaInfo: {id: tmdb, tmdbId: tmdb, status: MEDIA_AVAILABLE, jellyfinMediaId: item.Id, requests: []}
		};
	};

	const personCredits = async (id) => {
		const none = {cast: [], crew: []};
		const libraryId = await libraryIdFor(id);
		if (!libraryId) return none;
		let body;
		try {
			body = await library().getItems({PersonIds: libraryId, IncludeItemTypes: 'Movie,Series', Recursive: true, Limit: 100});
		} catch {
			return none;
		}
		return {cast: list(body?.Items).map(libraryCredit).filter(Boolean), crew: []};
	};

	const credits = (d) => ({
		cast: list(d.cast).filter(Boolean).map((c) => {
			const name = c.name == null ? '' : String(c.name);
			return {id: personId(name, c.profile_path), name, character: c.character, profilePath: c.profile_path, order: c.order};
		}),
		crew: [
			...(typeof d.director === 'string' && d.director ? [{id: personId(d.director), name: d.director, job: 'Director', department: 'Directing'}] : []),
			...list(d.creators).filter((n) => typeof n === 'string').map((name) => ({id: personId(name), name, job: 'Creator', department: 'Writing'}))
		]
	});

	const detailCommon = (d) => ({
		id: d.tmdb_id,
		tagline: d.tagline,
		posterPath: d.poster_path,
		backdropPath: d.backdrop_path,
		overview: d.overview,
		status: d.status,
		// The US age rating, which only Silo's detail carries.
		contentRating: d.content_rating,
		voteAverage: d.vote_average,
		voteCount: d.vote_count,
		genres: list(d.genres).filter((g) => typeof g === 'string').map((g) => ({id: stableId(g), name: g})),
		credits: credits(d),
		externalIds: {tmdbId: d.tmdb_id, tvdbId: d.tvdb_id, imdbId: d.imdb_id},
		mediaInfo: mediaInfo(d),
		keywords: [],
		relatedVideos: [],
		watchProviders: []
	});

	const movie = async (tmdbId) => {
		const d = await detail('movie', tmdbId);
		return {...detailCommon(d), mediaType: 'movie', title: d.title == null ? '' : String(d.title), releaseDate: d.release_date, runtime: d.runtime};
	};

	const tv = async (tmdbId) => {
		const d = await detail('tv', tmdbId);
		return {
			...detailCommon(d),
			mediaType: 'tv',
			name: d.title,
			firstAirDate: d.first_air_date ?? d.release_date,
			lastAirDate: d.last_air_date,
			numberOfSeasons: d.number_of_seasons,
			numberOfEpisodes: d.number_of_episodes,
			networks: list(d.networks).filter((n) => typeof n === 'string').map((n) => ({id: stableId(n), name: n})),
			seasons: list(d.seasons).filter(Boolean).map((s) => ({
				seasonNumber: s.season_number, name: s.name, episodeCount: s.episode_count, airDate: s.air_date, posterPath: s.poster_path
			}))
		};
	};

	// Silo has one list of recommendations on the detail, which stands in for similar titles too.
	const recommendations = async (type, tmdbId, at) => {
		if (at > 1) return EMPTY_PAGE;
		const recs = list((await detail(type, tmdbId)).recommendations);
		return page({page: 1, total_pages: 1, total_results: recs.length, results: recs});
	};

	// Reads the request status once, for `removeFailed`, when nothing has read it yet. An older Silo leaves the flag out
	// and gets no Remove.
	const readRemoveFailed = async () => {
		if (removeFailed != null) return;
		// Left unknown on a failed read, so the next list read asks again.
		removeFailed = await get('/requests/status').then((answer) => answer.remove_failed_supported === true, () => null);
	};

	// The server's rule for removeFailedRequest: failed, and no quality was delivered. It also lets the owner or an admin
	// do it, and the lists here only hold the viewer's own requests unless the viewer is an admin.
	const removable = (r) => removeFailed === true && r.outcome === 'failed' &&
		!list(r.targets).some((t) => t?.status === 'completed');

	const mapRequest = (r) => {
		const type = seerrType(r.media_type);
		const state = r.state == null ? null : String(r.state);
		const requestStatus = requestStatusOf(state);
		const requestedBy = intOf(r.requested_by_user_id);
		const media = {
			id: r.tmdb_id, mediaType: type, tmdbId: r.tmdb_id, tvdbId: r.tvdb_id, imdbId: r.imdb_id,
			status: mediaStatusOf(null, state), posterPath: r.poster_path, backdropPath: r.backdrop_path,
			overview: r.overview, jellyfinMediaId: r.library_content_id
		};
		media[type === 'tv' ? 'name' : 'title'] = r.title;
		const seasons = list(r.seasons).filter((n) => typeof n === 'number');
		return {
			id: intId(String(r.id)),
			status: requestStatus,
			createdAt: r.created_at,
			updatedAt: r.updated_at,
			type,
			is4k: false,
			canRemove: removable(r),
			media,
			...(requestedBy != null ? {requestedBy: {id: requestedBy}} : null),
			seasonCount: seasons.length,
			seasons: seasons.map((n) => ({id: n, seasonNumber: n, status: requestStatus, createdAt: r.created_at, updatedAt: r.updated_at}))
		};
	};

	// Reads Silo's cursor pages until `count` items are in hand or there are no more. Seerr pages by offset, Silo by
	// cursor, and the lists are short enough to read from the start.
	const readPages = async (path, query, count, map, keep) => {
		const out = [];
		const seen = new Set();
		let cursor = null;
		let more = true;
		while (more && out.length < count) {
			// eslint-disable-next-line no-await-in-loop
			const body = await get(path, {...query, limit: 50, cursor});
			const items = list(body.items);
			items.filter(Boolean).map(map).filter(keep).forEach((r) => out.push(r));
			cursor = body.page?.next_cursor || null;
			// A cursor Silo already gave would read the same page forever.
			more = Boolean(cursor) && items.length > 0 && !seen.has(cursor);
			if (cursor) seen.add(cursor);
		}
		return {found: out, more};
	};

	const requests = async (params) => {
		const take = intOf(params.get('take')) ?? 20;
		const skip = intOf(params.get('skip')) ?? 0;
		const filter = params.get('filter');
		const by = intOf(params.get('requestedBy'));
		const manage = await isAdmin();
		await readRemoveFailed();
		const keep = (r) => matches(r, filter);
		const {found, more} = !manage || (by != null && by === me)
			? await readPages('/requests/mine', {}, skip + take, mapRequest, keep)
			: await readPages('/admin/requests', {view: adminView(filter), requested_by_user_id: by == null ? null : String(by)}, skip + take, mapRequest, keep);
		const results = found.slice(skip, skip + take);
		await addRequesterNames(results);
		const known = found.length + (more ? 1 : 0);
		return {
			pageInfo: {pages: take > 0 ? Math.ceil(known / take) : 1, pageSize: take, results: known, page: pageOf(take, skip)},
			results
		};
	};

	// The badge on the requests screen counts what an admin has to approve.
	const requestCount = async () => {
		if (!await isAdmin()) return {};
		const pending = intOf((await get('/admin/requests/counts')).needs_approval) || 0;
		return {total: pending, pending};
	};

	// Silo's create takes the title and artwork, which Seerr looks up itself, so the detail is read first. Silo has no 4K
	// requests or per-request server choice, so those are left out.
	const createRequest = async (body) => {
		const type = body?.mediaType === 'tv' ? 'tv' : 'movie';
		const d = await detail(type, body.mediaId);
		const created = await call('/api/v2/requests', {method: 'POST', body: {
			media_type: siloType(type),
			tmdb_id: body.mediaId,
			...(d.tvdb_id != null ? {tvdb_id: d.tvdb_id} : null),
			...(typeof d.imdb_id === 'string' && d.imdb_id ? {imdb_id: d.imdb_id} : null),
			title: d.title == null ? '' : String(d.title),
			...(typeof d.year === 'number' && d.year > 0 ? {year: Math.trunc(d.year)} : null),
			...(d.overview != null ? {overview: d.overview} : null),
			...(d.poster_path != null ? {poster_path: d.poster_path} : null),
			...(d.backdrop_path != null ? {backdrop_path: d.backdrop_path} : null),
			...(type === 'tv' && Array.isArray(body.seasons) ? {seasons: body.seasons} : null)
		}});
		return created ? mapRequest(created) : {};
	};

	const watchlist = async (at) => {
		if (at > 1) return EMPTY_PAGE;
		const body = await get('/watchlist/titles', {limit: 100});
		const results = list(body.items).filter(Boolean)
			.map((t) => ({...discoverItem({...t, availability: 'missing'}), contentRating: t.content_rating}));
		return {page: 1, totalPages: 1, totalResults: results.length, results};
	};

	const watchlistPath = (tmdbId, type) => `/api/v2/watchlist/titles/${siloType(type)}/${encodeURIComponent(tmdbId)}`;

	// Radarr's and Sonarr's calendars both come from Silo's own (GET /calendar), which lists the releases and airings
	// of what the server holds. These are the events of `type` from `start` to `end` (YYYY-MM-DD), read 31 days at a
	// time since that's the most Silo answers at once.
	const calendarEvents = async (start, end, type) => {
		let from = new Date(`${start}T00:00:00Z`);
		const last = new Date(`${end}T00:00:00Z`);
		const found = [];
		while (from <= last) {
			const to = new Date(Math.min(from.getTime() + 30 * DAY_MS, last.getTime()));
			// eslint-disable-next-line no-await-in-loop
			const body = await get('/calendar', {start: isoDay(from), end: isoDay(to)});
			list(body.events).forEach((day) => list(day?.items).forEach((e) => {
				if (e?.type === type) found.push(e);
			}));
			from = new Date(to.getTime() + DAY_MS);
		}
		return found;
	};

	// The catalog entries the events point at, for their TMDB and TVDB ids, overview and backdrop, each read once.
	const calendarTitles = async (entries, idOf) => {
		const ids = entries.map(idOf).filter((id, i, all) => typeof id === 'string' && all.indexOf(id) === i);
		const found = {};
		for (let i = 0; i < ids.length; i += 5) {
			// eslint-disable-next-line no-await-in-loop
			await Promise.all(ids.slice(i, i + 5).map((id) => get(`/catalog/items/${encodeURIComponent(id)}`).then((t) => {
				found[id] = t;
			}, () => {})));
		}
		return found;
	};

	// Silo's artwork links are signed, so they load without the session.
	const absolute = (url) => (/^https?:/.test(url) ? url : `${String(baseUrl).replace(/\/+$/, '')}${url}`);
	const calendarImages = (poster, backdrop) => [
		...(typeof poster === 'string' && poster ? [{coverType: 'poster', remoteUrl: absolute(poster)}] : []),
		...(typeof backdrop === 'string' && backdrop ? [{coverType: 'fanart', remoteUrl: absolute(backdrop)}] : [])
	];

	// When it airs, in UTC: Silo gives the instant when it knows the network's time, else only the day, read as the start
	// of the viewer's day.
	const calendarInstant = (e) => {
		const at = Date.parse(e.air_at || '');
		if (!Number.isNaN(at)) return new Date(at).toISOString();
		const day = /^(\d{4})-(\d{2})-(\d{2})/.exec(e.air_date || '');
		return day ? new Date(Number(day[1]), Number(day[2]) - 1, Number(day[3])).toISOString() : null;
	};

	/** Silo's calendar as Radarr's (`movie`) or Sonarr's (`tv`) calendar answers. */
	const calendar = async (type, start, end) => {
		if (type === 'movie') {
			const releases = await calendarEvents(start, end, 'movie');
			const titles = await calendarTitles(releases, (e) => e.content_id);
			return releases.filter((e) => intOf(titles[e.content_id]?.tmdb_id) != null).map((e) => {
				const t = titles[e.content_id];
				return {
					tmdbId: intOf(t.tmdb_id), title: e.title, overview: t.overview, year: t.year,
					digitalRelease: calendarInstant(e), images: calendarImages(e.poster_url, t.backdrop_url)
				};
			});
		}
		const events = await calendarEvents(start, end, 'episode');
		const shows = await calendarTitles(events, (e) => e.series_id);
		return events.filter((e) => intOf(shows[e.series_id]?.tvdb_id) != null).map((e) => {
			const show = shows[e.series_id];
			return {
				series: {
					tvdbId: intOf(show.tvdb_id), tmdbId: intOf(show.tmdb_id), title: e.title, overview: show.overview,
					images: calendarImages(e.poster_url, show.backdrop_url)
				},
				title: e.episode_title, seasonNumber: e.season_number, episodeNumber: e.episode_number,
				airDateUtc: calendarInstant(e)
			};
		});
	};

	// Silo answers 404 where it has no issues feature and 409 capability_disabled while an admin has it off. Both
	// read as not allowed. The last answer is kept for the Issues tab, which reads it with every first page. Any other
	// failure forgets it, so the Discover shortcut hides along with the tab.
	let issueState = null;
	const ISSUES_OFF = {available: false, allowed: false, categories: [], commentsSupported: false, sharedWithTracker: false, trackerCategories: []};
	const issueStatus = async ({refresh = true} = {}) => {
		if (issueState && !refresh) return issueState;
		let answer;
		try {
			answer = await get('/issues/status');
		} catch (err) {
			issueState = err.status === 404 || err.status === 409 ? ISSUES_OFF : null;
			if (!issueState) throw err;
			return issueState;
		}
		const categories = list(answer.categories).filter((c) => typeof c === 'string');
		const available = answer.state === 'available';
		issueState = {
			available,
			allowed: available && answer.allowed === true && categories.length > 0,
			categories,
			commentsSupported: answer.comments_supported === true,
			sharedWithTracker: answer.shared_with_tracker === true,
			// These are the categories sent to the tracker when it's shared. None listed means every one.
			trackerCategories: list(answer.tracker_categories).filter((c) => typeof c === 'string')
		};
		return issueState;
	};

	// Silo's issues in Seerr's shape. A viewer sees the reports they made (/issues), and Silo's admin sees the queue
	// (/admin/issues), where one issue gathers every account's report of the same problem. Silo's ids are text, so they
	// go through the same table as request ids. An admin's changes name the issue's etag, kept from its last read.
	const issueEtags = {};
	// The library title whose poster an issue shows (the series' for a season or episode), until its picture is known.
	const posterIds = {};
	// Silo's pictures are signed addresses learned when a title is read, so the titles on a page are read once together.
	const addIssuePosters = async (shown) => {
		const missing = shown.filter((i) => !i.media.posterPath && posterIds[i.id]);
		if (!missing.length || !library) return;
		const ids = missing.map((i) => posterIds[i.id]).filter((id, n, all) => all.indexOf(id) === n);
		let items = [];
		try {
			items = list((await library().getItems({Ids: ids.join(',')}))?.Items);
		} catch {
			// The issues still list, without posters.
		}
		const urls = {};
		items.forEach((it) => {
			const url = it?.Id && siloImageUrl(baseUrl, it.Id, 'Primary', {tag: it.ImageTags?.Primary});
			if (url) urls[it.Id] = url;
		});
		missing.forEach((i) => {
			const url = urls[posterIds[i.id]];
			if (url) {
				i.media.posterPath = url;
				delete posterIds[i.id];
			}
		});
	};
	const trackerShared = {};
	const issueTypeOf = (category) => (
		category === 'video' ? ISSUE_VIDEO : category === 'audio' ? ISSUE_AUDIO : category === 'subtitles' ? ISSUE_SUBTITLES : ISSUE_OTHER
	);
	const positive = (n) => (typeof n === 'number' && n > 0 ? Math.trunc(n) : 0);
	const meAsAuthor = () => ({id: me, displayName: myName || undefined});
	// Admins, the tracker and Silo itself write as names without an account id here. An unnamed one stays unnamed.
	const author = (name) => (name ? {id: stableId(String(name)), displayName: String(name)} : {id: null});
	const activityComment = (a) => {
		const body = a?.body == null ? '' : String(a.body);
		if (!body) return null;
		return {user: a.author === 'you' ? meAsAuthor() : author(a.author_name), message: body, createdAt: a.created_at};
	};
	const mapIssue = (r, queue) => {
		const id = intId(String(r.id));
		if (queue && typeof r.etag === 'string' && r.etag) issueEtags[id] = r.etag;
		const shared = !queue && r.comments_shared_with_tracker === true;
		if (shared) trackerShared[id] = true;
		else delete trackerShared[id];
		const target = r.target && typeof r.target === 'object' ? r.target : {};
		const kind = target.kind;
		const type = kind === 'movie' ? 'movie' : 'tv';
		const contentId = target.content_id == null ? null : String(target.content_id);
		const posterId = kind === 'season' || kind === 'episode' ? (target.series_id == null ? contentId : String(target.series_id)) : contentId;
		const poster = posterId ? siloImageUrl(baseUrl, posterId, 'Primary') : null;
		const activity = list(r.activity).filter(Boolean);
		const reports = list(r.reports).filter(Boolean);
		let comments;
		if (queue) {
			comments = reports.filter((rep) => rep.description).map((rep) => ({
				user: author(rep.reporter_name), message: String(rep.description), createdAt: rep.created_at
			})).concat(activity.map(activityComment).filter(Boolean));
			comments.sort((a, b) => String(a.createdAt || '').localeCompare(String(b.createdAt || '')));
		} else {
			comments = (r.description ? [{user: meAsAuthor(), message: String(r.description), createdAt: r.created_at}] : [])
				.concat(activity.map(activityComment).filter(Boolean));
		}
		const first = reports[0];
		const media = {id: 0, mediaType: type, jellyfinMediaId: contentId};
		if (target.title != null) media[type === 'tv' ? 'name' : 'title'] = String(target.title);
		if (poster) media.posterPath = poster;
		else if (posterId) posterIds[id] = posterId;
		return {
			id,
			issueType: issueTypeOf(r.category),
			category: r.category,
			status: r.status === 'open' ? ISSUE_OPEN : ISSUE_RESOLVED,
			dismissed: r.status === 'dismissed',
			problemSeason: positive(target.season_number),
			problemEpisode: positive(target.episode_number),
			media,
			createdBy: !queue ? meAsAuthor() : first ? {id: intOf(first.user_id) ?? 0, displayName: first.reporter_name || undefined} : null,
			comments: comments.map((c, i) => ({id: i + 1, ...c})),
			createdAt: r.created_at,
			updatedAt: r.updated_at,
			siloScope: queue ? 'issue' : 'report',
			// Silo only lets a report be withdrawn once the viewer can't open its title anymore.
			receipt: !queue && r.receipt === true,
			reportCount: positive(r.report_count),
			commentsClosed: !queue && issueState?.commentsSupported !== true,
			commentsSharedWithTracker: shared
		};
	};
	const issuePath = async (key) => `${await isAdmin() ? '/api/v2/admin/issues' : '/api/v2/issues'}/${requestId(key)}`;
	const readIssue = async (key) => {
		const queue = await isAdmin();
		if (!queue) await issueStatus({refresh: false});
		return mapIssue(await call(await issuePath(key)) || {}, queue);
	};
	const issues = async (params) => {
		const take = intOf(params.get('take')) ?? 20;
		const skip = intOf(params.get('skip')) ?? 0;
		const filter = params.get('filter');
		// A status that can't be read fails the list like any other read, so it doesn't pass for an empty one.
		const state = await issueStatus({refresh: skip === 0});
		const queue = await isAdmin();
		let found = [];
		let more = false;
		if (state.available && (queue || state.allowed)) {
			try {
				({found, more} = await readPages(queue ? '/admin/issues' : '/issues', filter === 'open' ? {status: 'open'} : {}, skip + take,
					(r) => mapIssue(r, queue), (i) => filter !== 'resolved' || i.status !== ISSUE_OPEN));
			} catch (err) {
				if (err.status !== 409) throw err;
				issueState = ISSUES_OFF;
			}
		}
		const known = found.length + (more ? 1 : 0);
		const results = found.slice(skip, skip + take);
		await addIssuePosters(results);
		return {
			pageInfo: {pages: take > 0 ? Math.ceil(known / take) : 1, pageSize: take, results: known, page: pageOf(take, skip)},
			results
		};
	};
	// The badge counts what's open for the admin. A viewer's own reports have no count.
	const issueCount = async () => {
		if (!await isAdmin()) return {};
		const counts = await get('/admin/issues/counts');
		const open = intOf(counts.open) || 0;
		const closed = (intOf(counts.resolved) || 0) + (intOf(counts.dismissed) || 0);
		return {total: open + closed, open, closed};
	};
	// An admin's status change and delete name the etag the issue was read with. Silo answers 412 when it changed since.
	// Silo raises the etag with every comment, reply and joined report, so a 412 reads the issue again and tries once
	// more with the new one.
	const guarded = async (key, send) => {
		if (!issueEtags[key]) await readIssue(key);
		try {
			return await send(issueEtags[key] ? {'If-Match': issueEtags[key]} : {});
		} catch (err) {
			if (err.status !== 412) throw err;
			delete issueEtags[key];
			await readIssue(key);
			return send(issueEtags[key] ? {'If-Match': issueEtags[key]} : {});
		}
	};
	const commentOnIssue = async (key, message) => {
		const queue = await isAdmin();
		const path = await issuePath(key);
		await call(`${path}/${queue ? 'replies' : 'comments'}`, {
			method: 'POST',
			// Older Silos refuse the field, so it's only sent when the viewer was told.
			body: {body: message, ...(!queue && trackerShared[key] ? {tracker_disclosure_shown: true} : null)}
		});
	};
	const setIssueStatus = async (key, status) => {
		const path = await issuePath(key);
		if (!await isAdmin()) {
			const answer = await call(`${path}/${status === 'open' ? 'reopen' : 'resolve'}`, {method: 'POST', body: {}});
			return answer && typeof answer === 'object' && answer.id != null ? mapIssue(answer, false) : readIssue(key);
		}
		try {
			await guarded(key, (headers) => call(path, {method: 'PATCH', headers, body: {status}}));
		} catch (err) {
			// Silo refuses a change the issue already has, like one another admin made after this list loaded. That's
			// done, not a failure.
			if (err.status !== 409) throw err;
			const now = await readIssue(key);
			if (now.status !== (status === 'open' ? ISSUE_OPEN : ISSUE_RESOLVED)) throw err;
			return now;
		}
		return readIssue(key);
	};
	const deleteIssue = async (key) => {
		const path = await issuePath(key);
		try {
			if (await isAdmin()) await guarded(key, (headers) => call(path, {method: 'DELETE', headers}));
			else await call(path, {method: 'DELETE'});
		} catch (err) {
			if (err.status !== 404) throw err;
		}
		delete issueEtags[key];
		return {};
	};

	/** Reports a problem with a library title. `submissionId` stays the same across retries of one report. */
	const reportIssue = ({submissionId, kind, contentId, category, description}) => {
		const text = String(description || '').trim();
		return call('/api/v2/issues', {
			method: 'POST',
			body: {
				submission_id: submissionId,
				target: {kind, content_id: String(contentId)},
				category,
				...(text ? {description: text} : {})
			}
		});
	};

	/** Answers one Seerr API path (`/discover/trending?page=2`) the way Seerr would, from Silo. */
	const request = async (endpoint, {method = 'GET', body} = {}) => {
		const [rawPath, rawQuery = ''] = String(endpoint).replace(/^\/+/, '').split('?');
		const params = parseQuery(rawQuery);
		const parts = rawPath.split('/');
		const at = intOf(params.get('page')) || 1;
		const verb = method.toUpperCase();

		if (parts[0] === 'request') {
			const id = intOf(parts[1]);
			if (verb === 'POST' && !parts[1]) return createRequest(body);
			if (parts[1] === 'count') return requestCount();
			if (!parts[1]) return requests(params);
			if (id == null) return {};
			// Seerr deletes a request, but Silo cancels it, which keeps its history.
			if (verb === 'DELETE') return call(`/api/v2/requests/${requestId(id)}/cancel`, {method: 'POST', body: {}});
			// Silo deletes a failed request that delivered nothing, and answers 409 once it was retried or got a copy. A
			// 404 means it's already gone, which is what was asked for.
			if (verb === 'POST' && parts[2] === 'remove') {
				try {
					return await call(`/api/v2/requests/${requestId(id)}`, {method: 'DELETE'});
				} catch (err) {
					if (err.status === 404) return {};
					throw err;
				}
			}
			if (['approve', 'decline', 'retry'].includes(parts[2])) {
				return call(`/api/v2/admin/requests/${requestId(id)}/${parts[2]}`, {method: 'POST', body: {}});
			}
			await readRemoveFailed();
			const one = mapRequest(await get(`/requests/${requestId(id)}`));
			await addRequesterNames([one]);
			return one;
		}
		if (parts[0] === 'watchlist') {
			if (verb === 'POST') return call(watchlistPath(body?.tmdbId, body?.mediaType), {method: 'PUT'});
			if (verb === 'DELETE') return call(watchlistPath(parts[1], params.get('mediaType')), {method: 'DELETE'});
			return watchlist(at);
		}
		if (parts[0] === 'auth' && parts[1] === 'me') return currentUser();
		if (parts[0] === 'search') return search(params.get('query') || '', at);
		if (parts[0] === 'settings' && parts[1] === 'discover') return sliders();
		if ((parts[0] === 'movie' || parts[0] === 'tv') && parts[1]) {
			if (parts[2] === 'recommendations' || parts[2] === 'similar') return recommendations(parts[0], parts[1], at);
			return parts[0] === 'movie' ? movie(parts[1]) : tv(parts[1]);
		}
		if (parts[0] === 'discover') {
			const [, kind, sub, brand] = parts;
			if (kind === 'trending') return trending(at);
			if (kind === 'watchlist') return watchlist(at);
			if (kind === 'genreslider') return genres();
			const type = kind === 'tv' ? 'tv' : 'movie';
			if (sub === 'upcoming') return section(type === 'tv' ? 'on_air_series' : 'upcoming_movies', at);
			if (sub === 'studio' || sub === 'network') return browseBrand(sub, brand, params.get('sortBy'), at);
			// Seerr's plain movie and series lists are its popular ones.
			if (!params.get('genre') && !params.get('studio') && !params.get('network')) {
				return builtIn(type === 'tv' ? 'popular_series' : 'popular_movies', at);
			}
			return discover(type, params, at);
		}
		if (parts[0] === 'person' && parts[1]) {
			const id = intOf(parts[1]);
			if (id == null) return {};
			return parts[2] === 'combined_credits' ? personCredits(id) : person(id);
		}
		if (parts[0] === 'issue') {
			if (parts[1] === 'count') return issueCount();
			// Reports go through Silo's own reporting (reportIssue), never Seerr's create.
			if (verb === 'POST' && !parts[1]) throw new Error('Silo issues are reported through reportIssue');
			if (!parts[1]) return issues(params);
			const id = intOf(parts[1]);
			if (id == null) return {};
			if (verb === 'DELETE') return deleteIssue(id);
			if (verb === 'POST' && parts[2] === 'comment') return commentOnIssue(id, body?.message == null ? '' : String(body.message));
			if (verb === 'POST' && (parts[2] === 'resolved' || parts[2] === 'open')) return setIssueStatus(id, parts[2]);
			return readIssue(id);
		}
		if (parts[0] === 'media') return {results: []};
		if (parts[0] === 'languages' || parts[0] === 'service' || parts[0] === 'blacklist') return parts[0] === 'blacklist' ? EMPTY_LIST : [];
		if (parts[0] === 'settings') return parts[1] === 'radarr' || parts[1] === 'sonarr' ? [] : {};
		// Quotas, collections: Silo has no counterpart.
		return {};
	};

	// Whether the last status read found Silo's issues on, for the screens that list them without waiting on a read.
	// The list's own rule: the admin's queue, or a viewer allowed to report.
	const issuesShown = () => Boolean(issueState && issueState.available && (issueState.allowed || admin === true));

	return {request, status, calendar, issueStatus, reportIssue, issuesShown};
};
