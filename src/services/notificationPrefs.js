// The notification choices, kept per server and user the way the plugin keeps them. The plugin filters
// the in-app notices by them. A change is flagged until the server has it, so one that never got there
// goes up at the next sign in rather than being replaced by the server's copy.

import {getFromStorage, saveToStorage} from './storage';
import {getMoonfinNotificationPrefs, saveMoonfinNotificationPrefs} from './seerrApi';

const STORE_KEY = 'seerrNotificationPrefs';

// The plugin's own defaults. New Media is off since it fires for anything added to the library.
export const NOTIFICATION_PREF_DEFAULTS = {
	notifyOnNewRequests: true,
	notifyOnLibraryAdded: true,
	notifyOnIssues: true,
	notifyOnNewMedia: false,
	notifyOnRecordings: true,
	newMediaScope: 'all',
	newMediaLibraryIds: []
};
const KEYS = Object.keys(NOTIFICATION_PREF_DEFAULTS);
// An older plugin replaces all four with whatever it's sent, so it gets all four every time.
const OLDER_PLUGIN_KEYS = ['notifyOnNewRequests', 'notifyOnLibraryAdded', 'notifyOnIssues', 'notifyOnNewMedia'];

// A plugin with the notification center keeps them on any server. An older Jellyfin or Emby plugin keeps
// only the four Seerr ones.
export const notificationChoicesKept = (pluginInfo, serverType) =>
	!!pluginInfo && (pluginInfo.notificationCenter === true || serverType === 'jellyfin' || serverType === 'emby');

const listeners = new Set();

export const subscribeNotificationPrefs = (fn) => {
	listeners.add(fn);
	return () => listeners.delete(fn);
};

const userKeyOf = (serverUrl, userId) => `${String(serverUrl || '').replace(/\/+$/, '').toLowerCase()}/${userId || ''}`;

const fits = (key, value) => {
	if (key === 'newMediaScope') return value === 'all' || value === 'watching';
	if (key === 'newMediaLibraryIds') return Array.isArray(value) && value.every((id) => typeof id === 'string');
	return typeof value === 'boolean';
};

const choicesOf = (entry) => {
	const out = {...NOTIFICATION_PREF_DEFAULTS};
	KEYS.forEach((key) => {
		if (fits(key, entry?.[key])) out[key] = entry[key];
	});
	return out;
};

// The choices changed here that the server hasn't taken yet.
const dirtyOf = (entry) => (Array.isArray(entry?.dirty) ? entry.dirty.filter((key) => KEYS.indexOf(key) >= 0) : []);

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

const readEntry = async (serverUrl, userId) => {
	const all = await getFromStorage(STORE_KEY).catch(() => null);
	return (all && all[userKeyOf(serverUrl, userId)]) || null;
};

const writeEntry = async (serverUrl, userId, entry) => {
	const all = (await getFromStorage(STORE_KEY).catch(() => null)) || {};
	all[userKeyOf(serverUrl, userId)] = entry;
	await saveToStorage(STORE_KEY, all);
	listeners.forEach((fn) => fn());
};

export const loadNotificationPrefs = async (serverUrl, userId) => choicesOf(await readEntry(serverUrl, userId));

// Sends the changed choices. A plugin with the notification center saves only the fields it's sent, so
// the ones this user never touched keep following the admin's defaults. A choice stays flagged when it
// changed again while the save was on its way, since that change still has to land.
const pushNotificationPrefs = async (serverUrl, token, userId, center) => {
	const entry = await readEntry(serverUrl, userId);
	const dirty = dirtyOf(entry);
	if (!dirty.length) return true;
	const choices = choicesOf(entry);
	const sent = {};
	(center ? dirty : OLDER_PLUGIN_KEYS).forEach((key) => {
		sent[key] = choices[key];
	});
	try {
		await saveMoonfinNotificationPrefs(sent, serverUrl, token);
	} catch (err) {
		console.warn('[Notifications] Choices not saved:', err?.message);
		return false;
	}
	const now = await readEntry(serverUrl, userId);
	const latest = choicesOf(now);
	const left = dirtyOf(now).filter((key) => !(key in sent) || !same(sent[key], latest[key]));
	await writeEntry(serverUrl, userId, {...latest, dirty: left});
	return true;
};

export const setNotificationPref = async (serverUrl, token, userId, key, value, center) => {
	const entry = await readEntry(serverUrl, userId);
	const dirty = dirtyOf(entry);
	if (dirty.indexOf(key) < 0) dirty.push(key);
	await writeEntry(serverUrl, userId, {...choicesOf(entry), [key]: value, dirty});
	return pushNotificationPrefs(serverUrl, token, userId, center);
};

// At sign in: changes the server never got go up, and otherwise the server's copy is taken, so a new
// install shows the choices made elsewhere instead of pushing its defaults over them.
export const syncNotificationPrefs = async (serverUrl, token, userId, center) => {
	if (!serverUrl || !token) return;
	if (dirtyOf(await readEntry(serverUrl, userId)).length) {
		await pushNotificationPrefs(serverUrl, token, userId, center);
		return;
	}
	let data;
	try {
		data = await getMoonfinNotificationPrefs(serverUrl, token);
	} catch (err) {
		console.warn('[Notifications] Choices not read:', err?.message);
		return;
	}
	if (!data || typeof data !== 'object') return;
	// A change made while the server was being asked wins over its copy.
	const latest = await readEntry(serverUrl, userId);
	if (dirtyOf(latest).length) return;
	await writeEntry(serverUrl, userId, {...choicesOf({...latest, ...data}), dirty: []});
};
