import mapBounded from './mapBounded';
import {parseServerDate} from './serverDate';
import {seriesProgressOf} from './calendarEntries';

export const NEW_SERIES = 'newSeries';
export const NEW_SEASON = 'newSeason';
export const NEW_EPISODES = 'newEpisodes';
export const NEW_MOVIE = 'newMovie';
export const NEW_RELEASE_KINDS = [NEW_SERIES, NEW_SEASON, NEW_EPISODES, NEW_MOVIE];

// The sources that read a library newest first rather than at random.
export const DATED_SOURCES = ['recentlyAdded', 'recentlyReleased', 'newReleases'];
export const MEDIA_BAR_SOURCES = ['random', ...DATED_SOURCES];
// Display order applied to selected media bar slides after the source chooses them.
export const MEDIA_BAR_SORT_ORDERS = ['default', 'random', 'dateAddedDesc', 'dateAddedAsc', 'releaseDateDesc', 'releaseDateAsc'];
// The library and collection sources saved before, which draw like random now.
export const LEGACY_MEDIA_BAR_SOURCES = ['library', 'collection'];
export const NEW_RELEASE_DAYS = [7, 14, 30, 60, 90];
// Longer than for episodes, since a cinema release reaches servers months after it opens.
export const NEW_MOVIE_DAYS = [30, 60, 90, 120, 180, 365];

// The fewest episodes a season released at once has. A two episode premiere is still a season
// aired week by week.
const SEASON_DROP_EPISODES = 3;
const DAY_MS = 24 * 60 * 60 * 1000;
const CONCURRENCY = 6;
// Streaming services often put an episode out a few days before the TV air date metadata records.
const EARLY_RELEASE_GRACE_DAYS = 7;
const UNSTARTED_TIMEOUT_MS = 15000;

// An episode that's really on the server and aired within the last `days`, or is already there up
// to a week before its air date. A Virtual episode is one the server only knows from metadata.
export const isRecentlyAiredEpisode = (episode, now, days) => {
	if (episode?.LocationType === 'Virtual') return false;
	const aired = parseServerDate(episode?.PremiereDate);
	if (!aired) return false;
	return aired.getTime() <= now.getTime() + EARLY_RELEASE_GRACE_DAYS * DAY_MS && aired.getTime() >= now.getTime() - days * DAY_MS;
};

// The label kinds picked in settings, from their stored comma list.
export const newReleaseKindsOf = (stored) => String(stored ?? '').split(',').map((kind) => kind.trim()).filter(Boolean);

// A movie that came out within the last `days`, with its tagline. Jellyfin only keeps taglines in its
// metadata language, so there's never an English one standing in for a missing French one.
export const newMovieOf = (item, now, days) => {
	if (item?.Type !== 'Movie') return null;
	const released = parseServerDate(item.PremiereDate);
	if (!released || released.getTime() > now.getTime() || released.getTime() < now.getTime() - days * DAY_MS) return null;
	const tagline = (item.Taglines || []).map((line) => String(line).trim()).find(Boolean) || null;
	return {kind: NEW_MOVIE, tagline};
};

const seasonOf = (episode) => (Number.isFinite(episode?.ParentIndexNumber) ? episode.ParentIndexNumber : 0);

// The air day in UTC, so a drop reads the same in every time zone.
const airDay = (episode) => parseServerDate(episode?.PremiereDate)?.toISOString().slice(0, 10) ?? null;

const latestSeasonOf = (episodes) => Math.max(...episodes.map(seasonOf));

// The latest season's id when several of its recent episodes share an air day, which is the only
// case worth fetching the whole season for. `recent` holds only episodes that aired in the window.
const seasonToCheck = (recent) => {
	if (recent.length === 0) return null;
	const season = latestSeasonOf(recent);
	const inSeason = recent.filter((episode) => seasonOf(episode) === season);
	const perDay = {};
	inSeason.forEach((episode) => {
		const day = airDay(episode);
		perDay[day] = (perDay[day] || 0) + 1;
	});
	if (!Object.values(perDay).some((count) => count >= SEASON_DROP_EPISODES)) return null;
	return inSeason[0].SeasonId || null;
};

// `latestSeason` holds every episode of the latest season when seasonToCheck asked for it. A season
// whose episodes on the server all came out on one day was released at once. Anything else is new
// episodes, a split season's second part too, with a range when they run without a gap up to the
// latest.
export const newReleaseOf = (recent, latestSeason) => {
	if (recent.length === 0) return null;

	if (latestSeason) {
		const present = latestSeason.filter((episode) => episode.LocationType !== 'Virtual');
		const airDays = new Set(present.map(airDay));
		if (present.length >= SEASON_DROP_EPISODES && airDays.size === 1 && !airDays.has(null)) {
			const dropped = seasonOf(present[0]);
			return {kind: dropped <= 1 ? NEW_SERIES : NEW_SEASON, season: dropped};
		}
	}

	const season = latestSeasonOf(recent);
	const inSeason = recent.filter((episode) => seasonOf(episode) === season);
	// Episodes that air the same day get arbitrary times, so those go by episode number.
	const latest = inSeason
		.slice()
		.sort((a, b) => airDay(a).localeCompare(airDay(b)) || (a.IndexNumber || 0) - (b.IndexNumber || 0))
		.pop();
	const episode = Number.isFinite(latest.IndexNumber) ? latest.IndexNumber : null;
	const numbers = [];
	inSeason.forEach(({IndexNumber: n}) => {
		if (Number.isFinite(n) && n > 0 && numbers.indexOf(n) < 0) numbers.push(n);
	});
	const first = Math.min(...numbers);
	const last = Math.max(...numbers);
	return {
		kind: NEW_EPISODES,
		season,
		episode,
		firstEpisode: numbers.length > 1 && episode === last && last - first + 1 === numbers.length ? first : null,
		episodeCount: inSeason.length
	};
};

