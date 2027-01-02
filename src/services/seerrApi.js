import {isLegacyWebOS, isLegacyTizen} from '../platform';
import {abortError, fetchWithTimeout} from '../utils/fetchTimeout';
import {withTimeout} from '../utils/withTimeout';
import {mediaServerQueue} from '../utils/requestQueue';
import {normalizeWatchlistBody} from './seerrApi.watchlistShape';
import {sharePending} from '../utils/sharePending';
import {plexServerOf} from '../utils/plexUrls';
import {isSiloLogin, moonbaseEndpoint} from './moonbaseEndpoint';
import {createApiForServer, getUserId} from './jellyfinApi';
import {createSiloSeerr} from './siloSeerr';
import {loadSiloSessions} from './siloSession';

let jellyfinServerUrl = null;
let jellyfinAccessToken = null;

// TVs before webOS 5, and Tizen 3 and older, may not trust the Let's Encrypt root behind some
// image.tmdb.org servers, so they start on HTTP and switch once a picture loads over HTTPS.
let tmdbProto = isLegacyWebOS() || isLegacyTizen() ? 'http' : 'https';
let tmdbHttpsTried = false;

const tmdbUrl = (url) => {
	if (tmdbProto === 'http' && !tmdbHttpsTried && typeof window !== 'undefined' && window.Image) {
		tmdbHttpsTried = true;
		const probe = new window.Image();
		probe.onload = () => {
			tmdbProto = 'https';
		};
		probe.src = url.replace(/^http:/, 'https:');
	}
	return url;
};

export const setMoonfinConfig = (serverUrl, token) => {
	jellyfinServerUrl = serverUrl?.replace(/\/+$/, '');
	jellyfinAccessToken = token;
};

// On a Silo server the request screens run on Silo's own requests, answered in Seerr's shapes. One per server, since it
// keeps the ids it handed out.
let siloSeerr = null;
const siloSeerrNow = () => {
	if (!isSiloLogin(jellyfinServerUrl, jellyfinAccessToken)) return null;
	// Rebuilt per user too, since it keeps whether the account is Silo's admin, which picks the issue routes. Not per
	// token, because a token refresh would drop the ids an open screen holds.
	if (siloSeerr?.server !== jellyfinServerUrl || siloSeerr.user !== getUserId()) {
		// Silo's request routes name the acting profile, read at call time since it can switch.
		const silo = () => createApiForServer(jellyfinServerUrl, jellyfinAccessToken, getUserId(), 'silo');
		siloSeerr = {server: jellyfinServerUrl, user: getUserId(), ...createSiloSeerr({call: (path, options) => silo().siloCall(path, options), library: silo, baseUrl: jellyfinServerUrl})};
	}
	return siloSeerr;
};

// The same, once the stored Silo logins are read. Seerr starts up from its own stored config, often before those
// are, and a Silo login it can't recognize yet would be sent to a Moonbase that isn't there.
const siloSeerrReady = async () => {
	await loadSiloSessions();
	return siloSeerrNow();
};

const responseHeaders = (response) => {
	const h = {};
	// Older browsers have no Headers.entries(), so they're copied by hand.
	response.headers.forEach(function (value, key) { h[key] = value; });
	return h;
};

export const sendRequest = async ({url, method = 'GET', headers = {}, body, timeout = 15000, fetch: send}) => {
	let response = null;
	try {
		let startedAt = 0;
		response = await mediaServerQueue.run(() => {
			startedAt = Date.now();
			return (send || fetchWithTimeout)(url, {
				method,
				headers,
				body: body || undefined
			}, timeout);
		});

		// fetchWithTimeout stops waiting once the headers arrive. Keep a single deadline from when
		// this request left the queue through reading the body, so a stalled body can't hang it.
		const left = Math.max(0, timeout - (Date.now() - startedAt));
		let responseBody;
		try {
			responseBody = await withTimeout(response.text(), left, abortError);
		} catch (error) {
			// A 2xx write already happened even if its response body never arrives; don't report it
			// as failed and make the caller retry or leave its keys unsynced.
			if (String(method).toUpperCase() !== 'GET' && response.status >= 200 && response.status < 300) {
				return {
					success: true,
					status: response.status,
					headers: responseHeaders(response),
					body: ''
				};
			}
			throw error;
		}

		return {
			success: true,
			status: response.status,
			headers: responseHeaders(response),
			body: responseBody
		};
	} catch (error) {
		return {
			success: false,
			error: error.name === 'AbortError' ? 'Request timed out' : (error.message || 'Request failed')
		};
	}
};

// Plex can't run plugins, so a plugin route on a Plex server goes to Moonbase for Plex beside it, and a server
// without one answers as one without the plugin. The companion's address is sent as it is, since it can sit under
// the Plex server's own address behind a proxy.
const fetchRequest = async (params) => {
	const plex = plexServerOf(params.url);
	if (!plex) return sendRequest(params);
	const endpoint = await moonbaseEndpoint(plex.base, plex.token, 'plex');
	if (!endpoint) return {success: true, status: 404, headers: {}, body: ''};
	return sendRequest({...params, url: `${endpoint.base}${params.url.slice(plex.base.length)}`, headers: {...params.headers, ...endpoint.headers}, fetch: endpoint.fetch});
};

// A request to one of Moonbase's own routes, signed the way this server wants. A server without Moonbase answers as one
// without the plugin.
const moonbaseFetch = async (sUrl, sToken, path, params) => {
	const endpoint = await moonbaseEndpoint(sUrl, sToken);
	if (!endpoint) return {success: true, status: 404, headers: {}, body: ''};
	return sendRequest({...params, url: `${endpoint.base}${path}`, headers: {...params.headers, ...endpoint.headers}, fetch: endpoint.fetch});
};

