// ASS and SSA subtitles through SubtitlesOctopus (libass-wasm), drawn on a canvas that
// followAssClock and holdAssTime keep in step with the video.

import {parseSubtitleText} from './subtitleText.js';
import {assetUrl} from './assetUrl.js';

// The worker files use arrow functions (Chrome 45 and up) and `let` in sloppy mode (Chrome 49
// and up), so support is gated on the Chrome version rather than on createImageBitmap.
const getChromiumMajorVersion = () => {
	const ua = navigator.userAgent || '';
	const match = ua.match(/(?:Chrome|Chromium)\/(\d+)/i);
	return match ? parseInt(match[1], 10) : null;
};


export const supportsAssRenderer = () => {
	const chromiumMajor = getChromiumMajorVersion();
	if (typeof Worker !== 'function') return false;
	if (typeof Promise === 'undefined') return false;
	if (typeof Uint8Array === 'undefined') return false;
	if (chromiumMajor && chromiumMajor < 49) return false;
	return true;
};

const supportsWasmBlend = () => {
	const chromiumMajor = getChromiumMajorVersion();
	if (chromiumMajor && chromiumMajor >= 57) return true;
	return false;
};

const ENGINE = 'subtitles-octopus-worker.js';
const LEGACY_ENGINE = 'subtitles-octopus-worker-legacy.js';
const WASM = 'subtitles-octopus-worker.wasm';
const FALLBACK_FONT = 'ass-fallback-font.ttf';
const fullUrl = (path) => new URL(assetUrl(path), document.baseURI).href;

// The engine's files as the worker gets them. When an in-app update replaced any of them, the
// worker starts from a short script that names each file, since a worker started from a blob URL
// can't find its wasm and font beside itself. Otherwise it loads straight from the package.
let engineFiles = null;
export const engine = () => {
	if (engineFiles) return engineFiles;
	const updated = [ENGINE, LEGACY_ENGINE, WASM, FALLBACK_FONT].some((path) => assetUrl(path) !== path);
	const boot = (worker) => URL.createObjectURL(new Blob([
		`var Module={locateFile:function(p){return p===${JSON.stringify(WASM)}?${JSON.stringify(fullUrl(WASM))}:p}};importScripts(${JSON.stringify(fullUrl(worker))})`
	], {type: 'application/javascript'}));
	engineFiles = updated
		? {workerUrl: boot(ENGINE), legacyWorkerUrl: boot(LEGACY_ENGINE), fallbackFont: fullUrl(FALLBACK_FONT)}
		: {workerUrl: ENGINE, legacyWorkerUrl: LEGACY_ENGINE, fallbackFont: FALLBACK_FONT};
	return engineFiles;
};

const createRenderer = async (options, onError) => {
	try {
		const mod = await import('libass-wasm');
		const SubtitlesOctopus = mod.default || mod;
		const qualityOptions = supportsWasmBlend()
			? { targetFps: 24, renderMode: 'wasm-blend', prescaleFactor: 0.8, maxRenderHeight: 2160}
			: { targetFps: 10, renderMode: 'js-blend', prescaleFactor: 0.5, maxRenderHeight: 540};

		return new SubtitlesOctopus({
			...options,
			...engine(),
			onError: onError || null,
			...qualityOptions,
			debug: false
		});
	} catch (err) {
		console.error('[AssRenderer] Failed to initialize:', err);
		return null;
	}
};

// The script each renderer started from, so a size change can hand it over again and the offset
// timeline can list its lines.
const tracks = new WeakMap();
let fontScale = 1;

// Multiplies a script's style sizes and its \fs tags by scale, the way libass's font scale does.
// Outlines, shadows and positions stay as authored.
const scaleAssFontSizes = (script, scale) => {
	if (!script || scale === 1 || !(scale > 0)) return script;
	const size = (value) => String(Math.round(parseFloat(value) * scale * 100) / 100);
	let column = 2;
	return script.replace(/^(Format|Style|Dialogue):(.*)$/gm, (line, kind, rest) => {
		if (kind === 'Format') {
			const at = rest.split(',').map((field) => field.trim().toLowerCase()).indexOf('fontsize');
			if (at >= 0) column = at;
			return line;
		}
		if (kind === 'Style') {
			const fields = rest.split(',');
			if (fields.length > column) fields[column] = fields[column].replace(/\d+(?:\.\d+)?/, size);
			return `Style:${fields.join(',')}`;
		}
		return line.replace(/\{[^}]*\}/g, (block) => block.replace(/\\fs(\d+(?:\.\d+)?)/g, (tag, value) => `\\fs${size(value)}`));
	});
};