// The server may ignore the date floor or list episodes it only knows from metadata, so every one
// is checked again. With Hide Watched on, watched ones are left out, so a caught-up series neither
// shows nor gets a label.
export const recentEpisodes = async (api, parentId, days, limit, hideWatched) => {
	const now = new Date();
	const result = await api.getItems({
		ParentId: parentId,
		IncludeItemTypes: 'Episode',
		Recursive: true,
		SortBy: 'PremiereDate',
		SortOrder: 'Descending',
		MinPremiereDate: new Date(now.getTime() - days * DAY_MS).toISOString(),
		Filters: hideWatched ? 'IsUnplayed' : null,
		Limit: limit,
		Fields: 'DateCreated',
		EnableTotalRecordCount: false
	});
	return (result?.Items || []).filter((episode) => isRecentlyAiredEpisode(episode, now, days));
};

// A bar drawn from a source that didn't ask for taglines comes without them, so they're read in one call per server.
const readTaglines = async (items, apiFor) => {
	const idsByApi = new Map();
	items.forEach((item) => {
		const api = apiFor(item);
		idsByApi.set(api, [...(idsByApi.get(api) || []), item.Id]);
	});
	const taglines = {};
	await Promise.all([...idsByApi].map(async ([api, ids]) => {
		const result = await api.getItems({Ids: ids.join(','), Fields: 'Taglines', EnableImages: false, EnableTotalRecordCount: false}).catch(() => null);
		(result?.Items || []).forEach((item) => {
			taglines[item.Id] = item.Taglines;
		});
	}));
	return taglines;
};

// A multi-season show with new episodes that the viewer hasn't started gets its seasons counted in
// place of an episode number. Only those shows are asked about, once per server, since
// RecursiveItemCount costs a count per series. Without the counts the episode label stays.
const markUnstarted = async (releases, series, apiFor) => {
	const byServer = {};
	series.forEach((item) => {
		const release = releases[item.Id];
		if (release?.kind !== NEW_EPISODES || !(release.season > 1)) return;
		const key = item._serverUrl || '';
		if (!byServer[key]) byServer[key] = {api: apiFor(item), ids: []};
		byServer[key].ids.push(item.Id);
	});
	await Promise.all(Object.keys(byServer).map(async (key) => {
		const {api, ids} = byServer[key];
		let timer;
		const found = await Promise.race([
			// UserData makes Emby send LastPlayedDate.
			api.getItems({Ids: ids.join(','), Fields: 'RecursiveItemCount,UserData', EnableTotalRecordCount: false}),
			new Promise((resolve) => {
				timer = setTimeout(resolve, UNSTARTED_TIMEOUT_MS, null);
			})
		]).catch(() => null);
		clearTimeout(timer);
		(found?.Items || []).forEach((show) => {
			const release = releases[show.Id];
			// Without both counts a started show would read as unstarted.
			if (!release || !(show.RecursiveItemCount > 0) || show.UserData?.UnplayedItemCount == null || seriesProgressOf(show).started) return;
			releases[show.Id] = {...release, unstarted: true};
		});
	}));
};

// [kinds] are the labels picked in settings. A series is only asked about when one of its labels is wanted.
export const loadNewReleases = async (items, {days, movieDays, kinds, tagline, hideWatched}, apiFor) => {
	const releases = {};
	const now = new Date();
	if (kinds.includes(NEW_MOVIE)) {
		const movies = items.filter((item) => !item?._external && newMovieOf(item, now, movieDays));
		const taglines = tagline ? await readTaglines(movies.filter((item) => item.Taglines === undefined), apiFor) : {};
		movies.forEach((item) => {
			releases[item.Id] = tagline ? newMovieOf({...item, Taglines: item.Taglines ?? taglines[item.Id]}, now, movieDays) : {kind: NEW_MOVIE, tagline: null};
		});
	}
	const wantsSeries = kinds.some((kind) => kind !== NEW_MOVIE);
	const series = wantsSeries ? items.filter((item) => item?.Type === 'Series' && !item._external) : [];
	await mapBounded(series, CONCURRENCY, async (item) => {
		try {
			const api = apiFor(item);
			const recent = await recentEpisodes(api, item.Id, days, 100, hideWatched);
			const seasonId = seasonToCheck(recent);
			const season = seasonId
				? (await api.getItems({ParentId: seasonId, IncludeItemTypes: 'Episode', Recursive: true, Limit: 200, EnableTotalRecordCount: false}))?.Items
				: null;
			const release = newReleaseOf(recent, season);
			if (release && kinds.includes(release.kind)) releases[item.Id] = release;
		} catch (e) {
			// A series that can't be asked about just goes without a label.
		}
	});
	await markUnstarted(releases, series, apiFor);
	return releases;
};
