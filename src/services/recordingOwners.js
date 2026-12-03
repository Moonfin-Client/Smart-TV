import $L from './i18n';
import {api, getAuthHeader, getServerType, getServerUrl, getUserId, getUserImageUrl} from './jellyfinApi';
import {getFromStorage, saveToStorage} from './storage';
import {isSameServer, serverKey} from '../utils/pickedRows';
import {initialOf, initialsColor} from '../utils/profileCarousel';
import {parseServerDate} from '../utils/serverDate';

// Who owns each Live TV timer, series rule and recording (My Recordings), kept by the Moonfin
// plugin and cached per id. Kinds are 'timer', 'series' and 'item'. Without the plugin's
// recordingOwnersSupported, or once its owner endpoints go away, scheduling falls back to the
// plain Live TV calls and no owners are known.

const NOT_AVAILABLE = 'Recording owners are not available';
const SCOPE_KEY = 'liveTvRecordingsScope';
const ITEMS_PER_READ = 50;

let supported = false;
let reping = null;
let repinging = false;
// Bumped by every configure and by the endpoints going away, so an answer from before is dropped.
let session = 0;
let cache = {timer: {}, series: {}, item: {}};
let recordingItems = {};
const listeners = new Set();

const normalizeId = (id) => String(id || '').replace(/-/g, '').toLowerCase();
// Timer and series ids are the server's own, only item ids are normalized.
const keyOf = (kind, id) => (kind === 'item' ? normalizeId(id) : String(id));
const unique = (list) => list.filter((id, i) => id && list.indexOf(id) === i);
const notify = () => listeners.forEach((listener) => listener());

const parseOwners = (list) => (Array.isArray(list) ? list : [])
	.filter((owner) => owner && owner.userId)
	.map((owner) => ({userId: String(owner.userId), name: owner.name ? String(owner.name) : '', imageTag: owner.imageTag || null}));

const withTimeout = (promise, ms) => new Promise((resolve, reject) => {
	const timer = setTimeout(() => reject(new Error('timeout')), ms);
	promise.then((value) => {
		clearTimeout(timer);
		resolve(value);
	}, (err) => {
		clearTimeout(timer);
		reject(err);
	});
});

const request = async (method, path, body) => {
	const headers = {Authorization: getAuthHeader(), Accept: 'application/json'};
	if (body) headers['Content-Type'] = 'application/json';
	const response = await fetch(`${getServerUrl()}/Moonfin/LiveTv/Owners/${path}`, {method, headers, body: body ? JSON.stringify(body) : undefined});
	if (!response.ok) {
		const error = new Error('Plugin error: ' + response.status);
		error.status = response.status;
		error.body = await response.text().catch(() => '');
		throw error;
	}
	return response.json().catch(() => null);
};

const errorText = (body) => {
	try {
		const data = JSON.parse(body);
		return data && data.error ? String(data.error) : null;
	} catch {
		return null;
	}
};

// The owner endpoints answer these when the feature is switched off, the plugin is downgraded or
// removed, or (Emby) it's still starting. A 404 that names another reason is "not found" instead.
export const ownersEndpointGone = (err) => {
	const status = err && err.status;
	if (status === 405 || status === 501 || status === 503) return true;
	if (status !== 404) return false;
	const text = errorText(err.body);
	return text == null || text === NOT_AVAILABLE;
};

const clear = () => {
	session++;
	cache = {timer: {}, series: {}, item: {}};
	recordingItems = {};
};

// Off until a fresh ping says otherwise. Failures that arrive together start one ping.
const wentAway = () => {
	if (supported) {
		supported = false;
		clear();
		notify();
	}
	if (repinging || !reping) return;
	repinging = true;
	const done = () => {
		repinging = false;
	};
	Promise.resolve().then(reping).then(done, done);
};

// incompleteSetup keeps this in step with the plugin's ping and the signed in user. reping asks
// the plugin again after its owner endpoints went away.
export const configureRecordingOwners = ({supported: isSupported, reping: again = null}) => {
	supported = isSupported;
	reping = again;
	clear();
	notify();
};

