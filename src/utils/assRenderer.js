// ASS and SSA subtitles through SubtitlesOctopus (libass-wasm), drawn on a canvas that
// setAssTime keeps in step with the video.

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
		try {
			renderer.dispose();
		} catch (err) {
			console.warn('[AssRenderer] Error disposing', err);
		}
	}
};

export const setAssTime = (renderer, currentTimeSeconds) => {
	if (renderer?.setCurrentTime) {
		renderer.setCurrentTime(Math.max(0, currentTimeSeconds));
	}
};

// The worker adds the time since the last message to its clock, which then runs ahead of a player whose
// clock moves in steps or stalls, and a line that has just changed changes back at the next message.
// This rate all but stops that. It can't be 0, which the worker ignores.
const HELD_CLOCK_RATE = 1e-9;
const FOLLOW_INTERVAL_MS = 1000 / 24;

/**
 * Keeps a playing renderer on the player's clock until the returned function is called. The worker
 * draws from its own loop, so times it is too slow to draw are skipped instead of queueing up.
 *
 * @param readSeconds the time to draw, or null while the player has none, which keeps the last one
 * @param startSeconds the time to draw until readSeconds has one
 */
export const followAssClock = (renderer, readSeconds, startSeconds) => {
	if (!renderer?.setIsPaused) return () => {};
	let seconds = startSeconds;
	const send = () => {
		const now = readSeconds();
		if (now !== null) seconds = now;
		// Sent as playing every time, since the worker pauses itself after 5 seconds without a message.
		renderer.setIsPaused(false, Math.max(0, seconds));
	};
	renderer.setRate(HELD_CLOCK_RATE);
	send();
	const timer = setInterval(send, FOLLOW_INTERVAL_MS);
	return () => clearInterval(timer);
};

export const clearAssCanvas = (canvas) => {
	if (!canvas) return;
	const ctx = canvas.getContext('2d');
	if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
};