// What a server said went wrong, capped. The message ends up in the diagnostic
// report, and a raw body from a proxy in front of the server is an error page
// that can carry paths or tokens.
const errorDetail = (body) => {
	const detail = String(body?.message || body?.error || body?.code || '').trim();
	if (!detail) return null;
	return detail.length > 200 ? `${detail.slice(0, 200)}...` : detail;
};

const moonfinRequest = async (endpoint, options = {}) => {
	if (!jellyfinServerUrl || !jellyfinAccessToken) {
		throw new Error('Moonfin not configured');
	}
	const silo = await siloSeerrReady();
	if (silo) return silo.request(endpoint, options);

	const path = endpoint.replace(/^\//, '');
	const url = `${jellyfinServerUrl}/Moonfin/Seerr/Api/${path}`;
	const headers = {
		'Content-Type': 'application/json',
		'Accept': 'application/json',
		'Authorization': `MediaBrowser Token="${jellyfinAccessToken}"`
	};

	const bodyStr = options.body ? JSON.stringify(options.body) : undefined;

	const result = await fetchRequest({
		url,
		method: options.method || 'GET',
		headers,
		body: bodyStr,
		timeout: 30000
	});

	if (!result.success) {
		throw new Error(result.error || 'Moonfin proxy request failed');
	}

	if (result.status >= 400) {
		let errorMessage = `Moonfin proxy error: ${result.status}`;
		let errorCode = null;
		if (result.body) {
			try {
				const errorBody = JSON.parse(result.body);
				let payload = errorBody;
				if (errorBody.FileContents) {
					try {
						payload = JSON.parse(decodeURIComponent(escape(atob(errorBody.FileContents))));
					} catch (e2) { void e2; payload = null; }
				}
				if (payload) {
					errorMessage = errorDetail(payload) || errorMessage;
					// Surface the plugin's structured reason (UPSTREAM_REDIRECT / UPSTREAM_HTML /
					// SESSION_EXPIRED) so the UI can explain why instead of showing an empty row.
					errorCode = payload.code || null;
				}
			} catch (e) { void e; }
		}
		const error = new Error(errorMessage);
		error.status = result.status;
		if (errorCode) error.code = errorCode;
		throw error;
	}

	if (!result.body) return null;

	try {
		const parsed = JSON.parse(result.body);

		if (parsed.FileContents !== undefined) {
			try {
				const decoded = decodeURIComponent(escape(atob(parsed.FileContents)));
				if (!decoded) return null;
				const unwrapped = JSON.parse(decoded);
				return unwrapped;
			} catch (decodeErr) {
				return null;
			}
		}

		return parsed;
	} catch (e) {
		return result.body;
	}
};

const moonfinAuthRequest = async (url, method, headers, body, timeout = 15000) => {
	const result = await fetchRequest({url, method, headers, body, timeout});

	if (!result.success) throw new Error(result.error || 'Network error');
	if (result.status >= 400) {
		let errorMessage = `Moonfin request failed: ${result.status}`;
		let errorCode = null;
		if (result.body) {
			try {
				const parsed = JSON.parse(result.body);
				errorMessage = errorDetail(parsed) || errorMessage;
				errorCode = parsed?.errorCode || null;
			} catch (e) { void e; }
		}
		const error = new Error(errorMessage);
		error.status = result.status;
		if (errorCode) error.code = errorCode;
		throw error;
	}

	if (!result.body) return null;
	try { return JSON.parse(result.body); } catch (e) { return result.body; }
};

export const getMoonfinStatus = async () => {
	if (!jellyfinServerUrl || !jellyfinAccessToken) {
		throw new Error('Moonfin not configured');
	}
	const silo = await siloSeerrReady();
	if (silo) return silo.status();

	const url = `${jellyfinServerUrl}/Moonfin/Seerr/Status`;
	const result = await fetchRequest({
		url,
		method: 'GET',
		headers: {
			'Accept': 'application/json',
			'Authorization': `MediaBrowser Token="${jellyfinAccessToken}"`
		},
		timeout: 15000
	});

	if (!result.success) throw new Error(result.error || 'Network error');
	if (result.status >= 400) {
		const error = new Error(`Moonfin status check failed: ${result.status}`);
		error.status = result.status;
		throw error;
	}

	try {
		return JSON.parse(result.body);
	} catch (e) {
		throw new Error('Invalid response from Moonfin');
	}
};

// A Plex account signs in with its plex.tv token (authToken), through Moonbase for Plex.
export const moonfinLogin = async (username, password, authType = 'jellyfin', authToken = null) => {
	if (!jellyfinServerUrl || !jellyfinAccessToken) {
		throw new Error('Moonfin not configured');
	}

	// Signing in to Seerr has no meaning on Silo: the Silo session is the requests session.
	const silo = await siloSeerrReady();
	if (silo) {
		const status = await silo.status();
		return {success: status.authenticated, ...status};
	}
	const normalizedAuthType = authType === 'local' || authType === 'plex' ? authType : 'jellyfin';

	return moonfinAuthRequest(
`${jellyfinServerUrl}/Moonfin/Seerr/Login`,
'POST',
{
	'Content-Type': 'application/json',
	'Accept': 'application/json',
	'Authorization': `MediaBrowser Token="${jellyfinAccessToken}"`
},
JSON.stringify(normalizedAuthType === 'plex' ? {authType: 'plex', authToken} : {username, password, authType: normalizedAuthType}),
30000
	);
};

export const moonfinLogout = async () => {
	if (!jellyfinServerUrl || !jellyfinAccessToken) {
		throw new Error('Moonfin not configured');
	}

	if (await siloSeerrReady()) return null;
	return moonfinAuthRequest(
`${jellyfinServerUrl}/Moonfin/Seerr/Logout`,
'DELETE',
{'Authorization': `MediaBrowser Token="${jellyfinAccessToken}"`},
undefined,
15000
	);
};

const normalizeKeys = (obj) => {
	if (!obj || typeof obj !== 'object') return obj;
	const result = {};
	for (const key of Object.keys(obj)) {
		const normalized = key.charAt(0).toLowerCase() + key.slice(1);
		result[normalized] = obj[key];
	}
	return result;
};

const pingOnce = async (sUrl, sToken, profile) => {
	if (!sUrl || !sToken) {
		throw new Error('Server URL and token required');
	}

	const result = await moonbaseFetch(sUrl, sToken, `/Moonfin/Ping?profile=${encodeURIComponent(profile)}`, {
		method: 'GET',
		headers: {
			'Accept': 'application/json',
			'Authorization': `MediaBrowser Token="${sToken}"`
		},
		timeout: 15000
	});

	if (!result.success) throw new Error(result.error || 'Network error');
	if (result.status >= 400) {
		const error = new Error(`Moonfin ping failed: ${result.status}`);
		error.status = result.status;
		throw error;
	}

	try {
		return normalizeKeys(JSON.parse(result.body));
	} catch (e) {
		throw new Error('Invalid response from Moonfin Ping');
	}
};

// More than one caller pings at launch, so a ping still on its way is shared.
const sharedPing = sharePending((sUrl, sToken, profile) => `${sUrl}|${sToken}|${profile}`, pingOnce);

// Brings the admin's defaults for that profile along.
export const moonfinPing = (serverUrl, token, profile = 'tv') => sharedPing(serverUrl || jellyfinServerUrl, token || jellyfinAccessToken, profile);

// The messages the admin wrote for this viewer, as the plugin sends them.
export const getMoonfinMessages = async (serverUrl, token) => {
	const sUrl = serverUrl || jellyfinServerUrl;
	const sToken = token || jellyfinAccessToken;
	if (!sUrl || !sToken) {
		throw new Error('Server URL and token required');
	}

	const result = await moonbaseFetch(sUrl, sToken, `/Moonfin/Messages`, {
		method: 'GET',
		headers: {
			'Accept': 'application/json',
			'Authorization': `MediaBrowser Token="${sToken}"`
		},
		timeout: 15000
	});

	if (!result.success) throw new Error(result.error || 'Network error');
	if (result.status >= 400) {
		const error = new Error(`Moonfin messages failed: ${result.status}`);
		error.status = result.status;
		throw error;
	}

	try {
		return JSON.parse(result.body);
	} catch (e) {
		throw new Error('Invalid response from Moonfin Messages');
	}
};

// Radarr or Sonarr's own queue for one title, read through Moonbase. Only a 200 says
// anything about the title. Every other answer means the plugin can't see the arr
// (no admin Seerr session, no arr set up, the arr down), so it comes back as null
// rather than as an empty queue. Silo's requests have no arr behind them.
export const getArrQueue = async (service, id) => {
	if (!jellyfinServerUrl || !jellyfinAccessToken || !id) return null;
	if (await siloSeerrReady()) return null;
	const isMovie = service === 'radarr';
	const path = `/Moonfin/Seerr/${isMovie ? 'Radarr' : 'Sonarr'}/Queue?${isMovie ? 'tmdbId' : 'tvdbId'}=${encodeURIComponent(id)}`;
	const result = await moonbaseFetch(jellyfinServerUrl, jellyfinAccessToken, path, {
		method: 'GET',
		headers: {'Accept': 'application/json'},
		timeout: 15000
	});
	if (!result.success || result.status !== 200 || !result.body) return null;
	try {
		const parsed = JSON.parse(result.body);
		return parsed && typeof parsed === 'object' && Array.isArray(parsed.items) ? parsed : null;
	} catch (e) {
		return null;
	}
};

// Takes a stuck download out of the arr's queue and blocklists the release, so the
// arr searches for another one. Admin only. A 404 means it already left the queue,
// which is what was wanted, so it counts as done.
export const removeArrQueueItem = async (service, queueId) => {
	if (!jellyfinServerUrl || !jellyfinAccessToken) {
		throw new Error('Moonfin not configured');
	}
	const path = `/Moonfin/Seerr/${service === 'radarr' ? 'Radarr' : 'Sonarr'}/Queue/${encodeURIComponent(queueId)}`;
	const result = await moonbaseFetch(jellyfinServerUrl, jellyfinAccessToken, path, {
		method: 'DELETE',
		headers: {'Accept': 'application/json'},
		timeout: 30000
	});
	if (!result.success) throw new Error(result.error || 'Network error');
	if (result.status === 404 || (result.status >= 200 && result.status < 300)) return true;
	let message = `Moonfin queue removal failed: ${result.status}`;
	try {
		message = errorDetail(JSON.parse(result.body)) || message;
	} catch (e) { void e; }
	const error = new Error(message);
	error.status = result.status;
	throw error;
};

export const getMoonfinConfig = async (serverUrl, token) => {
	const sUrl = serverUrl || jellyfinServerUrl;
	const sToken = token || jellyfinAccessToken;
	if (!sUrl || !sToken) {
		throw new Error('Server URL and token required');
	}

	// Silo's requests are its own, named as such.
	await loadSiloSessions();
	if (isSiloLogin(sUrl, sToken)) return {variant: 'seerr', displayName: 'Requests'};
	const url = `${sUrl}/Moonfin/Seerr/Config`;
	const result = await fetchRequest({
		url,
		method: 'GET',
		headers: {
			'Accept': 'application/json',
			'Authorization': `MediaBrowser Token="${sToken}"`
		},
		timeout: 15000
	});

	if (!result.success) throw new Error(result.error || 'Network error');
	if (result.status >= 400) {
		const error = new Error(`Moonfin config failed: ${result.status}`);
		error.status = result.status;
		throw error;
	}

	try {
		return normalizeKeys(JSON.parse(result.body));
	} catch (e) {
		throw new Error('Invalid response from Moonfin Config');
	}
};

export const getMoonfinSettings = async (serverUrl, token) => {
	const sUrl = serverUrl || jellyfinServerUrl;
	const sToken = token || jellyfinAccessToken;
	if (!sUrl || !sToken) {
		throw new Error('Server URL and token required');
	}

	const result = await moonbaseFetch(sUrl, sToken, `/Moonfin/Settings`, {
		method: 'GET',
		headers: {
			'Accept': 'application/json',
			'Authorization': `MediaBrowser Token="${sToken}"`
		},
		timeout: 15000
	});

	if (!result.success) throw new Error(result.error || 'Network error');
	if (result.status === 404) return null;
	if (result.status >= 400) {
		const error = new Error(`Moonfin settings fetch failed: ${result.status}`);
		error.status = result.status;
		throw error;
	}

	try {
		return JSON.parse(result.body);
	} catch (e) {
		throw new Error('Invalid response from Moonfin Settings');
	}
};

// One flattened profile: the device override merged over global and the
// admin defaults, which is what Load and Reset apply locally.
export const getMoonfinResolvedProfile = async (profileName, serverUrl, token) => {
	const sUrl = serverUrl || jellyfinServerUrl;
	const sToken = token || jellyfinAccessToken;
	if (!sUrl || !sToken) {
		throw new Error('Server URL and token required');
	}

	const result = await moonbaseFetch(sUrl, sToken, `/Moonfin/Settings/Resolved/${profileName}`, {
		method: 'GET',
		headers: {
			'Accept': 'application/json',
			'Authorization': `MediaBrowser Token="${sToken}"`
		},
		timeout: 15000
	});

	if (!result.success) throw new Error(result.error || 'Network error');
	if (result.status === 404) return null;
	if (result.status >= 400) {
		const error = new Error(`Moonfin resolved profile fetch failed: ${result.status}`);
		error.status = result.status;
		throw error;
	}

	try {
		return JSON.parse(result.body);
	} catch (e) {
		throw new Error('Invalid response from Moonfin Settings');
	}
};

// Resetting the global profile clears the whole stored settings file, while a
// device profile reset just drops that one override. The server refuses a
// profile delete on global, hence the split.
export const deleteMoonfinProfile = async (profileName, serverUrl, token) => {
	const sUrl = serverUrl || jellyfinServerUrl;
	const sToken = token || jellyfinAccessToken;
	if (!sUrl || !sToken) {
		throw new Error('Server URL and token required');
	}

	const path = profileName === 'global' ? '/Moonfin/Settings' : `/Moonfin/Settings/Profile/${profileName}`;
	const result = await moonbaseFetch(sUrl, sToken, path, {
		method: 'DELETE',
		headers: {
			'Accept': 'application/json',
			'Authorization': `MediaBrowser Token="${sToken}"`
		},
		timeout: 15000
	});

	if (!result.success) throw new Error(result.error || 'Network error');
	if (result.status >= 400) {
		const error = new Error(`Moonfin profile reset failed: ${result.status}`);
		error.status = result.status;
		throw error;
	}

	return true;
};

export const saveMoonfinProfile = async (profileName, profile, serverUrl, token) => {
	const sUrl = serverUrl || jellyfinServerUrl;
	const sToken = token || jellyfinAccessToken;
	if (!sUrl || !sToken) {
		throw new Error('Server URL and token required');
	}

	const result = await moonbaseFetch(sUrl, sToken, `/Moonfin/Settings/Profile/${profileName}`, {
		method: 'POST',
		headers: {
			'Content-Type': 'application/json',
			'Accept': 'application/json',
			'Authorization': `MediaBrowser Token="${sToken}"`
		},
		body: JSON.stringify({
			profile,
			clientId: 'moonfin-tv'
		}),
		timeout: 15000
	});

	if (!result.success) throw new Error(result.error || 'Network error');
	if (result.status >= 400) {
		const error = new Error(`Moonfin profile save failed: ${result.status}`);
		error.status = result.status;
		throw error;
	}

	return true;
};

// The Seerr notification choices Moonbase keeps for this user. It filters the in-app notices by them, and phone
// pushes too. Null when the server has no Moonbase to ask.
export const getMoonfinNotificationPrefs = async (serverUrl, token) => {
	const result = await moonbaseFetch(serverUrl, token, '/Moonfin/Notifications/Prefs', {
		method: 'GET',
		headers: {'Accept': 'application/json'},
		timeout: 15000
	});
	if (!result.success) throw new Error(result.error || 'Network error');
	if (result.status === 404) return null;
	if (result.status >= 400) {
		const error = new Error(`Moonfin notification prefs fetch failed: ${result.status}`);
		error.status = result.status;
		throw error;
	}
	return JSON.parse(result.body);
};

export const saveMoonfinNotificationPrefs = async (prefs, serverUrl, token) => {
	const result = await moonbaseFetch(serverUrl, token, '/Moonfin/Notifications/Prefs', {
		method: 'POST',
		headers: {'Content-Type': 'application/json', 'Accept': 'application/json'},
		body: JSON.stringify(prefs),
		timeout: 15000
	});
	if (!result.success) throw new Error(result.error || 'Network error');
	if (result.status >= 400) {
		const error = new Error(`Moonfin notification prefs save failed: ${result.status}`);
		error.status = result.status;
		throw error;
	}
	return true;
};

// The notification history, read state and test send, on a plugin with the notification center.
const notificationCall = async (serverUrl, token, method, path, body, requireBody = false) => {
	const result = await moonbaseFetch(serverUrl, token, `/Moonfin/Notifications${path}`, {
		method,
		headers: body ? {'Content-Type': 'application/json', 'Accept': 'application/json'} : {'Accept': 'application/json'},
		body: body ? JSON.stringify(body) : undefined,
		timeout: 15000
	});
	if (!result.success) throw new Error(result.error || 'Network error');
	if (result.status >= 400) {
		const error = new Error(`Moonfin notifications ${method} ${path} failed: ${result.status}`);
		error.status = result.status;
		throw error;
	}
	if (requireBody && !result.body) {
		const error = new Error('Moonfin notifications response timed out');
		error.name = 'AbortError';
		throw error;
	}
	return result.body ? JSON.parse(result.body) : null;
};

// { items: [{id, category, title, body, route, createdUtc}], unreadCount, lastReadUtc }, newest first.
export const getMoonfinNotificationHistory = (serverUrl, token, limit = 50) => notificationCall(serverUrl, token, 'GET', `/History?limit=${limit}`);
export const markMoonfinNotificationsRead = (serverUrl, token) => notificationCall(serverUrl, token, 'POST', '/History/Read');
export const clearMoonfinNotificationHistory = (serverUrl, token) => notificationCall(serverUrl, token, 'DELETE', '/History');
// { success, pushEnabled, devicesCount, devices: [{ok, dead}] }
export const sendMoonfinTestNotification = (serverUrl, token) => notificationCall(serverUrl, token, 'POST', '/Test');

// A Kids Mode ask to this account's grown-ups: { id, kidName, status, answeredBy }, with status pending, approved or
// denied. A 404 means no grown-ups are set or the ask ended, and comes back as status ended.
const kidsAsk = (serverUrl, token, method, path, body) =>
	// An ask without its body has no ID to poll (or an ended state to trust), so keep it a failure.
	notificationCall(serverUrl, token, method, `/KidsAsk${path}`, body, true).then(
		(state) => state || {status: 'ended'},
		(err) => {
			if (err.status === 404) return {status: 'ended'};
			throw err;
		}
	);
export const openKidsAsk = (serverUrl, token, profile) => kidsAsk(serverUrl, token, 'POST', '', {profile});
export const getKidsAsk = (serverUrl, token, id) => kidsAsk(serverUrl, token, 'GET', `/${encodeURIComponent(id)}`);

export const getMoonfinMediaBar = async (serverUrl, token, profile = 'tv') => {
	const sUrl = serverUrl || jellyfinServerUrl;
	const sToken = token || jellyfinAccessToken;
	if (!sUrl || !sToken) return null;

	const result = await moonbaseFetch(sUrl, sToken, `/Moonfin/MediaBar?profile=${encodeURIComponent(profile)}`, {
		method: 'GET',
		headers: {
			'Accept': 'application/json',
			'Authorization': `MediaBrowser Token="${sToken}"`
		},
		timeout: 15000
	});

	if (!result.success || result.status >= 400) return null;
	try {
		return JSON.parse(result.body);
	} catch {
		return null;
	}
};

// The server's custom themes as raw JSON objects, or null when it couldn't say. Version 2 asks for the
// stored files, not the version 1 copies 3.1 apps get. The list comes bare or under themes or items.
export const getMoonfinThemes = async (serverUrl, token) => {
	const sUrl = serverUrl || jellyfinServerUrl;
	const sToken = token || jellyfinAccessToken;
	if (!sUrl || !sToken) return null;

	const result = await moonbaseFetch(sUrl, sToken, '/Moonfin/Themes?schemaVersion=2', {
		method: 'GET',
		headers: {
			'Accept': 'application/json',
			'Authorization': `MediaBrowser Token="${sToken}"`
		},
		timeout: 15000
	});

	if (!result.success || result.status >= 400) return null;
	try {
		const data = JSON.parse(result.body);
		const list = Array.isArray(data) ? data : Array.isArray(data?.themes) ? data.themes : Array.isArray(data?.items) ? data.items : data && typeof data === 'object' ? Object.values(data) : [];
		return list.filter((entry) => entry && typeof entry === 'object');
	} catch {
		return null;
	}
};

const request = async (endpoint, options = {}) => {
	return moonfinRequest(endpoint, options);
};

export const getUser = async () => {
	return request('/auth/me');
};

export const PERMISSIONS = {
	NONE: 0,
	ADMIN: 2,
	MANAGE_SETTINGS: 4,
	MANAGE_USERS: 8,
	MANAGE_REQUESTS: 16,
	REQUEST: 32,
	AUTO_APPROVE: 128,
	REQUEST_4K: 1024,
	REQUEST_4K_MOVIE: 2048,
	REQUEST_4K_TV: 4096,
	REQUEST_ADVANCED: 8192,
	REQUEST_VIEW: 16384,
	REQUEST_MOVIE: 262144,
	REQUEST_TV: 524288,
	MANAGE_ISSUES: 1048576,
	VIEW_ISSUES: 2097152,
	CREATE_ISSUES: 4194304,
	RECENT_VIEW: 67108864
};

const normalizePermissionValue = (userPermissions) => {
	if (userPermissions == null) return null;
	const numeric = Number(userPermissions);
	return Number.isFinite(numeric) ? numeric : null;
};

export const hasPermission = (userPermissions, permission) => {
	const normalizedPermissions = normalizePermissionValue(userPermissions);
	if (normalizedPermissions == null) return false;
	if ((normalizedPermissions & PERMISSIONS.ADMIN) !== 0) return true;
	return (normalizedPermissions & permission) !== 0;
};

export const canRequest4kMovies = (userPermissions) => {
	return hasPermission(userPermissions, PERMISSIONS.REQUEST_4K) ||
hasPermission(userPermissions, PERMISSIONS.REQUEST_4K_MOVIE);
};

export const canRequest4kTv = (userPermissions) => {
	return hasPermission(userPermissions, PERMISSIONS.REQUEST_4K) ||
hasPermission(userPermissions, PERMISSIONS.REQUEST_4K_TV);
};

export const canRequestMovies = (userPermissions) => {
	return hasPermission(userPermissions, PERMISSIONS.REQUEST) ||
hasPermission(userPermissions, PERMISSIONS.REQUEST_MOVIE);
};

export const canRequestTv = (userPermissions) => {
	return hasPermission(userPermissions, PERMISSIONS.REQUEST) ||
hasPermission(userPermissions, PERMISSIONS.REQUEST_TV);
};

export const hasAdvancedRequestPermission = (userPermissions) => {
	return hasPermission(userPermissions, PERMISSIONS.REQUEST_ADVANCED) ||
hasPermission(userPermissions, PERMISSIONS.MANAGE_REQUESTS);
};

export const canManageRequests = (userPermissions) => {
	return hasPermission(userPermissions, PERMISSIONS.MANAGE_REQUESTS);
};

export const canManageIssues = (userPermissions) => {
	return hasPermission(userPermissions, PERMISSIONS.MANAGE_ISSUES);
};

export const canViewIssues = (userPermissions) => {
	return hasPermission(userPermissions, PERMISSIONS.VIEW_ISSUES) ||
hasPermission(userPermissions, PERMISSIONS.MANAGE_ISSUES);
};

export const canCreateIssues = (userPermissions) => {
	return hasPermission(userPermissions, PERMISSIONS.CREATE_ISSUES) ||
hasPermission(userPermissions, PERMISSIONS.MANAGE_ISSUES);
};

// What Seerr tells every client about itself, including whether it has a 4K backend
// standing by for each kind of media. It needs none of the rights the server list does.
export const getPublicSettings = async () => {
	return request('/settings/public');
};

export const getRadarrServers = async () => {
	return request('/service/radarr');
};

export const getRadarrServerDetails = async (serverId) => {
	return request(`/service/radarr/${serverId}`);
};

export const getSonarrServers = async () => {
	return request('/service/sonarr');
};

export const getSonarrServerDetails = async (serverId) => {
	return request(`/service/sonarr/${serverId}`);
};

// Sonarr's matches for a series TMDB has no TVDB id for, as Seerr's own request modal lists them. A
// match without a TVDB id is no use for the request, so it's left out. Null when there's no Sonarr to
// ask: a Seerr with none set up answers 404, and Silo adds series itself. Any other failure is thrown,
// since Sonarr is there and would drop a request sent without the match.
export const lookupSonarrSeries = async (tmdbId) => {
	if (await siloSeerrReady()) return null;
	let found;
	try {
		found = await request(`/service/sonarr/lookup/${tmdbId}`);
	} catch (err) {
		if (err.status === 404) return null;
		throw err;
	}
	return (Array.isArray(found) ? found : [])
		.filter((e) => e && typeof e.tvdbId === 'number' && e.tvdbId > 0 && typeof e.title === 'string');
};

// Silo's own calendar in Radarr's (`movie`) or Sonarr's (`tv`) shape, or null when the requests aren't Silo's, whose
// calendars come from the arr servers themselves.
export const getSiloCalendar = (type, start, end) => {
	const silo = siloSeerrNow();
	return silo ? silo.calendar(type, start, end).catch(() => []) : null;
};

// A Sonarr or Radarr calendar through Moonbase, which keeps the arr's API key on the server and
// places each title in a library. It takes the server's own sign-in, not a Seerr session. items is
// null when the plugin didn't answer, with the status and body that say why.
export const getArrCalendar = async (service, {start, end, unmonitored = false}, serverUrl, token) => {
	const sUrl = serverUrl || jellyfinServerUrl;
	const sToken = token || jellyfinAccessToken;
	if (!sUrl || !sToken) return {items: null, status: 404, body: ''};
	const query = `start=${start}&end=${end}${unmonitored ? '&unmonitored=true' : ''}`;
	const result = await moonbaseFetch(sUrl, sToken, `/Moonfin/Seerr/${service}/Calendar?${query}`, {
		method: 'GET',
		headers: {'Accept': 'application/json'},
		timeout: 20000
	});
	if (!result.success) return {items: null, status: 0, body: result.error || ''};
	if (result.status >= 400) return {items: null, status: result.status, body: result.body};
	try {
		const data = JSON.parse(result.body);
		return {items: Array.isArray(data) ? data : [], status: result.status, body: ''};
	} catch (e) {
		return {items: null, status: 0, body: ''};
	}
};

// The arr connection settings are Seerr admin settings, so they need an admin Seerr session.
export const getRadarrSettings = async () => {
	return request('/settings/radarr');
};

export const getSonarrSettings = async () => {
	return request('/settings/sonarr');
};

export const trending = async (page = 1) => {
	return request(`/discover/trending?page=${page}`);
};

export const trendingMovies = async (page = 1) => {
	return request(`/discover/movies?page=${page}`);
};

export const trendingTv = async (page = 1) => {
	return request(`/discover/tv?page=${page}`);
};

export const upcomingMovies = async (page = 1) => {
	return request(`/discover/movies/upcoming?page=${page}`);
};

export const upcomingTv = async (page = 1) => {
	return request(`/discover/tv/upcoming?page=${page}`);
};

// The sliders a Seerr admin arranged for its Discover page, in their order.
export const getDiscoverSliders = async () => {
	const sliders = await request('/settings/discover');
	return Array.isArray(sliders) ? sliders : [];
};

// One page of a slider's results. Its path already carries any query the slider's type needs.
export const getDiscoverSliderPage = async (pathWithQuery, page = 1) =>
	request(`/${pathWithQuery}${pathWithQuery.indexOf('?') >= 0 ? '&' : '?'}page=${page}`);

export const getGenreSliderMovies = async () => {
	return request('/discover/genreslider/movie');
};

export const getGenreSliderTv = async () => {
	return request('/discover/genreslider/tv');
};

// One query builder for every discover browse, since the sort and filter
// parameters are the same regardless of what the browse was opened on.
export const discoverFiltered = async (mediaType, {page = 1, sortBy, genre, studio, network, keywords, language, status, voteAverageGte, voteCountGte, withRuntimeGte, withRuntimeLte, releaseDateGte, releaseDateLte} = {}) => {
	const endpoint = mediaType === 'movie' ? 'movies' : 'tv';
	const params = {
		page,
		sortBy,
		genre,
		studio,
		network,
		keywords,
		language,
		status,
		voteAverageGte,
		voteCountGte,
		withRuntimeGte,
		withRuntimeLte,
		// The two media types name their release date bounds differently.
		[mediaType === 'movie' ? 'primaryReleaseDateGte' : 'firstAirDateGte']: releaseDateGte,
		[mediaType === 'movie' ? 'primaryReleaseDateLte' : 'firstAirDateLte']: releaseDateLte
	};
	const query = Object.entries(params)
		.filter(([, value]) => value !== undefined && value !== null && value !== '')
		.map(([key, value]) => `${key}=${encodeURIComponent(value)}`)
		.join('&');
	return request(`/discover/${endpoint}?${query}`);
};

export const getLanguages = async () => {
	return request('/languages');
};

export const getMovieRecommendations = async (movieId, page = 1) => {
	return request(`/movie/${movieId}/recommendations?page=${page}`);
};

export const getTvRecommendations = async (tvId, page = 1) => {
	return request(`/tv/${tvId}/recommendations?page=${page}`);
};

export const getMovieSimilar = async (movieId, page = 1) => {
	return request(`/movie/${movieId}/similar?page=${page}`);
};

export const getTvSimilar = async (tvId, page = 1) => {
	return request(`/tv/${tvId}/similar?page=${page}`);
};

export const search = async (query, page = 1) => {
	return request(`/search?query=${encodeURIComponent(query)}&page=${page}`);
};

export const getMovie = async (tmdbId) => {
	return request(`/movie/${tmdbId}`);
};

export const getTv = async (tmdbId) => {
	return request(`/tv/${tmdbId}`);
};

export const getPerson = async (tmdbId) => {
	return request(`/person/${tmdbId}`);
};

// The person endpoint carries no credits of its own, so the work they appeared
// in and the work they were crew on comes from here.
export const getPersonCombinedCredits = async (tmdbId) => {
	return request(`/person/${tmdbId}/combined_credits`);
};

export const getRequests = async (filter = 'all', take = 20, skip = 0, sort = 'added') => {
	return request(`/request?filter=${filter}&take=${take}&skip=${skip}&sort=${sort}`);
};

export const getRequest = async (requestId) => {
	return request(`/request/${requestId}`);
};

export const getRequestCount = async () => {
	return request('/request/count');
};

export const approveRequest = async (requestId) => {
	return request(`/request/${requestId}/approve`, {method: 'POST'});
};

export const declineRequest = async (requestId) => {
	return request(`/request/${requestId}/decline`, {method: 'POST'});
};

export const retryRequest = async (requestId) => {
	return request(`/request/${requestId}/retry`, {method: 'POST'});
};

// Silo only: deletes a failed request that delivered nothing. Offered where a request has `canRemove`.
export const removeFailedRequest = async (requestId) => {
	return request(`/request/${requestId}/remove`, {method: 'POST'});
};

// The Recent Requests read, everyone's or just the one user's.
export const getRecentRequests = async (requestedBy, take = 15, skip = 0) =>
	request(`/request?skip=${skip}&take=${take}${requestedBy != null ? `&requestedBy=${requestedBy}` : ''}`);

export const getRecentlyAdded = async (take = 20, skip = 0) => {
	return request(`/media?filter=allavailable&sort=mediaAdded&take=${take}&skip=${skip}`);
};

// The watchlist response needs reshaping before anything downstream can use it.
// seerrApi.watchlistShape.js explains why.
export const getWatchlist = async (page = 1) =>
	normalizeWatchlistBody(await request(`/discover/watchlist?page=${page}`));

export const requestMovie = async (tmdbId, options = {}) => {
	const body = {
		mediaType: 'movie',
		mediaId: tmdbId,
		is4k: options.is4k || false
	};

	if (options.serverId != null) body.serverId = options.serverId;
	if (options.profileId != null) body.profileId = options.profileId;
	if (options.rootFolder != null) body.rootFolder = options.rootFolder;

	return request('/request', {
		method: 'POST',
		body
	});
};

export const requestTv = async (tmdbId, options = {}) => {
	const seasonsValue = Array.isArray(options.seasons)
		? options.seasons
		: (options.seasons || 'all');

	const body = {
		mediaType: 'tv',
		mediaId: tmdbId,
		is4k: options.is4k || false,
		seasons: seasonsValue
	};

	if (options.serverId != null) body.serverId = options.serverId;
	if (options.profileId != null) body.profileId = options.profileId;
	if (options.rootFolder != null) body.rootFolder = options.rootFolder;
	// Only set when TMDB has no TVDB id for the series and the viewer picked Sonarr's match.
	if (options.tvdbId != null) body.tvdbId = options.tvdbId;

	return request('/request', {
		method: 'POST',
		body
	});
};

export const cancelRequest = async (requestId) => {
	return request(`/request/${requestId}`, {method: 'DELETE'});
};

// Adding names the title in the body and removing names it in the path, which is how Seerr
// takes each of them.
export const addToWatchlist = async (tmdbId, mediaType) => {
	return request('/watchlist', {method: 'POST', body: {tmdbId, mediaType}});
};

export const removeFromWatchlist = async (tmdbId, mediaType) => {
	return request(`/watchlist/${tmdbId}?mediaType=${mediaType}`, {method: 'DELETE'});
};

export const getIssues = async (filter = 'open', take = 20, skip = 0) => {
	return request(`/issue?filter=${filter}&take=${take}&skip=${skip}`);
};

export const getIssueCount = async () => {
	return request('/issue/count');
};

export const getIssue = async (issueId) => {
	return request(`/issue/${issueId}`);
};

// mediaId is the seerr internal media id from details.mediaInfo.id, not the tmdb id.
export const createIssue = async ({issueType, message, mediaId, problemSeason = 0, problemEpisode = 0}) => {
	return request('/issue', {
		method: 'POST',
		body: {issueType, message, mediaId, problemSeason, problemEpisode}
	});
};

// Silo's own issue reporting. Null when the server isn't Silo, so the Seerr side decides.
export const siloIssueStatus = async () => {
	const silo = await siloSeerrReady();
	return silo ? silo.issueStatus() : null;
};

// Whether Silo's issues are on, as last read (false off Silo or before the first read).
export const siloIssuesShown = () => Boolean(siloSeerrNow()?.issuesShown());

export const reportSiloIssue = async (report) => {
	const silo = await siloSeerrReady();
	if (!silo) throw new Error('Not a Silo server');
	return silo.reportIssue(report);
};

export const commentOnIssue = async (issueId, message) => {
	return request(`/issue/${issueId}/comment`, {
		method: 'POST',
		body: {message}
	});
};

export const setIssueStatus = async (issueId, status) => {
	return request(`/issue/${issueId}/${status}`, {method: 'POST'});
};

export const deleteIssue = async (issueId) => {
	return request(`/issue/${issueId}`, {method: 'DELETE'});
};

export const getCollection = async (collectionId) => {
	return request(`/collection/${collectionId}`);
};

export const getUserQuota = async (userId) => {
	return request(`/user/${userId}/quota`);
};

export const getImageUrl = (path, size = 'w500') => {
	if (!path) return null;
	const proto = tmdbProto;
	const normalizedPath = String(path).trim();

	// A full TMDB address gets the protocol this TV can load.
	if (normalizedPath.startsWith('http://image.tmdb.org') || normalizedPath.startsWith('https://image.tmdb.org')) {
		return tmdbUrl(normalizedPath.replace(/^https?/, proto));
	}

	// Another site's picture, like the IMDb charts' own posters, is used as it is.
	if (/^https?:\/\//i.test(normalizedPath)) return normalizedPath;

	if (normalizedPath.startsWith('/t/p/')) {
		return tmdbUrl(`${proto}://image.tmdb.org${normalizedPath}`);
	}

	const filePath = normalizedPath.startsWith('/') ? normalizedPath : `/${normalizedPath}`;
	return tmdbUrl(`${proto}://image.tmdb.org/t/p/${size}${filePath}`);
};

export default {
	setMoonfinConfig,
	siloIssueStatus,
	siloIssuesShown,
	canViewIssues,
	reportSiloIssue,
	getMoonfinStatus,
	moonfinLogin,
	moonfinLogout,
	moonfinPing,
	getArrQueue,
	removeArrQueueItem,
	getMoonfinConfig,
	getMoonfinSettings,
	getMoonfinResolvedProfile,
	deleteMoonfinProfile,
	saveMoonfinProfile,
	getUser,
	PERMISSIONS,
	hasPermission,
	canRequestMovies,
	canRequestTv,
	canRequest4kMovies,
	canRequest4kTv,
	hasAdvancedRequestPermission,
	canManageRequests,
	canManageIssues,
	canCreateIssues,
	getPublicSettings,
	getRadarrServers,
	getRadarrServerDetails,
	getSonarrServers,
	getSonarrServerDetails,
	lookupSonarrSeries,
	getSiloCalendar,
	getArrCalendar,
	getRadarrSettings,
	getSonarrSettings,
	trending,
	trendingMovies,
	trendingTv,
	upcomingMovies,
	upcomingTv,
	getGenreSliderMovies,
	getGenreSliderTv,
	getDiscoverSliders,
	getDiscoverSliderPage,
	discoverFiltered,
	getLanguages,
	getMovieRecommendations,
	getTvRecommendations,
	getMovieSimilar,
	getTvSimilar,
	search,
	getMovie,
	getTv,
	getPerson,
	getPersonCombinedCredits,
	getRequests,
	getRequest,
	getRequestCount,
	approveRequest,
	declineRequest,
	retryRequest,
	removeFailedRequest,
	getRecentRequests,
	getRecentlyAdded,
	getWatchlist,
	addToWatchlist,
	removeFromWatchlist,
	requestMovie,
	requestTv,
	cancelRequest,
	getIssues,
	getIssueCount,
	getIssue,
	createIssue,
	commentOnIssue,
	setIssueStatus,
	deleteIssue,
	getCollection,
	getUserQuota,
	getImageUrl
};