export const ownersSupported = () => supported;

export const onRecordingOwners = (listener) => {
	listeners.add(listener);
	return () => listeners.delete(listener);
};

// The cached owners, empty when they aren't known (yet).
export const ownersOf = (kind, id) => (supported && id ? cache[kind][keyOf(kind, id)] || [] : []);

const isMe = (owner) => !!getUserId() && normalizeId(owner.userId) === normalizeId(getUserId());

export const othersOf = (kind, id) => ownersOf(kind, id).filter((owner) => !isMe(owner));

// Whether the signed in user is one of the owners, or null while the owners aren't known.
export const isMine = (kind, id) => {
	const owners = supported && id ? cache[kind][keyOf(kind, id)] : null;
	return owners && getUserId() ? owners.some(isMe) : null;
};

// Whether the plugin says the item is a Live TV recording, or null when it hasn't said.
export const isRecordingItem = (id) => recordingItems[normalizeId(id)] ?? null;

// An item opened from another signed-in server has owners only there, so owners stay off for it.
export const ownersCoverServer = (serverUrl) => !serverUrl || isSameServer(serverUrl, getServerUrl());

// Reads the owners of these ids into the cache. A failure leaves the cache as it was.
export const lookupOwners = async ({timerIds = [], seriesTimerIds = [], itemIds = []} = {}) => {
	if (!supported) return;
	const timers = unique(timerIds.map((id) => (id ? String(id) : '')));
	const series = unique(seriesTimerIds.map((id) => (id ? String(id) : '')));
	const items = unique(itemIds.map(normalizeId));
	if (!timers.length && !series.length && !items.length) return;
	const asked = session;
	let data;
	try {
		data = await request('POST', 'Lookup', {timerIds: timers, seriesTimerIds: series, itemIds: items});
	} catch (err) {
		if (asked === session && ownersEndpointGone(err)) wentAway();
		return;
	}
	if (asked !== session || !data || typeof data !== 'object') return;
	const fill = (kind, ids, answer) => {
		ids.forEach((id) => {
			cache[kind][keyOf(kind, id)] = [];
		});
		if (answer && typeof answer === 'object') {
			Object.keys(answer).forEach((id) => {
				cache[kind][keyOf(kind, id)] = parseOwners(answer[id]);
			});
		}
	};
	fill('timer', timers, data.timers);
	fill('series', series, data.seriesTimers);
	fill('item', items, data.items);
	// Older plugins leave this out, so the asked items stay unknown.
	if (Array.isArray(data.recordingItemIds)) {
		const recordings = data.recordingItemIds.map(normalizeId);
		items.forEach((id) => {
			recordingItems[id] = recordings.indexOf(id) >= 0;
		});
	}
	notify();
};

// The owners other than the signed in user, read fresh first. A failed or slow read keeps the cache.
export const freshOtherOwners = async (kind, id) => {
	if (!supported || !id) return [];
	await withTimeout(lookupOwners({
		timerIds: kind === 'timer' ? [id] : [],
		seriesTimerIds: kind === 'series' ? [id] : [],
		itemIds: kind === 'item' ? [id] : []
	}), 5000).catch(() => {});
	return othersOf(kind, id);
};

// The ids the signed in user owns, normalized, or null when they couldn't be read. Timer and rule
// ids can be stale, so they're only ever matched against the server's own lists.
export const readMine = async () => {
	if (!supported) return null;
	const asked = session;
	let data;
	try {
		data = await withTimeout(request('GET', 'Mine'), 8000);
	} catch {
		return null;
	}
	if (asked !== session) return null;
	const ids = (list) => (Array.isArray(list) ? list : []).filter((id) => id != null).map(normalizeId);
	const body = data && typeof data === 'object' ? data : {};
	return {timerIds: ids(body.timerIds), seriesTimerIds: ids(body.seriesTimerIds), itemIds: ids(body.itemIds)};
};

