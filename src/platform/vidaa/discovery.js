import {findLocalJellyfin} from './lan.js';

// Keep the previous local DNS shortcut alongside the TV's private network.
const PORTS = [8096];
const MAX_CHARS = 16384;

// LocalAddress is an untrusted hint. Offer a readable HTTPS domain to the
// viewer without making any requests to it during discovery.
export const advertisedHttps = (value) => {
	if (typeof value !== 'string' || value.length > 128 ||
		!/^https:\/\/[a-z0-9.-]+(?::\d{1,5})?(?:\/[a-z0-9._~-]+)*\/?$/i.test(value)) return '';
	try {
		const url = new URL(value);
		const parts = url.hostname.split('.');
		if (url.protocol !== 'https:' || !url.origin || url.port === '0' || parts.length < 2 ||
			!parts.every((label) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label)) ||
			!/[a-z]/i.test(parts[parts.length - 1]) || /(?:^|\.)localhost$/i.test(url.hostname) ||
			/\/\.{1,2}(?:\/|$)/.test(value) || /\/web(?:\/index\.html)?\/?$/i.test(url.pathname)) return '';
		return url.origin + url.pathname.replace(/\/$/, '');
	} catch (_) { return ''; }
};

const publicInfo = async (probe, signal, address = 'http://jellyfin.local:' + probe.port) => {
	const url = address + '/System/Info/Public';
	const options = {
		mode: 'cors', credentials: 'omit', cache: 'no-store',
		redirect: 'error', referrerPolicy: 'no-referrer'
	};
	if (signal) options.signal = signal;
	if (typeof window.fetch !== 'function') return {result: 'unsupported'};
	const response = await window.fetch(url, options);
	probe.status = response.status;
	if (response.redirected || (response.url && response.url !== url)) return {result: 'redirect'};
	if (response.status !== 200) return {result: 'http'};
	if (response.headers && Number(response.headers.get('Content-Length')) > MAX_CHARS) return {result: 'large'};
	probe.reading = true;
	const body = await response.text();
	if (body.length > MAX_CHARS) return {result: 'large'};
	let info;
	try {
		info = JSON.parse(body);
	} catch (e) {
		return {result: 'json'};
	}
	if (info?.ProductName !== 'Jellyfin Server') return {result: 'product'};
	if (typeof info.Id !== 'string' || !/^[a-z0-9._-]{1,128}$/i.test(info.Id)) return {result: 'identity'};
	const name = typeof info.ServerName === 'string'
		? info.ServerName.replace(/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g, '').trim().slice(0, 100)
		: '';
	return {
		result: 'found', info,
		server: {
			id: info.Id, name: name || 'Jellyfin', address, serverType: 'jellyfin',
			version: typeof info.Version === 'string' ? info.Version : ''
		}
	};
};

// Keep the active API client and its session out of the selected address
// check. A timeout or changed identity must not silently switch to HTTP.
export const checkDiscoveredAddress = async (address) => {
	let controller, timer;
	try {
		if (window.AbortController) controller = new window.AbortController();
		const timeout = new Promise((resolve) => { timer = setTimeout(() => resolve(null), 5000); });
		const reply = await Promise.race([publicInfo({}, controller?.signal, address), timeout]);
		return reply?.info || null;
	} catch (_) {
		return null;
	} finally {
		clearTimeout(timer);
		try { controller?.abort(); } catch (_) {}
	}
};

const discoverByName = ({onFound, onDone, onReport, extended = false}) => {
	const ids = new Set();
	const deadline = extended ? 5000 : 2000;
	const started = Date.now();
	const probes = PORTS.map((port) => ({port, result: 'waiting'}));
	let active = true;
	let controller;
	try {
		if (window.AbortController) controller = new window.AbortController();
	} catch (e) {
		// The deadline also works without an abortable fetch.
	}

	const report = () => {
		if (!onReport) return;
		const rows = probes.map(({port, status, result, ms}) => ({port, status, result, ms}));
		onReport({deadline, rows});
	};
	const record = (probe, result) => {
		probe.result = result;
		probe.ms = Math.max(0, Date.now() - started);
	};
	const finish = (notify) => {
		if (!active) return;
		active = false;
		clearTimeout(timer);
		try {
			controller?.abort();
		} catch (e) {
			// Late answers are ignored even if the runtime cannot abort a request.
		}
		if (!notify) return;
		for (const probe of probes) {
			if (probe.result === 'waiting') record(probe, probe.reading ? 'bodyTimeout' : 'timeout');
		}
		try {
			report();
		} finally {
			onDone?.();
		}
	};

	// End the UI wait independently of DNS, headers, body reads and abort events.
	const timer = setTimeout(() => finish(true), deadline);
	const check = async (probe) => {
		let reply;
		try {
			reply = await publicInfo(probe, controller?.signal);
		} catch (e) {
			reply = {result: probe.reading ? 'readError' : 'network'};
		}
		if (!active) return;
		const {server} = reply;
		if (!server) record(probe, reply.result);
		else if (ids.has(server.id)) record(probe, 'duplicate');
		else {
			ids.add(server.id);
			record(probe, onFound(server, reply.info.LocalAddress) === false ? 'saved' : 'found');
		}
		report();
	};
	report();
	Promise.all(probes.map(check)).then(() => finish(true), () => finish(true));
	return () => finish(false);
};

export const discoverVidaaServers = ({onFound, onDone, onReport, extended = false, searchLan = true}) => {
	const ids = new Set();
	let dns;
	let lan = {state: searchLan ? 'locating' : 'saved', checked: 0, matches: 0};
	let remaining = searchLan ? 2 : 1;
	let active = true;
	const report = () => {
		if (active && dns && onReport) onReport({...dns, lan});
	};
	const complete = () => {
		if (active && --remaining === 0) {
			active = false;
			onDone?.();
		}
	};
	const found = (server, localAddress) => {
		if (!active || ids.has(server.id)) return;
		ids.add(server.id);
		const published = advertisedHttps(localAddress);
		return onFound(published ? {...server, published} : server);
	};
	const stopName = discoverByName({
		onFound: found, onDone: complete, extended,
		onReport: (update) => { dns = update; report(); }
	});
	const stopLan = searchLan && findLocalJellyfin({
		onFound: found, onDone: complete, extended,
		onProgress: (progress) => { lan = progress; report(); }
	});
	return () => {
		active = false;
		stopName();
		if (stopLan) stopLan();
	};
};