// The subtitle size as a multiple of the default, which the next track starts at and the one on
// screen is drawn again at.
export const setAssFontScale = (renderer, scale) => {
	fontScale = scale;
	const track = tracks.get(renderer);
	if (!track || track.scale === scale || !renderer.setTrack) return;
	track.scale = scale;
	renderer.setTrack(scaleAssFontSizes(track.script, scale));
};

const fetchScript = async (url) => {
	try {
		const response = await window.fetch(url);
		return response.ok ? await response.text() : null;
	} catch (err) {
		return null;
	}
};

export const initAssCanvasRenderer = async (canvasElement, subtitleUrl, fontsUrl, onError) => {
	if (!canvasElement || !subtitleUrl) return null;
	canvasElement.width = window.innerWidth || canvasElement.clientWidth || 1920;
	canvasElement.height = window.innerHeight || canvasElement.clientHeight || 1080;
	// Read here rather than in the worker so it can be scaled and listed. If it can't be, the
	// worker fetches the URL itself.
	const script = await fetchScript(subtitleUrl);
	if (script === null) return createRenderer({canvas: canvasElement, subUrl: subtitleUrl, fonts: fontsUrl}, onError);
	const scale = fontScale;
	const renderer = await createRenderer({canvas: canvasElement, subContent: scaleAssFontSizes(script, scale), fonts: fontsUrl}, onError);
	if (renderer) {
		tracks.set(renderer, {script, scale});
		// The size may have changed while the renderer was starting.
		setAssFontScale(renderer, fontScale);
	}
	return renderer;
};

// The track's lines as timed events for the subtitle offset timeline, read once per track.
export const assTimelineEvents = (renderer) => {
	const track = tracks.get(renderer);
	if (!track) return null;
	if (!track.events) track.events = parseSubtitleText(track.script);
	return track.events;
};

export const disposeAssRenderer = (renderer) => {
	if (renderer?.dispose) {
		// A frame it already asked the browser for still draws after this, and would stay on the canvas.
		renderer.renderFramesData = {canvases: []};
		try {
			renderer.dispose();
		} catch (err) {
			console.warn('[AssRenderer] Error disposing', err);
		}
	}
};

// How far the subtitles may run ahead of the player's last reading, which is as far as they get when the
// video stalls. It has to cover the steps the player's clock moves in, so it grows with them.
const MIN_LEAD_SECONDS = 0.3;
const LEAD_PER_STEP = 1.2;
// A longer step is a seek or a stall.
const LONGEST_STEP_SECONDS = 1;
// Kept between tracks, since the steps are down to the TV.
let leadSeconds = MIN_LEAD_SECONDS;
// Being ahead by less than this at a new reading is down to when it was read.
const LEAD_TOLERANCE_SECONDS = 0.05;
const CATCH_UP_RATE = 0.8;
// A reading that is behind the last by less than this came late, and one further behind is a seek.
const LATE_READING_SECONDS = 0.5;

/**
 * The time to draw when the player says `seconds` and `shown` is on screen: what is shown when it is only
 * ahead by its lead, since going back could bring back the line before.
 */
export const keepShownTime = (shown, seconds) =>
	shown !== null && shown >= seconds && shown - seconds <= leadSeconds ? shown : seconds;

let drawRequests = 0;

/** Resolves true once the renderer's current time is on the canvas, or false after timeoutMs. */
export const whenAssDrawn = (renderer, timeoutMs) => new Promise((resolve) => {
	const worker = renderer?.worker;
	if (!worker) {
		resolve(false);
		return;
	}
	const id = ++drawRequests;
	const done = (drawn) => {
		clearTimeout(timer);
		worker.removeEventListener('message', onMessage);
		resolve(drawn);
	};
	const onMessage = (event) => {
		// The library draws the frame in the animation frame it asked for just before this one.
		if (event.data.drawn === id) window.requestAnimationFrame(() => done(true));
	};
	const timer = setTimeout(() => done(false), timeoutMs);
	worker.addEventListener('message', onMessage);
	worker.postMessage({target: 'draw-now', id});
});

const PAUSED_CHECK_MS = 250;

/**
 * Keeps a paused renderer at the player's position until the returned function is called, which returns
 * the time on screen then. A TV can settle on where a seek landed without saying so.
 */