// Adds the signed in user to the owners of an existing timer, series rule or recording. Throws
// when the plugin doesn't keep owners or refuses, since there's no plain call to fall back to.
export const claimRecording = async (kind, id) => {
	if (!supported) throw new Error(NOT_AVAILABLE);
	let data;
	try {
		data = await request('POST', 'Claim', {kind, id: kind === 'item' ? normalizeId(id) : id});
	} catch (err) {
		if (ownersEndpointGone(err)) wentAway();
		throw err;
	}
	cache[kind][keyOf(kind, id)] = parseOwners(data && data.owners);
	notify();
};

// Schedules through the plugin's owner endpoint, so it knows who asked, else with the plain call.
// A "not found" 404 also falls back. Any other refusal reaches the caller, as the plain call's would.
const scheduleWithOwner = async (path, kind, body, plain) => {
	if (!supported) return plain();
	try {
		const data = await request('POST', path, body);
		if (data && data.id) cache[kind][keyOf(kind, data.id)] = parseOwners(data.owners);
		return data;
	} catch (err) {
		if (ownersEndpointGone(err)) wentAway();
		else if (err.status !== 404) throw err;
	}
	return plain();
};

export const recordProgram = (liveTvApi, programId) =>
	scheduleWithOwner('Record', 'timer', {programId}, () => liveTvApi.createLiveTvTimer(programId));

export const recordSeries = (liveTvApi, programId, flags) =>
	scheduleWithOwner('RecordSeries', 'series', {programId, settings: flags}, () => liveTvApi.createLiveTvSeriesTimer(programId, flags));

// "Alex", "Alex and Sam", or a count from three, put into the matching one of three wordings.
const named = (others, one, two, many) => {
	if (!others.length) return '';
	if (others.length === 1) return one.replace('{name}', others[0].name);
	if (others.length === 2) return two.replace('{first}', others[0].name).replace('{second}', others[1].name);
	return many.replace('{count}', others.length);
};

export const ownerLineText = (others) => named(others,
	$L('{name} is recording this'),
	$L('{first} and {second} are recording this'),
	$L('{count} other users are recording this'));

export const sharedCancelText = (others) => named(others,
	$L('{name} also has this in My Recordings. Canceling stops it for everyone.'),
	$L('{first} and {second} also have this in My Recordings. Canceling stops it for everyone.'),
	$L('{count} other users also have this in My Recordings. Canceling stops it for everyone.'));

export const sharedDeleteText = (others) => named(others,
	$L('{name} also has this in My Recordings. Deleting removes it for everyone.'),
	$L('{first} and {second} also have this in My Recordings. Deleting removes it for everyone.'),
	$L('{count} other users also have this in My Recordings. Deleting removes it for everyone.'));

const merge = (a, b) => a.concat(b.filter((owner) => !a.some((o) => o.userId === owner.userId)));

// What a guide program's popup shows of its owners: the other users recording it, and whether the
// user can join the one-off timer or the series rule. A series episode is joined through its series.
export const programOwners = (program) => {
	const timerId = program.TimerId;
	const seriesId = program.SeriesTimerId;
	return {
		others: merge(othersOf('timer', timerId), othersOf('series', seriesId)),
		joinProgram: !seriesId && isMine('timer', timerId) === false,
		joinSeries: isMine('series', seriesId) === false
	};
};

// Whether Details offers Add to My Recordings: owners are known, the user isn't one, and the item is
// a recording. A finished recording comes back as an Episode or Movie, so the plugin's word counts.
export const canClaimItem = (item, serverUrl) => supported && !!item && !item.IsFolder && ownersCoverServer(serverUrl) &&
	isMine('item', item.Id) === false &&
	(item.Type === 'Recording' || isRecordingItem(item.Id) === true || ownersOf('item', item.Id).length > 0);

// A card's owner badge: at most two pictures, the user's own first and ringed when `me` is set,
// then a +N chip. `size` is the picture's diameter and `step` how far each next one sits.
export const ownerBadge = (owners, {me = false, size = 60, step = 42} = {}) => {
	const ordered = me ? owners.filter(isMe).concat(owners.filter((owner) => !isMe(owner))) : owners;
	const shown = ordered.slice(0, 2);
	const extra = owners.length - shown.length;
	const server = getServerUrl();
	// Emby leaves the picture tag out, so its pictures are asked for regardless.
	const tagless = getServerType() === 'emby';
	const badge = shown.map((owner, i) => ({
		k: owner.userId,
		x: i * step,
		url: owner.imageTag || tagless ? getUserImageUrl(server, owner.userId, owner.imageTag) : '',
		initial: initialOf(owner.name) || '?',
		color: initialsColor(owner.userId),
		ring: me && isMe(owner)
	}));
	if (extra > 0) badge.push({k: 'more', x: shown.length * step, plus: `+${extra}`});
	const width = badge.length ? size + step * (badge.length - 1) : 0;
	return {badge, width};
};

// The Mine view of the Recordings page: the user's own recordings split into rows the way the
// server splits its own, and only the timers and series rules they own.
export const mineView = (mine, items, timers, seriesTimers) => {
	const flag = (it, key) => it[key] === true;
	const genre = (it, names) => (it.Genres || []).some((g) => names.indexOf(String(g)) >= 0);
	const owned = (ids, id) => ids.indexOf(normalizeId(id)) >= 0;
	return {
		rows: {
			recent: items,
			series: items.filter((it) => flag(it, 'IsSeries') || it.Type === 'Episode'),
			movies: items.filter((it) => flag(it, 'IsMovie') || it.Type === 'Movie'),
			sports: items.filter((it) => flag(it, 'IsSports') || genre(it, ['Sports'])),
			kids: items.filter((it) => flag(it, 'IsKids') || genre(it, ['Kids', 'Children', 'Family']))
		},
		timers: timers.filter((t) => owned(mine.timerIds, t.Id)),
		seriesTimers: seriesTimers.filter((s) => owned(mine.seriesTimerIds, s.Id))
	};
};

// The first visit opens on Mine only when the user owns a recording, or a timer or rule the server
// still has.
export const ownsAnything = (mine, timers, seriesTimers) => {
	const view = mineView(mine, [], timers, seriesTimers);
	return mine.itemIds.length > 0 || view.timers.length > 0 || view.seriesTimers.length > 0;
};

// Every recording of these ids the server still has, newest first.
export const readOwnItems = async (itemIds) => {
	const reads = [];
	for (let i = 0; i < itemIds.length; i += ITEMS_PER_READ) {
		reads.push(api.getItems({
			Ids: itemIds.slice(i, i + ITEMS_PER_READ).join(','),
			Fields: 'ImageTags,Overview,Genres,DateCreated',
			SortBy: 'DateCreated',
			SortOrder: 'Descending'
		}));
	}
	let pages;
	try {
		pages = await Promise.all(reads);
	} catch {
		return [];
	}
	const created = (it) => {
		const date = parseServerDate(it.DateCreated);
		return date ? date.getTime() : 0;
	};
	return pages.reduce((all, page) => all.concat((page && page.Items) || []), []).sort((a, b) => created(b) - created(a));
};

// Mine or Everyone on the Recordings page, per server and user and never synced: '' until chosen.
const scopeKey = () => `${serverKey(getServerUrl()).replace(/^https?:\/\//, '')}_${getUserId()}`;

export const loadRecordingsScope = () => getFromStorage(SCOPE_KEY).then(
	(stored) => (stored && typeof stored === 'object' && stored[scopeKey()]) || '',
	() => ''
);

export const saveRecordingsScope = (scope) => getFromStorage(SCOPE_KEY)
	.then((stored) => saveToStorage(SCOPE_KEY, {...(stored && typeof stored === 'object' ? stored : {}), [scopeKey()]: scope}))
	.catch(() => {});