export const holdAssTime = (renderer, readSeconds, startSeconds) => {
	let shown = startSeconds;
	if (!renderer?.worker) return () => shown;
	renderer.setIsPaused(true, shown);
	// The worker drops its next frame as it pauses, so the time is sent again to be drawn.
	renderer.setCurrentTime(shown);
	const startReading = readSeconds();
	// After a seek nothing is ahead of the player, so a reading just behind is a move it really made.
	let ahead = startReading === null || shown > startReading;
	const timer = setInterval(() => {
		const reading = readSeconds();
		if (reading === null || !renderer.worker) return;
		const position = Math.max(0, reading);
		const next = ahead ? keepShownTime(shown, position) : position;
		if (next === shown) return;
		ahead = false;
		shown = next;
		renderer.setCurrentTime(shown);
	}, PAUSED_CHECK_MS);
	return () => {
		clearInterval(timer);
		return shown;
	};
};

/**
 * Turns a player clock that moves in steps into one that moves evenly. It never goes back unless the
 * player seeks back: when it is ahead it slows down, since a line that has just changed would change back.
 *
 * @param startSeconds the time on screen as it starts
 * @return a function from the player's reading and the wall clock, both in seconds, and whether the
 * player may have seeked since the last reading, to a point of the even clock: its time, how fast it
 * runs from there and up to where, and whether it went somewhere else
 */
export const createSmoothClock = (startSeconds) => {
	let seconds = startSeconds;
	let lastReading = null;
	let lastWall = 0;
	let rate = 1;
	return (playerReading, wall, maySeek = false) => {
		const first = lastReading === null;
		const jumped = first
			? keepShownTime(seconds, playerReading) !== seconds
			: playerReading < lastReading - (maySeek ? 0 : LATE_READING_SECONDS);
		const reading = first || jumped ? playerReading : Math.max(playerReading, lastReading);
		const elapsed = first ? 0 : Math.max(0, wall - lastWall);
		const step = first ? 0 : reading - lastReading;
		if (step > 0 && step <= LONGEST_STEP_SECONDS) leadSeconds = Math.max(MIN_LEAD_SECONDS, step * LEAD_PER_STEP);
		if (jumped) {
			seconds = reading;
			rate = 1;
		} else {
			const estimate = seconds + elapsed * rate;
			if (first || reading > lastReading) rate = estimate - reading > LEAD_TOLERANCE_SECONDS ? CATCH_UP_RATE : 1;
			seconds = Math.max(seconds, reading, Math.min(estimate, reading + leadSeconds));
		}
		lastReading = reading;
		lastWall = wall;
		return {seconds, rate, until: Math.max(seconds, reading + leadSeconds), jumped};
	};
};

const FOLLOW_INTERVAL_MS = 1000 / 24;

/**
 * Keeps a playing renderer on the player's clock until the returned function is called, which returns
 * the time on screen then. scripts/ass-worker-clock.js is the worker's side of it.
 *
 * @param readSeconds the player's time, or null while it has none, which leaves the clock as it was. It is
 * below zero until subtitles with a delay start
 * @param startSeconds the time to draw until readSeconds has one
 */
export const followAssClock = (renderer, readSeconds, startSeconds) => {
	if (!renderer?.worker) return () => startSeconds;
	const smooth = createSmoothClock(startSeconds);
	let clock = {at: Date.now(), seconds: startSeconds, rate: 0, until: startSeconds, jumped: true};
	const post = () => renderer.worker.postMessage({target: 'player-clock', ...clock});
	let posted = null;
	let hadNone = false;
	const send = () => {
		const reading = readSeconds();
		if (reading === null) {
			hadNone = true;
			return;
		}
		// The renderer drops its worker when it fails.
		if (!renderer.worker) return;
		const at = Date.now();
		clock = {at, ...smooth(reading, at / 1000, hadNone)};
		hadNone = false;
		// Until the player's clock moves, the worker works the same times out by itself.
		if (reading !== posted) post();
		posted = reading;
	};
	post();
	send();
	renderer.setIsPaused(false, startSeconds);
	const timer = setInterval(send, FOLLOW_INTERVAL_MS);
	return () => {
		clearInterval(timer);
		const elapsed = Math.max(0, Date.now() - clock.at) / 1000;
		return Math.max(0, Math.min(clock.seconds + elapsed * clock.rate, clock.until));
	};
};

export const clearAssCanvas = (canvas) => {
	if (!canvas) return;
	const ctx = canvas.getContext('2d');
	if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
};
